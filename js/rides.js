// Zombie_Apocalypse — [w9] NEW THINGS TO RIDE. drive.js owns "what you're in" (its cur) and hands these over to here
// (exactly like aircraft.js): physics, the rider's body, the camera, the sound, multiplayer.
//  - SKATEBOARD: push off (W / GAS), carve (A / D, the stick), the tail drags to brake (S), Space / JUMP: an ollie. Come
//    down on a kerb, a ledge, a bench or a rail lined up with it and you GRIND along it (sparks on metal). Hit a wall, a
//    kerb or a body too fast, or roll onto grass at speed, and you're thrown off (the board rolls away).
//  - KICK SCOOTER: the same feet, standing up, hands on the bar; kick to go, the rear fender is the brake.
//  - SHOPPING CART: you push it on foot (it rattles, it rams the dead out of your way, your hands are on the handle,
//    E lets go). Online a friend can climb in the basket and ride (and shoot) while you push.
//  - HORSE (the desert and the jungle): mount from the left, W / GAS kicks it up a gait (walk, trot, canter, gallop),
//    S / BRAKE reins it in (and backs it up), Shift gallops, Space jumps it over low fences. It spooks near the dead:
//    ears back, it rears and bolts. Hold a gun and you shoot from the saddle (the mouse / FIRE). Real hoofbeats.
//  - ARMORED TRUCK (Maple's north roadblock, the prison's sally port): very tough and slow, ploughs the dead aside.
//    T / SEAT switches you between the wheel and the roof turret (a .50 cal on a ring mount); online a friend can man it.
//  - RIDE-ON MOWER (Maple, the lawn by your house): it really mows: a striped swath (the blades come down, the grass
//    under it is cut short), clippings out of the chute, the engine note. Space lifts / drops the deck.
// Everything is built here from merged geometry (a handful of draw calls each), only animated when near; the player's
// own pose is posed on top of the idle body every frame (hips, two-bone legs, hands on the bar / reins / wheel).
// Online: what you're in goes out as ['rd', index, x, z, yaw, y, v, ...] (a friend in the turret / the cart:
// ['rdp', driverId, seat]; pushing a cart: ['b', 900 + index, ...] so your body still walks for the others).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as NET from './net.js';
import { aimBone, addTurn, clamp, lerp, damp, wrapPi, smooth, dampAngle } from './soldier.js';
import { knockDown } from './zombies.js';
import { tier } from './tex.js';
// (dog.js is loaded lazily: a static import here pulled the activities in while zombies.js was still loading — drive.js is in that chain)
let DogModel = null;
const DOGP = import('./dog.js').then(m => { DogModel = m.DogModel; }).catch(e => console.error('[w9] dog.js', e));

let E = null, H = null, ACTA = null;   // E: drive.js's env; H: drive.js's helpers; ACTA: the activities API (act/rides.js)
export const rides = [];
let cur = null, rider = null;          // what you ride (or the seat you're in, a passenger record) and the player
let CART = null;                       // pushing a cart on foot: { R, P, hp0, snd }
let pending = null;                    // a saved run's rides (restore) waiting for the map
const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UPV = V3(0, 1, 0), tv = V3(), tv2 = V3(), tv3 = V3(), tq = new THREE.Quaternion(), tq2 = new THREE.Quaternion();
const r2 = x => Math.round(x * 100) / 100;
const hash = i => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };
const mobile = () => { try { return !!tier(); } catch { return false; } };
const isTouch = () => { try { return document.body.classList.contains('touch') || matchMedia('(pointer: coarse)').matches; } catch { return false; } };
const W = () => E.world;
const now = () => (E && E.C ? E.C.t : performance.now() / 1000);
const ZA = () => window.ZA || null;
const G = () => (window.ZA && window.ZA.G) || {};
const online = () => { try { return NET.isOnline() && NET.inGame(); } catch { return false; } };
const fw = (yaw, out = { x: 0, z: 0 }) => { out.x = Math.sin(yaw); out.z = Math.cos(yaw); return out; };
function toWorld(R, lx, lz, out = { x: 0, z: 0 }) { const c = Math.cos(R.yaw), s = Math.sin(R.yaw); out.x = R.x + lx * c + lz * s; out.z = R.z - lx * s + lz * c; return out; }
function toLocal(R, x, z) { const dx = x - R.x, dz = z - R.z, c = Math.cos(R.yaw), s = Math.sin(R.yaw); return { lx: dx * c - dz * s, lz: dx * s + dz * c }; }
const toast = (t, k = 'grey') => { if (H && H.hudToast) H.hudToast(t, k); };
function think(t, s = 2) { try { if (E && E.think) E.think(t, s); else if (ACTA) ACTA.think(t, s); } catch { } }

// ============================================================================================ SOUND
// real recordings (sounds/act/...), decoded once; one-shots and loops whose gain / rate / position follow the ride
function au() { const r = E && E.SND && E.SND.raw && E.SND.raw(); return r && r.ctx && r.ctx.state !== 'closed' ? r : null; }
const BUFS = new Map();
function buf(name) {
  let p = BUFS.get(name);
  if (!p) {
    p = fetch('sounds/' + name + '.mp3').then(r => r.ok ? r.arrayBuffer() : Promise.reject(r.status)).then(b => { const r = au(); if (!r) throw new Error('no audio'); return new Promise((res, rej) => r.ctx.decodeAudioData(b, res, rej)); });
    p.catch(() => BUFS.delete(name)); BUFS.set(name, p);
  }
  return p;
}
function panAt(ctx, pos, ref) {
  const pn = ctx.createPanner(); pn.panningModel = 'equalpower'; pn.distanceModel = 'inverse'; pn.refDistance = ref; pn.rolloffFactor = 1.1; pn.maxDistance = 220;
  setPan(pn, pos); return pn;
}
function setPan(pn, pos) { if (!pn || !pos) return; if (pn.positionX) { pn.positionX.value = pos.x; pn.positionY.value = pos.y ?? 0.8; pn.positionZ.value = pos.z; } else pn.setPosition(pos.x, pos.y ?? 0.8, pos.z); }
function sfx(name, pos = null, { gain = 0.6, rate = 1, vary = 0.07, ref = 3, delay = 0 } = {}) {
  const r = au(); if (!r || r.ctx.state !== 'running') return;
  buf(name).then(b => {
    const ctx = r.ctx, s = ctx.createBufferSource(); s.buffer = b; s.playbackRate.value = rate * (1 + (Math.random() - 0.5) * vary);
    const g = ctx.createGain(); g.gain.value = gain; s.connect(g);
    if (pos) g.connect(panAt(ctx, pos, ref)).connect(r.out); else g.connect(r.out);
    s.start(ctx.currentTime + 0.005 + delay);
  }).catch(() => { });
}
const pick = (base, n) => `${base}_${Math.floor(Math.random() * n)}`;
// a loop: h.set(gain, rate, pos) every frame (pos null = on you); h.stop()
function loop(name, ref = 3, spatial = true) {
  const h = { g: null, src: null, pn: null, dead: false, want: [0, 1, null],
    set(gain, rate = 1, pos = null) { this.want = [gain, rate, pos]; if (!this.g) return; const t = this.g.context.currentTime; this.g.gain.setTargetAtTime(Math.max(0, gain), t, 0.08); this.src.playbackRate.setTargetAtTime(Math.max(0.05, rate), t, 0.1); if (this.pn && pos) setPan(this.pn, pos); },
    stop(f = 0.25) { this.dead = true; if (!this.g) return; try { const t = this.g.context.currentTime; this.g.gain.setTargetAtTime(0, t, f / 3); this.src.stop(t + f + 0.1); } catch { } this.g = null; } };
  const r = au(); if (!r) { h.dead = true; return h; }
  buf(name).then(b => {
    if (h.dead) return; const ctx = r.ctx, s = ctx.createBufferSource(); s.buffer = b; s.loop = true;
    const g = ctx.createGain(); g.gain.value = 0; s.connect(g);
    if (spatial) { h.pn = panAt(ctx, h.want[2] || { x: 0, y: 0, z: 0 }, ref); g.connect(h.pn).connect(r.out); } else g.connect(r.out);
    s.start(ctx.currentTime + 0.01, Math.random() * b.duration); h.src = s; h.g = g; h.set(...h.want);
  }).catch(() => { h.dead = true; });
  return h;
}
// a diesel engine (the armored truck): two detuned saws and a square sub through a lowpass + a shaped rumble
function diesel() {
  const r = au(); if (!r) return null;
  const ctx = r.ctx, out = ctx.createGain(); out.gain.value = 0;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 520; lp.Q.value = 0.9;
  const sh = ctx.createWaveShaper(); const c = new Float32Array(256); for (let i = 0; i < 256; i++) { const x = i / 128 - 1; c[i] = Math.tanh(x * 2.4); } sh.curve = c;
  const oscs = [];
  for (const [type, mul, g] of [['sawtooth', 1, 0.35], ['sawtooth', 1.012, 0.3], ['square', 0.5, 0.25], ['sawtooth', 2, 0.1]]) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = 30 * mul; const gg = ctx.createGain(); gg.gain.value = g; o.connect(gg).connect(sh); o.start(); oscs.push([o, mul]); }
  // the diesel knock: amplitude-modulate with the firing rate
  const am = ctx.createGain(); am.gain.value = 0.7; const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 15; const lg = ctx.createGain(); lg.gain.value = 0.3; lfo.connect(lg).connect(am.gain); lfo.start();
  sh.connect(lp).connect(am).connect(out);
  // turbo whistle
  const tw = ctx.createOscillator(); tw.type = 'sine'; tw.frequency.value = 1800; const tg = ctx.createGain(); tg.gain.value = 0; tw.connect(tg).connect(out); tw.start();
  out.connect(r.out);
  return { out, lp, oscs, lfo, tw, tg,
    set(rpm, load, gain) { const t = ctx.currentTime, f = 26 + rpm * 46; for (const [o, m] of oscs) o.frequency.setTargetAtTime(f * m, t, 0.12); lfo.frequency.setTargetAtTime(f / 2, t, 0.12); lp.frequency.setTargetAtTime(380 + rpm * 900 + load * 400, t, 0.1); out.gain.setTargetAtTime(gain, t, 0.1); tw.frequency.setTargetAtTime(1600 + rpm * 2200, t, 0.2); tg.gain.setTargetAtTime(0.012 * rpm * load, t, 0.2); },
    stop() { const t = ctx.currentTime; out.gain.setTargetAtTime(0, t, 0.25); setTimeout(() => { try { for (const [o] of oscs) o.stop(); lfo.stop(); tw.stop(); out.disconnect(); } catch { } }, 1500); } };
}

// ============================================================================================ BUILDING THE THINGS
const canvasTex = (w, h, draw, rep = null) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; if (rep) t.repeat.set(rep[0], rep[1]); return t; };
const RBC = new Map();
const rb = (w, h, d, r = 0.02, seg = 2) => { const k = [w, h, d, r, seg].map(v => +v.toFixed(4)).join(); let g = RBC.get(k); if (!g) { g = new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2.05, h / 2.05, d / 2.05)); RBC.set(k, g); } return g; };
const EU = new THREE.Euler(), MX = new THREE.Matrix4();
// add a piece: geo (cloned), scaled, rotated (YXZ), moved; grouped by material, merged into one mesh each by flush()
function pc(list, mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = geo.clone(); if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
  if (rx || ry || rz) g.applyMatrix4(MX.makeRotationFromEuler(EU.set(rx, ry, rz, 'YXZ')));
  g.translate(x, y, z); (list.get(mat) || list.set(mat, []).get(mat)).push(g); return g;
}
// a round bar from a to b ({x,y,z})
function bar(list, mat, a, b, r, seg = 8, r1 = null) {
  const d = tv.set(b.x - a.x, b.y - a.y, b.z - a.z), L = d.length(); if (L < 1e-4) return;
  const g = new THREE.CylinderGeometry(r1 ?? r, r, L, seg, 1, false); g.translate(0, L / 2, 0);
  g.applyQuaternion(tq.setFromUnitVectors(UPV, d.normalize())); g.translate(a.x, a.y, a.z);
  (list.get(mat) || list.set(mat, []).get(mat)).push(g);
}
const P3 = (x, y, z) => ({ x, y, z });
function flush(list, parent, shadow = true) {
  const out = [];
  for (const [mat, geos] of list) {
    const gs = geos.map(g => { const n = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k); if (!n.attributes.uv) n.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); return n; });
    const m = new THREE.Mesh(mergeGeometries(gs, false), mat); m.castShadow = shadow && !mat.transparent; m.receiveShadow = true; parent.add(m); out.push(m);
  }
  list.clear(); return out;
}
const std = (o) => new THREE.MeshStandardMaterial(o);
const MT = {};
function mats() {
  if (MT.steel) return MT;
  MT.steel = std({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.85 });
  MT.chrome = std({ color: 0xd6dadf, roughness: 0.14, metalness: 1 });
  MT.alu = std({ color: 0xb9bdc2, roughness: 0.3, metalness: 0.9 });
  MT.dark = std({ color: 0x1c1d1f, roughness: 0.6, metalness: 0.3 });
  MT.black = std({ color: 0x0d0d0e, roughness: 0.7 });
  MT.rubber = std({ color: 0x161616, roughness: 0.92 });
  MT.red = std({ color: 0xb3221c, roughness: 0.45 });
  MT.leather = std({ map: canvasTex(128, 128, (g, w, h) => { g.fillStyle = '#5a3418'; g.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '30,14,6' : '120,74,40'},${Math.random() * 0.25})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 1); } g.strokeStyle = 'rgba(220,190,140,0.35)'; g.setLineDash([3, 3]); g.strokeRect(6, 6, w - 12, h - 12); }), roughness: 0.62 });
  // urethane wheels (a cream with a faint pour line), a rubber tyre tread
  MT.ureth = std({ color: 0xeee6cf, roughness: 0.55 });
  const tread = canvasTex(256, 64, (g, w, h) => { g.fillStyle = '#1b1b1b'; g.fillRect(0, 0, w, h); g.fillStyle = '#0a0a0a'; for (let i = 0; i < 32; i++) { const x = i * w / 32; g.fillRect(x, h * 0.3, 4, h * 0.4); g.save(); g.translate(x + 4, h * 0.5); g.rotate(i % 2 ? 0.5 : -0.5); g.fillRect(-2, -h * 0.28, 4, h * 0.56); g.restore(); } g.fillStyle = 'rgba(120,110,95,0.1)'; for (let i = 0; i < 120; i++) g.fillRect(Math.random() * w, Math.random() * h, 2, 1); });
  MT.tyre = std({ map: tread, bumpMap: tread, bumpScale: 0.8, roughness: 0.9 });
  return MT;
}
// a wheel / tyre turned on a lathe round its axle (x): r outer radius, w width, hub radius, rounded shoulders
function lathe(r, w, round = 0.4, hub = 0.4, seg = 20) {
  const P = [], N = 6, rr = Math.min(w / 2, r * 0.5) * round;
  P.push(new THREE.Vector2(r * hub, -w / 2));
  for (let i = 0; i <= N; i++) { const a = -Math.PI / 2 + i / N * Math.PI / 2; P.push(new THREE.Vector2(r - rr + Math.cos(a) * rr, -w / 2 + rr + Math.sin(a) * rr)); }
  for (let i = 0; i <= N; i++) { const a = i / N * Math.PI / 2; P.push(new THREE.Vector2(r - rr + Math.cos(a) * rr, w / 2 - rr + Math.sin(a) * rr)); }
  P.push(new THREE.Vector2(r * hub, w / 2));
  return new THREE.LatheGeometry(P, seg).rotateZ(Math.PI / 2);
}

