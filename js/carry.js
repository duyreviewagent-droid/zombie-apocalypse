// ============================================================================================================
// js/carry.js — [content] CARRYING THINGS: pick up, carry, put down and throw everyday objects, for real.
//
// One hand (the right hand holds it, the left stays free): plates, mugs, books, a phone, keys, a bottle, a table lamp,
// a teddy, a TV remote, a pair of shoes. Two hands (in front of you, both arms on it with IK; you walk slower, no
// jumping, no weapons): a kitchen chair, a cardboard box, a laundry basket, a flat-screen TV, a potted plant, a
// cooler, a small side table. They are real separate meshes in the Maple houses (and a few on every other map), the
// two-hand ones with a real collider that moves with them (and that you can put other things on).
//
//   E / USE on a thing ........ "Pick up the chair" — you kneel for low things, reach, lift it into your hands
//   E / USE while carrying .... "Put down here": a ghost of it shows where it goes — the nearest flat surface you aim
//                               at (floor, table, counter, shelf, the top of a box you put down), upright, snapped
//                               square to the house, never floating or inside anything
//   G / THROW (touch) ......... throw it where you aim: it lands with a noise the dead come to (a distraction), and a
//                               plate, a mug, a bottle, a lamp, a TV or a clay pot breaks into real shards
//   a heavy thing put down in front of a door, or in a doorway, is a barricade: the door won't open past it, the door
//   holds longer, and the dead have to shove it out of the way first.
//
// Where things are is saved in the run (main.js runData 'carry'); online everybody sees what you carry and where it
// lands (the host decides where placed things are: 'cy*' events).
//
// ---------------------------------------------------------------- THE API (window.ZA_CARRY too)
//   import * as CARRY from './carry.js';
//   CARRY.pickup(mesh, { hands: 1 | 2, weight: kg, name: 'shoes', onDrop(info), onPickup(info), type, fragile, id })
//        your hand reaches for that Object3D (wherever it is in the scene) and you carry it. Returns false if your hands
//        are already full. After it's put down it stays a world thing anyone can pick up again with E (it keeps your
//        callbacks). onDrop(info) — info: { how: 'place' | 'drop' | 'throw' | 'break', x, y, z, yaw, on: 'floor' |
//        'table' | ..., mesh, id } — return 'remove' from onDrop to take it back off the carry system (you handle it).
//        type: one of TYPES below ('shoes', 'plate' ...) so other players see the right model in your hand (else a
//        generic bundle). fragile: 'glass' | 'ceramic' | 'clay' (breaks when thrown hard). id: a stable id of yours.
//   CARRY.add(mesh, opts)      make an Object3D a carryable world thing without picking it up (same opts); returns id
//   CARRY.remove(meshOrId)     take it off the carry system (its mesh is left where it is)
//   CARRY.drop()               put what you hold down at your feet (the nearest free spot in front of you)
//   CARRY.place(target?)       put it down: no target = the ghost spot you aim at; target = { x, z, y?, yaw? } or an
//                              Object3D (on whatever surface is there). false if there's no room
//   CARRY.throw()              throw it where you aim. false if you hold nothing
//   CARRY.held()               { id, name, hands, weight, type, mesh } or null
//   CARRY.busy()               holding something (or picking it up / putting it down);  CARRY.heavy(): with both hands
//   CARRY.items()              every carryable thing (tests);  CARRY.snap() / CARRY.restore(d): the run save
// ============================================================================================================
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import * as MP from './mp.js';
import { PROFILE } from './mobile.js';
import { breakKit } from './breakgeo.js';
import * as TX from './tex.js';

let A = null;   // the activities API (act/carry.js hands it over at start-up)
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const wrapPi = a => { a = (a + Math.PI) % (Math.PI * 2); if (a < 0) a += Math.PI * 2; return a - Math.PI; };
const ZA = () => window.ZA || {};
const LOW = !!PROFILE;
const NET = () => MP.NETMOD;
const online = () => { try { return !!MP.on(); } catch { return false; } };
const isHost = () => { try { return !!MP.isHost(); } catch { return false; } };
const myNet = () => { try { return NET().localId; } catch { return 0; } };
const snd = (name, pos, opt) => { try { return A && A.sound(name, pos, opt); } catch { return null; } };
const P = () => A && A.P;
const S0 = () => { const p = P(); return p && p.s; };

