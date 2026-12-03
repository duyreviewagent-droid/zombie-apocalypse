// js/act/jungle.js — [act] RIO VERDE JUNGLE: 36 campfire (light it, cook on it), 37 fishing off the dock, 38 the rope
// swing into the river, 39 the lab microscopes (clues), 59 swimming in the river and the waterfall pool.
//
// Everything is local (single player and online alike): the fire, your catch, the clues are yours. New things on the
// map (the rope-swing tree and its platform, the camp fire's flames, two microscopes, the fishing rod on the dock rail)
// are built in A.onBuild('jungle') below, with shared materials (the jungle's own bark / leaves / rope / flames).
//
// Swimming and the rope swing need the move keys while you're "posed" (core.js gets you up when you move): while you're
// in the water or on the rope this module takes W A S D / the arrows / the touch stick for itself (a capture key
// listener and a getter on G.stick) and steers the swimmer with them. Nothing else is touched.
import { aimBone, addTurn, clamp, lerp, wrapPi, dampAngle } from '../soldier.js';
import { ITEMS } from '../loot.js';   // [all] item names for the loot toasts

// ------------------------------------------------------------------------------------------------ the map's facts
const RX = z => -25 + 22 * Math.sin((z + 95) * 0.022);      // the river's centre line (js/maps/jungle.js RIVER_X)
const WATER_Y = -0.55;                                       // the river / pool surface
const POOL = { x: -25, z: -92 };                             // the plunge pool under the waterfall
const poolD = (x, z) => Math.hypot(x - POOL.x, (z - POOL.z) * 1.25);
const inRiver = (x, z, m = 4.3) => z > -88 && z < 90 && Math.abs(x - RX(z)) < m;
const inPool = (x, z, m = 6.3) => poolD(x, z) < m;
const inWater = (x, z) => inRiver(x, z) || inPool(x, z);
// the rope swing: a branch over the east bank at z 72 (12 m downstream of the south rope bridge)
const ROPE = { pv: { x: -32.75, y: 8.2, z: 72 }, L: 6.4, plat: { x: -28.3, z: 72, y: 1.6 }, foot: { x: -26.75, z: 72 }, tree: { x: -24.4, z: 73.4 } };
ROPE.th0 = Math.asin((ROPE.plat.x - ROPE.pv.x) / ROPE.L);   // 44°: tied back to the platform
const FIRES = { beach: { x: 56, z: 93, lit: true }, camp: { x: -68, z: -36 } };
// lab microscopes: the camp's lab hut (on a folding table by the bench) and the cave lab (between the two benches)
const SCOPES = {
  hut: { x: -62.35, z: -42.63, yaw: 0.1, y0: 0, table: 0.75, face: 0.1 + Math.PI, name: 'the lab hut' },
  cave: { x: 97.5, z: -138.55, yaw: 0, y0: 0.12, table: 0.82, face: Math.PI, name: 'the cave lab' },
};
const DOCK = { x: 38.7, z: 124, y: 0.55 };                    // fishing over the dock's west rail, facing the open sea

// ------------------------------------------------------------------------------------------------ per-run state
const ST = { fish: [], campLit: false, clues: new Set(), serum: false, bestSwing: 0 };
const FISH = [
  { id: 'snapper', name: 'Red snapper', w: 4, food: 30, icon: '🐟', kg: [0.8, 2.4] },
  { id: 'mackerel', name: 'Mackerel', w: 5, food: 22, icon: '🐟', kg: [0.4, 1.2] },
  { id: 'grouper', name: 'Grouper', w: 1.2, food: 46, icon: '🐠', kg: [3, 7], big: true },
  { id: 'puffer', name: 'Pufferfish', w: 1.2, junk: 'puffer', icon: '🐡' },
  { id: 'boot', name: 'An old rubber boot', w: 1, junk: 'boot', icon: '🥾' },
  { id: 'pouch', name: 'A dry bag from the boat', w: 0.6, junk: 'pouch', icon: '🎒' },
];

// ------------------------------------------------------------------------------------------------ input while swimming / swinging
// (core.js: moving gets you out of a pose. In the water the move keys steer you instead.)
const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
const INP = { on: false, keys: new Set(), raw: null, hooked: false, burst: false };
function hookInput(G) {
  if (INP.hooked || !G) return; INP.hooked = true;
  addEventListener('keydown', e => {
    if (!INP.on || (window.ZA_ACT && ZA_ACT.minigameOpen)) return;
    if (MOVE_KEYS.has(e.code)) { INP.keys.add(e.code); e.stopImmediatePropagation(); e.preventDefault(); }
    else if (e.code === 'Space') { if (!e.repeat) INP.burst = true; e.stopImmediatePropagation(); e.preventDefault(); }
  }, true);
  addEventListener('keyup', e => { if (MOVE_KEYS.has(e.code)) INP.keys.delete(e.code); }, true);
  addEventListener('blur', () => INP.keys.clear());
  // the touch stick: main.js reads G.stick to walk; while we're swimming it reads null and we read the real one
  try { let raw = G.stick; Object.defineProperty(G, 'stick', { configurable: true, enumerable: true, get() { return INP.on ? null : raw; }, set(v) { raw = v; } }); INP.raw = () => raw; } catch { INP.raw = () => null; }
}
function takeInput(on) {
  INP.on = on; INP.burst = false;
  const keys = window.ZA && ZA.keys;
  if (on) { INP.keys.clear(); if (keys) for (const k of [...keys]) if (MOVE_KEYS.has(k) || k === 'Space') { keys.delete(k); if (k !== 'Space') INP.keys.add(k); } }
  else INP.keys.clear();
}
// the steering input: { x, y } (−1..1), or null
function steer() {
  let x = 0, y = 0; const k = INP.keys;
  if (k.has('KeyW') || k.has('ArrowUp')) y += 1; if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
  if (k.has('KeyA') || k.has('ArrowLeft')) x -= 1; if (k.has('KeyD') || k.has('ArrowRight')) x += 1;
  if (!x && !y && INP.raw) { const s = INP.raw(); if (s && s.m > 0.12) { x = s.x; y = s.y; } }
  return x || y ? { x, y, m: Math.min(1, Math.hypot(x, y)) } : null;
}