// ---------------------------------------------------------------- SKATEBOARD (deck 0.80 × 0.205, kicked nose and tail)
const SKATE_ART = [['#e8432a', '#ffd23a', 'HOLLOW'], ['#1f6fc2', '#f2f2f2', 'DEADWOOD'], ['#2c8a4a', '#111111', 'MAPLE'], ['#7a2bb0', '#ff7ad9', 'NIGHT']];
function deckShape(L, Wd) {   // the outline: straight sides with points every 2 cm (so the kick bends smoothly), round ends
  const s = new THREE.Shape(), h = L / 2 - Wd / 2;
  s.moveTo(-Wd / 2, -h);
  for (let y = -h; y <= h + 1e-6; y += 0.02) s.lineTo(-Wd / 2, Math.min(y, h));
  for (let i = 1; i <= 12; i++) { const a = Math.PI - i / 12 * Math.PI; s.lineTo(Math.cos(a) * Wd / 2, h + Math.sin(a) * Wd / 2); }
  for (let y = h; y >= -h - 1e-6; y -= 0.02) s.lineTo(Wd / 2, Math.max(y, -h));
  for (let i = 1; i < 12; i++) { const a = -i / 12 * Math.PI; s.lineTo(Math.cos(a) * Wd / 2, -h + Math.sin(a) * Wd / 2); }
  return s;
}
const kick = (z, L) => { const k = Math.max(0, Math.abs(z) - (L / 2 - 0.15)); return k * k * 2.3; };
function bendDeck(geo, L) { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + kick(p.getZ(i), L)); geo.computeVertexNormals(); return geo; }
function buildSkate(i) {
  const K = mats(), L = 0.8, Wd = 0.205, DY = 0.088, list = new Map(), g = new THREE.Group(), U = g.userData;
  const [c1, c2, name] = SKATE_ART[i % SKATE_ART.length];
  const art = canvasTex(64, 256, (x, w, h) => {
    const gr = x.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, c1); gr.addColorStop(0.5, c2); gr.addColorStop(1, c1); x.fillStyle = gr; x.fillRect(0, 0, w, h);
    x.fillStyle = 'rgba(0,0,0,0.25)'; for (let k = 0; k < 9; k++) { x.beginPath(); x.moveTo(0, 30 + k * 24); x.lineTo(w, 18 + k * 24); x.lineTo(w, 24 + k * 24); x.lineTo(0, 36 + k * 24); x.fill(); }
    x.save(); x.translate(w / 2, h / 2); x.rotate(-Math.PI / 2); x.font = 'bold 30px Impact, Helvetica'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#fff'; x.strokeStyle = '#111'; x.lineWidth = 3; x.strokeText(name, 0, 0); x.fillText(name, 0, 0); x.restore();
    x.fillStyle = 'rgba(255,255,255,0.12)'; for (let k = 0; k < 200; k++) x.fillRect(Math.random() * w, Math.random() * h, 1, 1);
  });
  const grip = canvasTex(64, 256, (x, w, h) => { x.fillStyle = '#151515'; x.fillRect(0, 0, w, h); for (let k = 0; k < 2600; k++) { const v = 20 + Math.random() * 50 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(Math.random() * w, Math.random() * h, 1, 1); } x.fillStyle = 'rgba(180,180,170,0.15)'; for (let k = 0; k < 30; k++) x.fillRect(w * 0.2 + Math.random() * w * 0.6, h * 0.25 + Math.random() * h * 0.5, 2 + Math.random() * 4, 1); });
  const ply = std({ map: canvasTex(16, 32, (x, w, h) => { for (let k = 0; k < h; k++) { x.fillStyle = ['#d9c39a', '#c9a46a', '#6a3a1a', '#e2cfa6', '#b88a4e'][k % 5]; x.fillRect(0, k, w, 1); } }), roughness: 0.7 });
  const gm = std({ map: grip, roughness: 0.95 }), am = std({ map: art, roughness: 0.4 });
  const sh = deckShape(L, Wd);
  const deck = bendDeck(new THREE.ExtrudeGeometry(sh, { depth: 0.012, bevelEnabled: false, curveSegments: 4 }).rotateX(-Math.PI / 2).translate(0, DY, 0), L);
  const top = new THREE.ShapeGeometry(sh, 4).rotateX(-Math.PI / 2).translate(0, DY + 0.0125, 0), bot = new THREE.ShapeGeometry(sh, 4).rotateX(Math.PI / 2).translate(0, DY - 0.0005, 0);
  for (const q of [top, bot]) { const p = q.attributes.position, uv = q.attributes.uv; for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) / Wd + 0.5, p.getZ(k) / L + 0.5); bendDeck(q, L); }
  (list.get(ply) || list.set(ply, []).get(ply)).push(deck); list.set(gm, [top]); list.set(am, [bot]);
  // two trucks: baseplate, hanger, kingpin, orange bushings, axle; the wheels on their own (they turn)
  const bush = std({ color: 0xe0862a, roughness: 0.6 });
  U.axles = [];
  for (const z of [0.2, -0.2]) {
    pc(list, K.alu, rb(0.06, 0.012, 0.085, 0.004), 0, DY - 0.008, z);
    pc(list, K.alu, rb(0.15, 0.024, 0.03, 0.01), 0, DY - 0.048, z + Math.sign(z) * 0.012);
    pc(list, K.steel, new THREE.CylinderGeometry(0.005, 0.005, 0.05, 6), 0, DY - 0.03, z - Math.sign(z) * 0.012, Math.sign(z) * 0.5);
    pc(list, bush, new THREE.CylinderGeometry(0.013, 0.013, 0.012, 10), 0, DY - 0.028, z - Math.sign(z) * 0.01);
    pc(list, K.steel, new THREE.CylinderGeometry(0.004, 0.004, 0.2, 6).rotateZ(Math.PI / 2), 0, 0.027, z);
    const ax = new THREE.Group(); ax.position.set(0, 0.027, z); g.add(ax); U.axles.push(ax);
    const wl = new Map(); for (const sx of [-1, 1]) { pc(wl, K.ureth, lathe(0.027, 0.032, 0.55, 0.35, 16), sx * 0.09, 0, 0); pc(wl, K.steel, new THREE.CylinderGeometry(0.011, 0.011, 0.034, 10).rotateZ(Math.PI / 2), sx * 0.09, 0, 0); }
    flush(wl, ax, false);
  }
  flush(list, g, true);
  U.deckY = DY + 0.012; U.L = L; U.Wd = Wd;
  return g;
}
// ---------------------------------------------------------------- KICK SCOOTER
function buildScooter(i) {
  const K = mats(), list = new Map(), g = new THREE.Group(), U = g.userData, col = [0x1f8fd6, 0xd63a2a, 0x2bb07a][i % 3];
  const paint = std({ color: col, roughness: 0.35, metalness: 0.5 });
  const R0 = 0.1, DY = 0.085;
  // the deck: an aluminium plank with black grip tape, the neck rising to the head tube
  pc(list, K.alu, rb(0.12, 0.03, 0.52, 0.01), 0, DY, -0.02);
  pc(list, std({ map: canvasTex(32, 128, (x, w, h) => { x.fillStyle = '#121212'; x.fillRect(0, 0, w, h); for (let k = 0; k < 900; k++) { const v = 25 + Math.random() * 40 | 0; x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(Math.random() * w, Math.random() * h, 1, 1); } x.fillStyle = '#ddd'; x.font = 'bold 9px Helvetica'; x.save(); x.translate(w / 2, h / 2); x.rotate(-Math.PI / 2); x.textAlign = 'center'; x.fillText('ZIPPER PRO', 0, 3); x.restore(); }), roughness: 0.95 }), new THREE.BoxGeometry(0.105, 0.002, 0.44), 0, DY + 0.016, -0.03);
  bar(list, paint, P3(0, DY, 0.22), P3(0, 0.2, 0.33), 0.022);
  bar(list, K.dark, P3(0, DY + 0.02, -0.26), P3(0, DY + 0.07, -0.32), 0.012);   // the rear dropout
  // rear wheel + the fender brake (it pivots down onto the tyre)
  const rw = new THREE.Group(); rw.position.set(0, R0, -0.31); g.add(rw);
  { const wl = new Map(); pc(wl, K.rubber, lathe(R0, 0.03, 0.8, 0.55, 22), 0, 0, 0); pc(wl, paint, new THREE.CylinderGeometry(R0 * 0.55, R0 * 0.55, 0.026, 6).rotateZ(Math.PI / 2), 0, 0, 0); pc(wl, K.steel, new THREE.CylinderGeometry(0.012, 0.012, 0.05, 8).rotateZ(Math.PI / 2), 0, 0, 0); flush(wl, rw, false); }
  const fender = new THREE.Group(); fender.position.set(0, DY + 0.03, -0.24); g.add(fender);
  { const fl = new Map(); pc(fl, K.dark, new THREE.CylinderGeometry(R0 + 0.012, R0 + 0.012, 0.04, 16, 1, true, -0.3, 1.7).rotateZ(Math.PI / 2), 0, -0.02, -0.07); flush(fl, fender, false); }
  // the steering: fork, front wheel, the stem up to a T-bar with foam grips
  const st = new THREE.Group(); st.position.set(0, 0.2, 0.33); g.add(st);
  const sl = new Map();
  bar(sl, K.alu, P3(0, -0.1, 0.0), P3(0, 0.66, -0.06), 0.016);
  bar(sl, K.dark, P3(0, 0.36, -0.03), P3(0, 0.4, -0.035), 0.021);   // the height clamp
  bar(sl, K.alu, P3(-0.27, 0.66, -0.06), P3(0.27, 0.66, -0.06), 0.012);
  for (const sx of [-1, 1]) bar(sl, K.black, P3(sx * 0.15, 0.66, -0.06), P3(sx * 0.27, 0.66, -0.06), 0.017);
  for (const sx of [-1, 1]) bar(sl, paint, P3(sx * 0.022, -0.02, 0.0), P3(sx * 0.022, -0.1, 0.02), 0.009);
  flush(sl, st, true);
  const fw0 = new THREE.Group(); fw0.position.set(0, R0 - 0.2, 0.02); st.add(fw0);
  { const wl = new Map(); pc(wl, K.rubber, lathe(R0, 0.03, 0.8, 0.55, 22), 0, 0, 0); pc(wl, paint, new THREE.CylinderGeometry(R0 * 0.55, R0 * 0.55, 0.026, 6).rotateZ(Math.PI / 2), 0, 0, 0); flush(wl, fw0, false); }
  flush(list, g, true);
  U.rw = rw; U.fw = fw0; U.steer = st; U.fender = fender; U.deckY = DY + 0.017; U.r = R0;
  U.grips = [V3(-0.23, 0.86, 0.27), V3(0.23, 0.86, 0.27)];   // (in the steering group's parent frame, at no steer)
  return g;
}
// ---------------------------------------------------------------- SHOPPING CART (wire basket, chrome frame, casters)
function wireTex() {
  return canvasTex(128, 128, (x, w, h) => { x.clearRect(0, 0, w, h); x.strokeStyle = '#ffffff'; x.lineWidth = 3; for (let k = 4; k < w; k += 16) { x.beginPath(); x.moveTo(k, 0); x.lineTo(k, h); x.stroke(); } x.lineWidth = 2; for (let k = 8; k < h; k += 32) { x.beginPath(); x.moveTo(0, k); x.lineTo(w, k); x.stroke(); } });
}
function buildCart(i) {
  const K = mats(), list = new Map(), g = new THREE.Group(), U = g.userData;
  const wt = wireTex(); const wire = std({ color: 0xc9ced3, metalness: 0.9, roughness: 0.3, alphaMap: wt, alphaTest: 0.5, transparent: false, side: THREE.DoubleSide, map: wt });
  const wireS = wire.clone(); wireS.alphaMap = wt.clone(); wireS.alphaMap.repeat.set(5.5, 3.2); wireS.alphaMap.needsUpdate = true; wireS.map = wireS.alphaMap;
  const wireF = wire.clone(); wireF.alphaMap = wt.clone(); wireF.alphaMap.repeat.set(3.4, 3.2); wireF.alphaMap.needsUpdate = true; wireF.map = wireF.alphaMap;
  const wireB = wire.clone(); wireB.alphaMap = wt.clone(); wireB.alphaMap.repeat.set(3.4, 5); wireB.alphaMap.needsUpdate = true; wireB.map = wireB.alphaMap;
  // the basket: back (handle end) at z -0.42 is tall and wide, the front at z +0.48 lower and narrower (they nest)
  const bk = { z: -0.42, w: 0.56, y0: 0.52, y1: 1.0 }, fr = { z: 0.5, w: 0.46, y0: 0.6, y1: 0.98 };
  const side = sx => { const s = new THREE.Shape(); s.moveTo(bk.z, bk.y0); s.lineTo(fr.z, fr.y0); s.lineTo(fr.z, fr.y1); s.lineTo(bk.z, bk.y1); s.closePath(); const q = new THREE.ShapeGeometry(s); const p = q.attributes.position, uv = q.attributes.uv; for (let k = 0; k < p.count; k++) { const z = p.getX(k), y = p.getY(k), wz = lerp(bk.w, fr.w, (z - bk.z) / (fr.z - bk.z)) / 2; uv.setXY(k, (z - bk.z) / 0.92, (y - 0.5) / 0.5); p.setXYZ(k, sx * wz, y, z); } q.computeVertexNormals(); return q; };
  list.set(wireS, [side(-1), side(1)]);
  const quad = (a, b, c, d) => { const q = new THREE.BufferGeometry(); q.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...d], 3)); q.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2)); q.computeVertexNormals(); return q; };
  list.set(wireF, [quad([-fr.w / 2, fr.y0, fr.z], [fr.w / 2, fr.y0, fr.z], [fr.w / 2, fr.y1, fr.z], [-fr.w / 2, fr.y1, fr.z]), quad([-bk.w / 2, bk.y0 + 0.05, bk.z], [bk.w / 2, bk.y0 + 0.05, bk.z], [bk.w / 2, bk.y1, bk.z], [-bk.w / 2, bk.y1, bk.z])]);
  list.set(wireB, [quad([-bk.w / 2, bk.y0, bk.z], [bk.w / 2, bk.y0, bk.z], [fr.w / 2, fr.y0, fr.z], [-fr.w / 2, fr.y0, fr.z]), quad([-0.24, 0.17, -0.3], [0.24, 0.17, -0.3], [0.2, 0.17, 0.42], [-0.2, 0.17, 0.42])]);
  // the frame: top rim, the corners, the chassis (two rails converging), the bottom rack, the legs
  const C0 = K.chrome, rim = [[-bk.w / 2, bk.y1, bk.z], [bk.w / 2, bk.y1, bk.z], [fr.w / 2, fr.y1, fr.z], [-fr.w / 2, fr.y1, fr.z]];
  for (let k = 0; k < 4; k++) bar(list, C0, P3(...rim[k]), P3(...rim[(k + 1) % 4]), 0.009);
  for (const [a, b] of [[[-bk.w / 2, bk.y0, bk.z], [-fr.w / 2, fr.y0, fr.z]], [[bk.w / 2, bk.y0, bk.z], [fr.w / 2, fr.y0, fr.z]], [[-fr.w / 2, fr.y0, fr.z], [-fr.w / 2, fr.y1, fr.z]], [[fr.w / 2, fr.y0, fr.z], [fr.w / 2, fr.y1, fr.z]], [[-bk.w / 2, bk.y0, bk.z], [-bk.w / 2, bk.y1, bk.z]], [[bk.w / 2, bk.y0, bk.z], [bk.w / 2, bk.y1, bk.z]], [[-fr.w / 2, fr.y0, fr.z], [fr.w / 2, fr.y0, fr.z]]]) bar(list, C0, P3(...a), P3(...b), 0.008);
  for (const sx of [-1, 1]) { bar(list, C0, P3(sx * 0.25, 0.14, -0.36), P3(sx * 0.2, 0.14, 0.44), 0.013); bar(list, C0, P3(sx * 0.25, 0.14, -0.36), P3(sx * bk.w / 2, bk.y0 + 0.02, bk.z + 0.02), 0.012); bar(list, C0, P3(sx * 0.2, 0.14, 0.42), P3(sx * fr.w / 2 * 0.9, fr.y0, fr.z - 0.04), 0.011); bar(list, C0, P3(sx * bk.w / 2, bk.y1, bk.z), P3(sx * 0.27, 1.04, -0.5), 0.011); }
  bar(list, C0, P3(-0.25, 0.14, -0.36), P3(0.25, 0.14, -0.36), 0.012); bar(list, C0, P3(-0.2, 0.14, 0.44), P3(0.2, 0.14, 0.44), 0.012);
  // the handle: a red plastic sleeve over the bar, the child seat's flap with its logo
  bar(list, C0, P3(-0.29, 1.04, -0.5), P3(0.29, 1.04, -0.5), 0.012);
  bar(list, std({ color: 0xc21f1a, roughness: 0.4 }), P3(-0.25, 1.04, -0.5), P3(0.25, 1.04, -0.5), 0.019, 12);
  pc(list, std({ map: canvasTex(128, 48, (x, w, h) => { x.fillStyle = '#c21f1a'; x.fillRect(0, 0, w, h); x.fillStyle = '#fff'; x.font = 'bold 22px Helvetica'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('QUICK STOP', w / 2, h / 2 + 1); }), roughness: 0.45 }), rb(0.42, 0.13, 0.012, 0.004), 0, 0.9, -0.405);
  // four casters: the fork and the wheel (the front pair swivel to follow; their own groups)
  U.casters = [];
  for (const [sx, z, sw] of [[-0.21, -0.33, false], [0.21, -0.33, false], [-0.17, 0.41, true], [0.17, 0.41, true]]) {
    const cg = new THREE.Group(); cg.position.set(sx, 0.14, z); g.add(cg);
    const cl = new Map(); pc(cl, K.steel, rb(0.04, 0.012, 0.05, 0.004), 0, -0.006, 0); for (const ox of [-0.017, 0.017]) pc(cl, K.steel, rb(0.004, 0.08, 0.04, 0.002), ox, -0.05, -0.012);
    const wh = new THREE.Group(); wh.position.set(0, -0.076, -0.018); cg.add(wh);
    const wl = new Map(); pc(wl, K.rubber, lathe(0.062, 0.03, 0.6, 0.4, 16), 0, 0, 0); pc(wl, std({ color: 0x7a7f86, roughness: 0.5 }), new THREE.CylinderGeometry(0.04, 0.04, 0.032, 12).rotateZ(Math.PI / 2), 0, 0, 0); flush(wl, wh, false);
    flush(cl, cg, false); U.casters.push({ g: cg, w: wh, sw });
  }
  flush(list, g, true);
  U.handle = V3(0, 1.04, -0.5); U.basketY = 0.55;
  return g;
}
// ---------------------------------------------------------------- THE HORSE (dog.js's rig: a horse's proportions, mane, tack)
const HORSE_COATS = [
  { name: 'bay', tan: [0.42, 0.24, 0.13], dark: [0.1, 0.07, 0.05], belly: [0.5, 0.32, 0.2], mane: 0x141010 },
  { name: 'chestnut', tan: [0.55, 0.3, 0.14], dark: [0.4, 0.2, 0.09], belly: [0.62, 0.38, 0.2], mane: 0x6a3416 },
  { name: 'grey', tan: [0.66, 0.65, 0.62], dark: [0.38, 0.37, 0.36], belly: [0.8, 0.8, 0.78], mane: 0x3a3a3a },
  { name: 'black', tan: [0.12, 0.1, 0.09], dark: [0.06, 0.05, 0.05], belly: [0.16, 0.13, 0.12], mane: 0x0a0909 },
];
const HSC = 2.15;   // the rig is a dog's (dog units): this many metres per unit
function buildHorse(i, scene) {
  const K = mats(), C = HORSE_COATS[i % HORSE_COATS.length];
  const breed = { sp: 'deer', id: 'horse', name: 'horse', ears: 'up', tan: C.tan, dark: C.dark, belly: C.belly, saddle: false, muzzle: 0.2, tailR: 0.03, tailL: 0.09, collar: null, scale: HSC, legK: 1.36, legR: 1.4, bodyW: 1.25, neckK: 1.75, neckTilt: 0.6 };
  const m = new DogModel(breed, scene);
  // a horse's build on the rig: a deep barrel, a thick crested neck, a long head; tall pointed ears standing up
  if (m.torso.children[0]) m.torso.children[0].scale.set(1.04, 1.18, 1.12);
  if (m.neck.children[0]) m.neck.children[0].scale.set(1.4, 1.1, 1.3);
  m.head.scale.set(1.15, 1.25, 1.65);
  for (const e of m.ears) { e.rotation.z = -e.userData.sd * 0.15; e.scale.set(0.45, 0.62, 1); }
  // the mane along the crest of the neck, the forelock, the long tail of hair
  const hair = std({ color: C.mane, roughness: 0.85 });
  { const ml = new Map(), th = breed.neckTilt, nk = breed.neckK; for (let k = 0; k < 10; k++) { const t = k / 9, al = 0.02 + t * (0.16 * nk + 0.06), r = 0.072 - t * 0.012; pc(ml, hair, new THREE.SphereGeometry(1, 8, 6), 0, al * Math.cos(th) + r * Math.sin(th), al * Math.sin(th) - r * Math.cos(th), th, 0, 0, 0.016, 0.045, 0.034); }
    flush(ml, m.neck, true); }
  { const tl = new Map(); pc(tl, hair, new THREE.ConeGeometry(0.05, 0.36, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.17), 0, -0.01, -0.04, -0.12, 0, 0, 1, 0.9, 1); pc(tl, hair, new THREE.ConeGeometry(0.035, 0.3, 8).rotateX(Math.PI / 2).translate(0, 0, -0.12), 0, 0, -0.05); flush(tl, m.tail[0], true); }
  // the tack: a saddle blanket, the saddle (seat, pommel, cantle), girth; stirrups on their leathers; the bridle
  const pad = std({ map: canvasTex(64, 64, (x, w, h) => { x.fillStyle = ['#6a1e1a', '#1e3a5a', '#2a4a2a', '#5a4a1e'][i % 4]; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(230,210,160,0.7)'; x.lineWidth = 3; x.strokeRect(4, 4, w - 8, h - 8); x.fillStyle = 'rgba(0,0,0,0.15)'; for (let k = 0; k < 300; k++) x.fillRect(Math.random() * w, Math.random() * h, 1, 1); }), roughness: 0.95 });
  const sg = new THREE.Group(); sg.position.set(0, 0.185, 0.02); m.torso.add(sg);
  const sl = new Map();
  pc(sl, pad, rb(0.29, 0.012, 0.2, 0.006), 0, -0.004, 0, 0, 0, 0);
  for (const sx of [-1, 1]) pc(sl, pad, rb(0.012, 0.11, 0.2, 0.005), sx * 0.142, -0.052, 0, 0, 0, sx * 0.12);
  pc(sl, K.leather, rb(0.15, 0.02, 0.17, 0.01), 0, 0.012, -0.005);
  pc(sl, K.leather, rb(0.11, 0.05, 0.035, 0.012), 0, 0.03, 0.08, -0.3);    // pommel
  pc(sl, K.leather, rb(0.15, 0.05, 0.03, 0.012), 0, 0.035, -0.085, 0.35);   // cantle
  pc(sl, K.leather, new THREE.CylinderGeometry(0.008, 0.01, 0.04, 8), 0, 0.06, 0.095);   // the horn
  for (const sx of [-1, 1]) pc(sl, K.leather, rb(0.01, 0.06, 0.12, 0.004), sx * 0.085, -0.008, 0.0, 0, 0, sx * 0.35);   // the fenders
  pc(sl, K.leather, new THREE.TorusGeometry(0.16, 0.008, 4, 20, Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI), 0, -0.02, 0.06, 0, 0, 0, 1, 1.25, 1);   // girth
  flush(sl, sg, true);
  const stirrups = [];
  for (const sx of [-1, 1]) {
    const s = new THREE.Group(); s.position.set(sx * 0.16, -0.27, 0.02); sg.add(s);
    const st = new Map(); bar(st, K.leather, P3(-sx * 0.04, 0.27, 0), P3(0, 0.03, 0), 0.004, 4);
    pc(st, K.steel, new THREE.TorusGeometry(0.026, 0.0045, 5, 12, Math.PI).rotateX(Math.PI), 0, 0.016, 0, 0, Math.PI / 2, 0);
    pc(st, K.steel, rb(0.006, 0.006, 0.05, 0.002), 0, -0.005, 0); flush(st, s, false); stirrups.push(s);
  }
  { const bl = new Map(); const strap = K.leather;
    pc(bl, strap, new THREE.TorusGeometry(0.062, 0.005, 4, 16).rotateY(Math.PI / 2), 0, 0.02, 0.03, 0, 0, 0, 1, 1.05, 1);   // the headstall behind the ears
    pc(bl, strap, new THREE.TorusGeometry(0.05, 0.005, 4, 16), 0, -0.012, 0.15, 0, 0, 0, 1, 0.8, 1);   // noseband
    pc(bl, K.steel, new THREE.TorusGeometry(0.014, 0.003, 4, 10).rotateY(Math.PI / 2), 0.04, -0.03, 0.2); pc(bl, K.steel, new THREE.TorusGeometry(0.014, 0.003, 4, 10).rotateY(Math.PI / 2), -0.04, -0.03, 0.2);
    flush(bl, m.head, false); }
  const reinM = new THREE.LineBasicMaterial({ color: 0x2a160a }); const reinG = new THREE.BufferGeometry(); reinG.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(3 * 6), 3));
  const reins = new THREE.Line(reinG, reinM); reins.frustumCulled = false; scene.add(reins);
  m.root.userData.horse = true;
  return { m, saddle: sg, stirrups, reins, coat: C };
}
// ---------------------------------------------------------------- ARMORED TRUCK (an MRAP-style 4×4 with a ring-mounted .50)
function camoTex(desert) {
  return canvasTex(512, 512, (x, w, h) => {
    const base = desert ? '#a8916a' : '#434b30'; x.fillStyle = base; x.fillRect(0, 0, w, h);
    const cols = desert ? ['#927b54', '#bba57e', '#6e5c40'] : ['#363d27', '#55533c', '#23261c'];
    for (let k = 0; k < 110; k++) { x.fillStyle = cols[k % cols.length]; x.beginPath(); const cx = Math.random() * w, cy = Math.random() * h, r = 12 + Math.random() * 34; for (let a = 0; a < 6.3; a += 0.45) { const rr = r * (0.55 + Math.random() * 0.5); x.lineTo(cx + Math.cos(a) * rr * 1.5, cy + Math.sin(a) * rr); } x.fill(); }
    x.fillStyle = 'rgba(70,58,40,0.2)'; for (let k = 0; k < 900; k++) x.fillRect(Math.random() * w, h * 0.55 + Math.random() * h * 0.45, 2 + Math.random() * 3, 1);   // road dust low down
    x.fillStyle = 'rgba(0,0,0,0.08)'; for (let k = 0; k < 1600; k++) x.fillRect(Math.random() * w, Math.random() * h, 1, 1);
  }, [1, 1]);
}
function stencilTex(lines, w = 256, h = 96) { return canvasTex(w, h, (x) => { x.clearRect(0, 0, w, h); x.fillStyle = 'rgba(235,232,220,0.92)'; x.font = `bold ${Math.round(h / (lines.length + 0.6))}px "Courier New", monospace`; x.textAlign = 'center'; x.textBaseline = 'middle'; lines.forEach((t, k) => x.fillText(t, w / 2, h * (k + 0.8) / (lines.length + 0.6))); }); }
function buildArmored(desert, unit) {
  const K = mats(), g = new THREE.Group(), U = g.userData, list = new Map();
  const camo = std({ map: camoTex(desert), roughness: 0.8, metalness: 0.15 });
  const plate = std({ color: desert ? 0x8a7650 : 0x3c452a, roughness: 0.7, metalness: 0.3 });
  const glass = std({ color: 0x15201e, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.88, envMapIntensity: 1.6 });
  const mark = std({ map: stencilTex(['U.S. ARMY', unit]), transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
  const star = std({ map: canvasTex(128, 128, (x, w, h) => { x.clearRect(0, 0, w, h); x.fillStyle = 'rgba(30,30,24,0.85)'; x.beginPath(); for (let k = 0; k < 10; k++) { const a = -Math.PI / 2 + k * Math.PI / 5, r = k % 2 ? 22 : 54; x.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); } x.fill(); }), transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -2 });
  // the V-hull: a side profile extruded across, a narrower belly under it
  const prof = [[-3.05, 0.95], [-3.1, 1.55], [-3.05, 2.62], [1.25, 2.62], [1.75, 2.05], [3.05, 1.82], [3.18, 1.45], [3.1, 0.95]];
  const s = new THREE.Shape(); s.moveTo(prof[0][0], prof[0][1]); for (const [a, b] of prof.slice(1)) s.lineTo(a, b); s.closePath();
  const body = new THREE.ExtrudeGeometry(s, { depth: 2.36, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }).translate(0, 0, -1.18).rotateY(-Math.PI / 2);
  { const p = body.attributes.position, n = body.attributes.normal, uv = body.attributes.uv; for (let k = 0; k < p.count; k++) { const x = p.getX(k), y = p.getY(k), z = p.getZ(k); if (Math.abs(n.getX(k)) > 0.6) uv.setXY(k, (z + 3.2) / 3.2, y / 2.7); else if (Math.abs(n.getY(k)) > 0.6) uv.setXY(k, (z + 3.2) / 3.2, x / 2.4 + 0.5); else uv.setXY(k, x / 2.4 + 0.5 + z * 0.1, y / 2.7); } }
  (list.get(camo) || list.set(camo, []).get(camo)).push(body);
  const vs = new THREE.Shape(); vs.moveTo(-1.1, 0.95); vs.lineTo(1.1, 0.95); vs.lineTo(0.3, 0.55); vs.lineTo(-0.3, 0.55); vs.closePath();
  pc(list, plate, new THREE.ExtrudeGeometry(vs, { depth: 5.6, bevelEnabled: false }).translate(0, 0, -2.8));
  // wheel arches (fenders), the bumper with a winch, grille guard, side steps, rear door with the spare
  for (const z of [2.0, -1.9]) for (const sx of [-1, 1]) pc(list, plate, new THREE.CylinderGeometry(0.74, 0.74, 0.34, 18, 1, true, 0, Math.PI).rotateZ(Math.PI / 2).rotateX(Math.PI / 2 * 0), sx * 1.12, 0.62, z, 0, 0, 0);
  pc(list, K.dark, rb(2.5, 0.3, 0.3, 0.05), 0, 0.82, 3.2); pc(list, K.steel, new THREE.CylinderGeometry(0.11, 0.11, 0.5, 14).rotateZ(Math.PI / 2), 0, 0.82, 3.33);
  for (let k = -3; k <= 3; k++) bar(list, K.dark, P3(k * 0.22, 1.0, 3.28), P3(k * 0.22, 1.72, 3.2), 0.025);
  bar(list, K.dark, P3(-0.75, 1.72, 3.2), P3(0.75, 1.72, 3.2), 0.03); bar(list, K.dark, P3(-0.75, 1.0, 3.28), P3(0.75, 1.0, 3.28), 0.03);
  for (const sx of [-1, 1]) { pc(list, K.dark, rb(0.32, 0.06, 0.7, 0.02), sx * 1.32, 0.75, 0.35); pc(list, K.dark, rb(0.32, 0.06, 0.6, 0.02), sx * 1.32, 1.1, 0.35); }
  pc(list, plate, rb(1.2, 1.4, 0.08, 0.03), 0, 1.75, -3.14);                         // rear door
  pc(list, K.tyre, lathe(0.52, 0.32, 0.6, 0.55, 24).rotateY(Math.PI / 2), 0.62, 1.75, -3.36);   // the spare on the door
  // headlights in their cages, tail lamps, mirrors, antenna whips, jerry cans, the stencils
  const lampM = std({ color: 0xfff5dc, emissive: 0x000000, roughness: 0.1, metalness: 0.3 }); U.lampM = lampM;
  const tailM = std({ color: 0x8a1410, emissive: 0x3a0000, roughness: 0.2 });
  for (const sx of [-1, 1]) {
    pc(list, lampM, new THREE.CylinderGeometry(0.11, 0.11, 0.06, 14).rotateX(Math.PI / 2), sx * 0.95, 1.55, 3.2);
    for (let k = -1; k <= 1; k++) bar(list, K.dark, P3(sx * 0.95 + k * 0.06, 1.42, 3.27), P3(sx * 0.95 + k * 0.06, 1.68, 3.27), 0.008);
    pc(list, tailM, rb(0.14, 0.09, 0.04, 0.01), sx * 1.0, 1.25, -3.1);
    bar(list, K.dark, P3(sx * 1.2, 2.1, 1.65), P3(sx * 1.55, 2.25, 1.75), 0.02); pc(list, K.dark, rb(0.05, 0.38, 0.22, 0.02), sx * 1.6, 2.15, 1.75);
    bar(list, K.black, P3(sx * 1.05, 2.62, -2.8), P3(sx * 1.15, 5.0, -2.95), 0.008, 5, 0.004);
    for (const z of [-0.9, -1.35]) pc(list, std({ color: 0x3c4a28, roughness: 0.6, metalness: 0.4 }), rb(0.14, 0.44, 0.32, 0.03), sx * 1.29, 1.55, z);
    pc(list, mark, new THREE.PlaneGeometry(1.4, 0.52), sx * 1.245, 1.62, 0.2, 0, sx * Math.PI / 2);
    pc(list, star, new THREE.PlaneGeometry(0.62, 0.62), sx * 1.245, 2.12, -1.4, 0, sx * Math.PI / 2);
  }
  pc(list, mark, new THREE.PlaneGeometry(1.2, 0.45), 0, 1.86, 2.5, -Math.PI / 2 + 0.17);
  // the windows: thick armoured glass set in heavy frames
  { const q = new THREE.PlaneGeometry(2.0, 0.66); q.rotateX(-0.83); q.translate(0, 2.33, 1.5); list.set(glass, [q]); }   // the windscreen, raked back
  for (const sx of [-1, 1]) for (const z of [1.0, 0.05]) { const q = new THREE.PlaneGeometry(0.62, 0.5); q.rotateY(sx * Math.PI / 2); q.translate(sx * 1.262, 2.25, z); list.get(glass).push(q); pc(list, K.dark, rb(0.04, 0.6, 0.72, 0.02), sx * 1.235, 2.25, z); }
  // the roof: the hatch ring the turret turns on
  pc(list, K.dark, new THREE.TorusGeometry(0.62, 0.07, 8, 28).rotateX(Math.PI / 2), 0, 2.66, -0.4);
  pc(list, plate, rb(0.8, 0.1, 1.1, 0.03), 0, 2.67, -2.3);
  flush(list, g, true);
  // wheels (their own groups: they turn, the front pair steers)
  U.wheels = [];
  for (const [sx, z, f] of [[-1, 2.0, true], [1, 2.0, true], [-1, -1.9, false], [1, -1.9, false]]) {
    const hub = new THREE.Group(); hub.position.set(sx * 1.02, 0.58, z); g.add(hub);
    const spin = new THREE.Group(); hub.add(spin);
    const wl = new Map(); pc(wl, K.tyre, lathe(0.58, 0.42, 0.45, 0.42, 26), 0, 0, 0); pc(wl, K.dark, new THREE.CylinderGeometry(0.255, 0.255, 0.34, 18).rotateZ(Math.PI / 2), 0, 0, 0);
    for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; pc(wl, K.steel, new THREE.CylinderGeometry(0.02, 0.02, 0.05, 6).rotateZ(Math.PI / 2), sx * 0.18, Math.cos(a) * 0.17, Math.sin(a) * 0.17); }
    pc(wl, K.dark, new THREE.CylinderGeometry(0.1, 0.12, 0.12, 10).rotateZ(Math.PI / 2), sx * 0.2, 0, 0);
    flush(wl, spin, true); U.wheels.push({ hub, spin, f });
  }
  // the turret: a ring that turns (yaw), the gun shield, the .50 on a cradle that elevates (pitch)
  const tur = new THREE.Group(); tur.position.set(0, 2.7, -0.4); g.add(tur);
  const tl = new Map();
  pc(tl, plate, rb(1.3, 0.62, 0.05, 0.02), 0, 0.36, 0.48, -0.12);
  for (const sx of [-1, 1]) pc(tl, plate, rb(0.05, 0.55, 0.7, 0.02), sx * 0.66, 0.33, 0.16, 0, sx * 0.35);
  pc(tl, K.dark, new THREE.CylinderGeometry(0.06, 0.08, 0.36, 10), 0, 0.18, 0.25);   // the pintle
  flush(tl, tur, true);
  const cradle = new THREE.Group(); cradle.position.set(0, 0.4, 0.25); tur.add(cradle);
  const gl = new Map();
  pc(gl, K.dark, rb(0.16, 0.16, 0.62, 0.02), 0, 0, -0.05);                // receiver
  pc(gl, K.dark, new THREE.CylinderGeometry(0.045, 0.045, 0.35, 12).rotateX(Math.PI / 2), 0, 0.0, 0.42);   // barrel jacket
  pc(gl, K.steel, new THREE.CylinderGeometry(0.022, 0.022, 0.75, 10).rotateX(Math.PI / 2), 0, 0.0, 0.85);  // the barrel
  pc(gl, K.dark, new THREE.CylinderGeometry(0.035, 0.03, 0.1, 10).rotateX(Math.PI / 2), 0, 0, 1.25);       // flash hider
  for (const sx of [-1, 1]) bar(gl, K.dark, P3(sx * 0.07, -0.02, -0.38), P3(sx * 0.09, -0.08, -0.5), 0.016);   // spade grips
  pc(gl, std({ color: 0x4a5430, roughness: 0.6, metalness: 0.4 }), rb(0.13, 0.17, 0.28, 0.02), -0.17, -0.06, 0.02);   // the ammo can
  flush(gl, cradle, true);
  U.turret = tur; U.cradle = cradle; U.muzzleZ = 1.3; U.grips = [V3(-0.09, -0.08, -0.52), V3(0.09, -0.08, -0.52)];
  U.hx = 1.28; U.hz = 3.25; U.seat = V3(0.5, 1.45, 1.15); U.wheel = V3(0.5, 1.95, 1.62);
  // the steering wheel in the cab (you can just see it through the glass)
  const sw = new THREE.Group(); sw.position.copy(U.wheel); sw.rotation.x = 0.9; g.add(sw);
  { const sl = new Map(); pc(sl, K.black, new THREE.TorusGeometry(0.2, 0.018, 6, 20), 0, 0, 0); pc(sl, K.black, rb(0.36, 0.03, 0.03, 0.01), 0, 0, 0); flush(sl, sw, false); }
  U.sw = sw;
  return g;
}
// ---------------------------------------------------------------- RIDE-ON MOWER (a little lawn tractor)
function buildMower() {
  const K = mats(), g = new THREE.Group(), U = g.userData, list = new Map();
  const body = std({ color: 0x2f7a2a, roughness: 0.35, metalness: 0.25 }), yel = std({ color: 0xf0c020, roughness: 0.45 });
  const decal = std({ map: canvasTex(256, 64, (x, w, h) => { x.fillStyle = '#2f7a2a'; x.fillRect(0, 0, w, h); x.fillStyle = '#f0c020'; x.font = 'bold 30px Helvetica'; x.textBaseline = 'middle'; x.fillText('GREENACRE', 10, h / 2 - 2); x.font = 'bold 16px Helvetica'; x.fillText('42"', 200, h / 2); x.fillRect(0, h - 8, w, 4); }), roughness: 0.4 });
  // the hood (rounded, sloping to the grille), the frame, foot boards, rear fenders and the seat
  const hs = new THREE.Shape(); hs.moveTo(0.15, 0.42); hs.lineTo(0.15, 0.78); hs.quadraticCurveTo(0.2, 0.84, 0.35, 0.82); hs.lineTo(0.88, 0.7); hs.quadraticCurveTo(0.96, 0.66, 0.96, 0.58); hs.lineTo(0.94, 0.42); hs.closePath();
  const hood = new THREE.ExtrudeGeometry(hs, { depth: 0.5, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.04, bevelSegments: 3 }).translate(0, 0, -0.25).rotateY(-Math.PI / 2);
  (list.get(body) || list.set(body, []).get(body)).push(hood);
  for (const sx of [-1, 1]) pc(list, decal, new THREE.PlaneGeometry(0.5, 0.12), sx * 0.297, 0.62, 0.55, 0, sx * Math.PI / 2);
  pc(list, K.dark, rb(0.44, 0.22, 0.03, 0.01), 0, 0.56, 0.99, 0.1);   // grille
  for (const sx of [-1, 1]) pc(list, std({ color: 0xfff6d8, emissive: 0x000000, roughness: 0.1 }), new THREE.CylinderGeometry(0.045, 0.045, 0.03, 12).rotateX(Math.PI / 2 - 0.1), sx * 0.14, 0.67, 0.985);
  pc(list, K.dark, rb(0.56, 0.08, 1.4, 0.02), 0, 0.33, 0.12);
  for (const sx of [-1, 1]) pc(list, std({ color: 0x1a1a1a, roughness: 0.9 }), rb(0.16, 0.03, 0.5, 0.01), sx * 0.32, 0.38, 0.15);
  pc(list, body, rb(0.72, 0.06, 0.5, 0.03), 0, 0.6, -0.42);
  for (const sx of [-1, 1]) pc(list, body, new THREE.CylinderGeometry(0.33, 0.33, 0.24, 18, 1, true, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2), sx * 0.36, 0.3, -0.42);
  pc(list, std({ color: 0x1b1b1b, roughness: 0.75 }), rb(0.42, 0.08, 0.4, 0.04), 0, 0.7, -0.38);
  pc(list, std({ color: 0x1b1b1b, roughness: 0.75 }), rb(0.42, 0.36, 0.07, 0.04), 0, 0.9, -0.6, -0.15);
  pc(list, K.dark, rb(0.08, 0.32, 0.06, 0.02), 0, 0.5, -0.4);
  // the steering column and the dash; the cutting deck under the middle with its discharge chute (right side)
  bar(list, K.dark, P3(0, 0.72, 0.18), P3(0, 0.98, 0.0), 0.025);
  pc(list, yel, new THREE.CylinderGeometry(0.5, 0.53, 0.14, 24), 0, 0.17, 0.12, 0, 0, 0, 1.1, 1, 0.62);
  pc(list, yel, rb(0.3, 0.12, 0.26, 0.03), 0.62, 0.16, 0.1, 0, 0.3, -0.25);
  pc(list, K.dark, rb(0.14, 0.04, 0.3, 0.01), 0.3, 0.27, -0.05);   // the deck lift lever's slot
  pc(list, K.chrome, new THREE.CylinderGeometry(0.02, 0.02, 0.16, 8), 0.36, 0.95, -0.15);   // the fuel cap
  flush(list, g, true);
  const sw = new THREE.Group(); sw.position.set(0, 1.0, -0.02); sw.rotation.x = -0.75; g.add(sw);
  { const sl = new Map(); pc(sl, K.black, new THREE.TorusGeometry(0.15, 0.015, 6, 20), 0, 0, 0); pc(sl, K.black, rb(0.28, 0.025, 0.025, 0.008), 0, 0, 0); pc(sl, yel, new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10).rotateX(Math.PI / 2), 0, 0, 0); flush(sl, sw, false); }
  U.wheels = [];
  for (const [sx, z, r, w, f] of [[-0.36, 0.72, 0.17, 0.14, true], [0.36, 0.72, 0.17, 0.14, true], [-0.4, -0.42, 0.27, 0.2, false], [0.4, -0.42, 0.27, 0.2, false]]) {
    const hub = new THREE.Group(); hub.position.set(sx, r, z); g.add(hub); const spin = new THREE.Group(); hub.add(spin);
    const wl = new Map(); pc(wl, K.tyre, lathe(r, w, 0.6, 0.6, 22), 0, 0, 0); pc(wl, yel, new THREE.CylinderGeometry(r * 0.58, r * 0.58, w * 0.9, 16).rotateZ(Math.PI / 2), 0, 0, 0); flush(wl, spin, true);
    U.wheels.push({ hub, spin, f, r });
  }
  U.sw = sw; U.seat = V3(0, 0.76, -0.36); U.hx = 0.5; U.hz = 0.85;
  return g;
}

// ============================================================================================ THE RIDES ON EACH MAP
// [kind, x, z, yaw] — the first free spot round each (found the same way on every machine: online they're the same)
const PLANS = {
  maple: [['skate', -69.0, 42.2, Math.PI / 2], ['skate', -67.4, 41.7, Math.PI / 2 + 0.25], ['scooter', -14.5, 5.2, Math.PI / 2], ['cart', 15.5, -8.6, 0.2], ['cart', 25.5, -8.8, -0.3],
    ['mower', -38.5, 9.6, Math.PI / 2], ['armored', -3.0, -86, Math.PI],
    ['skate', -52.0, 7.6, 0.4], ['skate', -21.6, -13.8, 2.2], ['skate', 23.5, -10.4, -0.6]],   /* [w9] integration: the old act/maple.js boards (home drive, playground path, the store) — appended: saved indices stay put */
  desert: [['horse', -8, 5, Math.PI / 2], ['horse', -10, 9, Math.PI / 2 + 0.3], ['cart', -9, -9, 0.4], ['horse', -58, 42, 0]],
  jungle: [['horse', 50, 88, -Math.PI / 2], ['horse', -80, 56, 0.5], ['horse', -62, -30, 2.4]],
  prison: [['armored', 44, 112, Math.PI], ['cart', -10, 90, 0], ['skate', 30, 116, 0]],
  stadium: [['skate', 8, -84, 0.3], ['scooter', 11, -86, -0.4], ['cart', -12, -86, 0.6], ['cart', -10.5, -87.2, 0.2], ['skate', -4, -88, 1.2]],
};
const SIZE = { skate: { hx: 0.15, hz: 0.42 }, scooter: { hx: 0.27, hz: 0.45 }, cart: { hx: 0.3, hz: 0.52 }, horse: { hx: 0.36, hz: 1.2 }, armored: { hx: 1.32, hz: 3.3 }, mower: { hx: 0.52, hz: 0.86 } };
function clearAt(x, z, r, y = 0) {
  const w = W(); if (w.houseAt(x, z)) return false;
  if (w.roofY && w.roofY(x, z) !== null) return false;
  const p = { x, z, gy: y }; w.collide(p, r); if (Math.hypot(p.x - x, p.z - z) > 0.01) return false;
  return true;
}
function freeFor(kind, x, z, yaw) {
  const w = W(), S = SIZE[kind], Bd = w.bounds, m = kind === 'armored' ? 8 : 5;
  if (x < Bd.x0 + m || x > Bd.x1 - m || z < Bd.z0 + m || z > Bd.z1 - m) return false;
  const r = S.hx + 0.2, R = { x, z, yaw }, g0 = w.groundY(x, z, 0, true);
  for (let lz = -S.hz + r * 0.6; lz <= S.hz - r * 0.6 + 1e-6; lz += Math.max(0.25, r)) { const p = toWorld(R, 0, lz); if (!clearAt(p.x, p.z, r)) return false; if (Math.abs(w.groundY(p.x, p.z, 0, true) - g0) > (kind === 'armored' ? 0.35 : 0.12)) return false; }
  { const ahead = { mower: 4, armored: 7, horse: 6, cart: 1.2, scooter: 2, skate: 2 }[kind] || 1;   // (room to ride off forward)
    for (let d = S.hz + 0.4; d <= S.hz + ahead; d += 0.8) { const p = toWorld(R, 0, d); if (!clearAt(p.x, p.z, r)) return false; } }
  for (const D of w.doors || []) { const dx = (D.x ?? (D.p && D.p.x)), dz = (D.z ?? (D.p && D.p.z)); if (dx != null && Math.hypot(dx - x, dz - z) < 2 + S.hz) return false; }
  for (const c of w.containers || []) if (c.x != null && Math.hypot(c.x - x, c.z - z) < 1.0 + S.hz && !c.car) return false;
  for (const O of rides) if (Math.hypot(O.x - x, O.z - z) < S.hz + SIZE[O.rk].hz + 0.8) return false;
  for (const V of (H && H.cars) || []) if (Math.hypot(V.x - x, V.z - z) < S.hz + 3.2) return false;
  for (const B of (H && H.bikes) || []) if (Math.hypot(B.x - x, B.z - z) < S.hz + 1.2) return false;
  if (w.mapId === 'jungle' && w.terrainH && w.terrainH(x, z) < -0.3) return false;   // (not in the river)
  if ((kind === 'skate' || kind === 'scooter') && roughAt(x, z, 0)) return false;   // (wheels like it smooth: paving, a car park)
  return true;
}
function findSpot(kind, x0, z0, yaw0) {
  for (const R of [0, 1, 2, 3, 4.5, 6, 8, 10, 13, 16, 20, 25]) for (let i = 0; i < (R ? 12 : 1); i++) {
    const a = i / 12 * Math.PI * 2 + R * 0.7, x = x0 + Math.sin(a) * R, z = z0 + Math.cos(a) * R;
    for (const dy of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) { const yaw = yaw0 + dy; if (freeFor(kind, x, z, yaw)) return { x, z, yaw }; }
  }
  return null;
}
function addRide(kind, p, n) {
  const w = W(), y = w.groundY(p.x, p.z, 0, true);
  const R = { ride: true, rk: kind, kind: 'bike', x: p.x, z: p.z, y, yaw: p.yaw, v: 0, vs: 0, steer: 0, yr: 0, home: { x: p.x, z: p.z, yaw: p.yaw }, remoteT: 0, remote: null, n, hx: SIZE[kind].hx, hz: SIZE[kind].hz, useY: 0.6 };
  if (kind === 'skate') { R.g = buildSkate(n); R.useY = 0.2; R.airb = false; R.vy = 0; R.pitch = 0; R.roll = 0; R.spin = 0; R.crouch = 0; }
  else if (kind === 'scooter') { R.g = buildScooter(n); R.useY = 0.7; R.spin = 0; R.pitch = 0; R.roll = 0; }
  else if (kind === 'cart') { R.g = buildCart(n); R.useY = 0.95; R.spin = 0; R.roll = 0; }
  else if (kind === 'horse') { const h = buildHorse(n, E.scene); R.h = h; R.g = h.m.root; R.useY = 1.3; R.gait = 0; R.fear = 0; R.rear = 0; R.ph = 0; R.hp = 100; R.name = h.coat.name; }
  else if (kind === 'armored') { R.g = buildArmored(w.mapId === 'desert', w.mapId === 'prison' ? 'NG-07 HQ' : '3/112 INF'); R.kind = 'truck'; R.motor = true; R.useY = 1.2; R.tYaw = 0; R.tPitch = 0; R.hp = 1500; R.fuel = 1; R.rpm = 0; R.belt = 100; R.seat = 0; R.spin = 0; R.pitch = 0; R.roll = 0; }
  else if (kind === 'mower') { R.g = buildMower(); R.motor = true; R.useY = 0.8; R.blades = true; R.fuel = 0.8; R.rpm = 0; R.spin = 0; }
  if (R.g.parent !== E.scene) E.scene.add(R.g);
  R.y = groundFor(R);
  look(R, 0);
  rides.push(R);
  return R;
}
function disposeRide(R) {
  if (R.snd) for (const k in R.snd) { try { R.snd[k] && R.snd[k].stop && R.snd[k].stop(0.05); } catch { } }
  if (R.h) { try { R.h.m.dispose(); } catch { } if (R.h.reins.parent) R.h.reins.parent.remove(R.h.reins); }
  else if (R.g && R.g.parent) R.g.parent.remove(R.g);
}
function groundFor(R, x = R.x, z = R.z, y = R.y || 0) { return W().groundY(x, z, (y || 0) + 0.35, R.rk === 'horse' || R.rk === 'armored'); }

// ============================================================================================ SET-UP (drive.js initDrive)
export function init(env, helpers) {
  E = env; H = helpers;
  for (const R of rides) disposeRide(R);
  rides.length = 0; cur = null; rider = null; CART = null; PASS = null; MOW.reset();
  const id = W().mapId || 'maple', plan = PLANS[id] || [];
  if (!DogModel && plan.some(q => q[0] === 'horse')) { const w0 = env.world; DOGP.then(() => { if (E === env && env.world === w0 && !rides.length) init(env, helpers); }); return; }   // (the same order on every machine)
  const cnt = {};
  for (const [kind, x, z, yaw] of plan) {
    const p = findSpot(kind, x, z, yaw); if (!p) continue;
    cnt[kind] = (cnt[kind] || 0) + 1;
    try { addRide(kind, p, cnt[kind] - 1); } catch (e) { console.error('[w9] ride', kind, e); }
  }
  rides.forEach((R, i) => { R.idx = i; });
  hooks(); ui();
  try { window.ZA_RIDES = API; } catch { }
  try { if (ACTA && ACTA.refresh) ACTA.refresh(); } catch { }   // (the one-button spots: where they are now)
}
export function setAct(A) { ACTA = A; }

// ============================================================================================ WHAT THE ONE BUTTON OFFERS (act/rides.js)
const NAMES = { skate: 'skateboard', scooter: 'kick scooter', cart: 'shopping cart', horse: 'horse', armored: 'armored truck', mower: 'ride-on mower' };
const remoteOn = (R, seat = -1) => { if (!online()) return null; try { return NET.players().find(p => !p.me && p.veh && ((p.veh[0] === 'rd' && rides[p.veh[1]] === R && (seat < 0 || (p.veh[9] | 0) === seat || R.rk !== 'armored')) || (p.veh[0] === 'b' && p.veh[1] === 900 + R.idx))) || null; } catch { return null; } };
const seatTaken = (R, seat) => { if (!online()) return false; try { const pl = NET.players(); return pl.some(p => !p.me && ((p.veh && p.veh[0] === 'rdp' && (p.veh[2] | 0) === seat && pl.some(q => q.id === p.veh[1] && q.veh && q.veh[1] === R.idx)) || (p.veh && p.veh[0] === 'rd' && rides[p.veh[1]] === R && (p.veh[9] | 0) === seat))); } catch { return false; } };
function reachOf(R, seat) { return R.rk === 'armored' ? (seat ? 3.4 : 2.3) : R.rk === 'horse' ? 2.4 : R.rk === 'mower' ? 1.9 : 1.7; }
export function spotPoint(R, seat = 0) {   // where the chooser points at it
  if (R.rk === 'armored') { const p = seat ? toWorld(R, 0, -0.4) : toWorld(R, R.hx + 0.1, 1.15); return { x: p.x, z: p.z, y: seat ? 2.9 : 1.6 }; }
  if (R.rk === 'horse') { const p = toWorld(R, 0.35, 0.05); return { x: p.x, z: p.z, y: 1.35 }; }
  if (R.rk === 'cart') { const p = toWorld(R, 0, -0.3); return { x: p.x, z: p.z, y: 0.95 }; }
  return { x: R.x, z: R.z, y: R.useY };
}
export function offer(R, seat, P) {   // → null (nothing), or { label, sub, reason? }
  if (!R || !P || !P.alive || R.loose > 0) return null;
  const sp = spotPoint(R, seat), d = Math.hypot(P.s.pos.x - sp.x, P.s.pos.z - sp.z);
  if (d > reachOf(R, seat)) return null;
  if (cur || (CART && R.rk !== 'cart')) return null;
  const t = isTouch(), nm = NAMES[R.rk];
  if (R.rk === 'cart') {
    if (CART && CART.R === R) return { label: 'Let go of the cart', sub: 'it stays where it is', bias: -5 };
    if (CART) return null;
    const by = remoteOn(R);
    if (by) { if (!by.alive || seatTaken(R, 0)) return null; return { label: `Climb into the cart with ${by.name} pushing`, sub: t ? 'ride in the basket · EXIT climbs out · you can shoot from it' : 'ride in the basket · E climbs out · you can shoot from it', bias: -0.2 }; }
    return { label: 'Push the shopping cart', sub: t ? 'walk to push it · USE lets go · it rams the dead aside' : 'walk to push it · E lets go · it rams the dead aside' };
  }
  if (R.rk === 'armored') {
    const by = remoteOn(R);
    if (seat === 1) { if (by) { if (seatTaken(R, 1) || (by.veh && (by.veh[9] | 0) === 1)) return null; return { label: `Man the turret (${by.name} is driving)`, sub: t ? 'the .50 cal on the roof · FIRE shoots · aim with the view' : 'the .50 cal on the roof · hold the mouse to fire', bias: -0.1 }; }
      return { label: 'Climb up to the turret', sub: t ? '.50 cal · FIRE shoots · SEAT goes down to drive' : '.50 cal · hold the mouse to fire · T: down to the wheel' }; }
    if (by) return null;
    return { label: 'Drive the armored truck', sub: t ? 'slow and very tough · GAS / BRAKE · SEAT: the roof turret' : 'slow and very tough · W / S drive · A / D steer · T: the roof turret · E get out' };
  }
  if (remoteOn(R)) return null;
  if (R.rk === 'skate') return { label: 'Ride the skateboard', sub: t ? 'GAS pushes off · JUMP: ollie (onto a kerb or rail: grind) · EXIT steps off' : 'W push · A / D carve · S brake · Space ollie (land on a kerb or rail to grind) · E step off' };
  if (R.rk === 'scooter') return { label: 'Ride the kick scooter', sub: t ? 'GAS kicks · BRAKE steps on the fender · EXIT steps off' : 'W kick · A / D steer · S brake · Space hop · E step off' };
  if (R.rk === 'horse') return { label: `Get on the ${R.name} horse`, sub: t ? 'GAS: faster gait · BRAKE: slower · JUMP: jump · FIRE: shoot from the saddle' : 'W faster gait · S slower · Shift gallop · Space jump · hold a gun to shoot from the saddle' };
  if (R.rk === 'mower') return { label: 'Ride the mower', sub: t ? 'GAS / BRAKE · the stick steers · DRIFT lifts the deck' : 'W / S drive · A / D steer · Space: blades up / down · E get off' };
  return null;
}
export function use(R, seat, P) {
  const o = offer(R, seat, P); if (!o) return false;
  if (R.rk === 'cart') { if (CART && CART.R === R) { letGo(); return true; } const by = remoteOn(R); if (by) return passengerOn(by.id, R, 0, P); return startPush(R, P); }
  if (R.rk === 'armored') { const by = remoteOn(R); if (by) return passengerOn(by.id, R, 1, P); return enter(P, R, seat); }
  return enter(P, R, 0);
}

// ============================================================================================ GETTING ON AND OFF
function enter(P, R, seat = 0) {
  if (!E || !P || cur || CART || R.loose > 0) return false;
  if (!H.seize(R, P)) return false;
  cur = R; rider = P; R.seat = seat; KEYS.tp = KEYS.wp = KEYS.sp = false; R.exitHeld = true; R.wantOut = false; R.jHeld = true; R.upHeld = true; R.dnHeld = true; R.tHeld = true;
  P.s.vel.set(0, 0, 0); P.s.speed = 0; P.s.resetActs && P.s.resetActs();
  const sx = P.s.pos.x, sz = P.s.pos.z;
  R.anim = { t: 0, dur: R.rk === 'horse' ? 1.1 : R.rk === 'armored' ? 0.9 : R.rk === 'mower' ? 0.7 : 0.35, dir: 1, sx, sz };
  if (R.rk === 'horse') { R.gait = 0; sfx('act/rd_whinny_low', tv.set(R.x, 1.6, R.z), { gain: 0.25, rate: 1.15 }); sfx('r/rummage_3', null, { gain: 0.25, rate: 0.8 }); }
  else if (R.rk === 'armored') { sfx('r/door_open_2', tv.set(R.x, 1.5, R.z), { gain: 0.5, rate: 0.8 }); R.engineT = -0.9; }
  else if (R.rk === 'mower') { R.engineT = -0.8; }
  else sfx('act/mp_board_' + (Math.random() < 0.5 ? 0 : 1), tv.set(R.x, 0.2, R.z), { gain: 0.3, rate: 1.4 });
  R.remoteT = 0;
  hint(R);
  return true;
}
function hint(R) {
  const t = isTouch();
  const H2 = { skate: t ? 'GAS pushes · stick carves · JUMP ollies — land on a kerb, ledge or rail to grind' : 'W push · A / D carve · S brake · Space ollie — land on a kerb, ledge or rail to grind',
    scooter: t ? 'GAS kicks · BRAKE is the fender · stick steers' : 'W kick · S brake · A / D steer · Space hop',
    horse: t ? 'GAS: faster gait · BRAKE: slower / back up · JUMP clears a fence · FIRE with a gun out' : 'W: faster gait · S: slower (hold: back up) · Shift: gallop · Space: jump · a gun out: shoot from the saddle',
    armored: t ? 'GAS / BRAKE · stick steers · SEAT: up to the .50 cal turret' : 'W / S drive · A / D steer · T: climb up to the turret (and back)',
    mower: t ? 'GAS / BRAKE · stick steers · DRIFT lifts the deck — go mow the lawn' : 'W / S drive · A / D steer · Space lifts / drops the deck — go mow the lawn' };
  if (H2[R.rk]) toast(H2[R.rk], 'grey');
}
export function exit(P = rider, force = false) {
  const R = cur; if (!R) return true;
  if (R.passenger) { passengerOff(); return true; }
  if (R.anim && !force) { if (R.anim.dir > 0) R.wantOut = true; return false; }
  if (!force && Math.abs(R.v) > (R.rk === 'skate' || R.rk === 'scooter' ? 2.5 : 1.4)) { R.wantOut = true; return false; }
  const at = outSpot(R);
  if (!at && !force) { nag(R, 'No room to get off here — move a little'); return false; }
  const a2 = at || fallSpot(R);
  if (force || R.rk === 'skate' || R.rk === 'scooter') { finishOut(R, P, a2); return true; }
  R.anim = { t: 0, dur: R.rk === 'horse' ? 0.9 : 0.7, dir: -1, dx: a2.x, dz: a2.z, at: a2 };
  if (R.rk === 'armored') sfx('r/door_open_1', tv.set(R.x, 1.5, R.z), { gain: 0.4, rate: 0.85 });
  return false;
}
function nag(R, msg) { const t = now(); if ((R.nagT || 0) > t) return; R.nagT = t + 1.4; toast(msg, 'bad'); think(msg, 2); }
function outSpot(R) {
  const w = W(), S = SIZE[R.rk];
  const tries = R.rk === 'armored' ? [[S.hx + 0.6, 1.2], [S.hx + 0.6, 0], [-(S.hx + 0.6), 1.2], [-(S.hx + 0.6), 0], [0, -(S.hz + 0.7)], [0, S.hz + 0.8], [S.hx + 1.2, -1.5], [-(S.hx + 1.2), -1.5]]
    : R.rk === 'horse' ? [[0.85, 0.1], [-0.85, 0.1], [0.9, -0.6], [-0.9, -0.6], [0, -1.9], [1.3, 0.6], [-1.3, 0.6]]
    : [[0.55, 0], [-0.55, 0], [0.6, -0.4], [-0.6, -0.4], [0, -(S.hz + 0.5)], [0, S.hz + 0.5], [0.9, 0.3], [-0.9, 0.3]];
  for (const [lx, lz] of tries) {
    const q = toWorld(R, lx, lz), p = { x: q.x, z: q.z, gy: 0 };
    w.collide(p, 0.3);
    if (Math.hypot(p.x - q.x, p.z - q.z) > 0.12 || w.houseAt(p.x, p.z)) continue;
    const L = toLocal(R, p.x, p.z); if (Math.abs(L.lx) < S.hx + 0.1 && Math.abs(L.lz) < S.hz + 0.1 && R.rk !== 'skate' && R.rk !== 'scooter') continue;
    return { x: p.x, z: p.z };
  }
  return null;
}
function fallSpot(R) { const q = toWorld(R, (SIZE[R.rk].hx + 0.6), 0); return { x: q.x, z: q.z }; }
function finishOut(R, P, at) {
  R.anim = null; R.wantOut = false;
  if (R.rk === 'horse') { R.gait = 0; R.v = 0; }
  if (R.rk === 'skate' || R.rk === 'scooter') { R.loose = Math.abs(R.v) > 0.5 ? 2 : 0; }   // (it rolls on a little without you)
  else R.v = 0;
  R.vs = 0; R.airb = false; R.grind = null;
  if (P && P.s) { const gy = W().groundY(at.x, at.z, (R.y || 0) + 0.5, false); P.s.place(at.x, at.z, R.yaw, gy); P.s.pivot.rotation.set(0, R.yaw, 0); P.s.setVisible(true); }
  stopSounds(R, true);
  if (online()) NET.event('zaRide', { a: 'park', i: R.idx, x: r2(R.x), z: r2(R.z), yaw: r2(R.yaw), y: r2(R.y), v: r2(R.loose ? R.v : 0) });
  cur = null; rider = null;
  H.release(R);
}
// thrown off (a skateboard / scooter at speed into something, a horse that's had enough)
function bail(R, sp, msg = 'Wipeout!') {
  const P = rider; if (!P) return;
  const f = fw(R.yaw), at = { x: R.x + f.x * 0.4, z: R.z + f.z * 0.4 };
  const pp = { x: at.x, z: at.z, gy: 0 }; W().collide(pp, 0.33); at.x = pp.x; at.z = pp.z;
  finishOut(R, P, at);
  R.loose = 1.6; R.v = R.rk === 'horse' ? 0 : sp * 0.55; R.flip = R.rk === 'skate' ? 1 : 0;
  if (P.alive !== false && P.s) {
    P.s.fly = { vx: f.x * sp * 0.45, vy: 1.4 + sp * 0.18, vz: f.z * sp * 0.45 };
    if (P.s.acts && P.s.acts.Hit_Knockback) P.s.play('Hit_Knockback', { fade: 0.08, rate: 1.15 });
    if (sp > 2.5 && E.damage) E.damage(P, 2 + sp * 1.3, null, { crash: true });
  }
  sfx(pick('r/bodyfall', 12), tv.set(at.x, 0.3, at.z), { gain: 0.7 });
  if (R.rk === 'skate' || R.rk === 'scooter') sfx('act/mp_board_' + (Math.random() < 0.5 ? 0 : 1), tv.set(R.x, 0.1, R.z), { gain: 0.8, rate: 1.1 });
  if (E.C) E.C.shake = Math.max(E.C.shake || 0, 0.45);
  toast(msg, 'bad');
}
// getting on / off, one frame of it: the body goes from where it stood to the seat (and back)
function animStep(R, dt) {
  const A = R.anim, ent = A.dir > 0, s = rider.s;
  A.t += dt; const k = Math.min(1, A.t / A.dur);
  const m = ent ? smooth(0.15, 0.85, k) : 1 - smooth(0.1, 0.8, k);
  look(R, dt);
  posePlayer(R, rider, dt, R.seat || 0, true);
  const gx = ent ? A.sx : A.dx, gz = ent ? A.sz : A.dz, gy = W().groundY(gx, gz, (R.y || 0) + 0.5, false);
  if (m < 0.999) { s.pivot.position.lerpVectors(tv.set(gx, gy, gz), s.pivot.position, m); s.pivot.updateMatrixWorld(true); }
  if (k >= 1) {
    if (ent) { R.anim = null; if (R.rk === 'armored') sfx('r/door_close_2', tv.set(R.x, 1.5, R.z), { gain: 0.6, rate: 0.75 }); if (R.wantOut) { R.wantOut = false; exit(rider); } }
    else finishOut(R, rider, A.at);
  }
}

// ============================================================================================ EVERY FRAME WHILE YOU RIDE (drive.js update)
let PASS = null;
export function update(dt, I = {}) {
  const R = cur; if (!R || !rider) return;
  if (R.passenger) { passengerStep(dt, I); return; }
  if (R.anim) { if (R.anim.dir > 0) { if (I.exit && !R.exitHeld) { R.exitHeld = true; R.wantOut = true; } if (!I.exit) R.exitHeld = false; } animStep(R, dt); sounds(R, dt, I, true); return; }
  if (I.exit && !R.exitHeld) { R.exitHeld = true; exit(rider); if (cur !== R || R.anim) return; }
  if (!I.exit) R.exitHeld = false;
  if (R.wantOut && Math.abs(R.v) < (R.rk === 'skate' || R.rk === 'scooter' ? 2.5 : 1.4)) { exit(rider); if (cur !== R || R.anim) return; R.wantOut = false; }
  // T / SEAT: the armored truck's other seat
  if (R.rk === 'horse') R.gunHand = armed();
  const tk = !!(KEYS.t || TB.seat), tp = KEYS.tp; KEYS.tp = false; if (((tk && !R.tHeld) || tp) && R.rk === 'armored') switchSeat(R); R.tHeld = tk;
  const steps = Math.max(1, Math.ceil(Math.abs(R.v) * dt / 0.15));
  for (let i = 0; i < steps && cur === R; i++) STEP[R.rk](R, dt / steps, I);
  if (cur !== R) return;
  hitUnits(R, dt);
  if (cur !== R) return;
  look(R, dt);
  posePlayer(R, rider, dt, R.seat || 0, false);
  sounds(R, dt, I, true);
  R.noiseT = (R.noiseT || 0) - dt;
  if (R.noiseT <= 0 && E.noise) { R.noiseT = 0.5; tv.set(R.x, 0, R.z); const sp = Math.abs(R.v);
    const r = R.rk === 'armored' ? 24 + sp * 1.5 : R.rk === 'mower' ? 15 : R.rk === 'horse' ? (sp > 6 ? 9 : 4) : R.rk === 'skate' ? (sp > 1 ? 6 + sp * 0.6 : 0) : sp > 1 ? 3 : 0; if (r) E.noise(tv, r); }
}
function switchSeat(R) {
  if (Math.abs(R.v) > 4) { nag(R, 'Slow down first'); return; }
  const to = R.seat ? 0 : 1;
  if (online() && seatTaken(R, to)) { nag(R, to ? 'Somebody is on the gun' : 'Somebody is at the wheel'); return; }
  R.seat = to; R.seatT = 0.45; sfx('r/door_open_0', tv.set(R.x, 2.5, R.z), { gain: 0.35, rate: 1.1 });
  toast(to ? (isTouch() ? 'On the .50 — FIRE shoots, aim with the view · SEAT: back to the wheel' : 'On the .50 — hold the left mouse to fire · T: back to the wheel') : 'At the wheel', 'grey');
}
const STEP = {};
// ---------------------------------------------------------------- the dead and the living in the way
function hitUnits(R, dt) {
  const Z = E.Z; if (!Z || !Z.list) return;
  const S = SIZE[R.rk], sp = Math.abs(R.v), t = now(), f = fw(R.yaw);
  const big = R.rk === 'armored', heavy = big || R.rk === 'horse';
  if (R.airb && (R.y - groundFor(R)) > 0.4) return;   // (clean over them)
  for (const u of Z.list) {
    if (!u.alive || !u.active) continue;
    const p = u.s.pos, L = toLocal(R, p.x, p.z), r = 0.32;
    if (Math.abs(L.lx) > S.hx + r || Math.abs(L.lz) > S.hz + r) continue;
    if (u.z && u.z.down > 0) { if (sp > 1 && heavy && !(u._rdT > t)) { u._rdT = t + 0.6; E.damage(u, big ? 30 + sp * 4 : 6 + sp, rider, { dir: tv.set(0, -1, 0).clone(), part: 'chest', vehicle: true }); if (E.SND.stomp) E.SND.stomp(tv3.set(p.x, 0.3, p.z)); } continue; }
    if (u.bossT && u.bossT !== 'mini' && !big) { if (sp > 2 && (R.rk === 'skate' || R.rk === 'scooter')) { bail(R, sp, 'Straight into it!'); return; } R.v *= 0.2; continue; }
    const side = clamp(L.lx / (S.hx + r), -1, 1), dir = tv2.set(f.x * Math.sign(R.v || 1), 0, f.z * Math.sign(R.v || 1)).addScaledVector(tv.set(Math.cos(R.yaw), 0, -Math.sin(R.yaw)), side * 0.6).normalize();
    if (sp > (big ? 1.5 : R.rk === 'horse' ? 5 : 2.4) && !(u._rdT > t)) {
      u._rdT = t + 0.8;
      const dmg = big ? (sp < 5 ? 30 : sp * sp * 0.9) : R.rk === 'horse' ? 18 + sp * 3 : R.rk === 'cart' ? 4 + sp * 2 : 3 + sp;
      E.damage(u, dmg, rider || (CART && CART.P), { dir: dir.clone(), knock: 1, part: 'chest', vehicle: true, fling: big && sp > 8 ? { vx: dir.x * sp * 0.5, vy: 1.4 + sp * 0.1, vz: dir.z * sp * 0.5 } : null });
      if (u.alive && u.z && !(u.z.down > 0) && (big || R.rk === 'horse' || Math.random() < 0.6)) knockDown(u, dir);
      if (E.SND.meleeHit) E.SND.meleeHit('blunt', tv3.set(p.x, 1, p.z), false, big ? 1.4 : 0.9);
      if (big && E.SND.impact) E.SND.impact(tv3, 'metal', 0.6);
      if (E.fx && E.fx.blood && (big || R.rk === 'horse')) E.fx.blood(tv3.set(p.x, 1.0, p.z), tv2.set(dir.x, 0.3, dir.z), big ? 1.1 : 0.6);
      if (E.C && cur === R) E.C.shake = Math.max(E.C.shake || 0, big ? 0.15 : 0.22);
      if (R.rk === 'skate' || R.rk === 'scooter') { if (sp > 3.2 && cur === R) { bail(R, sp, 'Wipeout — straight into one!'); return; } R.v *= 0.4; }
      else if (R.rk === 'horse') { R.v *= 0.85; R.fear = Math.min(3, (R.fear || 0) + 0.6); }
      else if (!big) R.v *= 0.55;
    } else {
      const q = { x: p.x, z: p.z }; if (H.pushRect(q, r, R.x, R.z, R.yaw, S.hx, S.hz, 0)) { p.x = q.x; p.z = q.z; R.v *= Math.exp(-(big ? 0.2 : 2) * dt); }
    }
  }
  if (sp < 2 || !E.PEOPLE || !E.C) return;
  for (const u of E.C.npcs || []) {
    if (!u.alive || !u.npc || u.st === 'ko' || u.st === 'down' || !u.s) continue;
    const L = toLocal(R, u.s.pos.x, u.s.pos.z); if (Math.abs(L.lx) > S.hx + 0.32 || Math.abs(L.lz) > S.hz + 0.32 || u._rdT > t) continue;
    u._rdT = t + 0.9; const dir = { x: f.x, y: 0, z: f.z };
    E.PEOPLE.hurtNPC(u, big ? sp * 4 : 3 + sp, rider || (CART && CART.P), { dir, part: 'legs', crash: true });
    if (R.rk === 'skate' || R.rk === 'scooter') { if (cur === R && sp > 3.5) { bail(R, sp, 'Wipeout!'); return; } R.v *= 0.4; }
  }
}
// solid boxes round a point, height-aware: whatever's lower than y + step is under you (a rail you grind, a kerb)
function hitBoxes(x, z, r, y, ignore = null, step = 0.12, top = 1.5) {
  const w = W(), out = { dx: 0, dz: 0, b: null };
  const p = { x, z };
  for (const b of w.near(x, z, r + 0.5)) {
    if (b.off || b.noWalk || b === ignore || b.zOnly) continue;
    if (b.y1 <= y + step || b.y0 > y + top) continue;
    const dx = p.x - b.x, dz = p.z - b.z; if (dx * dx + dz * dz > (b.r + r + 0.2) ** 2) continue;
    const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c, qx = clamp(lx, -b.hx, b.hx), qz = clamp(lz, -b.hz, b.hz), ex = lx - qx, ez = lz - qz, d2 = ex * ex + ez * ez;
    if (d2 >= r * r) continue;
    let nx, nz, pen;
    if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = ex / d; nz = ez / d; pen = r - d; }
    else { const px = b.hx - Math.abs(lx), pz = b.hz - Math.abs(lz); if (px < pz) { nx = Math.sign(lx) || 1; nz = 0; pen = px + r; } else { nx = 0; nz = Math.sign(lz) || 1; pen = pz + r; } }
    const wx = nx * b.c + nz * b.s, wz = -nx * b.s + nz * b.c;
    p.x += wx * pen; p.z += wz * pen; out.b = b;
  }
  const Bd = w.bounds; p.x = clamp(p.x, Bd.x0 + 1, Bd.x1 - 1); p.z = clamp(p.z, Bd.z0 + 1, Bd.z1 - 1);
  // cars, bikes, the town's traffic, the other rides
  for (const V of H.cars || []) if ((V.moved || (V.C && V.C.box && V.C.box.off)) && Math.hypot(V.x - p.x, V.z - p.z) < 8 && !(V.C && V.C.hidden) && y < (V.belt || 1) + 0.1) { if (H.pushRect(p, r, V.x, V.z, V.yaw, V.hx, V.hz, V.bo || 0)) out.b = out.b || { mat: 'metal', car: V }; }
  for (const O of H.others || []) if (O.kind === 'car' && Math.hypot(O.x - p.x, O.z - p.z) < 8) { if (H.pushRect(p, r, O.x, O.z, O.yaw, O.hx, O.hz, O.bo || 0)) out.b = out.b || { mat: 'metal' }; }
  for (const B of H.bikes || []) if (Math.hypot(B.x - p.x, B.z - p.z) < 3 && y < 0.8) { if (H.pushRect(p, r, B.x, B.z, B.yaw, B.motor ? B.hx : 0.1, B.motor ? B.hz : 0.78, 0)) out.b = out.b || { mat: 'metal' }; }
  for (const O of rides) if (O !== cur && O !== (CART && CART.R) && !O.passengerOf && Math.hypot(O.x - p.x, O.z - p.z) < SIZE[O.rk].hz + r + 0.5 && y < O.y + 1.2) { if (H.pushRect(p, r, O.x, O.z, O.yaw, O.hx, O.hz, 0)) out.b = out.b || { mat: O.rk === 'horse' ? 'flesh' : 'metal' }; }
  out.dx = p.x - x; out.dz = p.z - z;
  return out;
}
const steerIn = I => { const k = (I.left ? 1 : 0) - (I.right ? 1 : 0); if (k) return k; const g = G(), ax = I.steerX ?? (g.input ? g.input.steerX || 0 : 0); return Math.abs(ax) > 0.08 ? -clamp(ax, -1, 1) : 0; };