// ================================================================ THE THINGS (shapes made once; vertex-coloured, one draw call each)
const KEEP = ['position', 'normal', 'uv'];
const tE = new THREE.Euler(), tQ = new THREE.Quaternion(), tM = new THREE.Matrix4(), tS = V(), tP = V();
function part(g, hex, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  g = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(g.attributes)) if (!KEEP.includes(k)) g.deleteAttribute(k);
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.applyMatrix4(tM.compose(tP.set(x, y, z), tQ.setFromEuler(tE.set(rx, ry, rz, 'YXZ')), tS.set(sx, sy, sz)));
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const lathe = (pts, seg = 20) => new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), seg);
const rbox = (w, h, d, r = 0.01, s = 2) => new RoundedBoxGeometry(w, h, d, s, Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4));
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const cyl = (rt, rb, h, s = 12) => new THREE.CylinderGeometry(rt, rb, h, s);
const sph = (r, ws = 12, hs = 9) => new THREE.SphereGeometry(r, ws, hs);
function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// type: { name, hands, kg, fragile, mat (landing sound), hold: 'grip' | 'flat' | 'hang', grip (local point the hand
// holds, from the bottom centre; +z = its front, +x = its left), cy (two hands: how high its bottom rides), gh (two
// hands: grip height on its sides), cyaw (turned in your arms), rough, metal, build() → parts }
export const TYPES = {
  plate: { name: 'plate', hands: 1, kg: 0.4, fragile: 'ceramic', mat: 'clay', hold: 'flat', shard: 0xf2efe8, rough: 0.35, side: 2,
    build: () => [part(lathe([[0, 0.012], [0.085, 0.01], [0.09, 0], [0.1, 0.002], [0.13, 0.02], [0.133, 0.025], [0.127, 0.026], [0.098, 0.014], [0, 0.016]], 28), 0xf2efe8),
      part(new THREE.TorusGeometry(0.124, 0.0026, 4, 32), 0x2f4f8f, 0, 0.0245, 0, 0, Math.PI / 2)] },
  cup: { name: 'mug', hands: 1, kg: 0.35, fragile: 'ceramic', mat: 'clay', hold: 'grip', shard: 0xb8382e, rough: 0.3, side: 2,
    build: () => [part(lathe([[0, 0], [0.04, 0], [0.044, 0.004], [0.045, 0.095], [0.041, 0.096], [0.0395, 0.012], [0, 0.012]], 20), 0xb8382e),
      part(new THREE.TorusGeometry(0.026, 0.0065, 6, 14, Math.PI * 1.15), 0xb8382e, -0.045, 0.05, 0, 0, 0, Math.PI / 2 + 0.25 + Math.PI),
      part(new THREE.CircleGeometry(0.038, 16), 0x3a2210, 0, 0.078, 0, 0, -Math.PI / 2)], grip: [-0.052, 0.05, 0] },
  book: { name: 'book', hands: 1, kg: 0.6, mat: 'paper', hold: 'flat', rough: 0.8,
    build: () => { const c = [0x7a2030, 0x1f3f6a, 0x2f5a30, 0x5a3a1a][0]; return [part(box(0.165, 0.004, 0.235), c, 0, 0.03, 0), part(box(0.165, 0.004, 0.235), c, 0, 0.002, 0), part(box(0.005, 0.032, 0.235), c, -0.08, 0.016, 0),
      part(box(0.157, 0.024, 0.225), 0xece4cf, 0.003, 0.016, 0), part(box(0.004, 0.006, 0.2), 0xd8b44a, -0.083, 0.016, 0)]; } },
  phone: { name: 'phone', hands: 1, kg: 0.2, mat: 'plastic', hold: 'flat', rough: 0.25,
    build: () => [part(rbox(0.075, 0.009, 0.155, 0.006), 0x1a1a1e, 0, 0.0045, 0), part(box(0.066, 0.001, 0.138), 0x0d1b2a, 0, 0.0093, 0.002), part(box(0.012, 0.0012, 0.002), 0x3a3a40, 0, 0.0095, 0.072),
      part(cyl(0.006, 0.006, 0.002, 10), 0x2a2a30, 0.022, -0.0005, -0.06)] },
  keys: { name: 'keys', hands: 1, kg: 0.1, mat: 'metal', hold: 'hang', rough: 0.3, metal: 0.8, grip: [0, 0.006, 0.03],
    build: () => [part(new THREE.TorusGeometry(0.014, 0.0018, 6, 18), 0xb8bcc2, 0, 0.003, 0.03, 0, Math.PI / 2),
      part(box(0.012, 0.003, 0.045), 0xc9a64a, 0.006, 0.003, -0.006, 0.3), part(cyl(0.012, 0.012, 0.003, 12), 0xc9a64a, 0.0, 0.003, 0.02),
      part(box(0.011, 0.003, 0.042), 0xb8bcc2, -0.012, 0.003, -0.004, -0.35), part(cyl(0.011, 0.011, 0.003, 12), 0xb8bcc2, -0.006, 0.003, 0.02),
      part(rbox(0.03, 0.01, 0.045, 0.004), 0x202020, 0.03, 0.005, 0.03, 0.6), part(cyl(0.006, 0.006, 0.003, 10), 0xa01818, 0.03, 0.011, 0.03)] },
  bottle: { name: 'bottle', hands: 1, kg: 0.8, fragile: 'glass', mat: 'glass', hold: 'grip', shard: 0x2f5a2a, rough: 0.12, metal: 0.1, gh: 0.12,
    build: () => [part(lathe([[0, 0], [0.036, 0], [0.04, 0.006], [0.04, 0.19], [0.03, 0.23], [0.014, 0.262], [0.013, 0.29], [0.0155, 0.293], [0.0155, 0.3], [0, 0.3]], 18), 0x2f5a2a),
      part(cyl(0.0406, 0.0406, 0.07, 18), 0xe8dcc0, 0, 0.1, 0), part(cyl(0.016, 0.016, 0.012, 12), 0xc0a030, 0, 0.301, 0)], grip: [-0.042, 0.12, 0] },
  lamp: { name: 'table lamp', hands: 1, kg: 1.6, fragile: 'ceramic', mat: 'clay', hold: 'grip', shard: 0x6b8fa8, rough: 0.4, side: 2, grip: [-0.014, 0.27, 0],
    build: () => [part(lathe([[0, 0], [0.085, 0], [0.088, 0.018], [0.06, 0.04], [0.05, 0.1], [0.062, 0.16], [0.03, 0.2], [0.012, 0.212], [0, 0.212]], 20), 0x6b8fa8),
      part(cyl(0.008, 0.008, 0.13, 8), 0xc9a64a, 0, 0.275, 0), part(sph(0.024, 10, 8), 0xfff6dc, 0, 0.335, 0),
      part(lathe([[0.15, 0.245], [0.09, 0.44]], 24), 0xefe6d0), part(new THREE.TorusGeometry(0.09, 0.004, 4, 24), 0xd8cdb4, 0, 0.44, 0, 0, Math.PI / 2)] },
  teddy: { name: 'teddy bear', hands: 1, kg: 0.4, mat: 'cloth', hold: 'grip', rough: 0.95, grip: [-0.07, 0.11, 0],
    build: () => { const b = 0x8a5a32, l = 0xd2b48a, k = 0x161210; return [part(sph(0.075), b, 0, 0.1, 0, 0, 0, 0, 1, 1.18, 0.88), part(sph(0.05), l, 0, 0.095, 0.045, 0, 0, 0, 1, 1.2, 0.5), part(sph(0.062), b, 0, 0.225, 0.005),
      part(sph(0.022), b, 0.045, 0.28, -0.005), part(sph(0.022), b, -0.045, 0.28, -0.005), part(sph(0.012), l, 0.045, 0.28, 0.008), part(sph(0.012), l, -0.045, 0.28, 0.008),
      part(sph(0.03), l, 0, 0.212, 0.05, 0, 0, 0, 1, 0.8, 1), part(sph(0.009), k, 0, 0.222, 0.078), part(sph(0.007), k, 0.022, 0.245, 0.052), part(sph(0.007), k, -0.022, 0.245, 0.052),
      part(sph(0.028), b, 0.08, 0.13, 0.02, 0, 0, 0.5, 1, 1.8, 1), part(sph(0.028), b, -0.08, 0.13, 0.02, 0, 0, -0.5, 1, 1.8, 1),
      part(sph(0.036), b, 0.045, 0.035, 0.04, 0, 0, 0, 1, 1, 1.4), part(sph(0.036), b, -0.045, 0.035, 0.04, 0, 0, 0, 1, 1, 1.4),
      part(new THREE.TorusGeometry(0.04, 0.008, 6, 16), 0xa02028, 0, 0.17, 0.004, 0, Math.PI / 2)]; } },
  remote: { name: 'TV remote', hands: 1, kg: 0.15, mat: 'plastic', hold: 'grip', rough: 0.45, grip: [-0.026, 0.011, -0.03],
    build: () => { const ps = [part(rbox(0.05, 0.022, 0.185, 0.008), 0x26262a, 0, 0.011, 0), part(cyl(0.006, 0.006, 0.004, 10), 0xc02020, 0.012, 0.022, 0.075)];
      for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) ps.push(part(cyl(0.0045, 0.0045, 0.004, 8), 0x8a8a90, -0.012 + i * 0.012, 0.022, -0.06 + j * 0.016));
      ps.push(part(cyl(0.013, 0.013, 0.004, 14), 0x4a4a52, 0, 0.022, 0.035)); return ps; } },
  shoes: { name: 'shoes', hands: 1, kg: 0.8, mat: 'cloth', hold: 'hang', rough: 0.8, grip: [0, 0.085, -0.115],
    build: () => { const ps = []; for (const sx of [0.058, -0.058]) { const c = 0x2d5fa8;
      ps.push(part(rbox(0.095, 0.028, 0.275, 0.012), 0xeeeeea, sx, 0.014, 0), part(rbox(0.085, 0.07, 0.19, 0.03), c, sx, 0.06, -0.035), part(sph(0.05, 12, 8), c, sx, 0.042, 0.06, 0, 0, 0, 0.85, 0.7, 1.3),
        part(rbox(0.08, 0.03, 0.06, 0.012), c, sx, 0.09, -0.1), part(box(0.05, 0.004, 0.012), 0xf4f4f4, sx, 0.097, 0.02), part(box(0.05, 0.004, 0.012), 0xf4f4f4, sx, 0.092, 0.045), part(box(0.05, 0.004, 0.012), 0xf4f4f4, sx, 0.084, 0.068)); }
      return ps; } },
  // ---- two hands
  chair: { name: 'chair', hands: 2, kg: 5, mat: 'wood', rough: 0.6, cy: 0.42, gh: 0.47, hp: 60,
    build: () => { const w = 0x8a5a34, d = 0x6e4426, ps = [];
      for (const [x, z] of [[0.19, 0.19], [-0.19, 0.19], [0.19, -0.19], [-0.19, -0.19]]) ps.push(part(cyl(0.017, 0.014, 0.46, 8), d, x, 0.23, z));
      for (const x of [0.19, -0.19]) ps.push(part(box(0.034, 0.47, 0.034), d, x, 0.69, -0.19, 0, -0.06));
      ps.push(part(rbox(0.44, 0.04, 0.44, 0.012), w, 0, 0.47, 0), part(rbox(0.4, 0.03, 0.39, 0.012), 0x9c3b2e, 0, 0.503, 0.01));
      for (const y of [0.63, 0.75]) ps.push(part(box(0.36, 0.045, 0.018), w, 0, y, -0.2, 0, -0.06));
      ps.push(part(rbox(0.43, 0.075, 0.03, 0.01), w, 0, 0.9, -0.215, 0, -0.06));
      for (const z of [0.19, -0.19]) ps.push(part(box(0.36, 0.02, 0.02), d, 0, 0.14, z)); for (const x of [0.19, -0.19]) ps.push(part(box(0.02, 0.02, 0.36), d, x, 0.17, 0));
      return ps; } },
  box: { name: 'cardboard box', hands: 2, kg: 4, mat: 'paper', rough: 0.9, cy: 0.72, gh: 0.17, hp: 30,
    build: () => { const c = 0xb98a55; return [part(rbox(0.5, 0.36, 0.4, 0.006), c, 0, 0.18, 0), part(box(0.505, 0.002, 0.06), 0xd9c08f, 0, 0.361, 0), part(box(0.06, 0.12, 0.002), 0xd9c08f, 0, 0.3, 0.201), part(box(0.06, 0.12, 0.002), 0xd9c08f, 0, 0.3, -0.201),
      part(box(0.002, 0.03, 0.1), 0x3a2a18, 0.251, 0.28, 0), part(box(0.002, 0.03, 0.1), 0x3a2a18, -0.251, 0.28, 0), part(box(0.5, 0.0015, 0.0015), 0x8a6a40, 0, 0.36, 0.0), part(box(0.16, 0.05, 0.002), 0x2a2a2a, 0.12, 0.2, 0.2005)]; } },
  basket: { name: 'laundry basket', hands: 2, kg: 3, mat: 'plastic', rough: 0.55, side: 2, cy: 0.68, gh: 0.27, hp: 15,
    build: () => { const ps = [part(lathe([[0, 0], [0.2, 0], [0.205, 0.01], [0.26, 0.29], [0.268, 0.3], [0.255, 0.302], [0.247, 0.29], [0.19, 0.016], [0, 0.016]], 26), 0xdde4ea, 0, 0, 0, 0, 0, 0, 1.15, 1, 1)];
      for (let i = 0; i < 18; i++) { const a = i / 18 * Math.PI * 2; ps.push(part(box(0.012, 0.2, 0.004), 0x9aa6b0, Math.sin(a) * 0.236 * 1.15, 0.15, Math.cos(a) * 0.236, a, -0.2)); }
      for (const sx of [1, -1]) ps.push(part(rbox(0.03, 0.04, 0.12, 0.01), 0xc9d2da, sx * 0.3, 0.28, 0));
      const r = rng(7); for (const [cl, x, z] of [[0x3a5378, 0.06, 0.04], [0xa03030, -0.08, 0.02], [0xe8e8e0, 0.02, -0.08], [0x4a7a3a, -0.04, 0.09], [0x3a5378, 0.1, -0.06]]) ps.push(part(sph(0.1, 10, 7), cl, x, 0.2 + r() * 0.06, z, r() * 3, 0, 0, 1.2, 0.45, 1));
      return ps; } },
  tv: { name: 'TV', hands: 2, kg: 9, fragile: 'glass', mat: 'plastic', rough: 0.35, cy: 0.7, gh: 0.27, hp: 25, shard: 0x15171c, brk: 1.5,
    build: () => [part(rbox(0.64, 0.4, 0.045, 0.012), 0x121216, 0, 0.27, 0), part(box(0.6, 0.355, 0.002), 0x0b0e14, 0, 0.272, 0.0235), part(box(0.05, 0.008, 0.002), 0x707078, 0, 0.083, 0.0235),
      part(box(0.06, 0.07, 0.03), 0x1c1c20, 0, 0.045, -0.01), part(rbox(0.26, 0.016, 0.16, 0.006), 0x1c1c20, 0, 0.008, 0)] },
  plant: { name: 'potted plant', hands: 2, kg: 7, fragile: 'clay', mat: 'clay', rough: 0.85, cy: 0.62, gh: 0.13, hp: 20, shard: 0xa85a36, brk: 2.5,
    build: () => { const ps = [part(lathe([[0, 0], [0.12, 0], [0.125, 0.005], [0.162, 0.215], [0.178, 0.22], [0.178, 0.258], [0.155, 0.258], [0.15, 0.235], [0, 0.235]], 22), 0xa85a36),
      part(cyl(0.15, 0.15, 0.01, 16), 0x2e2116, 0, 0.236, 0)]; const r = rng(3);
      for (let i = 0; i < (LOW ? 12 : 18); i++) { const a = i * 2.4, h = 0.3 + r() * 0.42, o = 0.03 + r() * 0.07, x = Math.sin(a) * o, z = Math.cos(a) * o;
        ps.push(part(cyl(0.004, 0.005, h - 0.22, 5), 0x3c5a24, x * 0.6, 0.24 + (h - 0.24) / 2, z * 0.6, 0, z * 0.6, -x * 0.6));
        ps.push(part(sph(0.05, 8, 6), i % 3 ? 0x3f8a35 : 0x2f6b2a, x * 1.6, h, z * 1.6, a, 0.5 + r() * 0.5, 0, 0.55, 0.14, 1.5)); }
      return ps; } },
  cooler: { name: 'cooler', hands: 2, kg: 6, mat: 'plastic', rough: 0.4, cy: 0.62, gh: 0.22, hp: 50, cyaw: Math.PI / 2,
    build: () => [part(rbox(0.58, 0.3, 0.36, 0.03, 3), 0xb3262a, 0, 0.15, 0), part(rbox(0.6, 0.07, 0.38, 0.025, 3), 0xefefec, 0, 0.335, 0), part(box(0.5, 0.012, 0.004), 0xd8d8d4, 0, 0.3, 0.181),
      part(rbox(0.03, 0.04, 0.15, 0.01), 0x5a5a5e, 0.3, 0.24, 0), part(rbox(0.03, 0.04, 0.15, 0.01), 0x5a5a5e, -0.3, 0.24, 0), part(box(0.05, 0.03, 0.01), 0xefefec, 0, 0.29, 0.186)] },
  table: { name: 'side table', hands: 2, kg: 6, mat: 'wood', rough: 0.55, cy: 0.42, gh: 0.53, hp: 50,
    build: () => { const w = 0x9a6a3c, d = 0x7a5030, ps = [part(rbox(0.5, 0.035, 0.5, 0.01), w, 0, 0.5425, 0), part(rbox(0.44, 0.02, 0.44, 0.006), w, 0, 0.16, 0)];
      for (const [x, z] of [[0.2, 0.2], [-0.2, 0.2], [0.2, -0.2], [-0.2, -0.2]]) ps.push(part(cyl(0.022, 0.016, 0.525, 8), d, x, 0.2625, z));
      for (const [x, z, ry] of [[0, 0.2, 0], [0, -0.2, 0], [0.2, 0, Math.PI / 2], [-0.2, 0, Math.PI / 2]]) ps.push(part(box(0.38, 0.06, 0.018), d, x, 0.495, z, ry));
      return ps; } },
};
const GEO = {}, MATS = {};
function geoOf(type) {
  if (GEO[type]) return GEO[type];
  const T = TYPES[type]; if (!T) return null;
  const g = mergeGeometries(T.build()); g.computeBoundingBox(); g.computeBoundingSphere();
  MATS[type] = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: T.rough ?? 0.6, metalness: T.metal ?? 0, side: T.side === 2 ? THREE.DoubleSide : THREE.FrontSide });
  return (GEO[type] = g);
}
function makeMesh(type) {
  const g = geoOf(type); if (!g) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.12, 0.16).translate(0, 0.06, 0), new THREE.MeshStandardMaterial({ color: 0x6a5a48, roughness: 0.9 })); return m; }
  const m = new THREE.Mesh(g, MATS[type]); const T = TYPES[type];
  m.castShadow = !LOW && T.hands === 2; m.receiveShadow = true; m.name = 'carry:' + type;
  return m;
}

// ================================================================ the carryable things in the world
// it: { id, type, T, g (Object3D), own (a mesh somebody else made), name, hands, kg, fragile, mat, hold, grip,
//       x, y (its bottom), z, yaw, fy (the floor it's on), home, box (collider, two hands), held (null | 'me' | peer id),
//       broken, on (the id of the thing it stands on), off (bottom centre → mesh origin), qT (its own tilt), w d h rr }
const ITEMS = new Map();
let worldRef = null, runRef = null, built = false, adhocN = 0;
const list = () => [...ITEMS.values()];
function measure(it) {
  const g = it.g, q0 = g.quaternion.clone(), p0 = g.position.clone();
  const e = new THREE.Euler().setFromQuaternion(q0, 'YXZ'), yaw0 = e.y;
  it.qT = new THREE.Quaternion().setFromAxisAngle(UP, -yaw0).multiply(q0);   // its own tilt (a shoe on its side ...), yaw taken out
  g.position.set(0, 0, 0); g.quaternion.copy(it.qT); g.updateMatrixWorld(true);
  const bb = new THREE.Box3().setFromObject(g);
  g.position.copy(p0); g.quaternion.copy(q0); g.updateMatrixWorld(true);
  if (bb.isEmpty()) bb.set(V(-0.1, 0, -0.1), V(0.1, 0.15, 0.1));
  it.w = bb.max.x - bb.min.x; it.d = bb.max.z - bb.min.z; it.h = bb.max.y - bb.min.y;
  it.off = V(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2);
  it.rr = 0.5 * Math.max(it.w, it.d);
  // where it is now (bottom centre)
  const c = V((bb.min.x + bb.max.x) / 2, bb.min.y, (bb.min.z + bb.max.z) / 2).applyAxisAngle(UP, yaw0);
  it.x = p0.x + c.x; it.y = p0.y + c.y; it.z = p0.z + c.z; it.yaw = yaw0;
}
function makeItem(o) {
  const T = TYPES[o.type] || {};
  const it = { id: o.id, type: o.type || 'thing', T, g: o.g, own: !!o.own, name: o.name || T.name || 'thing', hands: o.hands || T.hands || 1, kg: o.weight ?? T.kg ?? 1,
    fragile: o.fragile !== undefined ? o.fragile : T.fragile || null, mat: o.mat || T.mat || 'wood', hold: o.hold || T.hold || 'grip', held: null, broken: false, on: null, box: null,
    onDrop: o.onDrop || null, onPickup: o.onPickup || null, house: o.house || null, world: !!o.world, hp: T.hp || 30 };
  measure(it);
  const gp = o.grip || T.grip; it.grip = gp ? V(gp[0], gp[1], gp[2]) : it.hold === 'flat' ? V(0, 0, 0) : it.hold === 'hang' ? V(0, it.h, 0) : V(-(it.w / 2 + 0.004), T.gh ?? it.h * 0.45, 0);
  it.home = { x: it.x, y: it.y, z: it.z, yaw: it.yaw };
  it.fy = o.fy ?? floorOf(it.x, it.z, it.y);
  ITEMS.set(it.id, it);
  return it;
}
// put its mesh at bottom-centre (x, y, z) facing yaw
function setPose(it, x, y, z, yaw) {
  const g = it.g; it._yaw = yaw; tQ.setFromAxisAngle(UP, yaw); g.quaternion.copy(tQ).multiply(it.qT);
  tP.copy(it.off).applyAxisAngle(UP, yaw); g.position.set(x + tP.x, y + tP.y, z + tP.z);
}
function rest(it, x, y, z, yaw) {
  it.x = x; it.y = y; it.z = z; it.yaw = yaw; it.fy = floorOf(x, z, y);
  setPose(it, x, y, z, yaw); collider(it);
}
// the two-hand things are solid: their box goes where they go (and off while they're in somebody's hands)
function collider(it) {
  const W = A && A.world; if (!W || it.hands < 2) return;
  const on = !it.held && !it.broken;
  if (!it.box) { if (!on) return; it.box = W.solid(it.x, it.z, it.w / 2, it.d / 2, it.yaw, it.y + it.h, it.mat === 'plastic' ? 'plastic' : 'wood', it.y); it.box.carry = it.id; }
  const b = it.box; b.y0 = it.y; b.y1 = it.y + it.h; b.off = !on;
  try { W.moveBox(b, it.x, it.z, it.yaw); } catch (e) { console.error('[carry] collider', e); }
}
function floorOf(x, z, y) { const W = A && A.world; if (!W || !W.groundY) return 0; const g = W.groundY(x, z, y + 0.05); return g <= y + 0.05 ? g : 0; }