export default function setup(A) {
  const { THREE } = A;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const UPV = V(0, 1, 0);
  const ZA = () => window.ZA || {};
  const fx = () => ZA().fx;
  const gY = (x, z, y = 0) => { const W = A.world; return W && W.groundY ? W.groundY(x, z, y) : 0; };
  const splashFx = (x, z, big = 1) => { const f = fx(); if (!f) return; const p = V(x, WATER_Y + 0.02, z); f.dust(p, Math.round(4 + 4 * big), [0.78, 0.84, 0.84], 0.32 * big); if (f.sparks && big > 1) for (let i = 0; i < 2; i++) f.dust(V(x + (Math.random() - 0.5) * 0.8, WATER_Y + 0.1, z + (Math.random() - 0.5) * 0.8), 3, [0.7, 0.76, 0.76], 0.25); };
  let M3 = null;   // the dynamic bits built with the map: { rope, rod, line, bob, fire }

  // ================================================================================================ BUILD (Rio Verde)
  A.onBuild('jungle', (K) => {
    const MAT = K.MAT, W = K.W, mat4 = K.mat4, I4 = new THREE.Matrix4();
    const bark = MAT.jBark || MAT.bark, leafA = MAT.jLeaf || MAT.leaves, leafB = MAT.jLeaf2 || leafA, ropeM = MAT.jRope || MAT.darkWood, poleM = MAT.jPole || MAT.darkWood;
    const black = MAT.black || MAT.darkMetal, chrome = MAT.chrome || MAT.metal, white = MAT.white || MAT.porcelain || MAT.metal;
    // a tapered limb between two points (bark texture wrapped round it, tiled along it)
    const limb = (a, b, r0, r1, seg = 10, bend = 0) => {
      const d = b.clone().sub(a), L = d.length(), g = new THREE.CylinderGeometry(r1, r0, L, seg, 6, true);
      const p = g.attributes.position, uv = g.attributes.uv;
      for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = y / L + 0.5, ang = Math.atan2(p.getZ(i), p.getX(i)); const n = 1 + 0.07 * Math.sin(ang * 3 + y * 1.7) + 0.05 * Math.sin(ang * 7 - y * 3.1); p.setX(i, p.getX(i) * n + bend * Math.sin(k * Math.PI)); p.setZ(i, p.getZ(i) * n); uv.setXY(i, uv.getX(i) * 2, k * L / 2.2); }
      g.translate(0, L / 2, 0); g.computeVertexNormals();
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UPV, d.normalize())); g.translate(a.x, a.y, a.z);
      return g;
    };
    const clumpG = (() => { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let q = 0; q < p.count; q++) { const x = p.getX(q), y = p.getY(q), z = p.getZ(q), n = 1 + 0.22 * Math.sin(x * 5 + y * 3) * Math.cos(z * 4 - y * 2); p.setXYZ(q, x * n, y * n * 0.7, z * n); } g.computeVertexNormals(); return g; })();
    const clump = (x, y, z, s, m = leafA) => K.xadd(clumpG, m, mat4(x, y, z, x * 1.3 + z, s, s, s), true);

    // ---------------------------------------------------------------- 38 · THE ROPE SWING: a riverside tree, a branch
    // out over the deep water, a rope with a stick to hold, a plank platform on posts with a ladder up the bank side
    {
      const T = ROPE.tree, g0 = gY(T.x, T.z);
      K.xadd(limb(V(T.x, g0 - 0.6, T.z), V(T.x - 0.5, g0 + 11.5, T.z + 0.2), 0.7, 0.34, 14), bark, I4);   // the trunk
      for (let i = 0; i < 4; i++) { const a = i * 1.7 + 0.4; K.xadd(limb(V(T.x + Math.cos(a) * 0.3, g0 + 0.9, T.z + Math.sin(a) * 0.3), V(T.x + Math.cos(a) * 1.5, g0 - 0.25, T.z + Math.sin(a) * 1.5), 0.24, 0.08, 7), bark, I4); }   // roots
      K.xadd(limb(V(T.x - 0.4, 7.7, T.z), V(-30.4, 8.5, 72.5), 0.36, 0.22, 10, 0.25), bark, I4);   // the swing branch, out over the water
      K.xadd(limb(V(-30.4, 8.5, 72.5), V(-34.0, 8.25, 71.8), 0.22, 0.1, 8), bark, I4);
      K.xadd(limb(V(T.x - 0.35, 9.6, T.z), V(T.x + 3.2, 12.4, T.z + 2.4), 0.26, 0.1, 8), bark, I4);
      K.xadd(limb(V(T.x - 0.45, 10.6, T.z), V(T.x - 2.6, 13.2, T.z - 2.8), 0.22, 0.09, 8), bark, I4);
      for (const [x, y, z, s, m] of [[T.x - 0.5, 12.6, T.z, 3.2, leafA], [T.x + 2.8, 12.8, T.z + 2.2, 2.4, leafB], [T.x - 2.4, 13.4, T.z - 2.6, 2.3, leafA], [T.x + 1.2, 13.9, T.z - 1.2, 2.0, leafB], [-34.4, 8.9, 71.6, 1.3, leafB], [-32.2, 9.3, 72.9, 1.1, leafA]]) clump(x, y, z, s, m);
      K.solid(T.x, T.z, 0.6, 0.6, 0, g0 + 11, 'wood', g0 - 1);
      // a wrap of rope round the branch where the swing hangs
      K.xadd(new THREE.TorusGeometry(0.2, 0.035, 6, 12), ropeM, mat4(ROPE.pv.x, ROPE.pv.y + 0.1, ROPE.pv.z, Math.PI / 2, 1, 1, 1), false);
      // the platform: planks on four log posts, solid underneath (Space climbs it), a ladder on the bank side
      const P = ROPE.plat, py = P.y;
      K.deck(P.x, P.z, 0.72, 0.72, 0, py, { solid: true, climb: true, draw: false, surf: 'wood' });
      for (let i = 0; i < 6; i++) K.box(P.x - 0.65 + i * 0.26, py - 0.09, P.z, 0.12, py, 0.74, 0.02 * Math.sin(i * 7), i % 2 ? 'plank' : 'darkWood');
      K.box(P.x, py - 0.24, P.z - 0.62, 0.74, py - 0.1, 0.06, 0, 'darkWood'); K.box(P.x, py - 0.24, P.z + 0.62, 0.74, py - 0.1, 0.06, 0, 'darkWood');
      for (const [dx, dz] of [[-0.62, -0.62], [0.62, -0.62], [-0.62, 0.62], [0.62, 0.62]]) { const x = P.x + dx, z = P.z + dz, y = gY(x, z); K.xadd(limb(V(x, y - 0.3, z), V(x, py + (dx > 0 ? 0.9 : 0.05), z), 0.09, 0.08, 7), poleM, I4); }
      K.wbeam([P.x + 0.62, py + 0.9, P.z - 0.62], [P.x + 0.62, py + 0.9, P.z + 0.62], 0.05, 0.05, poleM);   // a hand rail on the ladder side
      for (const dz of [-0.24, 0.24]) K.wbeam([P.x + 1.05, gY(P.x + 1.05, P.z) - 0.05, P.z + dz], [P.x + 0.74, py + 0.05, P.z + dz], 0.05, 0.05, poleM);   // the ladder
      for (let i = 1; i < 6; i++) { const k = i / 6, x = lerp(P.x + 1.05, P.x + 0.74, k), y = lerp(gY(P.x + 1.05, P.z), py, k); K.wbeam([x, y, P.z - 0.26], [x, y, P.z + 0.26], 0.04, 0.04, poleM, false); }
      K.paint(P.x + 1.2, P.z, 1.6, 'mud', 0.6);
      // the swinging part: the rope and its stick (one small group that moves)
      const grp = new THREE.Group(); grp.position.set(ROPE.pv.x, ROPE.pv.y, ROPE.pv.z);
      const rg = new THREE.CylinderGeometry(0.022, 0.022, 1, 6, 1).translate(0, -0.5, 0), rope = new THREE.Mesh(rg, ropeM); rope.scale.y = ROPE.L + 0.25; rope.castShadow = true; grp.add(rope);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.52, 7).rotateX(Math.PI / 2), poleM); stick.position.y = -ROPE.L; stick.castShadow = true; grp.add(stick);
      const knot = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), ropeM); knot.position.y = -ROPE.L + 0.08; grp.add(knot);
      // (rotation.z = φ swings the stick to x = pv.x + L·sin φ: +φ is the bank side, where the platform is)
      grp.rotation.z = ROPE.th0;
      K.level.add(grp);
      const R = { grp, th: ROPE.th0, w: 0, held: false, free: 0 };
      // when nobody holds it, it swings out and back (damped), and the tag line pulls it home to the platform
      W.anims.push(dt => {
        if (!R.held) {
          R.free += dt;
          const a = -(9.81 / ROPE.L) * Math.sin(R.th) - 0.35 * R.w; R.w += a * dt; R.th += R.w * dt;
          if (R.free > 2.5) { R.th = lerp(R.th, ROPE.th0, Math.min(1, dt * 0.8)); R.w *= 1 - Math.min(1, dt * 2); }
        }
        grp.rotation.z = R.th;
      });
      M3 = { ...(M3 || {}), rope: R };
    }

    // ---------------------------------------------------------------- 36 · THE CAMP FIRE (Halvorsen camp): the cold pit gets
    // embers, flames, smoke, the fire light and a hurt zone when you light it (all off until then)
    {
      const F = FIRES.camp, grp = new THREE.Group(); grp.position.set(F.x, 0.02, F.z); grp.visible = false;
      if (MAT.jEmber) { const e = new THREE.Mesh(new THREE.CircleGeometry(0.55, 16).rotateX(-Math.PI / 2), MAT.jEmber); e.position.y = 0.02; grp.add(e); }
      const fl = [];
      if (MAT.jFlame) for (let i = 0; i < 3; i++) { const q = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 1.1).translate(0, 0.55, 0), MAT.jFlame); q.rotation.y = i / 3 * Math.PI; q.renderOrder = 4; grp.add(q); fl.push(q); }
      K.level.add(grp);
      const emF = K.emitter({ x: F.x, y: 0.15, z: F.z, kind: 'fire', rate: 5, t: 0, light: true }), emS = K.emitter({ x: F.x, y: 0.8, z: F.z, kind: 'smoke', rate: 1.2, t: 0 });
      emF.off = emS.off = true;
      const hz = K.hazard(F.x, F.z, 0.6, 'fire', 8); hz.off = true;
      const C = { grp, emF, emS, hz, k: 0, want: 0 };
      W.anims.push((dt, t) => {
        C.k = clamp(C.k + (C.want - C.k) * Math.min(1, dt * 0.9), 0, 1);
        grp.visible = C.k > 0.02;
        if (grp.visible) { const s = C.k * (1 + Math.sin(t * 13) * 0.06 + Math.sin(t * 7.3) * 0.08); grp.scale.set(0.4 + 0.6 * C.k, s, 0.4 + 0.6 * C.k); grp.rotation.y = t * 0.4; }
      });
      M3 = { ...(M3 || {}), fire: C };
      // the logs round both fires are seats (common.js "sit" uses world.furn benches)
      const seats = (x, z, yaw, fx0, fz0) => { const a = yaw + Math.PI / 2, ax = Math.cos(a), az = -Math.sin(a); for (const o of [-0.42, 0.42]) { const sx = x + ax * o, sz = z + az * o; W.furnRec && W.furnRec('bench', sx, sz, 0.44, Math.atan2(fx0 - sx, fz0 - sz)); } };
      for (const [x, z, yaw] of [[53.6, 93.4, 0.2], [58.4, 92.6, -0.3], [56.2, 95.6, Math.PI / 2]]) seats(x, z, yaw, FIRES.beach.x, FIRES.beach.z);
      for (const [x, z, yaw] of [[-70.4, -36, 0], [-68, -33.6, Math.PI / 2 + 0.1]]) seats(x, z, yaw, F.x, F.z);
    }

    // ---------------------------------------------------------------- 39 · MICROSCOPES: a proper compound microscope on a
    // folding field table in each lab (black stand, chrome tube and objectives, focus knobs, a slide on the stage)
    {
      const bx = new THREE.BoxGeometry(1, 1, 1), cy = new THREE.CylinderGeometry(1, 1, 1, 14);
      const slideM = new THREE.MeshStandardMaterial({ color: 0xd8eef0, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.75 });
      for (const S of Object.values(SCOPES)) {
        const c = Math.cos(S.yaw), s = Math.sin(S.yaw), Q = (lx, lz) => [S.x + lx * c + lz * s, S.z - lx * s + lz * c];
        const y0 = S.y0, ty = y0 + S.table;
        // the table: a laminate top on folding legs
        K.box(S.x, ty - 0.03, S.z, 0.46, ty, 0.31, S.yaw, f => f === 'top' ? 'darkWood' : 'metal');
        for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const [a, b] = Q(sx * 0.4, sz * 0.25); K.wbeam([a, y0, b], [a, ty - 0.03, b], 0.025, 0.025, MAT.metal, false); }
        { const [a0, b0] = Q(-0.4, 0), [a1, b1] = Q(0.4, 0); K.wbeam([a0, y0 + 0.2, b0], [a1, y0 + 0.2, b1], 0.02, 0.02, MAT.metal, false); }
        K.solid(S.x, S.z, 0.46, 0.31, S.yaw, ty, 'wood', y0, { vault: true });
        // the microscope (the eyepiece toward the user: local −z is the user's side here, so the arm is at +z)
        const at = (lx, ly, lz) => { const [a, b] = Q(lx, lz); return [a, ty + ly, b]; };
        const X = (geo, m, lx, ly, lz, sx, sy, sz, rx = 0, rz = 0, sh = true) => { const [a, y, b] = at(lx, ly, lz); K.xadd(geo, m, mat4(a, y, b, S.yaw, sx, sy, sz, rx, rz), sh); };
        X(bx, black, 0, 0.018, 0.02, 0.15, 0.036, 0.2);              // the base
        X(bx, black, 0, 0.17, 0.085, 0.045, 0.29, 0.05, -0.18);      // the arm (leaning back)
        X(bx, black, 0, 0.13, -0.01, 0.13, 0.012, 0.12);             // the stage
        X(bx, slideM, 0, 0.138, -0.01, 0.075, 0.003, 0.026, 0, 0, false);   // a glass slide on it
        X(bx, chrome, 0.045, 0.142, -0.01, 0.02, 0.008, 0.06, 0, 0, false); X(bx, chrome, -0.045, 0.142, -0.01, 0.02, 0.008, 0.06, 0, 0, false);   // stage clips
        X(cy, chrome, 0, 0.065, -0.01, 0.018, 0.05, 0.018);           // the lamp under the stage
        X(cy, black, 0, 0.27, -0.015, 0.032, 0.05, 0.032);            // the nosepiece turret
        for (let i = 0; i < 3; i++) { const a = i * 2.1 - 1; X(cy, chrome, Math.sin(a) * 0.022, 0.215, -0.015 + Math.cos(a) * 0.022, 0.009, 0.06, 0.009, 0, 0, false); }
        X(cy, black, 0, 0.33, -0.035, 0.022, 0.13, 0.022, 0.42);      // the tube, angled toward you
        X(cy, chrome, 0, 0.395, -0.065, 0.016, 0.06, 0.016, 0.42, 0, false);   // the eyepiece
        for (const sd of [-1, 1]) { X(cy, chrome, sd * 0.04, 0.12, 0.085, 0.03, 0.02, 0.03, 0, Math.PI / 2, false); X(cy, black, sd * 0.05, 0.12, 0.085, 0.018, 0.02, 0.018, 0, Math.PI / 2, false); }   // coarse / fine focus
        // a slide box beside it and a notebook
        X(bx, MAT.darkWood || black, 0.29, 0.03, 0.05, 0.07, 0.06, 0.11);
        X(bx, white, -0.27, 0.006, -0.05, 0.1, 0.012, 0.14, 0, 0, false);
      }
    }

    // ---------------------------------------------------------------- 37 · THE FISHING ROD: leaning on the dock rail by a
    // bait bucket; while you fish it's in your hands, the line runs from its tip to a red-and-white float
    {
      const rod = new THREE.Group();
      const blankM = new THREE.MeshStandardMaterial({ color: 0x1c1f22, roughness: 0.35, metalness: 0.4 });
      const corkM = new THREE.MeshStandardMaterial({ color: 0xa8804c, roughness: 0.95 });
      const blank = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.011, 2.0, 6).translate(0, 1.18, 0), blankM); rod.add(blank);
      const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.015, 0.36, 8).translate(0, 0.0, 0), corkM); rod.add(cork);
      const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.038, 0.038, 0.035, 12).rotateZ(Math.PI / 2).translate(0, 0.14, -0.05), MAT.chrome || MAT.metal); rod.add(reel);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.05, 0.02).translate(0, 0.14, -0.022), MAT.chrome || MAT.metal); rod.add(foot);
      for (const y of [0.5, 0.95, 1.4, 1.85]) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.009, 0.0025, 4, 8).translate(0, y, -0.018), MAT.chrome || MAT.metal); rod.add(ring); }
      rod.traverse(o => { if (o.isMesh) o.castShadow = true; });
      K.level.add(rod);
      const lineG = new THREE.BufferGeometry(); lineG.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(20 * 3), 3));
      const line = new THREE.Line(lineG, new THREE.LineBasicMaterial({ color: 0xe8e8e0, transparent: true, opacity: 0.7 })); line.frustumCulled = false; line.visible = false; K.level.add(line);
      const bob = new THREE.Group();
      bob.add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd81e14, roughness: 0.4 })));
      bob.add(new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 6, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xf2f0e8, roughness: 0.4 })));
      bob.visible = false; K.level.add(bob);
      // its bait bucket on the dock, and where it rests
      K.xadd(new THREE.CylinderGeometry(0.15, 0.12, 0.3, 12, 1, true).translate(0, 0.15, 0), MAT.bluePaint || MAT.metal, mat4(DOCK.x + 0.15, DOCK.y, DOCK.z + 1.35, 0), true);
      const restP = V(DOCK.x - 0.12, DOCK.y + 0.02, DOCK.z + 1.0), restD = V(0.08, 1, 0.55).normalize();
      const rest = () => { rod.position.copy(restP); rod.quaternion.setFromUnitVectors(UPV, restD); rod.visible = true; line.visible = false; bob.visible = false; };
      rest();
      M3 = { ...(M3 || {}), rod, line, bob, restRod: rest };
    }
    // what you cook on: a green stick skewer with your fish on it, or the can held in the embers on a stick
    {
      const cook = new THREE.Group(); cook.visible = false;
      cook.add(new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.012, 0.75, 5).translate(0, 0.375, 0), MAT.jPole || MAT.darkWood));
      const fishM = new THREE.MeshStandardMaterial({ color: 0x8a8f86, roughness: 0.35, metalness: 0.35 });
      const fish = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 6).scale(0.75, 3.4, 1.3).translate(0, 0.6, 0), fishM); cook.add(fish);
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.08, 4).scale(0.3, 1, 1).translate(0, 0.43, 0).rotateZ(0), fishM); tail.rotation.x = Math.PI; tail.position.y = 0.86; cook.add(tail);
      const can = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.11, 12).translate(0, 0.72, 0), MAT.chrome || MAT.metal); cook.add(can);
      cook.traverse(o => { if (o.isMesh) o.castShadow = true; });
      K.level.add(cook);
      M3 = { ...(M3 || {}), cook: { g: cook, fish, tail, can, fishM } };
    }
  });

  // ================================================================================================ POSES
  const v1 = V(), v2 = V(), v3 = V(), v4 = V(), qq = new THREE.Quaternion(), eu = new THREE.Euler();
  const axes = yaw => ({ F: V(Math.sin(yaw), 0, Math.cos(yaw)), L: V(Math.cos(yaw), 0, -Math.sin(yaw)) });

  // ---- SWIM: face down in the water, head up, breaststroke arms, frog-kick legs. opt.sw: the swimmer's state
  A.registerPose('swim', {
    enter: 0.9, exit: 1.0,
    start(Z) { const S = Z.S; S.B.Hips.getWorldPosition(v1); Z.hip0 = Math.max(0.7, v1.y - S.pivot.position.y); },
    apply(S, e, Z) {
      const sw = Z.opt.sw; Z.yaw = sw.yaw;
      const yaw = S.yaw, { F, L } = axes(yaw);
      const tilt = 1.18 * e, bob = Math.sin(sw.t * 2.1) * 0.025 + Math.sin(sw.ph) * 0.03;
      eu.set(tilt, yaw, 0, 'YXZ'); S.pivot.quaternion.setFromEuler(eu);
      // where the feet (the pivot) go: in the water the hips sit just under the surface; on the way in / out, the ground
      const gy = Z.phase === 'out' ? gY(Z.stand.x, Z.stand.z) : Z.opt.fromY;
      v1.set(0, Z.hip0, 0).applyQuaternion(S.pivot.quaternion);
      const hx = S.pos.x, hz = S.pos.z, hy = sw.wy - 0.13 + bob;
      v2.set(hx - v1.x, hy - v1.y, hz - v1.z);   // swimming
      v3.set(S.pos.x, gy, S.pos.z);               // standing
      S.pivot.position.lerpVectors(v3, v2, e); S.pivot.updateMatrixWorld(true);
      S.pos.gy = 6;   // (main.js pushes you out of the river's "deep water" walls after this: they're for walkers, not swimmers)
      // the head up out of the water, looking where you swim
      addTurn(S.B.Spine2 || S.B.Spine1, L, -0.22 * e); addTurn(S.B.Neck, L, -0.55 * e); addTurn(S.B.Head, L, -0.35 * e);
      // breaststroke: out-sweep, in-sweep under the chest, glide forward
      const c = ((sw.ph % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2);
      let fx, lx, dy;
      if (c < 0.38) { const k = c / 0.38; fx = lerp(0.62, 0.34, k); lx = lerp(0.04, 0.42, k); dy = lerp(-0.05, -0.12, k); }
      else if (c < 0.58) { const k = (c - 0.38) / 0.2; fx = lerp(0.34, 0.12, k); lx = lerp(0.42, 0.1, k); dy = lerp(-0.12, -0.2, k); }
      else { const k = (c - 0.58) / 0.42, kk = k * k * (3 - 2 * k); fx = lerp(0.12, 0.62, kk); lx = lerp(0.1, 0.04, kk); dy = lerp(-0.2, -0.05, kk); }
      for (const sd of [1, -1]) {
        S.B[sd > 0 ? 'RightArm' : 'LeftArm'].getWorldPosition(v4);
        v1.copy(v4).addScaledVector(F, fx).addScaledVector(L, -sd * lx).addScaledVector(UPV, dy);
        v1.y = Math.min(v1.y, sw.wy - 0.04);
        v2.subVectors(v1, v4); v2.y *= 0.4; v2.normalize();
        v3.crossVectors(v2, UPV).normalize().multiplyScalar(sd);
        S.reach(sd, { p: v1, f: v2, s: v3, curl: 0.12, blend: true }, e * 0.95);
      }
      // frog kick: knees draw up during the glide's end, snap back straight as the arms finish
      const kick = c < 0.5 ? Math.sin(c / 0.5 * Math.PI) : 0;
      v4.set(0, -1, 0).applyQuaternion(S.pivot.quaternion);            // the body's "down" (toward the feet)
      v3.set(0, 0, 1).applyQuaternion(S.pivot.quaternion);             // the belly side
      for (const sd of [1, -1]) {
        const N = sd > 0 ? 'Right' : 'Left', th = S.B[N + 'UpLeg'], kn = S.B[N + 'Leg'], ft = S.B[N + 'Foot'];
        v1.copy(v4).addScaledVector(L, -sd * (0.08 + 0.3 * kick)).addScaledVector(v3, 0.3 * kick).normalize(); aimBone(th, kn, v1, e, true);
        v2.copy(v4).addScaledVector(v3, -1.1 * kick).addScaledVector(L, -sd * 0.1 * kick).normalize(); aimBone(kn, ft, v2, e, true);
      }
    },
  });

  // ---- ROPE: hands on the stick, the body hanging along the rope, knees tucked; then flying, then into the water
  A.registerPose('rope', {
    enter: 0.7, exit: 0.6,
    apply(S, e, Z) {
      const R = Z.opt.rs, yaw = S.yaw, { F, L } = axes(yaw);
      const flying = R.ph === 'swing' || R.ph === 'fly' || R.ph === 'done';
      eu.set(R.pitch, yaw, 0, 'YXZ'); S.pivot.quaternion.setFromEuler(eu);
      if (flying) S.pivot.position.copy(R.feet);
      else S.pivot.position.set(S.pos.x, lerp(R.gy0, ROPE.plat.y, Math.min(1, e * 1.4)), S.pos.z);
      S.pivot.updateMatrixWorld(true);
      S.pos.gy = 6;   // (no wall pushes on the rope: the platform's block, the river's deep-water walls)
      const we = flying ? 1 : e;
      if (R.ph !== 'fly' || R.flyT < 0.18) {
        for (const sd of [1, -1]) {
          v1.copy(R.grip).addScaledVector(F, 0).addScaledVector(L, -sd * 0.1);
          v2.set(0, 1, 0).addScaledVector(F, 0.15).normalize(); v3.copy(L).multiplyScalar(-sd);
          S.reach(sd, { p: v1, f: v2, s: v3, curl: 1, blend: true }, we);
        }
      } else {   // let go: arms up and out (a whoop), then the splash
        for (const sd of [1, -1]) { S.B.Head.getWorldPosition(v1); v1.addScaledVector(UPV, 0.35).addScaledVector(L, -sd * 0.45).addScaledVector(F, 0.1); v2.set(0, 1, 0).addScaledVector(L, -sd * 0.5).normalize(); v3.copy(L).multiplyScalar(-sd); S.reach(sd, { p: v1, f: v2, s: v3, curl: 0.4, blend: true }, 1); }
      }
      if (flying) { const k = R.ph === 'fly' ? 0.5 : 0.9; for (const N of ['Left', 'Right']) { addTurn(S.B[N + 'UpLeg'], L, -0.75 * k); addTurn(S.B[N + 'Leg'], L, 1.0 * k); } }
    },
  });

  // ================================================================================================ helpers
  const nearestBank = (x, z) => {
    const W = A.world, ok = (qx, qz) => (!W.walkable || W.walkable(qx, qz)) && gY(qx, qz) > -0.35;
    if (inPool(x, z, 7.5)) { const a = Math.atan2(z - POOL.z, x - POOL.x); for (let k = 0; k < 24; k++) for (const s of [1, -1]) { const aa = a + s * k * 0.13; for (const d of [9.6, 10.2, 11]) { const qx = POOL.x + Math.cos(aa) * d, qz = POOL.z + Math.sin(aa) * d / 1.25; if (ok(qx, qz)) return { x: qx, z: qz }; } } }
    const cx = RX(z), sd = x >= cx ? 1 : -1;
    for (const side of [sd, -sd]) for (let dz = 0; dz < 14; dz += 0.7) for (const zz of [z + dz, z - dz]) for (const d of [7.1, 7.5, 8.0, 8.6]) { const qx = RX(zz) + side * d; if (ok(qx, zz)) return { x: qx, z: zz }; }
    return { x: cx + sd * 7.6, z };
  };

  // ================================================================================================ 59 · SWIMMING
  function startSwim(ctx, x, z, fromY, opt = {}) {
    hookInput(ctx.G);
    const S = ctx.S, yaw0 = opt.yaw ?? S.yaw;
    if (!inWater(x, z) && inRiver(x, z, 7.5)) x = RX(z) + clamp(x - RX(z), -4.1, 4.1);   // [act-i] came down in the shallows: swim from the deep water next to it (never stood in the river)
    const sw = { x, z, yaw: yaw0, ph: 0, t: 0, spd: 0, wy: WATER_Y, push: 0, strokeT: 0, cold: 0 };
    const piv = { x, z }, stand = { x: S.pos.x, z: S.pos.z };
    let bankT = 0;
    const bankNow = () => { bankT = 0.3; const b = nearestBank(piv.x, piv.z); stand.x = b.x; stand.z = b.z; return b; };
    bankNow();
    const h = ctx.pose('swim', {
      at: { x, z, y: 0.3, yaw: yaw0, floorY: WATER_Y }, pivot: piv, stand, sw, fromY, keepOnHit: false,
      enter: opt.enter ?? 0.9,
      prompt: () => ({ label: 'Climb out', sub: ctx.touch ? 'stick to swim · look to steer' : 'W A S D to swim · Shift faster · Space a big stroke', go: () => { bankNow(); h.leave('use'); } }),
      update(dt, H) {
        sw.t += dt;
        if (H.phase === 'out') return;
        const G = ctx.G, inp = steer(), keys = (window.ZA && ZA.keys) || new Set();
        const fast = (keys.has('ShiftLeft') || keys.has('ShiftRight') || (INP.raw && INP.raw() && INP.raw().m > 0.93)) && G.stam > 5;
        let want = 0;
        if (inp && H.phase !== 'in') { const dir = (G.camYaw || 0) + Math.atan2(-inp.x, inp.y); sw.yaw = dampAngle(sw.yaw, dir, 3.2, dt); want = (fast ? 2.1 : 1.35) * inp.m; }
        if (INP.burst) { INP.burst = false; if (G.stam > 12) { sw.spd = Math.max(sw.spd, 2.6); G.stam -= 12; ctx.sound('act/j_stroke', piv, { n: 3, gain: 1, ref: 3 }); ctx.noise(piv, 7); } }
        sw.spd = lerp(sw.spd, want, Math.min(1, dt * (want > sw.spd ? 1.6 : 0.9)));
        // the stroke cycle runs with the speed (a slow sculling tread when you're still)
        const rate = 1.3 + sw.spd * 2.0; const before = sw.ph; sw.ph += dt * rate;
        if (Math.floor(before / (Math.PI * 2) + 0.4) !== Math.floor(sw.ph / (Math.PI * 2) + 0.4) && sw.spd > 0.4) { ctx.sound('act/j_stroke', piv, { n: 3, gain: 0.55 + sw.spd * 0.2, ref: 2.5 }); ctx.noise(piv, 4 + sw.spd * 2); }
        // move: along your heading, with the river's current; never out of the deep water (push into the bank: climb out)
        const cur = inRiver(piv.x, piv.z) ? 0.16 : 0;
        const nx = piv.x + Math.sin(sw.yaw) * sw.spd * dt, nz = piv.z + Math.cos(sw.yaw) * sw.spd * dt + cur * dt;
        // at the edge: slide along the bank (and round the river's bends); swimming straight AT the bank climbs out
        const pool = inPool(piv.x, piv.z), ox = pool ? piv.x - POOL.x : piv.x - RX(piv.z), oz = pool ? (piv.z - POOL.z) * 1.25 : 0, ol = Math.hypot(ox, oz) || 1;
        const outward = (Math.sin(sw.yaw) * ox + Math.cos(sw.yaw) * oz) / ol, step = Math.hypot(nx - piv.x, nz - piv.z);
        const tries = [[nx, nz], [nx - ox / ol * step, nz - oz / ol * step], [nx, piv.z], [piv.x, nz]];
        const ok = tries.find(([qx, qz]) => inWater(qx, qz));
        if (ok) { piv.x = ok[0]; piv.z = ok[1]; }
        if (!ok || ok !== tries[0]) { if (outward > 0.55 && inp) sw.push += dt; } else sw.push = 0;
        if (!inp || outward < 0.3) sw.push = Math.max(0, sw.push - dt * 2);
        if (sw.push > 0.45 && inp) { bankNow(); ctx.sound('act/j_slosh', piv, { gain: 0.8 }); h.leave('bank'); return; }
        // tiring: hard swimming eats stamina (main.js gives some back while you're "still")
        if (sw.spd > 0.3) G.stam = Math.max(0, G.stam - dt * (fast ? 26 : 12));
        if (G.stam <= 1 && sw.spd > 1.2) sw.spd = 1.2;
        // the water washes the blood off you
        if ((G.bloody || 0) > 0) G.bloody = Math.max(0, G.bloody - dt * 0.2);
        if ((bankT -= dt) <= 0) bankNow();
      },
      onLeave(why) { takeInput(false); ctx.sound('act/j_slosh', ctx.S.pos, { gain: 0.7, delay: 0.1 }); if (why === 'hurt') ctx.think('Out of the water — fast!', 2); },
    });
    if (!h) { takeInput(false); return null; }
    takeInput(true);   // (after the pose: ending the rope pose lets go of the input)
    ctx.sound(opt.splash || 'act/j_plop', V(x, WATER_Y, z), opt.splash ? { gain: 1, ref: 6 } : { n: 2, gain: 0.9, ref: 3 });
    splashFx(x, z, opt.splash ? 1.6 : 0.7);
    ctx.noise(V(x, 0, z), opt.splash ? 14 : 6);
    // end the input grab when the pose is gone for any reason (a new run, death, a cut)
    ctx.tick(() => { if (h.on) return true; takeInput(false); return false; });
    return h;
  }
  // the places you can slip into the water from the bank (each one well away from everything else)
  A.registerSpot({
    id: 'jungle.swim', map: 'jungle', radius: 1.5,
    where: () => {
      const pts = [], add = (x, z, yaw, pool = false) => { const f = A.findFree(x, z, 1.2, 2.5); if (f) pts.push({ x: f.x, z: f.z, y: 0.2, yaw, floorY: gY(f.x, f.z), pool }); };
      const bank = (z, side) => { for (const d of [7.2, 7.6, 8.0]) { const x = RX(z) + side * d; const W = A.world; if ((!W.walkable || W.walkable(x, z)) && gY(x, z) > -0.3) return add(x, z, side > 0 ? -Math.PI / 2 : Math.PI / 2); } };
      bank(68, 1); bank(-28, -1); bank(-28, 1); bank(30, -1); bank(84, 1);
      // the waterfall pool, from its west rocks
      for (const d of [9.8, 10.4, 11.2]) { const x = POOL.x - d, z = POOL.z + 1.5; const W = A.world; if ((!W.walkable || W.walkable(x, z)) && gY(x, z) > -0.3) { add(x, z, Math.PI / 2, true); break; } }
      return pts;
    },
    label: c => c.rec.pool ? 'Swim in the waterfall pool' : 'Swim in the river',
    sub: c => c.G.phase === 'outbreak' ? 'the dead can\'t swim — but they wait on the bank' : 'deep, cool, slow current',
    canUse: (G, P) => !(window.ZA_ACT && ZA_ACT.posed && ZA_ACT.posed()) && !(window.ZA && ZA.DRIVE && ZA.DRIVE.active && ZA.DRIVE.active()),
    use(c) {
      // into the water a couple of metres out from where you stand
      const S = c.S; let x, z;
      if (c.rec.pool) { const a = Math.atan2(S.pos.z - POOL.z, S.pos.x - POOL.x); x = POOL.x + Math.cos(a) * 4.6; z = POOL.z + Math.sin(a) * 4.6 / 1.25; }
      else { const sd = S.pos.x > RX(S.pos.z) ? 1 : -1; z = S.pos.z; x = RX(z) + sd * 3.4; }
      c.anim('Push', { up: true, rate: 1.2 });
      startSwim(c, x, z, gY(S.pos.x, S.pos.z), { yaw: Math.atan2(x - S.pos.x, z - S.pos.z) });
      c.toast(c.touch ? 'Swimming — the stick swims, look around to steer' : 'Swimming — W A S D, Shift to go faster, E to climb out', 'grey', '🏊');
    },
  });

  // ================================================================================================ 38 · THE ROPE SWING
  A.registerSpot({
    id: 'jungle.ropeswing', map: 'jungle', radius: 1.6, los: false,
    where: () => [{ x: ROPE.foot.x, z: ROPE.foot.z, y: 1.2, yaw: -Math.PI / 2, floorY: gY(ROPE.foot.x, ROPE.foot.z) }],
    label: 'Rope swing',
    sub: () => ST.bestSwing > 0 ? `best jump ${ST.bestSwing.toFixed(1)} m — beat it` : 'climb up, swing out, let go over the river',
    canUse: () => !!(M3 && M3.rope),
    use(c) {
      hookInput(c.G);
      const R0 = M3.rope, S = c.S;
      const rs = { ph: 'climb', grip: V(), feet: V(), pitch: 0, gy0: gY(S.pos.x, S.pos.z), flyT: 0, vel: V(), th: -ROPE.th0, w: 0, top: 0, rel: 0 };
      // (rs.th > 0 is out over the water, −x; the rope group's rotation.z is −rs.th)
      const grip = (th, out) => out.set(ROPE.pv.x - ROPE.L * Math.sin(th), ROPE.pv.y - ROPE.L * Math.cos(th), ROPE.pv.z);
      R0.held = true; R0.th = ROPE.th0; R0.w = 0;   // (the tag line had it tied back to the platform)
      grip(rs.th, rs.grip);
      const piv = { x: rs.grip.x + 0.14, z: ROPE.plat.z }, stand = { x: ROPE.foot.x, z: ROPE.foot.z };
      const F = V(-1, 0, 0);
      const release = () => {
        if (rs.ph !== 'swing') return;
        rs.ph = 'fly'; rs.flyT = 0; R0.held = false; R0.free = 0; R0.th = -rs.th; R0.w = -rs.w;
        rs.vel.set(F.x * ROPE.L * rs.w * Math.cos(rs.th), ROPE.L * rs.w * Math.sin(rs.th), 0);
        rs.top = rs.feet.y; c.sound('act/j_ropeslide', rs.grip, { gain: 0.7 });
      };
      const h = c.pose('rope', {
        at: { x: ROPE.plat.x, z: ROPE.plat.z, y: 2, yaw: -Math.PI / 2, floorY: ROPE.plat.y }, pivot: piv, stand, rs, keepOnHit: true,
        prompt: () => rs.ph === 'hold' ? { label: 'Swing out!', sub: c.touch ? 'then tap USE again to let go' : 'then E again to let go · walk off to climb down', go: () => { rs.ph = 'swing'; rs.w = 0.62; takeInput(true); c.sound('act/j_rope', rs.grip, { n: 2, gain: 0.8 }); c.noise(rs.grip, 4); } }
          : rs.ph === 'swing' ? { label: 'Let go!', sub: 'let go at the top for the biggest splash', go: release }
          : rs.ph === 'fly' ? { label: 'Woo-hoo!', sub: '', go: () => { } } : { label: 'Climbing up…', sub: '', go: () => { } },
        update(dt, H) {
          if (rs.ph === 'climb') { grip(rs.th, rs.grip); if (H.phase === 'on') { rs.ph = 'hold'; c.sound('act/creak', rs.feet, { n: 2, gain: 0.4 }); } return; }
          if (rs.ph === 'hold') { grip(rs.th, rs.grip); rs.pitch = lerp(rs.pitch, 0, Math.min(1, dt * 6)); rs.feet.set(piv.x, ROPE.plat.y, piv.z); R0.th = -rs.th; return; }
          if (rs.ph === 'swing') {
            const a = -(9.81 / ROPE.L) * Math.sin(rs.th) - 0.03 * rs.w; rs.w += a * dt; rs.th += rs.w * dt;
            grip(rs.th, rs.grip); R0.th = -rs.th;
            rs.pitch = lerp(rs.pitch, -rs.th * 0.85, Math.min(1, dt * 7));
            // the feet hang along the body, below the hands
            v1.set(0, 1, 0).applyEuler(eu.set(rs.pitch, -Math.PI / 2, 0, 'YXZ'));
            rs.feet.copy(rs.grip).addScaledVector(v1, -2.02);
            piv.x = rs.feet.x; piv.z = rs.feet.z;
            if (rs.feet.y > rs.top) rs.top = rs.feet.y;
            // swung all the way back without letting go: feet back on the platform
            if (rs.w < 0 && rs.th <= -ROPE.th0 + 0.03) { rs.ph = 'hold'; rs.th = -ROPE.th0; rs.w = 0; takeInput(false); c.sound('act/creak', rs.feet, { n: 2, gain: 0.6 }); c.think('Back on the platform. Try letting go out over the water!', 2.5); }
            return;
          }
          if (rs.ph === 'fly') {
            rs.flyT += dt; rs.vel.y -= 9.81 * dt; rs.feet.addScaledVector(rs.vel, dt);
            rs.pitch = lerp(rs.pitch, 0.05, Math.min(1, dt * 3));
            if (rs.feet.y > rs.top) rs.top = rs.feet.y;
            piv.x = rs.feet.x; piv.z = rs.feet.z;
            const gy = gY(rs.feet.x, rs.feet.z, rs.feet.y);
            const wet = inWater(rs.feet.x, rs.feet.z) || (inRiver(rs.feet.x, rs.feet.z, 7) && gY(rs.feet.x, rs.feet.z, rs.feet.y) < WATER_Y - 0.12);   // [act-i] all the water you can see, not just the deep middle
            if (wet && rs.feet.y < WATER_Y + 0.15) {
              const hgt = Math.max(0, rs.top - WATER_Y); ST.bestSwing = Math.max(ST.bestSwing, hgt);
              rs.ph = 'done'; stand.x = rs.feet.x; stand.z = rs.feet.z;
              const x = rs.feet.x, z = rs.feet.z, fromY = rs.feet.y;
              c.toast(hgt > 3.2 ? `Huge splash! ${hgt.toFixed(1)} m drop` : `Splash! ${hgt.toFixed(1)} m`, hgt > 3.2 ? 'good' : 'grey', '💦');
              c.tick(() => { startSwim(c, x, z, fromY, { yaw: -Math.PI / 2, splash: 'act/j_splash_' + (hgt > 3 ? 1 : 0), enter: 0.5 }); return false; });
            } else if (rs.feet.y <= gy + 0.02 && rs.vel.y < 0) {   // let go over the bank: a hard landing on the mud
              rs.ph = 'done'; stand.x = rs.feet.x; stand.z = rs.feet.z; c.sound('r/bodyfall_' + ((Math.random() * 4) | 0), rs.feet, { gain: 0.8 });
              c.think('Oof. Over the WATER next time.', 2.5); H.leave('land');
            }
          }
        },
        onLeave() { takeInput(false); R0.held = false; R0.free = 0; },
      });
      if (!h) { R0.held = false; return; }
      c.sound('act/j_rope', ROPE.pv, { n: 2, gain: 0.6 });
    },
  });

  // ================================================================================================ 36 · CAMPFIRES: light, cook, warm up
  const cookable = G => ST.fish.length ? { kind: 'fish', f: ST.fish[0] } : ['beans', 'soup'].map(id => (G.inv && G.inv[id] > 0) ? { kind: 'can', id } : null).find(Boolean) || null;
  const CAN = { beans: 'a can of beans', soup: 'a can of soup' };
  const setCamp = on => { ST.campLit = on; const C = M3 && M3.fire; if (!C) return; C.want = on ? 1 : 0; C.emF.off = C.emS.off = !on; C.hz.off = !on; };
  A.registerSpot({
    id: 'jungle.fire', map: 'jungle', radius: 2.1,
    where: () => [{ x: FIRES.beach.x, z: FIRES.beach.z, y: 0.5, yaw: 0, floorY: 0, fire: 'beach' }, { x: FIRES.camp.x, z: FIRES.camp.z, y: 0.5, yaw: 0, floorY: 0, fire: 'camp' }],
    bias: -0.06,   // (the fire is what you came for: it wins a near-tie with the log seats round it)
    los: false, canUse: (G, P, c) => { const S = c.S, W = c.world, I = c.spot; if (!W.los || !S) return true; return W.los(V(S.pos.x, (S.gy || 0) + 1.15, S.pos.z), V(I.x, 1.1, I.z)); },   // [all-i] seen over the logs round it (the camp fire was blocked from most sides)
    label: c => {
      const lit = c.rec.fire === 'beach' || ST.campLit; if (!lit) return 'Light the campfire';
      const k = cookable(c.G); return !k ? 'Warm up by the fire' : k.kind === 'fish' ? `Cook your ${k.f.name.toLowerCase()}` + (ST.fish.length > 1 ? ` (${ST.fish.length} fish)` : '') : 'Heat ' + CAN[k.id];
    },
    sub: c => {
      const lit = c.rec.fire === 'beach' || ST.campLit;
      if (!lit) return 'the Halvorsen team\'s fire pit — dry wood, a box of matches';
      return cookable(c.G) ? 'a hot meal fills you up and heals you' : (ST.fish.length ? '' : 'catch a fish off the dock, or bring a can of food');
    },
    reset() { ST.fish = []; ST.clues = new Set(); ST.serum = false; ST.bestSwing = 0; setCamp(false); },
    use(c) {
      const fire = FIRES[c.rec.fire], lit = c.rec.fire === 'beach' || ST.campLit, S = c.S;
      // crouch at the fire's edge, on your side of it, facing it
      let dx = S.pos.x - fire.x, dz = S.pos.z - fire.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      const at = { x: fire.x + dx * 1.05, z: fire.z + dz * 1.05, y: 0.35, yaw: Math.atan2(-dx, -dz), floorY: 0 };
      const firePt = V(fire.x, 0.3, fire.z), hold = V(fire.x + dx * 0.45, 0.55, fire.z + dz * 0.45);
      if (!lit) {
        // strike a match, cup it, light the kindling: the flames take a few seconds to catch
        const h = c.pose('crouch', { at, pivot: { x: at.x, z: at.z }, sub: 'move to stand up' });
        if (!h) return;
        c.later(() => { if (!h.on) return; c.hands(1, out => out.set(hold.x, 0.62, hold.z), { inT: 0.35, hold: 1.4, out: 0.4, curl: 0.9 }); c.hands(-1, out => out.set(hold.x, 0.6, hold.z).addScaledVector(V(-dz, 0, dx), 0.1), { inT: 0.4, hold: 1.2, out: 0.4, curl: 0.5 }); c.sound('act/j_match', hold, { n: 2, gain: 1, ref: 2 }); }, 0.5);
        c.later(() => { if (!h.on) return; c.hands(1, firePt, { inT: 0.3, hold: 0.7, out: 0.4, curl: 0.9 }); }, 2.0);
        c.later(() => {
          if (!h.on) { c.think('The match went out.', 1.6); return; }
          setCamp(true); c.sound('act/j_fire', firePt, { gain: 0.8, ref: 3 }); if (c.SND.ignite) try { c.SND.ignite(firePt); } catch { }
          c.noise(firePt, 12); c.toast('The fire\'s going — cook on it, warm up by it (the light carries at night)', 'good', '🔥');
          c.later(() => h.on && h.leave('done'), 1.6);
        }, 2.8);
        return;
      }
      const k = cookable(c.G);
      if (!k) {   // warm your hands: a good long rest, stamina back fast, the shakes go
        let t = 0;
        c.pose('crouch', {
          at, pivot: { x: at.x, z: at.z }, sub: 'move to stand up',
          prompt: c.rec.fire === 'camp' ? () => ({ label: 'Put out the fire', sub: c.touch ? 'or move to stand up' : 'or walk off', go: () => { c.hands(0, firePt, { inT: 0.3, hold: 0.4, out: 0.3, curl: 0.3 }); c.later(() => { setCamp(false); const f = fx(); if (f) f.smokePuff(V(fire.x, 0.4, fire.z), 4, 1.2, 0.3); c.sound('r/squish_' + ((Math.random() * 6) | 0), firePt, { gain: 0.6 }); c.think('Kicked dirt over it. Dark again.', 2); }, 0.4); c.later(() => c.leave(), 0.9); } }) : undefined,
          update(dt, h) { if (h.phase !== 'on') return; t += dt; if (t > 0.6) { c.hands(1, hold, { inT: 0.5, hold: 0.3, out: 0.5, curl: 0.3 }); c.hands(-1, V(hold.x, 0.6, hold.z).addScaledVector(V(-dz, 0, dx), 0.16), { inT: 0.5, hold: 0.3, out: 0.5, curl: 0.3 }); t = -0.6; } },
        });
        c.buff('warm', 90, { label: 'Warm', icon: '🔥', stamina: 4, noWinded: true });
        return;
      }
      // cook: a fish on a stick / a can in the embers, sizzling; then eat it hot
      let done = false;
      const h = c.pose('crouch', {
        at, pivot: { x: at.x, z: at.z }, sub: 'move to stop cooking',
        prompt: () => ({ label: done ? 'Stand up' : 'Cooking…', sub: done ? '' : (c.touch ? 'move to stop' : 'walk off to stop'), go: () => c.leave() }),
        onLeave() { sz.stop(0.4); if (!done) c.think('Not cooked yet.', 1.5); },
      });
      if (!h) return;
      const sz = c.sound('act/j_sizzle', firePt, { gain: 0.75, ref: 2, loop: true, delay: 0.8 });
      // the skewer in your right hand, its end over the embers; the fish browns as it cooks
      const P3 = M3 && M3.cook; let ct = 0;
      if (P3) { P3.fish.visible = P3.tail.visible = k.kind === 'fish'; P3.can.visible = k.kind === 'can'; P3.fishM.color.setHex(0x8a8f86); }
      c.tick(dt => {
        if (!P3) return false;
        if (!h.on || h.phase === 'out' || (done && ct > 5.2)) { P3.g.visible = false; return false; }
        ct += dt; S.B.RightHand.getWorldPosition(v1); P3.g.position.copy(v1);
        v2.set(firePt.x, 0.42, firePt.z).sub(v1).normalize(); P3.g.quaternion.setFromUnitVectors(UPV, v2); P3.g.visible = ct > 0.5;
        P3.fishM.color.setHex(ct > 3.4 ? 0x6a4a2a : ct > 2 ? 0x8a7a5a : 0x8a8f86);
        return true;
      });
      c.later(() => { if (h.on) c.hands(1, hold, { inT: 0.5, hold: 3.6, out: 0.4, curl: 0.95 }); }, 0.4);
      c.later(() => {
        if (!h.on) return; done = true; sz.stop(0.5);
        const G = c.G, P = c.P;
        if (k.kind === 'fish') { ST.fish.shift(); G.food = clamp(G.food + k.f.food + 8, 0, 100); G.water = clamp(G.water + 4, 0, 100); c.toast(`Ate the ${k.f.name.toLowerCase()}, hot off the fire`, 'good', k.f.icon); }
        else { if (!(G.inv[k.id] > 0)) { c.leave(); return; } G.inv[k.id]--; const I = { beans: 34, soup: 28 }[k.id]; G.food = clamp(G.food + I + 10, 0, 100); if (k.id === 'soup') G.water = clamp(G.water + 12, 0, 100); c.toast(`Ate ${CAN[k.id]}, steaming hot`, 'good', '🥫'); }
        c.buff('hotmeal', 45, { label: 'Hot meal', icon: '🍲', heal: 0.45, stamina: 3 });
        if (c.SND.eat) c.SND.eat();
        c.later(() => h.on && h.leave('done'), 2.2);
        void P;
      }, 4.6);
      c.noise(firePt, 5);
    },
  });

  // ================================================================================================ 37 · FISHING off the dock
  const FS = { st: 'idle', t: 0, wait: 0, pitch: 0.95, bobP: V(), from: V(), to: V(), nib: 0 };
  function rodUpdate(c, dt) {
    if (!M3 || !M3.rod) return;
    const S = c.S, { rod, line, bob } = M3, yaw = S.yaw, { F, L } = axes(yaw);
    FS.t += dt;
    // the rod angle for each moment: up (ready), back over the shoulder, whipped forward, low while you wait, dipping on a bite
    let want = 0.95;
    if (FS.st === 'cast') want = FS.t < 0.42 ? 2.05 : 0.42;
    else if (FS.st === 'wait') want = 0.42 + Math.sin(FS.t * 1.3) * 0.02 - FS.nib * 0.1;
    else if (FS.st === 'bite') want = 0.25 + Math.sin(FS.t * 30) * 0.05;
    else if (FS.st === 'strike') want = 1.15;
    FS.pitch = lerp(FS.pitch, want, Math.min(1, dt * (FS.st === 'cast' ? 12 : 6)));
    const dir = v4.copy(F).multiplyScalar(Math.cos(FS.pitch)).addScaledVector(UPV, Math.sin(FS.pitch)).addScaledVector(L, -0.12).normalize();
    S.B.RightHand.getWorldPosition(v1);
    rod.position.copy(v1).addScaledVector(dir, -0.08); rod.quaternion.setFromUnitVectors(UPV, dir); rod.visible = true;
    const tip = v2.copy(rod.position).addScaledVector(dir, 2.18);
    // the float: flies out on the cast, rides the swell, ducks under on a bite
    if (FS.st === 'cast' && FS.t >= 0.42) { const k = clamp((FS.t - 0.42) / 0.8, 0, 1); FS.bobP.lerpVectors(FS.from, FS.to, k); FS.bobP.y = lerp(FS.from.y, FS.to.y, k) + Math.sin(k * Math.PI) * 2.2; }
    else if (FS.st === 'wait' || FS.st === 'bite') { FS.bobP.copy(FS.to); FS.bobP.y = -0.56 + Math.sin(FS.t * 1.7) * 0.025 - FS.nib * 0.05 - (FS.st === 'bite' ? 0.09 + Math.sin(FS.t * 22) * 0.03 : 0); }
    else if (FS.st === 'strike' || FS.st === 'ready' && bob.visible) { FS.bobP.lerp(tip, Math.min(1, dt * 5)); if (FS.bobP.distanceTo(tip) < 0.4) bob.visible = false; }
    const show = FS.st !== 'idle' && (FS.st !== 'ready' || bob.visible) && !(FS.st === 'cast' && FS.t < 0.42);
    bob.visible = show; line.visible = show || FS.st === 'ready';
    bob.position.copy(FS.bobP);
    const end = show ? FS.bobP : v3.copy(tip).addScaledVector(UPV, -0.35);
    const pa = line.geometry.attributes.position, n = pa.count, sag = show ? Math.min(0.9, tip.distanceTo(end) * 0.08) * (FS.st === 'bite' || FS.st === 'strike' ? 0.2 : 1) : 0;
    for (let i = 0; i < n; i++) { const k = i / (n - 1); pa.setXYZ(i, lerp(tip.x, end.x, k), lerp(tip.y, end.y, k) - Math.sin(k * Math.PI) * sag, lerp(tip.z, end.z, k)); }
    pa.needsUpdate = true;
  }
  const hookFish = () => { const tot = FISH.reduce((s, f) => s + f.w, 0); let r = Math.random() * tot; for (const f of FISH) { r -= f.w; if (r <= 0) return f; } return FISH[0]; };
  A.registerSpot({
    id: 'jungle.fish', map: 'jungle', radius: 1.5,
    where: () => [{ x: DOCK.x, z: DOCK.z, y: 0.9, yaw: -Math.PI / 2, floorY: DOCK.y }],
    label: () => ST.fish.length ? `Go fishing (${ST.fish.length} caught)` : 'Go fishing',
    sub: 'an old rod on the rail — cast off the dock',
    canUse: () => !!(M3 && M3.rod),
    use(c) {
      const S = c.S, { F } = axes(-Math.PI / 2);
      FS.st = 'ready'; FS.t = 0; FS.nib = 0; FS.pitch = 0.95;
      const cast = () => {
        FS.st = 'cast'; FS.t = 0;
        FS.to.set(DOCK.x - 6 - Math.random() * 4, -0.56, DOCK.z + (Math.random() - 0.5) * 5);
        c.later(() => { if (FS.st !== 'cast') return; M3.rod.updateMatrixWorld(true); FS.from.copy(M3.rod.position).addScaledVector(V(0, 1, 0).applyQuaternion(M3.rod.quaternion), 2.18); c.sound('act/j_reel', S.pos, { gain: 0.45, rate: 1.6, ref: 2 }); }, 0.42);
        c.later(() => { if (FS.st !== 'cast') return; FS.st = 'wait'; FS.t = 0; FS.wait = 3.5 + Math.random() * 8; c.sound('act/j_plop', FS.to, { n: 2, gain: 0.7, ref: 4 }); splashFx(FS.to.x, FS.to.z, 0.3); }, 1.25);
        c.noise(S.pos, 3);
      };
      const reelGame = fish => c.minigame(host => reelMini(host, fish, c), { title: 'Fish on! Reel it in' }).then(res => {
        FS.st = 'ready'; FS.t = 0;
        if (!res || !res.ok) { c.think(res && res.snap ? 'The line snapped.' : 'It got away.', 2); c.sound('act/j_plop', FS.to, { n: 2, gain: 0.5 }); return; }
        c.anim('PickUp_Table', { up: true, rate: 1.4 });
        if (fish.junk === 'boot') { c.toast('Reeled in… an old rubber boot.', 'grey', fish.icon); return; }
        if (fish.junk === 'puffer') { c.toast('A pufferfish — poisonous. You let it go.', 'warn', fish.icon); return; }
        if (fish.junk === 'pouch') { const got = ['bandage', 'battery', 'bar'][(Math.random() * 3) | 0]; c.addItem(got, 1); c.toast('A dry bag off the RIO LENTO — something inside!', 'good', fish.icon); return; }
        const kg = fish.kg[0] + Math.random() * (fish.kg[1] - fish.kg[0]);
        ST.fish.push(fish); c.toast(`${fish.name}, ${kg.toFixed(1)} kg! Cook it at a campfire`, 'good', fish.icon);
        if (fish.big) c.think('That\'s a monster.', 2);
      });
      const h = c.pose('stand', {
        at: { x: DOCK.x, z: DOCK.z, y: 0.9, yaw: -Math.PI / 2, floorY: DOCK.y }, pivot: { x: DOCK.x + 0.32, z: DOCK.z }, stand: { x: DOCK.x + 0.55, z: DOCK.z },
        prompt: () => FS.st === 'ready' ? { label: 'Cast', sub: c.touch ? 'move to put the rod back' : 'walk off to put the rod back', go: cast }
          : FS.st === 'wait' ? { label: 'Reel in', sub: 'wait for the float to go under…', go: () => { FS.st = 'ready'; FS.t = 0; c.sound('act/j_reel', S.pos, { gain: 0.6, ref: 2 }); } }
          : FS.st === 'bite' ? { label: 'STRIKE!', sub: 'quick — it\'s biting!', go: () => { FS.st = 'strike'; FS.t = 0; c.sound('act/j_ropeslide', S.pos, { gain: 0.5, rate: 1.5 }); c.later(() => reelGame(FS.fish), 0.35); } }
          : { label: FS.st === 'cast' ? 'Casting…' : 'Fish on!', sub: '', go: () => { } },
        update(dt, H) {
          if (H.phase === 'out') return;
          rodUpdate(c, dt);
          if (FS.st === 'wait') {
            FS.nib = Math.max(0, FS.nib - dt * 3);
            if (FS.t > FS.wait * 0.6 && Math.random() < dt * 0.8) { FS.nib = 1; c.sound('act/j_plop', FS.to, { n: 2, gain: 0.18, ref: 3, rate: 1.4 }); }
            if (FS.t > FS.wait) { FS.st = 'bite'; FS.t = 0; FS.fish = hookFish(); c.sound('act/j_plop', FS.to, { n: 2, gain: 0.8, ref: 4 }); splashFx(FS.to.x, FS.to.z, 0.25); }
          } else if (FS.st === 'bite' && FS.t > 1.4) { FS.st = 'wait'; FS.t = 0; FS.wait = 3 + Math.random() * 6; c.think('Missed it. Strike faster!', 1.6); }
        },
        onLeave() { FS.st = 'idle'; c.hands(1, null); c.hands(-1, null); if (M3 && M3.restRod) M3.restRod(); },
      });
      if (!h) return;
      // both hands on the rod: the right on the grip in front of the chest, the left on the butt below it
      const { L } = axes(-Math.PI / 2);
      c.hands(1, out => { const P = c.S.pivot.position; out.set(P.x, P.y, P.z).addScaledVector(F, 0.36).addScaledVector(L, -0.16).addScaledVector(UPV, 1.08 + (FS.st === 'cast' && FS.t < 0.42 ? 0.35 : 0)); return true; }, { inT: 0.45, hold: Infinity, curl: 1 });
      c.hands(-1, out => { if (!M3.rod.visible) return false; out.copy(M3.rod.position).addScaledVector(V(0, 1, 0).applyQuaternion(M3.rod.quaternion), -0.12); return true; }, { inT: 0.6, hold: Infinity, curl: 1 });
      c.sound('r/keys_' + ((Math.random() * 7) | 0), S.pos, { gain: 0.25 });
    },
  });
  // the reel-in mini game: hold REEL (button / Space / E / mouse) — the fish pulls in runs; keep the line's tension out of
  // the red or it snaps; ease off when it runs. Bring it to the dock.
  function reelMini(host, fish, c) {
    const cv = host.canvas(320, 170), g = cv.getContext('2d');
    if (innerHeight < 520) cv.style.height = 'min(170px, 34vh, calc((100vw - 60px) * 0.53))';
    const big = fish.big ? 1.6 : fish.junk === 'boot' ? 0.3 : 1;
    let dist = 1, tens = 0.2, hold = false, run = 0, runT = 1 + Math.random(), red = 0, t = 0, over = false, snd = null;
    const btn = document.createElement('button'); btn.className = 'mgb'; btn.textContent = 'HOLD TO REEL'; btn.style.minWidth = '200px'; btn.style.minHeight = '58px';
    const dn = e => { e.preventDefault(); hold = true; }, up = e => { e && e.preventDefault(); hold = false; };
    btn.addEventListener('pointerdown', dn); btn.addEventListener('pointerup', up); btn.addEventListener('pointercancel', up); btn.addEventListener('pointerleave', up);
    btn.addEventListener('touchstart', dn, { passive: false }); btn.addEventListener('touchend', up, { passive: false });
    cv.addEventListener('pointerdown', dn); cv.addEventListener('pointerup', up); cv.addEventListener('pointerleave', up);
    host.el.appendChild(btn);
    host.onKey((code, down) => { if (code === 'Space' || code === 'KeyE' || code === 'Enter') hold = down; });
    host.foot(host.touch ? 'Hold the button to reel. Let go when the line goes red, or it snaps.' : 'Hold Space (or the button) to reel. Ease off when the line goes red, or it snaps.');
    const finish = r => { if (over) return; over = true; if (snd) snd.stop(0.2); setTimeout(() => host.close(r), 450); };
    host.onTick(dt => {
      if (over) return; t += dt;
      runT -= dt; if (runT <= 0) { run = run > 0 ? 0 : (0.5 + Math.random() * 0.6) * big; runT = run ? 0.6 + Math.random() * 0.7 : 1.2 + Math.random() * 1.2; }
      if (hold) { dist -= dt * (run ? 0.04 : 0.17) / Math.max(0.6, big * 0.8); tens += dt * (0.22 + run * 0.75); if (!snd) snd = c.sound('act/j_reel', null, { loop: true, gain: 0.5 }); }
      else { dist += dt * run * 0.05; tens -= dt * 0.75; if (snd) { snd.stop(0.1); snd = null; } }
      tens = clamp(tens + run * dt * 0.08, 0, 1.05); dist = clamp(dist, 0, 1.08);
      if (tens > 0.88) red += dt; else red = Math.max(0, red - dt * 2);
      if (red > 0.9) { finish({ ok: false, snap: true }); }
      else if (dist <= 0) finish({ ok: true });
      else if (dist >= 1.07 || t > 30) finish({ ok: false });
      // draw: the sea from the dock, the line, the fish's shadow; the tension gauge below
      const W2 = 320, H2 = 170;
      const sky = g.createLinearGradient(0, 0, 0, 60); sky.addColorStop(0, '#6d8a8c'); sky.addColorStop(1, '#a9bcb4'); g.fillStyle = sky; g.fillRect(0, 0, W2, 60);
      const sea = g.createLinearGradient(0, 60, 0, 130); sea.addColorStop(0, '#2f5c64'); sea.addColorStop(1, '#173840'); g.fillStyle = sea; g.fillRect(0, 60, W2, 70);
      g.strokeStyle = 'rgba(200,230,230,0.25)'; g.lineWidth = 1; for (let i = 0; i < 9; i++) { const y = 66 + i * 7, o = (t * 18 + i * 37) % 40; g.beginPath(); for (let x = -o; x < W2; x += 40) { g.moveTo(x, y); g.quadraticCurveTo(x + 10, y - 2, x + 20, y); } g.stroke(); }
      const fx0 = 40 + dist * 250 + Math.sin(t * 5) * (run ? 10 : 3), fy = 98 + Math.sin(t * 3) * 4;
      g.fillStyle = 'rgba(10,20,24,0.55)'; g.beginPath(); g.ellipse(fx0, fy, 18 * Math.min(1.4, big), 6, Math.sin(t * 4) * 0.2, 0, 7); g.fill();
      if (run) { g.strokeStyle = 'rgba(255,255,255,0.6)'; g.beginPath(); g.arc(fx0, fy - 6, 8 + Math.sin(t * 20) * 3, Math.PI, 0); g.stroke(); }
      g.strokeStyle = 'rgba(240,240,230,0.85)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(8, 18); g.quadraticCurveTo((8 + fx0) / 2, 30 + (1 - tens) * 60, fx0, fy); g.stroke();
      g.fillStyle = '#5a4630'; g.fillRect(0, 130, W2, 40);
      g.fillStyle = '#222'; g.fillRect(14, 142, W2 - 28, 14); const gw = W2 - 28;
      g.fillStyle = '#3c8a3c'; g.fillRect(14, 142, gw * 0.62, 14); g.fillStyle = '#c8a028'; g.fillRect(14 + gw * 0.62, 142, gw * 0.26, 14); g.fillStyle = '#b02a1a'; g.fillRect(14 + gw * 0.88, 142, gw * 0.12, 14);
      g.fillStyle = '#fff'; g.fillRect(14 + gw * Math.min(1, tens) - 2, 138, 4, 22);
      g.font = '600 12px Oswald, system-ui, sans-serif'; g.fillStyle = '#f2e8d0'; g.textAlign = 'left'; g.fillText('LINE TENSION', 16, 138); g.textAlign = 'right'; g.fillText(`${Math.max(0, dist * 24).toFixed(0)} m out`, W2 - 14, 138);
      btn.textContent = over ? '…' : run ? (hold ? 'IT\'S RUNNING — EASE OFF' : 'LET IT RUN…') : 'HOLD TO REEL';
    });
  }

  // ================================================================================================ 39 · MICROSCOPES
  const SLIDES = {
    hut: [
      { id: 'v12', name: 'Sample V-12 in water', clue: 'The crystal fizzes. Every bubble carries green specks. It spreads in the gas — Marco breathed it in.', kind: 'crystal' },
      { id: 'marco', name: 'Blood smear — "MARCO, Day 6"', clue: 'His red cells are grey and full of tiny green needles. The mineral grows INSIDE the blood.', kind: 'blood', sick: 0.7 },
      { id: 'river', name: 'River water, below the cave', clue: 'A few glowing specks, even out here. It washes down from the mountain. Boil water before you drink it.', kind: 'water' },
    ],
    cave: [
      { id: 'bat', name: 'Bat blood, Chamber 2', clue: 'The bats\' blood swarms with the same needles. They drink from the lake — they carried it out of the mountain.', kind: 'blood', sick: 1, bat: true },
      { id: 'nils', name: 'Blood — "N.H., Day 9"', clue: 'Nils tested his own blood. Grey cells, needles everywhere. He knew he was turning.', kind: 'blood', sick: 0.95 },
      { id: 'tetra', name: 'V-12 + tetracycline stain', clue: 'Next to the antibiotic stain the needles dissolve. Antibiotics slow it down! Nils left a vial in the slide box.', kind: 'cure' },
    ],
  };
  const ALL_CLUES = 6;
  function drawSample(sl, seed) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 260; const g = cv.getContext('2d');
    let s = seed >>> 0 || 1; const r = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    const bg = g.createRadialGradient(130, 130, 10, 130, 130, 140); bg.addColorStop(0, sl.kind === 'blood' ? '#f4e6d8' : '#eef3ea'); bg.addColorStop(1, sl.kind === 'blood' ? '#d8c2b0' : '#c9d6c6'); g.fillStyle = bg; g.fillRect(0, 0, 260, 260);
    const needles = (x, y, n, len, a0 = 0) => { for (let i = 0; i < n; i++) { const a = a0 + r() * 6.28, L = len * (0.5 + r()); g.strokeStyle = `rgba(${60 + r() * 40},${200 + r() * 50},${90 + r() * 40},0.9)`; g.lineWidth = 1 + r(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); } };
    if (sl.kind === 'blood' || sl.kind === 'cure') {
      for (let i = 0; i < (sl.kind === 'cure' ? 30 : 70); i++) {
        const x = r() * 260, y = r() * 260, rad = 9 + r() * 4, sick = r() < (sl.sick || 0.3);
        g.fillStyle = sick ? `rgb(${130 + r() * 20},${132 + r() * 20},${128 + r() * 20})` : `rgb(${200 + r() * 30},${90 + r() * 30},${90 + r() * 25})`;
        g.beginPath(); g.ellipse(x, y, rad, rad * (0.85 + r() * 0.15), r() * 3, 0, 7); g.fill();
        g.fillStyle = sick ? 'rgba(80,90,80,0.4)' : 'rgba(255,220,210,0.55)'; g.beginPath(); g.arc(x, y, rad * 0.45, 0, 7); g.fill();
        if (sick) needles(x, y, 3 + (r() * 4 | 0), rad * 0.9);
      }
      if (sl.bat) for (let i = 0; i < 18; i++) needles(r() * 260, r() * 260, 5, 14);
    }
    if (sl.kind === 'crystal' || sl.kind === 'cure') {
      for (let i = 0; i < (sl.kind === 'cure' ? 6 : 9); i++) {
        const x = 30 + r() * 200, y = 30 + r() * 200, sz = 16 + r() * 26, a = r() * 6.28, dissolved = sl.kind === 'cure' && x > 130;
        g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = dissolved ? 'rgba(120,180,130,0.25)' : 'rgba(60,220,110,0.85)'; g.strokeStyle = dissolved ? 'rgba(80,120,90,0.4)' : '#0f6a2c'; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(-sz, 0); g.lineTo(-sz * 0.3, -sz * 0.45); g.lineTo(sz * 0.6, -sz * 0.3); g.lineTo(sz, 0.1 * sz); g.lineTo(sz * 0.2, sz * 0.5); g.lineTo(-sz * 0.6, sz * 0.3); g.closePath(); g.fill(); g.stroke();
        if (!dissolved) { g.strokeStyle = 'rgba(220,255,230,0.6)'; g.beginPath(); g.moveTo(-sz * 0.5, -sz * 0.1); g.lineTo(sz * 0.5, -sz * 0.15); g.stroke(); }
        g.restore();
        if (sl.kind === 'crystal') for (let k = 0; k < 6; k++) { g.strokeStyle = 'rgba(40,140,80,0.7)'; g.fillStyle = 'rgba(120,255,160,0.35)'; const bx = x + (r() - 0.5) * sz * 2, by = y - r() * sz * 1.5, br = 2 + r() * 6; g.beginPath(); g.arc(bx, by, br, 0, 7); g.fill(); g.stroke(); g.fillStyle = '#2aff7a'; g.fillRect(bx - 1, by - 1, 2, 2); }
      }
      if (sl.kind === 'cure') { const st = g.createLinearGradient(130, 0, 260, 0); st.addColorStop(0, 'rgba(230,200,40,0)'); st.addColorStop(0.3, 'rgba(230,200,40,0.35)'); st.addColorStop(1, 'rgba(230,200,40,0.45)'); g.fillStyle = st; g.fillRect(130, 0, 130, 260); }
    }
    if (sl.kind === 'water') {
      for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(90,120,80,${0.3 + r() * 0.4})`; g.lineWidth = 2 + r() * 2; const x = r() * 260, y = r() * 260, a = r() * 6.28, L = 8 + r() * 18; g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a + 1) * L, y + Math.sin(a + 1) * L, x + Math.cos(a) * L * 1.5, y + Math.sin(a) * L * 1.5); g.stroke(); }
      for (let i = 0; i < 26; i++) { const x = r() * 260, y = r() * 260; g.fillStyle = 'rgba(160,140,110,0.5)'; g.beginPath(); g.arc(x, y, 2 + r() * 5, 0, 7); g.fill(); }
      for (let i = 0; i < 7; i++) { const x = r() * 260, y = r() * 260; const gl = g.createRadialGradient(x, y, 0, x, y, 7); gl.addColorStop(0, 'rgba(80,255,140,1)'); gl.addColorStop(1, 'rgba(80,255,140,0)'); g.fillStyle = gl; g.fillRect(x - 7, y - 7, 14, 14); }
    }
    return cv;
  }
  function scopeMini(host, which, c) {
    const slides = SLIDES[which], cv = host.canvas(300, 230), g = cv.getContext('2d'), short = innerHeight < 520;
    if (short) cv.style.height = 'min(230px, 36vh, calc((100vw - 60px) * 0.7667))';   // (a phone on its side: room for the buttons)
    let si = slides.findIndex(sl => !ST.clues.has(sl.id)); if (si < 0) si = 0;
    let focus = 0.5 + (Math.random() < 0.5 ? -0.35 : 0.35), target = 0.5, sharpT = 0, imgs = slides.map((sl, i) => drawSample(sl, 977 * (i + 1) + (which === 'cave' ? 31 : 7))), drift = 0;
    const info = document.createElement('div'); info.style.cssText = `min-height:${short ? 2.4 : 3.2}em;max-width:100%;text-align:center;font-size:${short ? 13 : 15}px;line-height:1.2;color:#f1e6cf;overflow-wrap:anywhere`;
    const row = document.createElement('div'); row.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;justify-content:center;max-width:100%';
    const nudge = d => { focus = clamp(focus + d, 0, 1); c.SND.mech && Math.random() < 0.5 && c.SND.mech('switch'); };
    row.appendChild(host.button('− Focus', () => nudge(-0.06))); row.appendChild(host.button('Focus +', () => nudge(0.06)));
    row.appendChild(host.button('Next slide ▸', () => { si = (si + 1) % slides.length; focus = clamp(target + (Math.random() < 0.5 ? -0.3 : 0.3), 0, 1); sharpT = 0; c.sound('r/keys_' + ((Math.random() * 7) | 0), null, { gain: 0.15, rate: 1.8 }); }));
    host.el.appendChild(info); host.el.appendChild(row);
    let drag = null; cv.addEventListener('pointerdown', e => { drag = e.clientX; cv.setPointerCapture && cv.setPointerCapture(e.pointerId); }); cv.addEventListener('pointermove', e => { if (drag == null) return; nudge((e.clientX - drag) / 400); drag = e.clientX; }); const end = () => { drag = null; }; cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    host.onKey((code, down) => { if (!down) return; if (code === 'ArrowLeft' || code === 'KeyA') nudge(-0.04); if (code === 'ArrowRight' || code === 'KeyD') nudge(0.04); if (code === 'Space' || code === 'Enter' || code === 'ArrowDown' || code === 'KeyS') { si = (si + 1) % slides.length; focus = clamp(target + 0.3, 0, 1); sharpT = 0; } });
    if (!short) host.foot(host.touch ? 'Drag across the view or tap Focus until it\'s sharp.' : 'Drag across the view, or ← → to focus. Space: next slide.');
    host.onTick(dt => {
      drift += dt; const sl = slides[si], err = Math.abs(focus - target), blur = err * 22;
      g.fillStyle = '#050505'; g.fillRect(0, 0, 300, 230);
      g.save(); g.beginPath(); g.arc(150, 115, 108, 0, 7); g.clip();
      const ox = 150 - 130 + Math.sin(drift * 0.3) * 3, oy = 115 - 130 + Math.cos(drift * 0.23) * 3;
      const taps = blur < 0.6 ? 1 : 8; g.globalAlpha = 1 / (taps > 1 ? 4 : 1);
      if (taps === 1) g.drawImage(imgs[si], ox, oy);
      else { g.globalAlpha = 1; g.drawImage(imgs[si], ox, oy); g.globalAlpha = 0.3; for (let k = 0; k < taps; k++) { const a = k / taps * 6.28; g.drawImage(imgs[si], ox + Math.cos(a) * blur, oy + Math.sin(a) * blur); } g.globalAlpha = Math.min(0.6, err * 1.4); g.fillStyle = '#e8e4d8'; g.fillRect(0, 0, 300, 230); }
      g.globalAlpha = 1;
      const vg = g.createRadialGradient(150, 115, 70, 150, 115, 110); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.75)'); g.fillStyle = vg; g.fillRect(0, 0, 300, 230);
      g.restore();
      g.strokeStyle = '#2a2a2a'; g.lineWidth = 4; g.beginPath(); g.arc(150, 115, 108, 0, 7); g.stroke();
      // the focus scale on the side
      g.fillStyle = '#333'; g.fillRect(282, 20, 8, 190); g.fillStyle = '#ffd27a'; g.fillRect(279, 20 + focus * 186, 14, 4);
      g.fillStyle = '#f1e6cf'; g.font = '600 12px Oswald, system-ui, sans-serif'; g.textAlign = 'left'; g.fillText(`${si + 1}/${slides.length}  ${sl.name}`, 8, 16);
      if (err < 0.07) sharpT += dt; else sharpT = 0;
      if (sharpT > 0.5 && !ST.clues.has(sl.id)) {
        ST.clues.add(sl.id); c.SND.mech && c.SND.mech('switch');
        c.toast(`Clue ${ST.clues.size}/${ALL_CLUES}: ${sl.name}`, 'good', '🔬');
        if (sl.id === 'tetra' && !ST.serum) { ST.serum = true; c.addItem('antibiotics', 1); c.toast('Found Nils\'s vial in the slide box: antibiotics', 'good', '🧪'); }
        if (ST.clues.size === ALL_CLUES) c.later(() => c.toast('You\'ve pieced together what Halvorsen found.', 'good', '📓'), 1.5);
      }
      const txt = ST.clues.has(sl.id) && err < 0.12 ? sl.clue : err < 0.12 ? 'Almost… hold it there.' : err < 0.3 ? 'Getting sharper…' : 'A blur. Turn the focus.';
      if (info.textContent !== txt) info.textContent = txt;
    });
  }
  A.registerSpot({
    id: 'jungle.scope', map: 'jungle', radius: 1.4,
    where: () => Object.entries(SCOPES).map(([k, S]) => ({ x: S.x, z: S.z, y: S.table + 0.3, yaw: S.face, floorY: S.y0, scope: k })),
    label: 'Look through the microscope',
    sub: c => { const n = SLIDES[c.rec.scope].filter(s => ST.clues.has(s.id)).length; return n ? `${n}/3 slides studied here` : 'the slides are still on the stage — what was Halvorsen looking at?'; },
    use(c) {
      const S = SCOPES[c.rec.scope], fw = axes(S.face).F;
      const eye = V(S.x - fw.x * 0.08, S.y0 + S.table + 0.4, S.z - fw.z * 0.08);
      const h = c.pose('lean', { bend: 0.42, at: { x: S.x, z: S.z, y: S.table + 0.3, yaw: S.face, floorY: S.y0 }, pivot: { x: S.x - fw.x * 0.62, z: S.z - fw.z * 0.62 } });
      if (!h) return;
      const { L } = axes(S.face);
      c.hands(1, out => out.set(S.x, S.y0 + S.table + 0.12, S.z).addScaledVector(L, -0.06).addScaledVector(fw, 0.08), { inT: 0.5, hold: Infinity, curl: 0.6 });
      c.hands(-1, out => out.set(S.x, S.y0 + S.table + 0.12, S.z).addScaledVector(L, 0.06).addScaledVector(fw, 0.08), { inT: 0.55, hold: Infinity, curl: 0.6 });
      void eye;
      c.later(() => {
        if (!h.on) return;
        c.minigame(host => scopeMini(host, c.rec.scope, c), { title: 'Microscope — ' + S.name }).then(() => { if (h.on) h.leave('done'); });
      }, 0.65);
    },
  });
  try { window.ZA_JUNGLE = { ST, FS, ROPE, M3: () => M3, inWater, nearestBank }; } catch { }   // (for tests)
  everything(A, { V, gY, axes, fx, UPV });   // [all] every other thing on Rio Verde (below)
}