// ---------------------------------------------------------------- SKATEBOARD / SCOOTER: pushing, carving, ollies, grinds
const SKB = { kick: 1.45, vmax: 7.6, roll: 0.14, drag: 0.011, brake: 3.6, rough: 3.4 };
const roughAt = (x, z, y) => { const k = W().groundKind ? W().groundKind(x, z, y) : 'concrete'; return !(k === 'asphalt' || k === 'concrete' || k === 'wood' || k === 'tile' || k === 'floorTile' || k === 'metal' || k === 'paved' || k === 'drive' || k === 'walk' || k === 'carpet'); };
STEP.skate = (R, dt, I) => boardStep(R, dt, I, true);
STEP.scooter = (R, dt, I) => boardStep(R, dt, I, false);
function boardStep(R, dt, I, skate) {
  const w = W(), f = fw(R.yaw), sp0 = R.v;
  const jumpIn = !!(I.brake || I.jump), jumpEdge = jumpIn && !R.jHeld; R.jHeld = jumpIn;
  // a push: the back foot goes down and shoves (0.15..0.55 of the stroke), then back up on the board
  if (R.push == null && I.up && !R.airb && !R.grind && R.v < SKB.vmax - 0.2) { R.push = 0; R.footW = null; }
  if (R.push != null) { R.push += dt / (skate ? 0.82 : 0.7); if (R.push > 0.15 && R.push < 0.55 && !R.airb) R.v += (skate ? SKB.kick : SKB.kick * 1.1) / 0.4 * dt * clamp(1.15 - R.v / SKB.vmax, 0, 1); if (R.push >= 1) R.push = null; }
  R.braking = !!I.down && !R.airb && !R.grind && R.v > 0.05;
  const rough = !R.airb && !R.grind && roughAt(R.x, R.z, R.y);
  let dec = SKB.roll + SKB.drag * R.v * R.v + (R.braking ? SKB.brake : 0) + (rough ? SKB.rough : 0);
  if (R.grind) dec = R.grind.mat === 'metal' ? 0.5 : 1.3;
  if (!R.airb) R.v = Math.max(0, R.v - dec * dt);
  if (rough && sp0 > 3.4 && skate) { bail(R, sp0, 'The wheels dug into the grass — wipeout!'); return; }
  // carving: the board turns as you lean (tighter slow, never a spin at speed); still: a kick-turn on the tail
  const st = steerIn(I);
  R.steer = damp(R.steer || 0, st, 7, dt);
  if (!R.grind) { const yr = R.airb ? (R.yr || 0) * 0.98 : R.steer * (R.v > 0.3 ? clamp(0.9 + R.v * 0.22, 0, 2.2) / Math.max(1, R.v * 0.2) : 1.6); R.yr = yr; R.yaw = wrapPi(R.yaw + yr * dt); }
  R.roll = damp(R.roll || 0, -R.steer * (R.grind ? 0.05 : 0.16), 8, dt);
  // an ollie (the scooter: a little hop)
  if (jumpEdge && !R.airb) {
    R.airb = true; R.vy = skate ? 3.4 + Math.min(0.5, R.v * 0.05) : 2.6; R.airT = 0; R.grind = null;
    sfx('act/mp_board_' + (Math.random() < 0.5 ? 0 : 1), tv.set(R.x, 0.1, R.z), { gain: 0.55, rate: 1.7 });
  }
  // moving
  const ox = R.x, oz = R.z;
  if (R.grind) { const G2 = R.grind, dir = G2.sg; R.x += G2.ax * dir * R.v * dt; R.z += G2.az * dir * R.v * dt; R.yaw = Math.atan2(G2.ax * dir, G2.az * dir); }
  else { R.x += f.x * R.v * dt; R.z += f.z * R.v * dt; }
  // the ground under the wheels
  const g = groundFor(R);
  if (R.airb) {
    R.airT += dt; R.vy -= 9.81 * dt; R.y += R.vy * dt;
    if (skate && R.vy < 1.2 && !R.grind) { const gr = findGrind(R); if (gr) { R.grind = gr; R.airb = false; R.vy = 0; R.y = gr.top; sfx(pick('act/m_scrape', 6), tv.set(R.x, R.y, R.z), { gain: 0.6, rate: 1.4 }); } }
    if (R.airb && R.y <= g && R.vy <= 0) { const hard = -R.vy; R.y = g; R.airb = false; R.vy = 0; sfx('act/mp_board_' + (Math.random() < 0.5 ? 0 : 1), tv.set(R.x, R.y, R.z), { gain: Math.min(0.9, 0.35 + hard * 0.12), rate: 1.0 }); if (E.C) E.C.shake = Math.max(E.C.shake || 0, hard * 0.04); R.landT = 0.25; if (hard > 6) { bail(R, R.v + 2, 'Landed it badly!'); return; } }
  } else if (R.grind) {
    const G2 = R.grind, ok = grindStill(R, G2);
    if (!ok || R.v < 0.5) { R.grind = null; R.airb = true; R.vy = 0.4; R.airT = 0; }
    else { R.y = G2.top; R.sparkT = (R.sparkT || 0) - dt; if (R.sparkT <= 0 && E.fx && E.fx.sparks && G2.mat === 'metal') { R.sparkT = 0.06; E.fx.sparks(tv.set(R.x, R.y + 0.02, R.z), 4); } }
  } else {
    // a step up (a kerb, a doorstep): at speed it stops the wheels dead and throws you; slowly it just stops you
    if (g - R.y > 0.055) { const sp = R.v; R.x = ox; R.z = oz; R.v = 0; if (sp > 1.7) { bail(R, sp, 'Caught the kerb — wipeout!'); return; } }
    else if (R.y - g > 0.06) { R.airb = true; R.vy = 0; R.airT = 0.2; }   // off a kerb / a step: a little drop
    else R.y = damp(R.y, g, 30, dt);
  }
  // walls and things (a rail you're grinding, or that's under you, doesn't count)
  const h = hitBoxes(R.x, R.z, 0.24, R.y, R.grind && R.grind.b, 0.12);
  if (h.b) {
    const L = Math.hypot(h.dx, h.dz) || 1, nx = h.dx / L, nz = h.dz / L, vn = -(Math.sin(R.yaw) * nx + Math.cos(R.yaw) * nz) * R.v;
    R.x += h.dx; R.z += h.dz;
    if (vn > 2.1) { bail(R, R.v, 'Wipeout!'); return; }
    if (vn > 0) { R.v *= 0.5; if (R.grind) { R.grind = null; R.airb = true; R.vy = 0; } }
  }
  R.spin += R.v / (skate ? 0.027 : 0.1) * dt;
}
// a grind: a box top (a rail, a ledge, a bench, a barrier) or a kerb edge lined up with the board, just under it
function findGrind(R) {
  const w = W(), f = fw(R.yaw);
  for (const b of w.near(R.x, R.z, 1.4)) {
    if (b.off || b.noWalk || b.zOnly || b.mat === 'water' || b.window) continue;
    if (b.y1 < R.y - 0.3 || b.y1 > R.y + 0.08 || b.y1 > 1.1 || b.y1 < 0.18) continue;
    const longX = b.hx >= b.hz, lo = longX ? b.hx : b.hz, sh = longX ? b.hz : b.hx; if (lo < 0.6 || sh > 0.42) continue;
    const ax = longX ? b.c : b.s, az = longX ? -b.s : b.c, al = f.x * ax + f.z * az; if (Math.abs(al) < 0.8) continue;
    const dx = R.x - b.x, dz = R.z - b.z, along = dx * ax + dz * az, lat = dx * az - dz * ax;
    if (Math.abs(lat) > sh + 0.18 || Math.abs(along) > lo - 0.1) continue;
    return { b, ax, az, cx: b.x, cz: b.z, lo, top: b.y1 + 0.005, sg: Math.sign(al), mat: b.mat === 'metal' ? 'metal' : 'concrete' };
  }
  // a kerb: the ground steps up 7..45 cm right beside the board, along the way it rolls
  const L = { x: Math.cos(R.yaw), z: -Math.sin(R.yaw) };
  for (const sd of [1, -1]) {
    const a = groundFor(R, R.x + L.x * sd * 0.22, R.z + L.z * sd * 0.22, R.y), b0 = groundFor(R, R.x - L.x * sd * 0.22, R.z - L.z * sd * 0.22, R.y), d = a - b0;
    if (d < 0.07 || d > 0.45 || a > R.y + 0.08 || a < R.y - 0.3) continue;
    // the edge runs along the board? (the step is the same a little ahead and behind)
    const a2 = groundFor(R, R.x + L.x * sd * 0.22 + f.x * 0.4, R.z + L.z * sd * 0.22 + f.z * 0.4, R.y), b2 = groundFor(R, R.x - L.x * sd * 0.22 + f.x * 0.4, R.z - L.z * sd * 0.22 + f.z * 0.4, R.y);
    if (Math.abs((a2 - b2) - d) > 0.03) continue;
    // snap the board onto the lip (find where it steps)
    let lo = -0.22, hi = 0.22; for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2, gm = groundFor(R, R.x + L.x * sd * m, R.z + L.z * sd * m, R.y); if (gm > b0 + d / 2) hi = m; else lo = m; }
    const off = (lo + hi) / 2 + 0.04, ex = R.x + L.x * sd * (lo + hi) / 2, ez = R.z + L.z * sd * (lo + hi) / 2;
    // the lip's own direction (across the slope of the step), turned to the way the board rolls
    const gx = groundFor(R, ex + 0.15, ez, R.y) - groundFor(R, ex - 0.15, ez, R.y), gz = groundFor(R, ex, ez + 0.15, R.y) - groundFor(R, ex, ez - 0.15, R.y);
    let ax = -gz, az = gx, n = Math.hypot(ax, az); if (n < 1e-4) { ax = f.x; az = f.z; n = 1; } ax /= n; az /= n;
    if (Math.abs(ax * f.x + az * f.z) < 0.8) continue;
    R.x += L.x * sd * off; R.z += L.z * sd * off;
    const sg = Math.sign(ax * f.x + az * f.z) || 1;
    return { kerb: true, side: sd, ax, az, top: a + 0.005, sg, mat: 'concrete', b: null };
  }
  return null;
}
function grindStill(R, G2) {
  if (G2.kerb) { const L = { x: Math.cos(R.yaw), z: -Math.sin(R.yaw) }, sd = G2.side; const a = groundFor(R, R.x + L.x * sd * 0.12, R.z + L.z * sd * 0.12, G2.top + 0.1), b0 = groundFor(R, R.x - L.x * sd * 0.2, R.z - L.z * sd * 0.2, G2.top + 0.1); if (Math.abs(a - G2.top) > 0.05 || a - b0 < 0.06) return false; return true; }
  const dx = R.x - G2.cx, dz = R.z - G2.cz, along = dx * G2.ax + dz * G2.az; return Math.abs(along) < G2.lo + 0.05 && !G2.b.off;
}
// ---------------------------------------------------------------- HORSE: walk, trot, canter, gallop; it jumps, it spooks
const GAIT_V = [0, 1.7, 4.3, 7.4, 12.2], GAIT_N = ['STANDING', 'WALK', 'TROT', 'CANTER', 'GALLOP'];
STEP.horse = (R, dt, I) => {
  const t = now(), f = fw(R.yaw);
  const upE = (I.up && !R.upHeld) || KEYS.wp, dnE = (I.down && !R.dnHeld) || KEYS.sp; KEYS.wp = KEYS.sp = false; R.upHeld = !!I.up; R.dnHeld = !!I.down;
  const jumpIn = !!(I.brake || I.jump), jumpEdge = jumpIn && !R.jHeld; R.jHeld = jumpIn;
  // the dead near: fear builds (ears back), then it rears and bolts
  let near = null, nd = 1e9;
  for (const u of (E.Z && E.Z.list) || []) { if (!u.alive || !u.active || (u.z && u.z.down > 0)) continue; const d = Math.hypot(u.s.pos.x - R.x, u.s.pos.z - R.z); if (d < nd) { nd = d; near = u; } }
  R.fear = clamp((R.fear || 0) + (nd < 3.5 ? 1.6 : nd < 8 ? 0.55 : -0.35) * dt, 0, 3);
  if (R.fear > 1.25 && !(R.rearT > 0) && !(R.boltT > 0) && Math.abs(R.v) < 6 && t > (R.calmT || 0)) {
    R.rearT = 1.25; R.calmT = t + 6; R.boltFrom = near ? { x: near.s.pos.x, z: near.s.pos.z } : null;
    sfx('act/rd_whinny', tv.set(R.x, 2, R.z), { gain: 0.85 }); if (E.noise) E.noise(tv.set(R.x, 0, R.z), 18);
    toast(`The ${R.name} horse spooks!`, 'bad'); if (E.C) E.C.shake = Math.max(E.C.shake || 0, 0.3);
  }
  if (R.rearT > 0) {
    R.rearT -= dt; R.v = damp(R.v, 0, 8, dt);
    if (R.rearT <= 0) { R.boltT = 2.4; R.gait = 4; if (R.fear > 2.6 && Math.random() < 0.35 && cur === R) { bail(R, 4, 'Thrown off the horse!'); return; } }
  }
  if (R.boltT > 0) {   // bolting: away from what scared it, flat out; the reins only nudge it
    R.boltT -= dt; R.gait = 4;
    if (R.boltFrom) { const away = Math.atan2(R.x - R.boltFrom.x, R.z - R.boltFrom.z); R.yaw = dampAngle(R.yaw, away, 1.6, dt); }
    if (R.boltT <= 0) { R.gait = 2; R.fear = Math.min(R.fear, 0.8); }
  } else if (!(R.rearT > 0)) {
    if (upE) R.gait = Math.min(4, (R.gait | 0) + 1);
    if (dnE) R.gait = Math.max(0, (R.gait | 0) - 1);
    if (I.sprint && I.up) R.gait = 4;
  }
  const back = I.down && (R.gait | 0) === 0 && Math.abs(R.v) < 0.3 && (R.backT = (R.backT || 0) + dt) > 0.35; if (!I.down) R.backT = 0;
  const tgt = back ? -0.9 : GAIT_V[R.gait | 0] * (R.rearT > 0 ? 0 : 1);
  const acc = tgt > R.v ? (R.gait >= 4 ? 4.2 : 2.8) : 5.5;
  R.v = R.v + clamp(tgt - R.v, -acc * dt, acc * dt);
  // turning: a horse turns tight at a walk, wide at a gallop
  const st = steerIn(I) * (R.boltT > 0 ? 0.35 : 1);
  R.steer = damp(R.steer || 0, st, 5, dt);
  const yr = R.steer * (Math.abs(R.v) < 0.4 ? 1.2 : clamp(2.3 - Math.abs(R.v) * 0.11, 0.85, 2.2));
  R.yr = yr; if (!R.airb) R.yaw = wrapPi(R.yaw + yr * dt);
  // a jump: from a trot or faster it clears a fence (whatever's under 1.2 m goes under it)
  if (jumpEdge && !R.airb && R.v > 3) { R.airb = true; R.vy = 4.3; R.airT = 0; sfx('act/rd_hoof_' + (1 + (Math.random() * 3 | 0)), tv.set(R.x, 0.1, R.z), { gain: 0.8, rate: 0.8 }); }
  const ox = R.x, oz = R.z;
  R.x += f.x * R.v * dt; R.z += f.z * R.v * dt;
  const g = groundFor(R);
  if (R.airb) { R.airT += dt; R.vy -= 9.81 * dt; R.y += R.vy * dt; if (R.y <= g && R.vy < 0) { R.y = g; R.airb = false; R.vy = 0; R.landT = 0.3; for (const k of [0, 1]) sfx('act/rd_hoof_' + (1 + (Math.random() * 3 | 0)), tv.set(R.x, 0.1, R.z), { gain: 0.9, rate: 0.75, delay: k * 0.07 }); if (E.C && cur === R) E.C.shake = Math.max(E.C.shake || 0, 0.25); } }
  else R.y = damp(R.y, g, 12, dt);
  // the body: a circle at the chest and one at the hindquarters
  const top = R.airb ? Math.max(1.25, R.y - g + 0.5) : 0.3;
  for (const lz of [0.75, -0.7]) {
    const c = { x: R.x + f.x * lz, z: R.z + f.z * lz }, h = hitBoxes(c.x, c.z, 0.42, R.y, null, R.airb ? top : 0.35);
    if (!h.b) continue;
    const L = Math.hypot(h.dx, h.dz) || 1, vn = -(f.x * h.dx + f.z * h.dz) / L * R.v;
    R.x += h.dx; R.z += h.dz;
    if (vn > 0.5) { const sp = R.v; R.v *= 0.3; if (sp > 6) { R.gait = 1; R.rearT = 0.9; sfx('act/rd_whinny', tv.set(R.x, 2, R.z), { gain: 0.7, rate: 1.1 }); if (sp > 10 && cur === R) { bail(R, sp * 0.7, 'Thrown off the horse!'); return; } } else if (R.gait > 1 && vn > 1) R.gait = 1; }
  }
  if (Math.hypot(R.x - ox, R.z - oz) > 3) { R.x = ox; R.z = oz; }
};
// ---------------------------------------------------------------- ARMORED TRUCK: heavy, slow, very tough
const ATK = { vmax: 15.5, acc: 2.9, brake: 7.5, rev: 2.2, revMax: 4.5, wb: 3.9 };
STEP.armored = (R, dt, I) => {
  const f = fw(R.yaw), drive = (R.seat | 0) === 0;
  R.engineT = (R.engineT || 0) + dt;
  const live = R.engineT > 0;
  let a = 0;
  if (drive && live) {
    if (I.up) a = R.v < -0.2 ? ATK.brake : ATK.acc * Math.max(0, 1 - R.v / ATK.vmax) + 0.25;
    else if (I.down) a = R.v > 0.25 ? -ATK.brake : (R.v > -ATK.revMax ? -ATK.rev : 0);
    if (I.brake) a = -Math.sign(R.v) * ATK.brake * 1.2;
  } else a = -Math.sign(R.v) * Math.min(Math.abs(R.v) / dt, 3);   // (nobody at the wheel: it rolls to a stop)
  const drag = 0.25 * Math.sign(R.v) + 0.004 * R.v * Math.abs(R.v);
  const nv = R.v + (a - drag) * dt; R.v = (Math.sign(nv) !== Math.sign(R.v) && R.v !== 0 && !I.up && !I.down) ? 0 : nv;
  R.thr = drive && (I.up || I.down) ? 1 : 0;
  const st = drive ? steerIn(I) : 0, lock = 0.55 / (1 + Math.abs(R.v) * 0.09);
  R.steer = st ? clamp(R.steer + st * 1.6 * dt, -lock, lock) : R.steer * Math.exp(-4 * dt);
  R.yr = R.v * Math.tan(R.steer) / ATK.wb; R.yaw = wrapPi(R.yaw + R.yr * dt);
  R.x += f.x * R.v * dt; R.z += f.z * R.v * dt;
  // a ring of circles down its length pushed out of walls and cars (it doesn't knock buildings down)
  let worst = 0, mat = null;
  for (const lz of [2.6, 1.3, 0, -1.3, -2.6]) {
    const ff = fw(R.yaw), c = { x: R.x + ff.x * lz, z: R.z + ff.z * lz }, h = hitBoxes(c.x, c.z, 1.22, R.y, null, 0.35, 2.6);
    if (!h.b) continue;
    R.x += h.dx; R.z += h.dz; const d = Math.hypot(h.dx, h.dz); const vn = -(ff.x * h.dx + ff.z * h.dz) / (d || 1) * R.v;
    if (vn > worst) { worst = vn; mat = h.b.mat; }
    if (h.b.car) { const V = h.b.car; V.moved = true; if (V.C && V.C.box) V.C.box.off = true; V.x -= h.dx * 0.6; V.z -= h.dz * 0.6; if (V.g) { V.g.position.x = V.x; V.g.position.z = V.z; } }   // it shoves a car aside
  }
  if (worst > 0.4) { R.v *= worst > 4 ? 0.35 : 0.6; if (worst > 2) { if (E.SND.impact) E.SND.impact(tv.set(R.x + f.x * 3, 1, R.z + f.z * 3), mat || 'metal', Math.min(1.6, worst * 0.25)); if (E.C) E.C.shake = Math.max(E.C.shake || 0, Math.min(0.6, worst * 0.08)); } }
  // the ground: four wheels, the body settles between them
  const ws = [[1.02, 2.0], [-1.02, 2.0], [1.02, -1.9], [-1.02, -1.9]].map(([lx, lz]) => { const p = toWorld(R, lx, lz); return groundFor(R, p.x, p.z); });
  const gy = (ws[0] + ws[1] + ws[2] + ws[3]) / 4; R.y = damp(R.y, gy, 10, dt);
  R.gp = damp(R.gp || 0, Math.atan2((ws[0] + ws[1]) / 2 - (ws[2] + ws[3]) / 2, 3.9), 8, dt); R.gr = damp(R.gr || 0, Math.atan2((ws[1] + ws[3]) / 2 - (ws[0] + ws[2]) / 2, 2.04), 8, dt);
  R.acc = damp(R.acc || 0, a, 4, dt);
  R.spin += R.v / 0.58 * dt;
};
// ---------------------------------------------------------------- MOWER
STEP.mower = (R, dt, I) => {
  const f = fw(R.yaw);
  R.engineT = (R.engineT || 0) + dt;
  const live = R.engineT > 0 && R.fuel > 0;
  const bEdge = !!(I.brake || I.jump) && !R.jHeld; R.jHeld = !!(I.brake || I.jump);
  if (bEdge) { R.blades = !R.blades; sfx('act/mp_lid_' + (R.blades ? 0 : 1), tv.set(R.x, 0.4, R.z), { gain: 0.35, rate: 1.4 }); toast(R.blades ? 'Deck down — the blades are cutting' : 'Deck up — blades off', 'grey'); }
  let a = 0;
  if (live) { if (I.up) a = R.v < -0.1 ? 4 : 1.6 * Math.max(0, 1 - R.v / 2.9) + 0.1; else if (I.down) a = R.v > 0.15 ? -3.5 : (R.v > -1.2 ? -1.1 : 0); }
  if (!I.up && !I.down) a = -Math.sign(R.v) * Math.min(Math.abs(R.v) / dt, 2.5);
  R.v += a * dt; R.thr = live && (I.up || I.down) ? 1 : 0;
  const st = steerIn(I); R.steer = st ? clamp(R.steer + st * 2.2 * dt, -0.6, 0.6) : R.steer * Math.exp(-3 * dt);
  R.yr = R.v * Math.tan(R.steer) / 1.15; R.yaw = wrapPi(R.yaw + R.yr * dt);
  R.x += f.x * R.v * dt; R.z += f.z * R.v * dt;
  for (const lz of [0.45, -0.4]) { const ff = fw(R.yaw), c = { x: R.x + ff.x * lz, z: R.z + ff.z * lz }, h = hitBoxes(c.x, c.z, 0.52, R.y, null, 0.3); if (h.b) { R.x += h.dx; R.z += h.dz; const vn = -(ff.x * h.dx + ff.z * h.dz) / (Math.hypot(h.dx, h.dz) || 1) * R.v; if (vn > 0.3) { R.v *= 0.2; if (vn > 1.5 && E.SND.impact) E.SND.impact(tv.set(c.x, 0.5, c.z), h.b.mat || 'metal', 0.6); } } }
  R.y = damp(R.y, groundFor(R), 14, dt);
  R.spin += R.v / 0.27 * dt;
  if (live) R.fuel = Math.max(0, R.fuel - dt / 1500);
  if (R.blades && live) mowStep(R, dt);
};