// ---------------------------------------------------------------- dressing the houses
// Maple: your house gets the lot, every other house a few things. Other maps: a handful next to their furniture.
// Deterministic (the same for everyone online, and every run): ids by house and slot.
const HOME_SET = [['plate', 'table', 0.18, 0.12], ['plate', 'table', -0.2, -0.1], ['cup', 'table', -0.05, 0.16], ['cup', 'table', 0.24, -0.14], ['bottle', 'kitchen', 0.3, 0], ['remote', 'cabinet', 0.25, 0],
  ['book', 'nightstand', 0, 0.05], ['phone', 'nightstand', 0.1, -0.02], ['keys', 'kitchen2', -0.2, 0], ['lamp', 'nightstand', -0.15, 0], ['teddy', 'bed', 0, 0],
  ['chair', 'floor:table', 0, 0], ['box', 'floor:closet', 0, 0], ['basket', 'floor:dresser', 0, 0], ['tv', 'floor:cabinet', 0, 0], ['plant', 'floor:sofa', 0, 0], ['cooler', 'floor:fridge', 0, 0], ['table', 'floor:sofa', 0, 0]];
const OTHER_SETS = [[['plate', 'table', 0.15, 0.1], ['cup', 'table', -0.15, -0.05], ['box', 'floor:closet']], [['book', 'nightstand', 0, 0], ['bottle', 'kitchen', 0.25, 0], ['chair', 'floor:table']],
  [['teddy', 'bed', 0, 0], ['remote', 'cabinet', 0.2, 0], ['basket', 'floor:dresser']], [['cup', 'table', 0.1, 0.1], ['phone', 'nightstand', 0.05, 0], ['plant', 'floor:sofa']],
  [['plate', 'table', -0.1, 0.1], ['keys', 'kitchen2', 0.1, 0], ['cooler', 'floor:fridge']], [['lamp', 'dresser', 0.3, 0], ['book', 'nightstand', 0, 0], ['table', 'floor:sofa']]];
function anchorsOf(W, H) {
  const out = {};
  for (const f of W.furn || []) if (f.house === H && !out[f.kind]) out[f.kind] = { x: f.x, z: f.z, y: f.y, yaw: f.yaw, fy: f.floorY || 0 };
  for (const c of W.containers || []) if (c.house === H && !out[c.kind] && (c.floorY == null || c.floorY < 1)) out[c.kind] = { x: c.x, z: c.z, y: c.y || 0.9, yaw: c.yaw || 0, fy: 0, c };
  return out;
}
function dressHouse(W, H, hi, set) {
  const R = rng(1000 + hi * 77), an = anchorsOf(W, H);
  set.forEach(([type, where, ox = 0, oz = 0], k) => {
    const id = `h${hi}.${k}`; if (ITEMS.has(id)) return;
    const wn = where.replace('floor:', ''), alts = wn === 'dresser' ? ['dresser', 'nightstand', 'table'] : [wn], a = alts.map(k => an[k]).find(Boolean) || an.table || an.sofa; if (!a) return;
    const g = makeMesh(type), T = TYPES[type]; A.scene.add(g);
    const it = makeItem({ id, type, g, house: H, world: true });
    const yaw0 = (H.yaw || 0) + Math.round(R() * 4) * Math.PI / 2;
    let spot = null;
    if (!where.startsWith('floor')) {   // on top of it: the table, the counter, the nightstand ...
      const c = Math.cos(a.yaw || 0), s = Math.sin(a.yaw || 0);
      const offs = [[ox, oz], [0, 0]]; for (let rr = 0.1; rr <= 0.75; rr += 0.1) for (let j = 0; j < 10; j++) { const an = j / 10 * Math.PI * 2 + rr * 3; offs.push([ox + Math.sin(an) * rr, oz + Math.cos(an) * rr]); }
      for (const [dx, dz] of offs) {
        const x = a.x + dx * c + dz * s, z = a.z - dx * s + dz * c;
        const f = fit(it, x, z, a.fy || 0, yaw0, { player: false, maxTop: (a.fy || 0) + 1.6, minTop: (a.fy || 0) + 0.3, house: H });
        if (f.ok) { spot = { x, z, y: f.y }; break; }
      }
    }
    if (!spot) {   // on the floor near it, in the same house, clear of doors and of what you'd use
      for (let ring = 0; ring < 9 && !spot; ring++) for (let j = 0; j < 10; j++) {
        const ang = R() * Math.PI * 2, d = 0.7 + ring * 0.25 + T.hands * 0.1, x = a.x + Math.sin(ang) * d, z = a.z + Math.cos(ang) * d;
        if (W.houseAt && W.houseAt(x, z, 0.5) !== H) continue;
        if ((W.doors || []).some(D => Math.hypot(D.x - x, D.z - z) < 1.15 + it.rr)) continue;
        if ((W.furn || []).some(f => f.house === H && Math.hypot(f.x - x, f.z - z) < 0.55 + it.rr)) continue;
        const f = fit(it, x, z, a.fy || 0, yaw0, { player: false, maxTop: (a.fy || 0) + 0.12, house: H, wall: 0.08 });
        if (f.ok) { spot = { x, z, y: f.y }; break; }
      }
    }
    if (!spot) { removeItem(it); g.removeFromParent(); return; }
    rest(it, spot.x, spot.y, spot.z, yaw0); it.home = { x: spot.x, y: spot.y, z: spot.z, yaw: yaw0 };
  });
}
function dressMap(W) {
  built = true;
  if (A.map === 'maple') {
    const homeH = W.houses.find(h => h.x === -44 && h.z === 17) || W.houses[0];
    W.houses.forEach((H, hi) => { if (!H.rooms) return; dressHouse(W, H, hi, H === homeH ? HOME_SET : OTHER_SETS[hi % OTHER_SETS.length].slice(0, LOW ? 2 : 3)); });
  } else {
    // other maps: next to a few of their tables / benches / shelves, on the floor or on top
    const anchors = [...(W.furn || []).filter(f => f.kind === 'table' || f.kind === 'bench'), ...(W.containers || []).filter(c => ['shelf', 'kitchen', 'cabinet', 'desk', 'locker', 'dresser', 'nightstand'].includes(c.kind))].slice(0, 40);
    const types = ['box', 'bottle', 'chair', 'cup', 'cooler', 'book', 'plate', 'basket', 'remote', 'plant', 'teddy', 'table', 'lamp', 'tv'];
    let n = 0; const R = rng(31);
    for (let i = 0; i < anchors.length && n < (LOW ? 8 : 14); i += 3) {
      const a = anchors[i], type = types[n % types.length], id = `m${i}`;
      const g = makeMesh(type); A.scene.add(g); const it = makeItem({ id, type, g, world: true });
      const fy = a.floorY || 0, yaw0 = Math.round(R() * 8) * Math.PI / 4; let spot = null;
      for (let ring = 0; ring < 8 && !spot; ring++) for (let j = 0; j < 8; j++) {
        const ang = R() * Math.PI * 2, d = 0.8 + ring * 0.3, x = a.x + Math.sin(ang) * d, z = a.z + Math.cos(ang) * d;
        if ((W.doors || []).some(D => Math.hypot(D.x - x, D.z - z) < 1.2 + it.rr)) continue;
        const f = fit(it, x, z, fy, yaw0, { player: false, maxTop: fy + 0.12, wall: 0.08 }); if (f.ok) { spot = { x, z, y: f.y }; break; }
      }
      if (!spot) { removeItem(it); g.removeFromParent(); continue; }
      rest(it, spot.x, spot.y, spot.z, yaw0); it.home = { x: spot.x, y: spot.y, z: spot.z, yaw: yaw0 }; n++;
    }
  }
}
function removeItem(it) { ITEMS.delete(it.id); if (it.box) { it.box.off = true; try { A.world.moveBox(it.box, it.box.x, it.box.z, it.box.yaw); } catch { } const L = A.world && A.world.boxes, k = L ? L.indexOf(it.box) : -1; if (k >= 0) L.splice(k, 1); it.box = null; } for (const B of [...BARS]) if (B.it === it) unbar(B); }
function clearWorld() {
  for (const it of list()) { if (it.box) it.box.off = true; if (!it.own) it.g.removeFromParent(); }
  ITEMS.clear(); BARS.length = 0; built = false; CUR = null; ghostHide(); for (const s of SHARDS.splice(0)) s.m.removeFromParent(); FLY.length = 0; FALL.length = 0;
  for (const [, H] of PEERS) if (H.tmp) H.tmp.removeFromParent(); PEERS.clear();
}
// a new run: everything back where it was, mended
function resetRun() {
  if (CUR) { CUR.it.held = null; CUR = null; afterRelease(); }
  for (const s of SHARDS.splice(0)) s.m.removeFromParent(); FLY.length = 0; FALL.length = 0; BARS.length = 0;
  for (const it of list()) {
    if (!it.world) continue;
    it.broken = false; it.held = null; it.on = null; it.g.visible = true; if (!it.g.parent) A.scene.add(it.g);
    rest(it, it.home.x, it.home.y, it.home.z, it.home.yaw);
  }
}