// ====================================================================================================================
// [all] EVERYTHING ELSE ON RIO VERDE — the kid's rule: if you'd expect to use it, you can. Every generator, radio,
// lamp and lantern, fuel drum, crate, lab bench, map, the laptop, both rope bridges, the signs, the boat's horn, the
// plane wreck, the ruins, the camp stove, every palm (coconuts) and every bush (hide in it), the cave's dinghy and its
// crystals, stones to skim on the sea, the lake and the river. All local; the finders run once when the map is ready.
// ====================================================================================================================
const PQ = (x, z, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c]; };   // (js/maps/jungle.js P)
const faceTo = (fx, fz, tx, tz) => Math.atan2(tx - fx, tz - fz);
const rnd = (a, b) => a + Math.random() * (b - a);
const pickOf = a => a[(Math.random() * a.length) | 0];
// the map's own layout (js/maps/jungle.js): tents [x, z, yaw, big], the camp generator, the radio mast
const TENTS = [[48, 92, 0.3, 0], [64, 90, -0.4, 0], [63, 81, Math.PI - 0.3, 1], [-70, -54, 0.5, 0], [-58, -52, -0.2, 0], [-96, -12, 1.4, 0], [-60, -22, Math.PI + 0.2, 1]];
const GENS = { camp: { x: -74, z: -26, hx: 0.75, y0: 0, name: 'the camp generator' }, cave: { x: 90, z: -139, hx: 0.8, y0: 0.12, name: 'the lab generator' } };
const MAST = { x: -54, z: -44 }, RADIO = { x: -52.6, z: -43.4, yaw: 0.2 };
const PLANE = { x: -70, z: 100, yaw: 0.6 };
const ALL = { gen: { camp: { on: false, snd: null, killed: false }, cave: { on: false, snd: null } }, mast: false, lamps: new Map(), crates: new Set(), coconuts: new Set(), labDone: false, skim: 0, coffeeT: -99, salvage: false, bush: null };