// ============================================================================================ HOW EACH ONE LOOKS (every frame near it)
function look(R, dt) {
  const g = R.g, U = g.userData;
  if (R.rk === 'skate' || R.rk === 'scooter') {
    // the ollie: the tail snaps down and the nose comes up first, then it levels in the air; a loose board after a bail flips
    const pop = R.airb && R.rk === 'skate' ? (R.airT < 0.12 ? -0.32 * (R.airT / 0.12) : -0.32 * Math.max(0, 1 - (R.airT - 0.12) / 0.2)) : 0;
    R.pitch = dt > 0 ? damp(R.pitch || 0, pop, 25, dt) : pop;
    const fl = R.flip > 0 ? R.flip : 0;
    g.position.set(R.x, R.y + (fl ? 0.03 : 0), R.z);
    g.rotation.set(R.pitch, R.yaw, (R.roll || 0) + (fl ? Math.PI : 0), 'YXZ');
    if (R.rk === 'skate') { for (const a of U.axles) a.rotation.x = R.spin; }
    else { U.rw.rotation.x = R.spin; U.fw.rotation.x = R.spin; U.steer.rotation.y = clamp((R.steer || 0) * 0.5, -0.6, 0.6); U.fender.rotation.x = R.braking ? 0.18 : 0; }
    return;
  }
  if (R.rk === 'cart') {
    g.position.set(R.x, R.y, R.z); g.rotation.set(0, R.yaw, (R.roll || 0) * 0.5, 'YXZ');
    for (const c of U.casters) { c.w.rotation.x = R.spin; if (c.sw) c.g.rotation.y = damp(c.g.rotation.y, clamp(-(R.yr || 0) * 0.5, -1.2, 1.2) + (R.v < -0.1 ? Math.PI : 0), 6, dt || 1); }
    return;
  }
  if (R.rk === 'horse') {
    const m = R.h.m, sp = Math.abs(R.v);
    m.root.position.set(R.x, R.y, R.z); m.root.rotation.set(0, R.yaw, 0);
    const graze = !cur && !R.remoteT && sp < 0.1 && Math.sin(now() * 0.31 + R.idx * 2) > 0.2 ? 0.85 : 0;
    const scared = (R.fear || 0) > 0.6;
    if (dt > 0) m.animate(dt, { pose: 'stand', speed: R.v, turn: R.yr || 0, lookAt: null, sniff: 0, happy: scared ? 0.05 : 0.3, wag: Math.sin(now() * 1.3 + R.idx) * 0.15, pant: sp > 9 ? 0.6 : 0, alert: scared ? 1 : 0, scared });
    m.sniffK = damp(m.sniffK, graze, 1.5, dt || 0.016);   // head down to the grass
    m.head.rotation.x += 0.8 - (R.fear || 0) * 0.15;   // a horse carries its head nose-down (up when it's frightened)
    // rearing: pivot on the hind hooves, nose up, the forelegs tucked
    const rear = R.rearT > 0 ? Math.sin(Math.min(1, (1.25 - R.rearT) / 1.25) * Math.PI) : 0;
    R.rear = dt > 0 ? damp(R.rear || 0, rear, 10, dt) : rear;
    if (R.rear > 0.01 || R.airb) {
      const a = R.rear * 0.85 + (R.airb ? clamp(R.vy * 0.07, -0.25, 0.3) : 0), zh = -0.23 * HSC, d = -zh;
      const dy = d * Math.sin(a), dz = zh + d * Math.cos(a) - zh - d;
      m.root.rotation.set(-a, R.yaw, 0, 'YXZ');
      const f = fw(R.yaw); m.root.position.set(R.x + f.x * dz, R.y + dy, R.z + f.z * dz);
      for (const L of m.legs) if (L.front) { L.up.rotation.x += 0.9 * R.rear; L.mid.rotation.x -= 1.5 * R.rear; L.dist.rotation.x += 0.6 * R.rear; }
    }
    m.blob.visible = mobile();
    reins(R);
    return;
  }
  if (R.rk === 'armored') {
    const lean = clamp(-(R.acc || 0) * 0.006, -0.04, 0.04), roll = clamp((R.v || 0) * (R.yr || 0) * 0.008, -0.05, 0.05);
    R.pitch = damp(R.pitch || 0, (R.gp || 0) + lean, 6, dt || 1); R.roll = damp(R.roll || 0, (R.gr || 0) + roll, 6, dt || 1);
    g.position.set(R.x, R.y, R.z); g.rotation.set(-R.pitch, R.yaw, R.roll, 'YXZ');
    for (const w of U.wheels) { w.spin.rotation.x = R.spin; if (w.f) w.hub.rotation.y = R.steer || 0; }
    U.turret.rotation.y = R.tYaw || 0; U.cradle.rotation.x = -(R.tPitch || 0) + (R.kick || 0) * 0.04; U.cradle.position.z = 0.25 - (R.kick || 0) * 0.05;
    if (U.sw) U.sw.rotation.z = -(R.steer || 0) * 3;
    const night = W().night || 0; U.lampM.emissive.setHex(0xfff2cc); U.lampM.emissiveIntensity = (cur === R || R.remoteT > 0) ? 0.3 + night * 2 : 0;
    return;
  }
  if (R.rk === 'mower') {
    g.position.set(R.x, R.y + (R.thr || R.blades && (cur === R || R.remoteT > 0) ? Math.sin(now() * 60) * 0.003 : 0), R.z); g.rotation.set(0, R.yaw, 0);
    for (const w of U.wheels) { w.spin.rotation.x = R.spin * (0.27 / w.r); if (w.f) w.hub.rotation.y = R.steer || 0; }
    U.sw.rotation.z = -(R.steer || 0) * 2.5;
  }
}
// the reins: from the bit to the rider's hands (or back to the saddle horn when nobody's on)
const RV = V3(), RV2 = V3(), RV3 = V3();
function reins(R, hands = null) {
  const h = R.h, m = h.m, pos = h.reins.geometry.attributes.position;
  m.head.updateMatrixWorld(true); h.saddle.updateMatrixWorld(true);
  for (const sd of [0, 1]) {
    RV.set(sd ? -0.04 : 0.04, -0.03, 0.2); m.head.localToWorld(RV);
    if (hands) RV2.copy(hands[sd]); else { RV2.set(0, 0.06, 0.1); h.saddle.localToWorld(RV2); }
    RV3.lerpVectors(RV, RV2, 0.5); RV3.y -= hands ? 0.06 : 0.18;
    pos.setXYZ(sd * 3, RV.x, RV.y, RV.z); pos.setXYZ(sd * 3 + 1, RV3.x, RV3.y, RV3.z); pos.setXYZ(sd * 3 + 2, RV2.x, RV2.y, RV2.z);
  }
  pos.needsUpdate = true; h.reins.visible = m.root.visible !== false;
}