// ================================================================ WHERE CAN IT GO? (the surface under a point, and room for it)
const lv = (b, x, z) => { const dx = x - b.x, dz = z - b.z; return [dx * b.c - dz * b.s, dx * b.s + dz * b.c]; };
// fit(it, x, z, gy, yaw, o) → { ok, y (the top it stands on), box (that surface or null: the floor), why }
// o: { maxTop (default gy + 1.75), minTop, player (keep it off you: default true), house, wall (extra clearance) }
function fit(it, x, z, gy, yaw, o = {}) {
  const W = A.world; if (!W || !W.near) return { ok: false, why: 'nowhere' };
  const rr = it.rr, maxTop = o.maxTop ?? gy + 1.75, minTop = o.minTop ?? gy + 0.12;
  const L = W.near(x, z, rr + 0.7).slice();
  let sy = null, sb = null;
  for (const b of L) {
    if (b.off || b.door || b.window || b.noWalk || b === it.box) continue;
    if (b.y1 > maxTop + 0.001 || b.y1 < minTop || b.y1 - b.y0 < 0.02) continue;
    const [lx, lz] = lv(b, x, z), ix = Math.min(b.hx * 0.6, Math.max(0.02, Math.min(it.w, it.d) * 0.3)), iz = Math.min(b.hz * 0.6, Math.max(0.02, Math.min(it.w, it.d) * 0.3));
    if (Math.abs(lx) > b.hx - ix || Math.abs(lz) > b.hz - iz) continue;
    if (sy == null || b.y1 > sy) { sy = b.y1; sb = b; }
  }
  if (sy == null) {
    if (o.minTop != null && o.minTop > gy + 0.2) return { ok: false, why: 'no surface' };
    sy = W.groundY ? W.groundY(x, z, gy + 0.3) : 0;
    if (Math.abs(sy - gy) > 0.6) return { ok: false, why: 'too far down' };
  }
  // nothing in the way: walls, shelves above, other furniture, the door leaf
  const pad = o.wall || 0;
  for (const b of L) {
    if (b === sb || b.off || b.noWalk || b === it.box) continue;
    if (b.y0 >= sy + it.h - 0.01 || b.y1 <= sy + 0.015) continue;
    const [lx, lz] = lv(b, x, z), ex = Math.max(0, Math.abs(lx) - b.hx), ez = Math.max(0, Math.abs(lz) - b.hz);
    if (ex * ex + ez * ez < (rr + pad - 0.01) ** 2) return { ok: false, why: 'no room' };
  }
  // the item's footprint must stay on the surface (no hanging half off a shelf)
  if (sb) { const [lx, lz] = lv(sb, x, z); if (Math.abs(lx) > sb.hx + it.rr * 0.35 - it.rr * 0.5 || Math.abs(lz) > sb.hz + it.rr * 0.35 - it.rr * 0.5) return { ok: false, why: 'edge' }; }
  // other things already there
  for (const o2 of ITEMS.values()) {
    if (o2 === it || o2.held || o2.broken) continue;
    if (Math.abs(o2.y - sy) > Math.max(it.h, o2.h, 0.12)) continue;
    if (Math.hypot(o2.x - x, o2.z - z) < rr + o2.rr * 0.85 - 0.02) return { ok: false, why: 'something there' };
  }
  if (o.house && W.houseAt && W.houseAt(x, z, sy + 0.3) !== o.house) return { ok: false, why: 'outside' };
  if (o.player !== false) {
    const S = S0(); if (S) {
      const d = Math.hypot(S.pos.x - x, S.pos.z - z);
      if (d < rr + (it.hands > 1 ? 0.36 : 0.18) && sy < gy + 1.1) return { ok: false, why: 'too close' };
      if (d > 2.4) return { ok: false, why: 'too far' };
      // in reach, not through a wall or a window
      const eye = V(S.pos.x, gy + 1.3, S.pos.z), tp = V(x, sy + Math.min(it.h, 0.3) + 0.05, z);
      if (!W.los(eye, tp)) return { ok: false, why: 'out of reach' };
      // nobody else standing there
      try { for (const u of NET().proxies ? NET().proxies() : []) if (u && u.s && Math.hypot(u.s.pos.x - x, u.s.pos.z - z) < rr + 0.35 && sy < gy + 1.1) return { ok: false, why: 'somebody there' }; } catch { }
    }
  }
  return { ok: true, y: sy, box: sb };
}
// a name for the surface (for the prompt)
function surfName(x, z, y, box) {
  const W = A.world; if (!box) return 'on the floor';
  for (const o of ITEMS.values()) if (o.box === box) return 'on the ' + o.name;
  let best = null, bd = 0.9;
  for (const f of W.furn || []) { const d = Math.hypot(f.x - x, f.z - z); if (d < bd && ['table', 'bed', 'sofa', 'bench', 'stove'].includes(f.kind)) { bd = d; best = f.kind; } }
  for (const c of W.containers || []) { const d = Math.hypot(c.x - x, c.z - z); if (d < bd && !c.hidden) { bd = d; best = c.kind; } }
  const N = { kitchen: 'counter', kitchen2: 'counter', pantry: 'shelf', shelf: 'shelf', cabinet: 'cabinet', dresser: 'dresser', nightstand: 'nightstand', table: 'table', bed: 'bed', sofa: 'sofa', bench: 'bench', stove: 'stove', desk: 'desk', fridge: 'fridge', tv: 'TV stand' };
  return 'on the ' + (N[best] || (y - floorOf(x, z, y) > 1.2 ? 'shelf' : 'top'));
}
const snapYaw = (want, H, step) => { const base = H ? H.yaw || 0 : 0; return base + Math.round(wrapPi(want - base) / step) * step; };

// ================================================================ HOLDING IT (one hand at your side, or both arms round it in front)
const fw = V(), lf = V(), rt = V(), v1 = V(), v2 = V(), v3 = V(), v4 = V();
const axes = yaw => { fw.set(Math.sin(yaw), 0, Math.cos(yaw)); lf.set(Math.cos(yaw), 0, -Math.sin(yaw)); rt.copy(lf).negate(); };
const HAND_T = [{ p: V(), f: V(), s: V() }, { p: V(), f: V(), s: V() }];
// where it rides when you carry it: { x, y, z, yaw } (its bottom centre)
function holdPose(S, it, out) {
  axes(S.yaw);
  if (it.hands < 2) {
    const sh = S.B.RightArm.getWorldPosition(v1), T = HAND_T[0];
    if (it.hold === 'flat') { T.p.copy(sh).addScaledVector(rt, 0.05).addScaledVector(fw, 0.33).addScaledVector(UP, -0.37); T.f.copy(fw).addScaledVector(lf, 0.15).normalize(); T.s.copy(rt); }
    else if (it.hold === 'hang') { T.p.copy(sh).addScaledVector(rt, 0.06).addScaledVector(fw, 0.07).addScaledVector(UP, -0.57); T.f.copy(UP).multiplyScalar(-1).addScaledVector(fw, 0.25).normalize(); T.s.copy(fw); }
    else { T.p.copy(sh).addScaledVector(rt, 0.09).addScaledVector(fw, 0.25).addScaledVector(UP, -0.42); T.f.copy(fw).multiplyScalar(0.75).addScaledVector(lf, 0.55).addScaledVector(UP, -0.1).normalize(); T.s.copy(UP); }
    out.yaw = S.yaw + (it.T.hy || 0);
    v2.copy(it.grip).applyAxisAngle(UP, out.yaw);
    out.x = T.p.x - v2.x; out.y = T.p.y - v2.y + (it.hold === 'flat' ? 0.018 : 0); out.z = T.p.z - v2.z;
    return out;
  }
  const ch = (S.B.Spine2 || S.B.Spine1 || S.B.Hips).getWorldPosition(v1), cyaw = it.T.cyaw || 0, dd = Math.abs(Math.cos(cyaw)) * it.d + Math.abs(Math.sin(cyaw)) * it.w;
  out.yaw = S.yaw + cyaw;
  const gy = S.gy || 0, chestUp = ch.y - gy;   // (1.35 standing: the thing rides up and down with your chest)
  out.x = ch.x + fw.x * (0.19 + dd / 2); out.z = ch.z + fw.z * (0.19 + dd / 2);
  out.y = gy + (it.T.cy ?? 0.65) + (chestUp - 1.35) * 0.9;
  return out;
}
// where the hands go on it, for a pose of it (fills HAND_T; returns how many hands)
function gripPts(S, it, pose) {
  axes(S.yaw);
  if (it.hands < 2) {
    const T = HAND_T[0]; v2.copy(it.grip).applyAxisAngle(UP, pose.yaw); T.p.set(pose.x + v2.x, pose.y + v2.y - (it.hold === 'flat' ? 0.018 : 0), pose.z + v2.z);
    if (it.hold === 'flat') { T.f.copy(fw).addScaledVector(lf, 0.15).normalize(); T.s.copy(rt); }
    else if (it.hold === 'hang') { T.f.copy(UP).multiplyScalar(-1).addScaledVector(fw, 0.25).normalize(); T.s.copy(fw); }
    else { T.f.copy(fw).multiplyScalar(0.75).addScaledVector(lf, 0.55).addScaledVector(UP, -0.1).normalize(); T.s.copy(UP); }
    return 1;
  }
  // both sides of it, across your body (whichever of its axes is nearer to across)
  const rel = wrapPi(pose.yaw - S.yaw), across = Math.abs(Math.cos(rel)) > Math.abs(Math.sin(rel)) ? it.w : it.d, hw = Math.min(across / 2 + 0.005, 0.31), gh = it.T.gh ?? it.h * 0.5;
  for (const [k, sd] of [[0, 1], [1, -1]]) {   // 0: right hand, 1: left
    const T = HAND_T[k], side = sd > 0 ? rt : lf;
    T.p.set(pose.x, pose.y + gh, pose.z).addScaledVector(side, hw).addScaledVector(fw, -0.02);
    T.f.copy(fw).addScaledVector(side, -0.3).normalize(); T.s.copy(UP);
  }
  return 2;
}
function ikHands(S, n, w, curl = 0.75) {
  if (w < 0.01) return;
  S.reach(1, { p: HAND_T[0].p, f: HAND_T[0].f, s: HAND_T[0].s, curl, blend: true }, w);
  if (n > 1) S.reach(-1, { p: HAND_T[1].p, f: HAND_T[1].f, s: HAND_T[1].s, curl: curl * 0.8, blend: true }, w);
}
const palm = (S, side, out) => { const N = side > 0 ? 'Right' : 'Left', h = S.B[N + 'Hand'], m = S.B[N + 'HandMiddle1']; h.getWorldPosition(out); if (m) out.lerp(m.getWorldPosition(v4), 0.55); return out; };

// ================================================================ WHAT YOU'RE DOING WITH IT
// CUR: { it, phase: 'reach' | 'lift' | 'hold' | 'put' | 'throw', t, from: pose, to: pose, low, h (pose handle), ... }
let CUR = null, lastCtx = null, prevWeapon = null, tipShown = false;
const pA = { x: 0, y: 0, z: 0, yaw: 0 }, pB = { x: 0, y: 0, z: 0, yaw: 0 }, pC = { x: 0, y: 0, z: 0, yaw: 0 };
const lerpPose = (a, b, k, out) => { out.x = lerp(a.x, b.x, k); out.y = lerp(a.y, b.y, k); out.z = lerp(a.z, b.z, k); out.yaw = a.yaw + wrapPi(b.yaw - a.yaw) * k; return out; };
export function busy() { return !!CUR; }
export function heavy() { return !!(CUR && CUR.it.hands > 1); }
export function held() { const it = CUR && CUR.it; return it ? { id: it.id, name: it.name, hands: it.hands, weight: it.kg, type: it.type, mesh: it.g } : null; }
export function items() { return list(); }

function freeHands() {
  const Z = ZA(), G = A.G; prevWeapon = null;
  if (!G || !Z.equipMelee) return;
  const gun = P().arms && P().arms.cur, mel = Z.MEL && Z.MEL.cur;
  if (gun || (G.weapon && G.weapon !== 'fists')) { prevWeapon = G.weapon; try { Z.equipMelee('fists', true); } catch { } }
  void mel;
}
function afterRelease() {
  const Z = ZA(), G = A.G, pw = prevWeapon; prevWeapon = null;
  dropBuff();
  document.body.classList.remove('cyHold');
  if (!pw || !G || G.weapon !== 'fists' || !P() || !P().alive) return;
  setTimeout(() => { try { if (CUR || G.weapon !== 'fists') return; if (P().arms.guns && P().arms.guns[pw]) Z.equipGun(pw); else if (G.melee && G.melee[pw] != null) Z.equipMelee(pw); } catch { } }, 450);
}
function heavyBuff(it) {
  if (it.hands < 2 || !A.buff) return;
  A.buff('carry', 1.2, { label: 'Carrying the ' + it.name, icon: '📦', speed: clamp(1 - it.kg * 0.035, 0.55, 0.78), noTimer: true });
}
function dropBuff() { try { const B = window.ZA_ACT && window.ZA_ACT.buffs; if (B) B.delete('carry'); } catch { } }

