// Zombie_Apocalypse — BLACKWATER PRISON (map 'prison').
// A maximum-security state penitentiary on a bend of the Blackwater River. A 200 × 200 m compound inside a 6 m
// concrete wall topped with razor wire, five guard towers you can climb, and inside:
//   · A BLOCK (west) and B BLOCK (east): two-tier cell houses, 48 cells a tier, steel stairs, mesh-railed walkways,
//     an octagonal officers' "bubble" in the middle of each dayroom
//   · THE YARD: basketball court, the weight pile, bleachers, the handball wall — all behind a razor-wire fence
//   · the north row: LAUNDRY (with the pump room and the old storm sewer), the DINING HALL and kitchen,
//     the INFIRMARY (where it starts), the VOCATIONAL SHOP
//   · the SEGREGATION UNIT (solitary) between the yard and the north row
//   · ADMINISTRATION (south, two floors): lobby, visiting room, Control, and upstairs the WARDEN'S OFFICE
//   · outside: the gatehouse, staff car park, the sally-port road, the warden's helipad, the river and the sewer
//     outfall, the woods and the water tower
// Everything axis-aligned is built from merged boxes; bars and razor wire are instanced. Story: prison.story.js.
import { prisonMats, prisonDecor, geos, frame, decal, bunk, toiletSink, messTable, hospitalBed, washer, workbench, weightBench, desk, lockers, sign, strip, rng, officeChair, laundryCart, yardBench, cone, blinds } from './prison.kit.js';   /* [details] */   // [fix100] officeChair

import { ITEMS } from '../loot.js';
import { wetGround } from './decor.js';   // [gfx] puddles, oil and grime on the yard and the roads
const hasItem = id => !!(ITEMS && ITEMS[id]);

// ---------------------------------------------------------------- the plan (world metres; y up; north = −z)
export const WALL = { x0: -100, z0: -100, x1: 100, z1: 100, h: 6, t: 0.8 };
export const BLD = {
  admin: { x: 0, z: 84, w: 44, d: 20 },
  blockA: { x: -70, z: -5, w: 28, d: 80 },
  blockB: { x: 70, z: -5, w: 28, d: 80 },
  laundry: { x: -67, z: -78, w: 30, d: 24 },
  dining: { x: -22, z: -78, w: 40, d: 24 },
  infirmary: { x: 24, z: -78, w: 32, d: 24 },
  shop: { x: 67, z: -78, w: 30, d: 24 },
  seg: { x: 0, z: -44, w: 26, d: 12 },
  gatehouse: { x: 0, z: 108, w: 10, d: 7 },
};
export const YARD = { x0: -40, z0: 4, x1: 40, z1: 62 };
export const SPOTS = {
  guardStart: { x: 0, z: 79, yaw: Math.PI },
  inmateStart: { x: 57.6, z: -9.5, yaw: Math.PI / 2 },
  control: { x: 14, z: 84 }, warden: { x: 14, z: 83.5, y: 3.8 }, radio: { x: 14.6, z: 85.8, y: 3.8 },
  infirmary: { x: 24, z: -74 }, infirmaryBed: { x: 11, z: -88.5 },
  laundry: { x: -62, z: -76 }, sewerGrate: { x: -80.4, z: -80 }, kitchen: { x: -22, z: -86 },
  yard: { x: 0, z: 30 }, tower3: { x: 94, z: -94, y: 8.6 },
  outfall: { x: -140.5, z: -80 }, boat: { x: -147, z: -80 },
  helipad: { x: 80, z: 130 }, gate: { x: 44, z: 100 }, visiting: { x: -14, z: 84 }, seg: { x: 0, z: -41 },
};