// ============================================================================================ THE RIDER'S BODY
const HV = V3(), TG = V3(), TG2 = V3(), FWD = V3(), LEFT = V3(), BF = V3(), BL = V3(), DN = V3(0, -1, 0);
const la = V3(), lb = V3(), lc = V3(), ld = V3(), le = V3();
// two-bone leg: hip → knee → ankle on the target; the knee bends toward pole
function leg(up, lo, foot, toe, target, pole, toeDir = null) {
  if (!up || !lo || !foot) return;
  up.getWorldPosition(la); lo.getWorldPosition(lb); foot.getWorldPosition(lc);
  const l1 = la.distanceTo(lb), l2 = lb.distanceTo(lc), dv = ld.copy(target).sub(la); let dist = dv.length(); if (dist < 1e-4) return;
  const dn = dv.divideScalar(dist); dist = clamp(dist, Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.999);
  const ca = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1), sa = Math.sqrt(1 - ca * ca);
  const pl = le.copy(pole); pl.addScaledVector(dn, -pl.dot(dn)); if (pl.lengthSq() < 1e-6) pl.copy(FWD); pl.normalize();
  const knee = lb.copy(la).addScaledVector(dn, l1 * ca).addScaledVector(pl, l1 * sa);
  aimBone(up, lo, lc.copy(knee).sub(la), 1);
  lo.getWorldPosition(lb); aimBone(lo, foot, lc.copy(target).sub(lb), 1);
  if (toe && toeDir) aimBone(foot, toe, toeDir, 0.9);
}
function legs(s, tl, tr, pole, toeDir) {   // tl / tr: ankle targets for the left / right foot
  const B = s.B;
  leg(B.LeftUpLeg, B.LeftLeg, B.LeftFoot, B.LeftToeBase, tl, pole, toeDir);
  leg(B.RightUpLeg, B.RightLeg, B.RightFoot, B.RightToeBase, tr, pole, toeDir);
}
function hand(s, side, p, f, out, curl = 1, w = 1) { s.reach(side, { p, f, s: out, curl, blend: w < 1 }, w); }
// put the hips at a world point (the pivot carries the whole body)
function hipsTo(s, p) { s.B.Hips.getWorldPosition(HV); s.pivot.position.add(TG2.copy(p).sub(HV)); s.pivot.updateMatrixWorld(true); }
function bodyFrame(s, yaw, pitch = 0, roll = 0) { s.pivot.rotation.set(pitch, yaw, roll, 'YXZ'); s.pivot.updateMatrixWorld(true); FWD.set(0, 0, 1).applyQuaternion(s.pivot.quaternion); LEFT.set(1, 0, 0).applyQuaternion(s.pivot.quaternion); }
// P: { s } (the player, or a friend's puppet). seat: 0 / 1 (the truck's turret). anim: getting on / off
export function posePlayer(R, P, dt, seat = 0, anim = false) {
  const s = P.s; if (!s || !s.B || !s.B.Hips) return;
  s.vel.set(0, 0, 0); s.speed = 0;
  const yaw = R.rk === 'skate' ? R.yaw - Math.PI / 2 : R.yaw;
  s.yaw = s.aimYaw = s.moveA = yaw;
  POSE[R.rk](R, s, dt, seat, anim);
  s.pos.gy = R.y; if (s.jump) { s.jump.y = 0; s.jump.st = 'ground'; }
}
const POSE = {};
const t2 = V3(), t3 = V3();
POSE.skate = (R, s, dt, seat, anim) => {
  const B = s.B, f = fw(R.yaw), U = R.g.userData, deckY = R.y + U.deckY + (R.airb && R.rk === 'skate' ? Math.max(0, -R.pitch) * 0.05 : 0);
  const pushing = R.push != null && R.push > 0.05 && R.push < 0.85;
  R.pushK = damp(R.pushK || 0, pushing ? 1 : 0, 7, dt || 0.016);
  const want = R.grind ? 0.24 : R.airb ? (R.airT < 0.08 ? 0.32 : 0.27) : R.landT > 0 ? 0.3 : R.braking ? 0.22 : 0.15 + Math.min(0.05, Math.abs(R.v) * 0.008);
  R.crouch = damp(R.crouch || 0.15, want, 14, dt || 0.016); if (dt) R.landT = Math.max(0, (R.landT || 0) - dt);
  const bodyYaw = R.yaw - Math.PI / 2 + R.pushK * 1.05;
  bodyFrame(s, bodyYaw, 0, R.pushK ? 0 : -(R.roll || 0) * 0.8);
  // hips over the board's middle (a little toward the toe side), low
  BF.set(f.x, 0, f.z); BL.set(Math.cos(R.yaw), 0, -Math.sin(R.yaw));   // board forward, board left
  TG.set(R.x, deckY + 0.93 - R.crouch, R.z).addScaledVector(FWD, 0.04 + R.pushK * 0.02).addScaledVector(BF, -R.pushK * 0.12);
  hipsTo(s, TG);
  // feet: the front (left) foot over the front bolts, the back foot on the tail — or pushing off the ground
  const tl = t2.set(R.x, deckY + 0.075, R.z).addScaledVector(BF, R.pushK ? 0.13 : 0.2);
  const tr = t3.set(R.x, deckY + 0.075, R.z).addScaledVector(BF, -0.22);
  if (R.braking && !R.pushK) tr.addScaledVector(BF, -0.12).y -= 0.03;   // the tail drags
  if (pushing) {
    const ph = R.push, toe = { x: FWD.x * 0.16, z: FWD.z * 0.16 };
    if (ph < 0.15) { const k = smooth(0, 0.15, ph); tr.set(lerp(tr.x, R.x + BF.x * 0.22 + toe.x, k), deckY + 0.075 + Math.sin(k * Math.PI) * 0.08 - k * (deckY - R.y + 0.0), lerp(tr.z, R.z + BF.z * 0.22 + toe.z, k)); }
    else if (ph < 0.55) { if (!R.footW) { R.footW = { x: R.x + BF.x * 0.22 + toe.x, z: R.z + BF.z * 0.22 + toe.z }; } const gy = groundFor(R, R.footW.x, R.footW.z); tr.set(R.footW.x, gy + 0.075, R.footW.z); }
    else { R.footW = null; const k = smooth(0.55, 0.85, ph); const fx = R.x - BF.x * 0.45 + toe.x, fz = R.z - BF.z * 0.45 + toe.z; tr.set(lerp(fx, R.x - BF.x * 0.21, k), lerp(R.y, deckY, k) + 0.075 + Math.sin(k * Math.PI) * 0.12, lerp(fz, R.z - BF.z * 0.21, k)); }
  }
  legs(s, tl, tr, TG.copy(FWD).addScaledVector(UPV, 0.25), tv.copy(FWD).addScaledVector(UPV, -0.2));
  // the body twists back toward the way you roll; the head looks ahead; arms out for balance
  addTurn(B.Spine, LEFT, 0.12 + R.crouch * 0.6); addTurn(B.Spine1, UPV, (1 - R.pushK) * 0.35);
  addTurn(B.Neck, UPV, (1 - R.pushK) * 0.55); addTurn(B.Head, UPV, (1 - R.pushK) * 0.45);
  const wob = Math.sin(now() * 2.1 + R.idx) * 0.04, wide = R.grind ? 0.25 : R.airb ? 0.15 : 0;
  for (const sd of [-1, 1]) {   // (left hand toward the nose, right toward the tail)
    const tx = R.x + BF.x * (sd < 0 ? 0.42 + wide : -0.38 - wide) + FWD.x * 0.15, tz = R.z + BF.z * (sd < 0 ? 0.42 + wide : -0.38 - wide) + FWD.z * 0.15;
    hand(s, sd, tv.set(tx, deckY + 0.95 - R.crouch * 0.6 + wide * 0.5 + wob * sd, tz), tv2.copy(BF).multiplyScalar(sd < 0 ? 1 : -1).addScaledVector(DN, 0.5).normalize(), tv3.copy(FWD), 0.3, 0.75);
  }
};
POSE.scooter = (R, s, dt, seat, anim) => {
  const B = s.B, U = R.g.userData, f = fw(R.yaw), deckY = R.y + U.deckY;
  const pushing = R.push != null && R.push > 0.05 && R.push < 0.9;
  bodyFrame(s, R.yaw, 0, -(R.roll || 0) * 0.6);
  BF.set(f.x, 0, f.z); BL.set(Math.cos(R.yaw), 0, -Math.sin(R.yaw));
  const kneel = pushing ? 0.1 * Math.sin(clamp(R.push, 0, 1) * Math.PI) : 0;
  TG.set(R.x, deckY + 0.95 - 0.05 - kneel, R.z).addScaledVector(BF, -0.08);
  hipsTo(s, TG);
  const tl = t2.set(R.x, deckY + 0.075, R.z).addScaledVector(BF, 0.06).addScaledVector(BL, 0.02);
  const tr = t3.set(R.x, deckY + 0.075, R.z).addScaledVector(BF, -0.12).addScaledVector(BL, -0.03);
  if (R.braking) tr.copy(TG2.set(R.x, R.y + 0.2, R.z).addScaledVector(BF, -0.3));   // the foot on the rear fender
  if (pushing) {
    const ph = R.push;
    if (ph < 0.15) { const k = smooth(0, 0.15, ph); tr.lerp(TG2.set(R.x + BF.x * 0.05 - BL.x * 0.15, R.y + 0.08, R.z + BF.z * 0.05 - BL.z * 0.15), k); }
    else if (ph < 0.6) { if (!R.footW) R.footW = { x: R.x + BF.x * 0.05 - BL.x * 0.15, z: R.z + BF.z * 0.05 - BL.z * 0.15 }; tr.set(R.footW.x, groundFor(R, R.footW.x, R.footW.z) + 0.075, R.footW.z); }
    else { R.footW = null; const k = smooth(0.6, 0.9, ph); tr.set(lerp(R.x - BF.x * 0.5 - BL.x * 0.15, tr.x, k), lerp(R.y + 0.12, deckY + 0.075, k) + Math.sin(k * Math.PI) * 0.1, lerp(R.z - BF.z * 0.5 - BL.z * 0.15, tr.z, k)); }
  }
  legs(s, tl, tr, TG.copy(FWD).addScaledVector(UPV, 0.2), tv.copy(FWD).addScaledVector(UPV, -0.2));
  addTurn(B.Spine, LEFT, 0.22 + kneel); addTurn(B.Neck, LEFT, -0.15);
  U.steer.updateMatrixWorld(true);
  for (const sd of [-1, 1]) { TG.set(-sd * 0.22, 0.66, -0.06); U.steer.localToWorld(TG); hand(s, sd, TG, tv2.copy(FWD).addScaledVector(DN, 0.6).normalize(), tv3.copy(LEFT).multiplyScalar(-sd), 1); }
};
POSE.cart = (R, s, dt, seat, anim) => {   // a friend sat in the basket: knees up, hands on the rim
  const B = s.B, U = R.g.userData, f = fw(R.yaw);
  bodyFrame(s, R.yaw);
  R.g.updateMatrixWorld(true);
  TG.set(0, U.basketY + 0.12, -0.18); R.g.localToWorld(TG); hipsTo(s, TG);
  t2.set(0.12, U.basketY + 0.1, 0.32); R.g.localToWorld(t2); t3.set(-0.12, U.basketY + 0.1, 0.32); R.g.localToWorld(t3);
  legs(s, t2, t3, TG.copy(UPV).addScaledVector(FWD, 0.5), tv.copy(FWD).addScaledVector(UPV, 0.2));
  addTurn(B.Spine, LEFT, -0.1);
  for (const sd of [-1, 1]) { TG.set(-sd * 0.25, 0.98, 0.0); R.g.localToWorld(TG); hand(s, sd, TG, tv2.copy(DN), tv3.copy(FWD), 1, 0.9); }
};
POSE.horse = (R, s, dt, seat, anim) => {
  const B = s.B, h = R.h, m = h.m;
  m.torso.updateMatrixWorld(true); h.saddle.updateMatrixWorld(true);
  // the body follows the horse's back (part of its pitch), leans into a gallop, posts the trot
  const gw = m.gw, gs = gw.walk + gw.trot + gw.gallop || 1, mv = m.mv, ph2 = m.phase * Math.PI * 2;
  const trot = mv * gw.trot / gs, gal = mv * gw.gallop / gs;
  m.torso.getWorldQuaternion(tq); EU.setFromQuaternion(tq, 'YXZ');
  bodyFrame(s, R.yaw, clamp(EU.x, -0.5, 0.5) * 0.6, EU.z * 0.5);
  TG.set(0, 0.07, -0.02); h.saddle.localToWorld(TG);
  TG.y += 0.02 + trot * Math.max(0, Math.sin(ph2 * 2)) * 0.06 + gal * 0.07;
  TG.addScaledVector(FWD, gal * 0.06);
  hipsTo(s, TG);
  // feet in the stirrups, knees out round the barrel
  for (const [k, st] of h.stirrups.entries()) { st.updateMatrixWorld(true); (k ? t2 : t3).set(0, 0.07, -0.03).applyMatrix4(st.matrixWorld); }
  // stirrups[0] hangs on the horse's right (−x local): the rider's right foot
  const pole = TG.copy(FWD).addScaledVector(UPV, 0.2);
  leg(B.LeftUpLeg, B.LeftLeg, B.LeftFoot, B.LeftToeBase, t2, tv.copy(pole).addScaledVector(LEFT, 0.6), tv2.copy(FWD).addScaledVector(UPV, -0.1));
  leg(B.RightUpLeg, B.RightLeg, B.RightFoot, B.RightToeBase, t3, tv.copy(pole).addScaledVector(LEFT, -0.6), tv2.copy(FWD).addScaledVector(UPV, -0.1));
  addTurn(B.Spine, LEFT, 0.08 + gal * 0.45 + trot * 0.1 + (R.rear || 0) * 0.35); addTurn(B.Neck, LEFT, -0.1 - gal * 0.3);
  // hands on the reins over the withers (a gun hand comes off them: armedStep)
  const hands = [V3(), V3()];
  for (const sd of [-1, 1]) { TG.set(-sd * 0.045, 0.1 + gal * 0.02, 0.13 + gal * 0.04); h.saddle.localToWorld(TG); hands[sd < 0 ? 0 : 1].copy(TG); }
  R.handsW = hands;
  if (!R.gunHand) for (const sd of [-1, 1]) hand(s, sd, hands[sd < 0 ? 0 : 1], tv2.copy(FWD).addScaledVector(DN, 0.8).normalize(), tv3.copy(LEFT).multiplyScalar(-sd), 1);
  else hand(s, -1, hands[0], tv2.copy(FWD).addScaledVector(DN, 0.8).normalize(), tv3.copy(LEFT), 1);
  reins(R, R.gunHand ? [hands[0], hands[0]] : hands);
};
POSE.armored = (R, s, dt, seat, anim) => {
  const B = s.B, U = R.g.userData; R.g.updateMatrixWorld(true);
  if (seat === 1) {   // standing in the hatch, hands on the spade grips, turning with the ring
    U.turret.updateMatrixWorld(true); U.cradle.updateMatrixWorld(true);
    U.turret.getWorldQuaternion(tq); EU.setFromQuaternion(tq, 'YXZ'); bodyFrame(s, EU.y);
    TG.set(0, -0.12, -0.45); U.turret.localToWorld(TG); hipsTo(s, TG);
    t2.set(0.15, -0.95, -0.4); U.turret.localToWorld(t2); t3.set(-0.15, -0.95, -0.42); U.turret.localToWorld(t3);
    legs(s, t2, t3, TG.copy(FWD), tv.copy(FWD));
    addTurn(B.Spine, LEFT, 0.25 + (R.tPitch || 0) * 0.3);
    for (const [k, sd] of [[0, 1], [1, -1]]) { TG.copy(U.grips[k]); U.cradle.localToWorld(TG); hand(s, sd, TG, tv2.copy(FWD).addScaledVector(DN, 0.9).normalize(), tv3.copy(LEFT).multiplyScalar(-sd), 1); }
    return;
  }
  bodyFrame(s, R.yaw, -(R.pitch || 0), R.roll || 0);
  TG.copy(U.seat); R.g.localToWorld(TG); hipsTo(s, TG);
  t2.set(U.seat.x + 0.12, U.seat.y - 0.38, U.seat.z + 0.5); R.g.localToWorld(t2); t3.set(U.seat.x - 0.12, U.seat.y - 0.38, U.seat.z + 0.5); R.g.localToWorld(t3);
  legs(s, t2, t3, TG.copy(FWD).addScaledVector(UPV, 0.3), tv.copy(FWD).addScaledVector(UPV, 0.2));
  addTurn(B.Spine, LEFT, -0.15);
  U.sw.updateMatrixWorld(true);
  for (const sd of [-1, 1]) { TG.set(-sd * 0.17, 0.05, 0); U.sw.localToWorld(TG); hand(s, sd, TG, tv2.copy(FWD).addScaledVector(DN, 0.3).normalize(), tv3.copy(LEFT).multiplyScalar(-sd), 1); }
};
POSE.mower = (R, s, dt, seat, anim) => {
  const B = s.B, U = R.g.userData; R.g.updateMatrixWorld(true);
  bodyFrame(s, R.yaw);
  TG.copy(U.seat); TG.y += 0.08; R.g.localToWorld(TG); TG.y += Math.sin(now() * 47) * 0.002 * (R.thr || 0.3); hipsTo(s, TG);
  t2.set(0.22, 0.47, 0.25); R.g.localToWorld(t2); t3.set(-0.22, 0.47, 0.25); R.g.localToWorld(t3);
  legs(s, t2, t3, TG.copy(FWD).addScaledVector(UPV, 0.6), tv.copy(FWD).addScaledVector(UPV, 0.2));
  addTurn(B.Spine, LEFT, 0.08);
  U.sw.updateMatrixWorld(true);
  for (const sd of [-1, 1]) { TG.set(-sd * 0.13, 0.03, 0); U.sw.localToWorld(TG); hand(s, sd, TG, tv2.copy(FWD).addScaledVector(DN, 0.5).normalize(), tv3.copy(LEFT).multiplyScalar(-sd), 1); }
};