// ---- pick it up (E on it, or the API)
function startPickup(it, ctx = null) {
  const S = S0(), Pl = P(); if (!S || !Pl || !Pl.alive || CUR || it.held || it.broken) return false;
  const gy = S.gy || 0;
  it.held = 'me'; collider(it);
  for (const o of ITEMS.values()) if (o.on === it.id && !o.held) settle(o, o.x, o.z, o.y, 'fall');   // what stood on it falls off
  unbarIt(it);
  if (it.g.parent !== A.scene) A.scene.attach(it.g);
  freeHands();
  const low = it.y + (it.hands > 1 ? (it.T.gh ?? it.h * 0.5) : it.grip.y) < gy + 0.62;
  CUR = { it, phase: 'reach', t: 0, low, dur: low ? 0.8 : 0.45, from: { x: it.x, y: it.y, z: it.z, yaw: it.yaw }, h: null };
  // the body: kneel for low things, stand at it for the rest (a pose keeps you put a moment; moving cuts it short)
  const c = ctx || lastCtx;
  if (c && c.pose) {
    const dx = S.pos.x - it.x, dz = S.pos.z - it.z, L = Math.hypot(dx, dz) || 1, back = it.rr * 0.8 + (low ? 0.42 : 0.38);
    let pv = { x: it.x + dx / L * back, z: it.z + dz / L * back }; const W = A.world;
    if (L < back * 0.9 || (W.walkable && !W.walkable(pv.x, pv.z)) || !W.los(V(S.pos.x, gy + 1, S.pos.z), V(pv.x, gy + 1, pv.z))) pv = { x: S.pos.x, z: S.pos.z };
    try { CUR.h = c.pose(low ? 'crouch' : 'stand', { at: { x: it.x, z: it.z, y: 0.5, yaw: Math.atan2(it.x - pv.x, it.z - pv.z), floorY: gy }, pivot: pv, stand: pv, enter: low ? 0.5 : 0.3, exit: 0.4,
      prompt: () => ({ label: 'Picking up the ' + it.name + '…', sub: '', go: () => { } }), onLeave: () => { if (CUR && CUR.it === it && CUR.phase === 'reach') CUR.t = CUR.dur; } }); } catch (e) { console.error('[carry] pose', e); }
  } else S.yaw = S.aimYaw = Math.atan2(it.x - S.pos.x, it.z - S.pos.z);
  mpHold(it);
  if (it.onPickup) { try { it.onPickup({ id: it.id, mesh: it.g }); } catch (e) { console.error(e); } }
  return true;
}
// ---- put it down (E: "Put down here", or the API) at { x, y, z, yaw } (already fitted)
function startPut(to, how = 'place', ctx = null) {
  if (!CUR || CUR.phase !== 'hold') return false;
  const it = CUR.it, S = S0(), gy = S.gy || 0;
  const low = to.y + (it.hands > 1 ? (it.T.gh ?? it.h * 0.5) : it.grip.y) < gy + 0.62;
  const cur = holdPose(S, it, { x: 0, y: 0, z: 0, yaw: 0 });
  CUR.phase = 'put'; CUR.t = 0; CUR.low = low; CUR.dur = low ? 0.85 : 0.5; CUR.from = cur; CUR.to = { ...to }; CUR.how = how; CUR.h = null;
  ghostHide();
  const c = ctx || lastCtx;
  if (c && c.pose) {
    const dx = S.pos.x - to.x, dz = S.pos.z - to.z, L = Math.hypot(dx, dz) || 1, back = it.rr * 0.8 + (low ? 0.42 : 0.36);
    let pv = { x: to.x + dx / L * back, z: to.z + dz / L * back }; const W = A.world;
    if (L < back * 0.9 || (W.walkable && !W.walkable(pv.x, pv.z)) || !W.los(V(S.pos.x, gy + 1, S.pos.z), V(pv.x, gy + 1, pv.z))) pv = { x: S.pos.x, z: S.pos.z };
    try { CUR.h = c.pose(low ? 'crouch' : 'stand', { at: { x: to.x, z: to.z, y: 0.5, yaw: Math.atan2(to.x - pv.x, to.z - pv.z), floorY: gy }, pivot: pv, stand: pv, enter: low ? 0.5 : 0.3, exit: 0.4,
      prompt: () => ({ label: 'Putting the ' + it.name + ' down…', sub: '', go: () => { } }), onLeave: () => { if (CUR && CUR.it === it && CUR.phase === 'put') CUR.t = CUR.dur; } }); } catch (e) { console.error('[carry] pose', e); }
  }
  return true;
}
// it's down: where it rests now
function released(it, to, how) {
  it.held = null; rest(it, to.x, to.y, to.z, to.yaw);
  it.on = null; if (to.box) for (const o of ITEMS.values()) if (o !== it && o.box === to.box) it.on = o.id;
  const pos = V(to.x, to.y + 0.05, to.z);
  try { A.SND.impact(pos, it.mat === 'glass' ? 'clay' : it.mat, it.hands > 1 ? 0.5 : 0.25); } catch { }
  if (it.hands > 1) { snd('r/bodyfall_' + (2 + (Math.random() * 3 | 0)), pos, { gain: 0.25, rate: 1.25, ref: 2 }); if (!it._remote) A.noise(pos, 4); }
  if (it._remote) { it._remote = false; return; }   // (somebody else's: the host says where it ends up)
  if (it.hands > 1) checkBar(it);
  mpPut(it, how);
  callDrop(it, how, to);
}
function callDrop(it, how, to) {
  if (!it.onDrop) return;
  let r; try { r = it.onDrop({ how, x: it.x, y: it.y, z: it.z, yaw: it.yaw, on: to && to.box !== undefined ? surfName(it.x, it.z, it.y, to.box) : 'on the floor', mesh: it.g, id: it.id }); } catch (e) { console.error(e); }
  if (r === 'remove') removeItem(it);
}

