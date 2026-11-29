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
}