// ============================================================================================ SOUND, PER RIDE
const GOFF = { walk: [0.25, 0.75, 0, 0.5], trot: [0, 0.5, 0.5, 0], gallop: [0.62, 0.5, 0, 0.12] };
function sounds(R, dt, I, mine) {
  const sn = R.snd || (R.snd = {}), sp = Math.abs(R.v || 0), at = tv3.set(R.x, R.y + 0.5, R.z), pos = mine ? null : at;
  const L = (k, name, ref = 3) => { if (!sn[k] || sn[k].dead || sn[k].mine !== mine) { if (sn[k]) sn[k].stop(0.05); sn[k] = loop(name, ref, !mine); sn[k].mine = mine; } return sn[k]; };
  if (R.rk === 'skate' || R.rk === 'scooter') {
    const rough = roughAt(R.x, R.z, R.y), on = !R.airb && !R.grind && sp > 0.2;
    L('roll', 'act/mp_skate', 2.5).set(on ? clamp(sp / 5.5, 0, 1) * (rough ? 0.25 : 0.55) * (R.rk === 'scooter' ? 0.7 : 1) : 0, (rough ? 0.55 : 0.78 + sp * 0.06) * (R.rk === 'scooter' ? 1.35 : 1), pos);
    if (R.grind) { R.grT = (R.grT || 0) - dt; if (R.grT <= 0) { R.grT = 0.22; sfx(pick('act/m_scrape', 6), at, { gain: 0.32 + Math.min(0.3, sp * 0.04), rate: R.grind.mat === 'metal' ? 1.9 : 1.2 }); } }
    if (R.push != null && R.push > 0.15 && R.push - dt * 1.3 <= 0.15 && !R.airb) sfx(pick('steps/crunch', 18), at, { gain: 0.12, rate: 1.3 });
    return;
  }
  if (R.rk === 'horse') {
    const m = R.h.m, gw = m.gw, gs = gw.walk + gw.trot + gw.gallop || 1, ph = m.phase, prev = R.php ?? ph; R.php = ph;
    if (m.mv > 0.08 && !R.airb) {
      const gk = gw.gallop > gw.trot && gw.gallop > gw.walk ? 'gallop' : gw.trot > gw.walk ? 'trot' : 'walk', off = GOFF[gk];
      const k = W().groundKind ? W().groundKind(R.x, R.z) : 'dirt', hard = k === 'asphalt' || k === 'concrete' || k === 'wood';
      for (let i = 0; i < 4; i++) { const a = (prev + off[i]) % 1, b = (ph + off[i]) % 1; if (b < a) sfx('act/rd_hoof_' + ((i + (R.idx | 0)) % 4), at, { gain: (hard ? 0.5 : 0.32) * (mine ? 0.8 : 1) * (gk === 'walk' ? 0.7 : 1), rate: hard ? 1.05 : 0.72, vary: 0.12, ref: 4 }); }
    }
    L('gal', 'act/rd_gallop', 5).set(m.mv * gw.gallop / gs * 0.5, 0.92 + sp * 0.012, pos);
    if (sp > 9 && Math.random() < dt * 0.08) sfx('act/rd_whinny_low', at, { gain: 0.25, rate: 1.3 });
    return;
  }
  if (R.rk === 'armored') {
    const live = (cur === R || R.remoteT > 0) && (R.engineT ?? 1) > -0.3;
    if (live && !sn.eng) { sn.eng = diesel(); if (cur === R) { for (let i = 0; i < 5; i++) sfx('act/mp_lid_1', at, { gain: 0.12, rate: 0.45, delay: i * 0.12 }); } }
    if (sn.eng) { R.rpm = damp(R.rpm || 0, live ? clamp(0.12 + Math.abs(R.v) / 15 + (R.thr || 0) * 0.25, 0, 1) : 0, 3, dt); const d = mine ? 1 : clamp(1 - Math.hypot(R.x - (E.camera ? E.camera.position.x : R.x), R.z - (E.camera ? E.camera.position.z : R.z)) / 60, 0, 1); sn.eng.set(R.rpm, R.thr || 0, live ? 0.22 * d : 0); if (!live && R.rpm < 0.02) { sn.eng.stop(); sn.eng = null; } }
    L('rumble', 'act/j_gen', 6).set(live ? 0.18 + (R.thr || 0) * 0.1 : 0, 0.55 + (R.rpm || 0) * 0.5, pos);
    return;
  }
  if (R.rk === 'mower') {
    const live = (cur === R || R.remoteT > 0) && (R.engineT ?? 1) > -0.4 && R.fuel > 0;
    L('eng', 'act/mp_mower', 4).set(live ? 0.42 + (R.blades ? 0.14 : 0) : 0, live ? 0.82 + (R.thr || 0) * 0.15 + (R.blades ? 0.06 : 0) : 0.6, pos);
    if (live && R.engineT < 0 && !R.pulled) { R.pulled = true; sfx('act/mp_mower', at, { gain: 0.35, rate: 0.7 }); }
    if (!live) R.pulled = false;
  }
}
function stopSounds(R, keepIdle = false) { if (!R.snd) return; for (const k in R.snd) { const h = R.snd[k]; if (h && h.stop) h.stop(0.3); } R.snd = {}; }