// ---- every frame: you
function stepMe(dt) {
  const S = S0(), Pl = P(), G = A.G;
  if (!CUR) return;
  const it = CUR.it;
  if (!S || !Pl || !Pl.alive || G.state === 'title' || G.state === 'dead') { dropNow('dead'); return; }
  if (CUR.phase === 'hold') {
    // things that make you let go
    const Z = ZA();
    if (G.grabbedBy) { dropNow('grab'); A.think('It fell out of my hands!', 2); return; }
    if ((Z.DRIVE && Z.DRIVE.active && Z.DRIVE.active()) || G.search || G.vaulting || S.climbing) { dropNow('busy'); return; }
    if ((Pl.arms && Pl.arms.cur) || (Z.MEL && Z.MEL.cur && Z.MEL.cur !== 'fists')) { prevWeapon = null; dropNow('weapon'); A.think('I let go of the ' + it.name + ' to grab my weapon.', 2.2); return; }
    if (it.hands > 1) heavyBuff(it);
  }
  CUR.t += dt;
  const k = CUR.dur ? clamp(CUR.t / CUR.dur, 0, 1) : 1;
  if (CUR.phase === 'reach') {
    // the hand(s) go to it where it is
    const n = gripPts(S, it, CUR.from); ikHands(S, n, ease(k) * 0.98);
    setPose(it, CUR.from.x, CUR.from.y, CUR.from.z, CUR.from.yaw);
    if (k >= 1) {
      CUR.phase = 'lift'; CUR.t = 0; CUR.dur = CUR.low ? 0.6 : 0.4;
      try { A.SND.impact(V(it.x, it.y + 0.05, it.z), it.mat === 'glass' ? 'clay' : it.mat, 0.18); } catch { }
      if (it.hands > 1) snd('act/m_scrape', V(it.x, it.y, it.z), { n: 6, gain: 0.35, ref: 2 });
      if (CUR.h && CUR.h.on) CUR.h.leave('use');
    }
    return;
  }
  if (CUR.phase === 'lift') {
    holdPose(S, it, pB); lerpPose(CUR.from, pB, ease(k), pC);
    setPose(it, pC.x, pC.y, pC.z, pC.yaw); const n = gripPts(S, it, pC); ikHands(S, n, 0.98);
    if (k >= 1) {
      CUR.phase = 'hold'; CUR.t = 0; document.body.classList.add('cyHold');
      if (!tipShown || it.hands > 1) { tipShown = true; A.toast(`${cap(it.name)} — ${A.touch ? 'USE' : 'E'} put it down · ${A.touch ? 'THROW' : 'G'} throw it`, 'grey'); }
    }
    return;
  }
  if (CUR.phase === 'hold') {
    holdPose(S, it, pA);
    if (it.hands > 1) keepOut(S, it, pA);
    setPose(it, pA.x, pA.y, pA.z, pA.yaw); const n = gripPts(S, it, pA); ikHands(S, n, 0.98);
    return;
  }
  if (CUR.phase === 'put') {
    holdPose(S, it, pB); lerpPose(pB, CUR.to, ease(k), pC);
    setPose(it, pC.x, pC.y, pC.z, pC.yaw); const n = gripPts(S, it, pC); ikHands(S, n, 0.98);
    if (k >= 1) {
      CUR.phase = 'let'; CUR.t = 0; CUR.dur = 0.3; released(it, CUR.to, CUR.how);
      if (CUR.h && CUR.h.on) CUR.h.leave('use');
    }
    return;
  }
  if (CUR.phase === 'let') {   // the hands come away
    const n = gripPts(S, it, { x: it.x, y: it.y, z: it.z, yaw: it.yaw }); ikHands(S, n, 0.98 * (1 - ease(k)));
    if (k >= 1) { CUR = null; afterRelease(); mpHold(null); }
    return;
  }
  if (CUR.phase === 'throw') {
    // the arm(s) throw for real (no IK): it stays in the hand(s) until the release
    if (it.hands < 2) { palm(S, 1, v3); v2.copy(it.grip).applyAxisAngle(UP, S.yaw); setPose(it, v3.x - v2.x, v3.y - v2.y, v3.z - v2.z, S.yaw); }
    else { palm(S, 1, v3); palm(S, -1, v1); v3.add(v1).multiplyScalar(0.5); setPose(it, v3.x + CUR.off.x, v3.y + CUR.off.y, v3.z + CUR.off.z, S.yaw + (it.T.cyaw || 0)); }
    if (CUR.t >= CUR.rel) {
      const p = it.g.position.clone().sub(tP.copy(it.off).applyAxisAngle(UP, S.yaw + (it.hands > 1 ? it.T.cyaw || 0 : 0)));
      launch(it, p, CUR.vel, S.yaw + (it.hands > 1 ? it.T.cyaw || 0 : 0));
      CUR = null; afterRelease(); mpHold(null);
    }
  }
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
// a box in your arms doesn't go through walls: you're held back instead
function keepOut(S, it, pose) {
  const W = A.world; if (!W.collide) return;
  const cx = pose.x, cz = pose.z, pr = { x: cx, z: cz, gy: S.gy || 0 };
  W.collide(pr, Math.min(it.rr, 0.3) * 0.85);
  const dx = pr.x - cx, dz = pr.z - cz; if (dx * dx + dz * dz < 1e-8) return;
  S.pos.x += dx; S.pos.z += dz; pose.x += dx; pose.z += dz;
}
// let go of it right where it is (hurt, grabbed, dead, at the wheel): it drops to whatever's under it
function dropNow(why) {
  if (!CUR) return;
  const it = CUR.it, h = CUR.h; CUR = null; ghostHide();
  if (h && h.on) h.leave('code');
  it.held = null;
  const p = it.g.position.clone().sub(tP.copy(it.off).applyAxisAngle(UP, it._yaw || 0));
  settle(it, p.x, p.z, Math.max(p.y, (S0() && S0().gy) || 0), 'drop');
  afterRelease(); mpHold(null);
  void why;
}

// ---- throwing
function aimDir(out) {
  const Z = ZA(), cam = A.camera, G = A.G, ndc = new THREE.Vector2();
  if (A.touch || !G.mouse || G.mouse.x == null || G.scoped) ndc.set(0, 0); else ndc.set(G.mouse.x / innerWidth * 2 - 1, -(G.mouse.y / innerHeight) * 2 + 1);
  RAY.setFromCamera(ndc, cam); out.copy(RAY.ray.direction); void Z; return RAY.ray;
}
const RAY = new THREE.Raycaster();
export function throwIt() {
  if (!CUR || CUR.phase !== 'hold') return false;
  const it = CUR.it, S = S0(), G = A.G; if (!S || G.state !== 'play') return false;
  const d = V(); aimDir(d);
  const yaw = Math.atan2(d.x, d.z), pitch = clamp(Math.asin(clamp(d.y, -1, 1)) + 0.18, -0.25, 0.75);
  S.yaw = S.aimYaw = S.moveA = yaw;
  const sp = it.hands > 1 ? clamp(6.2 - it.kg * 0.25, 3, 5.2) : clamp(10.5 - it.kg * 1.2, 6.5, 10);
  const vel = V(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(sp);
  if (it.hands > 1) { vel.y = Math.max(vel.y, 2.2); }
  ghostHide();
  CUR.phase = 'throw'; CUR.t = 0; CUR.vel = vel;
  if (it.hands < 2) { S.playUp('OverhandThrow', { rate: 1.15, fade: 0.1, fadeAt: 0.95 }); const u = S.ups && S.ups.OverhandThrow; CUR.rel = (u && u.dur ? u.dur * 0.42 : 0.5) / 1.15; }
  else {
    S.playUp('Push', { rate: 1.2, fade: 0.12, fadeAt: 0.8 }); CUR.rel = 0.32;
    palm(S, 1, v3); palm(S, -1, v1); v3.add(v1).multiplyScalar(0.5);
    holdPose(S, it, pA); setPose(it, pA.x, pA.y, pA.z, pA.yaw); CUR.off = it.g.position.clone().sub(v3);
  }
  try { A.SND.throwWhoosh && A.SND.throwWhoosh(); } catch { }
  return true;
}

// ================================================================ FLYING, LANDING, BREAKING
const FLY = [];   // { it, p, v, spin, t, rot }
function launch(it, p, vel, yaw) {
  const S = S0(); if (S) { const W = A.world, a = V(S.pos.x, (S.gy || 0) + 1.3, S.pos.z); if (!W.los(a, V(p.x, p.y + 0.1, p.z))) { p.x = lerp(p.x, S.pos.x, 0.6); p.z = lerp(p.z, S.pos.z, 0.6); } }
  it.held = 'fly'; FLY.push({ it, p: p.clone(), v: vel.clone(), yaw, spin: (Math.random() - 0.5) * 9, tilt: 0, t: 0 });
  mpFly(it, p, vel);
}
const fd = V(), fo = V();
function stepFly(dt) {
  const W = A.world;
  for (let i = FLY.length - 1; i >= 0; i--) {
    const F = FLY[i], it = F.it; F.t += dt;
    let rem = dt, done = false;
    while (rem > 0 && !done) {
      const h = Math.min(rem, 1 / 60); rem -= h;
      F.v.y -= 9.8 * h;
      const L = F.v.length() * h; if (L < 1e-5) continue;
      fd.copy(F.v).normalize(); fo.set(F.p.x, F.p.y + Math.min(it.h * 0.5, 0.2), F.p.z);
      const hit = W.ray(fo, fd, L + 0.05, false);
      // a zombie in the way
      if (!F.zHit && F.t > 0.05) { const zl = (ZA().Z && ZA().Z.list) || []; for (const u of zl) { if (!u || !u.alive || u.remote || !u.s) continue; const dx = u.s.pos.x - fo.x, dz = u.s.pos.z - fo.z, uy = (u.s.gy || 0); if (dx * dx + dz * dz < 0.2 && fo.y > uy + 0.2 && fo.y < uy + 1.9) { F.zHit = u; hitZombie(u, F, it); break; } } }
      if (hit && hit.t <= L + 0.02) {
        const sp = F.v.length(), n = hit.n;
        F.p.addScaledVector(fd, Math.max(0, hit.t - 0.03));
        if (it.fragile && sp > (it.T.brk ?? 3.2)) { shatter(it, F.p, F.v); FLY.splice(i, 1); done = true; break; }
        try { A.SND.impact(F.p.clone(), it.mat === 'glass' ? 'clay' : it.mat, clamp(sp / 8, 0.2, 1)); } catch { }
        if (n.y > 0.6 && sp < 2.6) { land(F, hit); FLY.splice(i, 1); done = true; break; }
        const vn = F.v.dot(n); F.v.addScaledVector(n, -1.35 * vn); F.v.multiplyScalar(0.45); F.spin *= 0.5;
        if (F.t > 3.5) { land(F, hit); FLY.splice(i, 1); done = true; break; }
      } else F.p.addScaledVector(fd, L);
    }
    if (done) continue;
    F.yaw += F.spin * dt; F.tilt += F.spin * 0.6 * dt;
    setPose(it, F.p.x, F.p.y, F.p.z, F.yaw);
    if (F.p.y < -5 || F.t > 6) { FLY.splice(i, 1); settle(it, F.p.x, F.p.z, 0, 'throw'); }
  }
}
function hitZombie(u, F, it) {
  const sp = F.v.length(), heavyHit = it.kg * sp > 18;
  try { A.SND.impact(F.p.clone(), 'flesh', clamp(it.kg / 4, 0.3, 1)); } catch { }
  if (heavyHit && !(online() && !isHost())) { try { ZA().knockDown && ZA().knockDown(u, V(F.v.x, 0, F.v.z).normalize()); } catch { } }
  F.v.multiplyScalar(-0.25); F.v.y = Math.max(F.v.y, 1);
  if (it.fragile && sp > (it.T.brk ?? 3.2)) { /* it'll break on the ground */ }
}
function land(F, hit) {
  const it = F.it, p = F.p, loud = clamp(8 + it.kg * 2 + F.v.length() * 1.5, 8, 26);
  if (!it._remote) A.noise(V(p.x, p.y, p.z), loud);   // the dead hear it land: a distraction
  settle(it, p.x, p.z, p.y, 'throw', hit && hit.box && hit.n.y > 0.6 ? hit.box : null);
}
// let it come to rest at (or near) x, z: on the surface under it, upright, never in anything
const FALL = [];
function settle(it, x, z, y, how, pref = null) {
  const W = A.world; const gy0 = floorOf(x, z, y);
  if (it._yaw != null) it.yaw = it._yaw;
  let best = null;
  for (let ring = 0; ring <= 8 && !best; ring++) {
    const n = ring ? 10 : 1;
    for (let j = 0; j < n; j++) {
      const a = j / n * Math.PI * 2, qx = x + Math.sin(a) * ring * 0.14, qz = z + Math.cos(a) * ring * 0.14;
      const f = fit(it, qx, qz, gy0, it.yaw, { player: false, maxTop: Math.max(gy0 + 0.1, y + 0.05) });
      if (f.ok && (!pref || f.box === pref || ring > 2)) { best = { x: qx, y: f.y, z: qz, box: f.box }; break; }
    }
  }
  if (!best) best = { x, y: gy0, z, box: null };
  it.held = null; const yaw = it.hands > 1 ? snapYaw(it.yaw, W.houseAt && W.houseAt(best.x, best.z, best.y + 0.3), Math.PI / 2) : it.yaw;
  const y0 = it.g.position.y - tP.copy(it.off).applyAxisAngle(UP, it.yaw).y;
  if (y0 - best.y > 0.08) { FALL.push({ it, x: best.x, z: best.z, y0: Math.max(y0, best.y), y1: best.y, yaw, t: 0, dur: Math.sqrt(2 * Math.max(0.01, y0 - best.y) / 9.8), how, box: best.box }); setPose(it, best.x, Math.max(y0, best.y), best.z, yaw); return; }
  released(it, { x: best.x, y: best.y, z: best.z, yaw, box: best.box }, how);
}
function stepFall(dt) {
  for (let i = FALL.length - 1; i >= 0; i--) {
    const F = FALL[i]; F.t += dt; const k = clamp(F.t / F.dur, 0, 1);
    setPose(F.it, F.x, lerp(F.y0, F.y1, k * k), F.z, F.yaw);
    if (k >= 1) {
      FALL.splice(i, 1);
      const sp = 9.8 * F.dur;
      if (F.it.fragile && sp > (F.it.T.brk ?? 3.2) + 0.6) { shatter(F.it, V(F.x, F.y1, F.z), V(0, -sp, 0)); continue; }
      released(F.it, { x: F.x, y: F.y1, z: F.z, yaw: F.yaw, box: F.box }, F.how);
    }
  }
}
// ---- it breaks: real shards scatter (clay pots: breakgeo's own shards), a crash the dead hear
const SHARDS = []; let SHG = null;
function shardGeos() {
  if (SHG) return SHG;
  const mk = (r, s) => { const g = new THREE.TetrahedronGeometry(r, 0); g.scale(1, s, 0.6); return g; };
  return (SHG = [mk(0.035, 0.25), mk(0.025, 0.3), mk(0.045, 0.2), mk(0.02, 0.5)]);
}
const SHM = {};
function shatter(it, p, v) {
  if (it.broken) return;
  it.broken = true; it.held = null; it.g.visible = false; collider(it); unbarIt(it);
  for (const o of ITEMS.values()) if (o.on === it.id && !o.held) settle(o, o.x, o.z, o.y, 'fall');
  const pos = V(p.x, p.y + 0.05, p.z), gy = floorOf(p.x, p.z, p.y);
  if (it.fragile === 'clay') { try { A.SND.impact(pos, 'clay', 1); } catch { } snd('r/wood_break_' + (Math.random() * 6 | 0), pos, { gain: 0.4, rate: 1.6, ref: 3 }); }
  else { try { A.SND.glass(pos, it.kg > 3 ? 1.2 : 0.8); } catch { } }
  const rem = it._remote; it._remote = false;
  if (!rem) A.noise(pos, it.kg > 3 ? 24 : 18);
  let K = null; if (it.fragile === 'clay') { try { K = breakKit(TX); } catch { K = null; } }
  const col = it.T.shard ?? 0xdddddd, key = it.fragile + col;
  if (!SHM[key]) SHM[key] = new THREE.MeshStandardMaterial({ color: col, roughness: it.fragile === 'glass' ? 0.12 : 0.4, metalness: it.fragile === 'glass' ? 0.2 : 0, side: THREE.DoubleSide });
  const n = (LOW ? 5 : 9) + (it.kg > 3 ? 4 : 0), G = shardGeos();
  for (let i = 0; i < n; i++) {
    const useK = K && K.shard && i % 2 === 0;
    const m = new THREE.Mesh(useK ? K.shard : G[i % G.length], useK ? K.terracotta : SHM[key]);
    if (useK) m.scale.setScalar(0.35 + Math.random() * 0.3);
    m.position.set(p.x + (Math.random() - 0.5) * it.rr, p.y + 0.04 + Math.random() * it.h * 0.5, p.z + (Math.random() - 0.5) * it.rr);
    m.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6); m.castShadow = false; m.receiveShadow = true;
    A.scene.add(m);
    const a = Math.random() * Math.PI * 2, s = 0.8 + Math.random() * 2.2;
    SHARDS.push({ m, v: V(Math.sin(a) * s + v.x * 0.15, 1 + Math.random() * 2, Math.cos(a) * s + v.z * 0.15), gy, t: 0, rest: false, sp: (Math.random() - 0.5) * 14 });
  }
  if (it.type === 'plant') {   // the soil and the plant itself stay there in a heap
    const m = new THREE.Mesh(sph(0.16, 10, 6), new THREE.MeshStandardMaterial({ color: 0x2e2116, roughness: 1 })); m.scale.set(1, 0.3, 1); m.position.set(p.x, gy + 0.02, p.z); A.scene.add(m);
    SHARDS.push({ m, v: V(), gy, t: 0, rest: true, sp: 0 });
  }
  if (rem) return;
  mpPut(it, 'break');
  callDrop(it, 'break', { x: p.x, y: p.y, z: p.z });
}
function stepShards(dt) {
  for (let i = SHARDS.length - 1; i >= 0; i--) {
    const s = SHARDS[i]; s.t += dt;
    if (!s.rest) {
      s.v.y -= 9.8 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += s.sp * dt; s.m.rotation.z += s.sp * 0.7 * dt;
      const W = A.world; if (W.collide) { const pr = { x: s.m.position.x, z: s.m.position.z, gy: s.gy }; W.collide(pr, 0.03); s.m.position.x = pr.x; s.m.position.z = pr.z; }
      if (s.m.position.y <= s.gy + 0.006) { s.m.position.y = s.gy + 0.006; s.v.multiplyScalar(0.3); s.v.y = Math.abs(s.v.y) * 0.25; if (s.v.lengthSq() < 0.05) { s.rest = true; s.m.rotation.x = -Math.PI / 2 + (Math.random() - 0.5) * 0.3; s.m.rotation.z = 0; } }
    }
    if (s.t > 90) { s.m.removeFromParent(); SHARDS.splice(i, 1); }
  }
}

// ================================================================ THE GHOST: where it'll go, before you put it down
let GH = null; const GMAT = { ok: null, no: null }, GHOST = { ok: false, x: 0, y: 0, z: 0, yaw: 0, box: null, why: '', on: '', it: null, t: 0 };
function ghostMat(ok) {
  if (!GMAT.ok) { const mk = c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.34, depthWrite: false, fog: false }); GMAT.ok = mk(0xbfe8ff); GMAT.no = mk(0xff6a5a); }
  return ok ? GMAT.ok : GMAT.no;
}
function ghostFor(it) {
  if (GH && GH.it === it) return GH;
  ghostHide(true);
  let g;
  if (!it.own && GEO[it.type]) g = new THREE.Mesh(GEO[it.type], ghostMat(true));
  else { g = it.g.clone(true); g.traverse(o => { if (o.isMesh) { o.material = ghostMat(true); o.castShadow = false; } }); }
  g.renderOrder = 5; g.traverse(o => { o.castShadow = false; o.receiveShadow = false; }); A.scene.add(g);
  GH = { it, g, ok: true }; return GH;
}
function ghostHide(dispose = false) { if (!GH) return; GH.g.visible = false; if (dispose) { GH.g.removeFromParent(); GH = null; } GHOST.ok = false; }
function ghostColor(ok) { if (!GH || GH.ok === ok) return; GH.ok = ok; const m = ghostMat(ok); GH.g.traverse(o => { if (o.isMesh) o.material = m; }); }
const gRay = V();
function stepGhost(dt) {
  if (!CUR || CUR.phase !== 'hold' || A.G.state !== 'play') { if (GH) GH.g.visible = false; GHOST.ok = false; return; }
  const it = CUR.it, S = S0(), gy = S.gy || 0;
  GHOST.t -= dt;
  if (GHOST.t <= 0 || GHOST.it !== it) {
    GHOST.t = LOW ? 0.12 : 0.07; GHOST.it = it;
    const W = A.world, r = aimDir(gRay);
    let hx = null, hz = null, pref = null;
    const hit = W.ray(r.origin, gRay, 14, false);
    if (hit) { hx = r.origin.x + gRay.x * hit.t; hz = r.origin.z + gRay.z * hit.t; if (hit.box && hit.n.y > 0.6) pref = hit.box; }
    let dx = hx != null ? hx - S.pos.x : Math.sin(S.yaw), dz = hx != null ? hz - S.pos.z : Math.cos(S.yaw); let L = Math.hypot(dx, dz);
    if (L < 1e-3) { dx = Math.sin(S.yaw); dz = Math.cos(S.yaw); L = 1; }
    const minD = it.rr + (it.hands > 1 ? 0.42 : 0.3), maxD = it.hands > 1 ? 0.75 + it.rr : 1.25 + it.rr * 0.5;
    const D = hx != null ? clamp(L, minD, maxD) : (minD + maxD) / 2, tx = S.pos.x + dx / L * D, tz = S.pos.z + dz / L * D;
    const H = W.houseAt ? W.houseAt(S.pos.x, S.pos.z, gy + 0.5) : null;
    const yaw = snapYaw(S.yaw + Math.PI, H, it.hands > 1 ? Math.PI / 2 : Math.PI / 4);
    let best = null;
    const tryAt = (x, z) => { const f = fit(it, x, z, gy, yaw); if (f.ok && (!pref || f.box === pref || best === null)) return { x, z, y: f.y, box: f.box }; return f.ok ? { x, z, y: f.y, box: f.box } : null; };
    best = tryAt(tx, tz);
    if (!best) for (const R of [0.12, 0.24, 0.36]) { for (let j = 0; j < 8 && !best; j++) { const a = j / 8 * Math.PI * 2; best = tryAt(tx + Math.sin(a) * R, tz + Math.cos(a) * R); } if (best) break; }
    if (best) { GHOST.ok = true; GHOST.x = best.x; GHOST.y = best.y; GHOST.z = best.z; GHOST.box = best.box; GHOST.yaw = yaw; GHOST.on = surfName(best.x, best.z, best.y, best.box); }
    else { const f = fit(it, tx, tz, gy, yaw); GHOST.ok = false; GHOST.x = tx; GHOST.z = tz; GHOST.yaw = yaw; GHOST.y = f.y ?? floorOf(tx, tz, gy); GHOST.why = f.why === 'no room' || f.why === 'something there' ? 'No room there' : f.why === 'out of reach' ? 'Can\'t reach there' : f.why === 'too close' ? 'Too close to you' : 'Can\'t put it there'; }
  }
  const G2 = ghostFor(it); G2.g.visible = true; ghostColor(GHOST.ok);
  tQ.setFromAxisAngle(UP, GHOST.yaw); G2.g.quaternion.copy(tQ).multiply(it.qT);
  tP.copy(it.off).applyAxisAngle(UP, GHOST.yaw); G2.g.position.set(GHOST.x + tP.x, GHOST.y + tP.y + 0.003, GHOST.z + tP.z);
  G2.g.scale.copy(it.g.scale);
}