export function buildMap(K) {
  const { MAT, THREE } = K;
  K.bounds(-158, -150, 158, 158);
  /* [design] Blackwater's own air: a cold, low grey overcast taken in full (the blue day sky came through), a blue-grey haze */
  if (K.W && K.W.PRESETS && K.W.PRESETS.prison) Object.assign(K.W.PRESETS.prison, { zen: 0x5c6672, hor: 0xa6acb2, fog: 0x99a1a8, full: true, cloud: 0.86, fogMul: 1.1 });
  K.preset('prison');
  prisonMats(K);
  const G = geos(), R = rng(1931), W = K.W;
  const { D, PA } = prisonDecor(K);   // designed fronts: kitchens, vending machines, shelves, the Control console
  const notes = [];
  W.spots = SPOTS; W.gates = [];
  // the few real point lights (cell blocks, laundry, sewer, infirmary, Control): kept so the failing power can dim them
  const plights = [], towerLamps = [];
  // [fix100] fy: the floor under it gets a soft pool of ceiling fill light at night (null: none)
  const lt = (x, y, z, col, int, dist, fy = 0) => { const l = K.light(x, y, z, col, int, dist); if (l) { l.userData.base = l.intensity; plights.push(l); } if (fy !== null) { const q = Math.min(dist * 0.8, 16); decal(K, x, fy + 0.045, z, q, q, 0, 'pPoolC'); } return l; };
  let outbreakIt = null;   // the infirmary's outbreak layer: once it's showing, the power is going bad
  // ---- tiny helpers (axis-aligned extents) ----
  const bx = (x0, y0, z0, x1, y1, z1, mat) => K.box((x0 + x1) / 2, y0, (z0 + z1) / 2, Math.abs(x1 - x0) / 2, y1, Math.abs(z1 - z0) / 2, 0, mat);
  const so = (x0, z0, x1, z1, y1, surf = 'concrete', y0 = 0, extra = {}) => K.solid((x0 + x1) / 2, (z0 + z1) / 2, Math.abs(x1 - x0) / 2, Math.abs(z1 - z0) / 2, 0, y1, surf, y0, extra);
  const bs = (x0, y0, z0, x1, y1, z1, mat, surf = 'concrete', extra = {}) => { bx(x0, y0, z0, x1, y1, z1, mat); return so(x0, z0, x1, z1, y1, surf, y0, extra); };
  const loot = (kind, x, z, y, label, yaw = 0, H = null, extra = {}) => K.container(kind, x, z, y, label, yaw, H, extra);
  const fixed = (...ids) => ids.filter(([id]) => hasItem(id));
  const note = (id, x, z, y = 0.8) => notes.push({ x, z, y, id });
  // a flight of stairs with guards along both sides (so nobody walks into it from the side, or under its high end)
  const flight = (x, z, yaw, w, len, ya, yb, mat = 'pTread', o = {}) => {
    const ra = K.stairs(x, z, yaw, w, len, ya, yb, mat, { open: true, ...o });
    for (const sd of [-1, 1]) { const [px, pz] = frame(x, z, yaw)(sd * (w / 2 + 0.06), 0); K.solid(px, pz, 0.04, len / 2, yaw, Math.max(ya, yb) + 1.0, 'metal', 0, { window: true, navSkip: true }); }
    // [fix100] solid under the flight wherever there's headroom to walk in beneath it (its top stays under the treads)
    if (o.open !== false) for (let i = 1; i < 4; i++) { const lo = ya + (yb - ya) * i / 4 - 0.12; if (lo < 0.4) continue; const [px, pz] = frame(x, z, yaw)(0, -len / 2 + len * (i + 0.5) / 4); K.solid(px, pz, w / 2, len / 8, yaw, lo, 'metal', 0, { navSkip: true }); }
    return ra;
  };
  // a mesh-and-rail barrier (walkways, landings): drawn rails + posts + mesh, solid from y0 to y0+1.1
  const railing = (x0, z0, x1, z1, y0, mesh = true) => {
    const L = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(-(z1 - z0), x1 - x0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    K.box(cx, y0 + 1.04, cz, L / 2, y0 + 1.1, 0.03, yaw, 'pRail');
    K.box(cx, y0 + 0.5, cz, L / 2, y0 + 0.54, 0.02, yaw, 'pRail');
    K.box(cx, y0, cz, L / 2, y0 + 0.12, 0.012, yaw, 'pBars');
    if (mesh) K.box(cx, y0 + 0.12, cz, L / 2, y0 + 1.04, 0.004, yaw, f => f === 'pz' ? 'chainlink' : null);
    const n = Math.max(1, Math.round(L / 2));
    for (let i = 0; i <= n; i++) { const t = i / n, px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t; K.box(px, y0, pz, 0.03, y0 + 1.1, 0.03, yaw, 'pRail'); }
    K.solid(cx, cz, L / 2, 0.05, yaw, y0 + 1.1, 'metal', y0, { window: true });
  };
  // a tall chain-link fence with razor wire on top (the yard, the sally port): not vaultable
  const fence = (x0, z0, x1, z1, h = 3.8, coil = true) => {
    const L = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(-(z1 - z0), x1 - x0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    K.box(cx, 0.05, cz, L / 2, h, 0.004, yaw, f => f === 'pz' ? 'chainlink' : null);
    K.box(cx, h - 0.05, cz, L / 2, h, 0.03, yaw, 'pBars'); K.box(cx, 0.05, cz, L / 2, 0.1, 0.02, yaw, 'pBars');
    const n = Math.max(1, Math.round(L / 3));
    for (let i = 0; i <= n; i++) { const t = i / n, px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t; K.xadd(G.pipe, MAT.pBars, K.mat4(px, 0, pz, 0, 0.045, h + 0.5, 0.045)); }
    if (coil) for (let i = 0; i < Math.floor(L / 2); i++) { const t = (i + 0.5) / Math.floor(L / 2); K.inst(G.coil, MAT.pRazor, K.mat4(x0 + (x1 - x0) * t, h - 0.25, z0 + (z1 - z0) * t, yaw, 1, 0.8, 0.8), false); }   // [fix100] no shadow
    K.solid(cx, cz, L / 2, 0.06, yaw, h + 0.6, 'metal', 0, { window: true });
    for (const [ex, ez] of [[x0, z0], [x1, z1]]) W.navBlocks.push({ x: ex, z: ez, hx: 0.3, hz: 0.3, c: 1, s: 0, r2: 0.18 });   // [fix100] zombies don't clip the post at a gap end
  };
  // a keycard gate: a sliding barred gate. It stands OPEN (slid back) unless main.js calls W.lockGates()
  // (when keycards are wired up); W.openGate(g) slides it back again. needs: item id.
  const gate = (x, z, yaw, w, h, needs, name) => {
    const g2 = new THREE.Group();
    const bars = new THREE.InstancedMesh(G.bar, MAT.pBars, Math.ceil(w / 0.12) + 4);
    let k = 0; const M = new THREE.Matrix4();
    for (let lx = 0.06; lx < w; lx += 0.12) bars.setMatrixAt(k++, M.compose(new THREE.Vector3(lx, 0, 0), new THREE.Quaternion(), new THREE.Vector3(1.2, h, 1.2)));
    for (const y of [0.08, h / 2, h - 0.06]) bars.setMatrixAt(k++, M.compose(new THREE.Vector3(0, y, 0), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2), new THREE.Vector3(2.4, w, 2.4)));
    bars.count = k; bars.castShadow = true; g2.add(bars);
    const [hx0, hz0] = frame(x, z, yaw)(-w / 2, 0);   // the hinge end
    g2.position.set(hx0, 0, hz0); g2.rotation.y = yaw; K.level.add(g2);
    const box = K.solid(x, z, w / 2, 0.06, yaw, h, 'metal', 0, { window: true, off: true });
    const reader = frame(x, z, yaw)(w / 2 + 0.35, 0.2);
    K.box(reader[0], 1.2, reader[1], 0.07, 1.4, 0.03, yaw, f => f === 'pz' || f === 'nz' ? 'pRed' : 'black');
    const G1 = { name, needs, x, z, yaw, w, box, group: g2, open: true, reader: { x: reader[0], z: reader[1] } };
    const place = () => { g2.rotation.y = yaw + (G1.open ? Math.PI / 2 * 0.95 : 0); box.off = G1.open; };
    G1.place = place; place();
    W.gates.push(G1);
    return G1;
  };
  W.lockGates = () => { for (const g of W.gates) { g.open = false; g.place(); } };
  W.openGate = g => { g.open = true; g.place(); };
  const gNear = (g, x, z, r) => Math.hypot(g.reader.x - x, g.reader.z - z) < r || Math.hypot(g.x - x, g.z - z) < r;
  W.gateNear = (x, z, r = 1.6) => W.gates.find(g => !g.open && gNear(g, x, z, r)) || W.gates.find(g => gNear(g, x, z, r)) || null;   // (a gate with several locks: the next one still shut)
  // one barred gate with several card readers: each lock is its own entry in W.gates (main.js opens them one at a
  // time, each with its own card); the bars only slide back once every lock is open
  const multiGate = (g0, more) => {
    const locks = [g0];
    for (const [needs, name] of more) { const L = { name, needs, x: g0.x, z: g0.z, yaw: g0.yaw, w: g0.w, box: g0.box, group: g0.group, open: true, reader: g0.reader }; locks.push(L); W.gates.push(L); }
    const place = () => { const op = locks.every(l => l.open); g0.group.rotation.y = g0.yaw + (op ? Math.PI / 2 * 0.95 : 0); g0.box.off = op; };
    for (const l of locks) l.place = place;
    place();
    return locks;
  };

  // ================================================================ ground
  K.groundKind('grass');
  K.region(-100, -100, 100, 100, 'dirt', 'gravel', 0.45);
  // the patrol road inside the wall, the walks between buildings
  for (const [x0, z0, x1, z1] of [[-99.6, -99.6, 99.6, -93], [-99.6, 93, 99.6, 99.6], [-99.6, -93, -93, 93], [93, -93, 99.6, 93]]) K.slab(x0, z0, x1, z1, 'drive', 'concrete');
  for (const [x0, z0, x1, z1] of [[-2.5, 62, 2.5, 74], [-2.5, -38, 2.5, 4], [-56, 13, -40, 17], [40, 13, 56, 17], [-90, -66, 90, -60], [-2.5, -60, 2.5, -50], [-56, -60, -50, 40], [50, -60, 56, 40], [-56, 40, -40.2, 46], [40.2, 40, 56, 46], [24, 62.2, 30, 74], [-30, 62.2, -24, 74]]) K.slab(x0, z0, x1, z1, 'drive', 'concrete');
  K.slab(36, 62, 52, 100, 'road', 'asphalt');   // the service road from the sally port
  K.slab(-60, 112, 32, 152, 'road', 'asphalt'); K.slab(38, 100.4, 50, 158, 'road', 'asphalt'); K.slab(32, 120, 38, 140, 'road', 'asphalt');
  K.slab(-8, 100.4, 8, 112, 'walk', 'concrete');
  // [gfx] last night's rain: puddles in the low spots of the yard, the patrol road and the car park (near-mirror water
  // that takes the sky by day and the floodlights at night), oil under where the vans park, grime by the doors
  { const WG = wetGround(K), wr = rng(8812), rr = (a, b) => a + wr() * (b - a);
    const pud = (x0, z0, x1, z1, n, s0, s1, kind = 'water') => { for (let i = 0; i < n; i++) { const s = rr(s0, s1); WG.puddle(rr(x0, x1), rr(z0, z1), s * rr(1, 1.8), s, wr() * 6.28, 0.02, kind); } };
    pud(-38, 6, 38, 60, 26, 1.2, 3.4);                                    // the yard
    pud(-98, -98, 98, -94, 10, 1.0, 2.4); pud(-98, 94, 98, 98.6, 10, 1.0, 2.4); pud(-98.6, -92, -94, 92, 10, 1.0, 2.2); pud(94, -92, 98.6, 92, 10, 1.0, 2.2);   // the patrol road
    pud(37, 63, 51, 99, 7, 1.2, 2.8); pud(-58, 113, 30, 151, 16, 1.4, 3.6); pud(39, 101, 49, 156, 7, 1.2, 2.6);           // the service road, the car park
    pud(-90, -65, 90, -61, 8, 0.8, 1.8); pud(-55.5, -59, -50.5, 39, 6, 0.8, 1.6); pud(50.5, -59, 55.5, 39, 6, 0.8, 1.6);  // the walks
    for (let i = 0; i < 14; i++) { const x = -53 + i * 6; if (wr() < 0.7) WG.stain(x + rr(-0.6, 0.6), 119 + rr(-0.5, 0.5), rr(1.2, 2.0), wr() * 6.28, 0.02, 'oil'); if (wr() < 0.6) WG.stain(x + rr(-0.6, 0.6), 134 + rr(-1, 1), rr(1.2, 2.0), wr() * 6.28, 0.02, 'oil'); }
    for (let i = 0; i < 10; i++) WG.stain(rr(38, 50), rr(64, 98), rr(1.0, 2.4), wr() * 6.28, 0.02, 'oil');
  }
  // parking bays
  for (let i = 0; i < 14; i++) { const x = -56 + i * 6; bx(x - 0.06, 0.02, 116, x + 0.06, 0.03, 122, 'roadWhite'); bx(x - 0.06, 0.02, 146, x + 0.06, 0.03, 152, 'roadWhite'); bx(x - 0.06, 0.02, 128, x + 0.06, 0.03, 140, 'roadWhite'); }
  bx(-58, 0.02, 133.94, 28, 0.03, 134.06, 'roadWhite');
  bx(43.9, 0.02, 101, 44.1, 0.03, 158, 'roadLine');

  // ================================================================ the perimeter wall
  const WT = WALL.t, WH = WALL.h;
  const pw = (x0, z0, x1, z1, openings) => K.wall(x0, z0, x1, z1, { h: WH, t: WT, mat: 'pWall', inMat: 'pWall', capMat: 'pWall', surf: 'concrete', openings });
  pw(-100.4, -100, 100.4, -100, []);
  pw(100.4, 100, -100.4, 100, [{ at: 0, w: 1.1, door: true, col: 0x4a5058, hp: 2000, dir: 1 }, { at: -44, w: 9, top: WH }]);   // the staff door (to the gatehouse), the sally port
  pw(-100, 100, -100, -100, [{ at: 80, w: 3.6, top: 2.7 }]);   // the storm sewer goes under here (z = −80)
  pw(100, -100, 100, 100, []);
  // coping, and razor wire coiled all the way along the top
  for (const [x0, z0, x1, z1] of [[-100.4, -100, 100.4, -100], [-100.4, 100, 100.4, 100], [-100, -100, -100, 100], [100, -100, 100, 100]]) {
    const L = Math.hypot(x1 - x0, z1 - z0), yaw = Math.atan2(-(z1 - z0), x1 - x0);
    K.box((x0 + x1) / 2, WH, (z0 + z1) / 2, L / 2 + 0.1, WH + 0.12, WT / 2 + 0.12, yaw, 'concrete');
    const n = Math.floor(L / 2), ms = [];
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n; if (Math.abs(x0 - x1) > 1 && z0 > 0 && Math.abs(x0 + (x1 - x0) * t - 44) < 4.5) continue; ms.push(K.mat4(x0 + (x1 - x0) * t, WH + 0.1, z0 + (z1 - z0) * t, yaw)); }
    // [fix100] one InstancedMesh per side of the wall, no shadow pass (thin wire: it only aliased in the shadow map)
    const im = new THREE.InstancedMesh(G.coil, MAT.pRazor, ms.length); ms.forEach((m, i) => im.setMatrixAt(i, m));
    im.castShadow = false; im.receiveShadow = false; im.computeBoundingSphere(); im.matrixAutoUpdate = false; im.updateMatrix(); K.level.add(im);
  }
  // the sally port: two heavy barred gates across the 9 m gap, closed (sealed at 11:41), with a booth
  for (const sd of [-1, 1]) {
    const gx = 44 + sd * 2.25;
    for (let lx = -2.2; lx <= 2.2; lx += 0.16) K.inst(G.bar, MAT.pBars, K.mat4(gx + lx, 0, 100, 0, 2.4, 5.2, 2.4));
    for (const y of [0.1, 1.6, 3.2, 5.0]) bx(gx - 2.25, y, 99.94, gx + 2.25, y + 0.14, 100.06, 'pBars');
  }
  bx(39.4, 5.2, 99.7, 48.6, 6, 100.3, 'pBars');
  // the sally-port booth: an officer's box beside the gates, wired-glass windows on the gate and the yard
  K.room(52.5, 97, 3, 3, 0, { h: 2.7, mat: 'pCinderOut', inMat: 'pCinder', floor: 'pFloor', name: 'sally port booth', home: false, doors: [{ side: 's', at: 0, w: 0.9 }], windows: [{ side: 'w', at: 0, w: 2, sill: 1, top: 2.2 }, { side: 'n', at: 0, w: 2, sill: 1, top: 2.2 }] });
  bs(51.2, 0, 97.6, 52.6, 0.95, 98.3, 'darkMetal', 'metal', { vault: true }); bx(51.15, 0.95, 97.55, 52.65, 1.0, 98.35, 'black');
  so(39.5, 99.9, 48.5, 100.1, 6, 'metal', 0, { window: true });
  sign(K, 34, 3.2, 100.42, 0, 'sWarn', 3.2, 1.2);
  sign(K, 0, 3.6, 100.42, 0, 'sGate', 9, 2.2);
  // a barred gate inside the staff door: in lockdown only the warden's gold card opens it (no walking out the front)
  gate(0, 99.25, 0, 1.5, 2.4, 'keycardGold', 'staff door gate');

  // ================================================================ guard towers
  const tower = (tx, tz, yaw, num) => {
    const P = frame(tx, tz, yaw), Y = 8.6;
    K.block(tx, 0, tz, 1.5, Y - 0.2, 1.5, yaw, 'pWall', 'concrete');
    K.box(tx, Y - 0.2, tz, 2.7, Y, 2.7, yaw, 'concrete');
    K.deck(tx, tz, 2.6, 2.6, yaw, Y, { draw: false });
    // the cab: a steel parapet, glass all round, corner posts, a flat roof with a searchlight
    for (const [lx, lz, hx, hz, door] of [[0, -2.6, 2.7, 0.08], [-2.6, 0, 0.08, 2.7], [2.6, 0, 0.08, 2.7], [-1.65, 2.6, 1.05, 0.08], [1.65, 2.6, 1.05, 0.08]]) {
      const [px, pz] = P(lx, lz);
      K.box(px, Y, pz, hx, Y + 1.05, hz, yaw, 'pParapet'); /* [mob] */ K.box(px, Y + 1.05, pz, hx, Y + 2.3, hz, yaw, f => f === 'top' || f === 'bot' ? null : 'glass');
      K.solid(px, pz, hx, hz, yaw, Y + 1.05, 'metal', Y); K.solid(px, pz, hx, hz, yaw, Y + 2.3, 'glass', Y + 1.05, { window: true });
    }
    for (const [lx, lz] of [[-2.62, -2.62], [2.62, -2.62], [-2.62, 2.62], [2.62, 2.62], [-0.6, 2.62], [0.6, 2.62]]) { const [px, pz] = P(lx, lz); K.box(px, Y, pz, 0.07, Y + 2.3, 0.07, yaw, 'pBars'); }
    K.box(tx, Y + 2.3, tz, 3.1, Y + 2.5, 3.1, yaw, f => f === 'bot' ? 'ceilTile' : 'concrete');
    K.solid(tx, tz, 3.0, 3.0, yaw, Y + 2.5, 'concrete', Y + 2.3);
    { const [px, pz] = P(1.6, -1.6); K.xadd(G.pipe, MAT.pConsole, K.mat4(px, Y + 2.5, pz, 0, 0.06, 0.5, 0.06)); /* [mob] */ K.xadd(G.disc, MAT.pFlood, K.mat4(px, Y + 3.15, pz, yaw + 0.6, 0.4, 0.32, 0.32)); }
    // its lamp at night: the searchlight thrown down into the compound in front of the tower, a lamp in the cab
    { const [lx, lz] = P(1.6, -1.6), [tx2, tz2] = P(0, 15); towerLamps.push(K.lamp(lx, Y + 3.15, lz, { pow: 3.2, dist: 38, angle: 0.55, tx: tx2, tz: tz2, col: 0xe0e8ff, halo: 1.8, reach: 10 })); decal(K, tx2, 0.06, tz2, 15, 15, 0, 'pPoolW');
      K.box(tx, Y + 2.14, tz, 0.16, Y + 2.3, 0.16, yaw, f => f === 'bot' ? 'pSodium' : 'pConsole'); /* [mob] */ K.box(tx, Y + 2.1, tz, 0.12, Y + 2.14, 0.12, yaw, 'frosted'); }   // the cab's caged ceiling lamp
    // inside: a console, a stool, the gun locker (searchable)
    { const [px, pz] = P(0, -2.1); K.box(px, Y, pz, 1.6, Y + 0.95, 0.35, yaw, 'pConsole'); K.box(px, Y + 0.95, pz, 1.6, Y + 1.0, 0.36, yaw, 'pConsoleTop'); /* [mob] */ K.solid(px, pz, 1.6, 0.35, yaw, Y + 1.0, 'metal', Y); }
    { const [px, pz] = P(-2.1, 0.6); K.box(px, Y, pz, 0.35, Y + 1.8, 0.5, yaw, 'pCopper'); K.solid(px, pz, 0.35, 0.5, yaw, Y + 1.8, 'metal', Y);
      const fx = num === 3 ? fixed(['keycardGreen', 1], ['sniper', 1], ['rifleAmmo', 12]) : [];
      loot('police', ...P(-1.7, 0.6), 1.0, num === 3 ? 'Tower 3 gun locker' : 'Tower gun locker', yaw + Math.PI / 2, null, { floorY: Y, ...(fx.length ? { fixed: fx } : {}) }); }
    { // [details] the shaft's board-formed lifts (a reveal every 2.1 m), steel knee braces under the cab slab, a drip edge
      // round the roof, a radio whip and a siren horn up top, the WARNING sign on the shaft
      for (const yb of [2.1, 4.2, 6.3]) K.box(tx, yb, tz, 1.52, yb + 0.06, 1.52, yaw, 'concrete');
      for (const [lx, lz] of [[-1.5, -1.5], [1.5, -1.5], [-1.5, 1.5], [1.5, 1.5]]) { const [px, pz] = P(lx * 1.2, lz * 1.2);
        K.box(px, Y - 1.4, pz, 0.08, Y - 0.2, 0.08, yaw + Math.PI / 4, 'pBars'); }
      for (const [lx, lz, hx, hz] of [[0, -3.1, 3.15, 0.04], [0, 3.1, 3.15, 0.04], [-3.1, 0, 0.04, 3.15], [3.1, 0, 0.04, 3.15]]) { const [px, pz] = P(lx, lz); K.box(px, Y + 2.42, pz, hx, Y + 2.62, hz, yaw, 'pBars'); }
      { const [px, pz] = P(-2.4, 2.4); K.xadd(G.pipe, MAT.pBars, K.mat4(px, Y + 2.5, pz, 0, 0.025, 2.6, 0.025)); K.xadd(G.ball, MAT.redPaint, K.mat4(px, Y + 5.1, pz, 0, 0.05, 0.05, 0.05)); }
      { const [px, pz] = P(-1.6, -1.8); K.box(px, Y + 2.5, pz, 0.3, Y + 2.95, 0.22, yaw, 'appliance'); K.xadd(G.cone, MAT.pConsole, K.mat4(px, Y + 2.95, pz, 0, 0.2, 0.35, 0.2)); }
      const [sx2, sz2] = P(1.53, 0.4); sign(K, sx2, 2.6, sz2, yaw + Math.PI / 2, 'sWarn', 1.6, 0.8);
    }
    if (num === 3) { const [px, pz] = P(0.8, -1.9); note('reyes', px, pz, Y + 1.0); const [sx, sz] = P(1.65, 2.72); sign(K, sx, Y + 0.2, sz, yaw, 'sTower', 0.6, 0.6); }
    // the ship stair down toward the compound (it rises toward the cab: local −z)
    const L = 11; const [sx, sz] = P(0, 2.7 + L / 2);
    flight(sx, sz, yaw + Math.PI, 1.0, L, 0, Y, 'pTread');
  };
  // local +z of each tower points into the compound, so the stair runs inward
  const towers = [[-94, -94, -1, -1, 1], [0, -94.5, 0, -1, 2], [94, -94, 1, -1, 3], [94, 94, 1, 1, 4], [-94, 94, -1, 1, 5]];
  for (const [tx, tz, sx, sz, n] of towers) tower(tx, tz, Math.atan2(-sx, -sz), n);

  // ================================================================ A BLOCK / B BLOCK
  const cellBlock = (B, letter, yr) => {   // yr: which row faces the yard (+1: east, −1: west)
    const { x: cx, z: cz } = B, sideYard = yr > 0 ? 'e' : 'w', sideOut = yr > 0 ? 'w' : 'e';
    const zc = k => -36 + 1.5 + 3 * k, zb = k => -36 + 3 * k, DOORK = 18;
    const atOn = (side, lz) => side === 'e' ? lz : -lz;
    const wins = [];
    for (let k = 0; k < 24; k++) for (const side of ['e', 'w']) {
      // [push] one tall steel-framed slit per cell column (wired glass), a steel spandrel panel across the tier floor
      // (two openings stacked at the same spot used to wall each other in: K.wall's pieces of one filled the other)
      if (!(side === sideYard && k === DOORK)) wins.push({ side, at: atOn(side, zc(k)), w: 0.32, sill: 1.5, top: 6.0, frameMat: 'pBars', glassMat: 'frosted', panes: [[1.5, 2.6], [4.9, 6.0]] });   // [hit] a window over the yard door used to put a pier through the doorway
    }
    const H = K.room(cx, cz, 28, 80, 0, {
      h: 7.6, t: 0.3, mat: 'pCinderOut', inMat: 'pCinder', floor: 'pFloor', roof: 'flat', roofMat: 'concrete', ceilMat: 'pCeil', name: letter + ' Block', home: false,   /* [wave3] ceilMat: the cast roof slab overhead */
      doors: [{ side: sideYard, at: atOn(sideYard, zc(DOORK)), w: 1.3, col: 0x4a5560, hp: 600 }, { side: 'n', at: 0, w: 1.2, col: 0x4a5560, hp: 600 }, { side: 's', at: 0, w: 1.2, col: 0x4a5560, hp: 600 }],
      windows: wins, inside: [[0, 0], [0, 20], [0, -20], [yr * 4, zc(DOORK)]],
    });
    sign(K, cx + yr * 14.2, 2.6, cz + zc(DOORK), yr * Math.PI / 2, letter === 'A' ? 'sA' : 'sB', 3.2, 1.2);
    // [push] the slit windows: three steel bars set in each one, just outside the glass (instanced, no shadow)
    for (const wn of wins) { const sx = wn.side === 'e' ? 1 : -1, wx = cx + sx * 14.07, wz = cz + (wn.side === 'e' ? wn.at : -wn.at);
      for (const [lo, hi] of wn.panes) for (const o of [-0.08, 0, 0.08]) K.inst(G.bar, MAT.pBars, K.mat4(wx, lo, wz + o, 0, 1.6, hi - lo, 1.6), false);
      const outF = sx > 0 ? 'px' : 'nx', inF = sx > 0 ? 'nx' : 'px';
      K.box(cx + sx * 14, 2.6, wz, 0.13, 4.9, 0.16, 0, f => f === outF ? 'pBars' : f === inF ? 'pCinder' : f === 'top' || f === 'bot' ? 'pBars' : null); }
    // every cell, both rows, both tiers
    for (const r of [-1, 1]) for (const y0 of [0, 3.4]) {
      const up = y0 > 0;
      for (let k = 0; k <= 24; k++) K.block(cx + r * 11.925, y0, cz + zb(k), 1.925, y0 + 3.2, 0.1, 0, 'pCinder', 'concrete');
      for (let k = 0; k < 24; k++) {
        const corridor = !up && r === yr && k === DOORK, z0 = cz + zb(k), fx = cx + r * 10;
        if (corridor) { bx(fx - 0.05, 2.9, z0 + 0.1, fx + 0.05, 3.2, z0 + 2.9, 'pBars'); continue; }
        // the bars: fixed panel, the door slid open in front of it, straps and a header
        // [fix100] all of it instanced (bars, straps, header, jamb: one shared box / rod each, no shadow pass indoors)
        const ib = (x0b, y0b, z0b, x1b, y1b, z1b) => K.inst(G.ubox, MAT.pBars, K.mat4((x0b + x1b) / 2, y0b, (z0b + z1b) / 2, 0, x1b - x0b, y1b - y0b, z1b - z0b), false);
        for (let z = z0 + 0.16; z < z0 + 1.9; z += 0.12) K.inst(G.bar, MAT.pBars, K.mat4(fx, y0, z, 0, 1.3, 2.9, 1.3), false);
        for (let z = z0 + 1.06; z < z0 + 1.9; z += 0.12) K.inst(G.bar, MAT.pBars, K.mat4(fx - r * 0.09, y0 + 0.05, z, 0, 1.2, 2.8, 1.2), false);
        for (const y of [0.04, 1.0, 2.0]) ib(fx - 0.035, y0 + y, z0 + 0.1, fx + 0.035, y0 + y + 0.07, z0 + 1.92);
        for (const y of [0.1, 1.05, 2.05]) ib(fx - r * 0.09 - 0.03, y0 + y, z0 + 1.0, fx - r * 0.09 + 0.03, y0 + y + 0.06, z0 + 1.92);
        ib(fx - 0.06, y0 + 2.9, z0 + 0.1, fx + 0.06, y0 + 3.2, z0 + 2.9);
        ib(fx - 0.04, y0, z0 + 1.88, fx + 0.04, y0 + 2.9, z0 + 1.98);   // the lock jamb
        so(fx - 0.05, z0 + 0.1, fx + 0.05, z0 + 1.95, y0 + 3.2, 'metal', y0, { window: true });
        // inside: a bunk on the near wall, the steel toilet-sink at the back, a shelf, a footlocker, odds and ends
        const bxC = cx + r * 11.95, bzC = z0 + 0.58;
        bunk(K, bxC, y0, bzC, 0, true, (k + (up ? 7 : 0)) % 5);
        so(bxC - 0.98, bzC - 0.4, bxC + 0.98, bzC + 0.4, y0 + 1.8, 'metal', y0);
        toiletSink(K, cx + r * 13.78, y0, z0 + 2.25, -r * Math.PI / 2);
        bx(cx + r * 13.7 - 0.15, y0 + 1.55, z0 + 1.1, cx + r * 13.7 + 0.15, y0 + 1.58, z0 + 1.85, 'pSteel');   // shelf [hit] on the wall
        const rr = R();
        if (rr < 0.7) for (let b = 0; b < 3 + (rr * 10 | 0) % 4; b++) bx(cx + r * 13.7 - 0.1, y0 + 1.58, z0 + 1.15 + b * 0.07, cx + r * 13.7 + 0.08, y0 + 1.78 + (b % 2) * 0.03, z0 + 1.2 + b * 0.07, 'book' + (b + k) % 6);
        if (rr > 0.55) K.xadd(G.ball, MAT.pOrange, K.mat4(cx + r * 11.7, y0 + 0.02, z0 + 1.45, rr * 6, 0.3, 0.06, 0.2), false);   /* [wave3] a jumpsuit dropped in a soft heap (was a flat orange slab) */
        /* [wave3] the steel desk bolted to the side wall and its round stool, like every real cell (solid, merged; the stool is a seat) */
        { const dx0 = cx + r * 11.05, dx1 = cx + r * 12.75, dz0 = z0 + 2.48, dz1 = z0 + 2.88;
          bx(dx0, y0 + 0.72, dz0, dx1, y0 + 0.76, dz1, 'pSteel'); bx(dx0, y0 + 0.56, dz1 - 0.05, dx1, y0 + 0.72, dz1, 'pSteel');
          for (const ex of [dx0, dx1]) bx(ex - 0.02, y0, dz0 + 0.04, ex + 0.02, y0 + 0.72, dz1, 'pSteel');
          so(dx0, dz0, dx1, dz1, y0 + 0.76, 'metal', y0);
          const sx = cx + r * 11.9, sz = z0 + 2.08;
          K.xadd(G.pipe, MAT.pSteel, K.mat4(sx, y0, sz, 0, 0.035, 0.44, 0.035), false); K.xadd(G.pipe, MAT.pSteel, K.mat4(sx, y0 + 0.44, sz, 0, 0.17, 0.03, 0.17), false); K.xadd(G.pipe, MAT.pSteel, K.mat4(sx, y0, sz, 0, 0.12, 0.012, 0.12), false);
          so(sx - 0.17, sz - 0.17, sx + 0.17, sz + 0.17, y0 + 0.47, 'metal', y0, { vault: true });
          if (rr < 0.45) bx(cx + r * 12.2 - 0.11, y0 + 0.76, z0 + 2.6, cx + r * 12.2 + 0.11, y0 + 0.775, z0 + 2.83, 'white');   /* a letter on the desk */ }
        K.xadd(G.plane, MAT[(k + (up ? 1 : 0)) % 2 ? 'pPhoto1' : 'pPhoto0'], K.mat4(cx + r * 13.835, y0 + 1.9, z0 + 0.51, -r * Math.PI / 2, 0.2, 0.25, 1, 0, ((k * 37) % 11 - 5) * 0.012), false);   // [fix100] a snapshot taped up
        bx(cx + r * 11.2 - 0.25, y0, z0 + 0.25, cx + r * 11.2 + 0.25, y0 + 0.32, z0 + 0.85, 'pCopper');   // footlocker under the bunk
        { /* [design] a lived-in cell: a polished-steel mirror over the sink, a towel and a spare shirt on hooks, a plastic cup and
             a toothbrush on the shelf, a drawing taped beside the photo, tally marks scratched by the bunk */
          const wx = cx + r * 13.83, yw = -r * Math.PI / 2;
          K.xadd(G.plane, MAT.pSteel, K.mat4(wx, y0 + 1.5, z0 + 2.25, yw, 0.32, 0.42, 1), false);
          bx(wx - r * 0.02 - 0.02, y0 + 0.95, z0 + 0.9, wx - r * 0.02 + 0.02, y0 + 1.5, z0 + 1.2, (k + (up ? 1 : 0)) % 3 ? 'white' : 'pOrange');
          K.xadd(G.pipe, MAT[(k % 3) ? 'pOrange' : 'white'], K.mat4(cx + r * 13.7, y0 + 1.58, z0 + 1.7, 0, 0.035, 0.09, 0.035), false);
          bx(cx + r * 13.7 - 0.01, y0 + 1.58, z0 + 1.78, cx + r * 13.7 + 0.01, y0 + 1.6, z0 + 1.92, 'white');
          K.xadd(G.plane, MAT.white, K.mat4(wx - r * 0.003, y0 + 1.62, z0 + 0.78, yw, 0.18, 0.24, 1, 0, ((k * 53) % 7 - 3) * 0.03), false);
          if ((k + (up ? 2 : 0)) % 3 === 0) for (let t = 0; t < 6; t++) bx(cx + r * 11.95 - 0.8 + t * 0.035, y0 + 1.05, z0 + 0.105, cx + r * 11.95 - 0.8 + t * 0.035 + 0.008, y0 + 1.15, z0 + 0.11, 'black');
        }
        if ((k + (up ? 1 : 0) + (r > 0 ? 0 : 1)) % 2 === 0) loot(k % 3 ? 'dresser' : 'nightstand', cx + r * 10.7, z0 + 0.55, 0.3, 'Footlocker', r * Math.PI / 2, H, up ? { floorY: y0 } : {});
        bx(cx + r * 11.925 - 1.925, y0 + 3.1, z0 + 0.1, cx + r * 11.925 + 1.925, y0 + 3.2, z0 + 2.9, f => f === 'bot' ? 'pCeil' : null);   // cell ceiling [wave3] a painted cast slab (was laid in cinder block)
      }
    }
    // the upper tier: floor + walkway (one slab each side), the landings, the railings, the stairs
    for (const r of [-1, 1]) {
      K.box(cx + r * 11.0, 3.2, cz, 2.85, 3.4, 36, 0, f => f === 'top' ? 'pFloor' : f === 'bot' ? 'pCeil' : 'pBars');   /* [wave3] the tier slab's soffit is cast concrete, not block */
      K.deck(cx + r * 11.0, cz, 2.85, 36, 0, 3.4, { draw: false });
      railing(cx + r * 8.15, cz - 33.6, cx + r * 8.15, cz + 33.6, 3.4);
      for (const e of [-1, 1]) {
        const lz = e * 34.8;
        K.box(cx + r * 7.375, 3.2, cz + lz, 0.775, 3.4, 1.2, 0, f => f === 'top' ? 'pTread' : 'pBars');
        K.deck(cx + r * 7.375, cz + lz, 0.775, 1.2, 0, 3.4, { draw: false });
        so(cx + r * 6.6, cz + lz - 1.2, cx + r * 8.15, cz + lz + 1.2, 3.18, 'metal');   // [fix100] nobody walks in under the landing
        K.box(cx + r * 7.375, 0, cz + lz, 0.77, 3.18, 1.19, 0, f => f === 'top' || f === 'bot' ? null : 'pBars');   // [hit] a bar cage under it, so the block isn't invisible
        railing(cx + r * 6.6, cz + e * 33.6, cx + r * 6.6, cz + e * 36, 3.4);
        railing(cx + r * 6.6, cz + e * 36, cx + r * 10, cz + e * 36, 3.4);
        flight(cx + r * 7.3, cz + e * 30.6, e < 0 ? Math.PI : 0, 1.3, 6, 0, 3.4, 'pTread');
        // strip lights under the walkway, over the ground-floor run
      }
      for (let z = -33; z <= 33; z += 6) { strip(K, cx + r * 9.1, 3.18, cz + z, Math.PI / 2); strip(K, cx + r * 4, 7.58, cz + z, Math.PI / 2, 1.6); }
    }
    // [prison-real] the roof structure, left exposed like every real cell house: open-web steel joists across the
    // span (between the light rows), a galvanised supply duct hung beneath them, conduit along the joists (all merged)
    for (let k = 0; k <= 10; k++) {
      const jz = cz - 30 + k * 6, xa = cx - 13.6, xb = cx + 13.6, n = 30, st = (xb - xa) / n;
      bx(xa, 7.47, jz - 0.05, xb, 7.6, jz + 0.05, 'pBars'); bx(xa, 6.98, jz - 0.04, xb, 7.06, jz + 0.04, 'pBars');
      for (let i = 0; i < n; i++) { const x0 = xa + i * st, x1 = x0 + st; K.wbeam(i % 2 ? [x0, 7.04, jz] : [x0, 7.5, jz], i % 2 ? [x1, 7.5, jz] : [x1, 7.04, jz], 0.03, 0.03, MAT.pBars, false); }
      K.wbeam([xa, 7.0, jz + 0.08], [xb, 7.0, jz + 0.08], 0.025, 0.025, MAT.pSteel, false);   // conduit
    }
    K.wbeam([cx + 1.8, 6.62, cz - 39.4], [cx + 1.8, 6.62, cz + 39.4], 0.9, 0.56, MAT.pSteel, false);
    for (let k = 0; k <= 10; k++) { const jz = cz - 30 + k * 6; for (const sd of [-1, 1]) bx(cx + 1.8 + sd * 0.47 - 0.012, 6.32, jz - 0.03, cx + 1.8 + sd * 0.47 + 0.012, 6.99, jz + 0.03, 'darkMetal'); bx(cx + 1.3, 6.3, jz - 0.03, cx + 2.3, 6.34, jz + 0.03, 'darkMetal');
      if (k % 2 === 0) { bx(cx + 1.5, 6.32, jz + 2.7, cx + 2.1, 6.34, jz + 3.3, 'darkMetal'); for (let q = 0; q < 4; q++) bx(cx + 1.53, 6.315, jz + 2.75 + q * 0.14, cx + 2.07, 6.32, jz + 2.8 + q * 0.14, 'black'); } }   // diffusers
    // the bubble: an octagonal officers' station in the middle of the dayroom
    K.xadd(G.oct, MAT.pConsole, K.mat4(cx, 0, cz, 0, 2.2, 1.1, 2.2));   /* [wave3] painted steel (the brushed map smeared into stripes round the octagon) */
    K.xadd(G.oct, MAT.pGlassIn, K.mat4(cx, 1.1, cz, 0, 2.15, 1.4, 2.15));   /* [wave3] indoor glass: no mirrored forest from the sky map */
    for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; K.xadd(G.ubox, MAT.darkMetal, K.mat4(cx + Math.sin(a) * 2.15, 1.1, cz + Math.cos(a) * 2.15, a, 0.07, 1.4, 0.07), false); }   /* [wave3] the mullions at each corner */
    K.xadd(G.oct, MAT.darkMetal, K.mat4(cx, 1.08, cz, 0, 2.24, 0.06, 2.24));   /* [wave3] the sill */
    K.xadd(G.oct, MAT.darkMetal, K.mat4(cx, 2.5, cz, 0, 2.4, 0.25, 2.4));
    K.xadd(G.oct, MAT.pScreen, K.mat4(cx, 0.95, cz, 0, 1.4, 0.3, 1.4));
    K.solid(cx, cz, 1.95, 1.95, 0, 2.75, 'metal', 0, { window: true }); K.solid(cx, cz, 1.95, 1.95, Math.PI / 4, 2.75, 'metal', 0, { window: true });
    loot('police', cx + yr * 2.3, cz, 1.0, 'Officers\' station drawer', yr * Math.PI / 2, H, { fixed: [['flashlight', 1], ['battery', 2]] });
    // the dayroom: bolted-down tables, a TV on the end wall, payphones, the count board
    for (const lx of [-4.2, 4.2]) for (const lz of [-19, -13, -7, 7, 13, 19]) messTable(K, cx + lx, cz + lz, Math.PI / 2);
    // painted floor lines: the yellow "out of bounds" line in front of the cells, a box round the bubble
    for (const r of [-1, 1]) bx(cx + r * 9.45 - 0.05, 0.02, cz - 34, cx + r * 9.45 + 0.05, 0.034, cz + 34, 'pLineY');   // [prison-real] worn paint
    for (const [a, b, c2, d2] of [[-3.1, -3.1, 3.1, -3.0], [-3.1, 3.0, 3.1, 3.1], [-3.1, -3.1, -3.0, 3.1], [3.0, -3.1, 3.1, 3.1]]) bx(cx + a, 0.02, cz + b, cx + c2, 0.034, cz + d2, 'pLineY');
    // the end wall: a notice board, a fire extinguisher in its red box, a wall clock
    bx(cx + 4.2, 1.3, cz - 39.84, cx + 6.2, 2.4, cz - 39.8, 'cabinet'); for (let i = 0; i < 5; i++) bx(cx + 4.35 + i * 0.37, 1.55 + (i % 2) * 0.35, cz - 39.8, cx + 4.6 + i * 0.37, 1.85 + (i % 2) * 0.35, cz - 39.79, 'white');
    bx(cx - 6.4, 1.0, cz - 39.85, cx - 5.9, 1.7, cz - 39.7, 'redPaint'); K.xadd(G.pipe, MAT.redPaint, K.mat4(cx - 6.15, 1.05, cz - 39.6, 0, 0.08, 0.5, 0.08)); so(cx - 6.4, cz - 39.85, cx - 5.9, cz - 39.5, 1.7, 'metal', 0.9);   // [hit]
    K.xadd(G.disc, MAT.white, K.mat4(cx - 3.2, 3.0, cz - 39.82, Math.PI / 2, 0.03, 0.2, 0.2)); bx(cx - 3.21, 2.95, cz - 39.79, cx - 3.19, 3.12, cz - 39.78, 'black');
    K.box(cx, 4.2, cz - 39.8, 1.0, 4.9, 0.1, 0, f => f === 'pz' ? 'pScreen' : 'black');
    sign(K, cx, 2.6, cz - 39.83, 0, 'sCount', 2.6, 1.0);
    for (let i = 0; i < 3; i++) { const px = cx - 6 + i * 1.1; bx(px - 0.25, 1.1, cz + 39.65, px + 0.25, 1.75, cz + 39.85, 'pSteel'); bx(px - 0.06, 1.25, cz + 39.55, px + 0.06, 1.5, cz + 39.65, 'black'); so(px - 0.25, cz + 39.55, px + 0.25, cz + 39.85, 1.75, 'metal', 1.0); }   // [hit] phones are solid
    loot('bin', cx + 5.5, cz + 39.2, 0.5, 'Trash can', Math.PI, H);
    loot('shelf', cx - 13.4, cz + 38, 1.2, 'Mop closet shelf', Math.PI / 2, H);
    lt(cx, 6.8, cz, 0xe8f0ff, 10, 26); lt(cx, 6.6, cz - 26, 0xe8f0ff, 7, 22); lt(cx, 6.6, cz + 26, 0xe8f0ff, 7, 22);
    // [act] what you can use in here (js/act/common.js): every cell's lower bunk (lie down, sit on its edge), the steel
    // toilet-sink (sit, flush, drink / wash), the dayroom TV up on the end wall and the three payphones
    if (W.furnRec) {
      for (const r of [-1, 1]) for (const y0 of [0, 3.4]) for (let k = 0; k < 24; k++) {
        if (!(y0 > 0) && r === yr && k === DOORK) continue;
        const z0 = cz + zb(k), o = { floorY: y0, house: H }, tx = cx + r * 13.78, tz = z0 + 2.25, fy = -r;   // the toilet-sink faces into the cell (−r along x)
        W.furnRec('bunk', cx + r * 11.95, z0 + 0.58, 0.53, Math.PI / 2, { ...o, w: 0.78, l: 1.95, name: 'the bunk', edge: [cx + r * 11.95 + 0.25, z0 + 1.02] });
        W.furnRec('chair', cx + r * 11.95 - 0.62, z0 + 0.98, 0.53, 0, { ...o, name: 'the edge of the bunk' });
        W.furnRec('chair', cx + r * 11.9, z0 + 2.08, 0.47, 0, { ...o, name: 'the stool' });   /* [wave3] sit at the cell desk */
        W.furnRec('toilet', tx + fy * 0.42, tz, 0.41, fy > 0 ? Math.PI / 2 : -Math.PI / 2, { ...o, name: 'the steel toilet', lever: [tx + fy * 0.36, tz - 0.32 * r], leverY: 0.62 });   // [all-i] the flush button on the side of the bowl: clear of the tap above it
        W.furnRec('sink', tx + fy * 0.22, tz, 0.97, fy > 0 ? -Math.PI / 2 : Math.PI / 2, { ...o, tap: [tx + fy * 0.08, tz + 0.12 * r], tapY: 1.0 });
      }
      W.furnRec('tv', cx, cz - 39.68, 2.6, Math.PI, { house: H, sx: cx, sy: 4.55, sz: cz - 39.68, syaw: 0, sw: 1.9, sh: 0.62, name: 'the dayroom TV' });
      for (let i = 0; i < 3; i++) W.furnRec('phone', cx - 6 + i * 1.1, cz + 39.4, 1.42, 0, { house: H, ex: cx - 6 + i * 1.1, ez: cz + 39.6, pay: true });
    }   // [act]
    return H;
  };
  const HA = cellBlock(BLD.blockA, 'A', 1);
  const HB = cellBlock(BLD.blockB, 'B', -1);
  note('kite', 57.8, -6.6, 0.4);

  // ================================================================ THE YARD
  {
    const { x0, z0, x1, z1 } = YARD;
    for (const [a, b, c, d] of [[x0, z0, -2, z0], [2, z0, x1, z0], [x0, z1, -2, z1], [2, z1, x1, z1], [x0, z0, x0, 13], [x0, 17, x0, z1], [x1, z0, x1, 13], [x1, 17, x1, z1]]) fence(a, b, c, d);
    K.region(x0, z0, x1, z1, 'dirt', 'gravel', 0.7);
    // the yard is raked grey gravel, not bare earth: a gravel layer laid round the court, the weight pile and the handball pad
    { const sub = (rs, [hx0, hz0, hx1, hz1]) => rs.flatMap(([a0, b0, a1, b1]) => {
        if (hx0 >= a1 || hx1 <= a0 || hz0 >= b1 || hz1 <= b0) return [[a0, b0, a1, b1]];
        const o = [], cz0 = Math.max(b0, hz0), cz1 = Math.min(b1, hz1);
        if (hz0 > b0) o.push([a0, b0, a1, hz0]); if (hz1 < b1) o.push([a0, hz1, a1, b1]);
        if (hx0 > a0) o.push([a0, cz0, hx0, cz1]); if (hx1 < a1) o.push([hx1, cz0, a1, cz1]);
        return o; });
      let rs = [[x0 + 0.1, z0 + 0.1, x1 - 0.1, z1 - 0.1]];
      for (const h of [[-33, 11, -3, 29], [8, 10, 24, 24], [14, 36, 26, 42.5]]) rs = sub(rs, h);
      for (const [a0, b0, a1, b1] of rs) K.slab(a0, b0, a1, b1, 'gravel', 'gravel', 0.012); }
    // basketball court
    K.slab(-33, 11, -3, 29, 'pCourt', 'concrete');
    const line = (a, b, c, d) => bx(a, 0.02, b, c, 0.035, d, 'pLineW');   // [prison-real] worn court paint
    line(-32.5, 11.4, -3.5, 11.5); line(-32.5, 28.5, -3.5, 28.6); line(-32.6, 11.4, -32.5, 28.6); line(-3.5, 11.4, -3.4, 28.6); line(-18.05, 11.4, -17.95, 28.6);
    for (const e of [-1, 1]) {
      const hx = -18 + e * 13.4;
      line(hx - e * 5.8 - 0.05, 18, hx - e * 5.8 + 0.05, 22); line(Math.min(hx, hx - e * 5.8), 17.95, Math.max(hx, hx - e * 5.8), 18.05); line(Math.min(hx, hx - e * 5.8), 21.95, Math.max(hx, hx - e * 5.8), 22.05);
      // the hoop: a steel pole, an arm, a perforated steel backboard (prison issue), a chain net
      const px = hx + e * 1.2;
      K.xadd(G.pipe, MAT.pBars, K.mat4(px, 0, 20, 0, 0.09, 3.4, 0.09)); K.solid(px, 20, 0.12, 0.12, 0, 3.4, 'metal');
      bx(Math.min(px, hx) - 0.05, 3.2, 19.92, Math.max(px, hx) + 0.05, 3.32, 20.08, 'pBars');
      bx(hx - 0.04, 2.8, 19.1, hx + 0.04, 3.9, 20.9, 'pSteel');
      K.xadd(G.ring, MAT.orange, K.mat4(hx - e * 0.3, 3.05, 20, 0, 1, 1, 1));
      K.xadd(G.cone, MAT.chrome, K.mat4(hx - e * 0.3, 2.65, 20, 0, 0.22, 0.4, 0.22));
    }
    // the 3-point arcs and the centre circle (thin painted segments)
    const arc = (cx, cz, rad, a0, a1, n) => { for (let i = 0; i < n; i++) { const t0 = a0 + (a1 - a0) * i / n, t1 = a0 + (a1 - a0) * (i + 1) / n; const ax = cx + rad * Math.cos(t0), az = cz + rad * Math.sin(t0), bx2 = cx + rad * Math.cos(t1), bz2 = cz + rad * Math.sin(t1); K.box((ax + bx2) / 2, 0.02, (az + bz2) / 2, 0.05, 0.036, Math.hypot(bx2 - ax, bz2 - az) / 2 + 0.01, Math.atan2(bx2 - ax, bz2 - az), 'pLineW'); } };
    for (const e of [-1, 1]) { const rx = -18 + e * 13.4 - e * 0.3; arc(rx, 20, 6.75, e > 0 ? Math.PI / 2 : -Math.PI / 2, e > 0 ? Math.PI * 1.5 : Math.PI / 2, 24); }
    arc(-18, 20, 1.8, 0, Math.PI * 2, 20);
    // the weight pile: rubber mats, benches, a dumbbell rack, a pull-up / dip station
    K.slab(8, 10, 24, 24, 'pRubber', 'concrete');
    // [act] the loaded bars on the benches and the dumbbells on the rack are LIVE (instanced, they move: js/act/prison.js
    // lifts them), so the benches are built here without their chrome / iron and the rack's dumbbells aren't merged
    { const benches = [[11, 13, 0], [15, 13, 0], [19, 13, 0], [11, 19, 0.3], [15, 19, -0.2], [20, 19.5, 0.1]], xa = K.xadd;
      K.xadd = (g, m, ...r) => (m === MAT.chrome || m === MAT.pIron ? null : xa(g, m, ...r));
      try { for (const [wx, wz, wy] of benches) weightBench(K, wx, wz, wy); } finally { K.xadd = xa; }
      W.actIron = { benches, bells: Array.from({ length: 10 }, (_, i) => [9.4 + i * 0.75, 0.78, 22.75]) }; }   // [act]
    bs(9, 0, 22.3, 17, 0.7, 23.2, 'pIron', 'metal', { vault: true });
    for (const px of [21, 23.6]) { K.xadd(G.pipe, MAT.pBars, K.mat4(px, 0, 22, 0, 0.05, 2.5, 0.05)); K.xadd(G.pipe, MAT.pBars, K.mat4(px, 0, 23.4, 0, 0.05, 2.5, 0.05)); K.solid(px, 22.7, 0.1, 0.75, 0, 2.5, 'metal', 0, { window: true }); }
    bx(20.95, 2.4, 22.68, 23.65, 2.46, 22.74, 'chrome');
    // aluminium bleachers (climb them: each row a step)
    for (let i = 0; i < 4; i++) { const y = 0.45 + i * 0.42, z = 34 + i * 0.75; bx(-30, y - 0.05, z - 0.37, -8, y, z + 0.37, 'alu'); K.deck(-19, z, 11, 0.37, 0, y, { draw: false, climb: true }); so(-30, z - 0.37, -8, z + 0.37, y, 'metal', 0, { vault: true }); }
    for (let x = -30; x <= -8; x += 2.75) { bx(x - 0.04, 0, 33.6, x + 0.04, 0.45, 33.7, 'alu'); bx(x - 0.04, 0, 36.6, x + 0.04, 2.61, 36.7, 'alu'); }
    bx(-30, 2.55, 36.6, -8, 2.6, 36.7, 'alu');   // the back rail
    // the handball wall
    bs(14, 0, 42, 26, 4.6, 42.5, 'concrete', 'concrete');
    D.board(PA, 'gym', 8.5, 1.6, 9.6, 0, 1.2, 1.0, 'pBars'); K.xadd(G.pipe, MAT.pBars, K.mat4(8.0, 0, 9.55, 0, 0.04, 2.2, 0.04)); K.xadd(G.pipe, MAT.pBars, K.mat4(9.0, 0, 9.55, 0, 0.04, 2.2, 0.04)); K.solid(8.5, 9.55, 0.6, 0.06, 0, 2.2, 'metal');
    for (let i = 0; i < 6; i++) bx(14.5 + i * 2, 1.2, 41.98, 15 + i * 2, 1.25, 42, 'white');
    K.xadd(G.plane, MAT.pGraffiti, K.mat4(20, 2.6, 41.975, Math.PI, 10.5, 3.4, 1), false);   // years of tags on the yard side
    K.slab(14, 36, 26, 42, 'drive', 'concrete');
    // concrete picnic tables
    // (precast: a slab top with a chamfered edge on two pedestals, benches the same; each set down a little askew)
    for (const [tx, tz] of [[6, 50], [14, 52], [22, 50], [-6, 52], [-14, 50]]) {
      const ty = (R() - 0.5) * 0.5, P = frame(tx, tz, ty);
      K.box(tx, 0.7, tz, 1.1, 0.78, 0.4, ty, 'concrete'); K.box(tx, 0.66, tz, 1.04, 0.7, 0.35, ty, 'concrete');
      for (const lx of [-0.7, 0.7]) { const [px, pz] = P(lx, 0); K.box(px, 0, pz, 0.1, 0.66, 0.22, ty, 'concrete'); K.box(px, 0, pz, 0.16, 0.06, 0.3, ty, 'concrete'); }
      K.solid(tx, tz, 1.1, 0.4, ty, 0.78, 'concrete', 0, { vault: true });
      for (const e of [-0.85, 0.85]) { const [px, pz] = P(0, e); K.box(px, 0.39, pz, 1.1, 0.45, 0.15, ty, 'concrete'); K.box(px, 0.36, pz, 1.05, 0.39, 0.11, ty, 'concrete');
        for (const lx of [-0.75, 0.75]) { const [qx, qz] = P(lx, e); K.box(qx, 0, qz, 0.08, 0.36, 0.1, ty, 'concrete'); }
        K.solid(px, pz, 1.1, 0.15, ty, 0.45, 'concrete', 0, { vault: true }); }
    }
    // a basketball left on the court, the weights' chalk bucket
    K.xadd(G.ball, MAT.orange, K.mat4(-21, 0.12, 23, 0, 0.12, 0.12, 0.12));
    loot('bin', 3, 8, 0.5, 'Yard trash barrel', 0); so(2.7, 7.7, 3.3, 8.3, 0.95, 'metal', 0, { vault: true });
    { // [fix100] a 55-gallon steel drum: rolled hoops, a rim, a black liner bag folded over the top
      K.xadd(G.pipe, MAT.greenPaint, K.mat4(3, 0, 8, 0, 0.29, 0.9, 0.29)); for (const hy of [0.3, 0.6]) K.xadd(G.pipe, MAT.greenPaint, K.mat4(3, hy - 0.015, 8, 0, 0.3, 0.03, 0.3));
      K.xadd(G.pipe, MAT.black, K.mat4(3, 0.86, 8, 0, 0.305, 0.08, 0.305)); K.xadd(G.pipe, MAT.black, K.mat4(3, 0.8, 8, 0, 0.27, 0.07, 0.27), false); }
    loot('bench', -19, 35.4, 0.25, 'Under the bleachers', 0);
    { // [details] the free-throw circles and lane hash marks; steel benches bolted along the fences; two laundry carts
      // left by the west gate on the way back from the blocks; cones from the count drill and a kicked-over one
      for (const e of [-1, 1]) { const fx = -18 + e * 13.4 - e * 5.8; arc(fx, 20, 1.8, e > 0 ? Math.PI / 2 : -Math.PI / 2, e > 0 ? Math.PI * 1.5 : Math.PI / 2, 12);
        for (const k of [1.0, 2.0, 3.0]) { const hx2 = -18 + e * 13.4 - e * k; line(hx2 - 0.04, 17.7, hx2 + 0.04, 17.95); line(hx2 - 0.04, 22.05, hx2 + 0.04, 22.3); } }
      for (const [bxx, bzz, by] of [[-30, 61.2, Math.PI], [-24, 61.2, Math.PI], [28, 61.2, Math.PI], [34, 61.2, Math.PI], [39.2, 30, -Math.PI / 2], [39.2, 50, -Math.PI / 2], [-39.2, 50, Math.PI / 2]]) yardBench(K, bxx, bzz, by);
      laundryCart(K, -36.6, 8.2); laundryCart(K, -35.2, 8.6, true);
      for (const [cx2, cz2] of [[-2.2, 6.2], [2.2, 6.2], [-2.2, 59.6], [2.2, 59.6], [-6, 30.5], [-10, 30.5], [-14, 30.5]]) cone(K, cx2, cz2);
      K.inst(geos().cone, MAT.pConeO, K.mat4(-26.5, 0.15, 31.2, 0.4, 0.14, 0.68, 0.14, Math.PI / 2 - 0.1, 0.3), false);   // knocked over, lying on its side
    }
    // a guard's picket at the south gate
    K.room(8, 67, 3.4, 3.4, 0, { h: 2.7, mat: 'pCinderOut', inMat: 'pCinder', floor: 'pFloor', name: 'yard picket', home: false, doors: [{ side: 'n', at: 0, w: 0.9, col: 0x4a5560 }], windows: [{ side: 's', at: 0, w: 2.2, sill: 1.0, top: 2.2 }, { side: 'e', at: 0, w: 2, sill: 1.0, top: 2.2 }, { side: 'w', at: 0, w: 2, sill: 1.0, top: 2.2 }] });
    loot('police', 6.8, 67, 0.9, 'Yard officer\'s drawer', -Math.PI / 2);
  }

  // ================================================================ THE SEGREGATION UNIT (solitary)
  {
    const { x, z, w, d } = BLD.seg;
    const H = K.room(x, z, w, d, 0, { h: 3.4, t: 0.3, mat: 'pCinderOut', inMat: 'pCinderG', floor: 'pFloor', name: 'Segregation Unit', home: false, doors: [{ side: 'n', at: 0, w: 1.1, col: 0x6a1a14, hp: 800 }], windows: [{ side: 'n', at: -7, w: 1.4, sill: 1.6, top: 2.4 }, { side: 'n', at: 7, w: 1.4, sill: 1.6, top: 2.4 }] });
    sign(K, x, 2.2, z + d / 2 + 0.2, 0, 'sSeg', 3.0, 1.1);   // (between the door head, 2.12, and the roof, 3.4)
    // six cells along the north side: solid steel doors with a food slot and a slit window
    const fz = z - 1.5;
    const ops = []; for (let i = 0; i < 6; i++) ops.push({ at: -10.8 + 1.8 + i * 3.6 - 0.6, w: 0.85, door: true, col: 0x55606a, hp: 900, dir: -1, interior: true });
    K.wall(x - 12.85, fz, x + 12.85, fz, { h: 3.4, t: 0.25, mat: 'pCinderG', inMat: 'pCinderG', capMat: 'pCinderG', openings: ops });
    for (let i = 0; i <= 6; i++) K.block(x - 10.8 + i * 3.6, 0, (z - d / 2 + fz) / 2, 0.12, 3.4, (fz - (z - d / 2)) / 2 - 0.12, 0, 'pCinderG', 'concrete');
    for (let i = 0; i < 6; i++) {
      const cxx = x - 9 + i * 3.6;
      bs(cxx - 1.6, 0, z - 5.85, cxx - 0.6, 0.45, z - 3.9, 'concrete', 'concrete', { vault: true });   // the concrete bunk
      bx(cxx - 1.55, 0.45, z - 5.8, cxx - 0.65, 0.53, z - 3.95, 'pMat');
      toiletSink(K, cxx + 1.1, 0, z - 5.85, 0);
      if (i === 3) note('sol', cxx, z - 4.5, 0.2);
      if (i % 2 === 0) loot('dresser', cxx - 1.1, z - 3.6, 0.3, 'Under the bunk', 0, H);
    }
    // the corridor: an officer's desk, a restraint chair, the shower cage
    desk(K, x + 9, z + 3.6, Math.PI);
    loot('cabinet', x + 9, z + 3.2, 0.75, 'Segregation log desk', 0, H);
    bs(x - 11.6, 0, z + 2, x - 9, 2.4, z + 4.7, 'pTile', 'concrete');
    for (let i = 0; i < 6; i++) strip(K, x - 10 + i * 4, 3.38, z + 1.5, 0);
    lt(x, 3.1, z + 3, 0xd8f0e0, 3.5, 14);
  }

  // ================================================================ THE NORTH ROW
  // ---- LAUNDRY (+ the pump room and the old storm sewer) ----
  {
    const { x, z, w, d } = BLD.laundry;
    const H = K.room(x, z, w, d, 0, { h: 4.6, t: 0.3, mat: 'pCinderOut', inMat: 'pCinder', floor: 'pFloor', name: 'Laundry', home: false,
      doors: [{ side: 'n', at: 0, w: 1.4, col: 0x4a5560 }, { side: 'w', at: 2, w: 2.6, door: false, top: 2.5 }],
      windows: [-10, -4, 4, 10].map(a => ({ side: 'n', at: a, w: 1.6, sill: 2.4, top: 3.6 })).concat([-8, 0, 8].map(a => ({ side: 's', at: a, w: 1.6, sill: 2.4, top: 3.6 }))) });
    sign(K, x + 4, 3.0, z + d / 2 + 0.2, 0, 'sLau', 3.0, 1.1);
    // the pump room partition (x = −74): a steel door — the sewer grate and the pumps are behind it
    K.wall(x - 7, z + d / 2 - 0.15, x - 7, z - d / 2 + 0.15, { h: 4.6, t: 0.25, mat: 'pCinder', inMat: 'pCinderG', capMat: 'pCinder', openings: [{ at: -2.5, w: 1.0, door: true, col: 0x3a4048, hp: 900 }] });
    // washers along the south wall, dryers along the north, folding tables in the middle, carts
    for (let i = 0; i < 8; i++) washer(K, x - 4.5 + i * 2.6, z - d / 2 + 1.0, 0);
    for (let i = 0; i < 6; i++) washer(K, x + 1.4 + i * 2.2, z + d / 2 - 1.0, Math.PI, true);   // (clear of the north door at x)
    for (const tz of [z - 3, z + 3]) { bs(x - 2, 0.85, tz - 0.7, x + 10, 0.92, tz + 0.7, 'pSteel', 'metal', { vault: true }); for (const lx of [-1.8, 4, 9.8]) { for (const sz of [-0.58, 0.58]) K.xadd(G.pipe, MAT.pSteel, K.mat4(x + lx, 0, tz + sz, 0, 0.025, 0.85, 0.025)); bx(x + lx - 0.02, 0.24, tz - 0.58, x + lx + 0.02, 0.28, tz + 0.58, 'pSteel'); }   /* [design] tube legs and a cross rail (was a solid slab of bars texture) */
      bx(x - 1.85, 0.28, tz - 0.6, x + 9.85, 0.31, tz + 0.6, 'pSteel');   /* [design] the lower shelf, with folded stacks and baskets on it */
      for (let i = 0; i < 6; i++) { const sx = x - 1.2 + i * 1.9; bx(sx - 0.28, 0.31, tz - 0.25, sx + 0.28, 0.31 + 0.08 + (i % 3) * 0.05, tz + 0.25, i % 2 ? 'pOrange' : 'white'); if (i % 3 === 1) bx(sx + 0.4, 0.31, tz - 0.3, sx + 0.9, 0.6, tz + 0.3, 'pCanvas'); }
      for (let i = 0; i < 5; i++) bx(x - 1 + i * 2.2, 0.92, tz - 0.3, x - 0.2 + i * 2.2, 1.0 + (i % 2) * 0.06, tz + 0.3, i % 3 ? 'pOrange' : 'white'); }
    // [fix100] canvas laundry carts: a steel frame on casters, a sagging canvas basket, the load heaped inside
    for (const [lx, lz] of [[-3.5, 6], [11.5, -6], [12, 4]]) { const X0 = x + lx - 0.5, X1 = x + lx + 0.5, Z0 = z + lz - 0.7, Z1 = z + lz + 0.7;
      so(X0, Z0, X1, Z1, 0.95, 'cloth', 0, { vault: true });
      for (const [px, pz] of [[X0, Z0], [X1, Z0], [X0, Z1], [X1, Z1]]) { bx(px - 0.015, 0.1, pz - 0.015, px + 0.015, 0.95, pz + 0.015, 'pSteel'); K.inst(G.ball, MAT.black, K.mat4(px, 0.05, pz, 0, 0.05, 0.05, 0.05), false); }
      bx(X0, 0.92, Z0 - 0.015, X1, 0.95, Z0 + 0.015, 'pSteel'); bx(X0, 0.92, Z1 - 0.015, X1, 0.95, Z1 + 0.015, 'pSteel'); bx(X0 - 0.015, 0.92, Z0, X0 + 0.015, 0.95, Z1, 'pSteel'); bx(X1 - 0.015, 0.92, Z0, X1 + 0.015, 0.95, Z1, 'pSteel');
      bx(X0 + 0.02, 0.22, Z0 + 0.02, X1 - 0.02, 0.26, Z1 - 0.02, 'pCanvas');   // the bottom, slung low
      bx(X0 + 0.02, 0.22, Z0 + 0.02, X1 - 0.02, 0.92, Z0 + 0.035, 'pCanvas'); bx(X0 + 0.02, 0.22, Z1 - 0.035, X1 - 0.02, 0.92, Z1 - 0.02, 'pCanvas');
      bx(X0 + 0.02, 0.22, Z0 + 0.02, X0 + 0.035, 0.92, Z1 - 0.02, 'pCanvas'); bx(X1 - 0.035, 0.22, Z0 + 0.02, X1 - 0.02, 0.92, Z1 - 0.02, 'pCanvas');
      const pile = [[-0.2, -0.35, 'pOrange'], [0.15, -0.1, 'white'], [-0.15, 0.25, 'pOrange'], [0.18, 0.33, 'pWool']];
      for (const [px, pz, m] of pile) K.xadd(G.pillow, MAT[m], K.mat4(x + lx + px, 0.78, z + lz + pz, px * 3, 0.28, 0.16, 0.3)); }
    { /* [design] the room's working clutter: detergent drums by the washers, a rail of hung jumpsuits, dryer vent ducts up
         into the ceiling, a yellow mop bucket, a wet-floor sign */
      for (const [dx, dz2, c] of [[-6.2, -d / 2 + 0.7, 'bluePaint'], [-6.2, -d / 2 + 1.5, 'bluePaint'], [-5.4, -d / 2 + 0.7, 'white']]) { K.xadd(G.pipe, MAT[c], K.mat4(x + dx, 0, z + dz2, 0, 0.3, 0.88, 0.3)); K.xadd(G.pipe, MAT.black, K.mat4(x + dx, 0.88, z + dz2, 0, 0.31, 0.03, 0.31), false); so(x + dx - 0.3, z + dz2 - 0.3, x + dx + 0.3, z + dz2 + 0.3, 0.9, 'metal', 0, { vault: true }); }
      { const rz = z + 6.6, rx0 = x + 2.6, rx1 = x + 7.0; for (const px of [rx0, rx1]) { K.xadd(G.pipe, MAT.pSteel, K.mat4(px, 0, rz, 0, 0.025, 1.75, 0.025)); bx(px - 0.25, 0, rz - 0.02, px + 0.25, 0.04, rz + 0.02, 'pSteel'); }
        K.wbeam([rx0, 1.72, rz], [rx1, 1.72, rz], 0.025, 0.025, MAT.pSteel);
        for (let i = 0; i < 9; i++) { const hx = rx0 + 0.35 + i * 0.45; bx(hx - 0.2, 0.75, rz - 0.04, hx + 0.2, 1.62, rz + 0.04, i % 4 === 3 ? 'white' : 'pOrange'); bx(hx - 0.22, 1.5, rz - 0.06, hx + 0.22, 1.62, rz + 0.06, i % 4 === 3 ? 'white' : 'pOrange'); }
        so(rx0, rz - 0.15, rx1, rz + 0.15, 1.75, 'cloth', 0, {}); }
      for (let i = 0; i < 6; i++) { const vx = x + 1.4 + i * 2.2; K.xadd(G.pipe, MAT.alu, K.mat4(vx, 1.45, z + d / 2 - 1.15, 0, 0.09, 4.6 - 1.45, 0.09)); }
      { const mx = x + 6.5, mz = z - 6.2; K.xadd(G.pipe, MAT.yellowPaint, K.mat4(mx, 0.05, mz, 0, 0.24, 0.3, 0.24)); K.xadd(G.pipe, MAT.darkWood || MAT.plank, K.mat4(mx + 0.12, 0.2, mz, 0, 0.015, 1.3, 0.015, 0, -0.2)); cone(K, mx + 0.8, mz + 0.3, 0.8); }
    }
    loot('shelf', x + 13.5, z + 8, 1.0, 'Laundry supply shelf', -Math.PI / 2, H); bs(x + 13.3, 0, z + 6.6, x + 14.7, 2.0, z + 9.4, 'shelfMetal', 'metal');
    loot('closet', x + 13.5, z - 8, 1.0, 'Laundry trusty\'s locker', -Math.PI / 2, H); lockers(K, x + 14.4, z - 8, -Math.PI / 2, 4);
    note('dee', x + 8, z + 3.3, 1.0);
    for (let i = 0; i < 4; i++) strip(K, x - 3 + i * 5, 4.58, z, 0, 1.6);
    // the pump room: two pumps, pipes, the floor grate over the storm drain (the sewer starts at the west wall)
    for (const pz of [z - 7, z - 3.5]) { bs(x - 13, 0, pz - 0.8, x - 10.6, 1.4, pz + 0.8, 'bluePaint', 'metal'); K.xadd(G.pipe, MAT.pCopper, K.mat4(x - 11.8, 1.4, pz, 0, 0.18, 2.9, 0.18)); }
    K.wbeam([x - 14.85, 4.0, z - 10], [x - 11.8, 4.0, z - 10], 0.22, 0.22, MAT.pCopper); K.wbeam([x - 11.8, 3.9, z - 10], [x - 11.8, 4.3, z - 10], 0.22, 0.22, MAT.pCopper);   // [hit] from the wall up into the main
    for (const hx4 of [x - 13.9, x - 12.8]) K.wbeam([hx4, 4.0, z - 10], [hx4, 4.6, z - 10], 0.03, 0.03, MAT.pRail);   // [hit] hangers to the ceiling
    K.wbeam([x - 11.8, 4.3, z - 11], [x - 11.8, 4.3, z + 11], 0.3, 0.3, MAT.pCopper);
    bx(x - 14.6, 0.02, z - 3.3, x - 12.2, 0.045, z - 0.7, 'pTread');
    sign(K, x - 14.83, 1.6, z - 4.8, Math.PI / 2, 'sOut', 1.4, 0.55);   // [hit] flush on the wall
    loot('garage', x - 9, z + 9, 1.0, 'Maintenance cabinet', Math.PI, H); bs(x - 10, 0, z + 9.3, x - 8, 2.0, z + 11.6, 'darkMetal', 'metal');
    lt(x - 11, 4.2, z - 2, 0xffd8a0, 4, 12); lt(x + 4, 4.3, z, 0xe8f0ff, 6, 18);
  }
  /* [design] the berm over the culvert: rough turf grown over the spoil — dry grass, bare scuffs, stones — not bare dirt */
  if (!MAT.pBerm) { MAT.pBerm = K.std({ map: K.ctex(512, 512, (g, w, h, R) => { g.fillStyle = '#6a6440'; g.fillRect(0, 0, w, h);
      for (let k = 0; k < 60; k++) { const x = R() * w, y = R() * h, r = 20 + R() * 60, gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, R() < 0.4 ? 'rgba(110,86,58,0.7)' : 'rgba(84,96,52,0.6)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); }
      for (let k = 0; k < 9000; k++) { const x = R() * w, y = R() * h, c = R(); g.strokeStyle = c < 0.45 ? 'rgba(150,140,84,0.8)' : c < 0.8 ? 'rgba(96,110,58,0.8)' : 'rgba(60,62,36,0.8)'; g.lineWidth = 1; g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 4, y - 3 - R() * 6); g.stroke(); }
      for (let k = 0; k < 140; k++) { g.fillStyle = `rgba(${140 + R() * 40 | 0},${130 + R() * 30 | 0},${110 + R() * 30 | 0},0.9)`; g.beginPath(); g.ellipse(R() * w, R() * h, 2 + R() * 4, 1.5 + R() * 3, R() * 3, 0, 7); g.fill(); }
    }, [1, 1]), roughness: 1 }); K.TILE.pBerm = 4; }
  // ---- THE STORM SEWER: a box culvert from the pump room, under the wall, out to the river ----
  {
    const z = -80, x0 = -137, x1 = BLD.laundry.x - BLD.laundry.w / 2, len = x1 - x0;
    K.room((x0 + x1) / 2, z, len, 3.6, 0, { h: 2.7, t: 0.3, mat: 'pWall', inMat: 'pWall', floor: 'pFloor', roof: 'flat', roofMat: 'concrete', parapet: false, name: 'Storm sewer', home: false,
      doors: [{ side: 'w', at: 0, w: 2.6, door: false, top: 2.5 }, { side: 'e', at: 0, w: 2.6, door: false, top: 2.5 }] });
    // the channel down the middle (wet, dark), walkways each side, pipes along the wall, a bare bulb every 12 m
    bx(x0 + 0.2, 0.031, z - 0.55, x1 - 0.2, 0.04, z + 0.55, 'pWater');
    K.wbeam([x0 + 0.5, 2.2, z + 1.5], [x1 - 0.5, 2.2, z + 1.5], 0.25, 0.25, MAT.rust);
    K.wbeam([x0 + 0.5, 2.35, z - 1.5], [x1 - 0.5, 2.35, z - 1.5], 0.12, 0.12, MAT.pCopper);
    for (let xx = x0 + 6, i = 0; xx < x1; xx += 12, i++) K.box(xx, 2.5, z, 0.08, 2.68, 0.08, 0, i % 3 === 1 ? 'pLight' : 'darkMetal');   // most bulbs are dead
    lt(-96, 2.4, z, 0xffc080, 1.2, 6);   // one weak caged lamp at the grate
    { /* [design] a lived-in culvert: a tide line of black-green slime along both walls, pipe brackets, white mineral
         drips from the roof joints, a drift of debris along the walkways (planks, a tyre, cans) */
      const slime = MAT.pSlime || (MAT.pSlime = K.std({ map: K.ctex(256, 64, (g, w, h, R) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(40,52,30,0)'); gr.addColorStop(0.35, 'rgba(40,52,30,0.75)'); gr.addColorStop(1, 'rgba(22,28,18,0.95)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
        for (let k = 0; k < 60; k++) { g.fillStyle = 'rgba(30,40,24,0.6)'; g.fillRect(R() * w, R() * h * 0.4, 2 + R() * 4, 6 + R() * 18); } }, [1, 1]), transparent: true, depthWrite: false, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2 }));
      for (const sd of [-1, 1]) for (let xx = x0 + 0.4; xx < x1 - 0.4; xx += 6) K.xadd(new THREE.PlaneGeometry(6, 0.7), slime, K.mat4(xx + 3, 0.35, z + sd * 1.64, sd > 0 ? Math.PI : 0), false);
      for (let xx = x0 + 2; xx < x1 - 1; xx += 3) { bx(xx - 0.04, 1.95, z + 1.6, xx + 0.04, 2.45, z + 1.65, 'rust'); bx(xx - 0.03, 2.25, z - 1.65, xx + 0.03, 2.45, z - 1.6, 'darkMetal'); }
      const drip = MAT.pDrip || (MAT.pDrip = K.std({ color: 0xe8e4d8, roughness: 0.6, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      const RD = rng(404); for (let k = 0; k < 18; k++) { const xx = x0 + 2 + RD() * (len - 4), sd = RD() < 0.5 ? -1 : 1, hgt = 0.4 + RD() * 1.2; K.xadd(new THREE.PlaneGeometry(0.12 + RD() * 0.2, hgt), drip, K.mat4(xx, 2.7 - hgt / 2, z + sd * 1.64, sd > 0 ? Math.PI : 0), false); }
      for (let k = 0; k < 9; k++) { const xx = x0 + 4 + RD() * (len - 8), sd = RD() < 0.5 ? -1 : 1, zz = z + sd * (1.0 + RD() * 0.5), t2 = RD();
        if (t2 < 0.4) bx(xx - 0.6, 0.04, zz - 0.07, xx + 0.6, 0.09, zz + 0.07, 'plank');
        else if (t2 < 0.55) K.xadd(G.ring, MAT.rubber || MAT.black, K.mat4(xx, 0.06, zz, RD() * 3, 1.4, 1.4, 1.4), false);
        else K.xadd(G.pipe, RD() < 0.5 ? MAT.redPaint : MAT.alu, K.mat4(xx, 0.07, zz, RD() * 3, 0.035, 0.12, 0.035, Math.PI / 2), false); }
    }
    // the old grate across the tunnel just inside the wall: rusted, padlocked (a keycard-style gate: needs the key)
    gate(-96, z, Math.PI / 2, 3.0, 2.6, 'sewerKey', 'storm sewer grate');
    // the earth berm piled over the outside run, so it reads as underground
    for (const sd of [-1, 1]) {
      const a = [x0, 2.92, z + sd * 1.95], b = [-100.6, 2.92, z + sd * 1.95], c = [-100.6, 0.0, z + sd * 6], d = [x0, 0.0, z + sd * 6];
      const n = [0, 4.05 / Math.hypot(4.05, 2.92), sd * 2.92 / Math.hypot(4.05, 2.92)];
      K.quad('pBerm', a, b, c, d, n, [[0, 0], [36 / 4, 0], [36 / 4, 1.3], [0, 1.3]], (x0 - 100) / 2, z);
    }
    bx(x0, 2.9, z - 1.95, -100.6, 2.96, z + 1.95, 'pBerm');
    // inside the wall too: earth over the run to the pump room, and the patrol road ramps up and over it
    for (const sd of [-1, 1]) K.quad('pBerm', [-100.6, 2.92, z + sd * 1.95], [-82.3, 2.92, z + sd * 1.95], [-82.3, 0, z + sd * 6], [-100.6, 0, z + sd * 6], [0, 4.05 / Math.hypot(4.05, 2.92), sd * 2.92 / Math.hypot(4.05, 2.92)], [[0, 0], [4.6, 0], [4.6, 1.3], [0, 1.3]], -91, z);
    bx(-100.6, 2.9, z - 1.95, -82.3, 2.96, z + 1.95, 'pBerm');
    // the earth banks are solid (you used to walk straight into the slope): from the tunnel wall out to where the
    // bank is knee-high, inside the wall (beside the patrol-road stairs) and outside it
    // [hit] stepped so the solid follows the slope (no knee-high invisible wall)
    // [hit-i] each step's top is the slope's height at its OUTER edge (always under the drawn earth), none past 4.6
    for (const sd of [-1, 1]) for (const [a, b2, t] of [[1.95, 3.0, 2.16], [3.0, 3.8, 1.59], [3.8, 4.6, 1.01]]) { so(-93, z + sd * a, -82.3, z + sd * b2, t, 'grass'); so(x0, z + sd * a, -100.6, z + sd * b2, t, 'grass'); }
    K.stairs(-96.3, z - 5.025, 0, 6.6, 6.15, 0, 2.96, 'concrete', { rails: false }); K.stairs(-96.3, z + 5.025, Math.PI, 6.6, 6.15, 0, 2.96, 'concrete', { rails: false });
    // [hit] the stairs' open east sides are solid up to the treads (you used to walk into the stair block)
    for (const sd of [-1, 1]) for (let s0 = 0.7; s0 < 3.5; s0 += 0.7) { const za = z + sd * (8.1 - s0), zb2 = z + sd * (8.1 - s0 - 0.7); so(-93.05, Math.min(za, zb2), -92.95, Math.max(za, zb2), 2.96 * s0 / 6.15, 'concrete'); }
    bx(-99.6, 2.96, z - 1.95, -93, 3.0, z + 1.95, 'concrete'); K.deck(-96.3, z, 3.3, 1.95, 0, 3.0, { draw: false });
    K.region(x0, z - 7, -100.6, z + 7, 'dirt', 'gravel', 0.9);
    // the outfall headwall on the river bank, a dock, the warning sign
    bs(x0 - 0.6, 0, z - 4, x0, 3.4, z - 1.95, 'pWall', 'concrete'); bs(x0 - 0.6, 0, z + 1.95, x0, 3.4, z + 4, 'pWall', 'concrete'); bx(x0 - 0.6, 2.7, z - 1.95, x0, 3.4, z + 1.95, 'pWall');
    sign(K, x0 - 0.62, 2.7, z, -Math.PI / 2, 'sOut', 1.8, 0.7);   // [hit] on the lintel, not over it
    // [fix100] wing walls flaring out to the bank (stepping down), and the old trash grate swung open on its hinge
    for (const sd of [-1, 1]) { const ax = x0 - 0.6, az = z + sd * 4, bxw = x0 - 3.6, bzw = z + sd * 6.5, L = Math.hypot(bxw - ax, bzw - az), yw = Math.atan2(-(bzw - az), bxw - ax);
      for (const [t0, t1, hh] of [[0, 0.5, 3.0], [0.5, 1, 1.9]]) { const mx = ax + (bxw - ax) * (t0 + t1) / 2, mz = az + (bzw - az) * (t0 + t1) / 2; K.box(mx, 0, mz, L * (t1 - t0) / 2 + 0.02, hh, 0.3, yw, 'pWall'); K.box(mx, hh, mz, L * (t1 - t0) / 2 + 0.04, hh + 0.08, 0.34, yw, 'concrete'); K.solid(mx, mz, L * (t1 - t0) / 2, 0.3, yw, hh + 0.08, 'concrete'); } }
    { const hx = x0 - 0.65, hz = z - 1.95, ux = -Math.cos(0.55), uz = -Math.sin(0.55), GL = 3.6, yw = Math.atan2(-uz, ux);
      for (let k = 0; k <= 24; k++) { const t = k / 24 * GL; K.inst(G.bar, MAT.rust, K.mat4(hx + ux * t, 0.05, hz + uz * t, 0, 2.6, 2.45, 2.6)); }
      for (const y of [0.08, 1.25, 2.4]) K.box(hx + ux * GL / 2, y, hz + uz * GL / 2, GL / 2, y + 0.1, 0.03, yw, 'rust');
      K.box(hx, 0.6, hz, 0.06, 0.75, 0.06, 0, 'rust'); K.box(hx, 1.9, hz, 0.06, 2.05, 0.06, 0, 'rust');   // the hinges
      K.solid(hx + ux * GL / 2, hz + uz * GL / 2, GL / 2, 0.05, yw, 2.5, 'metal', 0, { window: true }); }
  }
  // ---- DINING HALL + KITCHEN ----
  {
    const { x, z, w, d } = BLD.dining;
    const H = K.room(x, z, w, d, 0, { h: 4.4, t: 0.3, mat: 'pCinderOut', inMat: 'pCinder', floor: 'pFloorR', name: 'Dining Hall', home: false,
      doors: [{ side: 'n', at: -9, w: 1.4, col: 0x4a5560 }, { side: 'n', at: 9, w: 1.4, col: 0x4a5560 }, { side: 's', at: -15, w: 1.1, col: 0x4a5560 }],
      windows: [-15, -5, 5, 15].map(a => ({ side: 'n', at: a, w: 2.2, sill: 2.2, top: 3.6 })) });
    sign(K, x, 3.1, z + d / 2 + 0.2, 0, 'sCaf', 3.0, 1.1);
    // the serving line: a wall with a long hatch over a steel counter with a sneeze guard
    const kz = z - 4;
    K.wall(x - w / 2 + 0.15, kz, x + w / 2 - 0.15, kz, { h: 4.4, t: 0.25, mat: 'pTile', inMat: 'pCinder', capMat: 'pCinder', openings: [{ at: -2, w: 14, sill: 1.0, top: 2.2 }, { at: 15, w: 1.0, door: true, col: 0xc8ccd0, dir: -1 }] });
    D.servery(x - 2, kz + 0.525, 0, { w: 14, d: 0.75 });   // steam wells full of food, a sneeze guard, a tray slide
    // the tray stand at the head of the line: compartment trays stacked high, a rack of cups
    D.abox(D.A, { pz: 'steelDoor', side: 'steel', top: 'steel' }, x - 9.9, 0, kz + 0.625, 0.6, 0.9, 0.325, 0); K.solid(x - 9.9, kz + 0.625, 0.6, 0.325, 0, 0.9, 'metal', 0, { vault: true });
    D.trays(x - 10.12, 0.9, kz + 0.63, Math.PI / 2, 10);
    for (let k = 0; k < 6; k++) K.xadd(G.pipe, MAT.pRail, K.mat4(x - 9.65, 0.9, kz + 0.42 + k * 0.08, 0, 0.035, 0.09, 0.035));
    // the hall: four rows of mess tables
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) messTable(K, x - 15 + i * 6, z + 0.5 + j * 2.9, 0);
    for (let i = 0; i < 5; i++) strip(K, x - 16 + i * 8, 4.38, z + 3, 0, 1.6);
    // a galvanised supply duct down the hall on hangers, a diffuser every few metres
    bx(x - w / 2 + 0.6, 3.7, z + 8.2, x + w / 2 - 0.6, 4.1, z + 8.8, 'pSteel');
    for (let i = 0; i < 9; i++) { const hx = x - 17 + i * 4.25; bx(hx - 0.02, 4.1, z + 8.18, hx + 0.02, 4.4, z + 8.22, 'darkMetal'); bx(hx - 0.02, 4.1, z + 8.78, hx + 0.02, 4.4, z + 8.82, 'darkMetal'); bx(hx - 0.04, 3.68, z + 8.15, hx + 0.04, 3.72, z + 8.85, 'darkMetal'); }
    for (let i = 0; i < 6; i++) { const hx = x - 15 + i * 6; bx(hx - 0.3, 3.6, z + 8.2, hx + 0.3, 3.7, z + 8.8, 'white'); for (let k = 0; k < 4; k++) bx(hx - 0.26, 3.59, z + 8.27 + k * 0.15, hx + 0.26, 3.6, z + 8.31 + k * 0.15, 'black'); }
    sign(K, x - 12, 2.4, kz + 0.17, 0, 'sMenu', 1.6, 0.7); note('menu', x - 12, kz + 0.4, 1.1);
    // the kitchen (north of the line): stoves, steam kettles, prep tables, the walk-in, dry stores
    const kz0 = z - d / 2 + 0.15;
    // the cooking line: two six-burner ranges, a griddle-top range, a double fryer, under a canopy hood
    for (let i = 0; i < 4; i++) { const px = x - 13.2 + i * 2.2; if (i === 3) { D.fryer(px - 0.45, kz0 + 0.475, 0); D.fryer(px + 0.45, kz0 + 0.475, 0); K.solid(px, kz0 + 0.475, 1, 0.475, 0, 0.98, 'metal'); continue; }
      D.range(px - 0.5, kz0 + 0.475, 0, { w: 1.0, d: 0.95, h: 0.92, front: 'oven', big: true, guard: 0.3, solid: false }); D.range(px + 0.5, kz0 + 0.475, 0, { w: 1.0, d: 0.95, h: 0.92, front: 'oven', guard: 0.3, solid: false }); K.solid(px, kz0 + 0.475, 1, 0.475, 0, 0.97, 'metal'); }
    D.hood(x - 9.0, 2.2, kz0 + 0.6, 0, 10.4, 1.2, 0.7);   // (the back door is at x − 15: the line, the hood and the tiles start clear of it)
    bx(x - 14.2, 0.92, kz0, x - 3.6, 2.2, kz0 + 0.02, 'pTile');   // tiled wall behind the line
    D.kitchenRun(x - w / 2 + 0.15 + 0.32, z - 8.1, Math.PI / 2, [{ k: 'steelDoor', w: 1.2 }, { k: 'sink', w: 1.2 }, { k: 'dishwasher', w: 0.6 }, { k: 'sink', w: 1.2 }, { k: 'steelDoor', w: 1.2 }], { steel: true, top: 'dzSteel', splash: 'pTile', splashH: 1.2, d: 0.64 });   // the pot wash
    D.board(D.A, 'notice', x - w / 2 + 0.17, 1.9, z - 4.9, Math.PI / 2, 1.0, 0.7);
    for (const px of [x - 1.5, x + 1]) {   // steam kettles: a tilting pot on a pedestal, a hand wheel, a draw-off tap
      K.xadd(G.pipe, MAT.pSteel, K.mat4(px, 0, kz0 + 1.2, 0, 0.18, 0.3, 0.18)); K.xadd(G.ball, MAT.pSteel, K.mat4(px, 0.72, kz0 + 1.2, 0, 0.6, 0.42, 0.6)); K.xadd(G.pipe, MAT.pSteel, K.mat4(px, 0.7, kz0 + 1.2, 0, 0.6, 0.3, 0.6));
      K.xadd(G.pipe, MAT.black, K.mat4(px, 0.99, kz0 + 1.2, 0, 0.54, 0.02, 0.54), false); K.xadd(G.ring, MAT.chrome, K.mat4(px + 0.68, 0.8, kz0 + 1.2, 0, 0.6, 0.6, 0.6, 0, Math.PI / 2), false);
      K.xadd(G.pipe, MAT.chrome, K.mat4(px, 0.35, kz0 + 1.85, 0, 0.03, 0.18, 0.03, Math.PI / 2, 0), false); K.solid(px, kz0 + 1.2, 0.6, 0.6, 0, 1.0, 'metal'); }
    for (const px of [x - 10, x - 3]) { D.prepTable(px, z - 6.5, 0, { w: 2.8, d: 1.0, upstand: false }); }
    for (const px of [x - 10, x - 3]) {   /* [design] a hanging pot rack over each prep table: a steel frame on chains, pots and ladles on hooks */
      bx(px - 1.2, 2.55, z - 6.9, px + 1.2, 2.58, z - 6.85, 'pSteel'); bx(px - 1.2, 2.55, z - 6.15, px + 1.2, 2.58, z - 6.1, 'pSteel');
      for (const ex of [-1.2, 1.2]) { bx(px + ex - 0.02, 2.55, z - 6.9, px + ex + 0.02, 2.58, z - 6.1, 'pSteel'); K.wbeam([px + ex, 2.58, z - 6.5], [px + ex, 4.4, z - 6.5], 0.012, 0.012, MAT.pRail); }
      for (let k = 0; k < 6; k++) { const hx = px - 1.0 + k * 0.4, hz = k % 2 ? z - 6.12 : z - 6.88, r2 = 0.12 + (k % 3) * 0.04; K.xadd(G.pipe, MAT.pSteel, K.mat4(hx, 2.3 - r2, hz, 0, r2, r2 * 1.3, r2)); K.wbeam([hx, 2.3 + r2 * 0.3 - r2, hz], [hx, 2.56, hz], 0.006, 0.006, MAT.pRail); }
    }
    loot('kitchen', x - 10, z - 6.5, 0.9, 'Prep table', 0, H, { fixed: [['knife', 1]] });
    loot('kitchen2', x - 3, z - 6.5, 0.9, 'Prep table drawers', 0, H);
    loot('kitchen', x - 12, kz0 + 0.5, 0.95, 'Range cupboards', Math.PI, H);
    // walk-in cooler (a little room of its own) and the dry store shelves
    K.room(x + 13.5, z - 8.2, 5.6, 6.2, 0, { h: 2.7, t: 0.15, mat: 'pSteel', inMat: 'pSteel', floor: 'pTread', roof: 'flat', parapet: false, name: 'walk-in cooler', home: false, doors: [{ side: 'w', at: 1.5, w: 0.95, col: 0xc8ccd0 }] });
    loot('fridge', x + 15.6, z - 8.2, 1.0, 'Walk-in cooler shelves', -Math.PI / 2);
    bs(x + 15.6, 0, z - 10.6, x + 16.2, 2.0, z - 5.8, 'shelfMetal', 'metal');
    for (const px of [x + 5, x + 8]) { K.solid(px, z - 10.05, 0.3, 1.55, 0, 2.1, 'metal'); loot('pantry', px + 0.45, z - 10, 1.0, 'Dry stores', -Math.PI / 2, H);
      for (const sz of [z - 10.825, z - 9.275]) D.abox(PA, { px: 'drystock', nx: 'drystock', side: 'steel', top: 'steel' }, px, 0, sz, 0.3, 2.1, 0.77, 0);
      for (const sz of [z - 11.6, z - 10.05, z - 8.5]) for (const sx of [-0.28, 0.28]) K.box(px + sx, 0, sz, 0.02, 2.12, 0.02, 0, 'pSteel'); }
    // out back: the dumpsters and a pallet stack — the way onto the roof
    const rz = z - d / 2 - 1.3;
    bs(x + 10, 0, rz - 0.9, x + 12.2, 1.35, rz + 0.9, 'greenPaint', 'metal'); K.deck(x + 11.1, rz, 1.1, 0.9, 0, 1.35, { draw: false, climb: true });
    loot('bin', x + 11.1, rz + 1.0, 1.2, 'Kitchen dumpster', Math.PI);
    bs(x + 12.4, 0, rz - 1.0, x + 14.0, 3.0, rz + 0.6, 'plank', 'wood'); K.deck(x + 13.2, rz - 0.2, 0.8, 0.8, 0, 3.0, { draw: false, climb: true });
    K.deck(x, z, w / 2, d / 2, 0, 4.62, { draw: false, climb: true });
    lt(x, 4.0, z + 5, 0xe8f0ff, 7, 22); lt(x - 8, 4.0, z - 8, 0xfff0d8, 4, 14);   // the hall, the kitchen
  }
  // ---- INFIRMARY (patient zero) ----
  {
    const { x, z, w, d } = BLD.infirmary;
    const H = K.room(x, z, w, d, 0, { h: 3.6, t: 0.3, mat: 'pCinderOut', inMat: 'pCinderB', floor: 'pFloorW', ceilMat: 'ceilTile', name: 'Infirmary', home: false,
      doors: [{ side: 'n', at: 0, w: 1.6, glassDoor: true }, { side: 'w', at: 6, w: 1.0, col: 0x4a5560 }],
      windows: [-12, -6, 6, 12].map(a => ({ side: 'n', at: a, w: 1.6, sill: 1.0, top: 2.3, glassMat: 'frosted' })) });
    sign(K, x, 2.25, z + d / 2 + 0.2, 0, 'sInf', 3.1, 1.15);   // (under the 3.6 m roof line)
    for (const a of [-12, -6, 6, 12]) for (const sd of [-1, 1]) K.xadd(G.plane, MAT.pWire, K.mat4(x + a, 1.65, z + d / 2 + sd * 0.03, 0, 1.6, 1.3, 1), false);   // [fix100] wired glass: the steel mesh in the panes
    // a corridor wall across the middle (z −79): the ward north of it, offices and the pharmacy south
    K.wall(x - w / 2 + 0.15, z - 1, x + w / 2 - 0.15, z - 1, { h: 3.6, t: 0.2, mat: 'pCinderB', inMat: 'pCinderB', capMat: 'pCinderB', openings: [{ at: -8, w: 1.6, top: 2.3 }, { at: 0, w: 1.0, door: true, col: 0xd8dcd8 }, { at: 9, w: 1.0, door: true, col: 0xd8dcd8 }, { at: 2.6, w: 2.0, sill: 1.0, top: 2.2, glass: true }] });
    // the ward: eight beds along the north wall with curtain rails between them
    for (let i = 0; i < 8; i++) {
      const bxx = x - 13 + i * 3.6; hospitalBed(K, bxx, z - d / 2 + 1.5, Math.PI / 2, i === 0);
      bx(bxx + 1.7, 2.55, z - d / 2 + 0.15, bxx + 1.74, 2.6, z - d / 2 + 2.9, 'chrome');   // [hit] rail meets the wall
      if (i % 3 === 1) bs(bxx + 1.69, 0.3, z - d / 2 + 0.15, bxx + 1.75, 2.55, z - d / 2 + 1.6, 'dzCurtain', 'cloth');
      if (i % 2) { loot('medicine', bxx + 1.2, z - d / 2 + 0.5, 0.75, 'Bedside cabinet', 0, H); D.abox(D.A, { pz: 'drawers3', side: 'white', top: 'white' }, bxx + 1.2, 0, z - d / 2 + 0.5, 0.22, 0.75, 0.2, 0); K.solid(bxx + 1.2, z - d / 2 + 0.5, 0.22, 0.2, 0, 0.75, 'wood', 0, { vault: true }); }
    }
    // patient zero's bed: the cuffs are still locked to the rail
    bx(x - 13.5, 0.8, z - d / 2 + 2.0, x - 13.3, 0.86, z - d / 2 + 2.05, 'chrome');
    note('transfer', x - 11.5, z - d / 2 + 2.6, 0.9);
    // the nurses' station
    bs(x - 2, 0, z - 4, x + 2, 1.05, z - 3.3, 'cabinet', 'wood', { vault: true }); bx(x - 2.05, 1.05, z - 4.05, x + 2.05, 1.1, z - 3.25, 'counter');
    loot('pharmacy', x, z - 3.7, 1.0, 'Nurses\' station drug drawer', Math.PI, H);
    // south side: Dr. Hale's office (the red keycard), the pharmacy, the exam room
    K.wall(x - 4, z - 0.9, x - 4, z + d / 2 - 0.15, { h: 3.6, t: 0.2, mat: 'pCinderB', inMat: 'pCinderB', capMat: 'pCinderB' });
    K.wall(x + 5, z - 0.9, x + 5, z + d / 2 - 0.15, { h: 3.6, t: 0.2, mat: 'pCinderB', inMat: 'pCinderB', capMat: 'pCinderB' });
    desk(K, x + 9, z + 7, Math.PI);
    loot('cabinet', x + 9, z + 6.6, 0.75, 'Dr. Hale\'s desk', 0, H, { fixed: fixed(['keycardRed', 1], ['pills', 1]) });
    note('hale', x + 9.5, z + 6.7, 0.78);
    lockers(K, x + 13, z + 10.5, Math.PI, 3);
    // pharmacy: shelving, a locked med cart
    for (const px of [x - 13, x - 10, x - 7]) { K.solid(px, z + 5.5, 0.3, 3.5, 0, 2.1, 'metal'); for (let k = 0; k < 3; k++) D.abox(PA, { px: 'pharm', nx: 'pharm', side: 'steel', top: 'steel' }, px, 0, z + 2 + 7 / 6 * (2 * k + 1), 0.3, 2.1, 7 / 6, 0); loot('pharmacy', px + 0.5, z + 5.5, 1.0, 'Pharmacy shelf', -Math.PI / 2, H); }
    D.medCabinet(x - 15.6, z + 2.5, Math.PI / 2, { w: 1.2 }); D.medCabinet(x + 15.6, z - 7.5, -Math.PI / 2, { w: 1.2 });
    D.face(PA, 'eyechart', x - 3.88, 1.6, z + 8, Math.PI / 2, 0.5, 0.8);
    loot('medicine', x - 11.5, z + 10.5, 0.9, 'Medication cart', 0, H, { fixed: [['bandage', 2]] });
    // exam room: the table, a lamp, a sink
    { // [fix100] the exam table on legs: a steel frame, a low shelf, the padded top, the paper roll and its holder, a step
      so(x - 1.2, z + 5, x + 1.2, z + 5.8, 0.95, 'metal', 0, { vault: true });
      bx(x - 1.2, 0.72, z + 5, x + 1.2, 0.85, z + 5.8, 'pSteel');
      for (const lx of [-1.12, 1.12]) for (const lz of [5.08, 5.72]) K.xadd(G.pipe, MAT.chrome, K.mat4(x + lx, 0, z + lz, 0, 0.03, 0.72, 0.03));
      bx(x - 1.1, 0.22, z + 5.08, x + 1.1, 0.25, z + 5.72, 'pSteel'); bx(x - 0.9, 0.25, z + 5.15, x - 0.3, 0.33, z + 5.6, 'white');   // the shelf, folded gowns
      bx(x - 1.15, 0.85, z + 5.05, x + 1.15, 0.95, z + 5.75, 'pMat'); bx(x - 1.0, 0.95, z + 5.1, x + 1.0, 0.955, z + 5.7, 'white');
      K.xadd(G.pipe, MAT.white, K.mat4(x - 1.24, 0.9, z + 5.12, 0, 0.06, 0.56, 0.06, Math.PI / 2, 0)); for (const lz of [5.08, 5.72]) bx(x - 1.26, 0.82, z + lz - 0.01, x - 1.2, 0.98, z + lz + 0.01, 'chrome');
      bx(x - 0.4, 0, z + 5.85, x + 0.4, 0.22, z + 6.15, 'pSteel'); bx(x - 0.38, 0.22, z + 5.87, x + 0.38, 0.235, z + 6.13, 'rubber'); }
    D.kitchenRun(x + 4.59, z + 8, -Math.PI / 2, [{ k: 'cab', w: 0.8 }, { k: 'sink', w: 0.8 }, { k: 'drawers3', w: 0.6 }], { top: 'dzLaminate', props: false });   // the exam room sink
    loot('medicine', x + 3.5, z + 10.8, 1.0, 'Exam room cupboard', Math.PI, H);
    for (let i = 0; i < 4; i++) strip(K, x - 12 + i * 8, 3.58, z - 6, 0, 1.4);
    lt(x - 6, 3.3, z - 7, 0xd8f0ff, 5, 14); lt(x + 8, 3.3, z - 7, 0xd8f0ff, 4, 14); lt(x + 9, 3.3, z + 6, 0xd8f0ff, 3, 10);   // the ward (both ends), Dr. Hale's office
  }
  // ---- VOCATIONAL SHOP ----
  {
    const { x, z, w, d } = BLD.shop;
    const H = K.room(x, z, w, d, 0, { h: 5.4, t: 0.3, mat: 'pCinderOut', inMat: 'pCinder', floor: 'pFloor', name: 'Vocational Shop', home: false,
      doors: [{ side: 'n', at: -6, w: 4.2, door: false, top: 4.0 }, { side: 'n', at: 6, w: 1.0, col: 0x4a5560 }],
      windows: [-10, 0, 10].map(a => ({ side: 's', at: a, w: 2.2, sill: 2.6, top: 4.2 })) });
    sign(K, x - 6, 3.0, z + d / 2 + 0.2, 0, 'sWork', 3.2, 1.2);
    // the roll-up door, rolled up
    bx(x + 3.8, 4.0, z + d / 2 - 0.35, x + 8.2, 4.6, z + d / 2 - 0.15, 'corr' in MAT ? 'corr' : 'pBars');
    for (const [wx2, wz2] of [[x - 8, z - 4], [x - 2, z - 4], [x + 4, z - 4], [x - 8, z + 2], [x - 2, z + 2], [x + 4, z + 2]]) workbench(K, wx2, wz2, 0);
    loot('shed', x - 2, z - 3.6, 0.95, 'Workbench tool drawer', 0, H); loot('shed', x + 4, z + 2.4, 0.95, 'Workbench tool drawer', 0, H);
    // a lathe, a drill press, racks of steel stock, a lumber pile you can climb
    bs(x - 12, 0, z + 8, x - 8.5, 1.25, z + 9.2, 'greenPaint', 'metal'); bx(x - 11.6, 1.25, z + 8.3, x - 10.6, 1.6, z + 8.9, 'greenPaint');
    bs(x - 7.6, 0, z + 8.3, x - 6.9, 1.8, z + 9.0, 'greenPaint', 'metal');
    for (let i = 0; i < 3; i++) { bs(x - 14.4, 0, z - 10 + i * 3.4, x - 13.6, 2.8, z - 7.6 + i * 3.4, 'darkMetal', 'metal'); for (let s2 = 0; s2 < 5; s2++) K.wbeam([x - 14.3, 0.5 + s2 * 0.5, z - 9.9 + i * 3.4], [x - 13.7, 0.5 + s2 * 0.5, z - 7.7 + i * 3.4], 0.05, 0.05, MAT.metal); }
    bs(x + 9, 0, z + 5, x + 13, 1.2, z + 8, 'plank', 'wood'); K.deck(x + 11, z + 6.5, 2, 1.5, 0, 1.2, { draw: false, climb: true });
    bs(x + 10, 1.2, z + 6, x + 12.5, 2.3, z + 7.8, 'plank', 'wood'); K.deck(x + 11.25, z + 6.9, 1.25, 0.9, 0, 2.3, { draw: false, climb: true });
    // the tool crib: a caged office (green card spare, the inventory)
    const cz2 = z - d / 2 + 3;
    fence(x + 6, z - d / 2 + 0.2, x + 6, cz2 + 2.5, 3.0, false); fence(x + 6, cz2 + 2.5, x + 14.7, cz2 + 2.5, 3.0, false);
    gate(x + 9, cz2 + 2.5, 0, 1.4, 2.4, 'keycardBlue', 'tool crib');   // (Control's blue card: the spare green card is inside)
    desk(K, x + 12, cz2 + 0.2, 0);
    loot('garage', x + 12, cz2 + 0.6, 0.75, 'Tool crib desk', Math.PI, H, { fixed: fixed(['keycardGreen', 1], ['crowbar', 1]) });
    loot('shed', x + 7.5, cz2 - 1.5, 1.0, 'Tool crib shelves', 0, H, { fixed: [['axe', 1]] });
    bs(x + 6.3, 0, cz2 - 2.6, x + 9, 2.2, cz2 - 2.1, 'pegboard', 'wood'); D.face(PA, 'tools', x + 7.65, 1.3, cz2 - 2.09, 0, 2.6, 1.7);
    D.face(PA, 'tools', x - 1, 2.2, z + d / 2 - 0.16, Math.PI, 3.6, 2.6);
    for (let i = 0; i < 4; i++) strip(K, x - 10 + i * 6.5, 5.38, z, 0, 1.6);
    lt(x - 2, 5.0, z, 0xe8f0ff, 7, 22);
  }

  // ================================================================ ADMINISTRATION (two floors)
  let HAd = null;
  {
    const { x, z, w, d } = BLD.admin, UY = 3.8;
    const win = (side, at, up) => ({ side, at, w: 1.6, sill: up ? UY + 1.0 : 1.0, top: up ? UY + 2.6 : 2.4 });
    const wins = [];
    // [details] one tall opening per bay (sill 1.0 → UY + 2.6) with a brick spandrel built across the floor below: two
    // openings stacked at one spot walled each other in (K.wall's pieces of one filled the other), so every window
    // here was blind brick. East ground floor: the CCTV wall stands there (upper only); west z+5: the vending machines
    const bays = [];
    for (const a of [-17, -11, 11, 17]) bays.push(['s', a, 0], ['n', a, 0]);
    bays.push(['e', -5, 1], ['e', 5, 1], ['w', 5, 0], ['w', -5, 1], ['s', -4, 1], ['s', 4, 1]);
    for (const [sd, a, upOnly] of bays) wins.push(upOnly ? win(sd, a, true) : { side: sd, at: a, w: 1.6, sill: 1.0, top: UY + 2.6 });
    HAd = K.room(x, z, w, d, 0, { h: 7.6, t: 0.3, mat: 'brick', inMat: 'paint3', floor: 'floorTile', name: 'Administration', home: false,
      doors: [{ side: 'n', at: 0, w: 1.6, glassDoor: true }, { side: 's', at: 0, w: 1.1, col: 0x4a5560, hp: 900 }], windows: wins });
    sign(K, x, 2.7, z + d / 2 + 0.2, 0, 'sAdmin', 4.2, 1.2);   // on the public (south) face, over the glass doors
    { // [details] the spandrels (brick outside, paint inside, solid), the frame rails and an upper sill; venetian blinds in
      // every window at all sorts of heights (some right up, a few nearly shut), so you see into the offices and Control
      const t = 0.3, RB = rng(77);
      const at3 = (sd, a) => sd === 's' ? [x + a, z - d / 2, 0, -1] : sd === 'n' ? [x - a, z + d / 2, 0, 1] : sd === 'e' ? [x + w / 2, z + a, 1, 1] : [x - w / 2, z - a, 1, -1];
      for (const [sd, a, upOnly] of bays) {
        const [cx, cz, alongZ, out] = at3(sd, a), hA = 0.8, hT = t / 2 + 0.005;
        const outF = alongZ ? (out > 0 ? 'px' : 'nx') : (out > 0 ? 'pz' : 'nz'), inF = alongZ ? (out > 0 ? 'nx' : 'px') : (out > 0 ? 'nz' : 'pz');
        const ab = (y0, y1, hA2, hT2, off, m) => K.box(cx + (alongZ ? off * out : 0), y0, cz + (alongZ ? 0 : off * out), alongZ ? hT2 : hA2, y1, alongZ ? hA2 : hT2, 0, m);
        if (!upOnly) {
          ab(2.4, UY + 1.0, hA, hT, 0, f => f === outF ? 'brick' : f === inF ? 'paint3' : 'trim');
          K.solid(cx, cz, alongZ ? t / 2 : hA, alongZ ? hA : t / 2, 0, UY + 1.0, 'concrete', 2.4);
          ab(2.4, 2.46, hA, t / 2 + 0.02, 0, 'trim'); ab(UY + 0.95, UY + 1.0, hA, t / 2 + 0.02, 0, 'trim');
          ab(UY + 0.93, UY + 0.98, hA + 0.07, 0.06, t / 2 + 0.05, 'trim');   // the upper sill ledge
        }
        const yaw = alongZ ? Math.PI / 2 : 0, ix = cx - (alongZ ? out * (t / 2 + 0.07) : 0), iz = cz - (alongZ ? 0 : out * (t / 2 + 0.07));
        for (const [s0, s1] of upOnly ? [[UY + 1.0, UY + 2.6]] : [[1.0, 2.4], [UY + 1.0, UY + 2.6]]) {
          if (sd === 'e' && s0 < UY) continue;
          const r = RB(); blinds(K, ix, iz, yaw, 1.6, s0, s1, r < 0.25 ? 0 : r < 0.85 ? 0.2 + RB() * 0.45 : 0.85);
        }
      }
    }
    // the upper floor: a slab with the stairwell cut out, walkable
    const ix0 = x - w / 2 + 0.15, ix1 = x + w / 2 - 0.15, iz0 = z - d / 2 + 0.15, iz1 = z + d / 2 - 0.15;
    const hole = { x0: x + 4.05, x1: x + 5.55, z0: z - 2.6, z1: z + 3.8 };
    for (const [a, b, c2, dd] of [[ix0, iz0, hole.x0, iz1], [hole.x1, iz0, ix1, iz1], [hole.x0, iz0, hole.x1, hole.z0], [hole.x0, hole.z1, hole.x1, iz1]]) {
      bx(a, UY - 0.25, b, c2, UY, dd, f => f === 'top' ? 'floorCarpet2' : f === 'bot' ? 'ceilTile' : 'trim');
      K.deck((a + c2) / 2, (b + dd) / 2, (c2 - a) / 2, (dd - b) / 2, 0, UY, { draw: false });
    }
    flight(x + 4.8, z + 0.6, 0, 1.4, 6.4, 0, UY, 'concrete', { open: false });
    // the stair is barred in lockdown: one gate, three card readers (red, blue, green) — the warden's office is up there
    { const sg = gate(x + 4.8, z - 1.5, 0, 1.5, 2.6, 'keycardRed', 'stair gate: RED lock');
      multiGate(sg, [['keycardBlue', 'stair gate: BLUE lock'], ['keycardGreen', 'stair gate: GREEN lock']]);
      ['redPaint', 'bluePaint', 'greenPaint'].forEach((m, i) => K.box(sg.reader.x, 0.98 - i * 0.1, sg.reader.z, 0.05, 1.05 - i * 0.1, 0.035, 0, m)); }
    railing(hole.x0, hole.z0, hole.x0, hole.z1, UY, false); railing(hole.x1, hole.z0, hole.x1, hole.z1, UY, false); railing(hole.x0, hole.z0, hole.x1, hole.z0, UY, false);
    // ground floor partitions: the visiting room (west), Control (east)
    K.wall(x - 6, iz0, x - 6, iz1, { h: UY - 0.25, t: 0.2, mat: 'paint3', inMat: 'paint1', capMat: 'paint3', openings: [{ at: 0, w: 1.0, door: true, col: 0x6a4a32 }] });
    K.wall(x + 6, iz0, x + 6, iz1, { h: UY - 0.25, t: 0.2, mat: 'paint2', inMat: 'paint3', capMat: 'paint3', openings: [{ at: 5, w: 0.95, door: true, col: 0x4a5560, hp: 900 }, { at: -3, w: 3.0, sill: 1.0, top: 2.3, glass: true }] });
    // upper floor partitions (empty doorways — upstairs doors stand open)
    K.wall(x - 6, iz0, x - 6, iz1, { y0: UY, h: 7.6 - UY, t: 0.2, mat: 'paint3', inMat: 'paint4', capMat: 'paint3', openings: [{ at: 5, w: 1.1 }] });
    K.wall(x + 6, iz0, x + 6, iz1, { y0: UY, h: 7.6 - UY, t: 0.2, mat: 'paint5', inMat: 'paint3', capMat: 'paint3', openings: [{ at: 7, w: 1.1 }] });
    { /* [design] institutional trim round the inside of the outer walls (both floors): a black vinyl cove base and a
         painted chair rail under the window sills — the walls were one flat field of paint floor to ceiling */
      const runs = (a0, a1, cuts) => { let s2 = [[a0, a1]]; for (const [c0, c1] of cuts) s2 = s2.flatMap(([u, v]) => (c1 <= u || c0 >= v) ? [[u, v]] : [[u, c0], [c1, v]].filter(([p, q]) => q - p > 0.05)); return s2; };
      for (const y0 of [0, UY]) {
        const cutN = y0 ? [] : [[x - 0.9, x + 0.9]], cutS = y0 ? [] : [[x - 0.65, x + 0.65]];
        for (const [zz, sg, cuts] of [[iz1, -1, cutN], [iz0, 1, cutS]]) for (const [u, v] of runs(ix0, ix1, cuts)) {
          bx(u, y0, zz + sg * 0.012 - 0.006, v, y0 + 0.11, zz + sg * 0.012 + 0.006, 'rubber');
          bx(u, y0 + 0.9, zz + sg * 0.02 - 0.01, v, y0 + 0.96, zz + sg * 0.02 + 0.01, 'trim');
        }
        for (const [xx, sg] of [[ix0, 1], [ix1, -1]]) {
          bx(xx + sg * 0.012 - 0.006, y0, iz0, xx + sg * 0.012 + 0.006, y0 + 0.11, iz1, 'rubber');
          bx(xx + sg * 0.02 - 0.01, y0 + 0.9, iz0, xx + sg * 0.02 + 0.01, y0 + 0.96, iz1, 'trim');
        }
      }
    }
    // ---- lobby: the metal detector, the x-ray belt, the front counter, benches, flags, the sign ----
    bs(x - 1.4, 0, z + 3.7, x - 1.1, 2.3, z + 4.3, 'appliance', 'metal'); bs(x + 1.1, 0, z + 3.7, x + 1.4, 2.3, z + 4.3, 'appliance', 'metal'); bx(x - 1.4, 2.3, z + 3.7, x + 1.4, 2.5, z + 4.3, 'appliance');
    bs(x - 4.8, 0, z + 5.0, x - 2.2, 1.0, z + 5.7, 'appliance', 'metal', { vault: true }); bx(x - 4.6, 1.0, z + 5.1, x - 2.4, 1.05, z + 5.6, 'rubber');
    bs(x - 5.5, 0, z + 2.5, x - 1.5, 1.1, z + 3.2, 'cabinet', 'wood', { vault: true }); bx(x - 5.55, 1.1, z + 2.45, x - 1.45, 1.16, z + 3.25, 'counter');
    loot('register', x - 3.5, z + 2.9, 1.05, 'Front desk drawer', 0, HAd);
    sign(K, x, 2.3, z - d / 2 + 0.2, 0, 'sHost', 3.0, 1.0);   // (clear of the upper floor slab, 3.55)
    for (const bz of [z - 2, z]) { bs(x - 5, 0, bz - 0.25, x - 3, 0.45, bz + 0.25, 'pWoodDesk', 'wood', { vault: true }); }
    // ---- visiting room: a glass partition with booths (stools, phones) and a few contact tables ----
    const vx = x - 14;
    for (let i = 0; i < 6; i++) { const bz = iz0 + 1.6 + i * 2.8; for (const sd of [-1, 1]) { bs(vx + sd * 0.3, 0.95, bz - 1.38, vx + sd * 1.1, 2.3, bz - 1.32, 'pTile', 'wood'); bx(vx + sd * 0.3 - 0.02, 2.3, bz - 1.4, vx + sd * 1.1 + 0.02, 2.34, bz - 1.3, 'pSteel'); }   // tiled booth dividers with steel caps
      if (i < 5) for (const sd of [-1, 1]) { K.box(vx + sd * 0.33, 1.6, bz, 0.01, 1.85, 0.18, 0, 'white'); K.wbeam([vx + sd * 0.36, 1.25, bz + 0.04], [vx + sd * 0.45, 1.0, bz + 0.1], 0.008, 0.008, MAT.black); } }   // the rules card by each phone, the handset cords
    const vz0 = iz0, vz1 = iz1 - 2.4, vzc = (vz0 + vz1) / 2, vh = (vz1 - vz0) / 2;   // (open at the north end: the inmates' side door)
    K.box(vx, 0, vzc, 0.3, 0.9, vh, 0, 'cabinet'); K.box(vx, 0.9, vzc, 0.32, 0.95, vh, 0, 'counter');
    K.box(vx, 0.95, vzc, 0.012, 2.3, vh, 0, f => f === 'px' || f === 'nx' ? 'glass' : null);
    so(vx - 0.3, vz0, vx + 0.3, vz1, 2.4, 'glass', 0, { window: true });
    for (let i = 0; i < 5; i++) { const bz = iz0 + 1.6 + i * 2.8; for (const sd of [-1, 1]) { K.xadd(G.pipe, MAT.pSteel, K.mat4(vx + sd * 0.8, 0, bz, 0, 0.2, 0.46, 0.2)); K.solid(vx + sd * 0.8, bz, 0.2, 0.2, 0, 0.46, 'metal', 0, { vault: true });   /* [hit] */ bx(vx + sd * 0.33, 1.2, bz - 0.06, vx + sd * 0.36, 1.45, bz + 0.06, 'black'); } }
    for (const [tx, tz] of [[x - 9, z - 5], [x - 9, z + 1], [x - 9, z + 6]]) messTable(K, tx, tz, 0);
    loot('cooler', x - 21.2, z + 7.5, 1.0, 'Vending machine', Math.PI / 2, HAd); K.solid(x - 21.375, z + 7.5, 0.475, 0.6, 0, 1.9, 'metal'); D.abox(PA, { px: 'soda', side: 'grey', top: 'grey' }, x - 21.375, 0, z + 7.5, 0.475, 1.9, 0.6, 0);
    loot('cooler', x - 21.2, z + 5.8, 1.0, 'Snack machine', Math.PI / 2, HAd, { fixed: [['chips', 1]] }); K.solid(x - 21.375, z + 5.8, 0.475, 0.6, 0, 1.9, 'metal'); D.abox(PA, { px: 'snack', side: 'grey', top: 'grey' }, x - 21.375, 0, z + 5.8, 0.475, 1.9, 0.6, 0);
    note('visit', x - 9, z - 5, 0.8);
    // ---- Control: consoles under a wall of CCTV, the key board, the gun locker, Sgt. Okafor's desk ----
    bx(x + 21.6, 0.9, z - 7, x + 21.84, 2.9, z + 7, f => f === 'nx' ? 'pScreen' : 'black');
    bs(x + 19.6, 0, z - 7, x + 21.6, 0.95, z + 7, 'darkMetal', 'metal'); bx(x + 19.55, 0.95, z - 7.05, x + 21.65, 1.0, z + 7.05, 'black');
    // [push] the console's front: steel access doors with seams, vent grilles and a scuffed kick plate (not one flat black slab)
    for (let k = 0; k < 7; k++) { const pz = z - 6 + k * 2; bx(x + 19.585, 0.14, pz - 0.92, x + 19.6, 0.88, pz + 0.92, 'pBars'); bx(x + 19.575, 0.18, pz - 0.88, x + 19.59, 0.84, pz - 0.86, 'black'); bx(x + 19.575, 0.18, pz + 0.86, x + 19.59, 0.84, pz + 0.88, 'black');
      for (let v = 0; v < 5; v++) bx(x + 19.57, 0.62 + v * 0.035, pz - 0.5, x + 19.585, 0.635 + v * 0.035, pz + 0.5, 'black');
      bx(x + 19.57, 0.4, pz + 0.68, x + 19.585, 0.46, pz + 0.74, 'pSteel'); }
    bx(x + 19.57, 0, z - 7, x + 19.6, 0.12, z + 7, 'pSteel');
    for (let k = 0; k < 7; k++) D.top(PA, 'console', x + 20.1, 1.003, z - 6 + k * 2, -Math.PI / 2, 1.9, 0.9);
    for (let i = 0; i < 6; i++) bx(x + 20.6, 1.0, z - 6 + i * 2.4 - 0.4, x + 20.7, 1.45, z - 6 + i * 2.4 + 0.4, 'pScreen');
    desk(K, x + 12, z + 1, -Math.PI / 2);
    loot('cabinet', x + 11.2, z + 1, 0.75, 'Sgt. Okafor\'s desk', Math.PI / 2, HAd, { fixed: fixed(['keycardBlue', 1], ['battery', 2]) });
    note('okafor', x + 12.2, z + 1.5, 0.78);
    lockers(K, x + 9, z + d / 2 - 0.6, Math.PI, 5); loot('closet', x + 9, z + d / 2 - 1.0, 1.0, 'Staff lockers', Math.PI, HAd);
    bs(x + 13.2, 0, z + d / 2 - 0.9, x + 15.2, 2.0, z + d / 2 - 0.2, 'pCopper', 'metal');   // [push] moved west: it stood in front of the south window (its frame showed over the top)
    { const fz = z + d / 2 - 0.9;   // [push] its front: two steel doors (seam, recessed panels, handles, a hasp + padlock), louvres, a stencilled plate
      bx(x + 14.19, 0.06, fz - 0.015, x + 14.21, 1.96, fz, 'black');
      for (const sd of [-1, 1]) { const c = x + 14.2 + sd * 0.5; bx(c - 0.38, 0.25, fz - 0.012, c + 0.38, 1.75, fz - 0.002, 'pBars'); bx(c - sd * 0.42 - 0.015, 0.85, fz - 0.05, c - sd * 0.42 + 0.015, 1.15, fz, 'pSteel');
        for (let v = 0; v < 6; v++) bx(c - 0.25, 1.5 + v * 0.035, fz - 0.016, c + 0.25, 1.515 + v * 0.035, fz - 0.01, 'black'); }
      bx(x + 14.13, 1.0, fz - 0.06, x + 14.27, 1.1, fz, 'pSteel'); bx(x + 14.15, 0.9, fz - 0.08, x + 14.25, 1.0, fz - 0.04, 'pCopper');
      bx(x + 13.95, 1.82, fz - 0.014, x + 14.45, 1.9, fz - 0.004, 'yellowPaint'); }
    loot('police', x + 14.2, z + d / 2 - 1.2, 1.0, 'Control gun locker', Math.PI, HAd, { fixed: [['shotgun', 1], ['shells', 6]] });
    lt(x + 16, 3.4, z, 0xe8f0ff, 5, 14); lt(x - 2, 3.4, z + 2, 0xfff0e0, 4, 14);   // Control, the lobby
    // ---- upstairs: the warden's office (east), records (west) ----
    const ox = x + 14, oz = z;
    bx(ox - 3, UY, oz - 2, ox + 3, UY + 0.01, oz + 3, 'rug0');
    bs(ox - 1.6, UY, oz + 1.2, ox + 1.6, UY + 0.78, oz + 2.2, 'darkWood', 'wood', { vault: true }); bx(ox - 1.65, UY + 0.78, oz + 1.15, ox + 1.65, UY + 0.82, oz + 2.25, 'darkWood');
    bx(ox + 0.4, UY + 0.82, oz + 1.6, ox + 0.85, UY + 0.98, oz + 1.95, 'darkMetal');   // the radio set
    bx(ox - 0.6, UY + 0.82, oz + 1.5, ox - 0.1, UY + 0.84, oz + 1.9, 'white');
    officeChair(K, ox, oz + 2.95, 0, UY, true);   // [fix100] the big high-backed chair
    so(ox - 0.35, oz + 2.8, ox + 0.35, oz + 3.45, UY + 1.3, 'wood', UY);
    loot('nightstand', ox, oz + 1.6, 0.75, 'The warden\'s desk', Math.PI, HAd, { floorY: UY, fixed: fixed(['keycardGold', 1], ['pistol', 1], ['ammo9', 12]) });
    note('pruitt', ox - 0.4, oz + 1.7, UY + 0.84);
    bs(ox + 6.6, UY + 0.06, oz + 7.2, ox + 7.6, UY + 1.2, oz + 8.2, 'darkMetal', 'metal');   // the safe
    { // [fix100] designed: a plinth on feet, a bevelled frame round the door, the maker's plate, a three-spoke handle
      for (const [fx2, fz2] of [[6.7, 7.3], [7.5, 7.3], [6.7, 8.1], [7.5, 8.1]]) bx(ox + fx2 - 0.05, UY, oz + fz2 - 0.05, ox + fx2 + 0.05, UY + 0.06, oz + fz2 + 0.05, 'black');
      for (const [y0b, y1b, z0b, z1b] of [[0.06, 0.12, 7.2, 8.2], [1.14, 1.2, 7.2, 8.2], [0.06, 1.2, 7.2, 7.27], [0.06, 1.2, 8.13, 8.2]]) bx(ox + 6.57, UY + y0b, oz + z0b, ox + 6.6, UY + y1b, oz + z1b, 'pCopper');
      K.xadd(G.plane, MAT.sSafe, K.mat4(ox + 6.534, UY + 0.98, oz + 7.7, -Math.PI / 2, 0.36, 0.16, 1), false);
      for (let i = 0; i < 3; i++) { const a = i / 3 * Math.PI * 2 + 0.3; K.xadd(G.pipe, MAT.chrome, K.mat4(ox + 6.5, UY + 0.6, oz + 7.45, 0, 0.01, 0.14, 0.01, a, 0), false); }
      K.xadd(G.disc, MAT.chrome, K.mat4(ox + 6.51, UY + 0.6, oz + 7.45, 0, 0.03, 0.04, 0.04)); }
    bx(ox + 6.56, UY + 0.1, oz + 7.28, ox + 6.6, UY + 1.1, oz + 8.12, 'pIron');                  // its door (hinges on the south side)
    for (const hy of [0.25, 0.95]) bx(ox + 6.54, UY + hy, oz + 8.12, ox + 6.6, UY + hy + 0.12, oz + 8.17, 'chrome');
    K.xadd(G.disc, MAT.chrome, K.mat4(ox + 6.53, UY + 0.78, oz + 7.62, 0, 0.03, 0.085, 0.085)); K.xadd(G.disc, MAT.black, K.mat4(ox + 6.515, UY + 0.78, oz + 7.62, 0, 0.012, 0.05, 0.05));   // the combination dial
    // (the handle: the three spokes above)
    bx(ox + 6.6, UY + 1.2, oz + 7.2, ox + 7.6, UY + 1.23, oz + 8.2, 'black');
    loot('police', ox + 6.2, oz + 7.7, 0.6, 'The warden\'s safe', -Math.PI / 2, HAd, { floorY: UY, fixed: fixed(['sewerKey', 1], ['medkit', 1], ['ammo9', 10]) });
    loot('shelf', ox + 0.62, oz + 1.78, 0.95, 'The warden\'s radio', Math.PI, HAd, { floorY: UY, radio: true });
    note('wardenLog', ox - 1.15, oz + 1.45, UY + 0.84);   // (beside the memo, not on the radio set)
    // [fix100] the bookcases: open double-sided stacks (a centre back, end panels, shelf boards, uprights every 2 m) with
    // the books standing on every shelf, both faces
    for (const bz of [oz - 8.6, oz - 6.0]) { so(ox - 6, bz - 0.25, ox + 6, bz + 0.25, UY + 2.4, 'wood', UY);
      bx(ox - 6, UY, bz - 0.012, ox + 6, UY + 2.36, bz + 0.012, 'darkWood'); bx(ox - 6.02, UY + 2.36, bz - 0.26, ox + 6.02, UY + 2.42, bz + 0.26, 'darkWood'); bx(ox - 6, UY, bz - 0.24, ox + 6, UY + 0.08, bz + 0.24, 'darkWood');
      for (let k2 = 0; k2 <= 6; k2++) { const px = ox - 6 + k2 * 2; bx(px - (k2 === 0 ? 0 : 0.02), UY, bz - 0.25, px + (k2 === 6 ? 0 : 0.02), UY + 2.36, bz + 0.25, 'darkWood'); }
      for (let s2 = 0; s2 < 5; s2++) { const y = UY + 0.08 + s2 * 0.46;
        if (s2) bx(ox - 6, y - 0.025, bz - 0.24, ox + 6, y, bz + 0.24, 'darkWood');
        for (let k2 = 0; k2 < 6; k2++) for (const sd of [-1, 1]) K.xadd(G.plane, MAT.pBooks, K.mat4(ox - 5 + k2 * 2, y + 0.18, bz + sd * 0.2, sd > 0 ? 0 : Math.PI, 1.96, 0.36, 1), false); } }
    bs(ox + 4, UY, oz - 3, ox + 6.5, UY + 0.45, oz - 1.8, 'fabric4', 'cloth', { vault: true }); bx(ox + 4, UY + 0.45, oz - 3, ox + 6.5, UY + 0.95, oz - 2.75, 'fabric4');
    // the flag: a brass-topped pole on a weighted base in the corner, the cloth hanging limp in folds
    K.xadd(G.pipe, MAT.chrome, K.mat4(ox - 3.6, UY, oz + 3.6, 0, 0.02, 2.3, 0.02)); K.xadd(G.pipe, MAT.darkMetal, K.mat4(ox - 3.6, UY, oz + 3.6, 0, 0.2, 0.06, 0.2)); K.xadd(G.ball, MAT.yellowPaint, K.mat4(ox - 3.6, UY + 2.34, oz + 3.6, 0, 0.05, 0.05, 0.05)); K.solid(ox - 3.6, oz + 3.6, 0.2, 0.2, 0, UY + 2.3, 'metal', UY);   // [hit]
    for (let k = 0; k < 5; k++) { const fx = ox - 3.56 + k * 0.065, fz = oz + 3.6 + (k % 2 ? 0.035 : -0.035); bx(fx, UY + 1.0 + k * 0.04, fz - 0.006, fx + 0.07, UY + 2.2, fz + 0.006, k === 0 ? 'bluePaint' : k % 2 ? 'white' : 'redPaint'); }
    // records: filing cabinets (searchable), a conference table
    for (let i = 0; i < 6; i++) { const fz = z - 8.8 + i * 1.0; K.solid(x - 21.5, fz, 0.3, 0.4, 0, UY + 1.35, 'metal', UY); for (const s3 of [-0.2, 0.2]) D.abox(D.A, { px: 'filing', side: 'steel', top: 'steel' }, x - 21.5, UY, fz + s3, 0.3, UY + 1.35, 0.2, 0); if (i % 2 === 0) loot('cabinet', x - 21, fz, 0.9, 'Filing cabinet', Math.PI / 2, HAd, { floorY: UY }); }
    bs(x - 16, UY, z - 1, x - 10, UY + 0.76, z + 1.4, 'darkWood', 'wood', { vault: true });
    for (let i = 0; i < 4; i++) { strip(K, x - 16 + i * 10, UY - 0.26, z - 4, 0, 1.4); strip(K, x - 16 + i * 10, 7.58, z + 4, 0, 1.4); }
    lt(ox, 7.2, oz, 0xfff0d8, 4, 13, UY);   // [fix100] (its fill pool on the upstairs floor)   // the warden's office
  }

  // ================================================================ OUTSIDE: gatehouse, car park, helipad, river, woods
  {
    const { x, z, w, d } = BLD.gatehouse;
    const H = K.room(x, z, w, d, 0, { h: 3.2, t: 0.3, mat: 'brick', inMat: 'paint3', floor: 'floorTile', name: 'Gatehouse', home: false,
      doors: [{ side: 's', at: 0, w: 1.1, col: 0x4a5058 }, { side: 'n', at: 0, w: 1.4, glassDoor: true }], windows: [{ side: 'n', at: -3, w: 2, sill: 1, top: 2.3 }, { side: 'n', at: 3, w: 2, sill: 1, top: 2.3 }, { side: 'e', at: 0, w: 2.4, sill: 1, top: 2.3 }] });
    lockers(K, x - 4.5, z + 1, Math.PI / 2, 5); loot('closet', x - 4.1, z + 1, 1.0, 'Staff lockers', Math.PI / 2, H);
    bs(x + 2, 0, z - 1, x + 4.6, 1.05, z - 0.3, 'cabinet', 'wood', { vault: true }); loot('cabinet', x + 3.3, z - 0.6, 1.0, 'Sign-in desk', 0, H);
    for (let i = 0; i < 2; i++) { bs(x - 1.1 + i * 1.6, 0, z + 1.2, x - 0.9 + i * 1.6, 1.0, z + 1.6, 'chrome', 'metal'); }   // [hit] solid posts
  }
  // cars in the staff lot (searchable), light poles
  const lot = [[-38, 119, 0, 3, 'suv'], [-20, 119, 0, 5, 'pickup'], [10, 119, 0, 6, 'sedan'], [-26, 149, Math.PI, 4, 'sedan'], [-32, 131, Math.PI, 0, 'sedan']];
  for (const [cx2, cz2, yaw, ci, ty] of lot) { try { K.car(cx2, cz2, yaw, ci, ty); } catch (e) { /* car kit unavailable: skip */ } }
  for (const [lx, lz] of [[-58, 134], [-30, 134], [0, 134], [28, 134], [52, 110], [52, 140]]) K.streetLamp(lx, lz, Math.PI / 2);
  for (const [lx, lz] of [[-90, -60], [-90, 0], [-90, 60], [90, -60], [90, 0], [90, 60], [-50, -92.4], [50, -92.4], [-50, 92.4], [50, 92.4]]) K.streetLamp(lx, lz, 0);
  // the warden's helipad: a raised concrete pad, edge lights, a windsock
  {
    const hx = SPOTS.helipad.x, hz = SPOTS.helipad.z;
    K.slab(hx - 12, hz - 12, hx + 12, hz + 12, 'drive', 'concrete');
    bx(hx - 9.2, 0.03, hz - 9.2, hx + 9.2, 0.06, hz + 9.2, 'concrete'); decal(K, hx, 0.065, hz, 18, 18, 0, 'pHeli');
    for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; K.xadd(G.ball, i % 3 ? MAT.pGreen : MAT.yellowPaint, K.mat4(hx + Math.cos(a) * 9.6, 0.1, hz + Math.sin(a) * 9.6, 0, 0.12, 0.08, 0.12)); }
    K.xadd(G.pipe, MAT.pRail, K.mat4(hx + 13, 0, hz - 10, 0, 0.05, 5, 0.05)); K.solid(hx + 13, hz - 10, 0.1, 0.1, 0, 5, 'metal');
    K.xadd(G.cone, MAT.orange, K.mat4(hx + 13.05, 4.9, hz - 10, 0, 0.3, 1.6, 0.3, 0, -Math.PI / 2));
    // [hit] windsock now hangs off the pole top (it used to float 0.85 m away)
    bs(hx + 10, 0, hz + 9, hx + 13, 2.6, hz + 12, 'pCinderOut', 'concrete');   // a fuel shed
    loot('garage', hx + 11.5, hz + 8.6, 1.0, 'Helipad fuel shed', 0);
  }
  // the river (west) and its bank; the outfall dock
  {
    K.water(-158, -150, -140, 158, 0.03);
    // the river is not a floor: deep water you can't walk out onto, except the low strip by the dock
    K.solid(-149.5, -115.6, 8.5, 34.4, 0, 1.6, 'water', -2, { window: true }); K.solid(-149.5, 39.6, 8.5, 118.4, 0, 1.6, 'water', -2, { window: true }); K.solid(-149.5, -80, 8.5, 1.2, 0, 0.3, 'water', -2);
    K.region(-140, -150, -132, 158, 'mud', 'grass', 0.8);
    for (let zz = -146; zz < 156; zz += 2.6) { if (Math.abs(zz + 80) < 4) continue; K.rock(-139.5 + R() * 1.2, zz + R(), 0.6 + R() * 0.7); }
    K.deck(-144.5, -80, 4.5, 1.1, 0, 0.42, { mat: 'plank', th: 0.12 });
    for (const px of [-148.6, -145, -141.4]) for (const pz of [-81, -79]) K.xadd(G.pipe, MAT.darkWood, K.mat4(px, -1, pz, 0, 0.12, 1.6, 0.12));
    K.solid(-149.1, -80, 0.05, 1.2, 0, 1.4, 'wood', 0.42);
    for (const pz of [-81.15, -78.85]) K.box(-149.1, 0.42, pz, 0.05, 1.4, 0.05, 0, 'darkWood');   // [hit] a drawn rail where the dock-end block was invisible
    K.box(-149.1, 1.28, -80, 0.04, 1.4, 1.2, 0, 'darkWood'); K.box(-149.1, 0.82, -80, 0.04, 0.92, 1.2, 0, 'darkWood');
  }
  // the woods, a water tower (a landmark you see from the yard), a few stumps and rocks
  {
    const out = (x, z) => x < -104 || x > 104 || z < -104 || z > 104;
    const clear = (x, z) => (x > -64 && x < 56 && z > 108 && z < 156) || (x > 64 && x < 98 && z > 114 && z < 146) || (x > 34 && x < 54 && z > 100) || (x < -132) || (Math.abs(z + 80) < 8 && x < -96) || (Math.abs(x) < 10 && z > 100 && z < 114);
    // three groves (trees are instanced per 40 m cell: a few dense woods cost far less than a scattered ring)
    for (const [gx, gz, gr, n] of [[-40, -132, 18, 70], [40, -134, 16, 60], [132, 20, 20, 70], [132, -120, 16, 40], [-122, 130, 14, 30], [128, 128, 12, 25]]) for (let i = 0; i < n; i++) {
      const a = R() * 6.283, d = Math.sqrt(R()) * gr, x = gx + Math.cos(a) * d * 1.3, z = gz + Math.sin(a) * d;
      if (!out(x, z) || clear(x, z) || (Math.abs(x) < 108 && Math.abs(z) < 108)) continue;
      if (R() < 0.65) K.pine(x, z, 0.8 + R() * 0.7); else K.tree(x, z, 0.8 + R() * 0.5, R() < 0.5 ? 0 : 1);
    }
    for (let i = 0; i < 40; i++) { const x = -156 + R() * 312, z = -148 + R() * 304; if (out(x, z) && !clear(x, z) && !(Math.abs(x) < 106 && Math.abs(z) < 106)) K.rock(x, z, 0.5 + R() * 1.2); }
    // the water tower
    const tx = 128, tz = -60;
    for (const [lx, lz] of [[-3, -3], [3, -3], [3, 3], [-3, 3]]) { K.xadd(G.pipe, MAT.pRail, K.mat4(tx + lx, 0, tz + lz, 0, 0.18, 18, 0.18)); K.solid(tx + lx, tz + lz, 0.25, 0.25, 0, 18, 'metal'); }
    for (const y of [5, 11]) for (const [a, b] of [[[-3, -3], [3, -3]], [[3, -3], [3, 3]], [[3, 3], [-3, 3]], [[-3, 3], [-3, -3]]]) K.wbeam([tx + a[0], y, tz + a[1]], [tx + b[0], y, tz + b[1]], 0.12, 0.12, MAT.pRail);
    K.xadd(G.pipe, MAT.white, K.mat4(tx, 18, tz, 0, 5, 6, 5)); K.xadd(G.cone, MAT.white, K.mat4(tx, 24, tz, 0, 5.3, 2.2, 5.3)); K.xadd(G.pipe, MAT.pRail, K.mat4(tx, 17.6, tz, 0, 5.3, 0.4, 5.3));
    K.chainFence(tx - 8, tz - 8, tx + 8, tz - 8); K.chainFence(tx + 8, tz - 8, tx + 8, tz + 8); K.chainFence(tx + 8, tz + 8, tx - 8, tz + 8);
  }

  // ================================================================ building dressing: downspouts, CCTV, rooftop units
  {
    const dress = (B, h, hvac = 2) => {
      const { x, z, w, d } = B;
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {   // a downspout down each corner, a hopper at the top, a shoe at the foot
        const px = x + sx * (w / 2 + 0.23), pz = z + sz * (d / 2 - 0.6);
        K.xadd(G.pipe, MAT.darkMetal, K.mat4(px, 0.12, pz, 0, 0.065, h + 0.1, 0.065)); K.box(px, h - 0.05, pz, 0.12, h + 0.22, 0.12, 0, 'darkMetal'); K.box(px + sx * 0.05, 0, pz, 0.12, 0.12, 0.1, 0, 'darkMetal');
        for (let k = 1; k < 4; k++) K.box(px - sx * 0.04, k * h / 4, pz, 0.1, k * h / 4 + 0.04, 0.03, 0, 'darkMetal');   // wall straps
      }
      for (const [sx, sz] of [[-1, -1], [1, 1]]) {   // CCTV domes-in-a-box on opposite corners, looking along the walls
        const px = x + sx * (w / 2 + 0.15), pz = z + sz * (d / 2 + 0.15), yy = h - 0.9, yw = Math.atan2(sx, sz);
        K.box(px + sx * 0.12, yy + 0.08, pz + sz * 0.12, 0.03, yy + 0.4, 0.03, 0, 'darkMetal');
        const P = frame(px + sx * 0.18, pz + sz * 0.18, yw);
        const cb = (lz, y0, hx, y1, hz, m) => { const [qx, qz] = P(0, lz); K.box(qx, y0, qz, hx, y1, hz, yw, m); };
        cb(0, yy - 0.06, 0.08, yy + 0.1, 0.18, 'white'); cb(0.17, yy - 0.04, 0.055, yy + 0.08, 0.02, 'black'); cb(-0.02, yy + 0.1, 0.1, yy + 0.12, 0.21, 'appliance');
      }
      for (let i = 0; i < hvac; i++) {   // packaged rooftop units: a cabinet, a fan, a grille, a duct into the roof
        const ux = x + (i - (hvac - 1) / 2) * Math.min(w * 0.3, 8), uz = z + (i % 2 ? -1 : 1) * d * 0.18, y0 = h + 0.22;
        K.box(ux, y0, uz, 0.95, y0 + 0.12, 0.75, 0, 'darkMetal'); K.box(ux, y0 + 0.12, uz, 0.9, y0 + 1.15, 0.7, 0, 'appliance');
        for (let k = 0; k < 6; k++) K.box(ux - 0.9, y0 + 0.25 + k * 0.14, uz, 0.012, y0 + 0.3 + k * 0.14, 0.6, 0, 'darkMetal');   // louvres
        K.xadd(G.pipe, MAT.darkMetal, K.mat4(ux + 0.35, y0 + 1.15, uz, 0, 0.34, 0.08, 0.34)); K.xadd(G.pipe, MAT.black, K.mat4(ux + 0.35, y0 + 1.2, uz, 0, 0.29, 0.04, 0.29));
        K.box(ux - 0.4, y0 + 1.15, uz, 0.3, y0 + 1.2, 0.3, 0, 'darkMetal');
        K.box(ux + 1.25, y0, uz, 0.3, y0 + 0.6, 0.25, 0, 'pSteel');
        K.solid(ux, uz, 0.95, 0.75, 0, y0 + 1.25, 'metal', y0);
      }
    };
    /* [design] the outsides were bare grey boxes: a cast-concrete coping round every roof (a hard top edge, solid to hop),
       grime streaks running down from it, wall-pack lamps on the long sides, a weathered plinth band at the foot */
    const streak = MAT.pStreak || (MAT.pStreak = K.std({ map: K.ctex(64, 256, (g, w, h) => { for (let k = 0; k < 7; k++) { const x = 4 + k * 8.5 + (k % 3) * 2, gr = g.createLinearGradient(0, 0, 0, h * (0.5 + (k % 4) * 0.12)); gr.addColorStop(0, 'rgba(40,36,30,0.55)'); gr.addColorStop(1, 'rgba(40,36,30,0)'); g.fillStyle = gr; g.fillRect(x, 0, 3 + (k % 2) * 3, h); } }, [1, 1]), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 }));
    const trim = (B, h) => {
      const { x, z, w, d } = B, e = 0.15, o = 0.3, ct = 0.42, RS = rng(Math.round(x * 13 + z * 7));
      for (const [cx, cz, hx, hz] of [[x, z - d / 2, w / 2 + o, o], [x, z + d / 2, w / 2 + o, o], [x - w / 2, z, o, d / 2], [x + w / 2, z, o, d / 2]]) {
        K.box(cx, h, cz, hx, h + ct, hz, 0, f => f === 'bot' ? 'darkMetal' : 'concrete'); K.solid(cx, cz, hx, hz, 0, h + ct, 'concrete', h, { vault: true }); }
      for (const [nx, nz, len, yw] of [[0, -1, w, Math.PI], [0, 1, w, 0], [-1, 0, d, -Math.PI / 2], [1, 0, d, Math.PI / 2]]) {
        const fx = x + nx * (w / 2 + e + 0.012), fz = z + nz * (d / 2 + e + 0.012);
        for (let t = -len / 2 + 1.2; t < len / 2 - 1; t += 2.2 + RS() * 3) { const hh = 1.2 + RS() * 1.6, px = nx ? fx : x + t, pz = nx ? z + t : fz; K.xadd(new THREE.PlaneGeometry(0.9 + RS() * 0.8, hh), streak, K.mat4(px, h - hh / 2, pz, yw), false); }
        if (len > 20) for (const t of [-len / 4, len / 4]) { const px = nx ? fx : x + t, pz = nx ? z + t : fz, lx = nx ? nx * 0.09 : 0, lz = nz ? nz * 0.09 : 0;
          K.box(px + lx, Math.min(h - 1.2, 3.6), pz + lz, nx ? 0.09 : 0.18, Math.min(h - 1.2, 3.6) + 0.26, nx ? 0.18 : 0.09, 0, 'darkMetal'); K.box(px + lx * 1.9, Math.min(h - 1.2, 3.6) + 0.02, pz + lz * 1.9, nx ? 0.012 : 0.14, Math.min(h - 1.2, 3.6) + 0.12, nx ? 0.14 : 0.012, 0, 'pLight'); }
      }
    };
    for (const [B, h] of [[BLD.blockA, 7.6], [BLD.blockB, 7.6], [BLD.laundry, 4.6], [BLD.dining, 4.4], [BLD.infirmary, 3.6], [BLD.shop, 5.4], [BLD.seg, 3.4]]) trim(B, h);
    dress(BLD.blockA, 7.6, 3); dress(BLD.blockB, 7.6, 3); dress(BLD.laundry, 4.6); dress(BLD.dining, 4.4); dress(BLD.infirmary, 3.6);
    dress(BLD.shop, 5.4); dress(BLD.seg, 3.4, 1); dress(BLD.admin, 7.6);
  }
  // [fix100] wall dressing inside the work buildings: an extinguisher on its bracket, a wall clock, a notice board, an
  // electrical panel with its conduit (yaw: the way the wall faces, into the room)
  {
    const thing = (x, y, z, yaw, kind, top = 3.4) => {
      const P = frame(x, z, yaw);
      if (kind === 'ext') {
        const [ex, ez] = P(0, 0.1), [bx2, bz2] = P(0, 0.02), [sx, sz] = P(0, 0.006);
        K.box(bx2, y + 0.12, bz2, 0.05, y + 0.32, 0.02, yaw, 'darkMetal');
        K.xadd(G.pipe, MAT.redPaint, K.mat4(ex, y, ez, 0, 0.075, 0.42, 0.075)); K.xadd(G.ball, MAT.redPaint, K.mat4(ex, y + 0.42, ez, 0, 0.075, 0.05, 0.075));
        K.box(ex, y + 0.44, ez, 0.018, y + 0.54, 0.018, yaw, 'black'); K.box(ex, y + 0.53, ez, 0.08, y + 0.55, 0.015, yaw, 'black');
        { const [hx, hz] = P(0.08, 0.1); K.box(hx, y + 0.08, hz, 0.012, y + 0.5, 0.012, yaw, 'black'); }   // the hose
        K.box(sx, y + 0.72, sz, 0.13, y + 0.98, 0.005, yaw, f => f === 'pz' ? 'redPaint' : 'white');   // the FIRE sign over it
      } else if (kind === 'clock') {
        const [cx, cz] = P(0, 0.03), [rx, rz] = P(0, 0.022), [hx, hz] = P(0, 0.056);
        K.xadd(G.disc, MAT.black, K.mat4(rx, y, rz, yaw + Math.PI / 2, 0.04, 0.2, 0.2)); K.xadd(G.disc, MAT.white, K.mat4(cx, y, cz, yaw + Math.PI / 2, 0.04, 0.175, 0.175));
        K.xadd(G.ubox, MAT.black, K.mat4(hx, y, hz, yaw, 0.014, 0.1, 0.006, 0, 2.2), false); K.xadd(G.ubox, MAT.black, K.mat4(hx, y, hz, yaw, 0.01, 0.15, 0.006, 0, -0.7), false);
      } else if (kind === 'board') D.board(D.A, 'notice', x, y, z, yaw, 1.0, 0.7);
      else if (kind === 'panel') {
        const [px, pz] = P(0, 0.08), [qx, qz] = P(0, 0.035);
        K.box(px, y, pz, 0.24, y + 0.7, 0.08, yaw, f => f === 'pz' ? 'appliance' : 'darkMetal'); K.box(qx, y + 0.3, qz, 0.012, y + 0.4, 0.095, yaw, 'black');   // the cabinet, its latch
        K.xadd(G.pipe, MAT.pSteel, K.mat4(px - 0.12 * Math.cos(yaw), y + 0.7, pz + 0.12 * Math.sin(yaw), 0, 0.022, top - y - 0.7, 0.022)); K.xadd(G.pipe, MAT.pSteel, K.mat4(px + 0.12 * Math.cos(yaw), y + 0.7, pz - 0.12 * Math.sin(yaw), 0, 0.022, top - y - 0.7, 0.022));
      }
    };
    const E = -Math.PI / 2, Wf = Math.PI / 2;   // (a wall on the east side faces west, and the other way round)
    thing(-52.14, 3.2, -78, E, 'clock'); thing(-52.14, 0.95, -75, E, 'ext'); thing(-52.13, 1.5, -81.5, E, 'board'); thing(-52.14, 1.3, -72.8, E, 'panel', 4.6);   // laundry
    thing(-41.84, 1.5, -72, Wf, 'board'); thing(-41.84, 0.95, -76.5, Wf, 'ext'); thing(-2.14, 3.0, -74, E, 'clock');                                                 // dining hall
    thing(39.84, 0.95, -83, E, 'ext'); thing(39.84, 2.7, -81.2, E, 'clock');                                                                                         // infirmary ward
    thing(52.14, 0.95, -74, Wf, 'ext'); thing(52.14, 1.4, -70.5, Wf, 'panel', 5.4); thing(81.84, 3.6, -76, E, 'clock');                                               // shop
    thing(12.84, 0.95, -40.5, E, 'ext'); thing(12.84, 2.6, -42.6, E, 'clock');                                                                                       // segregation
  }

  // ================================================================ NIGHT LIGHTING
  // A prison is never dark: floodlight masts over the yard, the tower searchlights, a sodium wall pack over every
  // door, lamps along the top of the wall. All of it is emissive material + merged pools of light on the ground (a
  // few draw calls in all); the real light comes from world.js's small fixed pool of lamp spot lights, handed to
  // whichever of these fixtures is nearest you (K.lamp) — so it costs the same on a phone as Maple's street lamps.
  const myLamps = [...towerLamps];
  {
    // ---- the yard floodlight masts: a 15 m steel pole at each corner, a bank of four lamps aimed into the yard
    const yc = [(YARD.x0 + YARD.x1) / 2, (YARD.z0 + YARD.z1) / 2];
    for (const [mx, mz] of [[-43, 2.5], [43, 2.5], [-43, 60.5], [43, 60.5]]) {
      const HY = 15, a = Math.atan2(yc[0] - mx, yc[1] - mz), P = frame(mx, mz, a);
      K.xadd(G.pipe, MAT.pBars, K.mat4(mx, 0, mz, 0, 0.17, HY + 0.6, 0.17)); K.solid(mx, mz, 0.24, 0.24, 0, HY, 'metal');
      K.box(mx, 0, mz, 0.4, 0.5, 0.4, 0, 'concrete'); K.solid(mx, mz, 0.4, 0.4, 0, 0.5, 'concrete');
      { const [cx2, cz2] = P(0, 0.25); K.box(cx2, HY, cz2, 1.3, HY + 0.12, 0.08, a, 'pBars'); }
      for (const lx of [-0.95, -0.32, 0.32, 0.95]) { const [hx2, hz2] = P(lx, 0.45); K.box(hx2, HY - 0.35, hz2, 0.26, HY + 0.05, 0.2, a, f => f === 'pz' || f === 'bot' ? 'pFlood' : 'darkMetal'); }
      const [hx, hz] = P(0, 0.6), [tx2, tz2] = P(0, 24);
      myLamps.push(K.lamp(hx, HY - 0.2, hz, { pow: 12, dist: 75, angle: 0.7, tx: tx2, tz: tz2, col: 0xe8eeff, halo: 3.0, reach: 24 }));
      decal(K, tx2, 0.05, tz2, 44, 44, a, 'pPoolW');
    }
    // ---- wall packs over the doors (x, y, z, the way the wall faces); the ones marked F are on the bad circuit
    const packs = [
      [-55.85, 4.3, 14.5, Math.PI / 2], [-70, 4.3, 35.15, 0], [-70, 4.3, -45.15, Math.PI, 'F'],                 // A Block: yard door, ends
      [55.85, 4.3, 14.5, -Math.PI / 2], [70, 4.3, 35.15, 0, 'F'], [70, 4.3, -45.15, Math.PI],                   // B Block
      [-67, 4.3, -65.85, 0], [-31, 3.1, -65.85, 0], [-13, 3.1, -65.85, 0, 'F'], [-37, 3.1, -90.15, Math.PI],     // laundry, dining (+ the kitchen's back door)
      [26.6, 3.0, -65.85, 0, 'F'], [67, 4.8, -65.85, 0], [2.4, 3.0, -37.85, 0],                                  // infirmary, shop, segregation
      [0, 4.4, 94.15, 0], [0, 3.2, 73.85, Math.PI], [-3.2, 2.9, 104.35, Math.PI], [3.2, 2.9, 111.65, 0],          // admin (both faces), gatehouse
      [52.5, 2.55, 95.35, Math.PI], [8, 2.6, 68.85, 0, 'F'],                                                            // sally-port booth, yard picket
    ];
    for (const [px, py, pz, yaw, f] of packs) {
      const F = f === 'F', P = frame(px, pz, yaw), [cx2, cz2] = P(0, 0.1);
      K.box(cx2, py - 0.16, cz2, 0.17, py + 0.08, 0.1, yaw, ff => ff === 'bot' || ff === 'pz' ? (F ? 'pSodiumF' : 'pSodium') : 'darkMetal');
      const [tx2, tz2] = P(0, 2.6), [dx2, dz2] = P(0, 2.35);
      const L = K.lamp(cx2, py - 0.2, cz2, { pow: 0.9, dist: 15, angle: 1.0, tx: tx2, tz: tz2, col: 0xffb868 }); L.bad = F; myLamps.push(L);
      decal(K, dx2, 0.05, dz2, 7.5, 4.7, yaw, F ? 'pPoolHF' : 'pPoolH');
    }
    // ---- lamps along the top of the perimeter wall, shining down onto the patrol road inside
    let n = 0;
    for (const [x0, z0, x1, z1, yaw] of [[-88, -99.6, 88, -99.6, 0], [-88, 99.6, 88, 99.6, Math.PI], [-99.6, -76, -99.6, 88, Math.PI / 2], [99.6, -88, 99.6, 88, -Math.PI / 2]]) {
      const L = Math.hypot(x1 - x0, z1 - z0), k = Math.round(L / 22);
      for (let i = 0; i <= k; i++) {
        const t = i / k, px = x0 + (x1 - x0) * t, pz = z0 + (z1 - z0) * t;
        if (Math.abs(px - 44) < 8 && pz > 90) continue;   // (not over the sally port's gates)
        const F = n++ % 4 === 1, P = frame(px, pz, yaw), [cx2, cz2] = P(0, 0.12);
        K.box(cx2, 5.5, cz2, 0.15, 5.72, 0.14, yaw, ff => ff === 'bot' ? (F ? 'pSodiumF' : 'pSodium') : 'darkMetal');
        const [tx2, tz2] = P(0, 3.2), [dx2, dz2] = P(0, 3.4);
        const LL = K.lamp(cx2, 5.45, cz2, { pow: 1.6, dist: 20, angle: 0.95, tx: tx2, tz: tz2, col: 0xffb868 }); LL.bad = F; myLamps.push(LL);
        decal(K, dx2, 0.05, dz2, 10, 6.8, yaw, F ? 'pPoolHF' : 'pPoolH');
      }
    }
    // ---- [fix100] floodlights over the staff car park and the warden's helipad: a pole, a cross-arm, lamp heads
    // aimed at (tx, tz), its pool of light on the ground
    const mast = (mx, mz, tx, tz, HY, nl, pow, dist, reach, ps) => {
      const a = Math.atan2(tx - mx, tz - mz), P = frame(mx, mz, a);
      K.xadd(G.pipe, MAT.pBars, K.mat4(mx, 0, mz, 0, 0.12, HY + 0.4, 0.12)); K.solid(mx, mz, 0.18, 0.18, 0, HY, 'metal');
      K.box(mx, 0, mz, 0.32, 0.45, 0.32, 0, 'concrete'); K.solid(mx, mz, 0.32, 0.32, 0, 0.45, 'concrete');
      { const [cx2, cz2] = P(0, 0.2); K.box(cx2, HY, cz2, 0.34 * nl, HY + 0.1, 0.06, a, 'pBars'); }
      for (let i = 0; i < nl; i++) { const [hx2, hz2] = P((i - (nl - 1) / 2) * 0.62, 0.38); K.box(hx2, HY - 0.32, hz2, 0.24, HY + 0.04, 0.18, a, f => f === 'pz' || f === 'bot' ? 'pFlood' : 'darkMetal'); }
      const [hx, hz] = P(0, 0.5);
      myLamps.push(K.lamp(hx, HY - 0.2, hz, { pow, dist, angle: 0.8, tx, tz, col: 0xe8eeff, halo: 2.2, reach }));
      decal(K, tx, 0.05, tz, ps, ps, a, 'pPoolW');
    };
    mast(-36, 153.6, -36, 133, 11, 3, 6, 55, 18, 34); mast(12, 153.6, 12, 133, 11, 3, 6, 55, 18, 34);
    mast(SPOTS.helipad.x - 12.6, SPOTS.helipad.z - 12.6, SPOTS.helipad.x - 2, SPOTS.helipad.z - 2, 9, 2, 5, 40, 12, 22);
    mast(SPOTS.helipad.x - 12.6, SPOTS.helipad.z + 12.6, SPOTS.helipad.x - 2, SPOTS.helipad.z + 2, 9, 2, 5, 40, 12, 22);
  }
  // dusk to dawn they're on (the street lamps' own photocell rule: world.daylight < 0.45). After the alarm the
  // power goes bad: every so often the whole grid browns out for a moment (the generator catching), and the fixtures
  // on the bad circuit stutter like a dying tube — the cell-block lights too.
  {
    let ph = 0, phF = 0, tOut = -1;
    const flick = p => (Math.sin(p) > -0.3 || Math.sin(p * 0.37) > 0.8) ? 1 : 0.06;
    W.anims.push((dt, t, foc) => {
      const night = W.daylight < 0.45, out = !!(outbreakIt && outbreakIt.shown);
      if (out && tOut < 0) tOut = t;
      let f = 1, fb = 1;
      if (out) {
        const c = (t - tOut) % 26;
        f = c < 0.7 ? (Math.sin(t * 41) > 0.2 ? 0.12 : 0.65) : c > 13 && c < 13.18 ? 0.08 : 0.94 + 0.06 * Math.sin(t * 7.3);
        ph += dt * 13; phF += dt * 9.7; fb = f * flick(ph) * (Math.sin(phF * 0.21) > -0.6 ? 1 : 0.06);
      }
      MAT.pFlood.emissiveIntensity = night ? 3.2 * f : 0.05;
      MAT.pSodium.emissiveIntensity = night ? 2.4 * f : 0.05;
      MAT.pSodiumF.emissiveIntensity = night ? 2.4 * fb : 0.05;
      for (const [k, op, ff] of [['pPoolW', 0.15, f], ['pPoolS', 0.3, f], ['pPoolH', 0.34, f], ['pPoolHF', 0.34, fb]]) { const m = MAT[k], v = night ? op * ff * (1 + (W.rain || 0) * 0.5) : 0; m.opacity = v; m.visible = v > 0.005; }
      MAT.pLight.emissiveIntensity = 1.1 * f; MAT.pLightF.emissiveIntensity = 1.1 * (out ? fb : 1);
      for (const L of myLamps) L.power = L.bad ? fb : f;
      { const m = MAT.pPoolC, v = night ? 0.11 * f : 0; m.opacity = v; m.visible = v > 0.005; }   // [fix100] the ceiling fill indoors
      if (foc) for (const L of towerLamps) if (L && L.halo) { const d = Math.hypot(L.x - foc.x, (L.y - (foc.y ?? 1.6)), L.z - foc.z); L.halo.scale.setScalar(1.8 * Math.min(1, Math.max(0.12, (d - 2.5) / 12))); }   // [fix100] no glare blob filling the cab
      for (const l of plights) l.intensity = l.userData.base * f;
    });
  }

  // ================================================================ THE OUTBREAK (chaos: hidden on the calm morning)
  {
    const blood = (x, z, s = 1, y = 0.035) => decal(K, x, y + 0.002, z, 1.8 * s, 1.8 * s * (0.6 + R() * 0.5), R() * 6, 'pBlood');
    // the infirmary: blood everywhere, beds shoved over, a gurney in the doorway
    outbreakIt = K.chaos(24, -78, () => {
      for (let i = 0; i < 14; i++) blood(10 + R() * 28, -89 + R() * 20, 0.6 + R() * 0.8);
      bx(23, 0.52, -65.7, 25.2, 0.6, -64.9, 'pSteel'); bx(23.05, 0.6, -65.65, 25.15, 0.72, -64.95, 'white'); for (const [lx, lz] of [[23.1, -65.6], [25.1, -65.6], [23.1, -65.0], [25.1, -65.0]]) { K.xadd(G.pipe, MAT.chrome, K.mat4(lx, 0.08, lz, 0, 0.025, 0.45, 0.025)); K.xadd(G.disc, MAT.rubber, K.mat4(lx, 0.04, lz, 0, 0.04, 0.04, 0.04)); }
      K.solid(24.1, -65.3, 1.1, 0.4, 0, 0.72, 'metal', 0, { vault: true });   // the gurney: legs, castors, a stained mattress
      loot('corpse', 30, -84, 0.3, 'Nurse Ames', 0); blood(30, -84, 1.4);
    }, 'infirmary');
    // ambulance at the infirmary door, doors open
    K.chaos(24, -58, () => { try { K.ambulance(24, -58, Math.PI / 2); } catch (e) { } blood(22, -62, 1.2); }, 'amb');
    // the yard: a burning mattress pile, bodies, a dropped tray, blood trails
    K.chaos(0, 30, () => {
      bs(-3, 0, 28, 1, 0.8, 31, 'pMat', 'cloth', { vault: true }); K.emitter({ x: -1, y: 0.8, z: 29.5, kind: 'fire', rate: 1 }); K.emitter({ x: -1, y: 2, z: 29.5, kind: 'smoke', rate: 1 }); K.hazard(-1, 29.5, 1.8, 'fire', 12);
      for (const [cx2, cz2] of [[-12, 24], [6, 40], [20, 15], [-25, 45]]) { blood(cx2, cz2, 1.2); loot('corpse', cx2, cz2, 0.3, 'Body in an orange jumpsuit', 0); }
      for (let i = 0; i < 10; i++) blood(-30 + R() * 60, 8 + R() * 50, 0.5 + R() * 0.6);
    }, 'yard');
    // the cell blocks: mattresses thrown down from the tier, blood on the bars, a table barricade on the upper walkway
    for (const B of [BLD.blockA, BLD.blockB]) K.chaos(B.x, B.z, () => {
      for (let i = 0; i < 8; i++) { const mx = B.x - 6 + R() * 12, mz = B.z - 30 + R() * 60; if (Math.abs(mx - B.x) < 3 && Math.abs(mz - B.z) < 3) continue; bx(mx - 0.4, 0.03, mz - 1, mx + 0.4, 0.14, mz + 1, 'pMat'); }
      for (let i = 0; i < 10; i++) blood(B.x - 9 + R() * 18, B.z - 34 + R() * 68, 0.5 + R() * 0.8);
      for (let i = 0; i < 4; i++) blood(B.x + (R() < 0.5 ? -11 : 11), B.z - 34 + R() * 68, 0.6, 3.43);
      loot('corpse', B.x + 6, B.z - 22, 0.3, 'A dead officer', 0, null, { fixed: [['ammo9', 6]] }); blood(B.x + 6, B.z - 22, 1.3);
    }, 'block' + B.x);
    // the gate: the county bus rammed into the sally port from outside, cruisers, a barricade line, burning cars
    K.chaos(44, 112, () => {
      const P = frame(44, 108, 0.12);
      const [bxx, bzz] = P(0, 0);
      K.box(bxx, 0.4, bzz, 1.3, 3.2, 6, 0.12, f => f === 'top' ? 'white' : 'white'); K.box(bxx, 1.7, bzz, 1.32, 2.4, 5.6, 0.12, f => f === 'px' || f === 'nx' ? 'glass' : null);
      K.box(bxx, 1.0, bzz, 1.33, 1.25, 5.9, 0.12, f => f === 'px' || f === 'nx' ? 'bluePaint' : null);
      { const [fx, fz] = P(0, -6.02); K.box(fx, 1.6, fz, 1.15, 2.9, 0.02, 0.12, f => f === 'nz' ? 'glass' : null); K.box(fx, 0.4, fz, 1.31, 1.0, 0.05, 0.12, 'darkMetal'); }
      { const [fx, fz] = P(0, 6.02); K.box(fx, 2.0, fz, 1.0, 2.9, 0.02, 0.12, f => f === 'pz' ? 'glass' : null); }
      for (let k2 = -4; k2 <= 4; k2 += 1.6) for (const sd of [-1, 1]) { const [fx, fz] = P(sd * 1.335, k2); K.box(fx, 1.75, fz, 0.012, 2.35, 0.5, 0.12, 'pBars'); }   // the window grilles
      { const [fx, fz] = P(0, -6.1); K.box(fx, 0.3, fz, 1.36, 0.62, 0.14, 0.12, 'darkMetal'); K.solid(fx, fz, 1.36, 0.14, 0.12, 0.62, 'metal', 0.3); }   // the crumpled bumper [hit] solid
      for (const sd of [-1, 1]) { const [hx2, hz2] = P(sd * 0.95, -6.06); K.box(hx2, 0.75, hz2, 0.17, 0.89, 0.03, 0.12, sd < 0 ? 'pLight' : 'glass'); const [rx, rz] = P(sd * 0.95, -5.85); K.box(rx, 3.6, rz, 0.12, 3.68, 0.06, 0.12, 'orange'); }
      K.emitter({ x: bxx, y: 1.2, z: bzz - 6.4, kind: 'smoke', rate: 0.4 });
      for (const [lx, lz] of [[-1.15, -4.3], [1.15, -4.3], [-1.15, 3.8], [1.15, 3.8]]) { const [wx2, wz2] = P(lx, lz); K.xadd(G.disc, MAT.rubber, K.mat4(wx2, 0.5, wz2, 0.12, 0.3, 0.5, 0.5));
        // [fix100] the wheels: a steel rim and hub nut on the tyre, a dark wheel well in the skirt over it
        const sd = Math.sign(lx), [hx3, hz3] = P(lx + sd * 0.155, lz), [ax3, az3] = P(sd * 1.31, lz);
        K.xadd(G.disc, MAT.pSteel, K.mat4(hx3, 0.5, hz3, 0.12, 0.012, 0.3, 0.3)); K.xadd(G.disc, MAT.darkMetal, K.mat4(hx3 + Math.cos(0.12) * sd * 0.015, 0.5, hz3 - Math.sin(0.12) * sd * 0.015, 0.12, 0.03, 0.1, 0.1));
        K.box(ax3, 0.4, az3, 0.025, 1.08, 0.62, 0.12, 'black'); }
      // [fix100] the livery: DEPT. OF CORRECTIONS down both flanks under the blue stripe, a gold pinstripe
      for (const sd of [-1, 1]) { const [lx3, lz3] = P(sd * 1.336, 0.3); K.xadd(G.plane, MAT.sBus, K.mat4(lx3, 0.72, lz3, 0.12 + sd * Math.PI / 2, 5.4, 0.5, 1), false);
        const [px3, pz3] = P(sd * 1.334, 0); K.box(px3, 1.3, pz3, 0.025, 1.33, 5.9, 0.12, 'yellowPaint'); }
      K.solid(bxx, bzz, 1.3, 6, 0.12, 3.2, 'metal');
      loot('truck', ...P(1.6, 2), 1.0, 'County transport bus', 0, null, { fixed: [['bandage', 1]] });
      K.emitter({ x: bxx, y: 3.3, z: bzz - 4, kind: 'smoke', rate: 0.6 });
      try { K.policeCar(30, 106, 0.4); K.policeCar(56, 112, -0.6); } catch (e) { }
      try { K.wreck(-20, 131, 0.3, 2, true); K.wreck(14, 143, -1.2, 5, false, 0); } catch (e) { }
      for (const [bx2, bz2, yy] of [[-6, 113, 0], [6, 113, 0], [-14, 114, 0.2]]) { try { K.barricade(bx2, bz2, yy); } catch (e) { } }
      for (let i = 0; i < 6; i++) blood(30 + R() * 30, 104 + R() * 14, 0.8);
    }, 'gate');
    // tower 3: Reyes didn't make it either
    K.chaos(94, -94, () => { blood(94, -94, 1.1, 8.63); loot('corpse', 94.6, -93.4, 8.9, 'Officer Reyes', 0, null, { floorY: 8.6, fixed: fixed(['rifleAmmo', 4]) }); }, 'tower3');
    // the dining hall: tables are bolted down, but the trays went everywhere; the kitchen door's off
    K.chaos(-22, -78, () => { for (let i = 0; i < 30; i++) { const tx = -38 + R() * 32, tz = -76 + R() * 10; bx(tx - 0.22, 0.02, tz - 0.16, tx + 0.22, 0.04, tz + 0.16, 'pSteel'); } for (let i = 0; i < 8; i++) blood(-38 + R() * 32, -88 + R() * 20, 0.6); }, 'dining');
    // the sewer: something came this way
    K.chaos(-110, -80, () => { for (let i = 0; i < 5; i++) blood(-130 + R() * 40, -80 + (R() - 0.5) * 2, 0.4); loot('corpse', -118, -79.2, 0.3, 'A body in the tunnel', 0); }, 'sewer');
  }

  // ================================================================ zombies come from…
  const spawns = [];
  const sp = (x, z) => { spawns.push({ x, z }); };
  for (const [x, z] of [[20, -84], [28, -72], [15.5, -70], [36, -84]]) sp(x, z);                // the infirmary (where it starts)
  for (const B of [BLD.blockA, BLD.blockB]) for (const dz of [-30, -10, 10, 30]) sp(B.x + (dz > 0 ? 4 : -4), B.z + dz);
  for (const [x, z] of [[-20, 20], [20, 30], [0, 50], [-30, 55], [30, 8]]) sp(x, z);             // the yard
  for (const [x, z] of [[-22, -66.9], [-60, -72], [60, -72], [0, -32], [-90, 50], [90, 50], [-90, -40], [90, -40]]) sp(x, z);
  for (const [x, z] of [[-40, 130], [20, 128], [44, 150], [80, 145], [120, 100], [-120, 60], [-125, -120], [120, -130], [0, -140]]) sp(x, z);   // outside
  sp(-120, -80); sp(-130, -80);                                                                    // the sewer

  return {
    name: 'Blackwater Prison',
    start: { ...SPOTS.inmateStart },
    starts: { guard: { ...SPOTS.guardStart }, inmate: { ...SPOTS.inmateStart } },
    home: HB,
    lz: { x: SPOTS.outfall.x, z: SPOTS.outfall.z, yaw: -Math.PI / 2 },
    lzName: 'the river outfall',
    lz2: { x: SPOTS.helipad.x, z: SPOTS.helipad.z, yaw: 0, name: 'the warden\'s helipad' },
    spawns, bounds: K.W.bounds, preset: 'prison', ambient: 'prison',
    /* [design] info.sky: the look this map wants, for weather.js to respect (it re-tints the sky after the preset):
       a cold low grey overcast by day (no blue), sodium-orange glow under the cloud at night */
    sky: { day: { zen: 0x5c6672, hor: 0xa6acb2, fog: 0x99a1a8 }, cloud: 0.86, overcast: true, maxBlue: 0.15, night: { hor: 0x4a3a2c, glow: 0x3a2e22 }, mood: 'cold-grey' },
    names: { lz: 'the river outfall', lz2: 'the warden\'s helipad', town: 'Blackwater State Penitentiary', store: 'the commissary' },
    notes, spots: SPOTS, gates: W.gates,
  };
}
export default buildMap;