// ============================================================================================ THE MOWER REALLY MOWS
const MOW = { im: null, segs: [], n: 0, max: 1400, gt: null, gtT: -9, dirtyT: 0, lx: null, lz: null, clipT: 0,
  reset() { if (this.im && this.im.parent) this.im.parent.remove(this.im); this.im = null; this.segs.length = 0; this.n = 0; this.gt = null; this.gtT = -9; this.lx = this.lz = null; } };
function grassTex() {
  const t = performance.now() / 1000; if (MOW.gt || t - MOW.gtT < 2) return MOW.gt; MOW.gtT = t;
  try { const z = ZA(), m = W().grass && W().grass.mesh && W().grass.mesh.material, pr = z && z.renderer && m && z.renderer.properties.get(m); const u = pr && pr.uniforms; MOW.gt = u && u.dmap && u.dmap.value && u.dmap.value.image ? u.dmap.value : null; } catch { MOW.gt = null; }
  return MOW.gt;
}
function cutGrass(x, z, yaw) {
  const T = grassTex(); if (!T) return;
  const d = T.image.data, N = T.image.width || 512, HALF = 160, c = Math.cos(yaw), s = Math.sin(yaw);
  for (let a = -0.5; a <= 0.5; a += 0.25) for (const b of [-0.15, 0.15]) {
    const wx = x + a * c + b * s, wz = z - a * s + b * c, i = Math.round((wx + HALF) / (HALF * 2) * (N - 1)), j = Math.round((wz + HALF) / (HALF * 2) * (N - 1));
    if (i < 0 || j < 0 || i >= N || j >= N) continue; const k = (j * N + i) * 4; if (d[k] > 0.22) d[k] = 0.22;
  }
  MOW.dirtyT = Math.max(MOW.dirtyT, 0.001);
}
function stripe(x, z, yaw, save = true) {
  if (!MOW.im) {
    const g = new THREE.PlaneGeometry(1.06, 0.26).rotateX(-Math.PI / 2);
    // cut grass: fine streaks the way the blades laid it, soft edges where the swath meets the long grass
    const tex = canvasTex(64, 64, (x, w, h) => { x.fillStyle = '#9a9a9a'; x.fillRect(0, 0, w, h); for (let k = 0; k < 260; k++) { const v = 110 + Math.random() * 120 | 0; x.fillStyle = `rgba(${v},${v},${v},0.5)`; x.fillRect(Math.random() * w, Math.random() * h, 1, 3 + Math.random() * 8); } });
    const al = canvasTex(64, 8, (x, w, h) => { const gr = x.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#000'); gr.addColorStop(0.16, '#fff'); gr.addColorStop(0.84, '#fff'); gr.addColorStop(1, '#000'); x.fillStyle = gr; x.fillRect(0, 0, w, h); });
    tex.repeat.set(1, 0.25);
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex, alphaMap: al, roughness: 1, transparent: true, opacity: 0.34, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 });
    MOW.im = new THREE.InstancedMesh(g, m, MOW.max); MOW.im.count = 0; MOW.im.frustumCulled = false; MOW.im.receiveShadow = true; MOW.im.renderOrder = 1; E.scene.add(MOW.im);
  }
  const i = MOW.n % MOW.max; MOW.n++;
  const sx = Math.sin(yaw), cz = Math.cos(yaw), light = Math.abs(sx) > Math.abs(cz) ? sx > 0 : cz > 0;   // classic lawn stripes: light one way, dark coming back
  tq.setFromAxisAngle(UPV, yaw); MX.compose(tv.set(x, W().groundY(x, z, 0, true) + 0.025, z), tq, tv2.set(1, 1, 1));
  MOW.im.setMatrixAt(i, MX); MOW.im.setColorAt(i, new THREE.Color().setRGB(light ? 0.5 : 0.16, light ? 0.62 : 0.24, light ? 0.3 : 0.09));
  MOW.im.count = Math.min(MOW.max, MOW.n); MOW.im.instanceMatrix.needsUpdate = true; if (MOW.im.instanceColor) MOW.im.instanceColor.needsUpdate = true;
  cutGrass(x, z, yaw);
  if (save) { MOW.segs.push([r2(x), r2(z), r2(yaw)]); if (MOW.segs.length > MOW.max) MOW.segs.shift(); }
}
function mowable(x, z) { const w = W(); if (w.houseAt(x, z)) return false; const k = w.groundKind ? w.groundKind(x, z) : 'grass'; return k === 'grass' || k === 'leaves' || k === 'mud'; }
function mowStep(R, dt) {
  const f = fw(R.yaw), x = R.x + f.x * 0.12, z = R.z + f.z * 0.12;
  if (MOW.lx == null) { MOW.lx = x; MOW.lz = z; }
  const dd = Math.hypot(x - MOW.lx, z - MOW.lz);
  if (dd > 0.2) { if (dd < 1.5 && mowable(x, z)) stripe(x, z, R.yaw); MOW.lx = x; MOW.lz = z; }
  MOW.clipT -= dt;
  if (Math.abs(R.v) > 0.3 && MOW.clipT <= 0 && mowable(x, z) && E.fx && E.fx.debris) {
    MOW.clipT = mobile() ? 0.16 : 0.08;
    const ch = toWorld(R, -0.72, 0.1), side = tv2.set(-Math.cos(R.yaw), 0.4, Math.sin(R.yaw));
    E.fx.debris(tv.set(ch.x, R.y + 0.18, ch.z), side, 'leaf', 2, 0.55, 0.1, R.y, [0.3, 0.5, 0.14]);
  }
}

// ============================================================================================ THE SHOPPING CART (pushed on foot)
function startPush(R, P) {
  if (CART || cur) return false;
  CART = { R, P, hp0: P.hp, rat: 0 }; R.v = 0; R.loose = 0;
  try { const z = ZA(); if (P.arms && P.arms.cur && z && z.equipMelee) z.equipMelee('fists', true); } catch { }
  if (ACTA) ACTA.buff('cart', 36000, { label: 'Pushing a cart', icon: '🛒', speed: 0.86 });
  sfx(pick('act/mp_chain', 4), tv.set(R.x, 0.9, R.z), { gain: 0.25, rate: 1.4 });
  toast(isTouch() ? 'Walk to push it · USE lets go · ram the dead out of the way' : 'Walk to push it · E lets go · ram the dead out of the way', 'grey');
  return true;
}
function letGo() {
  const C = CART; if (!C) return; CART = null;
  try { window.ZA_ACT.buffs.delete('cart'); } catch { }   // (the pushing pace ends)
  const R = C.R; R.loose = Math.abs(R.v) > 0.6 ? 1.2 : 0; stopSounds(R);
  if (online()) NET.event('zaRide', { a: 'park', i: R.idx, x: r2(R.x), z: r2(R.z), yaw: r2(R.yaw), y: r2(R.y), v: r2(R.loose ? R.v : 0) });
}
const CV = V3();
function cartTick(dt) {
  const C = CART, R = C.R, P = C.P, S = P.s, g = G();
  if (!P.alive || (g.state !== 'play' && g.state !== 'bag') || (g.mouse && g.mouse.left) || P.hp < C.hp0 - 6 || cur || (ZA() && ZA().DRIVE && ZA().DRIVE.active()) || (S.jump && S.jump.y > 0.35) || S.climbing || (S.gy || 0) > R.y + 0.5) { letGo(); return; }
  C.hp0 = P.hp;
  R.yaw = dampAngle(R.yaw, S.yaw, 4.5, dt);
  const f = fw(R.yaw), ox = R.x, oz = R.z, oyaw = R.yaw;
  R.x = S.pos.x + f.x * 0.98; R.z = S.pos.z + f.z * 0.98;
  let px = 0, pz = 0;
  for (const lz of [0.34, -0.2]) { const c = { x: R.x + f.x * lz, z: R.z + f.z * lz }, h = hitBoxes(c.x, c.z, 0.3, R.y, null, 0.3); if (h.b) { R.x += h.dx; R.z += h.dz; px += h.dx; pz += h.dz; } }
  if (px || pz) { S.pos.x += px; S.pos.z += pz; if (Math.hypot(px, pz) > 0.02 && Math.abs(R.v) > 2) { sfx(pick('r/metal_hit', 5), tv.set(R.x + f.x * 0.5, 0.6, R.z + f.z * 0.5), { gain: 0.35 }); R.v *= 0.3; } }
  const fv = dt > 0 ? ((R.x - ox) * f.x + (R.z - oz) * f.z) / dt : 0;
  R.v = damp(R.v || 0, clamp(fv, -4, 7), 10, dt); R.yr = damp(R.yr || 0, wrapPi(R.yaw - oyaw) / Math.max(dt, 1e-3), 8, dt);
  R.y = groundFor(R); R.spin += R.v / 0.062 * dt;
  R.roll = Math.abs(R.v) > 0.3 ? Math.sin(now() * 37) * 0.006 * Math.min(1, Math.abs(R.v) / 3) : 0;
  look(R, dt);
  hitUnits(R, dt);
  // hands on the handle (the pose goes on top of the walk)
  R.g.updateMatrixWorld(true);
  for (const sd of [-1, 1]) { CV.set(-sd * 0.19, 1.04, -0.5); R.g.localToWorld(CV); S.reach(sd, { p: CV, f: tv2.set(f.x, -0.35, f.z).normalize(), s: tv3.set(-Math.cos(R.yaw) * sd, 0, Math.sin(R.yaw) * sd), curl: 1 }, 1); }
  // the rattle: a wire basket on four casters (the rolling, and the basket jingling on every bump)
  const sn = R.snd || (R.snd = {}); if (!sn.roll || sn.roll.dead) sn.roll = loop('act/mp_skate', 2.5, false);
  sn.roll.set(clamp(Math.abs(R.v) / 3.5, 0, 1) * 0.32, 1.25 + Math.abs(R.v) * 0.08, null);
  C.rat -= dt * (Math.abs(R.v) > 0.25 ? 1 : 0);
  if (C.rat <= 0 && Math.abs(R.v) > 0.25) { C.rat = 0.06 + Math.random() * 0.22 / Math.min(2, 0.5 + Math.abs(R.v) * 0.4); sfx(pick('act/mp_chain', 4), null, { gain: 0.04 + Math.min(4, Math.abs(R.v)) * 0.035, rate: 1.6 + Math.random() * 0.8, vary: 0.2 }); if (Math.random() < 0.15) sfx(pick('r/keys', 7), null, { gain: 0.05, rate: 1.4 }); }
  if (Math.abs(R.v) > 2.5 && E.noise) { C.nT = (C.nT || 0) - dt; if (C.nT <= 0) { C.nT = 0.6; E.noise(tv.set(R.x, 0, R.z), 7); } }
}

// ============================================================================================ ONLINE: RIDING ALONG (the cart's basket, the truck's turret)
function passengerOn(id, R, seat, P) {
  if (!P || cur || CART) return false;
  const Q = { ride: true, passenger: true, kind: R.rk === 'armored' ? 'truck' : 'bike', rk: R.rk, R, id, seat, x: R.x, z: R.z, y: R.y, yaw: R.yaw, v: 0, exitHeld: true };
  if (!H.seize(Q, P)) return false;
  PASS = Q; cur = Q; rider = P;
  P.s.vel.set(0, 0, 0); P.s.speed = 0; P.s.resetActs && P.s.resetActs();
  sfx(R.rk === 'cart' ? pick('act/mp_chain', 4) : 'r/door_open_0', tv.set(R.x, 1, R.z), { gain: 0.4 });
  toast(R.rk === 'cart' ? (isTouch() ? 'In the cart! FIRE shoots with a gun out · EXIT climbs out' : 'In the cart! Shoot with a gun out · E climbs out') : (isTouch() ? 'On the .50 — FIRE shoots, aim with the view · EXIT climbs down' : 'On the .50 — hold the left mouse to fire · E climbs down'), 'good');
  return true;
}
function passengerStep(dt, I) {
  const Q = PASS; if (!Q || !rider) return;
  if (I.exit && !Q.exitHeld) { Q.exitHeld = true; passengerOff(); return; }
  if (!I.exit) Q.exitHeld = false;
  const R = Q.R; Q.x = R.x; Q.z = R.z; Q.y = R.y; Q.yaw = R.yaw; Q.v = R.v;
  posePlayer(R, rider, dt, Q.seat);
}
function passengerTick() {
  const Q = PASS; if (!Q) return;
  if (!online()) { passengerOff(null); return; }
  const p = NET.players().find(q => q.id === Q.id), v = p && p.veh;
  const on = v && ((v[0] === 'rd' && rides[v[1]] === Q.R) || (v[0] === 'b' && v[1] === 900 + Q.R.idx));
  if (!on) { passengerOff(Q.R.rk === 'cart' ? 'They let go of the cart — you climb out' : 'The truck\'s empty — you climb down'); return; }
  if (rider && rider.alive === false) passengerOff(null);
}
function passengerOff(msg = null) {
  const Q = PASS, P = rider; PASS = null; if (cur === Q) { cur = null; rider = null; }
  if (!Q || !P) return;
  const R = Q.R, at = outSpot(R) || fallSpot(R);
  if (P.s) { P.s.place(at.x, at.z, R.yaw, W().groundY(at.x, at.z, R.y + 0.5, false)); P.s.pivot.rotation.set(0, R.yaw, 0); }
  if (msg) toast(msg, 'grey');
  H.release(Q);
}

// ============================================================================================ SHOOTING FROM THE SADDLE / THE TURRET (main.js playerStep hook)
// armed(): main.js lets this run the gun instead of hiding it (a horse with a gun out, the turret, a gun in the cart)
export function armed() {
  const c = cur; if (!c || !rider || c.anim) return false;
  if (c.passenger) return c.rk === 'armored' || !!(rider.arms && rider.arms.cur);
  if (c.rk === 'armored') return (c.seat | 0) === 1;
  if (c.rk === 'horse') return !!(rider.arms && rider.arms.cur) && !(c.rearT > 0);
  return false;
}
const TURRET_W = { id: 'm2', name: '.50 CAL', hold: 'rifle', dmg: 85, rpm: 450, auto: true, hip: 0.012, aim: 0.012, recoil: 0.05, range: 170, snd: 'sniper', loud: 140 };
const MZ = V3(), AIMV = V3();
export function armedStep(dt, X) {   // X: { G, P, A, MEL, fire, MP, STATS, refreshHitShapes, cursorAim }
  const g = X.G, P = X.P, S = P.s, A = X.A, c = cur, R = c.passenger ? c.R : c;
  try { X.cursorAim && X.cursorAim(); } catch { }
  const trigger = g.state === 'play' && ((g.mouse && g.mouse.left) || TB.fire);
  if (R.rk === 'armored') {   // the .50: the ring turns to the aim, the barrel lifts; a belt of 100, then a reload
    const U = R.g.userData; R.g.updateMatrixWorld(true);
    tv.set(0, 0.4, 0.25); U.turret.localToWorld(tv);
    const dx = g.aimPoint.x - tv.x, dy = g.aimPoint.y - tv.y, dz = g.aimPoint.z - tv.z, want = wrapPi(Math.atan2(dx, dz) - R.yaw), wp = clamp(Math.atan2(dy, Math.hypot(dx, dz)), -0.18, 0.62);
    R.tYaw = (R.tYaw || 0) + clamp(wrapPi(want - (R.tYaw || 0)), -3 * dt, 3 * dt); R.tPitch = damp(R.tPitch || 0, wp, 6, dt);
    R.fireCd = (R.fireCd || 0) - dt; R.kick = damp(R.kick || 0, 0, 18, dt);
    if (R.reloadT > 0) { R.reloadT -= dt; if (R.reloadT <= 0) { R.belt = 100; sfx('act/mp_lid_0', tv.set(R.x, 2.8, R.z), { gain: 0.45, rate: 0.8 }); } }
    R.firing = false;
    if (trigger && R.fireCd <= 0 && !(R.reloadT > 0) && Math.abs(wrapPi(want - R.tYaw)) < 0.25) {
      R.fireCd = 60 / TURRET_W.rpm; R.belt = (R.belt ?? 100) - 1; R.kick = 1; R.firing = true;
      U.cradle.updateMatrixWorld(true); MZ.set(0, 0, U.muzzleZ); U.cradle.localToWorld(MZ);
      const real = P.arms, fake = { W: TURRET_W, aimW: 1, burst: 0, heat: 0, gun: null, muzzle: v => v.copy(MZ) };
      P.arms = fake; try { X.fire(P, AIMV.copy(g.aimPoint), { spreadMul: 1 }); } catch (e) { console.error('[w9] turret', e); } finally { P.arms = real; }
      if (X.MP && X.MP.shot) X.MP.shot(P, 'sniper');
      if (E.fx && E.fx.shell) { tv.set(0.1, 0.05, -0.05); U.cradle.localToWorld(tv); E.fx.shell(tv, tv2.set(Math.cos(R.yaw + R.tYaw), 0.6, -Math.sin(R.yaw + R.tYaw))); }
      if (E.C) E.C.shake = Math.max(E.C.shake || 0, 0.12);
      g.recoilP = (g.recoilP || 0) + 0.012;
      if (g.stats) g.stats.shots++;
      if (R.belt <= 0) { R.reloadT = 3.2; toast('Belt\'s empty — loading a new one…', 'warn'); sfx('act/mp_lid_1', tv.set(R.x, 2.8, R.z), { gain: 0.4, rate: 0.7 }); }
    }
    A.update(dt, { trigger: false }); for (const id in A.guns) A.guns[id].visible = false; X.MEL.hideAll();
  } else {   // your own gun: from the saddle, or sat in the cart
    const gun = !!A.cur;
    if (!gun) { A.update(dt, { trigger: false }); X.MEL.hideAll(); }
    else {
      const eye = P.head || S.pos, dx = g.aimPoint.x - eye.x, dy = g.aimPoint.y - eye.y, dz = g.aimPoint.z - eye.z, hd = Math.hypot(dx, dz) || 1;
      const aimYaw = Math.atan2(dx, dz), rel = clamp(wrapPi(aimYaw - S.yaw), -1.5, 1.5);
      S.aimYaw = S.yaw + rel; S.aimPitch = Math.atan2(dy, hd); S.combatW = damp(S.combatW || 0, 1, 9, dt);
      addTurn(S.B.Spine, UPV, rel * 0.45); addTurn(S.B.Spine1, UPV, rel * 0.35);
      if (R.rk === 'horse') R.gunHand = true;
      const W2 = A.W, am = A.ammo[A.cur]; if (am && W2.ammo) am.res = g.inv[W2.ammo] || 0;
      const fired = A.update(dt, { trigger, aim: true, sprint: false, crouch: false });
      if (am && W2.ammo) g.inv[W2.ammo] = am.res;
      A.pose(dt, {});
      if (fired) {
        X.fire(P, g.aimPoint, { spreadMul: 1 + Math.min(1.5, Math.abs(R.v || 0) * 0.15) });
        if (!A.W.silent && X.MP) X.MP.shot(P, A.cur);
        const k = A.W.recoil * 0.8; g.recoilP = (g.recoilP || 0) + k * 0.35; g.recoilY = (g.recoilY || 0) + (Math.random() - 0.5) * k * 0.25;
        if (g.stats) g.stats.shots++; try { X.STATS && X.STATS.event('shot'); } catch { }
        if (R.rk === 'horse') { R.fear = Math.min(3, (R.fear || 0) + 0.18); }   // (it flinches at the shots, a little)
      }
      for (const id in A.guns) A.guns[id].visible = id === A.cur && S.visible;
      X.MEL.hideAll();
    }
  }
  g.useReq = false; g.jumpReq = false; g.clickReq = false;
  try { X.refreshHitShapes(P); } catch { }
}

// ============================================================================================ THE CAMERA (drive.js cameraTarget)
export function camera(V0, camT) {
  const R = V0.passenger ? V0.R : V0, sp = Math.abs(R.v || 0), seat = V0.passenger ? V0.seat : (R.seat | 0);
  if (R.rk === 'skate' || R.rk === 'scooter') { camT.pos.set(R.x, R.y + 1.25, R.z); camT.dist = 3.5 + sp * 0.06; camT.height = 0.45; camT.fov = 57 + sp * 0.9; camT.yaw = R.yaw; }
  else if (R.rk === 'cart') { camT.pos.set(R.x, R.y + 1.4, R.z); camT.dist = 3.8; camT.height = 0.7; camT.fov = 58; camT.yaw = R.yaw; }
  else if (R.rk === 'horse') { camT.pos.set(R.x, R.y + 2.1, R.z); camT.dist = 5.2 + sp * 0.09; camT.height = 0.75; camT.fov = 57 + sp * 0.7; camT.yaw = R.yaw; }
  else if (R.rk === 'armored') {
    if (seat === 1) { camT.pos.set(R.x, R.y + 3.5, R.z); camT.dist = 5.2; camT.height = 0.8; camT.fov = 60; camT.yaw = G().camYaw ?? R.yaw; }   // (on the gun: the view stays where you put it)
    else { camT.pos.set(R.x, R.y + 2.4, R.z); camT.dist = 9.2; camT.height = 1.4; camT.fov = 60 + Math.min(8, sp * 0.4); camT.yaw = R.v < -0.5 ? dampAngle(camT.yaw, R.yaw, 0.8, 1 / 60) : R.yaw; }
  } else { camT.pos.set(R.x, R.y + 1.5, R.z); camT.dist = 4.4; camT.height = 0.9; camT.fov = 58; camT.yaw = R.v < -0.3 ? dampAngle(camT.yaw, R.yaw, 0.8, 1 / 60) : R.yaw; }
  camT.kind = R.rk; camT.speed = sp;
  if (DBG.cam) { camT.dist = DBG.cam.dist ?? camT.dist; camT.height = DBG.cam.height ?? camT.height; camT.fov = DBG.cam.fov ?? camT.fov; camT.pos.y += DBG.cam.y || 0; }   // (tests: a closer look)
  return camT;
}
export function hudInfo(V0) {
  const R = V0.passenger ? V0.R : V0;
  return { spd: Math.round(Math.abs(R.v || 0) * 3.6), fuel: R.fuel ?? 0, alt: null, spool: null, pass: !(R.rk === 'armored' || R.rk === 'mower') || !!V0.passenger };
}
// solid to everyone else (drive.js pushBodies / collideCar): fn(x, z, yaw, hx, hz, bo, y)
export function solids(fn) {
  for (const R of rides) {
    if (R === cur || (CART && CART.R === R)) continue;
    if (R.rk === 'skate' || R.rk === 'scooter') continue;   // (you step over a board)
    fn(R.x, R.z, R.yaw, R.hx, R.hz, 0, R.y);
  }
}