// ================================================================ BARRICADES: something heavy against a door
const BARS = [];   // { it, D, hp }
function checkBar(it) {
  const W = A.world; if (!W.doors) return;
  for (const D of W.doors) {
    if (D.broken) continue;
    const dx = it.x - D.x, dz = it.z - D.z; if (dx * dx + dz * dz > 1.5) continue;
    const c = Math.cos(D.yaw), s = Math.sin(D.yaw), along = dx * c - dz * s, across = dx * s + dz * c;   // (along the doorway, out from it)
    if (Math.abs(along) > (D.w || 0.9) / 2 + 0.1 || Math.abs(across) > 0.75 + it.rr * 0.5) continue;
    if (Math.abs((it.y || 0) - (D.pivot ? D.pivot.position.y : 0)) > 0.4) continue;
    const hp = it.hp; D.hp += hp; BARS.push({ it, D, hp, push: 0 });
    A.toast(`The ${it.name} is against the door — it won't open, and it'll hold them a bit`, 'good');
    return;
  }
}
function unbar(B) { const i = BARS.indexOf(B); if (i < 0) return; BARS.splice(i, 1); if (!B.D.broken) B.D.hp = Math.max(20, B.D.hp - B.hp); }
function unbarIt(it) { for (const B of [...BARS]) if (B.it === it) unbar(B); }
let barT = 0;
function stepBars(dt) {
  if (!BARS.length) return;
  if (barT > 0) barT -= dt;
  const host = !online() || isHost(), zl = (ZA().Z && ZA().Z.list) || [];
  for (const B of [...BARS]) {
    const D = B.D, it = B.it;
    if (it.held || it.broken) { unbar(B); continue; }
    if (D.broken) { unbar(B); knock(it, D); continue; }
    if (D.want > 0.5) { A.world.setDoor(D, false); const S = S0(); if (barT <= 0 && S && Math.hypot(S.pos.x - D.x, S.pos.z - D.z) < 2.5) { barT = 3; A.think(`It won't open — the ${it.name}'s in the way.`, 2.2); } }
    // the dead shove at it when it blocks an open doorway (the host's dead online)
    if (!host || !(D.open > 0.5)) continue;
    let n = 0; for (const u of zl) { if (!u || !u.alive || u.remote || !u.s || !u.z || (u.z.state !== 'chase' && u.z.state !== 'investigate')) continue; if (Math.hypot(u.s.pos.x - it.x, u.s.pos.z - it.z) < it.rr + 0.75) n++; }
    if (n) { B.push += dt * n; if (B.push > it.hp / 6) { unbar(B); knock(it, D); } }
  }
}
// shoved / thrown over by a door breaking in: it goes a little way in, and breaks if it can
function knock(it, D) {
  const S = S0(), dx = it.x - D.x, dz = it.z - D.z, L = Math.hypot(dx, dz) || 1;
  const x = it.x + dx / L * 0.55, z = it.z + dz / L * 0.55;
  try { A.SND.impact(V(it.x, it.y + 0.3, it.z), it.mat, 1); } catch { }
  A.noise(V(it.x, 0, it.z), 10);
  if (it.fragile) { shatter(it, V(x, it.y + 0.2, z), V(dx / L * 2, -2, dz / L * 2)); return; }
  it.held = 'fly'; settle(it, x, z, it.y, 'knock');
  void S;
}

// ================================================================ ONLINE: everyone sees what you carry and where it lands
// 'cyH' { id, type, name, h } (what I carry; id null: nothing) · 'cyP' { id, type, x, y, z, yaw, br, how } (to the host:
// where I put it) · 'cyS' (the host: where it is now, for everyone) · 'cyF' { id, p, v } (it's flying) · 'cyNo' { id }
// (the host: somebody else got it first) · 'cyReq' / 'cyAll' (a late joiner asks the host for everything moved)
const PEERS = new Map();   // peer id → { id, type, it, tmp, t }
let netOn = false, asked = false, wrapped = null;
const r2 = v => Math.round(v * 100) / 100;
function ev(type, data, to) { try { if (online()) NET().event(type, data, to != null ? { to } : {}); } catch { } }
function stateOf(it) { return { id: it.id, type: it.type, x: r2(it.x), y: r2(it.y), z: r2(it.z), yaw: r2(it.yaw), br: it.broken ? 1 : 0 }; }
function mpHold(it) { if (!online()) return; ev('cyH', it ? { id: it.id, type: it.type, name: it.name, h: it.hands } : { id: null }); }
function mpPut(it, how) {
  if (!online()) return;
  const d = { ...stateOf(it), how };
  if (isHost()) ev('cyS', d); else ev('cyP', d, NET().hostId());
}
function mpFly(it, p, v) { if (online()) ev('cyF', { id: it.id, type: it.type, p: [r2(p.x), r2(p.y), r2(p.z)], v: [r2(v.x), r2(v.y), r2(v.z)] }); }
function itemFor(d) {
  let it = ITEMS.get(d.id); if (it) return it;
  if (!d.type) return null;   // (somebody else's own thing we can't draw)
  const g = makeMesh(d.type); A.scene.add(g); it = makeItem({ id: d.id, type: d.type, g });
  return it;
}
function applyState(d, from) {
  const it = itemFor(d); if (!it) return;
  if (CUR && CUR.it === it) return;   // (I've got it right now)
  for (const [, H] of PEERS) if (H.it === it && H.pid !== from) H.it = null;
  const i = FLY.findIndex(F => F.it === it); if (i >= 0) FLY.splice(i, 1);
  for (const [pid, H] of PEERS) if (H.it === it) { H.it = null; void pid; }
  it.held = null; it._remote = false;
  if (d.br) { if (!it.broken) shatter(it, V(d.x, d.y, d.z), V()); return; }
  if (it.broken) { it.broken = false; it.g.visible = true; }
  rest(it, d.x, d.y, d.z, d.yaw);
}
function netInit() {
  if (netOn) return; const N = NET(); if (!N || !N.on) return; netOn = true;
  N.on('event', m => {
    const d = m && m.d; if (!d || d.k !== 'ev' || !d.type || d.type.slice(0, 2) !== 'cy') return;
    const x = d.data || {}, from = m.from;
    try {
      if (d.type === 'cyH') {
        const H = PEERS.get(from); if (H && H.tmp) { H.tmp.removeFromParent(); }
        if (!x.id) { if (H && H.it && H.it.held === from) { /* their put arrives as cyS */ } PEERS.delete(from); return; }
        let it = ITEMS.get(x.id);
        if (it && isHost() && ((it.held && it.held !== from && it.held !== 'fly') || (CUR && CUR.it === it))) { ev('cyNo', { id: x.id }, from); return; }   // somebody else got it first
        const P2 = { pid: from, id: x.id, type: x.type, h: x.h || 1, it: null, tmp: null };
        if (it) { it.held = from; collider(it); unbarIt(it); P2.it = it; for (const o of ITEMS.values()) if (o.on === it.id && !o.held) { o._remote = true; settle(o, o.x, o.z, o.y, 'fall'); } }
        else { P2.tmp = makeMesh(x.type); A.scene.add(P2.tmp); P2.tmpIt = { hands: x.h || 1, T: TYPES[x.type] || {}, hold: (TYPES[x.type] || {}).hold || 'grip', g: P2.tmp, qT: new THREE.Quaternion(), off: V() }; measureTmp(P2.tmpIt); }
        PEERS.set(from, P2);
      } else if (d.type === 'cyP') { if (isHost()) { applyState(x, from); ev('cyS', x); } }
      else if (d.type === 'cyS') applyState(x, from);
      else if (d.type === 'cyF') { const it = itemFor(x); if (!it || (CUR && CUR.it === it)) return; const H = PEERS.get(from); if (H && H.it === it) H.it = null; it.held = 'fly'; it._remote = true; FLY.push({ it, p: V(...x.p), v: V(...x.v), yaw: it.yaw, spin: 4, tilt: 0, t: 0, remote: true }); }
      else if (d.type === 'cyNo') { if (CUR && CUR.it.id === x.id) { const it = CUR.it; CUR = null; ghostHide(); it.held = null; rest(it, it.x, it.y, it.z, it.yaw); afterRelease(); A.think('Somebody else already has it.', 2); } }
      else if (d.type === 'cyReq') { if (isHost()) ev('cyAll', { list: list().filter(it => it.broken || Math.hypot(it.x - it.home.x, it.z - it.home.z) > 0.01 || Math.abs(it.y - it.home.y) > 0.01).map(stateOf) }, from); }
      else if (d.type === 'cyAll') { for (const s of x.list || []) applyState(s, from); }
    } catch (e) { console.error('[carry] net', e); }
  });
}
function measureTmp(it) { const bb = new THREE.Box3().setFromObject(it.g); it.w = bb.max.x - bb.min.x; it.d = bb.max.z - bb.min.z; it.h = bb.max.y - bb.min.y; it.rr = 0.5 * Math.max(it.w, it.d); const gp = it.T.grip; it.grip = gp ? V(...gp) : it.hold === 'flat' ? V() : it.hold === 'hang' ? V(0, it.h, 0) : V(-(it.w / 2 + 0.004), it.T.gh ?? it.h * 0.45, 0); }
// a friend's puppet, after its own animation: the thing in their hand(s), their arms on it
function peerPost(p, R) {
  const H = PEERS.get(p.id); if (!H || !R || !R.s || !R.s.B || !R.s.B.RightArm) return;
  const it = H.it || H.tmpIt; if (!it) return;
  if (H.it && H.it.held !== p.id) { H.it = null; return; }
  if (!R.u || !R.u.alive || R.veh) { if (H.it) H.it.g.visible = false; else if (H.tmp) H.tmp.visible = false; return; }
  it.g.visible = true;
  const S = R.s; holdPose(S, it, pC); setPose(it, pC.x, pC.y, pC.z, pC.yaw);
  const n = gripPts(S, it, pC); ikHands(S, n, 0.95);
}
function wrapPup() {
  const N = NET(); if (!N || !N.pupHooks) return;
  if (N.pupHooks.post && N.pupHooks.post._carry) return;
  const prev = N.pupHooks.post;
  const f = function (p, R, a, dt, lean) { if (prev) prev(p, R, a, dt, lean); try { peerPost(p, R); } catch (e) { if (!f.err) { f.err = 1; console.error('[carry] puppet', e); } } };
  f._carry = true; if (prev) for (const k of Object.keys(prev)) if (k[0] === '_' && k !== '_carry') f[k] = prev[k];   /* [life] keep body.js's mark too: no endless re-wrapping */ N.pupHooks.post = f; wrapped = f;
}

// ================================================================ the run save (main.js runData / applyRun)
let pending = null;
export function snap() {
  if (!built) return null;
  const out = [];
  for (const it of list()) {
    if (!it.world) continue;
    const moved = it.broken || Math.hypot(it.x - it.home.x, it.z - it.home.z) > 0.01 || Math.abs(it.y - it.home.y) > 0.01 || Math.abs(wrapPi(it.yaw - it.home.yaw)) > 0.01;
    if (moved) out.push([it.id, r2(it.x), r2(it.y), r2(it.z), r2(it.yaw), it.broken ? 1 : 0]);
  }
  return { map: A.map, list: out.slice(0, 200) };
}
export function restore(d) { pending = d && Array.isArray(d.list) ? d : null; }
function applyPending() {
  const d = pending; pending = null; if (!d || (d.map && d.map !== A.map)) return;
  for (const [id, x, y, z, yaw, br] of d.list) {
    const it = ITEMS.get(id); if (!it) continue;
    if (br) { it.broken = true; it.g.visible = false; collider(it); continue; }
    rest(it, x, y, z, yaw);
  }
  for (const it of list()) if (it.hands > 1 && Math.hypot(it.x - it.home.x, it.z - it.home.z) > 0.01) checkBarQuiet(it);
}
function checkBarQuiet(it) { const t = A.toast; A.toast = () => { }; try { checkBar(it); } finally { A.toast = t; } }