function everything(A, H) {
  const { THREE } = A, { V, gY, axes } = H;
  const ZA = () => window.ZA || {};
  const W = () => A.world;
  const now = () => performance.now() / 1000;
  const itemName = id => (ITEMS[id] && ITEMS[id].name) || id;
  const inv = (G, id) => (G && G.inv && G.inv[id]) || 0;
  // every pose here gets you up where your body was (core's default stands you on the far side of the thing you faced)
  const pose = (c, name, opt = {}) => {
    if (!opt.stand) { const at = opt.at || { x: c.rec.x, z: c.rec.z, yaw: c.rec.yaw }, fw = axes(at.yaw).F, back = opt.back ?? 0.45; opt.stand = opt.pivot ? { x: opt.pivot.x, z: opt.pivot.z } : name === 'sit' ? { x: c.S.pos.x, z: c.S.pos.z } : { x: at.x - fw.x * back, z: at.z - fw.z * back }; }
    return c.pose(name, opt);
  };
  const LAMPS = [];   // { id, x, y, z, floorY, kind, mat, flame, light, on, auto, wrap }

  // ================================================================ BUILD: covers over the shared-glow lamps (so each one is
  // its own lamp, on or off), the flames, the boat's horn lanyard
  A.onBuild('jungle', K => {
    const KW = K.W; LAMPS.length = 0; lampsReady = false; ALL.hornObj = ALL.toggle = null;
    // (the lab hut's desk "microwave" is the team's field laptop/monitor: it's offered as the laptop below, not a microwave)
    if (KW && KW.actRec) for (const R of KW.actRec) if (R.cell === 'microwave' && Math.hypot(R.x - lapPt.x, R.z - lapPt.z) < 0.8) R.cell = 'jLaptop';
    const glass = () => new THREE.MeshStandardMaterial({ color: 0xd8c8a0, roughness: 0.25, metalness: 0, emissive: 0xffb050, emissiveIntensity: 0, transparent: true, opacity: 0.85 });
    const flameM = new THREE.MeshBasicMaterial({ color: 0xffc060, transparent: true, opacity: 0.95 });
    const lamp = (id, x, y, z, floorY, kind, geo, light) => {
      const mat = glass(), m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.renderOrder = 2; K.level.add(m);
      let flame = null;
      if (kind !== 'bulb') { flame = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.06, 6).translate(0, 0.03, 0), flameM); flame.position.set(x, y - 0.03, z); flame.visible = false; K.level.add(flame); }
      const L = { id, x, y, z, floorY, kind, mat, obj: m, flame, light: light || null, on: false, auto: null };
      LAMPS.push(L); return L;
    };
    // the hurricane lamps in every tent (js/maps/jungle.js tent(): at local (w/2 − 0.5, −d/2 + 1.25), the globe at 0.36)
    TENTS.forEach(([x, z, yaw, big], i) => { const w = big ? 5.2 : 3.6, d = big ? 7.0 : 4.4, [a, b] = PQ(x, z, yaw)(w / 2 - 0.5, -d / 2 + 1.25); const L = lamp('tent' + i, a, 0.36, b, 0, 'hurricane', new THREE.SphereGeometry(0.085, 12, 8).scale(1, 1.2, 1)); L.yaw = yaw; L.tent = [x, z, yaw, w, d]; });
    // hut 1: the desk lamp, and the hurricane lantern hanging on the porch
    { const Q = PQ(-86, -46, 0.25), [a, b] = Q(0.4, 1.65); lamp('desk', a, 2.3 + 0.98, b, 2.3, 'desk', new THREE.CylinderGeometry(0.075, 0.06, 0.05, 12)); }
    { const [a, b] = PQ(-86, -46, 0.25)(2.45, -1.05); lamp('porch', a, 4.2, b, 2.3, 'hurricane', new THREE.CylinderGeometry(0.1, 0.12, 0.26, 10)); }
    // the dock's lamp posts (the far one has the real light the map switches on at dusk: ours follows it until you touch it)
    for (const z of [128, 145]) lamp('dock' + z, 38.7, 0.55 + 2.45, z, 0.55, 'bulb', new THREE.SphereGeometry(0.155, 12, 8));
    // the cave lab's work lamp on its stand
    lamp('work', 96, 2.45, -127, 0.12, 'bulb', new THREE.SphereGeometry(0.18, 12, 8));
    // own lights for the ones without (pooled: only the nearest few are real)
    for (const L of LAMPS) if (!['dock145', 'work'].includes(L.id)) {
      const l = new THREE.PointLight(L.kind === 'bulb' ? 0xffd8a0 : 0xffb060, 0, L.kind === 'bulb' ? 14 : 7, 1.7); l.position.set(L.x, L.y + 0.08, L.z);
      if (KW && KW.addLight) KW.addLight(l); else K.level.add(l); L.light = l;
    }
    // THE RIO LENTO's horn: a lanyard off a little boom on the wheelhouse roof, hanging over the boarding gap
    const boat = KW && KW.boat && KW.boat.group;
    if (boat) {
      const g = new THREE.Group(), dark = K.MAT.darkMetal || K.MAT.metal, rope = K.MAT.jRope || K.MAT.darkWood;
      // (the boat's group is turned −90°: local z → world −x; world (42.05, y, 137) is local (−1.5, y − 0.25, 1.95))
      const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 6).rotateX(Math.PI / 2), dark); boom.position.set(-1.5, 2.05, 1.45); g.add(boom);
      const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.62, 5), rope); cord.position.set(-1.5, 1.74, 1.93); g.add(cord);
      const tog = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.11, 8).rotateZ(Math.PI / 2), K.MAT.darkWood || rope); tog.position.set(-1.5, 1.42, 1.93); g.add(tog);
      const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.13, 0.34, 10).rotateX(Math.PI / 2), K.MAT.chrome || K.MAT.metal); horn.position.set(-0.6, 2.12, 0.8); g.add(horn);
      boat.add(g); ALL.hornObj = g; ALL.toggle = tog;
    }
  });
  // the map's own lights we take over (found once, by where they are): the far dock lamp, the cave's work lamp
  let lampsReady = false;
  function lampsInit() {
    if (lampsReady) return; lampsReady = true;
    const VL = (W() && W().vlights) || [];
    const near = (x, y, z) => VL.find(l => l.position && Math.hypot(l.position.x - x, l.position.y - y, l.position.z - z) < 0.6);
    for (const L of LAMPS) {
      if (L.id === 'dock145' || L.id === 'work') {
        const l = near(L.id === 'work' ? 96 : 38.7, L.id === 'work' ? 2.6 : 2.95, L.id === 'work' ? -127 : 145); if (!l) continue;
        // its intensity follows the map (dusk / the buzzing flicker) unless you switched it: then it's yours
        let raw = l.intensity; const base = L.id === 'work' ? 10 : 9;
        try { Object.defineProperty(l, 'intensity', { configurable: true, get() { return L.auto == null ? raw : L.auto ? (L.id === 'work' ? raw || base : base) : 0; }, set(v) { raw = v; } }); } catch { }
        L.light = l; L.mapLight = true;
      }
    }
  }
  const lampOn = L => L.auto != null ? L.auto : L.id === 'work' ? true : L.id.startsWith('dock') ? !!(W() && W().daylight < 0.45) : L.on;
  // one cheap tick: the lamps' glass follows their state; the generators' engines; a running engine's noise
  let genNoiseT = 0;
  A.tick(dt => {
    if (A.map !== 'jungle') { for (const k in ALL.gen) if (ALL.gen[k].snd) { ALL.gen[k].snd.stop(0.3); ALL.gen[k].snd = null; ALL.gen[k].on = false; } return true; }
    for (const L of LAMPS) {
      const on = lampOn(L);
      if (L._on !== on) { L._on = on; L.mat.emissiveIntensity = on ? (L.kind === 'bulb' ? 2.6 : 2.0) : 0; if (L.flame) L.flame.visible = on; if (L.light && !L.mapLight) L.light.intensity = on ? (L.kind === 'bulb' ? 9 : 3.2) : 0; }
      if (on && L.flame) { const k = 0.85 + 0.15 * Math.sin(now() * 17 + L.x); L.flame.scale.set(1, k, 1); }
    }
    // the story starts the camp generator by walking up to it (W.jungle.genOn): give it its engine
    const J = W() && W().jungle;
    if (J && !J._allHooked) hookGen(J);
    if ((genNoiseT -= dt) <= 0) { genNoiseT = 5; for (const k in ALL.gen) if (ALL.gen[k].on) A.noise(V(GENS[k].x, 1, GENS[k].z), 16); }
    return true;
  });

  // ================================================================ 1 · THE GENERATORS (camp + cave lab): pull-start, kill switch
  function genSound(k, on) {
    const g = ALL.gen[k], at = V(GENS[k].x, GENS[k].y0 + 0.6, GENS[k].z);
    if (on && !g.snd) g.snd = A.sound('act/j_gen', at, { loop: true, gain: 0.9, ref: 3, vary: 0 });
    if (!on && g.snd) { g.snd.stop(0.8); g.snd = null; }
  }
  function setGen(k, on) {
    const g = ALL.gen[k]; g.on = on; genSound(k, on);
    if (k === 'camp') { const J = W() && W().jungle; if (J) J._gen = on; }
  }
  function hookGen(J) {
    J._allHooked = true; const was = !!J.genOn; J._gen = was;
    // (the story sets genOn when you reach the generator; once YOU switch it off it stays off until you pull it again)
    try { Object.defineProperty(J, 'genOn', { configurable: true, get() { return !!J._gen; }, set(v) { if (v && !ALL.gen.camp.killed && !ALL.gen.camp.on) setGen('camp', true); else if (!v) J._gen = false; } }); } catch { }
    if (was) setGen('camp', true);
  }
  A.registerSpot({
    id: 'jungle.gen', map: 'jungle', radius: 1.5,
    where: () => Object.entries(GENS).map(([k, g]) => ({ x: g.x + g.hx + 0.1, z: g.z, y: 0.7, yaw: -Math.PI / 2, floorY: g.y0, gen: k })),
    label: c => ALL.gen[c.rec.gen].on ? 'Switch off the generator' : 'Start the generator',
    sub: c => ALL.gen[c.rec.gen].on ? 'it\'s loud — the dead can hear it from far off' : c.rec.gen === 'camp' ? 'pull-start · power for the camp\'s lights at night' : 'pull-start · power for the lab',
    reset() { for (const k in ALL.gen) { setGen(k, false); ALL.gen[k].killed = false; } },
    use(c) {
      const k = c.rec.gen, g = GENS[k], st = ALL.gen[k], S = c.S;
      const top = V(g.x + g.hx - 0.25, g.y0 + 0.88, g.z - 0.12), grip = V(g.x + g.hx - 0.05, g.y0 + 0.55, g.z + 0.18);
      const h = pose(c, 'stand', { at: { x: g.x + g.hx + 0.1, z: g.z, y: 0.7, yaw: -Math.PI / 2, floorY: g.y0 }, pivot: { x: g.x + g.hx + 0.62, z: g.z } });
      if (!h) return;
      if (st.on) {   // the kill switch on the panel
        c.hands(1, V(g.x + g.hx - 0.02, g.y0 + 0.7, g.z - 0.2), { inT: 0.35, hold: 0.4, out: 0.35, curl: 0.5 });
        c.later(() => { c.SND.mech && c.SND.mech('switch', top); setGen(k, false); if (k === 'camp') st.killed = true; c.think('Quiet again.', 1.6); }, 0.4);
        c.later(() => h.on && h.leave('done'), 1.3);
        return;
      }
      // left hand braces the top, the right grabs the T-handle and yanks the cord: one, two… it catches
      const need = 1 + ((Math.random() * 2.4) | 0); let pull = 0;
      c.hands(-1, top, { inT: 0.35, hold: 1.2 + need * 1.1, out: 0.4, curl: 0.7 });
      const yank = () => {
        if (!h.on) return;
        pull++; let t = 0;
        c.hands(1, out => { const k2 = t < 0.25 ? 0 : clamp((t - 0.25) / 0.18, 0, 1); out.copy(grip).add(V(0.5 * k2, 0.45 * k2, 0.25 * k2)); return true; }, { inT: 0.25, hold: 0.45, out: 0.3, curl: 0.95 });
        c.tick(dt => (t += dt) < 1);
        c.later(() => c.sound('act/j_rope', grip, { n: 2, gain: 0.8, rate: 1.4 }), 0.25);
        if (pull < need) { c.later(() => { const s = c.sound('act/j_gen', top, { gain: 0.6, rate: 0.7, ref: 3 }); c.later(() => s.stop(0.25), 0.45); }, 0.4); c.later(yank, 1.1); return; }
        c.later(() => {
          if (!h.on) return;
          setGen(k, true); if (k === 'camp') st.killed = false;
          c.noise(top, 30);
          c.toast(k === 'camp' ? 'The generator\'s running — the camp lights come on after dark' : 'The lab generator\'s running', 'good', '⚡');
          c.later(() => h.on && h.leave('done'), 0.8);
        }, 0.45);
      };
      c.later(yank, 0.45);
    },
  });

  // ================================================================ 2 · THE CAMP RADIO and THE MAST's cut aerial cable
  const radioPt = (() => { const [a, b] = PQ(RADIO.x, RADIO.z, RADIO.yaw)(0.34, 0.12); return { x: a, z: b }; })();
  A.registerSpot({
    id: 'jungle.mast', map: 'jungle', radius: 1.4,
    where: () => [{ x: MAST.x - 0.45, z: MAST.z - 0.3, y: 0.35, yaw: faceTo(MAST.x - 1.2, MAST.z - 0.8, MAST.x, MAST.z), floorY: 0 }],
    label: () => ALL.mast ? 'The aerial cable' : 'Splice the cut aerial cable',
    sub: () => ALL.mast ? 'taped up tight — the camp radio should work now' : 'someone cut it. Twist the wires back together',
    reset() { ALL.mast = false; },
    use(c) {
      if (ALL.mast) { c.think('Taped up. It\'ll hold.', 1.6); return; }
      const p = V(MAST.x - 0.3, 0.12, MAST.z - 0.2);
      const h = pose(c, 'crouch', { at: { x: c.rec.x, z: c.rec.z, y: 0.35, yaw: c.rec.yaw, floorY: 0 } });
      if (!h) return;
      let t = 0;
      c.hands(1, out => (out.copy(p).add(V(0.04 * Math.sin(t * 9), 0.03 * Math.cos(t * 7), 0)), true), { inT: 0.4, hold: 2.6, out: 0.4, curl: 0.9 });
      c.hands(-1, out => (out.copy(p).add(V(-0.1, 0.02, 0.05)), true), { inT: 0.45, hold: 2.5, out: 0.4, curl: 0.9 });
      c.tick(dt => (t += dt) < 3.6);
      c.later(() => c.sound('r/rummage', p, { n: 29, gain: 0.35 }), 0.6);
      c.later(() => c.sound('r/rummage', p, { n: 29, gain: 0.3 }), 1.9);
      c.later(() => { if (!h.on) { c.think('Not finished…', 1.4); return; } ALL.mast = true; c.SND.mech && c.SND.mech('pin', p); c.toast('Aerial cable spliced — try the camp radio', 'good', '📡'); h.leave('done'); }, 3.2);
    },
  });
  A.registerSpot({
    id: 'jungle.radio', map: 'jungle', radius: 1.5, bias: -0.08,   // [all-i] the radio itself wins (no pick list with the desk's cupboard)
    where: (W) => { for (const c of (W && W.containers) || []) if (/Camp radio \(dead\)/.test(c.label || '')) c.label = 'Radio desk cupboard'; return [{ x: radioPt.x, z: radioPt.z, y: 1.05, yaw: RADIO.yaw + Math.PI, floorY: 0 }]; },
    label: 'Use the camp radio',
    sub: () => ALL.mast ? 'tune the dial — is anyone out there?' : 'HF-90 — the red light\'s on, but…',
    use(c) {
      const dial = V(radioPt.x, 0.95, radioPt.z);
      const h = pose(c, 'stand', { at: { x: radioPt.x, z: radioPt.z, y: 0.98, yaw: RADIO.yaw + Math.PI, floorY: 0 }, back: 0.55 });
      if (!h) return;
      c.hands(1, dial, { inT: 0.4, hold: Infinity, curl: 0.6 });
      if (!ALL.mast) {
        c.later(() => { const s = c.sound('act/j_static', dial, { gain: 0.12, loop: true }); c.later(() => s.stop(0.3), 1.4); }, 0.4);
        c.later(() => { c.think('Just a faint hiss. Nothing\'s getting in — the aerial?', 2.6); c.toast('The aerial cable at the radio mast is cut', 'grey', '📡'); }, 1.2);
        c.later(() => h.on && h.leave('done'), 2.2);
        return;
      }
      c.later(() => { if (!h.on) return; const snd = {}; c.minigame(host => tuneMini(host, c, dial, snd), { title: 'HF-90 — tune the dial' }).then(() => { for (const k in snd) if (snd[k]) snd[k].stop(0.2); if (h.on) h.leave('done'); }); }, 0.5);
    },
  });
  // the tuning game: turn the dial; the hiss falls away near a station and a voice comes through
  const STATIONS = [
    { f: 3.2, text: '…RIO LENTO to Halvorsen camp… the boat comes in to the dock at first light, six a.m… stay off the beach at night…' },
    { f: 6.9, text: '…emergency broadcast… do not approach the infected… shelter indoors… boil all water…' },
    { f: 10.4, text: '…ranger station, ranger station, do you read… the bridge boards are rotten, use the ford…' },
  ];
  function tuneMini(host, c, at, snd) {
    const cv = host.canvas(320, 120), g = cv.getContext('2d');
    let f = 1.5 + Math.random() * 10, heard = new Set(), voice = null, lock = 0, hold = 0;
    const st = snd.st = c.sound('act/j_static', at, { loop: true, gain: 0.5, ref: 2 });
    const msg = document.createElement('div'); msg.style.cssText = 'min-height:3.2em;margin:8px 4px 4px;font-size:14px;line-height:1.35;color:#e8dcc0'; msg.textContent = 'Static. Turn the dial slowly…'; host.el.appendChild(msg);
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:10px;justify-content:center;flex-wrap:wrap';
    const step = d => { f = clamp(f + d, 1, 12); };
    let held = 0; const bt = (l, d) => { const b = host.button(l, () => step(d * 0.08)); b.addEventListener('pointerdown', () => { held = d; }); for (const e of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(e, () => { held = 0; }); return b; };
    row.appendChild(bt('◀ Tune', -1)); row.appendChild(bt('Tune ▶', 1)); host.el.appendChild(row);
    host.foot(c.touch ? 'Hold ◀ / ▶ or drag the dial' : '← → (hold) or drag the dial · Esc to stop');
    let keyD = 0; host.onKey((code, down) => { if (code === 'ArrowLeft' || code === 'KeyA') keyD = down ? -1 : 0; if (code === 'ArrowRight' || code === 'KeyD') keyD = down ? 1 : 0; });
    let drag = null; cv.addEventListener('pointerdown', e => { drag = e.clientX; cv.setPointerCapture && cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', e => { if (drag == null) return; const r = cv.getBoundingClientRect(); step((e.clientX - drag) / r.width * 11); drag = e.clientX; });
    cv.addEventListener('pointerup', () => { drag = null; });
    host.onTick(dt => {
      if (keyD || held) step((keyD || held) * dt * 1.4);
      const S = STATIONS.reduce((a, b) => Math.abs(b.f - f) < Math.abs(a.f - f) ? b : a), d = Math.abs(S.f - f);
      const clear = clamp(1 - d / 0.45, 0, 1);
      if (st.g) st.g.gain.value = 0.5 * (1 - clear * 0.85);
      if (d < 0.12) { hold += dt; if (hold > 0.6 && lock !== S.f) { lock = S.f; msg.textContent = S.text; if (voice) voice.stop(0.1); voice = snd.voice = c.sound('r/v_radio', at, { n: 13, gain: 0.8 }); if (!heard.has(S.f)) { heard.add(S.f); if (heard.size === STATIONS.length) c.toast('You\'ve heard every station on the band', 'good', '📻'); } } }
      else { hold = 0; if (lock && d > 0.3) { lock = 0; msg.textContent = 'Static…'; } }
      // the dial face
      g.fillStyle = '#1b1d18'; g.fillRect(0, 0, 320, 120); g.fillStyle = '#c8d0b8'; g.font = '600 11px Oswald, system-ui, sans-serif'; g.textAlign = 'center';
      for (let m = 1; m <= 12; m++) { const x = 14 + (m - 1) / 11 * 292; g.fillRect(x, 70, 1, m % 2 ? 14 : 8); if (m % 2) g.fillText(m + '', x, 98); }
      g.fillText('MHz', 160, 114);
      for (let i = 0; i < 80; i++) { const x = (i * 37 + now() * 900) % 320; g.fillStyle = `rgba(200,210,180,${0.15 * (1 - clear)})`; g.fillRect(x, 10 + (i * 13) % 50, 2, 2); }
      const nx = 14 + (f - 1) / 11 * 292; g.fillStyle = '#ff5a3a'; g.fillRect(nx - 1, 8, 3, 80);
      g.fillStyle = clear > 0.7 ? '#7dff8a' : '#3a5a3a'; g.beginPath(); g.arc(300, 20, 7, 0, 7); g.fill();
    });
  }

  // ================================================================ 3 · LAMPS and LANTERNS (tents, hut, porch, dock, cave lab)
  A.registerSpot({
    id: 'jungle.lamp', map: 'jungle', radius: 1.4,
    where: () => { lampsInit(); return LAMPS.map(L => {
      // where you stand to reach it: the hurricane lamps from inside the tent, the dock and cave lamps by their posts
      let yaw = 0, y = L.y - L.floorY, x = L.x, z = L.z;
      if (L.tent) { const [tx, tz, ty, w, d] = L.tent, [sx, sz] = PQ(tx, tz, ty)(w / 2 - 1.2, -d / 2 + 1.6); yaw = faceTo(sx, sz, L.x, L.z); }
      else if (L.id.startsWith('dock')) { y = 1.15; x = L.x + 0.1; yaw = -Math.PI / 2; }
      else if (L.id === 'work') { y = 1.2; z = L.z + 0.12; yaw = Math.PI; }
      else if (L.id === 'desk') { yaw = 0.25; }
      else if (L.id === 'porch') { yaw = faceTo(...PQ(-86, -46, 0.25)(2.1, -0.4), L.x, L.z); }
      return { x, z, y, yaw, floorY: L.floorY, obj: L.obj, L };
    }); },
    label: c => { const L = c.rec.L, on = lampOn(L); return L.kind === 'hurricane' ? (on ? 'Blow out the lantern' : 'Light the lantern') : (on ? 'Switch off the lamp' : 'Switch on the lamp'); },
    sub: c => { const L = c.rec.L; return L.kind === 'hurricane' ? 'a kerosene hurricane lamp' : L.id === 'work' ? 'the lab\'s work lamp' : L.id === 'desk' ? 'Priya\'s desk lamp (battery)' : 'the dock\'s lamp post'; },
    reset(I) { const L = I.rec.L; if (L) { L.on = false; L.auto = null; } },
    use(c) {
      const L = c.rec.L, on = lampOn(L), at = V(L.x, L.y, L.z), low = L.y - L.floorY < 0.6;
      const h = pose(c, low ? 'crouch' : 'stand', { at: { x: c.rec.x, z: c.rec.z, y: c.rec.y, yaw: c.rec.yaw, floorY: L.floorY }, back: low ? 0.55 : 0.5 });
      if (!h) return;
      const hand = L.kind === 'bulb' ? V(c.rec.x, L.floorY + c.rec.y, c.rec.z) : at.clone().add(V(0, -0.05, 0));
      c.hands(1, hand, { inT: 0.35, hold: L.kind === 'hurricane' && !on ? 1.3 : 0.4, out: 0.35, curl: 0.6 });
      const set = v => { if (L.id.startsWith('dock') || L.id === 'work') L.auto = v; else L.on = v; };
      if (L.kind === 'hurricane' && !on) {
        c.later(() => c.sound('act/j_match', at, { n: 2, gain: 0.6 }), 0.3);
        c.later(() => { if (h.on) { set(true); c.noise(at, 3); } }, 1.1);
      } else c.later(() => { if (L.kind === 'hurricane') { c.sound('r/creak', at, { n: 1, gain: 0.1, rate: 2 }); } else c.SND.mech && c.SND.mech('switch', hand); set(!on); }, 0.38);
      c.later(() => h.on && h.leave('done'), L.kind === 'hurricane' && !on ? 1.7 : 0.95);
    },
  });

  // ================================================================ 4 · FUEL DRUMS and RAIN BARRELS
  const DRUMS = [
    // (x, z: the drums; px, pz: the use point just outside their solid box; sx, sz: where you stand)
    { x: -74.5, z: -26.9, px: -74.5, pz: -27.3, sx: -74.5, sz: -27.8, fuel: true, floorY: 0, name: 'fuel drums' },
    { x: 33.2, z: 112.1, px: 32.22, pz: 111.95, sx: 31.7, sz: 111.8, fuel: false, floorY: 0, name: 'rain barrels' },
    (() => { const Q = PQ(-92, -30, -0.3), [x, z] = Q(1.2, 1.2), [px, pz] = Q(1.2, 0.8), [sx, sz] = Q(1.2, 0.3); return { x, z, px, pz, sx, sz, fuel: true, floorY: 0, name: 'fuel drums' }; })(),
    { x: 88.35, z: -139.7, px: 88.35, pz: -139.28, sx: 88.35, sz: -138.8, fuel: true, floorY: 0.12, name: 'fuel drums' },
  ];
  A.registerSpot({
    id: 'jungle.drum', map: 'jungle', radius: 1.5,
    where: () => DRUMS.map(D => ({ x: D.px, z: D.pz, y: 0.85, yaw: faceTo(D.sx, D.sz, D.x, D.z), floorY: D.floorY, D })),
    label: c => { const D = c.rec.D, b = inv(c.G, 'bottle') > 0; return D.fuel ? (b ? 'Fill a bottle with fuel (firebomb)' : 'Rock the fuel drum') : (b ? 'Fill a bottle with rainwater' : 'Rock the rain barrel'); },
    sub: c => { const D = c.rec.D; return D.fuel ? (inv(c.G, 'bottle') ? 'a rag in the neck — a Molotov' : 'diesel for the generators — bring an empty bottle') : (inv(c.G, 'bottle') ? 'rainwater off the shack roof' : 'bring an empty bottle to fill'); },
    use(c) {
      const D = c.rec.D, rim = V(D.px, D.floorY + 0.88, D.pz);
      const h = pose(c, 'lean', { bend: 0.25, at: { x: c.rec.x, z: c.rec.z, y: 0.85, yaw: c.rec.yaw, floorY: D.floorY }, pivot: { x: D.sx, z: D.sz } });
      if (!h) return;
      let t = 0; const { L } = axes(c.rec.yaw);
      const bottle = inv(c.G, 'bottle') > 0;
      c.hands(1, out => (out.copy(rim).addScaledVector(L, -0.18).add(V(0, bottle ? 0 : 0.03 * Math.sin(t * 8), 0)), true), { inT: 0.35, hold: 1.7, out: 0.35, curl: 0.8 });
      c.hands(-1, out => (out.copy(rim).addScaledVector(L, 0.18).add(V(0, bottle ? 0 : 0.03 * Math.sin(t * 8), 0)), true), { inT: 0.4, hold: 1.6, out: 0.35, curl: 0.8 });
      c.tick(dt => (t += dt) < 2.5);
      if (!bottle) {
        c.later(() => { c.sound('act/j_slosh', rim, { gain: 0.7, rate: D.fuel ? 0.8 : 1 }); c.sound('r/metal_hit', rim, { n: 4, gain: 0.15 }); }, 0.5);
        c.later(() => c.think(D.fuel ? pickOf(['Diesel. About half full.', 'Heavy — still plenty of fuel in this one.']) : pickOf(['Full of rainwater.', 'Rainwater. I\'d boil it first.']), 2), 1.4);
      } else {
        c.later(() => c.sound('act/d_pour', rim, { gain: 0.6 }), 0.5);
        c.later(() => { if (!h.on) return; c.addItem('bottle', -1); const id = D.fuel ? 'molotov' : 'water'; c.addItem(id, 1); c.toast(D.fuel ? 'Filled a bottle with diesel and stuffed a rag in: Molotov' : 'Filled a bottle with rainwater', 'good', D.fuel ? '🔥' : '💧'); }, 1.6);
      }
      c.later(() => h.on && h.leave('done'), 2.3);
    },
  });

  // ================================================================ 5 · CRATES (every crate stack on the map): pry the lid off
  const CRATE_LOOT = [['beans', 3], ['soup', 2], ['water', 3], ['bandage', 2], ['battery', 2], ['bar', 2], ['ammo9', 1], ['bottle', 2]];
  A.registerSpot({
    id: 'jungle.crate', map: ['jungle', 'desert', 'stadium', 'prison'], radius: 1.5,   // [all-i] every crate stack on every map pries the same (Maple's are maple.crate)
    where: Wd => (Wd.breakables || []).filter(b => b.kind === 'crates' && !b.chaos).map(b => ({ x: b.x, z: b.z, y: Math.min(1.1, (b.h || 0.6) + 0.05), yaw: 0, floorY: b.floor || 0, b, obj: null })),
    label: c => ALL.crates.has(c.rec.b.id) ? 'Empty crate' : 'Pry open the crate',
    sub: c => ALL.crates.has(c.rec.b.id) ? 'you already emptied it' : c.map === 'jungle' ? 'the expedition\'s supplies, nailed shut' : 'nailed shut — something inside?',
    canUse: (G, P, c) => !c.rec.b.broken && (!ALL.crates.has(c.rec.b.id) || 'Nothing left in it.'),
    reset() { ALL.crates.clear(); },
    use(c) {
      const b = c.rec.b, S = c.S, top = b.floor + (b.h || 0.6);
      let dx = S.pos.x - b.x, dz = S.pos.z - b.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      const yaw = Math.atan2(-dx, -dz), at = { x: b.x + dx * 0.55, z: b.z + dz * 0.55, y: top - (b.floor || 0), yaw, floorY: b.floor || 0 };
      const h = pose(c, top > 0.9 ? 'stand' : 'crouch', { at, pivot: { x: b.x + dx * 1.05, z: b.z + dz * 1.05 } });
      if (!h) return;
      const lid = V(b.x + dx * 0.4, top + 0.02, b.z + dz * 0.4); let t = 0;
      c.hands(1, out => (out.copy(lid).add(V(0, 0.08 * Math.max(0, Math.sin(t * 5)), 0)), true), { inT: 0.35, hold: 1.8, out: 0.35, curl: 0.95 });
      c.hands(-1, out => (out.copy(lid).add(V(-dz * 0.25, 0, dx * 0.25)), true), { inT: 0.4, hold: 1.7, out: 0.35, curl: 0.8 });
      c.tick(dt => (t += dt) < 2.6);
      c.later(() => c.sound('act/creak', lid, { n: 2, gain: 0.5, rate: 1.3 }), 0.5);
      c.later(() => c.sound('r/wood_break', lid, { n: 3, gain: 0.25 }), 1.4);
      c.later(() => {
        if (!h.on) { c.think('Still nailed shut.', 1.4); return; }
        ALL.crates.add(b.id); c.noise(lid, 5);
        if (Math.random() < 0.25) c.toast(pickOf(c.map === 'jungle' ? ['Packed straw and broken glass. Nothing useful.', 'Empty sample tubes. Nothing to take.', 'Rock samples, labelled. No use to you.'] : ['Packed straw and broken glass. Nothing useful.', 'Old invoices and packing peanuts.', 'Empty. Someone got here first.']), 'grey', '📦');
        else { const tot = CRATE_LOOT.reduce((a, x) => a + x[1], 0); let r = Math.random() * tot, id = 'beans'; for (const [k, w] of CRATE_LOOT) if ((r -= w) <= 0) { id = k; break; } const n = id === 'ammo9' ? 6 : 1; c.addItem(id, n); c.toast(`In the crate: ${itemName(id)}${n > 1 ? ' ×' + n : ''}`, 'good', (ITEMS[id] && ITEMS[id].icon) || '📦'); }
        c.later(() => h.on && h.leave('done'), 0.5);
      }, 2.0);
    },
  });

  // ================================================================ 6 · LAB BENCHES (the hut + the cave lab): run a test
  const LABS = [
    (() => { const [x, z] = PQ(-64, -40, 0.1)(-2.8, -2.5); return { x, z, yaw: 0.1 + Math.PI, floorY: 0, name: 'the lab hut' }; })(),
    { x: 94.2, z: -138.15, yaw: Math.PI, floorY: 0.12, name: 'the cave lab' },
    { x: 100.9, z: -138.15, yaw: Math.PI, floorY: 0.12, name: 'the cave lab' },
    { x: 104.25, z: -131.0, yaw: Math.PI / 2, floorY: 0.12, name: 'the cave lab' },
  ];
  A.registerSpot({
    id: 'jungle.lab', map: 'jungle', radius: 1.4,
    where: () => LABS.map(L => ({ x: L.x, z: L.z, y: 0.95, yaw: L.yaw, floorY: L.floorY, L })),
    label: 'Run a test on the lab bench',
    sub: () => ALL.labDone ? 'titrate a sample — drop by drop' : 'beakers, a burette, indicator — mix an antiseptic?',
    reset() { ALL.labDone = false; },
    use(c) {
      const L = c.rec.L, { F, L: Lf } = axes(L.yaw), top = L.floorY + 0.95;
      const h = pose(c, 'lean', { bend: 0.3, at: { x: L.x, z: L.z, y: 0.95, yaw: L.yaw, floorY: L.floorY }, back: 0.5 });
      if (!h) return;
      const flask = V(L.x, top, L.z).addScaledVector(F, 0.05), bur = flask.clone().addScaledVector(Lf, 0.18).add(V(0, 0.25, 0));
      c.hands(-1, flask, { inT: 0.4, hold: Infinity, curl: 0.8 });
      c.hands(1, bur, { inT: 0.45, hold: Infinity, curl: 0.6 });
      c.later(() => { if (!h.on) return; c.minigame(host => titrate(host, c, flask), { title: 'Titration — ' + L.name }).then(r => {
        if (r && r.ok) { if (!ALL.labDone) { ALL.labDone = true; c.addItem('bandage', 2); c.toast('Perfect end point — you mixed an antiseptic and soaked two bandages', 'good', '🧪'); } else c.toast('Spot on. Halvorsen would be proud.', 'good', '🧪'); }
        else if (r) c.toast(r.over ? 'Too far — it went dark purple. Try again.' : 'Not there yet — it\'s still clear.', 'grey', '🧪');
        if (h.on) h.leave('done');
      }); }, 0.6);
    },
  });
  function titrate(host, c, at) {
    const cv = host.canvas(240, 200), g = cv.getContext('2d'), end = 8 + ((Math.random() * 9) | 0);
    let drops = 0, fall = [];
    const info = document.createElement('div'); info.style.cssText = 'margin:6px 4px;font-size:14px;color:#e8dcc0'; info.textContent = 'Add drops until the flask JUST turns pink — then stop.'; host.el.appendChild(info);
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:10px;justify-content:center;flex-wrap:wrap';
    const drip = () => { if (fall.length > 2) return; fall.push(0); };
    row.appendChild(host.button('💧 Drip', drip)); row.appendChild(host.button('✔ Stop', () => host.close({ ok: drops === end || drops === end + 1, over: drops > end + 1, drops })));
    host.el.appendChild(row); host.foot(c.touch ? 'tap Drip, one drop at a time' : 'Space / tap Drip · Enter to stop');
    host.onKey((code, down) => { if (!down) return; if (code === 'Space') drip(); if (code === 'Enter') host.close({ ok: drops === end || drops === end + 1, over: drops > end + 1, drops }); });
    host.onTick(dt => {
      fall = fall.map(y => y + dt * 260).filter(y => { if (y > 120) { drops++; c.SND.mech && c.SND.mech('spoon', at); return false; } return true; });
      const k = drops < end ? 0.03 * drops / end : drops <= end + 1 ? 0.35 + 0.15 * (drops - end) : Math.min(1, 0.6 + 0.15 * (drops - end - 1));
      g.fillStyle = '#15130f'; g.fillRect(0, 0, 240, 200);
      g.fillStyle = '#9aa'; g.fillRect(116, 0, 8, 70); g.fillRect(112, 70, 16, 6);   // the burette
      g.fillStyle = '#cde'; for (const y of fall) { g.beginPath(); g.arc(120, 80 + y * 0.5, 3, 0, 7); g.fill(); }
      // the flask
      g.beginPath(); g.moveTo(108, 120); g.lineTo(108, 140); g.lineTo(70, 190); g.lineTo(170, 190); g.lineTo(132, 140); g.lineTo(132, 120); g.closePath();
      g.fillStyle = `rgba(${Math.round(230 - 80 * k)},${Math.round(225 - 210 * k)},${Math.round(230 - 60 * k)},0.85)`; g.fill(); g.strokeStyle = '#ddd'; g.lineWidth = 2; g.stroke();
      g.fillStyle = '#e8dcc0'; g.font = '600 12px Oswald, system-ui, sans-serif'; g.fillText(`drops: ${drops}`, 8, 16);
    });
  }

  // ================================================================ 7 · THE FIELD LAPTOP (lab hut desk) and THE ROUTE MAPS
  const LOG = [
    ['Day 1', 'Base camp up on the west bank. Cave entrance located north of the ruins — the locals call it the Throat. Generator running, radio mast up.'],
    ['Day 4', 'Sample V-12 from the crystal chamber. It glows. It is warm to the touch. Marco cut his hand on it.'],
    ['Day 6', 'Marco has a fever. His blood looks wrong under the scope — grey cells, green needles. Moving him to the lab hut.'],
    ['Day 8', 'Antibiotics slow it. Tetracycline in the slide box. Not enough for everyone.'],
    ['Day 9', 'Marco bit Kofi. Nils is sick. Told Tomas to bring the RIO LENTO in at first light and stay on the water at night. — H.'],
  ];
  const lapPt = (() => { const [x, z] = PQ(-64, -40, 0.1)(0.9, 1.95); return { x, z }; })();
  A.registerSpot({
    id: 'jungle.laptop', map: 'jungle', radius: 1.4,
    where: () => [{ x: lapPt.x, z: lapPt.z, y: 1.0, yaw: 0.1, floorY: 0 }],
    label: 'Read the expedition laptop', sub: 'the field log — it still has battery',
    use(c) {
      const kb = V(lapPt.x, 0.78, lapPt.z).addScaledVector(axes(0.1).F, -0.15);
      const h = pose(c, 'lean', { bend: 0.2, at: { x: lapPt.x, z: lapPt.z, y: 1.0, yaw: 0.1, floorY: 0 }, back: 0.55 });
      if (!h) return;
      let t = 0; const { L } = axes(0.1);
      c.hands(1, out => (out.copy(kb).addScaledVector(L, -0.1).add(V(0, 0.02 * Math.max(0, Math.sin(t * 13)), 0)), true), { inT: 0.4, hold: Infinity, curl: 0.3 });
      c.hands(-1, out => (out.copy(kb).addScaledVector(L, 0.1).add(V(0, 0.02 * Math.max(0, Math.sin(t * 11 + 1)), 0)), true), { inT: 0.45, hold: Infinity, curl: 0.3 });
      c.tick(dt => { t += dt; if (Math.random() < dt * 9) c.SND.mech && c.SND.mech('dry', kb); return h.on && t < 1.2; });
      c.later(() => { if (!h.on) return; c.minigame(host => pages(host, LOG, 'HALVORSEN EXPEDITION — FIELD LOG', c), { title: 'Field laptop' }).then(() => h.on && h.leave('done')); }, 1.2);
    },
  });
  function pages(host, list, head, c) {
    let i = 0; const box = document.createElement('div'); box.style.cssText = 'font:14px/1.45 ui-monospace,Menlo,monospace;color:#9fe29a;background:#0c140c;padding:12px;border-radius:6px;min-height:8em;white-space:normal;word-wrap:break-word';
    host.el.appendChild(box);
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:10px;justify-content:center;margin-top:8px;flex-wrap:wrap';
    const show = () => { const [d, t] = list[i]; box.innerHTML = `<div style="opacity:.7">${head}</div><b>${d}</b><br>${t}<div style="opacity:.6;margin-top:6px">${i + 1} / ${list.length}</div>`; c && c.SND.mech && c.SND.mech('dry'); };
    row.appendChild(host.button('◀ Back', () => { i = Math.max(0, i - 1); show(); })); row.appendChild(host.button('Next ▶', () => { i = Math.min(list.length - 1, i + 1); show(); }));
    host.el.appendChild(row); host.onKey((code, down) => { if (!down) return; if (code === 'ArrowLeft') { i = Math.max(0, i - 1); show(); } if (code === 'ArrowRight') { i = Math.min(list.length - 1, i + 1); show(); } });
    show();
  }
  const MAPS = [
    (() => { const [x, z] = PQ(-86, -46, 0.25)(0.8, 2.02); return { x, z, y: 1.45, yaw: 0.25, floorY: 2.3 }; })(),
    (() => { const [x, z] = PQ(-64, -40, 0.1)(0.6, 2.84); return { x, z, y: 1.6, yaw: 0.1, floorY: 0 }; })(),
  ];
  A.registerSpot({
    id: 'jungle.map', map: 'jungle', radius: 1.6,
    where: () => MAPS.map(m => ({ ...m })),
    label: 'Study the route map', sub: 'the team\'s hand-drawn map of the valley',
    use(c) {
      const r = c.rec, { F } = axes(r.yaw), pin = V(r.x, r.floorY + r.y, r.z).addScaledVector(F, -0.03);
      const h = pose(c, 'stand', { at: { x: r.x, z: r.z, y: r.y, yaw: r.yaw, floorY: r.floorY }, back: 0.6 });
      if (!h) return;
      c.hands(1, pin, { inT: 0.45, hold: Infinity, curl: 0.2 });
      c.later(() => c.sound('act/mp_paper', pin, { gain: 0.4 }), 0.4);
      c.later(() => { if (!h.on) return; c.minigame(host => mapMini(host, c), { title: 'Rio Verde — the team\'s map' }).then(() => h.on && h.leave('done')); }, 0.6);
    },
  });
  function mapMini(host, c) {
    const cv = host.canvas(320, 260), g = cv.getContext('2d'), J = (W() && W().jungle) || {}, Sp = J.SPOTS || {};
    const X = x => 160 + x * 1.05, Z = z => 120 + z * 0.78;
    g.fillStyle = '#e4d6b0'; g.fillRect(0, 0, 320, 260);
    g.fillStyle = '#7d6a4c'; g.fillRect(0, 0, 320, Z(-100)); g.fillStyle = '#8fb6c4'; g.fillRect(0, Z(117), 320, 260 - Z(117));
    g.strokeStyle = '#4c84a4'; g.lineWidth = 6; g.beginPath(); for (let z = -95; z <= 120; z += 5) { const x = RX(z); z === -95 ? g.moveTo(X(x), Z(z)) : g.lineTo(X(x), Z(z)); } g.stroke();
    g.fillStyle = '#4c84a4'; g.beginPath(); g.ellipse(X(-25), Z(-92), 9, 6, 0, 0, 7); g.fill();
    const lab = (k, t, col = '#3a2a1a') => { const p = Sp[k]; if (!p) return; g.fillStyle = col; g.beginPath(); g.arc(X(p.x), Z(p.z), 3.5, 0, 7); g.fill(); g.font = '600 10px Oswald, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(t, X(p.x), Z(p.z) - 6); };
    lab('beachCamp', 'BEACH CAMP'); lab('dock', 'DOCK'); lab('camp', 'HALVORSEN CAMP'); lab('caveMouth', 'THE THROAT (cave)', '#7a1a1a'); lab('caveLab', 'CAVE LAB', '#7a1a1a'); lab('ruins', 'RUINS'); lab('bridgeN', 'BRIDGE (rotten)'); lab('bridgeS', 'BRIDGE'); lab('ford', 'FORD'); lab('ranger', 'RANGER'); lab('lake', 'LAKE');
    { const x = PLANE.x, z = PLANE.z; g.fillStyle = '#3a2a1a'; g.fillText('PLANE WRECK', X(x), Z(z) - 6); g.fillRect(X(x) - 3, Z(z) - 1, 6, 2); }
    const S = c.S; g.fillStyle = '#d02020'; g.beginPath(); g.arc(X(S.pos.x), Z(S.pos.z), 4, 0, 7); g.fill(); g.font = 'bold 10px Oswald, system-ui, sans-serif'; g.fillText('YOU', X(S.pos.x), Z(S.pos.z) + 14);
    host.foot('North is up. The river runs from the waterfall to the sea.');
  }

  // ================================================================ 8 · THE ROPE BRIDGES: hold the ropes, rock it, look down
  A.registerSpot({
    id: 'jungle.bridge', map: 'jungle', radius: 1.3, los: false,
    where: Wd => ((Wd.jungle && Wd.jungle.bridges) || []).map(b => ({ x: RX(b.zc), z: b.zc, y: 1.0, yaw: Math.PI / 2, floorY: b.yTop - 0.45, b })),
    label: 'Hold the ropes', sub: c => c.rec.b.name === 'N' ? 'MAX 2 PEOPLE — two boards are rotten' : 'a long way down to the river',
    use(c) {
      const r = c.rec, y0 = r.floorY, S = c.S, x = S.pos.x;
      const h = pose(c, 'stand', { at: { x, z: r.z, y: 1.0, yaw: S.pos.x < r.x ? Math.PI / 2 : -Math.PI / 2, floorY: y0 }, pivot: { x, z: r.z }, stand: { x, z: r.z },
        prompt: () => ({ label: 'Rock the bridge', sub: c.touch ? 'move to let go' : 'walk on to let go', go: () => { c.sound('act/creak', V(x, y0, r.z), { n: 2, gain: 0.8 }); c.sound('act/j_rope', V(x, y0 + 1, r.z), { n: 2, gain: 0.5 }); c.noise(V(x, y0, r.z), 6); c.think(pickOf(['Whoa — it swings!', 'The planks groan.', 'Don\'t look down. (I looked down.)']), 1.8); } }) });
      if (!h) return;
      for (const sd of [1, -1]) c.hands(sd > 0 ? (S.pos.x < r.x ? 1 : -1) : (S.pos.x < r.x ? -1 : 1), V(x, y0 + 0.97, r.z + sd * 0.66), { inT: 0.45, hold: Infinity, curl: 0.95 });
      c.later(() => c.sound('act/creak', V(x, y0, r.z), { n: 2, gain: 0.5 }), 0.3);
      c.later(() => h.on && c.think(r.b.name === 'N' ? 'The river\'s right under me… don\'t step on the rotten boards.' : 'The river\'s right under me.', 2.4), 1.0);
    },
  });

  // ================================================================ 9 · SIGNS
  const SIGNS = [
    { x: 39.36, y: 1.45, z: -94.92, yaw: -0.18 + Math.PI, d: -0.18, text: 'DANGER — CAVE CLOSED — HALVORSEN EXPEDITION' },
  ];
  A.registerSpot({
    id: 'jungle.sign', map: 'jungle', radius: 2.2,
    where: Wd => { const b = Wd.jungle && Wd.jungle.bridges && Wd.jungle.bridges[0]; const L = SIGNS.map(s => ({ x: s.x, z: s.z, y: s.y, yaw: s.yaw, floorY: 0, s }));
      if (b) L.push({ x: b.xb + 2.78, z: -41.55, y: b.yTop + 0.7, yaw: -Math.PI / 2, floorY: 0, s: { text: 'MAX 2 PEOPLE — BOARDS 9 + 14 ROTTEN — K.' } }); return L; },
    label: 'Read the sign', sub: c => c.rec.s.text.split(' — ')[0],
    use(c) { c.face(c.rec.x, c.rec.z); c.anim('Interact', { up: true, rate: 0.8 }); c.think(c.rec.s.text.replace(/ — /g, '. ') + '.', 3.2); },
  });

  // ================================================================ 10 · THE RIO LENTO: sound her horn
  A.registerSpot({
    id: 'jungle.horn', map: 'jungle', radius: 1.4, los: false,
    where: () => [{ x: 41.2, z: 137.0, y: 0.95, yaw: Math.PI / 2, floorY: 0.55, obj: ALL.hornObj || null }],
    label: 'Sound the boat\'s horn', sub: 'loud — everything for a mile will hear it',
    canUse: () => { const b = W() && W().boat; return !!(b && b.group && b.group.visible); },
    use(c) {
      const tog = ALL.toggle, p = V();
      const h = pose(c, 'stand', { at: { x: 41.2, z: 137.0, y: 0.95, yaw: Math.PI / 2, floorY: 0.55 }, pivot: { x: 40.85, z: 137.0 } });
      if (!h) return;
      let t = 0;
      c.hands(1, out => { if (!tog) return false; tog.getWorldPosition(out); out.y -= 0.12 * clamp((t - 0.4) / 0.2, 0, 1) * (t < 3.4 ? 1 : 0); return true; }, { inT: 0.4, hold: 3.3, out: 0.4, curl: 0.95 });
      c.tick(dt => (t += dt) < 4.2);
      c.later(() => { if (!h.on) return; if (tog) tog.getWorldPosition(p); c.sound('act/j_horn', V(44, 2.2, 138.5), { gain: 1.0, ref: 12, vary: 0 }); c.noise(V(44, 1, 138.5), 80); c.toast('BWAAAAAMP! Every zombie on the beach heard that.', 'warn', '📯'); }, 0.55);
      c.later(() => h.on && h.leave('done'), 4.0);
    },
  });

  // ================================================================ 11 · THE PLANE WRECK: the propeller, the cockpit, the engine
  const PL = (() => {
    const Q = PQ(PLANE.x, PLANE.z, PLANE.yaw), c0 = Math.cos(PLANE.yaw), s0 = Math.sin(PLANE.yaw), fwd = [c0, -s0];
    const [nx, nz] = Q(0.9, -2.6), prop = { x: nx + fwd[0] * 1.45, z: nz + fwd[1] * 1.45 };
    const [kx, kz] = Q(4.0, 1.3), [ex, ez] = Q(-1.2, 7.5), [sx, sz] = Q(-1.2, 6.4);
    return { prop, propStand: { x: prop.x + fwd[0] * 0.5, z: prop.z + fwd[1] * 0.5 }, propYaw: Math.atan2(-fwd[0], -fwd[1]),
      pit: { x: kx, z: kz, yaw: PLANE.yaw + Math.PI }, eng: { x: ex, z: ez }, engStand: { x: sx, z: sz } };
  })();
  A.registerSpot({
    id: 'jungle.plane', map: 'jungle', radius: 1.6,
    where: () => [
      { x: PL.prop.x, z: PL.prop.z, y: 1.25, yaw: PL.propYaw, floorY: 0, part: 'prop' },
      { x: PL.pit.x, z: PL.pit.z, y: 1.35, yaw: PL.pit.yaw, floorY: 0, part: 'pit' },
      { x: (PL.eng.x + PL.engStand.x) / 2, z: (PL.eng.z + PL.engStand.z) / 2, y: 0.5, yaw: faceTo(PL.engStand.x, PL.engStand.z, PL.eng.x, PL.eng.z), floorY: 0, part: 'eng' },
    ],
    label: c => ({ prop: 'Turn the propeller', pit: 'Look into the cockpit', eng: ALL.salvage ? 'The fallen engine' : 'Salvage the fallen engine' })[c.rec.part],
    sub: c => ({ prop: 'the bent prop on the wing', pit: 'crazed glass, a pilot\'s seat, dead dials', eng: ALL.salvage ? 'stripped' : 'there might be something in the engine bay' })[c.rec.part],
    reset() { ALL.salvage = false; },
    use(c) {
      const r = c.rec;
      if (r.part === 'prop') {
        const h = pose(c, 'stand', { at: { x: PL.prop.x, z: PL.prop.z, y: 1.25, yaw: PL.propYaw, floorY: 0 }, pivot: PL.propStand });
        if (!h) return;
        const tip = V(PL.prop.x, 1.6, PL.prop.z); let t = 0;
        c.hands(0, out => (out.copy(tip).add(V(0, -0.35 * clamp(t - 0.4, 0, 0.6), 0)), true), { inT: 0.4, hold: 1.1, out: 0.4, curl: 0.95 });
        c.tick(dt => (t += dt) < 2);
        c.later(() => c.sound('act/mp_creak', tip, { gain: 0.6, rate: 0.7 }), 0.45);
        c.later(() => { c.think('It shifts a hand\'s width… then sticks. Rusted solid.', 2.4); }, 1.3);
        c.later(() => h.on && h.leave('done'), 1.9);
      } else if (r.part === 'pit') {
        const h = pose(c, 'lean', { bend: 0.2, at: { x: r.x, z: r.z, y: 1.35, yaw: r.yaw, floorY: 0 }, back: 0.5 });
        if (!h) return;
        const glass = V(r.x, 1.45, r.z).addScaledVector(axes(r.yaw).F, 0.25);
        c.hands(0, glass, { inT: 0.45, hold: 2.6, out: 0.4, curl: 0.3 });
        c.later(() => { if (!h.on) return; c.SND.mech && c.SND.mech('switch', glass); const s = c.sound('act/j_static', glass, { gain: 0.2 }); c.later(() => s.stop(0.2), 0.6); }, 1.0);
        c.later(() => c.think(pickOf(['The radio crackles once and dies. The pilot\'s seat is empty — years empty.', 'Dials, vines, a rusted logbook. "PT-ROV, last flight…" The rest is mould.']), 3), 1.6);
        c.later(() => h.on && h.leave('done'), 3.2);
      } else {
        if (ALL.salvage) { c.think('Nothing left but rust.', 1.6); return; }
        const h = pose(c, 'crouch', { at: { x: r.x, z: r.z, y: 0.5, yaw: r.yaw, floorY: 0 }, pivot: PL.engStand });
        if (!h) return;
        const bay = V(PL.eng.x, 0.6, PL.eng.z).lerp(V(PL.engStand.x, 0.6, PL.engStand.z), 0.35); let t = 0;
        c.hands(1, out => (out.copy(bay).add(V(0.06 * Math.sin(t * 6), 0, 0)), true), { inT: 0.4, hold: 2.2, out: 0.4, curl: 0.9 });
        c.hands(-1, out => (out.copy(bay).add(V(-0.15, 0.1, 0.05)), true), { inT: 0.45, hold: 2.0, out: 0.4, curl: 0.8 });
        c.tick(dt => (t += dt) < 3);
        c.later(() => c.sound('act/m_scrape', bay, { n: 2, gain: 0.5 }), 0.6);
        c.later(() => c.sound('r/metal_hit', bay, { n: 4, gain: 0.3 }), 1.7);
        c.later(() => { if (!h.on) { c.think('Didn\'t get it loose.', 1.4); return; } ALL.salvage = true; c.addItem('battery', 1); c.toast('Pulled a sealed battery pack out of the engine bay', 'good', '🔋'); h.leave('done'); }, 2.6);
      }
    },
  });

  // ================================================================ 12 · THE RUINS: the carved heads, the skulls on the altar
  const HEADS = [[70, -2, 0.4], [96, -4, -0.6]];
  A.registerSpot({
    id: 'jungle.ruin', map: 'jungle', radius: 1.7,
    where: () => [
      ...HEADS.map(([x, z, yaw]) => ({ x: x + Math.sin(yaw) * 1.2, z: z + Math.cos(yaw) * 1.2, y: 1.3, yaw: yaw + Math.PI, floorY: 0, part: 'head' })),
      { x: 92.8, z: -25.05, y: 0.98, yaw: Math.PI, floorY: 4.8, part: 'skull' },
    ],
    label: c => c.rec.part === 'head' ? 'Touch the carved face' : 'Pick up a skull',
    sub: c => c.rec.part === 'head' ? 'weathered basalt, older than anyone knows' : 'on the altar — set out on purpose',
    use(c) {
      const r = c.rec, { F } = axes(r.yaw), p = V(r.x, r.floorY + r.y, r.z).addScaledVector(F, 0.35);
      if (r.part === 'head') {
        const h = pose(c, 'stand', { at: { x: r.x, z: r.z, y: r.y, yaw: r.yaw, floorY: 0 }, back: 0.35 });
        if (!h) return;
        c.hands(0, p, { inT: 0.5, hold: 1.8, out: 0.5, curl: 0.1 });
        c.later(() => c.think(pickOf(['Cold stone. The eyes are worn smooth by a thousand years of rain.', 'Someone carved this with stone tools. It\'s watching the river.', 'Moss in the mouth. Its lips are open, like it\'s about to speak.']), 3), 0.9);
        c.later(() => h.on && h.leave('done'), 2.6);
      } else {
        const h = pose(c, 'lean', { bend: 0.35, at: { x: r.x, z: r.z, y: r.y, yaw: r.yaw, floorY: r.floorY }, back: 0.45 });
        if (!h) return;
        const sk = V(r.x - 0.1, r.floorY + 0.98, r.z - 0.55);
        c.hands(1, out => (out.copy(sk), true), { inT: 0.5, hold: 0.6, out: 0.4, curl: 0.9 });
        c.later(() => c.hands(1, out => (out.copy(sk).add(V(0.05, 0.35, 0.3)), true), { inT: 0.4, hold: 1.4, out: 0.6, curl: 0.9 }), 0.9);
        c.later(() => c.sound('act/mp_lid', sk, { n: 2, gain: 0.25, rate: 1.4 }), 0.6);
        c.later(() => c.think('Old. Very old. Someone laid these here, facing the cave… I\'ll put it back.', 3), 1.3);
        c.later(() => c.sound('act/mp_lid', sk, { n: 2, gain: 0.2, rate: 1.5 }), 2.9);
        c.later(() => h.on && h.leave('done'), 3.3);
      }
    },
  });

  // ================================================================ 13 · THE CAMP STOVE under the mess tarp: brew coffee
  A.registerSpot({
    id: 'jungle.coffee', map: 'jungle', radius: 1.5,
    where: () => [{ x: 65.45, z: 100.05, y: 0.95, yaw: Math.PI, floorY: 0 }],
    label: 'Brew coffee on the camp stove', sub: c => now() - ALL.coffeeT < 60 ? 'you just had one' : 'the kettle\'s still full — a hot mug picks you up',
    reset() { ALL.coffeeT = -99; },
    use(c) {
      const stove = V(65.55, 0.88, 100.0), kettle = V(65.4, 0.95, 100.0);
      const h = pose(c, 'lean', { bend: 0.25, at: { x: 65.45, z: 100.05, y: 0.95, yaw: Math.PI, floorY: 0 }, pivot: { x: 65.45, z: 100.85 } });
      if (!h) return;
      c.hands(1, stove.clone().add(V(0.12, -0.02, 0.15)), { inT: 0.4, hold: 0.6, out: 0.3, curl: 0.5 });
      c.later(() => { c.sound('act/j_match', stove, { n: 2, gain: 0.5 }); c.SND.ignite && (() => { try { c.SND.ignite(stove); } catch { } })(); }, 0.4);
      const boil = c.later(() => c.sound('act/j_sizzle', stove, { gain: 0.18, rate: 0.6 }), 1.1);
      void boil;
      c.later(() => { if (!h.on) return; c.hands(-1, kettle, { inT: 0.35, hold: 1.0, out: 0.3, curl: 0.95 }); c.sound('act/d_pour', kettle, { gain: 0.45, rate: 1.2 }); }, 2.6);
      c.later(() => {
        if (!h.on) { c.think('Left the kettle on the stove.', 1.4); return; }
        h.leave('done');
        c.later(() => { c.anim('Consume', { up: true }); ALL.coffeeT = now(); c.buff('coffee', 120, { label: 'Hot coffee', icon: '☕', stamina: 3, speed: 1.05, noWinded: true }); c.toast('Hot black coffee — you feel wide awake', 'good', '☕'); }, 0.5);
      }, 3.9);
    },
  });

  // ================================================================ 14 · EVERY PALM: shake it for a coconut
  A.registerSpot({
    id: 'jungle.palm', map: 'jungle', radius: 1.25,
    where: Wd => Wd.boxes.filter(b => b.mat === 'wood' && !b.brk && ((Math.abs(b.hx - 0.28) < 1e-3 && Math.abs(b.hz - 0.28) < 1e-3) || (Math.abs(b.hx - 0.25) < 1e-3 && Math.abs(b.hz - 0.25) < 1e-3 && b.y1 - b.y0 > 4.5))).map((b, i) => ({ x: b.x, z: b.z, y: 1.3, yaw: 0, floorY: gY(b.x, b.z), id: i })),
    label: c => ALL.coconuts.has(c.rec.id) ? 'Shake the palm' : 'Shake the palm for a coconut',
    sub: c => ALL.coconuts.has(c.rec.id) ? 'nothing left up there' : 'coconut water — sweet and cold',
    reset() { ALL.coconuts.clear(); },
    use(c) {
      const r = c.rec, S = c.S; let dx = S.pos.x - r.x, dz = S.pos.z - r.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
      const yaw = Math.atan2(-dx, -dz), trunk = V(r.x + dx * 0.24, r.floorY + 1.35, r.z + dz * 0.24);
      const h = pose(c, 'stand', { at: { x: r.x + dx * 0.3, z: r.z + dz * 0.3, y: 1.3, yaw, floorY: r.floorY }, pivot: { x: r.x + dx * 0.72, z: r.z + dz * 0.72 } });
      if (!h) return;
      let t = 0; const sx = -dz, sz = dx;
      c.hands(1, out => (out.copy(trunk).add(V(sx * 0.12, 0.05 * Math.sin(t * 14), sz * 0.12)), true), { inT: 0.35, hold: 1.6, out: 0.35, curl: 0.95 });
      c.hands(-1, out => (out.copy(trunk).add(V(-sx * 0.12, 0.05 * Math.sin(t * 14 + 1), -sz * 0.12)), true), { inT: 0.35, hold: 1.6, out: 0.35, curl: 0.95 });
      c.tick(dt => (t += dt) < 2.4);
      c.later(() => c.sound('r/rummage', V(r.x, r.floorY + 5, r.z), { n: 29, gain: 0.5, ref: 5 }), 0.4);
      const had = ALL.coconuts.has(r.id); ALL.coconuts.add(r.id);
      c.later(() => {
        if (had || Math.random() < 0.3) { c.think(had ? 'Nothing left up there.' : 'No coconuts on this one.', 1.6); return; }
        const land = V(r.x + dx * 0.6 + sx * 0.5, r.floorY + 0.1, r.z + dz * 0.6 + sz * 0.5);
        c.sound('act/mp_board', land, { n: 2, gain: 0.6 }); c.noise(land, 4);
        const f = H.fx && H.fx(); if (f && f.dust) f.dust(land, 5, [0.6, 0.5, 0.35], 0.25);
        c.later(() => { if (!h.on) { c.think('A coconut! (left it on the sand)', 1.5); return; } h.leave('done'); c.later(() => { c.anim('Consume', { up: true }); c.buff('coconut', 40, { label: 'Coconut water', icon: '🥥', stamina: 4, heal: 0.3 }); c.toast('Cracked open a coconut — sweet, cold coconut water', 'good', '🥥'); }, 0.4); }, 0.7);
      }, 1.4);
      c.later(() => h.on && h.leave('done'), 3.4);
    },
  });

  // ================================================================ 15 · EVERY BUSH: crouch down inside it and hide
  // [mob] crouched in a bush the lens sits inside the leaves: cut by the near plane they made a dark, hard-edged band
  // over the bottom of the screen (phones). While the camera is within ~0.6 m of the bush, its leaves are hidden.
  const BL = { b: null, fy: 0, hid: false, tick: null }, BZ = new THREE.Matrix4().makeScale(0, 0, 0);
  // [push-i] is a bush's middle inside something solid and tall (a tree trunk, a wall): no hiding spot there
  const inSolid = (Wd, b) => (Wd.boxes || []).some(o => { if (o.off || o.brk || o.mat === 'leaves' || o.y1 - o.y0 < 1.2 || Math.abs(o.x - b.x) > o.r + 0.4 || Math.abs(o.z - b.z) > o.r + 0.4) return false; const dx = b.x - o.x, dz = b.z - o.z, lx = dx * o.c - dz * o.s, lz = dx * o.s + dz * o.c; return Math.abs(lx) < o.hx + 0.35 && Math.abs(lz) < o.hz + 0.35; });   // [push-i]
  function bushShow(b, hide) {
    if (!b || b.broken || b.T) return;
    for (const pt of [...(b.parts || []), ...(b.phase ? [] : b.bparts || [])]) { const im = pt.L && pt.L.im; if (!im) continue; im.setMatrixAt(pt.i, hide ? BZ : pt.m0); im.instanceMatrix.needsUpdate = true; }
  }
  function bushLens(b, fy = 0) {
    if (BL.b && BL.hid) bushShow(BL.b, false);
    BL.b = b; BL.fy = fy; BL.hid = false;
    if (b && !BL.tick) BL.tick = A.tick(() => {
      if (!BL.b) { BL.tick = null; return false; }
      const cam = A.camera; if (!cam) return;
      const b2 = BL.b, rr = (b2.spread || 0.5) + 0.6, near = Math.hypot(cam.position.x - b2.x, cam.position.z - b2.z) < rr && cam.position.y < BL.fy + (b2.h || 1.2) + 0.6;
      if (near !== BL.hid) { BL.hid = near; bushShow(b2, near); }
    });
  }
  A.registerSpot({
    id: 'jungle.bush', map: '*', radius: 1.4, los: false,   // [all-i] every bush on every map hides you the same
    where: Wd => (Wd.breakables || []).filter(b => b.kind === 'bush' && !inSolid(Wd, b)).map(   // [push-i] not the bushes planted inside a giant tree's trunk / a wall (the camera sat in bark)
      b => ({ x: b.x, z: b.z, y: 0.6, yaw: 0, floorY: gY(b.x, b.z), b })),
    label: 'Hide in the bush', sub: c => c.G.phase === 'outbreak' ? 'if they didn\'t see you dive in, they lose you' : 'crouch down in the leaves',
    canUse: (G, P, c) => { if (c.rec.b.broken) return false; const I = c.spot; if (I.dupe == null) I.dupe = c.map !== 'jungle' && A.find.spots('more.hide').some(o => Math.hypot(o.x - I.x, o.z - I.z) < 1.6); return !I.dupe; },   // [all-i] (more.js already hides you in this one)
    use(c) {
      const r = c.rec, S = c.S, C = c.C, Zs = (ZA().Z && ZA().Z.list) || [];
      const yaw = S.yaw, out = { x: S.pos.x, z: S.pos.z }, seen = Zs.filter(u => u.alive && u.s && u.z && u.z.state === 'chase' && u.s.pos.distanceTo(S.pos) < 6);
      const h = pose(c, 'crouch', { at: { x: r.x, z: r.z, y: 0.4, yaw, floorY: r.floorY }, pivot: { x: r.x, z: r.z }, stand: out,
        prompt: () => ({ label: 'Come out of the bush', sub: seen.length ? 'it saw you dive in…' : (c.touch ? 'or move the stick' : 'or just walk out'), go: () => c.leave('use') }),
        onLeave() { if (C && ALL.bush === h) { C.ignoreP = ALL.bushWas || false; ALL.bush = null; } bushLens(null); c.sound('r/rummage', V(r.x, r.floorY + 0.5, r.z), { n: 29, gain: 0.35 }); } });
      if (!h) return;
      bushLens(r.b, r.floorY);   // [mob]
      c.sound('r/rummage', V(r.x, r.floorY + 0.5, r.z), { n: 29, gain: 0.45 });
      const f = H.fx && H.fx(); if (f && f.dust) f.dust(V(r.x, r.floorY + 0.8, r.z), 6, [0.25, 0.4, 0.15], 0.3);
      if (C && !seen.length) { ALL.bushWas = !!C.ignoreP; C.ignoreP = true; ALL.bush = h; }
      c.later(() => c.think(seen.length ? 'It saw me dive in!' : pickOf(['Leaves in my face. Stay still.', 'Quiet… quiet…', 'Nobody can see me in here.']), 2.2), 0.6);
    },
  });

  // ================================================================ 16 · THE CAVE: the dinghy, the glowing crystals
  A.registerSpot({
    id: 'jungle.dinghy', map: 'jungle', radius: 1.6,
    where: () => { const a = faceTo(-15.5, -121.5, -7, -130); return [{ x: -15.5 - Math.sin(a) * 0.45, z: -121.5 - Math.cos(a) * 0.45, y: 0.46, yaw: a, floorY: 0 }]; },
    label: 'Sit in the dinghy', sub: 'the team\'s rubber boat, pulled up on the shore',
    use(c) {
      const r = c.rec;
      const h = pose(c, 'sit', { at: { x: r.x, z: r.z, y: 0.46, yaw: r.yaw, floorY: 0 }, sub: 'look out over the glowing lake' });
      if (!h) return;
      c.sound('act/mp_springs', V(r.x, 0.3, r.z), { gain: 0.15, rate: 0.6 });
      c.later(() => h.on && c.think('The lake glows green from somewhere deep down. No oars. Probably for the best.', 3), 1.2);
    },
  });
  A.registerSpot({
    id: 'jungle.crystal', map: 'jungle', radius: 1.5,
    where: () => [{ x: 90.2, z: -119.2, y: 0.2, yaw: Math.PI, floorY: 0.12 }],
    label: 'Touch the glowing crystals', sub: 'the mineral that leaked here — warm, faintly humming',
    use(c) {
      const r = c.rec, p = V(r.x, 0.2, r.z - 0.35);
      const h = pose(c, 'crouch', { at: { x: r.x, z: r.z, y: 0.2, yaw: r.yaw, floorY: 0.12 }, back: 0.5 });
      if (!h) return;
      c.hands(1, p, { inT: 0.6, hold: 0.8, out: 0.3, curl: 0.2 });
      c.later(() => { c.sound('r/glass', p, { n: 3, gain: 0.08, rate: 1.6 }); c.think('Warm! It tingles through my glove. I\'m NOT touching that again.', 2.8); }, 0.9);
      c.later(() => h.on && h.leave('done'), 1.9);
    },
  });

  // ================================================================ 17 · SKIM STONES (the sea, the river, the cave lake)
  A.registerSpot({
    id: 'jungle.skim', map: 'jungle', radius: 1.5,
    where: Wd => {
      const pts = [], ok = (x, z) => (!Wd.walkable || Wd.walkable(x, z)) && A.spaceFree(x, z, 1.2);
      // the beach: the last dry, walkable sand before the sea (two places, well away from the dock and the camp)
      for (const x0 of [8, 96, -40]) for (let z = 118; z > 108; z -= 0.4) { const y = gY(x0, z); if (y > -0.3 && ok(x0, z)) { pts.push({ x: x0, z, y: 0.9, yaw: 0, floorY: y, wy: -0.56, dir: 0 }); break; } }
      // the river: the east bank, 15 m upstream of the south bridge
      for (const d of [7.4, 7.9, 8.4]) { const z = 40, x = RX(z) + d; if (ok(x, z) && gY(x, z) > -0.3) { pts.push({ x, z, y: 0.9, yaw: -Math.PI / 2, floorY: gY(x, z), wy: -0.55, dir: -Math.PI / 2 }); break; } }
      // the underground lake, from its east shore
      { const x = 3.8, z = -128.5; pts.push({ x, z, y: 0.9, yaw: -Math.PI / 2 - 0.15, floorY: 0, wy: 0.05, dir: -Math.PI / 2 - 0.15 }); }
      return pts;
    },
    label: 'Skim a stone', sub: () => ALL.skim ? `best: ${ALL.skim} skips` : 'pick a flat one — how many skips?',
    reset() { ALL.skim = 0; },
    use(c) {
      const r = c.rec, dir = r.dir, fwd = V(Math.sin(dir), 0, Math.cos(dir));
      const h = pose(c, 'stand', { at: { x: r.x, z: r.z, y: 0.9, yaw: dir, floorY: r.floorY }, pivot: { x: r.x, z: r.z } });
      if (!h) return;
      c.anim('OverhandThrow', { up: true, rate: 1.1 });
      const n = Math.max(0, Math.round(rnd(-0.5, 3) + Math.random() * Math.random() * 6));
      let x = r.x + fwd.x * 4, z = r.z + fwd.z * 4, step = 2.6, t0 = 0.55;
      for (let i = 0; i <= n; i++) {
        const px = x, pz = z, last = i === n;
        c.later(() => { const p = V(px, r.wy, pz); c.sound('act/j_plop', p, { n: 2, gain: last ? 0.6 : 0.35, rate: last ? 1 : 1.6, ref: 4 }); const f = H.fx && H.fx(); if (f && f.dust) f.dust(V(px, r.wy + 0.02, pz), last ? 6 : 3, [0.78, 0.84, 0.84], last ? 0.3 : 0.15); }, t0);
        t0 += 0.18 + 0.05 * i; x += fwd.x * step; z += fwd.z * step; step *= 0.78;
      }
      c.later(() => { const best = n > ALL.skim; if (best) ALL.skim = n; c.toast(n ? `${n} skip${n > 1 ? 's' : ''}!${best && n > 2 ? ' New best!' : ''}` : 'Plop. Straight in.', n > 3 ? 'good' : 'grey', '🪨'); if (h.on) h.leave('done'); }, t0 + 0.3);
    },
  });
}