// ============================================================================================ ONLINE: WHAT THE OTHERS ARE TOLD (main.js mpVehicle → drive.js pillionVeh)
// ['rd', i, x, z, yaw, y, v, a, b, c, d]: skate / scooter a = flags (1 air, 2 grind, 4 push, 8 brake), b = push phase ×100,
// c = pitch ×100 · horse a = gait, b = rear ×100, c = fear ×100 · truck a = turret yaw ×100, b = pitch ×100, c = seat,
// d = firing · mower a = blades · ['rdp', driverId, seat, turretYaw ×100, pitch ×100, firing] · ['b', 900 + i, x, z, yaw] pushing a cart
export function netVeh(c) {
  if (CART && !c) { const S = CART.P.s; return ['b', 900 + CART.R.idx, r2(S.pos.x), r2(S.pos.z), r2(S.yaw)]; }
  if (!c || !c.ride) return null;
  if (c.passenger) { const R = c.R; return R.rk === 'armored' ? ['rdp', c.id, c.seat, Math.round((R.tYaw || 0) * 100), Math.round((R.tPitch || 0) * 100), R.firing ? 1 : 0] : ['rdp', c.id, c.seat]; }
  const R = c, base = ['rd', R.idx, r2(R.x), r2(R.z), r2(R.yaw), r2(R.y), r2(R.v)];
  if (R.rk === 'skate' || R.rk === 'scooter') base.push((R.airb ? 1 : 0) | (R.grind ? 2 : 0) | (R.push != null ? 4 : 0) | (R.braking ? 8 : 0), R.push != null ? Math.round(R.push * 100) : 0, Math.round((R.pitch || 0) * 100));
  else if (R.rk === 'horse') base.push(R.gait | 0, Math.round((R.rear || 0) * 100), Math.round((R.fear || 0) * 100));
  else if (R.rk === 'armored') base.push(Math.round((R.tYaw || 0) * 100), Math.round((R.tPitch || 0) * 100), R.seat | 0, R.firing ? 1 : 0);
  else if (R.rk === 'mower') base.push(R.blades ? 1 : 0);
  return base;
}
function remoteFollow(R, v, dt) {
  const [, , x, z, yaw, y, sp] = v, far = Math.hypot(x - R.x, z - R.z) > 20, k = far ? 1 : 1 - Math.exp(-12 * dt);
  const oyaw = R.yaw;
  R.x += (x - R.x) * k; R.z += (z - R.z) * k; R.y += ((y ?? R.y) - R.y) * k; R.yaw += wrapPi(yaw - R.yaw) * k; R.v = sp || 0;
  R.yr = dt > 0 ? damp(R.yr || 0, wrapPi(R.yaw - oyaw) / dt, 6, dt) : 0; R.loose = 0;
  if (R.rk === 'skate' || R.rk === 'scooter') {
    const fl = v[7] | 0; R.airb = !!(fl & 1); R.grind = fl & 2 ? (R.grind || { mat: 'metal', remote: true }) : null; R.braking = !!(fl & 8);
    R.push = fl & 4 ? (v[8] | 0) / 100 : null; if (R.airb) R.airT = (R.airT || 0) + dt; else R.airT = 0; R.pitch = (v[9] | 0) / 100; R.spin += R.v / (R.rk === 'skate' ? 0.027 : 0.1) * dt; R.steer = damp(R.steer || 0, clamp((R.yr || 0) * 0.4, -1, 1), 6, dt); R.roll = -R.steer * 0.16;
  } else if (R.rk === 'horse') { R.gait = v[7] | 0; R.rearT = (v[8] | 0) > 5 ? 0.6 : 0; R.fear = (v[9] | 0) / 100; R.airb = false; }
  else if (R.rk === 'armored') { if (!(PASS && PASS.R === R)) { R.tYaw = (v[7] | 0) / 100; R.tPitch = (v[8] | 0) / 100; } R.seat = v[9] | 0; R.firingR = !!v[10]; R.spin += R.v / 0.58 * dt; R.steer = damp(R.steer || 0, clamp((R.yr || 0) * ATK.wb / Math.max(2, Math.abs(R.v)), -0.5, 0.5), 5, dt); R.thr = Math.abs(R.v) > 0.5 ? 1 : 0; R.engineT = 1;
    const ws = [[1.02, 2.0], [-1.02, 2.0], [1.02, -1.9], [-1.02, -1.9]].map(([lx, lz]) => { const p = toWorld(R, lx, lz); return groundFor(R, p.x, p.z); }); R.gp = Math.atan2((ws[0] + ws[1]) / 2 - (ws[2] + ws[3]) / 2, 3.9); R.gr = Math.atan2((ws[1] + ws[3]) / 2 - (ws[0] + ws[2]) / 2, 2.04); }
  else if (R.rk === 'mower') { R.blades = !!v[7]; R.spin += R.v / 0.27 * dt; R.thr = Math.abs(R.v) > 0.2 ? 1 : 0; R.engineT = 1; R.steer = damp(R.steer || 0, clamp((R.yr || 0) * 1.15 / Math.max(0.6, Math.abs(R.v)), -0.6, 0.6), 5, dt); if (R.blades) mowStep(R, dt); }
}
const SEATED = new Map();
function showRider(u, R, seat, dt) {
  if (!u || !u.s) return;
  u.s.setVisible(true); SEATED.set(u, FRAME);
  try { u.s.update(dt, { move: null, speed: 0, aimYaw: R.yaw, aimPitch: 0, combat: 0 }); posePlayer(R, u, dt, seat); } catch (e) { if (!R.poseErr) { R.poseErr = 1; console.error('[w9] pose', e); } }
}

// ============================================================================================ EVERY FRAME, IN OR OUT (drive.js tick)
let FRAME = 0;
export function tick(dt) {
  if (!E || !rides.length) { uiTick(); return; }
  FRAME++;
  if (pending) applyRestore();
  if (cur && rider && rider.alive === false) { if (cur.passenger) passengerOff(null); else { const R = cur; finishOut(R, rider, outSpot(R) || fallSpot(R)); } }   // (killed in the saddle / at the wheel: the body comes off it)
  const on = online(), pl = on ? NET.players() : null, P = E.getP && E.getP(), cx = E.camera ? E.camera.position.x : 0, cz = E.camera ? E.camera.position.z : 0;
  if (CART) cartTick(dt);
  for (const R of rides) {
    if (R === cur) continue;
    // a friend riding it: it goes where their game says; their body on it
    const p = on ? pl.find(q => !q.me && q.veh && q.veh[0] === 'rd' && rides[q.veh[1]] === R) : null;
    const pusher = on && R.rk === 'cart' ? pl.find(q => !q.me && q.veh && q.veh[0] === 'b' && q.veh[1] === 900 + R.idx) : null;
    const near = Math.hypot(R.x - cx, R.z - cz) < (mobile() ? VIS_LO[R.rk] || 70 : VIS_HI[R.rk] || 120);   /* [w9] integration: the small ones vanish sooner (a board at 60 m is a few pixels and 5 draw calls) */
    R.g.visible = near || !!p; if (R.h) R.h.reins.visible = R.g.visible;
    if (p) { R.remoteT = 1; R.remote = p.id; remoteFollow(R, p.veh, dt); look(R, dt); showRider(p.unit, R, R.rk === 'armored' ? (p.veh[9] | 0) : 0, dt); sounds(R, dt, {}, false);
      if (R.rk === 'armored' && R.firingR && E.fx && E.fx.muzzle) { R.mzT = (R.mzT || 0) - dt; if (R.mzT <= 0) { R.mzT = 0.13; const U = R.g.userData; U.cradle.updateMatrixWorld(true); MZ.set(0, 0, U.muzzleZ); U.cradle.localToWorld(MZ); E.fx.muzzle(MZ, tv2.set(Math.sin(R.yaw + R.tYaw), 0, Math.cos(R.yaw + R.tYaw)), 1.6, false); } }
      for (const q of pl) if (!q.me && q.veh && q.veh[0] === 'rdp' && q.veh[1] === p.id && q.unit) { gunnerFrom(R, q.veh); showRider(q.unit, R, q.veh[2] | 0, dt); }
      continue; }
    if (pusher && pusher.unit && pusher.unit.s) {   // a friend pushing it: in front of their (walking) body, their hands on the handle
      const S = pusher.unit.s, f = fw(S.yaw); R.remoteT = 1; R.remote = pusher.id;
      const ox = R.x, oz = R.z; R.yaw = dampAngle(R.yaw, S.yaw, 5, dt); const f2 = fw(R.yaw); R.x = S.pos.x + f2.x * 0.98; R.z = S.pos.z + f2.z * 0.98; R.y = groundFor(R);
      R.v = damp(R.v || 0, dt > 0 ? ((R.x - ox) * f.x + (R.z - oz) * f.z) / dt : 0, 8, dt); R.spin += R.v / 0.062 * dt; look(R, dt);
      R.g.updateMatrixWorld(true); for (const sd of [-1, 1]) { CV.set(-sd * 0.19, 1.04, -0.5); R.g.localToWorld(CV); try { S.reach(sd, { p: CV, f: tv2.set(f2.x, -0.35, f2.z).normalize(), s: tv3.set(-Math.cos(R.yaw) * sd, 0, Math.sin(R.yaw) * sd), curl: 1 }, 1); } catch { } }
      for (const q of pl) if (!q.me && q.veh && q.veh[0] === 'rdp' && q.veh[1] === pusher.id && q.unit) showRider(q.unit, R, 0, dt);
      if (PASS && PASS.R === R) { /* (you're in it: passengerStep poses you) */ }
      continue; }
    if (R.remoteT > 0) { R.remoteT -= dt; if (R.remoteT <= 0) { R.remote = null; R.v = 0; R.airb = false; R.grind = null; R.push = null; stopSounds(R); } }
    if (R.loose > 0) looseRoll(R, dt);
    if (near && (R.rk === 'horse' || R.loose > 0 || R.remoteT > 0 || FRAME % 4 === 0)) look(R, R.rk === 'horse' ? dt : dt * (R.loose > 0 ? 1 : 4));
    if (R.rk === 'horse' && near) { if (!R.remoteT) { R.v = 0; R.yr = 0; } sounds(R, dt, {}, false); horseIdle(R, dt); }
  }
  // my own ride: a friend in the other seat
  if (on && cur && !cur.passenger) for (const q of pl) if (!q.me && q.veh && q.veh[0] === 'rdp' && q.veh[1] === NET.localId && q.unit) { if (cur.rk === 'armored') gunnerFrom(cur, q.veh); showRider(q.unit, cur, q.veh[2] | 0, dt); }
  if (on && CART) for (const q of pl) if (!q.me && q.veh && q.veh[0] === 'rdp' && q.veh[1] === NET.localId && q.unit) showRider(q.unit, CART.R, 0, dt);
  if (PASS) passengerTick();
  // a friend who got off: their body back on the ground
  for (const [u, f] of SEATED) if (f !== FRAME) { SEATED.delete(u); const s = u.s; if (s && s.pos) { const g = W().groundY(s.pos.x, s.pos.z, (s.pos.y || 0) + 1, false); s.gy = s.gyT = g; s.pos.gy = g; s.pivot.rotation.x = s.pivot.rotation.z = 0; } }
  if (MOW.dirtyT > 0) { MOW.dirtyT -= dt; if (MOW.dirtyT <= 0) { const T = grassTex(); if (T) T.needsUpdate = true; MOW.dirtyT = 0; } else if (MOW.dirtyT < 0.0011) MOW.dirtyT = 0.3; }
  spotsTick();
  uiTick();
}
function gunnerFrom(R, v) { if (v.length > 3) { R.tYaw = (v[3] | 0) / 100; R.tPitch = (v[4] | 0) / 100; R.firingR = !!v[5]; } }
// nobody on it: a board rolls on and stops (a thrown one lands upside down and is righted when you pick it up)
function looseRoll(R, dt) {
  R.loose -= dt;
  if (R.rk === 'skate' || R.rk === 'scooter' || R.rk === 'cart') {
    R.v = Math.max(0, R.v - (0.8 + (roughAt(R.x, R.z, R.y) ? 4 : 0)) * dt);
    const f = fw(R.yaw); R.x += f.x * R.v * dt; R.z += f.z * R.v * dt;
    const h = hitBoxes(R.x, R.z, R.rk === 'cart' ? 0.35 : 0.2, R.y, null, 0.12); if (h.b) { R.x += h.dx; R.z += h.dz; R.v *= 0.3; R.yaw += 0.6; }
    const g = groundFor(R); R.y = damp(R.y, g, 20, dt); R.spin += R.v / 0.05 * dt;
    if (R.flip > 0 && R.v < 0.2) R.flip = 1;
  }
  if (R.loose <= 0 || R.v < 0.05) { R.loose = 0; R.v = 0; if (R.flip) { R.flip = 0; } }
}
function horseIdle(R, dt) {   // tied up: it shifts, swishes, grazes; the dead close by make it rear and whinny where it stands
  if (R.remoteT > 0) return;
  let nd = 1e9; for (const u of (E.Z && E.Z.list) || []) { if (!u.alive || !u.active) continue; const d = Math.hypot(u.s.pos.x - R.x, u.s.pos.z - R.z); if (d < nd) nd = d; }
  R.fear = clamp((R.fear || 0) + (nd < 4 ? 1.2 : nd < 9 ? 0.3 : -0.4) * dt, 0, 3);
  if (R.fear > 1.3 && !(R.rearT > 0) && now() > (R.calmT || 0)) { R.rearT = 1.25; R.calmT = now() + 7; sfx('act/rd_whinny', tv.set(R.x, 2, R.z), { gain: 0.8 }); }
  if (R.rearT > 0) R.rearT -= dt;
  else if (Math.random() < dt * 0.012) sfx('act/rd_whinny_low', tv.set(R.x, 1.8, R.z), { gain: 0.18, rate: 1.25 });
}
// the one-button spots follow the rides (act/rides.js registers them)
function spotsTick() {
  if (!ACTA || !ACTA.find) return;
  for (const I of ACTA.find.spots('rides.ride')) { const R = I.rec && I.rec.R; if (!R) continue; const p = spotPoint(R, I.rec.seat || 0); I.x = p.x; I.z = p.z; I.y = p.y; }
}

// ============================================================================================ A NEW RUN / THE SAVE
export function reset() {
  if (PASS) passengerOff(null);
  if (cur && rider) { const R = cur; finishOut(R, rider, outSpot(R) || fallSpot(R)); }
  cur = null; rider = null; if (CART) letGo(); CART = null;
  if (online()) return;   // online the rides are everybody's: one player going down doesn't put them back
  for (const R of rides) {
    const h = R.home; R.x = h.x; R.z = h.z; R.yaw = h.yaw; R.v = 0; R.vs = 0; R.airb = false; R.grind = null; R.loose = 0; R.flip = 0; R.push = null; R.remoteT = 0; R.anim = null;
    R.y = groundFor(R); R.fear = 0; R.rearT = 0; R.boltT = 0; R.gait = 0; R.tYaw = 0; R.tPitch = 0; R.seat = 0; R.belt = 100; R.reloadT = 0;
    if (R.rk === 'mower') { R.fuel = 0.8; R.blades = true; }
    stopSounds(R); look(R, 0);
  }
  const mowed = MOW.n > 0; MOW.reset(); if (mowed) try { if (W().grass && W().grass.refresh) W().grass.refresh(); } catch { }   // (the lawn grows back)
}
export function snap() {
  if (!rides.length) return null;
  const r = rides.map(R => (Math.hypot(R.x - R.home.x, R.z - R.home.z) > 0.3 || Math.abs(wrapPi(R.yaw - R.home.yaw)) > 0.05) ? [r2(R.x), r2(R.z), r2(R.yaw)] : 0);
  return { v: 1, map: W().mapId || 'maple', r, mow: MOW.segs.slice(-600), belt: rides.filter(R => R.rk === 'armored').map(R => R.belt ?? 100) };
}
export function restore(d) { pending = d && d.v === 1 ? d : null; }
function applyRestore() {
  const d = pending; pending = null; if (!d || d.map !== (W().mapId || 'maple')) return;
  (d.r || []).forEach((q, i) => { const R = rides[i]; if (!R || !q || R === cur) return; R.x = q[0]; R.z = q[1]; R.yaw = q[2]; R.y = groundFor(R); look(R, 0); });
  for (const [x, z, yaw] of d.mow || []) stripe(x, z, yaw, true);
  let k = 0; for (const R of rides) if (R.rk === 'armored') R.belt = (d.belt || [])[k++] ?? 100;
}

// ============================================================================================ KEYS, NET EVENTS, THE LITTLE HUD, TOUCH BUTTONS
const VIS_LO = { skate: 28, scooter: 30, cart: 34, mower: 45, horse: 60, armored: 70 }, VIS_HI = { skate: 60, scooter: 60, cart: 70 };   // [w9] draw distance by kind (phones / Macs)
const KEYS = { t: false, tp: false, wp: false, sp: false };
let hooked = false;
function hooks() {
  if (hooked) return; hooked = true;
  const typing = e => { const el = e.target; return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable); };
  addEventListener('keydown', e => { if (typing(e) || e.repeat) return; if (e.code === 'KeyT') { KEYS.t = true; KEYS.tp = true; const R0 = cur && (cur.passenger ? cur.R : cur); if (R0 && R0.rk === 'armored') { e.preventDefault(); e.stopImmediatePropagation(); } /* [w9] integration: T in the truck is the seat swap, not the phone */ } else if (e.code === 'KeyW' || e.code === 'ArrowUp') KEYS.wp = !!cur; else if (e.code === 'KeyS' || e.code === 'ArrowDown') KEYS.sp = !!cur; }, true);
  addEventListener('keyup', e => { if (e.code === 'KeyT') KEYS.t = false; }, true);
  addEventListener('blur', () => { KEYS.t = false; });
  try { NET.on('event', m => { const d = m && m.d; if (!d || d.k !== 'ev' || d.type !== 'zaRide' || !d.data || m.from === NET.localId) return; netEvent(d.data); }); } catch { }
}
function netEvent(d) {
  const R = rides[d.i]; if (!R || R === cur || (CART && CART.R === R)) return;
  if (d.a === 'park') { R.x = d.x; R.z = d.z; R.yaw = d.yaw; R.y = d.y ?? groundFor(R); R.remoteT = 0; R.remote = null; R.v = d.v || 0; R.loose = R.v ? 1.2 : 0; R.airb = false; R.grind = null; R.push = null; stopSounds(R); look(R, 0); }
}
const TB = { fire: false, seat: false, el: null, chip: null };
function ui() {
  if (TB.el || typeof document === 'undefined') return;
  const st = document.createElement('style');
  st.textContent = `#zaRideB{position:fixed;right:calc(env(safe-area-inset-right,0px) + 18px);bottom:calc(env(safe-area-inset-bottom,0px) + 214px);z-index:41;display:none;flex-direction:row-reverse;gap:14px;pointer-events:none}
#zaRideB.on{display:flex}#zaRideB button{pointer-events:auto;width:64px;height:64px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(16,20,24,.55);-webkit-backdrop-filter:blur(4px);backdrop-filter:blur(4px);color:#ece6d8;font:700 12px/1 Oswald,-apple-system,Helvetica,sans-serif;letter-spacing:.06em;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;touch-action:none;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}
#zaRideB button[hidden]{display:none}#zaRideB button.dn{background:rgba(224,92,58,.5);border-color:#e05c3a}#zaRideB svg{width:26px;height:26px}
#zaRideChip{position:fixed;left:50%;bottom:calc(env(safe-area-inset-bottom,0px) + 62px);transform:translateX(-50%);z-index:40;display:none;padding:4px 12px;border-radius:12px;background:rgba(10,12,14,.6);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px);color:#ffd77a;font:600 13px/1.2 Oswald,-apple-system,Helvetica,sans-serif;letter-spacing:.08em;pointer-events:none;white-space:nowrap;max-width:calc(100vw - 32px);overflow:hidden;text-overflow:ellipsis}
#zaRideChip.on{display:block}body.tcDrive #zaRideChip{bottom:calc(env(safe-area-inset-bottom,0px) + 46px);font-size:12px}
@media (max-height:420px){#zaRideB{bottom:calc(env(safe-area-inset-bottom,0px) + 222px);gap:22px}#zaRideB button{width:54px;height:54px;font-size:11px}#zaRideB svg{width:22px;height:22px}}`;
  document.head.appendChild(st);
  const el = document.createElement('div'); el.id = 'zaRideB';
  const ic = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  el.innerHTML = `<button type="button" data-k="fire" aria-label="Fire">${ic('<circle cx="12" cy="12" r="7"/><path d="M12 2v5M12 17v5M2 12h5M17 12h5"/>')}FIRE</button><button type="button" data-k="seat" aria-label="Switch seat">${ic('<path d="M7 20V9a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v11"/><path d="M5 13h14M12 3v4"/>')}SEAT</button>`;
  document.body.appendChild(el); TB.el = el;
  for (const b of el.querySelectorAll('button')) {
    const k = b.dataset.k, set = on => { TB[k] = on; b.classList.toggle('dn', on); };
    b.addEventListener('pointerdown', e => { e.preventDefault(); e.stopPropagation(); try { b.setPointerCapture(e.pointerId); } catch { } set(true); });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(ev, e => { e.stopPropagation(); set(false); });
    b.addEventListener('touchstart', e => e.stopPropagation(), { passive: true }); b.addEventListener('touchend', e => e.stopPropagation(), { passive: true });
    b.addEventListener('contextmenu', e => e.preventDefault());
  }
  const chip = document.createElement('div'); chip.id = 'zaRideChip'; document.body.appendChild(chip); TB.chip = chip;
}
let chipLast = '';
function uiTick() {
  if (!TB.el) return;
  const g = G(), play = g.state === 'play', c = cur, R = c && (c.passenger ? c.R : c);
  const fire = play && isTouch() && !!c && !c.anim && armed(), seat = play && isTouch() && !!c && !c.passenger && !c.anim && c.rk === 'armored';
  const show = fire || seat;
  if (TB.el.classList.contains('on') !== show) { TB.el.classList.toggle('on', show); if (!show) { TB.fire = TB.seat = false; for (const b of TB.el.querySelectorAll('button')) b.classList.remove('dn'); } }
  if (show) { const bf = TB.el.querySelector('[data-k="fire"]'), bs = TB.el.querySelector('[data-k="seat"]'); if (bf.hidden === fire) bf.hidden = !fire; if (bs.hidden === seat) bs.hidden = !seat; }
  document.body.classList.toggle('zaRide', !!(c && c.passenger));   // (riding along: aircraft.js's CSS hides GAS / BRAKE)
  let txt = '';
  if (play && R && !c.anim) {
    if (R.rk === 'horse') txt = (R.boltT > 0 ? 'BOLTING!' : R.rearT > 0 ? 'REARING!' : GAIT_N[R.gait | 0]) + (R.fear > 0.6 && !(R.rearT > 0) && !(R.boltT > 0) ? ' · SPOOKED' : '');
    else if (R.rk === 'armored') txt = (c.passenger ? c.seat : R.seat) ? (R.reloadT > 0 ? '.50 CAL · RELOADING' : `.50 CAL · ${R.belt ?? 100} ROUNDS`) : 'ARMORED TRUCK · DRIVING';
    else if (R.rk === 'skate') txt = R.grind ? (R.grind.kerb ? 'GRIND · KERB' : R.grind.mat === 'metal' ? 'GRIND · RAIL' : 'GRIND · LEDGE') : R.airb ? 'OLLIE' : '';
    else if (R.rk === 'mower') txt = R.fuel <= 0 ? 'OUT OF GAS' : R.blades ? 'DECK DOWN · MOWING' : 'DECK UP';
    else if (R.rk === 'cart' && c.passenger) txt = 'RIDING IN THE CART';
  }
  if (txt !== chipLast) { chipLast = txt; TB.chip.textContent = txt; TB.chip.classList.toggle('on', !!txt); }
}

// ============================================================================================ TESTS (window.ZA_RIDES)
export const active = () => !!cur;
export const current = () => cur;
export const pushing = () => CART;
const DBG = { cam: null };
const API = { DBG, rides, get cur() { return cur; }, get cart() { return CART; }, offer, use, armedStep, enter: (R, seat = 0) => enter(E.getP(), R, seat), exit, letGo, startPush: R => startPush(R, E.getP()), snap, restore, reset, armed, netVeh, stripe, MOW, spotPoint, findGrind };