// ================================================================ THE API
const idOf = m => { for (const it of ITEMS.values()) if (it.g === m) return it.id; return null; };
function adhoc(mesh, o = {}) {
  let id = o.id || idOf(mesh); if (id && ITEMS.has(id)) { const it = ITEMS.get(id); if (o.onDrop) it.onDrop = o.onDrop; if (o.onPickup) it.onPickup = o.onPickup; return it; }
  id = id || `x${myNet() || 0}.${++adhocN}`;
  if (!mesh.parent && A.scene) A.scene.add(mesh);
  mesh.updateMatrixWorld(true);
  const it = makeItem({ id, type: o.type, g: mesh, own: true, name: o.name, hands: o.hands, weight: o.weight, fragile: o.fragile, onDrop: o.onDrop, onPickup: o.onPickup, grip: o.grip, hold: o.hold });
  if (it.g.parent !== A.scene) A.scene.attach(it.g);
  return it;
}
export function add(mesh, opts = {}) { if (!A || !mesh) return null; const it = adhoc(mesh, opts); collider(it); return it.id; }
export function remove(m) { const it = typeof m === 'string' ? ITEMS.get(m) : ITEMS.get(idOf(m)); if (!it) return false; if (CUR && CUR.it === it) { CUR = null; ghostHide(); afterRelease(); mpHold(null); } removeItem(it); return true; }
export function pickup(mesh, opts = {}) { if (!A || !mesh || CUR) return false; const it = adhoc(mesh, opts); return startPickup(it, null); }
export function drop() {
  if (!CUR) return false; if (CUR.phase !== 'hold') { dropNow('api'); return true; }
  const S = S0(), it = CUR.it, gy = S.gy || 0;
  for (const D of [0.5, 0.65, 0.8, 0.4, 1.0]) for (const a of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, Math.PI]) {
    const x = S.pos.x + Math.sin(S.yaw + a) * (D + it.rr), z = S.pos.z + Math.cos(S.yaw + a) * (D + it.rr);
    const f = fit(it, x, z, gy, it.yaw, { maxTop: gy + 0.15 });
    if (f.ok) return startPut({ x, y: f.y, z, yaw: snapYaw(S.yaw + Math.PI, A.world.houseAt && A.world.houseAt(x, z, gy + 0.5), Math.PI / 4), box: f.box }, 'drop', null);
  }
  dropNow('api'); return true;
}
export function place(target, ctx = null) {
  if (!CUR || CUR.phase !== 'hold') return false;
  const it = CUR.it, S = S0(), gy = S.gy || 0;
  if (target == null) { stepGhost(0); GHOST.t = 0; stepGhost(0); if (!GHOST.ok) { A.think(GHOST.why || 'No room there.', 1.8); return false; } return startPut({ x: GHOST.x, y: GHOST.y, z: GHOST.z, yaw: GHOST.yaw, box: GHOST.box }, 'place', ctx); }
  let x, z, yaw = target.yaw, yh = null;
  if (target.isObject3D) { const p = target.getWorldPosition(V()); x = p.x; z = p.z; yh = p.y; } else { x = target.x; z = target.z; yh = target.y ?? null; }
  if (yaw == null) yaw = snapYaw(S.yaw + Math.PI, A.world.houseAt && A.world.houseAt(x, z, gy + 0.5), Math.PI / 4);
  const f = fit(it, x, z, gy, yaw, { maxTop: yh != null ? yh + 0.05 : gy + 1.75 });
  if (!f.ok) return false;
  return startPut({ x, y: f.y, z, yaw, box: f.box }, 'place', ctx);
}
export { throwIt as throw };

// ================================================================ the activities' side (js/act/carry.js calls these)
const SLOTS = 10;
export function _init(api) {
  A = api;
  try { window.ZA_CARRY = { pickup, add, remove, drop, place, throw: throwIt, held, busy, heavy, items, snap, restore, TYPES, get cur() { return CUR; }, get ghost() { return GHOST; }, fit: (it, x, z, gy, yaw, o) => fit(it, x, z, gy, yaw, o), _peers: PEERS }; } catch { }
  // keys: G throws what you carry (instead of a bottle); the weapon keys don't pull a gun out from under a TV
  addEventListener('keydown', e => {
    if (!CUR || !A.G || A.G.state !== 'play' || e.repeat) return;
    const t = e.target; if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (e.code === 'KeyG') { e.stopImmediatePropagation(); e.preventDefault(); throwIt(); return; }
    if (/^(Digit[1-5]|Numpad[1-5]|KeyH|KeyJ)$/.test(e.code)) { e.stopImmediatePropagation(); e.preventDefault(); A.think(`My hands are full. ${A.touch ? 'USE' : 'E'} to put the ${CUR.it.name} down first.`, 2); }
  }, true);
  addEventListener('wheel', e => { if (CUR && A.G && A.G.state === 'play') e.stopImmediatePropagation(); }, { capture: true, passive: true });
  touchButton();
}
// the THROW button (touch): where the attack button is, only while you carry something
let TB = null;
function touchButton() {
  if (!A.touch || TB) return;
  const st = document.createElement('style'); st.id = 'cyCss';
  st.textContent = `body.cyHold #tc .tb[data-b=attack], body.cyHold #tc .tb[data-b=shove], body.cyHold #tc .tb[data-b=bottle] { display: none !important; }
#cyThrow { display: none; } body.cyHold.tcOn:not(.tcDrive) #cyThrow { display: grid; }
#cyThrow { position: absolute; pointer-events: auto; left: 0; top: 0; width: var(--s); height: var(--s); margin: calc(var(--s) / -2) 0 0 calc(var(--s) / -2); border-radius: 50%; place-items: center; box-sizing: border-box;
  background: rgba(40,60,90,.5); border: 2px solid rgba(190,225,255,.6); color: #eaf4ff; font: 600 14px Oswald, system-ui, sans-serif; letter-spacing: .1em; touch-action: none; -webkit-user-select: none; user-select: none; }
#cyThrow svg { width: 34px; height: 34px; margin-top: -6px; } #cyThrow em { position: absolute; bottom: 10px; left: 0; right: 0; text-align: center; font-style: normal; font-size: 11px; }
#cyThrow.dn { transform: scale(.9); background: rgba(90,130,180,.6); }`;
  document.head.appendChild(st);
  const mount = () => {
    const R = document.getElementById('tcR'); if (!R) return false;
    TB = document.createElement('button'); TB.id = 'cyThrow'; TB.setAttribute('aria-label', 'Throw what you carry');
    TB.style.setProperty('--s', Math.round(98 * (document.body.classList.contains('phone') ? 1 : 1.18)) + 'px');
    TB.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 19c3-7 7-11 14-13"/><path d="M14 5.5l5 .5-1 5"/><circle cx="6" cy="18" r="2.2"/></svg><em>THROW</em>';
    const go = e => { e.preventDefault(); e.stopPropagation(); TB.classList.add('dn'); throwIt(); setTimeout(() => TB && TB.classList.remove('dn'), 150); };
    TB.addEventListener('touchstart', go, { passive: false }); TB.addEventListener('click', go);
    R.appendChild(TB); return true;
  };
  if (!mount()) { const iv = setInterval(() => { if (mount()) clearInterval(iv); }, 500); }
}
// the pick-up spots: the few carryable things nearest you get one each (moved as they move)
let slotList = null, slotT = 0, visT = 0, putSlot = null, parked = false, peerT = 0;
function syncSlots(dt) {
  const S = S0(); if (!S) return;
  if (CUR && parked && slotList) return;
  if ((slotT -= dt) > 0 && slotList) { if (CUR || slotList.some(I => I.item && (I.item.held || I.item.broken))) slotT = 0; else return; }
  slotT = 0.2; parked = !!CUR;
  const L = A.find.spots('carry.pick'); if (!L.length) { slotList = null; return; }
  slotList = L;
  const near = [];
  if (!CUR) for (const it of ITEMS.values()) { if (it.held || it.broken || it.g.visible === false) continue; const d = Math.hypot(it.x - S.pos.x, it.z - S.pos.z); if (d < 2.6 && Math.abs(it.y - (S.gy || 0)) < 2) near.push([d, it]); }
  near.sort((a, b) => a[0] - b[0]);
  L.forEach((I, i) => {
    const e = near[i], it = e && e[1];
    I.item = it || null; I.obj = it ? it.g : null; I.rec = I.rec && I.rec._cy ? I.rec : { _cy: 1 };
    if (it) { I.x = it.x; I.z = it.z; I.floorY = it.fy; I.y = it.y - it.fy + it.h * 0.5; I.yaw = 0; }
    else { I.x = 1e5; I.z = 1e5; }
  });
  const pl = A.find.spots('carry.put'); putSlot = pl[0] || null;
}
function syncPut() {
  const I = putSlot, S = S0(); if (!I || !S) return;
  if (!CUR || CUR.phase !== 'hold') { I.x = 1e5; I.z = 1e5; return; }
  const it = CUR.it; I.x = GHOST.x; I.z = GHOST.z; I.floorY = S.gy || 0; I.y = GHOST.y - (S.gy || 0) + Math.min(it.h * 0.5, 0.25); I.obj = null; I.rec = { _cy: 1 };
}
// what each spot says / does (act/carry.js registers them)
export const _spots = {
  pickLabel: c => { const it = c.spot.item; return it ? 'Pick up the ' + it.name : 'Pick up'; },
  pickSub: c => { const it = c.spot.item; if (!it) return ''; return it.hands > 1 ? 'both hands · heavy — you walk slower' : 'in one hand'; },
  pickCan: c => { const it = c.spot.item; if (!it || it.held || it.broken || CUR) return false; if (!A.G || A.G.state !== 'play') return false;
    /* [integ] the kitchen's plate / carton / bag, the wheelie bin, or your shoes in your hand (a two-hand thing) */
    try { const K = window.ZA_KB, W = window.ZA_WARD, B = window.ZA_ACT && window.ZA_ACT.buffs; if ((K && K.carry) || (B && B.has && B.has('bin')) || (it.hands > 1 && W && W.ST && W.ST.hand)) return 'My hands are full.'; } catch { }
    return true; },
  pickUse: c => { const it = c.spot.item; if (!it) return; lastCtx = c; startPickup(it, c); },
  putLabel: () => CUR ? (GHOST.ok ? 'Put down here' : 'Put down') : 'Put down',
  putSub: () => CUR ? (GHOST.ok ? `the ${CUR.it.name} · ${GHOST.on}` : GHOST.why || 'no room there') : '',
  putCan: () => { if (!CUR || CUR.phase !== 'hold') return false; return GHOST.ok ? true : (GHOST.why || 'No room there.'); },
  putUse: c => { lastCtx = c; place(null, c); },
};
// every frame (the activities' clock)
export function _frame(dt) {
  const W = A.world, G = A.G; if (!W || !G) return true;
  netInit(); wrapPup();
  if (W !== worldRef) { clearWorld(); worldRef = W; runRef = G.runId; asked = false; }
  if (!built && W.mapInfo && W.houses && A.scene) { try { dressMap(W); } catch (e) { console.error('[carry] dress', e); } }
  if (G.runId !== runRef) { runRef = G.runId; resetRun(); }
  if (pending && built && G.state === 'play') { try { applyPending(); } catch (e) { console.error('[carry] restore', e); } }
  if (online() && !isHost() && !asked && built && G.state === 'play') { asked = true; ev('cyReq', {}, NET().hostId()); }
  if (!online() && PEERS.size) { for (const [, H] of PEERS) { if (H.tmp) H.tmp.removeFromParent(); if (H.it && typeof H.it.held === 'number') { H.it.held = null; collider(H.it); } } PEERS.clear(); }
  // a friend who left with something in their hands: it's put back where it was
  if (PEERS.size && (peerT -= dt) <= 0) { peerT = 1; let ids = null; try { ids = new Set(NET().players().map(q => q.id)); } catch { } if (ids) for (const [pid, H] of [...PEERS]) if (!ids.has(pid)) { if (H.tmp) H.tmp.removeFromParent(); if (H.it) { H.it.held = null; H.it.g.visible = true; rest(H.it, H.it.x, H.it.y, H.it.z, H.it.yaw); } PEERS.delete(pid); } }
  try { stepMe(dt); } catch (e) { console.error('[carry] step', e); CUR = null; afterRelease(); }
  stepFly(dt); stepFall(dt); stepShards(dt); stepBars(dt);
  stepGhost(dt);
  syncSlots(dt); syncPut();
  // far away things aren't drawn (cheap on phones)
  if ((visT += dt) > 0.5) { visT = 0; const cam = A.camera, R2 = (LOW ? 26 : 42) ** 2, r2 = (LOW ? 13 : 22) ** 2; for (const it of ITEMS.values()) { if (it.held || it.broken || it.own) continue; const dx = it.x - cam.position.x, dz = it.z - cam.position.z; it.g.visible = dx * dx + dz * dz < (it.hands > 1 ? R2 : r2); } }   /* [integ] a mug or the keys are a dot past ~13 m (phones) / 22 m: not drawn */
  return true;
}
export const _test = { ITEMS, get CUR() { return CUR; }, GHOST, fit, startPickup, startPut, settle, shatter, BARS, PEERS, TYPES, makeMesh, SLOTS };
