// js/act/maple.js — [act] MAPLE HOLLOW (16–23, 47, 48): basketball hoops, the playground (swings, slide, seesaw), BBQ
// grills, garage doors, a lawnmower, garden hoses, mailboxes, a piano, skateboards, backyard trampolines.
//
// What the town already had is found, not guessed: the kettle grills, hoops, hose reels and mailboxes each left their
// collision box in world.boxes (a 0.3 m grill box 0.95 high, a 9 cm hoop pole 3 m high...), so this file reads them
// back from there. What was missing is built here (A.onBuild, merged like the rest of the town): a hoop on the home
// driveway, detached garages with roll-up doors, a seesaw, backyard trampolines, a mower, an upright piano, skateboards.
// The park's swing seats are re-made as moving parts (the merged ones are folded away) so they really swing.
//
// Everything is local (single player and online): the ball, the swings, the doors are yours; noise reaches the dead.
// Sounds: web/sounds/act/mp_* (real recordings, see sounds/act/CREDITS.txt).
import { aimBone, addTurn } from '../soldier.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export default function setup(A) {
  const { THREE } = A;
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), lerp = (a, b, k) => a + (b - a) * k;
  const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const wrapPi = a => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
  const rnd = (a, b) => a + Math.random() * (b - a), pick = L => L[Math.floor(Math.random() * L.length)];
  const ACT = () => window.ZA_ACT;                         // the core module (its current pose, buffs) at run time
  const outbreak = () => A.G && A.G.phase && A.G.phase !== 'calm';
  const yawTo = (fx, fz, tx, tz) => Math.atan2(tx - fx, tz - fz);
  const R = { hoops: [], grills: [], reels: [], mails: [], garages: [], tramps: [], skates: [], mowers: [], swings: [], slide: null, seesaw: null, piano: null, MAT: null, K: null };

  // ---------------------------------------------------------------- house frames (a Maple house's own local x/z, mirror included)
  const HL = (H, lx, lz) => { const c = Math.cos(H.yaw), s = Math.sin(H.yaw), f = H.flip || 1; return [H.x + lx * f * c + lz * s, H.z - lx * f * s + lz * c]; };
  const toL = (H, x, z) => { const c = Math.cos(H.yaw), s = Math.sin(H.yaw), f = H.flip || 1, dx = x - H.x, dz = z - H.z; return [(dx * c - dz * s) * f, dx * s + dz * c]; };
  const HD = (H, dlx, dlz) => { const c = Math.cos(H.yaw), s = Math.sin(H.yaw), f = H.flip || 1; return [dlx * f * c + dlz * s, -dlx * f * s + dlz * c]; };   // a local direction → world
  const houseOf = (x, z) => (A.world.houses || []).find(H => H.sid && Math.abs(toL(H, x, z)[0]) < 12 && Math.abs(toL(H, x, z)[1]) < 13.5);
  // is this footprint clear of everything solid (other builders' things too)? fences (long thin boxes) are let through
  function clearRect(cx, cz, hx, hz, yaw, skip = () => false) {
    const W = A.world, c = Math.cos(yaw), s = Math.sin(yaw);
    for (const b of W.boxes) {
      if (b.off || skip(b)) continue;
      const dx = b.x - cx, dz = b.z - cz, lx = dx * c - dz * s, lz = dx * s + dz * c, m = Math.min(b.r || 0.3, 0.45);
      if (Math.abs(lx) < hx + m && Math.abs(lz) < hz + m) return false;
    }
    for (const D of W.doors) if (Math.abs((D.x - cx) * c - (D.z - cz) * s) < hx + 0.9 && Math.abs((D.x - cx) * s + (D.z - cz) * c) < hz + 0.9) return false;
    for (const C of W.containers) if ((C.floorY || 0) < 1 && Math.abs((C.x - cx) * c - (C.z - cz) * s) < hx + 0.3 && Math.abs((C.x - cx) * s + (C.z - cz) * c) < hz + 0.3) return false;
    return true;
  }

  // ---------------------------------------------------------------- shared look (made once; shared by every copy → few draw calls)
  let KIT = null;
  function kit(K) {
    if (KIT) return KIT;
    const { std, ctex } = K;
    KIT = {};
    // a basketball: orange pebbled leather, black seams (the eight-panel pattern on a sphere's UV)
    KIT.ballMat = std({ map: ctex(256, 128, (g, w, h) => {
      g.fillStyle = '#c45a1c'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '90,30,6' : '240,140,80'},${0.12 + Math.random() * 0.14})`; g.fillRect(Math.random() * w, Math.random() * h, 1.4, 1.4); }
      g.strokeStyle = '#1b120c'; g.lineWidth = 2.6;
      for (const u of [0, 0.5]) { g.beginPath(); g.moveTo(u * w, 0); g.lineTo(u * w, h); g.stroke(); }
      g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();
      for (const u0 of [0.25, 0.75]) { g.beginPath(); for (let y = 0; y <= h; y += 2) { const t = y / h; g.lineTo((u0 + Math.sin(t * Math.PI) * 0.085 * (u0 < 0.5 ? 1 : -1)) * w, y); } g.stroke(); }
    }), roughness: 0.78 });
    KIT.ballGeo = new THREE.SphereGeometry(0.12, 20, 14);
    KIT.board = std({ map: ctex(256, 176, (g, w, h) => { g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, w, h); g.strokeStyle = '#c0392b'; g.lineWidth = 9; g.strokeRect(6, 6, w - 12, h - 12); g.lineWidth = 7; g.strokeRect(w * 0.34, h * 0.5, w * 0.32, h * 0.33);
      for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(80,70,50,${Math.random() * 0.1})`; g.fillRect(Math.random() * w, Math.random() * h, 3, 9); } }), roughness: 0.35 });
    KIT.rimGeo = new THREE.TorusGeometry(0.23, 0.011, 8, 28).rotateX(Math.PI / 2);
    KIT.netMat = new THREE.MeshStandardMaterial({ map: ctex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = '#fbfbf6'; g.lineWidth = 3; for (let k = -1; k < 3; k++) { g.beginPath(); g.moveTo(k * 32, 0); g.lineTo(k * 32 + 64, 64); g.stroke(); g.beginPath(); g.moveTo(k * 32 + 64, 0); g.lineTo(k * 32, 64); g.stroke(); } }, [6, 2]), alphaTest: 0.4, transparent: false, side: THREE.DoubleSide, roughness: 0.9 });
    KIT.netGeo = new THREE.CylinderGeometry(0.225, 0.14, 0.42, 14, 1, true).translate(0, -0.21, 0);
    // a skateboard: a maple deck (printed underside, black grip on top), two trucks, four urethane wheels
    KIT.deckTop = std({ map: ctex(64, 256, (g, w, h) => { g.fillStyle = '#1d1d1f'; g.fillRect(0, 0, w, h); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); } }), roughness: 0.95 });
    KIT.deckBot = std({ map: ctex(64, 256, (g, w, h) => { const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#d9452b'); gr.addColorStop(0.5, '#f0b429'); gr.addColorStop(1, '#2b6cb0'); g.fillStyle = gr; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(0,0,0,.55)'; g.font = 'bold 26px Helvetica'; g.save(); g.translate(w / 2 + 9, h / 2); g.rotate(-Math.PI / 2); g.fillText('MAPLE', -44, 0); g.restore(); }), roughness: 0.6 });
    KIT.wheel = std({ color: 0xeee6cf, roughness: 0.45 });
    KIT.deckGeo = (() => { const s = new THREE.Shape(), L = 0.4, W2 = 0.1; s.moveTo(-W2, -L + 0.08); s.quadraticCurveTo(-W2, -L, 0, -L); s.quadraticCurveTo(W2, -L, W2, -L + 0.08); s.lineTo(W2, L - 0.08); s.quadraticCurveTo(W2, L, 0, L); s.quadraticCurveTo(-W2, L, -W2, L - 0.08); s.closePath();
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.013, bevelEnabled: false, curveSegments: 6 }).rotateX(Math.PI / 2); const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const z = p.getZ(i); if (Math.abs(z) > 0.29) p.setY(i, p.getY(i) + (Math.abs(z) - 0.29) * 0.55); }   // the kicked-up nose and tail
      g.computeVertexNormals(); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 0.2 + 0.5, p.getZ(i) / 0.8 + 0.5); return g; })();
    // a trampoline: galvanised frame, blue safety pads over the springs, a black woven jumping mat
    KIT.pad = std({ map: ctex(128, 32, (g, w, h) => { g.fillStyle = '#2f6fb3'; g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,255,255,.12)'; for (let x = 0; x < w; x += 32) g.fillRect(x, 0, 2, h); }, [12, 1]), roughness: 0.7 });
    KIT.mat = std({ map: ctex(128, 128, (g, w, h) => { g.fillStyle = '#121214'; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.07)'; for (let k = 0; k < w; k += 4) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k, h); g.stroke(); g.beginPath(); g.moveTo(0, k); g.lineTo(w, k); g.stroke(); } }, [6, 6]), roughness: 0.85, side: THREE.DoubleSide });
    // a push mower: a red steel deck, black wheels, the engine and its pull cord, a folding handle
    KIT.mowerRed = std({ color: 0xb3261e, roughness: 0.42, metalness: 0.35 });
    // an upright piano: polished dark wood, the keyboard (52 white keys' worth, printed), a bench
    KIT.keys = std({ map: ctex(512, 32, (g, w, h) => { g.fillStyle = '#f6f2e6'; g.fillRect(0, 0, w, h); const n = 36, kw = w / n; g.fillStyle = '#9a958a'; for (let i = 0; i <= n; i++) g.fillRect(i * kw, 0, 1, h);
      g.fillStyle = '#121212'; for (let i = 0; i < n; i++) { const m = i % 7; if (m === 0 || m === 1 || m === 3 || m === 4 || m === 5) g.fillRect((i + 1) * kw - kw * 0.3, 0, kw * 0.6, h * 0.62); } }), roughness: 0.3 });
    KIT.lacquer = std({ color: 0x1c120c, roughness: 0.22, metalness: 0.05 });
    // garage door panels: white steel with the raised-panel pressing
    KIT.gdoor = std({ map: ctex(256, 64, (g, w, h) => { g.fillStyle = '#ecebe6'; g.fillRect(0, 0, w, h); for (let k = 0; k < 4; k++) { const x0 = 8 + k * 62; g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(x0, 10, 54, 3); g.fillRect(x0, 10, 3, 44); g.fillStyle = 'rgba(255,255,255,.6)'; g.fillRect(x0, 51, 54, 3); g.fillRect(x0 + 51, 10, 3, 44); }
      g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 0, w, 2); }), roughness: 0.45, metalness: 0.2 });
    KIT.pegboard = std({ map: ctex(128, 128, (g, w, h) => { g.fillStyle = '#b48a5a'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a2a1a'; for (let y = 4; y < h; y += 8) for (let x = 4; x < w; x += 8) g.fillRect(x, y, 2, 2); }, [2, 1]), roughness: 0.9 });
    KIT.patty = new THREE.CylinderGeometry(0.055, 0.055, 0.018, 14);
    KIT.unit = new THREE.BoxGeometry(1, 1, 1); KIT.cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 14); KIT.cyl6 = new THREE.CylinderGeometry(0.5, 0.5, 1, 6);
    return KIT;
  }
  const xa = (K, geo, mat, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0, sh = true) => K.xadd(geo, mat, K.mat4(x, y, z, ry, sx, sy, sz, rx, rz), sh);

  // ================================================================ BUILD (while the town is built; merged with it)
  A.onBuild('maple', (K) => {
    const W = K.W, MAT = K.MAT, KT = kit(K); R.K = K; R.MAT = MAT;
    const homes = W.houses.filter(H => H.sid);
    const HOME = homes.find(H => H.x === -44 && H.z === 17) || homes[0];
    const near = H => Math.hypot(H.x - HOME.x, H.z - HOME.z);
    // ---- 16 · what the town already has: hoops on poles over some drives (the 9 cm pole, 3 m high)
    for (const b of W.boxes) if (Math.abs(b.hx - 0.09) < 1e-3 && Math.abs(b.hz - 0.09) < 1e-3 && Math.abs(b.y1 - 3.0) < 1e-3) {
      const H = houseOf(b.x, b.z); if (!H) continue; const [lx, lz] = toL(H, b.x, b.z); if (Math.abs(lx - 10.75) > 0.2 || Math.abs(lz + 1.2) > 0.2) continue;
      R.hoops.push(hoopRec(H));
    }
    // ...and one more on the home driveway (no hoop there yet): pole, arm, glass-white board, orange rim, white net
    if (!R.hoops.some(h => h.H === HOME)) {
      const [px, pz] = HL(HOME, 10.75, -1.2), [bx, bz] = HL(HOME, 10.03, -1.2), [rx, rz] = HL(HOME, 9.77, -1.2), [ax, az] = HL(HOME, 10.39, -1.2), yaw = HOME.yaw + (HOME.flip > 0 ? 0 : Math.PI);
      xa(K, KT.cyl, MAT.darkMetal, px, 1.55, pz, 0, 0.17, 3.1, 0.17);
      xa(K, KT.cyl, MAT.concrete, px, 0.05, pz, 0, 0.42, 0.1, 0.42);
      xa(K, KT.unit, MAT.darkMetal, ax, 2.98, az, yaw, 0.72, 0.07, 0.07); xa(K, KT.unit, MAT.darkMetal, ax, 3.2, az, yaw, 0.72, 0.05, 0.05, 0, 0.55);
      xa(K, KT.unit, KT.board, bx, 3.25, bz, yaw + Math.PI / 2, 1.2, 0.8, 0.035);
      xa(K, KT.rimGeo, MAT.orange || MAT.redPaint, rx, 3.0, rz, 0, 1, 1, 1, 0, 0, false);
      xa(K, KT.netGeo, KT.netMat, rx, 2.99, rz, 0, 1, 1, 1, 0, 0, false);
      K.solid(px, pz, 0.09, 0.09, 0, 3.0, 'metal');
      R.hoops.push(hoopRec(HOME));
    }
    // ---- 18 · kettle grills on the patios (their 0.3 m box, 0.95 high, vaultable)
    for (const b of W.boxes) if (Math.abs(b.hx - 0.3) < 1e-3 && Math.abs(b.hz - 0.3) < 1e-3 && Math.abs(b.y1 - 0.95) < 1e-3 && b.mat === 'metal' && b.vault) {
      const H = houseOf(b.x, b.z); if (!H) continue; const [, lz] = toL(H, b.x, b.z); if (lz > -6 || lz < -7.6) continue;
      R.grills.push({ x: b.x, z: b.z, H, yaw: H.yaw });
    }
    // ---- 21 · hose reels on the side walls (a plastic box 0.95 high by the outside tap)
    for (const b of W.boxes) if (b.mat === 'plastic' && Math.abs(b.y1 - 0.95) < 1e-3 && b.vault) {
      const H = houseOf(b.x, b.z); if (!H) continue; const [lx, lz] = toL(H, b.x, b.z); if (Math.abs(lx + 6.3) > 0.3) continue;
      const [tx, tz] = HL(H, -6.19, lz - 0.7), [sx, sz] = HL(H, -7.1, lz - 0.2), [ox, oz] = HD(H, -1, 0);
      R.reels.push({ x: b.x, z: b.z, H, tap: { x: tx, y: 0.6, z: tz }, stand: { x: sx, z: sz }, out: { x: ox, z: oz } });
    }
    // ---- 22 · mailboxes at the kerb (0.13 × 0.25, 1.25 high); the door faces the street
    for (const b of W.boxes) if (Math.abs(b.hx - 0.13) < 1e-3 && Math.abs(b.hz - 0.25) < 1e-3 && Math.abs(b.y1 - 1.25) < 1e-3) {
      const H = houseOf(b.x, b.z); if (!H) continue;
      const [fx, fz] = HD(H, 0, 1);
      R.mails.push({ x: b.x, z: b.z, H, box: b, yaw: b.yaw, door: { x: b.x + fx * 0.25, y: 1.06, z: b.z + fz * 0.25 }, f: { x: fx, z: fz } });
    }
    // ---- 19 · detached garages with roll-up doors (on drives with room for one; never the home lot, the truck's, the old garage's)
    const gCands = homes.filter(H => H !== HOME && !(H.x === 68 && H.z === 17) && !(H.x === -92 && H.z === -17) && !R.hoops.some(h => h.H === H)).sort((a, b) => near(a) - near(b));
    for (const H of gCands) { if (R.garages.length >= 3) break; buildGarage(K, H, R.garages.length === 0); }
    // ---- 48 · trampolines in back yards (round, 3.6 m; clear of trees, washing lines, sheds, other builders' things)
    for (const H of homes.slice().sort((a, b) => near(a) - near(b))) {
      if (R.tramps.length >= 4) break;
      const line = W.boxes.some(b => Math.abs(b.hx - 0.05) < 1e-3 && Math.abs(b.y1 - 1.9) < 1e-3 && Math.abs(toL(H, b.x, b.z)[1] + 10) < 0.3 && Math.abs(toL(H, b.x, b.z)[0]) < 11);
      for (const [lx, lz] of [[-6.8, -9.4], [-7.4, -8.9], [5.4, -9.6]]) {
        if (line && lz < -8.4) continue;
        const [x, z] = HL(H, lx, lz);
        if (!clearRect(x, z, 2.1, 2.1, H.yaw) || W.treeSpots && W.treeSpots.some(([tx, tz]) => Math.hypot(tx - x, tz - z) < 3.2)) continue;
        buildTrampoline(K, x, z, H); break;
      }
    }
    // ---- 17 · the playground (the park lot): the seesaw beside the swings
    { const PK = W.houses.find(h => false); void PK;
      const px = -20, pz = -17, sx = px - 0.8, sz = pz - 5.9;   // (between the sandbox and the slide; the dirt path runs past it)
      buildSeesaw(K, sx, sz, 0);
      R.swings = [-2, 0].map(lx => ({ top: V3(px + lx, 2.4, pz), x: px + lx, z: pz, yaw: 0, L: 1.88, th: 0, w: 0, amp: 0 }));
      R.slide = { x: px + 5, z: pz - 4.45, top: { x: px + 5, y: 1.53, z: pz - 3.3 } };
    }
    // ---- 47 · skateboards: on the home drive's apron, by the playground path, in front of the corner store
    /* [w9] integration: the boards are rides now (rides.js: ollies, grinds, the others see you) — same three places, so none here */
    for (const [lx, lz, H, yaw] of []) {
      let x, z;
      if (H === HOME) [x, z] = HL(HOME, lx, lz); else if (H === 'store') { x = 20 + lx; z = -17 + lz; } else { x = -20 + lx; z = -17 + lz; }
      R.skates.push({ x, z, yaw, y: 0, home: { x, z, yaw } });
    }
    // ---- 20 · a push mower: in the first garage, and one left out on a front lawn near home
    // (the garage one is added by buildGarage); one on the lawn of the nearest house without a garage
    { const H = homes.filter(h => h !== HOME && !R.garages.some(g => g.H === h)).sort((a, b) => near(a) - near(b))[0];
      if (H) { const [x, z] = HL(H, -3.2, 8.3); R.mowers.push({ x, z, yaw: H.yaw + 0.6, home: { x, z, yaw: H.yaw + 0.6 } }); } }
    // ---- 23 · an upright piano in the home's living room, against the wall by the front window
    buildPiano(K, HOME);
  });

  function hoopRec(H) {
    const [rx, rz] = HL(H, 9.77, -1.2), [bx, bz] = HL(H, 10.03, -1.2), [px, pz] = HL(H, 10.75, -1.2), [nx, nz] = HD(H, -1, 0), [tx, tz] = HD(H, 0, 1);
    return { H, rim: V3(rx, 3.0, rz), board: V3(bx, 3.25, bz), n: V3(nx, 0, nz), t: V3(tx, 0, tz), pole: { x: px, z: pz }, wall: null };
  }

  // ---------------------------------------------------------------- 19 · a detached single garage at the head of the drive
  function buildGarage(K, H, withMower) {
    const KT = kit(K), MAT = K.MAT;
    const [gx, gz] = HL(H, 8.95, -4.85), yaw = H.yaw + Math.PI / 2;   // room local -x faces the street (the door), +x the back yard
    if (!clearRect(gx, gz, 3.2, 2.05, yaw, b => b.hx > 2.5 || b.hz > 2.5 || (b.mat === 'metal' && b.y1 < 0.9))) return;   // (the AC's pad may graze a corner)
    const c = Math.cos(yaw), s = Math.sin(yaw), RL = (lx, lz) => [gx + lx * c + lz * s, gz - lx * s + lz * c];
    const away = (H.flip || 1) > 0 ? 'n' : 's';
    const G = K.room(gx, gz, 5.8, 3.6, yaw, { h: 2.6, t: 0.16, mat: H.sid || 'siding0', inMat: 'paint1', surf: 'wood', floor: 'concrete', roof: 'gable', roofMat: H.roofM || 'shingle0', ridge: 1.0, home: false, name: 'Garage',
      doors: [{ side: 'w', at: 0, w: 2.5, door: false, top: 2.15 }], windows: [{ side: away, at: 0.9, w: 0.9, sill: 1.25, top: 1.85 }], inside: [[0.5, 0]] });
    // inside: a workbench with a pegboard and its tools, a steel shelf unit of paint cans and boxes (searchable)
    { const [bx, bz] = RL(2.55, -0.6); K.block(bx, 0, bz, 0.28, 0.9, 0.85, yaw, 'plank', 'wood');
      const [px, pz] = RL(2.7, -0.6); xa(K, KT.unit, KT.pegboard, px, 1.45, pz, yaw, 0.02, 0.9, 1.6);
      for (let k = 0; k < 5; k++) { const [tx, tz] = RL(2.66, -1.2 + k * 0.3); xa(K, KT.unit, k % 2 ? MAT.redPaint : MAT.darkMetal, tx, 1.35 + (k % 3) * 0.12, tz, yaw, 0.03, 0.26, 0.05); }
      const [vx, vz] = RL(2.45, -1.15); xa(K, KT.unit, MAT.darkMetal, vx, 0.98, vz, yaw, 0.18, 0.12, 0.14); }
    { const sz0 = away === 'n' ? -1.5 : 1.5, [sx, sz] = RL(1.0, sz0); K.block(sx, 0, sz, 0.9, 1.8, 0.2, yaw, 'shelfMetal', 'metal');
      for (let k = 0; k < 6; k++) { const [cx, cz] = RL(0.35 + (k % 3) * 0.6, sz0 - Math.sign(sz0) * 0.02); xa(K, KT.cyl, [MAT.redPaint, MAT.white, MAT.bluePaint, MAT.yellowPaint][k % 4], cx, 0.58 + Math.floor(k / 3) * 0.6, cz, 0, 0.18, 0.2, 0.18); }
      const [lx2, lz2] = RL(1.0, sz0 - Math.sign(sz0) * 0.42); K.container('garage', lx2, lz2, 0.9, 'Garage shelves', yaw, G); }
    // the roll-up door: seven pressed-steel sections that run up and back along two tracks under the roof
    const [dx, dz] = RL(-2.8, 0), [ox, oz] = RL(-3.4, 0), [ix, iz] = RL(-1.9, 0);
    const box = K.solid(dx, dz, 0.07, 1.25, yaw, 2.15, 'metal');
    for (const sd of [-1, 1]) { const [tx, tz] = RL(-1.5, sd * 1.3); xa(K, KT.unit, MAT.metal, tx, 2.52, tz, yaw, 2.6, 0.05, 0.04, 0, 0, false); const [ux, uz] = RL(-2.75, sd * 1.3); xa(K, KT.unit, MAT.metal, ux, 1.15, uz, yaw, 0.04, 2.3, 0.04, 0, 0, false); }
    const g = { H, G, x: gx, z: gz, yaw, RL, box, open: 0, want: 0, door: { x: dx, z: dz }, out: { x: ox, z: oz }, in: { x: ix, z: iz }, group: null };
    R.garages.push(g);
    // a mower parked just inside, to the side of the door
    if (withMower) { const [mx, mz] = RL(-1.4, -0.95); R.mowers.push({ x: mx, z: mz, yaw: yaw - Math.PI / 2 + 0.2, home: { x: mx, z: mz, yaw: yaw - Math.PI / 2 + 0.2 }, garage: g }); }
    return g;
  }

  // ---------------------------------------------------------------- 48 · a backyard trampoline
  function buildTrampoline(K, x, z, H) {
    const KT = kit(K), MAT = K.MAT, Rr = 1.8, top = 0.9;
    xa(K, new THREE.TorusGeometry(Rr, 0.035, 6, 48).rotateX(Math.PI / 2), MAT.metal, x, top - 0.02, z);
    xa(K, new THREE.RingGeometry(1.5, Rr + 0.08, 48, 1).rotateX(-Math.PI / 2), KT.pad, x, top + 0.045, z, 0, 1, 1, 1, 0, 0, false);   // the pad's top
    xa(K, new THREE.CylinderGeometry(Rr + 0.08, Rr + 0.08, 0.06, 48, 1, true), KT.pad, x, top + 0.015, z, 0, 1, 1, 1, 0, 0, false);   // its skirt
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2 + 0.26, lx = x + Math.cos(a) * Rr, lz = z + Math.sin(a) * Rr;
      xa(K, KT.cyl, MAT.metal, lx, top / 2, lz, 0, 0.05, top, 0.05);
      const a2 = a + Math.PI / 6, l2x = x + Math.cos(a2) * Rr, l2z = z + Math.sin(a2) * Rr;   // the W leg's foot bar to the next post
      xa(K, KT.cyl, MAT.metal, (lx + l2x) / 2, 0.03, (lz + l2z) / 2, Math.atan2(l2x - lx, l2z - lz), 0.045, Math.hypot(l2x - lx, l2z - lz), 0.045, Math.PI / 2, 0, false); }
    K.solid(x, z, 1.45, 1.45, 0, top + 0.06, 'cloth', 0, { vault: true });
    for (const a of [0, 1]) K.solid(x, z, 1.75, 0.5, a * Math.PI / 2, top + 0.06, 'cloth', 0, { vault: true });
    R.tramps.push({ x, z, top, R: 1.55, H, mat: null, dip: 0 });
  }

  // ---------------------------------------------------------------- 17 · a seesaw (yellow A-frame, a red plank, two seats and handles)
  function buildSeesaw(K, x, z, yaw) {
    const KT = kit(K), MAT = K.MAT;
    for (const sd of [-1, 1]) { xa(K, KT.unit, MAT.yellowPaint, x, 0.28, z + sd * 0.17, yaw, 0.1, 0.56, 0.08, 0, sd * 0.0); xa(K, KT.unit, MAT.yellowPaint, x, 0.02, z + sd * 0.2, yaw, 0.6, 0.04, 0.12); }
    xa(K, KT.cyl, MAT.metal, x, 0.56, z, 0, 0.06, 0.46, 0.06, Math.PI / 2, 0);
    for (const ex of [-1.75, 1.75]) xa(K, KT.cyl, MAT.rubber, x + ex, 0.07, z, 0, 0.32, 0.14, 0.32, 0, 0);   // tyre bumpers under the ends
    K.solid(x, z, 0.3, 0.25, yaw, 0.6, 'metal', 0, { vault: true });
    R.seesaw = { x, z, yaw, pivotY: 0.56, half: 1.85, a: 0.26, va: 0, group: null };
  }

  // ---------------------------------------------------------------- 23 · an upright piano and its bench
  function roomFree(x, z) {   // nothing usable on this floor within a metre (the attic's boxes overhead don't count)
    const W = A.world;
    if ((W.furn || []).some(f => (f.floorY || 0) < 1 && Math.hypot(f.x - x, f.z - z) < 1.0)) return false;
    if (W.containers.some(c => (c.floorY || 0) < 1 && (c.y ?? 0) < 2 && Math.hypot(c.x - x, c.z - z) < 0.95)) return false;
    return !W.doors.some(D => Math.hypot(D.x - x, D.z - z) < 1.4);
  }
  function buildPiano(K, H) {
    const KT = kit(K), MAT = K.MAT;
    // against the living room's inner wall (z 0.4), between the stove side and the TV: try a few places, keep the first free one
    for (const [lx, lz, face] of [[-4.08, 0.78, 1], [-4.18, 0.78, 1]]) {   // (left of the kitchen doorway, under the painting)
      const [x, z] = HL(H, lx, lz), [fx, fz] = HD(H, 0, face), yaw = Math.atan2(fx, fz);
      if (!clearRect(x, z, 0.8, 0.35, yaw, b => b.hx > 2 || b.hz > 2 || b.y0 > 1.9 || (Math.min(b.hx, b.hz) <= 0.13 && Math.max(b.hx, b.hz) > 0.45)) || !roomFree(x, z)) continue;
      const P = (a, b) => [x + fx * b + fz * a, z + fz * b - fx * a];   // a: along the wall (right), b: out of the wall
      const [bx, bz] = P(0, 0); xa(K, KT.unit, KT.lacquer, bx, 0.62, bz, yaw, 1.48, 1.24, 0.5);           // the case
      const [kx, kz] = P(0, 0.32); xa(K, KT.unit, KT.lacquer, kx, 0.7, kz, yaw, 1.4, 0.06, 0.16);         // the key bed
      xa(K, KT.unit, KT.keys, kx, 0.735, kz + 0, yaw, 1.24, 0.012, 0.14, 0, 0, false);                     // the keys
      const [lx1, lz1] = P(0, 0.36); xa(K, KT.unit, KT.lacquer, lx1, 0.35, lz1, yaw, 1.36, 0.06, 0.05);   // the toe rail
      for (const a of [-0.66, 0.66]) { const [cx, cz] = P(a, 0.34); xa(K, KT.unit, KT.lacquer, cx, 0.35, cz, yaw, 0.08, 0.7, 0.12); }
      const [mx, mz] = P(0, 0.27); xa(K, KT.unit, MAT.white, mx, 1.02, mz, yaw, 0.32, 0.22, 0.01, -0.25, 0, false);   // sheet music on the desk
      const [sx, sz] = P(0, 0.88); xa(K, KT.unit, KT.lacquer, sx, 0.47, sz, yaw, 0.8, 0.06, 0.34);         // the bench
      for (const a of [-0.34, 0.34]) for (const b of [0.75, 1.01]) { const [qx, qz] = P(a, b); xa(K, KT.unit, KT.lacquer, qx, 0.22, qz, yaw, 0.04, 0.44, 0.04, 0, 0, false); }
      K.solid(bx, bz, 0.74, 0.25, yaw, 1.24, 'wood'); K.solid(sx, sz, 0.4, 0.17, yaw, 0.5, 'wood', 0, { vault: true });
      const [px, pz] = P(0, 0.4), [ex, ez] = P(0, 0.9);
      R.piano = { x: px, z: pz, yaw: yaw + Math.PI, keys: { x: kx, y: 0.75, z: kz }, seat: { x: sx, z: sz, y: 0.5 }, f: { x: fx, z: fz }, side: { x: fz, z: -fx }, stand: { x: ex + fx * 0.45, z: ez + fz * 0.45 }, H };
      return;
    }
  }

  // ================================================================ DYNAMIC PARTS (made once the map is up)
  let READY = null;
  function ready() {
    const W = A.world; if (!W || !W.mapInfo || READY === W) return; READY = W;
    const K = R.K || W.kit, KT = kit(K), MAT = R.MAT || K.MAT, scene = A.scene;
    // the ball (one; shared by every hoop)
    BALL.mesh = new THREE.Mesh(KT.ballGeo, KT.ballMat); BALL.mesh.castShadow = true; BALL.mesh.visible = false; scene.add(BALL.mesh);
    // the swings: fold away the merged seats and chains, hang moving ones in their place
    for (const sw of R.swings) {
      carve(MAT.rubber, sw.x - 0.3, 0.42, sw.z - 0.16, sw.x + 0.3, 0.64, sw.z + 0.16);
      carve(MAT.darkMetal, sw.x - 0.3, 0.5, sw.z - 0.05, sw.x + 0.3, 2.36, sw.z + 0.05);
      const g = new THREE.Group(); g.position.copy(sw.top); scene.add(g);
      const arm = new THREE.Group(); g.add(arm); sw.arm = arm;
      const seat = new THREE.Mesh(K.GEO.swingSeat, MAT.rubber); seat.position.set(0, -sw.L, 0); seat.castShadow = true; arm.add(seat);
      for (const ox of [-0.22, 0.22]) { const ch = new THREE.Mesh(KT.cyl6, MAT.darkMetal); ch.scale.set(0.03, sw.L - 0.02, 0.03); ch.position.set(ox, -sw.L / 2, 0); arm.add(ch); }
      bake(arm); sw.obj = g;
    }
    // the seesaw's plank (it rocks)
    if (R.seesaw) { const ss = R.seesaw, g = new THREE.Group(); g.position.set(ss.x, ss.pivotY, ss.z); g.rotation.y = ss.yaw; scene.add(g);
      const rock = new THREE.Group(); g.add(rock); ss.rock = rock; ss.obj = g;
      const pl = new THREE.Mesh(KT.unit, MAT.redPaint); pl.scale.set(ss.half * 2, 0.06, 0.26); pl.position.y = 0.06; pl.castShadow = true; rock.add(pl);
      for (const sd of [-1, 1]) { const st = new THREE.Mesh(KT.unit, MAT.black); st.scale.set(0.36, 0.05, 0.3); st.position.set(sd * (ss.half - 0.22), 0.11, 0); rock.add(st);
        const hp = new THREE.Mesh(KT.cyl, MAT.yellowPaint); hp.scale.set(0.04, 0.32, 0.04); hp.position.set(sd * (ss.half - 0.52), 0.25, 0); rock.add(hp);
        const hb = new THREE.Mesh(KT.cyl, MAT.yellowPaint); hb.scale.set(0.035, 0.34, 0.035); hb.rotation.x = Math.PI / 2; hb.position.set(sd * (ss.half - 0.52), 0.4, 0); rock.add(hb); }
      bake(rock); rock.rotation.z = ss.a; }
    // trampoline mats (they give under you)
    for (const T of R.tramps) { const geo = new THREE.CircleGeometry(T.R, 40).rotateX(-Math.PI / 2); const m = new THREE.Mesh(geo, KT.mat); m.position.set(T.x, T.top + 0.02, T.z); m.receiveShadow = true; scene.add(m); T.mat = m; }
    // garage doors (seven sections each)
    for (const g of R.garages) { const grp = new THREE.Group(); grp.position.set(g.x, 0, g.z); grp.rotation.y = g.yaw; scene.add(grp); g.group = grp; g.panels = [];
      const im = new THREE.InstancedMesh(KT.unit, KT.gdoor, 7); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; grp.add(im); g.im = im;
      for (let k = 0; k < 7; k++) g.panels.push(new THREE.Object3D());   // (each section's place on the track; drawn as one instanced mesh)
      const hd = new THREE.Mesh(KT.unit, MAT.darkMetal); hd.scale.set(0.04, 0.04, 0.22); grp.add(hd); g.handle = hd;
      setGarage(g, 0); }
    // mowers
    for (const M of R.mowers) { M.obj = makeMower(K); M.obj.position.set(M.x, 0, M.z); M.obj.rotation.y = M.yaw; scene.add(M.obj); }
    // skateboards
    for (const B of R.skates) { B.obj = makeBoard(K); B.obj.position.set(B.x, 0.075, B.z); B.obj.rotation.y = B.yaw; scene.add(B.obj); }
    // mailbox doors (a dark mouth and a flap that drops open)
    for (const M of R.mails) { const yaw = Math.atan2(M.f.x, M.f.z); const g = new THREE.Group(); g.position.set(M.door.x + M.f.x * 0.006, 0.99, M.door.z + M.f.z * 0.006); g.rotation.y = yaw; g.visible = false; scene.add(g);
      const mouth = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.17), MAT.black); mouth.position.set(0, 0.085, 0.001); g.add(mouth);
      const fl = new THREE.Group(); g.add(fl); const flap = new THREE.Mesh(KT.unit, MAT.darkMetal); flap.scale.set(0.25, 0.19, 0.012); flap.position.set(0, 0.095, 0.006); fl.add(flap);
      M.obj = g; M.flap = fl; }
    // the hose (a sagging green line from the reel to your hand) and the spray
    HOSE.line = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(16 * 3), 3)), new THREE.LineBasicMaterial({ color: 0x2f7a33 })); HOSE.line.frustumCulled = false; HOSE.line.visible = false; scene.add(HOSE.line);
    HOSE.pts = makeSpray(); scene.add(HOSE.pts);
    GRILLFX.smoke = makeSmoke(); scene.add(GRILLFX.smoke.obj);
    CLIP.pts = makeClippings(); scene.add(CLIP.pts.obj);
  }
  // fold the merged geometry of one material inside a box down to nothing (the parts that now move are re-made)
  function carve(mat, x0, y0, z0, x1, y1, z1, dry = false) {
    if (!mat) return 0; let n = 0; const v = V3();
    A.scene.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || o.material !== mat || !o.geometry || !o.geometry.attributes.position) return;
      const g = o.geometry; if (!g.boundingBox) g.computeBoundingBox(); const bb = g.boundingBox; o.updateWorldMatrix(true, false);
      const wb = bb.clone().applyMatrix4(o.matrixWorld); if (wb.max.x < x0 || wb.min.x > x1 || wb.max.y < y0 || wb.min.y > y1 || wb.max.z < z0 || wb.min.z > z1) return;
      const p = g.attributes.position, inv = o.matrixWorld.clone().invert(), c = V3((x0 + x1) / 2, y0, (z0 + z1) / 2).applyMatrix4(inv); let k = 0;
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (v.x >= x0 && v.x <= x1 && v.y >= y0 && v.y <= y1 && v.z >= z0 && v.z <= z1) { if (!dry) p.setXYZ(i, c.x, c.y, c.z); k++; } }
      if (k && !dry) { p.needsUpdate = true; g.computeBoundingSphere(); } n += k;
    });
    return n;
  }
  // merge a moving thing's parts into one mesh per material (a mower is 6 draw calls, not 16)
  function bake(group) {
    group.updateMatrixWorld(true);
    const inv = group.matrixWorld.clone().invert(), by = new Map(), kids = [];
    group.traverse(o => { if (o === group || !o.isMesh || Array.isArray(o.material)) return; kids.push(o);
      let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
      if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
      g.applyMatrix4(t4m.multiplyMatrices(inv, o.matrixWorld)); if (!by.has(o.material)) by.set(o.material, []); by.get(o.material).push(g); });
    for (const o of kids) o.parent.remove(o);
    for (const [m, list] of by) { const mg = mergeGeometries(list); if (!mg) continue; const mesh = new THREE.Mesh(mg, m); mesh.castShadow = true; mesh.receiveShadow = true; group.add(mesh); }
    return group;
  }
  const t4m = new THREE.Matrix4();
  function makeMower(K) {
    const KT = kit(K), MAT = K.MAT, g = new THREE.Group(), add = (geo, m, x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.set(rx, ry, rz); o.castShadow = true; g.add(o); return o; };
    add(KT.cyl, KT.mowerRed, 0, 0.17, 0, 0.52, 0.12, 0.52);                     // the deck
    add(KT.unit, KT.mowerRed, 0, 0.17, -0.26, 0.5, 0.1, 0.14);                   // its rear chute
    add(KT.cyl, MAT.black, 0, 0.3, 0.02, 0.24, 0.16, 0.24); add(KT.cyl, MAT.darkMetal, 0, 0.42, 0.02, 0.18, 0.1, 0.18);   // the engine, its tank
    add(KT.unit, MAT.black, 0.1, 0.36, 0.13, 0.1, 0.08, 0.08);                   // the air filter
    for (const [x, z] of [[-0.25, 0.22], [0.25, 0.22], [-0.25, -0.22], [0.25, -0.22]]) add(KT.cyl, MAT.rubber, x, 0.09, z, 0.18, 0.05, 0.18, 0, 0, Math.PI / 2);
    for (const sd of [-1, 1]) add(KT.cyl, MAT.metal, sd * 0.2, 0.55, -0.42, 0.024, 0.85, 0.024, -0.85, 0, 0);   // the handle's two bars, raked back
    add(KT.cyl, MAT.black, 0, 0.82, -0.77, 0.035, 0.44, 0.035, 0, 0, Math.PI / 2);   // the grip
    add(KT.unit, MAT.redPaint, 0, 0.47, 0.06, 0.05, 0.04, 0.03);                // the pull-cord handle on the engine
    g.userData.grip = V3(0, 0.82, -0.77); g.userData.cord = V3(0, 0.47, 0.06);
    return bake(g);
  }
  function makeBoard(K) {
    const KT = kit(K), MAT = K.MAT, g = new THREE.Group();
    const top = new THREE.Mesh(KT.deckGeo, KT.deckTop); top.position.y = 0.02; g.add(top);   // the grip tape (the printed deck under it)
    const bot = new THREE.Mesh(KT.deckGeo, KT.deckBot); bot.position.y = 0.004; bot.scale.set(0.995, 1, 0.995); g.add(bot);
    for (const z of [-0.24, 0.24]) { const tr = new THREE.Mesh(KT.unit, MAT.metal); tr.scale.set(0.17, 0.03, 0.05); tr.position.set(0, -0.02, z); g.add(tr);
      for (const x of [-0.09, 0.09]) { const w = new THREE.Mesh(KT.cyl, KT.wheel); w.scale.set(0.054, 0.035, 0.054); w.rotation.z = Math.PI / 2; w.position.set(x, -0.047, z); g.add(w); } }
    return bake(g);
  }

  // ================================================================ THE POSE FOR RIDES: swings, the slide, the seesaw, the trampoline
  // opt.frame(dt, Z, r) fills r each frame: { x, y, z (the feet's root), yaw, pitch, roll, pc (pivot height for pitch),
  // seat: Vector3|null (hips go there), thigh, shin (world dirs or null), spread }. The body blends in/out by Z.w.
  const fw = V3(), lf = V3(), UP = V3(0, 1, 0), t1 = V3(), t2 = V3(), t3 = V3(), qA = new THREE.Quaternion(), eu = new THREE.Euler();
  const axes = yaw => { fw.set(Math.sin(yaw), 0, Math.cos(yaw)); lf.set(Math.cos(yaw), 0, -Math.sin(yaw)); };
  function hipsTo(S, target, e) { const Hp = S.B.Hips; if (!Hp) return; Hp.getWorldPosition(t1); t2.lerpVectors(t1, target, e); Hp.parent.updateWorldMatrix(true, false); Hp.parent.worldToLocal(t2); Hp.position.copy(t2); }
  function legsTo(S, e, thigh, shin, spread = 0.1) {
    const B = S.B;
    for (const sd of [1, -1]) {
      const N = sd > 0 ? 'Right' : 'Left', th = B[N + 'UpLeg'], kn = B[N + 'Leg'], ft = B[N + 'Foot'], toe = B[N + 'ToeBase'];
      if (!th || !kn || !ft) continue;
      const T = typeof thigh === 'function' ? thigh(sd) : thigh, Sh = typeof shin === 'function' ? shin(sd) : shin;
      if (T) { t3.copy(T).addScaledVector(lf, -sd * spread).normalize(); aimBone(th, kn, t3, e, true); }
      if (Sh) { t3.copy(Sh).addScaledVector(lf, -sd * 0.03).normalize(); aimBone(kn, ft, t3, e, true); }
      if (toe && Sh) aimBone(ft, toe, t3.copy(fw).addScaledVector(UP, -0.25), e * 0.8, true);
    }
  }
  A.registerPose('mpRide', {
    enter: 0.55, exit: 0.5,
    pivot: Z => ({ x: Z.opt.pivot0 ? Z.opt.pivot0.x : Z.at.x, z: Z.opt.pivot0 ? Z.opt.pivot0.z : Z.at.z }),
    start(Z) { Z.r = { x: Z.at.x, y: Z.at.floorY || 0, z: Z.at.z, yaw: Z.at.yaw, pitch: 0, roll: 0, pc: 0.95, seat: null, thigh: null, shin: null, spread: 0.1 }; Z.s0 = { x: Z.S.pos.x, z: Z.S.pos.z, y: Z.S.gy || 0 }; },
    end(Z) { if (Z.opt.end) try { Z.opt.end(Z); } catch (e) { console.error(e); } },
    apply(S, e, Z, dt) {
      const r = Z.r;
      if (Z.opt.frame && Z.phase !== 'out') { try { Z.opt.frame(dt, Z, r); } catch (er) { console.error('[act] maple ride', er); } }
      const out = Z.phase === 'out', bx = out ? Z.stand.x : Z.s0.x, bz = out ? Z.stand.z : Z.s0.z, by = out ? (Z.at.floorY || 0) : Z.s0.y;
      const x = lerp(bx, r.x, e), y = lerp(by, r.y, e), z = lerp(bz, r.z, e);
      Z.yaw = r.yaw; S.yaw = S.aimYaw = S.moveA = r.yaw; axes(r.yaw);
      eu.set(r.pitch * e, r.yaw, r.roll * e, 'YXZ'); qA.setFromEuler(eu);
      t1.set(0, -r.pc, 0).applyQuaternion(qA);
      S.pivot.quaternion.copy(qA); S.pivot.position.set(x, y + r.pc, z).add(t1); S.pivot.updateMatrixWorld(true);   // (S.pos is the pivot's position)
      Z.piv.x = x; Z.piv.z = z;
      if (r.seat) hipsTo(S, r.seat, e);
      if (r.thigh || r.shin) legsTo(S, e, r.thigh, r.shin, r.spread);
      if (r.spine) addTurn(S.B.Spine, lf, r.spine * e);
      if (r.arms) r.arms(S, e);
    },
  });
  const ridePose = (c, at, opt) => c.pose('mpRide', { at, pivot0: { x: at.x, z: at.z }, ...opt });

  // ================================================================ 16 · BASKETBALL HOOPS
  const BALL = { mesh: null, p: V3(), v: V3(), state: 'off', hoop: null, t: 0, touched: false, scored: false, hold: V3(), from: V3(), to: V3(), lastBounce: 0 };
  const HOOP = { meterT: 0, meterEl: null, c: null };
  const ballR = 0.12;
  function holdPoint(out, k = 0) {   // the ball in front of your chest (k: 0 held, 1 up over your forehead, ready to shoot)
    const S = A.P.s; axes(S.yaw); return out.set(S.pos.x, (S.gy || 0) + lerp(1.12, 2.02, k), S.pos.z).addScaledVector(fw, lerp(0.32, 0.18, k));
  }
  function meter(show, text = '') {
    if (!HOOP.meterEl) { const el = document.createElement('div'); el.id = 'mpMeter'; el.innerHTML = '<div class="tt"></div><div class="bar"><i class="sw"></i><b></b></div>'; document.body.appendChild(el); HOOP.meterEl = el; css(); }
    const el = HOOP.meterEl; el.style.display = show ? '' : 'none'; if (!show) return;
    el.querySelector('.tt').textContent = text;
    el.querySelector('b').style.left = (meterVal() * 100).toFixed(1) + '%';
  }
  const meterVal = () => 0.5 - 0.5 * Math.cos(HOOP.meterT * 2.6);   // 0..1 and back, about two and a half seconds round
  A.registerSpot({
    id: 'maple.hoop', map: 'maple', radius: 7.5, los: false,
    where: () => { ready(); return R.hoops.map(h => ({ x: h.rim.x, z: h.rim.z, y: 3.0, yaw: 0, floorY: 0, h })); },
    label: 'Shoot hoops',
    sub: c => { const st = c.state; return st.made ? `${st.made}/${st.shots} made · best streak ${st.best || 0}` : 'the ball\'s by the drive'; },
    canUse: (G, P, c) => { if (HOOP.c) return false; if (c.world.houseAt && c.world.houseAt(c.S.pos.x, c.S.pos.z, (c.S.gy || 0) + 0.5)) return false; const S = c.S, d = Math.hypot(S.pos.x - c.spot.x, S.pos.z - c.spot.z); if (d < 1.3) return 'Too close — step back from the hoop.'; return nearZ(c.S.pos, 9) ? 'Not with them this close.' : true; },
    use(c) {
      const h = c.spot.rec.h, S = c.S, st = c.state; st.shots ||= 0; st.made ||= 0; st.streak ||= 0;
      const yaw = yawTo(S.pos.x, S.pos.z, h.rim.x, h.rim.z);
      BALL.hoop = h; BALL.st = st; BALL.state = 'held'; BALL.mesh.visible = true; holdPoint(BALL.p); BALL.mesh.position.copy(BALL.p);
      HOOP.c = c; HOOP.meterT = Math.random() * 3;
      const grip = sd => out => { holdPoint(out, BALL.state === 'raise' ? ease(BALL.t / 0.32) : 0); if (BALL.state === 'held' || BALL.state === 'raise') out.copy(BALL.p); axes(S.yaw); out.addScaledVector(lf, -sd * 0.115).addScaledVector(fw, -0.04); return true; };
      c.pose('stand', {
        at: { x: S.pos.x, z: S.pos.z, y: 1.1, yaw, floorY: S.gy || 0 }, pivot: { x: S.pos.x, z: S.pos.z }, stand: { x: S.pos.x, z: S.pos.z },
        prompt: () => BALL.state === 'held' ? { label: 'Shoot!', sub: c.touch ? 'tap when the marker is in the green' : 'E when the marker is in the green · walk off to stop', go: () => shoot(c) } : { label: BALL.state === 'fly' ? '…' : 'Get the ball back', sub: '', go: () => { } },
        update(dt, hh) { if (hh.phase === 'out' || HOOP.c !== c) return; HOOP.meterT += dt; meter(true, `${st.made}/${st.shots}${st.streak > 1 ? ` · ${st.streak} in a row` : ''}`); },
        onLeave() { HOOP.c = null; meter(false); c.hands(1, null); c.hands(-1, null); if (BALL.state === 'held' || BALL.state === 'raise') { BALL.state = 'loose'; BALL.v.set(rnd(-0.4, 0.4), 0.5, rnd(-0.4, 0.4)); BALL.t = 0; } },
      });
      c.hands(1, grip(1), { inT: 0.3, hold: Infinity, curl: 0.5 }); c.hands(-1, grip(-1), { inT: 0.3, hold: Infinity, curl: 0.5 });
      c.later(() => c.sound('act/mp_bounce', BALL.p, { n: 4, gain: 0.5 }), 0.15);
    },
    reset() { BALL.state = 'off'; if (BALL.mesh) BALL.mesh.visible = false; HOOP.c = null; meter(false); },
  });
  function shoot(c) {
    if (BALL.state !== 'held') return;
    const m = meterVal(), err = m - 0.5, h = BALL.hoop;
    BALL.state = 'raise'; BALL.t = 0; BALL.err = err;
    c.SND.throwWhoosh && c.later(() => c.SND.throwWhoosh(), 0.28);
    BALL.st.shots++;
  }
  function release() {
    const h = BALL.hoop, S = A.P.s, err = BALL.err;
    holdPoint(BALL.p, 1);
    const tgt = t1.copy(h.rim).addScaledVector(h.n, 0.02); tgt.y += 0.02;
    const d = Math.hypot(tgt.x - BALL.p.x, tgt.z - BALL.p.z), T = 0.62 + d * 0.085;
    BALL.v.set((tgt.x - BALL.p.x) / T, (tgt.y - BALL.p.y + 4.9 * T * T) / T, (tgt.z - BALL.p.z) / T);
    const good = Math.abs(err) < 0.075, k = good ? err * 0.12 : err * (0.16 + d * 0.012);
    BALL.v.multiplyScalar(1 + k); axes(S.yaw); BALL.v.addScaledVector(lf, (good ? 0 : rnd(-1, 1)) * Math.abs(err) * 0.9);
    BALL.state = 'fly'; BALL.t = 0; BALL.touched = false; BALL.scored = false; BALL.spin = 0;
    if (HOOP.c) { HOOP.c.hands(1, null); HOOP.c.hands(-1, null); }
  }
  const nearZ = (p, r) => ((A.G && ZA_list()) || []).some(u => u && u.s && u.alive && u.hp > 0 && Math.hypot(u.s.pos.x - p.x, u.s.pos.z - p.z) < r);
  const ZA_list = () => { const Z = window.ZA && window.ZA.Z; return Z && Z.list; };
  function ballStep(dt) {
    if (!BALL.mesh || BALL.state === 'off') return;
    const p = BALL.p, v = BALL.v, h = BALL.hoop, S = A.P && A.P.s; BALL.t += dt;
    if (BALL.state === 'held') { holdPoint(p); }
    else if (BALL.state === 'raise') { holdPoint(p, ease(BALL.t / 0.32)); if (BALL.t >= 0.34) release(); }
    else if (BALL.state === 'return') {
      const k = clamp(BALL.t / 0.95, 0, 1), mid = 0.55;
      holdPoint(BALL.to);
      if (k < mid) { const q = k / mid; p.lerpVectors(BALL.from, t2.lerpVectors(BALL.from, BALL.to, mid), q); p.y = lerp(BALL.from.y, ballR, q) + Math.sin(q * Math.PI) * 0.35; }
      else { const q = (k - mid) / (1 - mid); t2.lerpVectors(BALL.from, BALL.to, mid); t2.y = ballR; p.lerpVectors(t2, BALL.to, q); p.y += Math.sin(q * Math.PI) * 0.45; if (!BALL.bnc) { BALL.bnc = true; A.sound('act/mp_bounce', p, { n: 4, gain: 0.6 }); } }
      if (k >= 1) { BALL.state = HOOP.c ? 'held' : 'off'; if (!HOOP.c) BALL.mesh.visible = false; else grabBall(); }
    } else {   // 'fly' / 'loose': real physics: gravity, the rim, the board, the pole, the ground
      const n = Math.ceil(dt / 0.006), h2 = dt / n;
      for (let i = 0; i < n; i++) {
        v.y -= 9.81 * h2; const py = p.y; p.addScaledVector(v, h2);
        if (h) {
          // the rim: the nearest point on the ring
          const dx = p.x - h.rim.x, dz = p.z - h.rim.z, hl = Math.hypot(dx, dz) || 1e-6;
          t1.set(h.rim.x + dx / hl * 0.23, h.rim.y, h.rim.z + dz / hl * 0.23); t2.subVectors(p, t1); const dl = t2.length();
          if (dl < ballR + 0.012) { t2.divideScalar(dl || 1); p.copy(t1).addScaledVector(t2, ballR + 0.0121); const vn = v.dot(t2); if (vn < 0) { v.addScaledVector(t2, -1.55 * vn); v.multiplyScalar(0.86); if (-vn > 0.6) { A.sound('act/mp_rim', p, { n: 2, gain: clamp(-vn / 5, 0.2, 0.9), rate: 1.05 }); if (outbreak()) A.noise(p, 9); } BALL.touched = true; } }
          // the board (a plane in front of the pole, 1.2 × 0.8)
          t2.subVectors(p, h.board); const bd = t2.dot(h.n), along = t2.dot(h.t);
          if (bd < ballR && bd > -0.1 && Math.abs(along) < 0.62 && Math.abs(t2.y) < 0.42) { p.addScaledVector(h.n, ballR - bd); const vn = v.dot(h.n); if (vn < 0) { v.addScaledVector(h.n, -1.6 * vn); if (-vn > 0.8) A.sound('act/mp_board', p, { n: 2, gain: clamp(-vn / 6, 0.2, 0.8), rate: 1.2 }); } BALL.touched = true; }
          // the pole
          const qx = p.x - h.pole.x, qz = p.z - h.pole.z, ql = Math.hypot(qx, qz);
          if (ql < ballR + 0.09 && p.y < 3.0) { const nx = qx / (ql || 1), nz = qz / (ql || 1); p.x = h.pole.x + nx * (ballR + 0.09); p.z = h.pole.z + nz * (ballR + 0.09); const vn = v.x * nx + v.z * nz; if (vn < 0) { v.x -= 1.5 * vn * nx; v.z -= 1.5 * vn * nz; A.sound('act/mp_rim', p, { n: 2, gain: 0.5, rate: 0.7 }); } }
          // through the hoop, downward: a basket
          if (!BALL.scored && BALL.state === 'fly' && py > h.rim.y && p.y <= h.rim.y && Math.hypot(p.x - h.rim.x, p.z - h.rim.z) < 0.19) { BALL.scored = true; scored(); }
        }
        // the ground (the drive), and the house walls roughly: nothing flies far
        if (p.y < ballR) { p.y = ballR; if (v.y < -0.4) { const g2 = clamp(-v.y / 6, 0.15, 1); if (performance.now() - BALL.lastBounce > 60) A.sound('act/mp_bounce', p, { n: 4, gain: g2 }); BALL.lastBounce = performance.now(); if (outbreak()) A.noise(p, 6 * g2); } v.y = -v.y * 0.74; v.x *= 0.86; v.z *= 0.86; if (Math.abs(v.y) < 0.5) v.y = 0; }
        if (p.y <= ballR + 1e-3) { const f = Math.max(0, 1 - 1.4 * h2); v.x *= f; v.z *= f; }
      }
      BALL.spin += dt * 9;
      // back to you: once it's on the ground (or gone wide), it bounces back like a pass
      const settled = p.y <= ballR + 0.01 && Math.hypot(v.x, v.z) < 1.2;
      if (BALL.state === 'fly' && HOOP.c && ((settled && BALL.t > 0.8) || BALL.t > 3.6 || (S && Math.hypot(p.x - S.pos.x, p.z - S.pos.z) > 14))) {
        if (!BALL.scored) { BALL.st.streak = 0; if (BALL.t > 0.3) HOOP.c.think(pick(['Brick.', 'Off the rim.', 'So close.', 'Nope.', 'Airball…']), 1.6); }
        BALL.state = 'return'; BALL.t = 0; BALL.bnc = false; BALL.from.copy(p);
      }
      if (BALL.state === 'loose' && BALL.t > 4) { BALL.state = 'off'; BALL.mesh.visible = false; }
      if (BALL.state === 'fly' && !HOOP.c && BALL.t > 5) { BALL.state = 'off'; BALL.mesh.visible = false; }
    }
    BALL.mesh.position.copy(p); BALL.mesh.rotation.x = BALL.spin || 0;
  }
  function grabBall() { const c = HOOP.c; if (!c) return; const S = c.S; const grip = sd => out => { out.copy(BALL.p); axes(S.yaw); out.addScaledVector(lf, -sd * 0.115).addScaledVector(fw, -0.04); return true; }; c.hands(1, grip(1), { inT: 0.18, hold: Infinity, curl: 0.5 }); c.hands(-1, grip(-1), { inT: 0.18, hold: Infinity, curl: 0.5 }); }
  function scored() {
    const st = BALL.st, c = HOOP.c; st.made++; st.streak++; st.best = Math.max(st.best || 0, st.streak);
    const sw = !BALL.touched;
    if (c) {
      c.toast(sw ? `Swish! ${st.made}/${st.shots}` : `Bucket! ${st.made}/${st.shots}`, 'good', '🏀');
      if (st.streak === 3) c.think('Three in a row. Still got it.', 2);
      if (st.streak === 5) { c.toast('On fire — five straight!', 'good', '🔥'); c.buff('hothand', 90, { label: 'Hot hand', icon: '🏀', stamina: 3 }); }
      if (c.mp && st.streak >= 3) { try { c.MP && c.MP.chat && c.MP.chat(`🏀 ${st.streak} in a row on the driveway`); } catch { } }
    }
  }

  // ================================================================ 17 · THE PLAYGROUND: swings, the slide, the seesaw
  let SWING = null;
  A.registerSpot({
    id: 'maple.swing', map: 'maple', radius: 1.4, los: false,
    where: () => { ready(); return R.swings.map(sw => ({ x: sw.x, z: sw.z, y: 0.55, yaw: sw.yaw, floorY: 0, sw, obj: null })); },
    label: 'Get on the swing', sub: c => outbreak() ? 'just for a minute' : 'kick your legs to go higher',
    canUse: (G, P, c) => !SWING,
    use(c) {
      const sw = c.spot.rec.sw; SWING = sw; sw.amp = Math.max(sw.amp, 0.06); sw.vel = 0.25;
      let squeakDir = 1;
      const seatAt = out => out.set(sw.top.x, sw.top.y - Math.cos(sw.th) * (sw.L - 0.02), sw.top.z + Math.sin(sw.th) * (sw.L - 0.02));
      const chain = sd => out => { const a = (sw.L - 0.78) / sw.L; out.set(sw.top.x - sd * 0.2, sw.top.y - Math.cos(sw.th) * sw.L * a, sw.top.z + Math.sin(sw.th) * sw.L * a); return true; };
      ridePose(c, { x: sw.x, z: sw.z, y: 0.55, yaw: sw.yaw, floorY: 0 }, {
        stand: { x: sw.x, z: sw.z + 0.9 },
        frame(dt, Z, r) {
          const s = V3(); seatAt(s);
          r.x = sw.x; r.z = sw.z; r.y = 0; r.yaw = sw.yaw; r.pc = 0.0; r.pitch = 0;
          r.seat = s.add(t3.set(0, 0.1, -0.05));
          const kick = clamp(sw.vel * 0.9, -0.6, 0.9);
          axes(sw.yaw);
          r.thigh = V3().copy(fw).applyAxisAngle(lf, -sw.th * 0.85 - 0.05).addScaledVector(UP, 0.02);
          r.shin = V3(0, -1, 0).addScaledVector(fw, 0.15 + Math.max(0, kick)).addScaledVector(fw, Math.min(0, kick) * 0.7).applyAxisAngle(lf, -sw.th * 0.6);
          r.spine = -sw.vel * 0.12 - sw.th * 0.15; r.spread = 0.08;
          const sq = Math.sign(sw.vel || 1); if (sq !== squeakDir && sw.amp > 0.12) { squeakDir = sq; A.sound('act/mp_chain', sw.top, { n: 4, gain: clamp(sw.amp * 0.9, 0.15, 0.6), rate: 0.95 + Math.random() * 0.1 }); }
        },
        prompt: () => ({ label: 'Swing higher', sub: c.touch ? 'tap again and again · move the stick to get off' : 'E again and again · W A S D to get off', go: () => { sw.pump = 0.55; } }),
        onLeave() { SWING = null; c.hands(1, null); c.hands(-1, null); },
      });
      c.later(() => { c.hands(1, chain(1), { inT: 0.35, hold: Infinity, curl: 1 }); c.hands(-1, chain(-1), { inT: 0.35, hold: Infinity, curl: 1 }); }, 0.25);
      c.later(() => c.sound('act/mp_chain', sw.top, { n: 4, gain: 0.35 }), 0.4);
    },
  });
  function swingStep(dt) {
    const t = performance.now() / 1000;
    for (const sw of R.swings) {
      if (!sw.arm) continue;
      const g = 9.81 / sw.L; sw.vel ??= 0;
      if (SWING === sw && sw.pump) { sw.vel += Math.sign(sw.vel || 1) * sw.pump * (Math.abs(sw.th) < 0.35 ? 1 : 0.4); sw.pump = 0; }
      sw.vel += (-g * Math.sin(sw.th) - sw.vel * (SWING === sw ? 0.08 : 0.35)) * dt; sw.th += sw.vel * dt;
      sw.th = clamp(sw.th, -1.15, 1.15); sw.amp = Math.max(Math.abs(sw.th), sw.amp * (1 - dt * 0.2));
      const wind = SWING === sw ? 0 : Math.sin(t * 0.9 + sw.x) * 0.02;
      sw.arm.rotation.x = -(sw.th + wind);
    }
  }
  // ---- the slide: up the ladder, sit at the top, whoosh down, on your feet at the bottom
  A.registerSpot({
    id: 'maple.slide', map: 'maple', radius: 1.5,
    where: () => { ready(); const s = R.slide; return s ? [{ x: s.x, z: s.z, y: 0.9, yaw: 0, floorY: 0 }] : []; },
    label: 'Go down the slide', sub: c => (c.state.n ? `${c.state.n} time${c.state.n > 1 ? 's' : ''} down` : 'up the ladder first'),
    use(c) {
      const s = R.slide, x0 = s.x, z0 = s.z; let t = 0, stage = 'climb', whoosh = null, laughed = false; c.state.n = (c.state.n || 0) + 1;
      const zL = z0 + 0.12, zTop = s.top.z, chuteZ0 = zTop + 0.9, chuteZ1 = chuteZ0 + 2.4, yTop = s.top.y;
      const rail = (sd, k) => out => { const q = clamp(k(), 0, 1); out.set(x0 - sd * 0.25, 0.75 + q * 1.4, zL + 0.15 + q * 0.42); return true; };
      ridePose(c, { x: x0, z: z0 - 0.15, y: 0.9, yaw: 0, floorY: 0 }, {
        stand: { x: x0, z: chuteZ1 + 1.3 }, enter: 0.35,
        frame(dt, Z, r) {
          t += dt; r.yaw = 0; r.pitch = 0; r.roll = 0; r.seat = null; r.thigh = r.shin = null; r.spine = 0; r.pc = 0.95; r.x = x0;
          if (stage === 'climb') {   // six rungs in 1.7 s: up one at a time, knees lifting, hands up the rails
            const k = clamp(t / 1.7, 0, 1), step = Math.floor(k * 6), f = k * 6 - step, lift = ease(f);
            r.y = (step + lift) * 0.255; r.z = zL - 0.05 + (step + lift) / 6 * 0.55;
            const up = step % 2 ? 1 : -1; axes(0);
            r.thigh = sd => V3(0, -1, 0).addScaledVector(fw, sd === up ? 0.9 * (1 - lift) + 0.1 : 0.1);
            r.shin = sd => V3(0, -1, 0).addScaledVector(fw, sd === up ? -0.5 * (1 - lift) : -0.05);
            if (step !== Z.lastStep) { Z.lastStep = step; A.sound('r/metal_hit', { x: x0, y: r.y, z: r.z }, { n: 5, gain: 0.12, rate: 1.6 }); }
            if (k >= 1) { stage = 'top'; t = 0; c.hands(1, null); c.hands(-1, null); }
          } else if (stage === 'top') {   // step onto the platform and sit down at the top of the chute
            const k = ease(t / 0.7); r.y = yTop; r.z = lerp(zL + 0.5, zTop + 0.62, k);
            r.seat = V3(x0, yTop + lerp(0.95, 0.15, k), lerp(zL + 0.5, chuteZ0 - 0.05, k));
            r.thigh = V3(0, -1, 0).lerp(V3(0, 0.05, 1), k); r.shin = V3(0, -1, 0).lerp(V3(0, -0.45, 1), k);
            if (t >= 0.7) { stage = 'slide'; t = 0; whoosh = c.sound('act/m_scrape', { x: x0, y: 1, z: chuteZ0 + 1 }, { n: 6, gain: 0.4, rate: 1.9 }); }
          } else if (stage === 'slide') {   // down the chute: gravity on a 26° slope, a little friction; then the flat run-out
            const L = 2.66, a = 2.9, sL = 0.5 * a * t * t, k = clamp(sL / L, 0, 1);
            const zz = lerp(chuteZ0, chuteZ0 + 2.4, k), yy = lerp(1.5, 0.35, k);
            r.y = Math.max(0, yy - 0.42); r.z = zz - 0.35; r.pitch = 0;
            r.seat = V3(x0, yy + 0.12, zz); r.thigh = V3(0, -0.46, 1).normalize(); r.shin = V3(0, -0.5, 1).normalize(); r.spine = -0.25;
            if (k >= 1) { stage = 'run'; t = 0; Z.runV = a * Math.sqrt(2 * L / a); }
          } else if (stage === 'run') {   // the run-out flattens, you stop, you stand
            const k = clamp(t / 0.45, 0, 1); const zz = chuteZ1 + Math.min(0.42, Z.runV * t * (1 - k * 0.5));
            r.y = 0; r.z = zz - 0.35; r.seat = V3(x0, 0.35 + 0.12, zz); r.thigh = V3(0, -0.3, 1).normalize(); r.shin = V3(0, -0.4, 1).normalize();
            if (!laughed) { laughed = true; const fem = /michelle|female|woman/i.test(String(c.P.body || '')); c.sound(`r/v_laugh_${fem ? 'f' : 'm'}`, null, { n: 5, gain: outbreak() ? 0.0 : 0.5 }); c.toast('Wheee!', 'good', '🛝'); }
            if (k >= 1) { stage = 'done'; c.leave('done'); }
          }
        },
        prompt: () => ({ label: stage === 'climb' ? 'Climbing…' : stage === 'top' ? 'Sitting down…' : 'Wheee!', sub: '', go: () => { } }),
        onLeave() { c.hands(1, null); c.hands(-1, null); if (whoosh) whoosh.stop(0.2); },
      });
      c.hands(1, rail(1, () => t / 1.7 + 0.12), { inT: 0.25, hold: 1.6, out: 0.25, curl: 1 });
      c.hands(-1, rail(-1, () => t / 1.7 + 0.2), { inT: 0.3, hold: 1.5, out: 0.25, curl: 1 });
    },
  });
  // ---- the seesaw: sit on the end; push off the ground with your legs, ride up, come down with a bump
  let SEESAW = null;
  A.registerSpot({
    id: 'maple.seesaw', map: 'maple', radius: 1.4,
    where: () => { ready(); const ss = R.seesaw; if (!ss) return []; return [{ x: ss.x - (ss.half - 0.22), z: ss.z, y: 0.35, yaw: Math.PI / 2, floorY: 0 }]; },
    label: 'Sit on the seesaw', sub: 'push off with your legs',
    canUse: () => !SEESAW,
    use(c) {
      const ss = R.seesaw; SEESAW = ss; ss.push = 0; let bumps = 0;
      const endPt = out => { const a = ss.a, ex = -(ss.half - 0.22); out.set(ss.x + ex * Math.cos(a), ss.pivotY + 0.14 + ex * Math.sin(a), ss.z); return out; };
      ridePose(c, { x: ss.x - (ss.half - 0.22), z: ss.z, y: 0.35, yaw: Math.PI / 2, floorY: 0 }, {
        stand: { x: ss.x - ss.half - 0.4, z: ss.z + 0.5 },
        frame(dt, Z, r) {
          const s = endPt(V3()); r.yaw = Math.PI / 2; r.x = s.x - 0.28; r.z = s.z; r.y = Math.max(0, s.y - 0.62); r.pc = 0.95; r.pitch = 0;
          r.seat = s.add(t3.set(-0.02, 0.08, 0)); axes(Math.PI / 2);
          const h = s.y;   // high up, the legs hang; down low, the feet are on the ground and the knees come up
          const low = clamp((0.75 - h) / 0.45, 0, 1);
          r.thigh = V3().copy(fw).addScaledVector(UP, lerp(-0.1, 0.35, low)).normalize(); r.shin = V3(0, -1, 0).addScaledVector(fw, lerp(0.15, -0.35, low)).normalize(); r.spread = 0.14;
          if (ss.bumped) { ss.bumped = false; bumps++; if (bumps === 10) c.toast('Ten bumps. Your back will remember this.', 'grey', '🪵'); }
        },
        prompt: () => ({ label: 'Push off', sub: c.touch ? 'tap when you\'re down · move to get off' : 'E when you\'re down · W A S D to get off', go: () => { if (ss.a > 0.12) { ss.push = 1; c.sound('act/mp_creak', { x: ss.x, y: 0.6, z: ss.z }, { gain: 0.35, rate: 1.1 }); } } }),
        onLeave() { SEESAW = null; c.hands(1, null); c.hands(-1, null); },
      });
      const grip = sd => out => { const a = ss.a, hx = -(ss.half - 0.52); out.set(ss.x + hx * Math.cos(a), ss.pivotY + 0.4 + hx * Math.sin(a), ss.z - sd * 0.15); return true; };
      c.later(() => { c.hands(1, grip(1), { inT: 0.3, hold: Infinity, curl: 1 }); c.hands(-1, grip(-1), { inT: 0.3, hold: Infinity, curl: 1 }); }, 0.3);
    },
  });
  function seesawStep(dt) {
    const ss = R.seesaw; if (!ss || !ss.rock) return;
    // a = tilt (positive: the west end — yours — is down). Your weight pulls it down; a push from your legs sends it up.
    const rest = SEESAW ? 0.27 : 0.27;
    if (ss.push) { ss.va = -1.9; ss.push = 0; }
    ss.va += (SEESAW ? 3.2 : 2.0) * dt; ss.a += ss.va * dt;
    if (ss.a < -0.27) { ss.a = -0.27; ss.va = Math.abs(ss.va) * 0.2; }
    if (ss.a > rest) { if (ss.va > 1.0) { A.sound('act/mp_seesaw', { x: ss.x - ss.half, y: 0.2, z: ss.z }, { gain: clamp(ss.va / 3, 0.25, 0.8) }); ss.bumped = true; if (outbreak()) A.noise({ x: ss.x, y: 0.3, z: ss.z }, 5); } ss.a = rest; ss.va = -ss.va * 0.18; if (Math.abs(ss.va) < 0.2) ss.va = 0; }
    ss.rock.rotation.z = ss.a;
  }

  // ================================================================ 18 · BBQ GRILLS (kettle grills on the patios)
  const GRILLFX = { smoke: null, light: null };
  A.registerSpot({
    id: 'maple.grill', map: 'maple', radius: 1.45,
    where: () => { ready(); return R.grills.map(g => ({ x: g.x, z: g.z, y: 0.9, yaw: g.yaw, floorY: 0, g })); },
    label: c => { const st = c.state; return !st.stage ? 'Fire up the grill' : st.stage === 'lit' ? 'Put the burgers on' : st.stage === 'cook' ? (st.flipped ? 'Take the burgers off' : 'Flip the burgers') : st.stage === 'done' ? 'Grill' : 'Grill'; },
    sub: c => { const st = c.state; if (st.stage === 'done') return 'the cooler\'s empty'; if (st.stage === 'heat') return 'the coals are catching…'; if (st.stage === 'cook') { const d = doneness(st, st.flipped ? 1 : 0); return d < 0.35 ? 'still pink' : d < 0.8 ? 'smells amazing' : d < 1 ? 'nearly there — now!' : 'they\'re burning!'; } return outbreak() ? 'smoke and the smell of meat — they\'ll come' : 'patties in the cooler by the door'; },
    canUse: (G, P, c) => c.state.stage === 'done' ? 'Nothing left to cook. The cooler\'s empty.' : c.state.stage === 'heat' ? 'The coals need a minute.' : true,
    use(c) {
      const st = c.state, g = c.spot.rec.g, top = { x: g.x, y: 0.88, z: g.z };
      const S = c.S, yaw = yawTo(S.pos.x, S.pos.z, g.x, g.z);
      c.pose('stand', { at: { x: S.pos.x, z: S.pos.z, y: 0.9, yaw, floorY: 0 }, pivot: { x: S.pos.x, z: S.pos.z }, stand: { x: S.pos.x, z: S.pos.z }, sub: 'walk off to leave it' });
      c.later(() => c.leave('done'), 1.6);
      if (!st.stage) {   // the lid off, a squirt of fluid, a match: the coals catch
        c.hands(1, { x: g.x, y: 1.12, z: g.z }, { inT: 0.3, hold: 0.25, out: 0.3, curl: 0.9 });
        c.later(() => { lidOpen(g, true); c.sound('act/mp_lid', top, { n: 2, gain: 0.5 }); }, 0.3);
        c.later(() => { c.SND.mech && c.SND.mech('light', V3(g.x, 0.9, g.z)); c.SND.ignite && c.SND.ignite(V3(g.x, 0.9, g.z)); st.stage = 'heat'; st.heat = 0; GRILLS_ON.add({ g, st }); }, 0.9);
        c.think(outbreak() ? 'Smoke means people. Or them. Worth it.' : 'Raj would be proud.', 2);
      } else if (st.stage === 'lit') {   // two patties on the grate
        c.hands(1, { x: g.x + 0.06, y: 0.92, z: g.z }, { inT: 0.3, hold: 0.2, out: 0.3, curl: 0.6 });
        c.later(() => c.hands(-1, { x: g.x - 0.06, y: 0.92, z: g.z }, { inT: 0.3, hold: 0.2, out: 0.3, curl: 0.6 }), 0.35);
        c.later(() => { st.stage = 'cook'; st.t = [0, 0]; st.flipped = false; placePatties(g, st); c.sound('act/mp_sizzle', top, { gain: 0.8 }); st.loop = c.sound('act/mp_fry', top, { loop: true, gain: 0.55 }); }, 0.45);
      } else if (st.stage === 'cook' && !st.flipped) {   // the spatula under, over they go
        c.hands(1, { x: g.x, y: 0.95, z: g.z }, { inT: 0.25, hold: 0.35, out: 0.3, curl: 0.8 });
        c.later(() => { st.flipped = true; st.flipT = 0; c.sound('act/mp_sizzle', top, { gain: 0.7, rate: 1.1 }); }, 0.3);
      } else if (st.stage === 'cook') {   // off the grill and eaten, there on the patio
        c.hands(1, { x: g.x, y: 0.95, z: g.z }, { inT: 0.25, hold: 0.3, out: 0.3, curl: 0.8 });
        c.later(() => eatBurgers(c, g, st), 0.35);
      }
    },
    reset(I) { const st = I.state; if (st.loop) st.loop.stop(0.1); const g = I.rec.g; if (g) { if (g.patties) for (const p of g.patties) p.visible = false; lidOpen(g, false); g.on = false; } GRILLS_ON.clear(); },
  });
  const GRILLS_ON = new Set();
  const doneness = (st, side) => clamp(((st.t || [0, 0])[side] || 0) / 6.5, 0, 1.6);
  function lidOpen(g, open) {
    if (!g.lid) { const K = R.K, KT = kit(K); // carve the merged lid away (only when it was shut) and hang a moving one in its place
      const shut = carve(R.MAT.black, g.x - 0.1, 1.09, g.z - 0.1, g.x + 0.1, 1.25, g.z + 0.1, true) > 0;   // (a shut lid's handle sits up top; an open one hangs off the side: leave that be)
      const n = shut ? carve(R.MAT.black, g.x - 0.33, 0.865, g.z - 0.33, g.x + 0.33, 1.2, g.z + 0.33) : 0;
      const lid = new THREE.Group(); lid.position.set(g.x, 0.86, g.z); A.scene.add(lid); g.lid = lid; g.hadLid = n > 30;
      if (g.hadLid) { const m = new THREE.Mesh(new THREE.SphereGeometry(0.29, 18, 7, 0, Math.PI * 2, 0, Math.PI / 2), R.MAT.black); m.scale.y = 0.85; m.castShadow = true; lid.add(m); const hnd = new THREE.Mesh(KT.cyl, R.MAT.black); hnd.scale.set(0.07, 0.05, 0.07); hnd.position.y = 0.27; lid.add(hnd); }
      g.lidT = 0; }
    g.lidWant = open ? 1 : 0;
    if (open && A.P && A.P.s) { g.lid.rotation.order = 'YXZ'; g.lid.rotation.y = Math.atan2(A.P.s.pos.x - g.x, A.P.s.pos.z - g.z); }   // (it tips back, away from you)
  }
  function placePatties(g, st) {
    const KT = kit(R.K);
    if (!g.patties) { g.pMat = new THREE.MeshStandardMaterial({ color: 0xb05a5a, roughness: 0.8 }); g.patties = [-0.08, 0.08].map(o => { const m = new THREE.Mesh(KT.patty, g.pMat); m.position.set(g.x + o, 0.84, g.z + o * 0.3); A.scene.add(m); return m; }); }
    for (const p of g.patties) { p.visible = true; p.rotation.x = 0; }
  }
  const RAW = new THREE.Color(0xb05a5a), COOKED = new THREE.Color(0x5a3420), BURNT = new THREE.Color(0x1a120d);
  function grillStep(dt) {
    let hot = null;
    for (const G of GRILLS_ON) {
      const { g, st } = G; g.on = true;
      if (st.stage === 'heat') { st.heat += dt; if (st.heat > 3) { st.stage = 'lit'; A.think('The coals are glowing. Burgers on.', 1.8); } }
      if (st.stage === 'cook') {
        st.t[st.flipped ? 1 : 0] += dt;
        if (st.flipped && st.flipT < 0.35) { st.flipT += dt; for (const p of g.patties) { p.rotation.x = Math.PI * ease(st.flipT / 0.35); p.position.y = 0.84 + Math.sin(Math.PI * clamp(st.flipT / 0.35, 0, 1)) * 0.08; } }
        const d = Math.max(doneness(st, 0) * (st.flipped ? 0.5 : 1), st.flipped ? doneness(st, 1) : 0);
        g.pMat.color.copy(RAW).lerp(COOKED, clamp(d, 0, 1)); if (d > 1) g.pMat.color.lerp(BURNT, clamp((d - 1) / 0.6, 0, 1));
        if (doneness(st, st.flipped ? 1 : 0) > 1.6 && !st.warned) { st.warned = true; A.think('Something\'s burning…', 2); }
        if (outbreak() && Math.random() < dt * 0.3) A.noise({ x: g.x, y: 1, z: g.z }, 14);
      }
      if (st.stage === 'done') { GRILLS_ON.delete(G); g.on = false; }
      if (g.on) { if (!hot || dist2(g) < dist2(hot)) hot = g; }
    }
    for (const g of R.grills) if (g.lid) { g.lidT = clamp(g.lidT + (g.lidWant ? dt : -dt) / 0.45, 0, 1); const k = ease(g.lidT), ry = g.lid.rotation.y; g.lid.rotation.x = -k * 1.9; g.lid.position.set(g.x - Math.sin(ry) * k * 0.12, 0.86 + k * 0.05, g.z - Math.cos(ry) * k * 0.12); }
    // one warm light and one smoke plume: on the grill nearest you that's going
    if (hot) { if (!GRILLFX.light) { GRILLFX.light = new THREE.PointLight(0xff7a30, 0, 4.5, 1.8); A.world.addLight(GRILLFX.light); } GRILLFX.light.position.set(hot.x, 0.95, hot.z); GRILLFX.light.intensity = 1.6 + Math.sin(performance.now() / 70) * 0.25 + Math.random() * 0.3; }
    else if (GRILLFX.light) GRILLFX.light.intensity = 0;
    if (GRILLFX.smoke) GRILLFX.smoke.step(dt, hot ? V3(hot.x, 0.95, hot.z) : null);
  }
  const dist2 = g => { const S = A.P && A.P.s; return S ? (g.x - S.pos.x) ** 2 + (g.z - S.pos.z) ** 2 : 0; };
  function eatBurgers(c, g, st) {
    const d0 = doneness(st, 0), d1 = doneness(st, 1), d = (d0 + d1) / 2, burnt = d0 > 1.35 || d1 > 1.35, raw = d0 < 0.6 || d1 < 0.6;
    if (st.loop) st.loop.stop(0.4); for (const p of g.patties) p.visible = false; lidOpen(g, false); c.sound('act/mp_lid', g, { n: 2, gain: 0.4 });
    st.stage = 'done'; c.SND.eat && c.SND.eat(); c.anim('Consume', { up: true });
    const G = c.G, P = c.P, food = burnt ? 18 : raw ? 22 : 46, heal = burnt ? 4 : raw ? 2 : 18;
    G.food = Math.min(100, (G.food || 0) + food); P.hp = Math.min(P.maxHp || 100, P.hp + heal);
    if (burnt) c.toast(`Charcoal burgers. Edible. Just. (+${food} food)`, 'warn', '🍔');
    else if (raw) c.toast(`Pink in the middle… you eat them anyway (+${food} food)`, 'warn', '🍔');
    else { c.toast(`Perfect burgers! +${food} food, +${heal} health`, 'good', '🍔'); c.buff('fed', 120, { label: 'Well fed', icon: '🍔', heal: 0.12 }); }
    void d;
  }
  function makeSmoke() {
    const N = 18, tex = (() => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'); const rg = g.createRadialGradient(32, 32, 0, 32, 32, 32); rg.addColorStop(0, 'rgba(230,230,230,.55)'); rg.addColorStop(1, 'rgba(230,230,230,0)'); g.fillStyle = rg; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; })();
    const geo = new THREE.BufferGeometry(), pos = new Float32Array(N * 3), P = []; geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const obj = new THREE.Points(geo, new THREE.PointsMaterial({ map: tex, size: 0.75, transparent: true, depthWrite: false, opacity: 0.3, color: 0xb8b4ac })); obj.frustumCulled = false; obj.visible = false;
    for (let i = 0; i < N; i++) P.push({ t: i / N * 3, x: 0, y: -99, z: 0 });
    return { obj, step(dt, at) { obj.visible = !!at; if (!at) return; for (let i = 0; i < N; i++) { const p = P[i]; p.t += dt; if (p.t > 3) { p.t = 0; p.x = at.x + rnd(-0.1, 0.1); p.y = at.y; p.z = at.z + rnd(-0.1, 0.1); } p.y += dt * 0.55; p.x += dt * 0.12; p.z += dt * 0.05; pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; } geo.attributes.position.needsUpdate = true; } };
  }

  // ================================================================ 19 · GARAGE DOORS (lift it by the handle; pull it down by the strap)
  function setGarage(g, k) {
    g.open = k; const L = 2.17, sec = 0.31, travel = k * 2.05;
    for (let i = 0; i < g.panels.length; i++) {
      const s = (g.panels.length - 1 - i) * sec + travel;   // distance along the track of this section's middle (bottom section = 0)
      const p = g.panels[i]; const yb = 0.155;
      if (s + yb < L) { p.position.set(-2.8, s + yb, 0); p.rotation.z = 0; }
      else { const over = s + yb - L, a = Math.min(Math.PI / 2, over / 0.35 * (Math.PI / 2)); const r2 = 0.35;
        if (over < r2 * Math.PI / 2) { p.position.set(-2.8 + (r2 - Math.cos(a) * r2), L + Math.sin(a) * r2 - 0.0, 0); p.rotation.z = -a; }
        else { p.position.set(-2.8 + r2 + (over - r2 * Math.PI / 2), L + r2, 0); p.rotation.z = -Math.PI / 2; } }
    }
    for (let i = 0; i < g.panels.length; i++) { const p = g.panels[i]; p.scale.set(0.045, 0.305, 2.58); p.updateMatrix(); g.im.setMatrixAt(i, p.matrix); } g.im.instanceMatrix.needsUpdate = true;
    g.handle.position.set(-2.86, g.panels[g.panels.length - 1].position.y - 0.08, 0); g.handle.rotation.z = g.panels[g.panels.length - 1].rotation.z;
    g.box.off = k > 0.75;
  }
  A.registerSpot({
    id: 'maple.garage', map: 'maple', radius: 1.9, los: false,
    where: () => { ready(); return R.garages.map(g => ({ x: g.door.x, z: g.door.z, y: 1.0, yaw: g.yaw, floorY: 0, g })); },
    label: c => c.spot.rec.g.want > 0.5 ? 'Pull the garage door down' : 'Lift the garage door',
    sub: c => c.spot.rec.g.want > 0.5 ? 'shut it behind you' : outbreak() ? 'it rattles — they\'ll hear' : 'it\'s not locked',
    canUse: (G, P, c) => c.spot.rec.g.moving ? false : true,
    use(c) {
      const g = c.spot.rec.g, S = c.S, opening = g.want < 0.5;
      const inside = Math.hypot(S.pos.x - g.in.x, S.pos.z - g.in.z) < Math.hypot(S.pos.x - g.out.x, S.pos.z - g.out.z);
      const at = inside ? g.in : g.out, yaw = yawTo(at.x, at.z, g.door.x, g.door.z);
      const handle = out => { g.handle.getWorldPosition(out); out.y = clamp(out.y, 0.3, 2.05); return true; };
      if (opening) c.pose('crouch', { at: { x: at.x, z: at.z, y: 0.3, yaw, floorY: 0 }, pivot: { x: S.pos.x * 0.3 + at.x * 0.7, z: S.pos.z * 0.3 + at.z * 0.7 }, enter: 0.3, exit: 0.6 });
      c.face(g.door.x, g.door.z);
      c.hands(0, handle, { inT: 0.3, hold: opening ? 1.5 : 1.0, out: 0.4, curl: 1 });
      g.moving = true;
      c.later(() => {
        if (opening) c.leave('done');
        g.want = opening ? 1 : 0; g.snd = c.sound('act/mp_garage', { x: g.door.x, y: 1.2, z: g.door.z }, { gain: 0.8, rate: opening ? 1.15 : 1.0 });
        if (outbreak()) c.noise({ x: g.door.x, y: 1, z: g.door.z }, 14);
      }, 0.4);
    },
    reset(I) { const g = I.rec.g; if (g && g.panels) { g.want = 0; g.moving = false; setGarage(g, 0); } },
  });
  function garageStep(dt) {
    for (const g of R.garages) {
      if (!g.panels) continue;
      if (Math.abs(g.open - (g.want || 0)) > 1e-3) { const k = clamp(g.open + Math.sign(g.want - g.open) * dt / 2.6, 0, 1); setGarage(g, k); if (Math.abs(k - g.want) < 1e-3) { g.moving = false; if (g.snd) { g.snd.stop(0.35); g.snd = null; } A.SND && A.SND.mech && A.SND.mech('bounce', V3(g.door.x, 0.2, g.door.z)); } }
      else if (g.moving && Math.abs(g.open - (g.want || 0)) <= 1e-3) g.moving = false;
    }
  }

  // ================================================================ 20 · THE LAWNMOWER (pull the cord, push it, let it run as a decoy)
  let MOWING = null;
  A.registerSpot({
    id: 'maple.mower', map: 'maple', radius: 1.5,
    where: () => { ready(); return R.mowers.map(M => ({ x: M.x, z: M.z, y: 0.5, yaw: M.yaw, floorY: 0, M, obj: M.obj })); },
    label: c => { const M = c.spot.rec.M; return MOWING === M ? 'Let go of the mower' : M.running ? 'Switch the mower off' : 'Start the mower'; },
    sub: c => { const M = c.spot.rec.M; return MOWING === M ? 'it keeps running — loud' : M.running ? 'the engine\'s running' : outbreak() ? 'LOUD. Every one of them will hear it' : 'pull the cord'; },
    canUse: (G, P, c) => { const M = c.spot.rec.M; if (MOWING && MOWING !== M) return false; return M.pulling ? false : true; },
    bias: c => MOWING === c.spot.rec.M ? -5 : -0.05,   // [act-i] pushing it: E lets go, whatever you're looking at
    use(c) {
      const M = c.spot.rec.M;
      if (MOWING === M) { letGo(c, M); return; }
      if (M.running) { stopMower(M); c.sound('act/mp_lid', M, { n: 2, gain: 0.2, rate: 1.6 }); return; }
      // the pull-start: a hand on the cord, a yank up and back; it takes once in a while on the first pull
      M.pulling = true; const S = c.S; c.face(M.x, M.z);
      const cord = V3(); const cp = out => { M.obj.updateWorldMatrix(true, false); out.copy(M.obj.userData.cord).applyMatrix4(M.obj.matrixWorld); return true; };
      c.pose('lean', { at: { x: S.pos.x, z: S.pos.z, y: 0.5, yaw: yawTo(S.pos.x, S.pos.z, M.x, M.z), floorY: 0 }, pivot: { x: S.pos.x, z: S.pos.z }, bend: 0.55, enter: 0.3, exit: 0.35 });
      c.hands(1, cp, { inT: 0.35, hold: 0.15, out: 0.01, curl: 1 });
      c.later(() => { axes(S.yaw); c.hands(1, { x: S.pos.x + fw.x * 0.1 + lf.x * -0.3, y: 1.35, z: S.pos.z + fw.z * 0.1 + lf.z * -0.3 }, { inT: 0.14, hold: 0.12, out: 0.35, curl: 1 }); c.sound('r/rummage', M, { n: 29, gain: 0.35, rate: 1.7 }); void cord; }, 0.52);
      const takes = (M.tries = (M.tries || 0) + 1) >= 2 || Math.random() < 0.45;
      c.later(() => {
        M.pulling = false; c.leave('done');
        if (!takes) { c.think(pick(['Sputters… come on.', 'Nothing. Again.', 'Flooded? One more pull.']), 1.6); const h = c.sound('act/mp_mower', M, { gain: 0.45, rate: 0.8 }); c.later(() => h.stop(0.25), 0.7); return; }
        M.tries = 0; startMower(c, M); attach(c, M);
      }, 0.95);
    },
    reset(I) { const M = I.rec.M; if (M) { stopMower(M); if (MOWING === M) MOWING = null; Object.assign(M, { x: M.home.x, z: M.home.z, yaw: M.home.yaw }); I.x = M.x; I.z = M.z; if (M.obj) { M.obj.position.set(M.x, 0, M.z); M.obj.rotation.y = M.yaw; } } },
  });
  function startMower(c, M) {
    M.running = true; M.fuel = 75; M.noiseT = 0;
    if (M.loop) M.loop.stop(0.1); M.loop = c.sound('act/mp_mower', null, { loop: true, gain: 0.55 }); M.loopPos = null;
    c.toast(outbreak() ? 'It roars to life — every one of them heard that' : 'Vroom. Fresh-cut grass, here we go.', outbreak() ? 'warn' : 'good', '🌱');
  }
  function stopMower(M) { M.running = false; if (M.loop) { M.loop.stop(0.6); M.loop = null; } }
  function attach(c, M) {
    MOWING = M; const S = c.S;
    const grip = sd => out => { M.obj.updateWorldMatrix(true, false); out.copy(M.obj.userData.grip).applyMatrix4(M.obj.matrixWorld); axes(M.yaw); out.addScaledVector(lf, sd * 0.17); return true; };
    c.hands(1, grip(-1), { inT: 0.3, hold: Infinity, curl: 1 }); c.hands(-1, grip(1), { inT: 0.3, hold: Infinity, curl: 1 });
    c.buff('mowing', 3600, { label: 'Pushing the mower', icon: '🌱', speed: 0.62 });
    M.c = c; void S;
  }
  function letGo(c, M) {
    MOWING = null; c.hands(1, null); c.hands(-1, null); try { ACT().buffs.delete('mowing'); } catch { }
    if (M.running) { if (M.loop) M.loop.stop(0.2); M.loop = A.sound('act/mp_mower', { x: M.x, y: 0.4, z: M.z }, { loop: true, gain: 0.7, ref: 4 }); c.think(outbreak() ? 'Let it run. Let them come to it, not me.' : 'I\'ll leave it running a sec.', 2); }
  }
  function mowerStep(dt) {
    const S = A.P && A.P.s;
    if (MOWING && S) {
      const M = MOWING, Pl = A.P;
      if (!Pl.alive || A.G.mouse && A.G.mouse.left || (M.hp0 != null && Pl.hp < M.hp0 - 0.5) || A.G.state !== 'play' && A.G.state !== 'bag') { letGo(M.c, M); }
      else {
        axes(S.yaw); M.yaw = S.yaw + 0; const tx = S.pos.x + fw.x * 0.98, tz = S.pos.z + fw.z * 0.98;
        M.x = tx; M.z = tz; M.obj.position.set(tx, S.gy || 0, tz); M.obj.rotation.y = M.yaw;   // (its handle, at the back, comes to your hands)
        if (M.running && S.speed > 0.4) CLIP.pts.emit(V3(tx - fw.x * 0.3, 0.15, tz - fw.z * 0.3), fw, dt);
      }
      M.hp0 = Pl.hp;
    }
    for (const M of R.mowers) {
      if (M.obj && M.running) { M.obj.position.y = (M === MOWING && S ? S.gy || 0 : 0) + Math.sin(performance.now() / 17) * 0.004; M.fuel -= MOWING === M ? 0 : dt;
        if (M.fuel <= 0) { stopMower(M); if (S && Math.hypot(M.x - S.pos.x, M.z - S.pos.z) < 30) A.think('The mower coughs and dies. Out of gas.', 2); }
        if (outbreak() && (M.noiseT -= dt) <= 0) { M.noiseT = 1.2; A.noise({ x: M.x, y: 0.5, z: M.z }, 34); } }
      // the spot follows the mower
      for (const I of A.find.spots('maple.mower')) if (I.rec.M === M) { I.x = M.x; I.z = M.z; }
    }
    if (CLIP.pts) CLIP.pts.step(dt);
  }
  const CLIP = { pts: null };
  function makeClippings() {
    const N = 90, geo = new THREE.BufferGeometry(), pos = new Float32Array(N * 3); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const obj = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0x6f8f3a, size: 0.035, sizeAttenuation: true })); obj.frustumCulled = false;
    const P = []; for (let i = 0; i < N; i++) P.push({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, t: 9 }); let i0 = 0;
    return { obj, emit(at, f, dt) { const n = Math.ceil(dt * 70); for (let k = 0; k < n; k++) { const p = P[i0 = (i0 + 1) % N]; p.x = at.x; p.y = at.y; p.z = at.z; p.vx = -f.x * rnd(0.6, 1.6) + rnd(-0.6, 0.6); p.vz = -f.z * rnd(0.6, 1.6) + rnd(-0.6, 0.6); p.vy = rnd(0.6, 1.6); p.t = 0; } },
      step(dt) { for (let i = 0; i < N; i++) { const p = P[i]; if (p.t > 1.5) { pos[i * 3 + 1] = -99; continue; } p.t += dt; p.vy -= 6 * dt; p.x += p.vx * dt; p.y = Math.max(0.01, p.y + p.vy * dt); p.z += p.vz * dt; if (p.y <= 0.01) { p.vx *= 0.8; p.vz *= 0.8; } pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; } geo.attributes.position.needsUpdate = true; } };
  }

  // ================================================================ 21 · GARDEN HOSES (the tap on the side wall; spray where you look; drink)
  const HOSE = { line: null, pts: null, on: null, loop: null, drinkT: 0 };
  A.registerSpot({
    id: 'maple.hose', map: 'maple', radius: 1.5,
    where: () => { ready(); return R.reels.map(r => ({ x: r.x, z: r.z, y: 0.62, yaw: 0, floorY: 0, r })); },
    label: 'Turn on the hose', sub: c => outbreak() ? 'the water still runs' : 'cool off, drink, spray',
    canUse: () => !HOSE.on,
    use(c) {
      const r = c.spot.rec.r, S = c.S;
      c.pose('lean', { at: { x: S.pos.x, z: S.pos.z, y: 0.6, yaw: yawTo(S.pos.x, S.pos.z, r.tap.x, r.tap.z), floorY: 0 }, pivot: { x: S.pos.x, z: S.pos.z }, bend: 0.6, enter: 0.35, exit: 0.3 });
      c.hands(1, r.tap, { inT: 0.35, hold: 0.35, out: 0.25, curl: 0.9 });
      c.later(() => c.sound('act/mp_tap', r.tap, { gain: 0.7 }), 0.4);
      c.later(() => {
        HOSE.on = { r, c }; const at = { x: S.pos.x, z: S.pos.z };
        HOSE.loop = c.sound('act/mp_spray', null, { loop: true, gain: 0.32 });
        c.pose('stand', { at: { x: at.x, z: at.z, y: 1.0, yaw: S.yaw, floorY: 0 }, pivot: at, stand: at,
          update(dt) { const Z = ACT() && ACT().pose; const cam = A.camera; cam.getWorldDirection(t1); if (Z) Z.yaw = Math.atan2(t1.x, t1.z); },
          prompt: () => ({ label: 'Drink from the hose', sub: c.touch ? 'aim by turning the view · move to put it down' : 'aim with the mouse · walk off to put it down', go: () => drink(c) }),
          onLeave() { hoseOff(c); } });
        c.hands(1, out => nozzle(out), { inT: 0.3, hold: Infinity, curl: 1 });
      }, 0.8);
    },
  });
  function nozzle(out) { const S = A.P.s; axes(S.yaw); return out.set(S.pos.x, (S.gy || 0) + 1.12, S.pos.z).addScaledVector(fw, 0.42).addScaledVector(lf, -0.16); }
  function drink(c) {
    if (HOSE.drinkT > 0) return; HOSE.drinkT = 2.2;
    const S = c.S; axes(S.yaw); c.hands(1, out => { S.B.Head.getWorldPosition(out); return out.addScaledVector(fw, 0.12).add(t3.set(0, -0.06, 0)); }, { inT: 0.4, hold: 1.2, out: 0.01, curl: 1 });
    c.later(() => { c.SND.drink && c.SND.drink(); c.G.water = Math.min(100, (c.G.water || 0) + 30); c.G.stam = Math.min(100, (c.G.stam || 0) + 25); c.toast('Warm, rubbery hose water. Best drink ever. (+30 water)', 'good', '💧'); }, 0.5);
    c.later(() => { if (HOSE.on) c.hands(1, out => nozzle(out), { inT: 0.3, hold: Infinity, curl: 1 }); }, 1.7);
  }
  function hoseOff(c) { if (!HOSE.on) return; const r = HOSE.on.r; HOSE.on = null; if (HOSE.loop) { HOSE.loop.stop(0.3); HOSE.loop = null; } c.hands(1, null); c.sound('act/mp_tap', r.tap, { gain: 0.5, rate: 1.1 }); HOSE.line.visible = false; }
  function makeSpray() {
    const N = 140, geo = new THREE.BufferGeometry(), pos = new Float32Array(N * 3); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const cv = document.createElement('canvas'); cv.width = cv.height = 32; const g = cv.getContext('2d'), rg = g.createRadialGradient(16, 16, 0, 16, 16, 16); rg.addColorStop(0, 'rgba(235,245,255,.95)'); rg.addColorStop(1, 'rgba(235,245,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, 32, 32);
    const tex = new THREE.CanvasTexture(cv);
    const obj = new THREE.Points(geo, new THREE.PointsMaterial({ map: tex, size: 0.07, transparent: true, depthWrite: false, opacity: 0.8, color: 0xdfeeff })); obj.frustumCulled = false; obj.visible = false;
    obj.userData.P = []; for (let i = 0; i < N; i++) obj.userData.P.push({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, t: 9 }); obj.userData.i0 = 0;
    return obj;
  }
  function hoseStep(dt) {
    HOSE.drinkT = Math.max(0, HOSE.drinkT - dt);
    const on = HOSE.on && ACT() && ACT().pose && ACT().pose.name === 'stand', pts = HOSE.pts; if (!pts) return;
    const P = pts.userData.P, pos = pts.geometry.attributes.position.array;
    if (on) {
      const S = A.P.s, n0 = nozzle(V3()); A.camera.getWorldDirection(t1); const dir = t1.clone(); dir.y = clamp(dir.y + 0.18, -0.4, 0.8); dir.normalize();
      if (HOSE.drinkT <= 0) for (let k = 0, n = Math.ceil(dt * 260); k < n; k++) { const p = P[pts.userData.i0 = (pts.userData.i0 + 1) % P.length]; p.x = n0.x; p.y = n0.y; p.z = n0.z; const sp = rnd(7.5, 9); p.vx = dir.x * sp + rnd(-0.35, 0.35); p.vy = dir.y * sp + rnd(-0.35, 0.35); p.vz = dir.z * sp + rnd(-0.35, 0.35); p.t = 0; }
      // the hose itself, sagging from the reel to your hand
      const r = HOSE.on.r, a = pos, L = HOSE.line.geometry.attributes.position.array; HOSE.line.visible = true; void a;
      for (let i = 0; i < 16; i++) { const k = i / 15; L[i * 3] = lerp(r.x, n0.x, k); L[i * 3 + 2] = lerp(r.z, n0.z, k); L[i * 3 + 1] = Math.max(0.02, lerp(0.62, n0.y, k) - Math.sin(k * Math.PI) * 0.75); }
      HOSE.line.geometry.attributes.position.needsUpdate = true;
      // the spray knocks the dead back a step (single player: their positions are yours to push)
      if (!A.mp && HOSE.drinkT <= 0) for (const u of ZA_list() || []) { if (!u || !u.s || !u.alive || !(u.hp > 0)) continue; const dx = u.s.pos.x - n0.x, dz = u.s.pos.z - n0.z, d = Math.hypot(dx, dz); if (d < 6.5 && d > 0.3 && (dx * dir.x + dz * dir.z) / d > 0.96) { u.s.pos.x += dx / d * dt * 1.4; u.s.pos.z += dz / d * dt * 1.4; } }
      void S;
    }
    let any = false;
    for (let i = 0; i < P.length; i++) { const p = P[i]; if (p.t > 2) { pos[i * 3 + 1] = -99; continue; } any = true; p.t += dt; p.vy -= 9.81 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt; if (p.y < 0.02) { p.y = 0.02; p.vx *= 0.3; p.vz *= 0.3; p.vy = Math.abs(p.vy) * 0.15; if (p.t < 1.6) p.t = 1.6; } pos[i * 3] = p.x; pos[i * 3 + 1] = p.y; pos[i * 3 + 2] = p.z; }
    pts.visible = any; if (any) pts.geometry.attributes.position.needsUpdate = true;
  }

  // ================================================================ 22 · MAILBOXES (open the little door, see what came)
  const LETTERS_CALM = [
    ['A postcard', 'Greetings from Lake Tahoe! The water\'s freezing and Ben fell off the paddle board twice. Back Sunday. Water the tomatoes!! — Aunt Mel'],
    ['Maple Hollow HOA', 'Dear resident, a reminder that lawns must be mown weekly and bins brought in by Monday evening. Thank you for keeping Maple Hollow beautiful.'],
    ['A birthday card', 'Happy 9th birthday, buddy! Don\'t spend it all on candy. Love, Grandma & Grandpa. (There was a $10 bill in here.)'],
    ['Pizza Palace flyer', 'TWO LARGE PIZZAS $19.99! Free garlic knots on Saturdays. Coupon expires Sunday.'],
  ];
  const LETTERS_OUT = [
    ['County notice — URGENT', 'By order of the County Health Department, residents of Maple Hollow must remain indoors. Do not approach anyone showing signs of illness. Await evacuation instructions.'],
    ['A note, folded twice', 'Mrs. Patel — we went to my sister\'s in Ridgefield. Took the dog. If you read this, the spare key is under the frog. Don\'t wait for the buses. — Joan, no. 14'],
    ['FINAL NOTICE', 'Your electricity account is overdue. Service may be interrupted. (Someone has written across it in marker: "WHO CARES NOW")'],
  ];
  A.registerSpot({
    id: 'maple.mail', map: 'maple', radius: 1.45,
    where: () => { ready(); return R.mails.map(M => ({ x: M.door.x, z: M.door.z, y: 1.05, yaw: Math.atan2(-M.f.x, -M.f.z), floorY: 0, M })); },
    label: c => c.state.checked ? 'Mailbox' : 'Check the mail', sub: c => c.state.checked ? 'empty now' : '',
    canUse: (G, P, c) => { const M = c.spot.rec.M; if (M.box.off) return false; return c.state.checked ? 'Nothing else in there.' : true; },
    use(c) {
      const M = c.spot.rec.M, st = c.state; st.checked = true;
      c.face(M.door.x, M.door.z);
      c.hands(1, { x: M.door.x + M.f.x * 0.05, y: 1.12, z: M.door.z + M.f.z * 0.05 }, { inT: 0.3, hold: 0.25, out: 0.2, curl: 0.8 });
      c.later(() => { M.obj.visible = true; M.openT = 0; M.want = 1; c.sound('act/mp_mail_0', M.door, { gain: 0.55 }); }, 0.3);
      c.later(() => { c.hands(1, { x: M.door.x - M.f.x * 0.12, y: 1.05, z: M.door.z - M.f.z * 0.12 }, { inT: 0.3, hold: 0.5, out: 0.35, curl: 0.6 }); c.sound('r/rummage', M.door, { n: 29, gain: 0.35, rate: 1.4 }); }, 0.75);
      c.later(() => c.sound('act/mp_paper', M.door, { gain: 0.6 }), 1.15);
      c.later(() => { M.want = 0; c.sound('act/mp_mail_1', M.door, { gain: 0.45 }); mailGift(c, M); }, 1.8);
    },
    reset(I) { const M = I.rec.M; if (M && M.obj) { M.obj.visible = false; M.want = 0; M.openT = 0; } },
  });
  function mailGift(c, M) {
    const roll = Math.random(), late = outbreak();
    if (roll < 0.28) { const n = 5 + Math.floor(Math.random() * 16); c.addItem('zlux', n); c.toast(`A birthday card — with Z ${n} inside`, 'good', '💵'); c.SND.pickup && c.SND.pickup('item'); }
    else if (roll < 0.38) { const id = pick(['bandage', 'battery', 'bar', 'pills']); c.addItem(id, 1); c.toast(`A little package: ${({ bandage: 'bandages', battery: 'batteries', bar: 'an energy bar', pills: 'painkillers' })[id]}`, 'good', '📦'); c.SND.pickup && c.SND.pickup('item'); }
    else if (roll < 0.72) { const [t, body] = pick(late ? LETTERS_OUT : LETTERS_CALM); c.minigame(h => { h.title(t); const d = document.createElement('div'); d.className = 'mpLetter'; d.textContent = body; h.el.appendChild(d); h.el.appendChild(h.button('Put it back', () => h.close(true))); }, { title: t }); }
    else if (roll < 0.9) c.think(pick(['Junk mail. A dentist. A car dealer.', 'Catalogues. Nobody\'s ordering anything now.', 'Bills. Somebody else\'s problem.', 'Coupons for a pizza place.']), 2.2);
    else c.think('Empty. The mail stopped coming.', 2);
  }
  function mailStep(dt) {
    for (const M of R.mails) { if (!M.obj || !M.obj.visible) continue; M.openT = clamp((M.openT || 0) + (M.want ? dt : -dt) / 0.3, 0, 1); M.flap.rotation.x = ease(M.openT) * 1.45; if (!M.want && M.openT <= 0) M.obj.visible = false; }
  }

  // ================================================================ 23 · THE PIANO (sit at it; a keyboard you can play: A-W-S-E-D… or tap)
  const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B', 'C'];
  const KEYMAP = ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK'];
  const TUNES = { 'Twinkle': [0, 0, 7, 7, 9, 9, 7, -1, 5, 5, 4, 4, 2, 2, 0], 'Ode to Joy': [4, 4, 5, 7, 7, 5, 4, 2, 0, 0, 2, 4, 4, 2, 2], 'Mary\'s lamb': [4, 2, 0, 2, 4, 4, 4, -1, 2, 2, 2, -1, 4, 7, 7] };
  A.registerSpot({
    id: 'maple.piano', map: 'maple', radius: 1.5,
    where: () => { ready(); const p = R.piano; return p ? [{ x: p.x, z: p.z, y: 0.8, yaw: p.yaw, floorY: 0 }] : []; },
    label: 'Play the piano', sub: c => outbreak() ? 'loud. Very loud.' : 'it\'s a little out of tune',
    use(c) {
      const p = R.piano, seat = p.seat;
      c.pose('sit', { at: { x: seat.x - p.f.x * 0.06, z: seat.z - p.f.z * 0.06, y: 0.5, yaw: Math.atan2(-p.f.x, -p.f.z), floorY: 0 }, stand: p.stand, hands: 'free', slump: 0.02, spread: 0.1,
        prompt: () => ({ label: 'Play', sub: c.touch ? 'or move the stick to get up' : 'or W A S D to get up', go: () => openPiano(c) }) });
      const t0 = PIANO.t; c.later(() => { if (PIANO.t === t0) openPiano(c); }, 0.85);   // (unless you already opened it yourself)
    },
  });
  function keyPoint(i) { const p = R.piano, a = (i - 6) * 0.034; return { x: p.keys.x + p.side.x * a + p.f.x * 0.04, y: 0.765, z: p.keys.z + p.side.z * a + p.f.z * 0.04 }; }
  const PIANO = { t: 0 };
  function openPiano(c) {
    const p = R.piano; if (ACT() && ACT().minigameOpen) return; PIANO.t = performance.now(); css();   // [act-i] (the keyboard's styles were only added by the hoop meter)
    c.hands(1, keyPoint(8), { inT: 0.3, hold: Infinity, curl: 0.35 }); c.hands(-1, keyPoint(3), { inT: 0.3, hold: Infinity, curl: 0.35 });
    let played = 0;
    const play = (i, el) => {
      if (i < 0) return; c.sound('act/mp_piano_' + i, { x: p.keys.x, y: 1, z: p.keys.z }, { gain: 0.9, vary: 0 }); played++;
      if (outbreak() && played % 3 === 0) c.noise({ x: p.keys.x, y: 1, z: p.keys.z }, 16);
      const b = el && el.querySelector(`[data-k="${i}"]`); if (b) { b.classList.add('on'); setTimeout(() => b.classList.remove('on'), 160); }
    };
    c.minigame(h => {
      h.title('Piano');
      const kb = document.createElement('div'); kb.className = 'mpKeys';
      kb.innerHTML = NOTES.map((n, i) => `<button class="${n.includes('#') ? 'bk' : 'wk'}" data-k="${i}"><span>${c.touch ? '' : KEYMAP[i].slice(3)}</span></button>`).join('');
      h.el.appendChild(kb);
      const down = e => { const t = e.target.closest('[data-k]'); if (!t) return; e.preventDefault(); play(+t.dataset.k, kb); };
      kb.addEventListener('pointerdown', down);   // [act-i] (one event for mouse and touch: quick)
      h.onKey((code, isDown, e) => { if (!isDown || e.repeat) return; const i = KEYMAP.indexOf(code); if (i >= 0) play(i, kb); });
      const row = document.createElement('div'); row.className = 'mpRow';
      for (const [name, notes] of Object.entries(TUNES)) row.appendChild(h.button(name, () => { notes.forEach((n, k) => setTimeout(() => play(n, kb), k * 380)); }));
      h.el.appendChild(row);
      h.foot(c.touch ? 'Tap the keys. Or let a tune play.' : 'Keys A W S E D F T G Y H U J K (like a real keyboard), or tap. Esc to stop.');
    }, { title: 'Piano' }).then(() => { c.hands(1, null); c.hands(-1, null); if (played > 6 && !outbreak()) c.think(pick(['Not bad. Mom would\'ve clapped.', 'Ten years of lessons, finally paying off.', 'Middle C. Still the best one.']), 2); });
  }

  // ================================================================ 47 · SKATEBOARDS (step on; ride with the move keys; Space to ollie; E to step off)
  let SK = null;   // { B, c, loop, t, push, y }
  A.registerSpot({
    id: 'maple.skate', map: 'maple', radius: 1.3, bias: -0.08, los: false,
    where: () => { ready(); return R.skates.map(B => ({ x: B.x, z: B.z, y: 0.1, yaw: B.yaw, floorY: 0, B, obj: B.obj })); },
    label: c => SK && SK.B === c.spot.rec.B ? 'Step off the board' : 'Ride the skateboard',
    sub: c => SK && SK.B === c.spot.rec.B ? (c.touch ? 'JUMP to ollie' : 'Space to ollie') : outbreak() ? 'fast — and loud on the asphalt' : c.touch ? 'move the stick to roll · JUMP to ollie' : 'move to roll · Space to ollie',
    canUse: (G, P, c) => { const B = c.spot.rec.B; if (SK && SK.B !== B) return false; if (!SK && (c.S.gy || 0) > 0.3) return false; return true; },
    use(c) {
      const B = c.spot.rec.B;
      if (SK) { stepOff(c, 'E'); return; }
      SK = { B, c, t: 0, y: 0, jumpY: 0, air: false, hp: c.P.hp, roll: null };
      c.buff('skate', 36000, { label: 'Skateboarding', icon: '🛹', speed: 1.75 });
      c.sound('act/mp_board', B, { n: 2, gain: 0.5 });
      SK.roll = c.sound('act/mp_skate', null, { loop: true, gain: 0.0 });
      c.toast(c.touch ? 'Move the stick to roll · JUMP to ollie · USE to step off' : 'W A S D to roll · Space to ollie · E to step off', 'grey', '🛹');
    },
    reset(I) { const B = I.rec.B; if (SK && SK.B === B) { try { ACT().buffs.delete('skate'); } catch { } if (SK.roll) SK.roll.stop(0.1); SK = null; } if (B) { Object.assign(B, { x: B.home.x, z: B.home.z, yaw: B.home.yaw }); I.x = B.x; I.z = B.z; if (B.obj) { B.obj.position.set(B.x, 0.075, B.z); B.obj.rotation.set(0, B.yaw, 0); } } },
  });
  function stepOff(c, why) {
    if (!SK) return; const B = SK.B; try { ACT().buffs.delete('skate'); } catch { } if (SK.roll) SK.roll.stop(0.25);
    const S = A.P.s; axes(S.yaw); B.x = S.pos.x + fw.x * 0.35; B.z = S.pos.z + fw.z * 0.35; B.yaw = S.yaw;
    if (why === 'bail') { B.x += fw.x * 1.2; B.z += fw.z * 1.2; c.toast('Wipeout!', 'warn', '🛹'); c.sound('act/mp_board', B, { n: 2, gain: 0.8 }); }
    B.obj.position.set(B.x, 0.075, B.z); B.obj.rotation.set(0, B.yaw, why === 'bail' ? 0.4 : 0);
    for (const I of A.find.spots('maple.skate')) if (I.rec.B === B) { I.x = B.x; I.z = B.z; }
    SK = null;
  }
  const kq = new THREE.Quaternion();
  function skateStep(dt) {
    if (!SK) return;
    const Pl = A.P, S = Pl && Pl.s, c = SK.c; if (!S || !Pl.alive) { SK = null; return; }
    if (Pl.hp < SK.hp - 4 || (S.gy || 0) > 0.4 || (ACT() && ACT().posed()) || A.G.state === 'drive' || (window.ZA && window.ZA.DRIVE && window.ZA.DRIVE.active && window.ZA.DRIVE.active())) { stepOff(c, 'bail'); return; }
    SK.hp = Pl.hp; SK.t += dt;
    const B = SK.B, sp = S.speed || 0, jy = (S.jump && S.jump.y) || 0, air = jy > 0.03;
    if (SK.air && !air) { c.sound('act/mp_board', S.pos, { n: 2, gain: 0.7 }); if (outbreak()) c.noise(S.pos, 8); }
    if (!SK.air && air) c.sound('act/mp_board', S.pos, { n: 2, gain: 0.45, rate: 1.25 });
    SK.air = air;
    // the board under your feet, along the way you face; the tail dips on an ollie
    axes(S.yaw); B.x = S.pos.x; B.z = S.pos.z; B.yaw = S.yaw;
    S.pivot.position.y += 0.085;   // (stood on the deck)
    B.obj.position.set(S.pos.x, (S.gy || 0) + 0.075 + jy, S.pos.z); B.obj.rotation.set(air ? -0.25 * Math.min(1, jy * 4) : 0, S.yaw, 0, 'YXZ');   // (nose first; the tail dips on an ollie)
    for (const I of A.find.spots('maple.skate')) if (I.rec.B === B) { I.x = B.x; I.z = B.z; }
    if (SK.roll && SK.roll.g) { const g2 = air ? 0 : clamp(sp / 6, 0, 1) * 0.55; SK.roll.g.gain.setTargetAtTime(g2, SK.roll.g.context.currentTime, 0.08); SK.roll.src.playbackRate.setTargetAtTime(0.8 + clamp(sp / 7, 0, 0.6), SK.roll.g.context.currentTime, 0.1); }
    if (outbreak() && sp > 2 && Math.random() < dt * 0.8) c.noise(S.pos, 9);
    // the body: side-on, knees soft, arms out a little; when slow, the back foot pushes
    const Bn = S.B; if (!Bn || !Bn.Hips) return;
    // regular stance: the body turns side-on (chest to the right of the way you roll), the head looks ahead
    addTurn(Bn.Hips, UP, -1.25); addTurn(Bn.Spine1, UP, 0.35); addTurn(Bn.Neck, UP, 0.55);
    t2.copy(lf).multiplyScalar(-1);   // (where the chest and knees point now)
    const pushing = sp > 0.3 && sp < 5.5 && !air, ph = (SK.t * 2.2) % 1;
    for (const sd of [1, -1]) {
      const N = sd > 0 ? 'Right' : 'Left', th = Bn[N + 'UpLeg'], kn = Bn[N + 'Leg'], ft = Bn[N + 'Foot'], toe = Bn[N + 'ToeBase'];
      const front = sd < 0;   // left foot forward over the front truck, right foot on the tail
      const k = air ? 0.6 : 0.28;
      t3.set(0, -1, 0).addScaledVector(fw, front ? 0.3 : -0.3).addScaledVector(t2, k * 0.6).normalize();
      if (!front && pushing && ph < 0.6) { const q = Math.sin(ph / 0.6 * Math.PI); t3.set(0, -1, 0).addScaledVector(fw, -0.15 - 0.5 * q).addScaledVector(t2, 0.12).normalize(); }
      aimBone(th, kn, t3, 1, true);
      t3.set(0, -1, 0).addScaledVector(t2, -k * 0.5).addScaledVector(fw, front ? 0.06 : -0.06).normalize(); aimBone(kn, ft, t3, 1, true);
      if (toe) aimBone(ft, toe, t1.copy(t2).addScaledVector(UP, -0.2), 0.8, true);
    }
    void kq;
  }

  // ================================================================ 48 · TRAMPOLINES (bounce; E as you land to go higher; E at the top for a flip)
  let TR = null;
  A.registerSpot({
    id: 'maple.tramp', map: 'maple', radius: 2.2,
    where: () => { ready(); return R.tramps.map(T => ({ x: T.x, z: T.z, y: 0.95, yaw: 0, floorY: 0, T })); },
    label: 'Jump on the trampoline', sub: c => c.state.best ? `best: ${c.state.best} flip${c.state.best > 1 ? 's' : ''} in a row` : c.touch ? 'tap USE as you land to go higher' : 'E as you land to go higher',
    canUse: () => !TR,
    use(c) {
      const T = c.spot.rec.T, S = c.S, st = c.state; st.flips ||= 0;
      const ang = Math.atan2(S.pos.z - T.z, S.pos.x - T.x), edge = { x: T.x + Math.cos(ang) * (T.R + 0.6), z: T.z + Math.sin(ang) * (T.R + 0.6) };
      TR = { T, c, H: 0.35, y: 0, v: 0, contact: 0, flip: 0, flipping: false, boost: 0, flipsRow: 0, cx: T.x + Math.cos(ang) * 0.4, cz: T.z + Math.sin(ang) * 0.4, enterT: 0 };
      const yaw0 = yawTo(TR.cx, TR.cz, T.x, T.z);
      ridePose(c, { x: TR.cx, z: TR.cz, y: 0.95, yaw: yaw0, floorY: 0 }, {
        stand: edge, enter: 0.6, exit: 0.6, keepOnHit: false,
        frame(dt, Z, r) {
          const tr = TR; if (!tr) return; tr.enterT += dt;
          const surf = T.top + 0.02;
          // ballistic flight; contact squashes the mat (and your knees), then it throws you back up to the height you earned
          if (tr.contact > 0) { tr.contact -= dt; const k = 1 - tr.contact / 0.24, dip = Math.sin(k * Math.PI) * clamp(0.12 + tr.H * 0.1, 0.1, 0.32); tr.y = -dip; T.dip = dip;
            if (tr.contact <= 0) { tr.H = clamp(tr.H * 0.82 + tr.boost, 0.28, 2.6); tr.boost = 0; tr.v = Math.sqrt(2 * 9.81 * tr.H); tr.y = 0; T.dip = 0; } }
          else { tr.v -= 9.81 * dt; tr.y += tr.v * dt; if (tr.y <= 0 && tr.v < 0) { tr.y = 0; tr.contact = 0.24; land(c, tr); } }
          if (tr.flipping) { tr.flip += dt * (tr.flipRate || (Math.PI * 2) / Math.max(0.5, 2 * Math.sqrt(2 * tr.H / 9.81) * 0.8)); /* [act-i] the flip fits the air time you have left */ if (tr.flip >= Math.PI * 2) { tr.flipping = false; tr.flip = 0; tr.flipsRow++; st.flips++; st.best = Math.max(st.best || 0, tr.flipsRow); c.toast(tr.flipsRow > 1 ? `Backflip ×${tr.flipsRow}!` : 'Backflip!', 'good', '🤸'); } }
          const inK = ease(tr.enterT / 0.6);
          r.x = tr.cx; r.z = tr.cz; r.y = lerp(0, surf, inK) + Math.max(-0.35, tr.y) * inK; r.yaw = yaw0; r.pc = 1.0; r.pitch = -tr.flip; r.seat = null;
          axes(yaw0);
          const crouch = tr.contact > 0 ? Math.sin((1 - tr.contact / 0.24) * Math.PI) : tr.flipping ? 0.9 : Math.max(0, -tr.v / 10) * 0.2;
          r.thigh = V3(0, -1, 0).addScaledVector(fw, 0.08 + crouch * 0.9).normalize(); r.shin = V3(0, -1, 0).addScaledVector(fw, -0.04 - crouch * 0.55).normalize(); r.spread = 0.12;
          r.spine = crouch * 0.25;
          r.arms = (S2, e) => { if (tr.contact > 0) return; const up = clamp(tr.v / 5, -0.3, 1); for (const sd of [1, -1]) { const ar = S2.B[sd > 0 ? 'RightArm' : 'LeftArm'], fa = S2.B[sd > 0 ? 'RightForeArm' : 'LeftForeArm']; if (!ar || !fa) continue; t3.set(0, up, 0).addScaledVector(lf, -sd * 0.7).addScaledVector(fw, 0.15).normalize(); aimBone(ar, fa, t3, e * 0.8, true); } };
        },
        prompt: () => ({ label: TR && TR.flipping ? 'Flipping…' : TR && TR.H > 1.2 && TR.contact <= 0 && TR.y > 0.6 ? 'Backflip! (now)' : 'Bounce higher', sub: TR && TR.H > 1.2 ? (c.touch ? 'high enough! tap up in the air to flip' : 'high enough! E up in the air to flip') : c.touch ? 'tap as you land to go higher · move to climb off' : 'E as you land to go higher · W A S D to climb off', go: () => press(c) }),   // [act-i] the timing is shown
        onLeave() { if (TR) TR.T.dip = 0; TR = null; },
      });
      c.later(() => c.sound('act/mp_springs', T, { gain: 0.5 }), 0.4);
    },
  });
  function press(c) {
    const tr = TR; if (!tr) return;
    const tLand = tr.contact > 0 ? 0 : (tr.v + Math.sqrt(Math.max(0, tr.v * tr.v + 2 * 9.81 * tr.y))) / 9.81;
    if (tr.contact > 0 || tLand < 0.28) { tr.boost = 0.5; }
    else if (tr.H > 1.2 && !tr.flipping && tLand > 0.55) { tr.flipping = true; tr.flip = 0; tr.flipRate = (Math.PI * 2) / Math.max(0.45, tLand * 0.85); c.sound('r/v_pant', null, { n: 11, gain: 0.25 }); }   // [act-i] (any time with enough air left: you always land on your feet)
  }
  function land(c, tr) {
    if (tr.flipping) { tr.flipping = false; tr.flip = 0; tr.flipsRow = 0; c.toast('Landed on your back. Oof.', 'warn', '🤸'); c.sound('r/bodyfall', tr.T, { n: 12, gain: 0.4 }); tr.H = 0.3; }
    else if (tr.H < 1.2) tr.flipsRow = tr.flipsRow;
    c.sound('act/mp_tramp', tr.T, { n: 4, gain: clamp(0.25 + tr.H * 0.2, 0.25, 0.8) });
    if (tr.H > 1.4 && Math.random() < 0.4) c.sound('act/mp_springs', tr.T, { gain: 0.35, rate: 1.1 });
    if (outbreak()) c.noise({ x: tr.T.x, y: 1, z: tr.T.z }, 5 + tr.H * 3);
    c.G.stam = Math.max(0, (c.G.stam || 0) - 0.6);
  }
  function trampStep(dt) {
    for (const T of R.tramps) {
      if (!T.mat) continue; const d = T.dip || 0; if (Math.abs(d - (T.lastDip || 0)) < 1e-4) continue; T.lastDip = d;
      const p = T.mat.geometry.attributes.position; p.setY(0, -d); p.needsUpdate = true; T.mat.geometry.computeVertexNormals();
    }
  }

  // ================================================================ [all] EVERYTHING ELSE IN TOWN
  // The kid's rule: if it looks usable, it is — and every one of a kind works the same. Found once when the map is
  // ready (no per-frame scans): every house's power meter, outside tap, porch light; every flower pot,
  // yard sign, crate stack, washing line; the garage workbenches and pegboards; the Quick Stop's flat-top grill,
  // till, scratch cards, ice chests and the newspaper box; the Gas & Go's pump nozzles, ice chest and propane cage;
  // the crosswalk buttons, parking meters, hydrants, manholes, storm drains, the bus stop sign; the police cruiser's
  // radio; the watchtower searchlights; the park's sandbox. Real body (poses, hands), real recordings.
  const ALL = { W: null };
  const obk = () => A.G && A.G.phase === 'outbreak';   // (in this block: the outbreak proper, not the noon news)
  const fwd = yaw => [Math.sin(yaw), Math.cos(yaw)];
  const behind = (x, z, yaw, d) => ({ x: x - Math.sin(yaw) * d, z: z - Math.cos(yaw) * d });
  // a pose at the spot, the body `back` metres short of it, getting up where it stood
  const at2 = (c, name, back, opt = {}) => { const r = c.rec, s = behind(r.x, r.z, r.yaw, back); return c.pose(name, { back, stand: s, ...opt }); };
  const P3 = (x, y, z) => ({ x, y, z });
  const coins = () => (A.G.inv && A.G.inv.zlux) || 0;
  const pay = n => { if (coins() < n) return false; A.G.inv.zlux -= n; return true; };
  const allMats = () => { if (ALL.mats) return ALL.mats; const s = new Set(); const M = (R.K || A.world.kit).MAT; for (const k in M) if (M[k] && M[k].isMaterial) s.add(M[k]); return (ALL.mats = s); };
  const wb = (x0, y0, z0, x1, y1, z1) => [Math.min(x0, x1), y0, Math.min(z0, z1), Math.max(x0, x1), y1, Math.max(z0, z1)];
  function town() {
    const W = A.world; if (!W || !W.mapInfo) return null; if (ALL.W === W) return ALL;
    ready();
    Object.assign(ALL, { W, meters: [], taps: [], porches: [], chairs: [], pots: [], signs: [], lines: [], crates: [], benches: [], pegs: [], xw: [], pmeters: [], hyd: [], mh: [], drains: [], store: [], gas: [], police: [], lights: [], sand: [], bus: [], mats: null });
    const homes = W.houses.filter(H => H.sid);
    for (const H of homes) {
      const [ox, oz] = HD(H, 1, 0), inYaw = Math.atan2(-ox, -oz), outYaw = Math.atan2(ox, oz);
      { const [x, z] = HL(H, 6.3, 0.6); ALL.meters.push({ x, z, y: 1.45, yaw: inYaw, floorY: 0, H }); }
      { const [x, z] = HL(H, -6.24, 0.3); ALL.taps.push({ x, z, y: 0.6, yaw: outYaw, floorY: 0, H }); }
      { const lx = -3 + 0.8 * (H.flip || 1), [x, z] = HL(H, lx, 5.3), [gx, gz] = HL(H, lx, 5.23), [fx, fz] = HD(H, 0, -1), [tx, tz] = HL(H, -3, 5.75);
        const L = W.lamps.find(q => q.pool && Math.hypot(q.x - x, q.z - z) < 0.6);
        ALL.porches.push({ x, z, y: 1.93 - 0.12, yaw: Math.atan2(fx, fz), floorY: 0.12, H, L, glass: { x: gx, z: gz }, pool: { x: tx, z: tz }, on: !!L }); }
    }
    for (const b of W.breakables || []) {
      if (b.kind === 'pot') ALL.pots.push({ x: b.x, z: b.z, y: 0.28, yaw: 0, floorY: b.floor || (houseOf(b.x, b.z) ? 0.12 : 0), b });
      else if (b.kind === 'sign' && houseOf(b.x, b.z)) ALL.signs.push({ x: b.x, z: b.z, y: 0.85, yaw: b.yaw, floorY: 0, b });
      else if (b.kind === 'crates') ALL.crates.push({ x: b.x, z: b.z, y: 0.45, yaw: b.yaw, floorY: 0, b });
    }
    // washing lines: their two T-posts (5 cm, 1.9 m) at the back of a lot, local x -10.3 and -3.4, z -10
    for (const H of homes) {
      const posts = W.boxes.filter(b => Math.abs(b.hx - 0.05) < 1e-3 && Math.abs(b.hz - 0.05) < 1e-3 && Math.abs(b.y1 - 1.9) < 1e-3 && Math.hypot(b.x - H.x, b.z - H.z) < 16).map(b => toL(H, b.x, b.z)).filter(([lx, lz]) => Math.abs(lz + 10) < 0.3);
      if (posts.length < 2) continue;
      const [x, z] = HL(H, -6.85, -10.0), [fx, fz] = HD(H, 0, -1), [ax, az] = HL(H, -10.0, -10.45), [bx, bz] = HL(H, -3.7, -9.55);
      ALL.lines.push({ x, z, y: 1.55, yaw: Math.atan2(fx, fz), floorY: 0, H, box: wb(ax, 0.85, az, bx, 1.83, bz) });
    }
    // the garages' workbenches (the vise end) and pegboards (built above, R.garages)
    for (const g of R.garages) {
      const c = Math.cos(g.yaw), s = Math.sin(g.yaw), inYaw = Math.atan2(c, -s);   // facing the back wall (local +x)
      { const [x, z] = g.RL(2.45, -1.15); ALL.benches.push({ x, z, y: 0.98, yaw: inYaw, floorY: 0, g }); }
      { const [x, z] = g.RL(2.66, 0.0); ALL.pegs.push({ x, z, y: 1.6, yaw: inYaw, floorY: 0, g }); }
    }
    // the Quick Stop (20, -17, yaw 0: local x → world x, local z → world z)
    { const S = (lx, lz) => [20 + lx, -17 + lz];
      { const [x, z] = S(-7.32, -0.15); ALL.store.push({ k: 'grill', x, z, y: 0.94, yaw: -Math.PI / 2, floorY: 0 }); }
      { const [x, z] = S(-5.6, 3.6); ALL.store.push({ k: 'till', x, z, y: 1.22, yaw: 0, floorY: 0 }); }
      { const [x, z] = S(-4.75, 3.95); ALL.store.push({ k: 'lotto', x, z, y: 1.07, yaw: Math.PI, floorY: 0 }); }
      { const [x, z] = S(-6.4, 6.8); ALL.store.push({ k: 'ice', x, z, y: 1.0, yaw: Math.PI, floorY: 0 }); }
      { const [x, z] = S(1.8, 6.74); ALL.store.push({ k: 'news', x, z, y: 0.82, yaw: Math.PI, floorY: 0 }); } }
    // the Gas & Go (20, 17, yaw π: local (lx, lz) → world (20 - lx, 17 - lz))
    { const S = (lx, lz) => [20 - lx, 17 - lz];
      for (const lx of [-2.5, 2.5]) for (const sd of [-1, 1]) { const [x, z] = S(lx, 3 + sd * 0.36); ALL.gas.push({ k: 'pump', x, z, y: 1.05, yaw: sd > 0 ? 0 : Math.PI, floorY: 0.22, pump: S(lx, 3) }); }
      { const [x, z] = S(2.6, -3.15); ALL.gas.push({ k: 'ice', x, z, y: 1.0, yaw: 0, floorY: 0 }); }
      { const [x, z] = S(-2.8, -3.22); ALL.gas.push({ k: 'propane', x, z, y: 0.95, yaw: 0, floorY: 0 }); } }
    // street furniture: crosswalk buttons on the four corner poles, the parking meters, hydrants, manholes, storm drains
    for (const b of W.boxes) {
      if (Math.abs(b.hx - 0.07) < 1e-3 && Math.abs(b.y1 - 3.1) < 1e-3 && Math.abs(Math.abs(b.x) - 4.55) < 0.05 && Math.abs(Math.abs(b.z) - 4.55) < 0.05) {
        const sx = Math.sign(b.x), sz = Math.sign(b.z); ALL.xw.push({ x: b.x - sx * 0.13, z: b.z - sz * 0.13, y: 1.08 - 0.11, yaw: Math.atan2(sx, sz), floorY: 0.11 });
      }
      if (Math.abs(b.hx - 0.06) < 1e-3 && Math.abs(b.y1 - 1.5) < 1e-3 && Math.abs(b.z + 4.42) < 0.05) ALL.pmeters.push({ x: b.x, z: b.z - 0.1, y: 1.3 - 0.11, yaw: 0, floorY: 0.11 });
    }
    for (const [x, z] of [[-56, -6.6], [32, 6.6], [-6.6, 54], [6.6, -78], [80, -6.6]]) if (W.boxes.some(b => Math.abs(b.x - x) < 0.05 && Math.abs(b.z - z) < 0.05 && Math.abs(b.hx - 0.18) < 1e-3)) {
      const side = Math.abs(z) > Math.abs(x) ? [0, -Math.sign(x)] : [0, 0]; void side;
      const yaw = Math.abs(x) < 10 ? (x > 0 ? Math.PI / 2 : -Math.PI / 2) : (z > 0 ? Math.PI : 0);   // you kneel on the house side, facing the street
      const f = fwd(yaw); ALL.hyd.push({ x: x + f[0] * 0.17, z: z + f[1] * 0.17, y: 0.45, yaw: yaw + Math.PI, floorY: 0, hx: x, hz: z, nozzle: { x: x + f[0] * 0.2, z: z + f[1] * 0.2 }, dir: { x: f[0], z: f[1] } });
    }
    for (const a of [-92, -52, 34, 76]) { const s = a > 0 ? 1 : -1; ALL.mh.push({ x: a, z: s * 1.9, y: 0.03, yaw: 0, floorY: 0 }, { x: -s * 1.9, z: a + 6, y: 0.03, yaw: 0, floorY: 0 }); }
    const cut = (main, sd, a) => (W.curbCuts || []).some(q => q.main === main && q.sd === sd && a > q.a0 - 0.7 && a < q.a1 + 0.7);
    for (const main of [true, false]) for (const sd of [-1, 1]) for (const a of [-86, -56, -28, 28, 56, 86]) {
      if (cut(main, sd, a) || cut(main, sd, a + 0.6) || cut(main, sd, a - 0.6)) continue;
      const [x, z] = main ? [a, sd * 3.9] : [sd * 3.9, a], yaw = main ? (sd > 0 ? Math.PI : 0) : (sd > 0 ? -Math.PI / 2 : Math.PI / 2);
      ALL.drains.push({ x, z, y: 0.03, yaw, floorY: 0 });
    }
    if (W.busStop) { const B = W.busStop, c = Math.cos(B.yaw), s = Math.sin(B.yaw), P = (lx, lz) => [B.x + lx * c + lz * s, B.z - lx * s + lz * c]; const [x, z] = P(2.3, 0.75), [sx, sz] = P(2.3, -0.1);
      ALL.bus.push({ x, z, y: 1.5 - 0.11, yaw: Math.atan2(x - sx, z - sz), floorY: 0.11 }); }
    if (W.police) { const C = W.police, lfx = Math.cos(C.yaw), lfz = -Math.sin(C.yaw), hx = (C.pf && C.pf.hx) || 0.9;
      ALL.police.push({ x: C.x + lfx * (hx + 0.02), z: C.z + lfz * (hx + 0.02), y: 1.1, yaw: Math.atan2(-lfx, -lfz), floorY: 0, C, cx0: C.x, cz0: C.z }); }
    for (const [x, z, yaw, sd] of [[-18.5, -27.3, -Math.PI / 2, 1], [102.5, -19.5, 0, -1], [29.5, 21.5, Math.PI, 1]]) {
      const c = Math.cos(yaw), s = Math.sin(yaw), P = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c], [lx, lz] = P(-sd * 1.5, -1.5), aim = yaw + Math.atan2(-sd, -1);
      ALL.lights.push({ x: lx, z: lz, y: 1.72, yaw: aim, floorY: 4.0, aim, beam: null });
    }
    { const [x, z] = [-20 - 6.3, -17 - 4.0]; ALL.sand.push({ x, z, y: 0.3, yaw: Math.PI, floorY: 0, castle: null, stage: 0 }); }
    return ALL;
  }
  const list = k => { const T = town(); return T ? T[k] : []; };

  // ---------------------------------------------------------------- houses: the power meter by the front corner
  A.registerSpot({
    id: 'maple.meter', map: 'maple', radius: 1.3,
    where: () => list('meters'),
    label: 'Read the power meter',
    use(c) {
      at2(c, 'stand', 0.55);
      c.hands(1, P3(c.rec.x, 1.47, c.rec.z), { inT: 0.4, hold: 1.8, out: 0.4, curl: 0.2 });   // a hand up to the glass, shading it
      const kwh = 10000 + Math.floor(Math.abs(Math.sin(c.rec.x * 12.9 + c.rec.z * 7.1)) * 89999);
      c.later(() => c.think(obk() ? `${kwh} kWh. The little disc is still creeping round — a freezer in there, maybe.` : `${kwh} kWh. The disc's spinning — the AC's on in there.`, 3.5), 0.8);
      c.later(() => c.leave('code'), 2.6);
    },
  });

  // ---------------------------------------------------------------- houses: the outside tap (a drink, or the blood off your hands)
  const STREAM = { m: null };
  function stream(c, from, len) {   // a thin glassy column of water from the spout to the ground
    if (!STREAM.m) { STREAM.m = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 1, 8, 1, true).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ color: 0xcfe6f2, transparent: true, opacity: 0.55, roughness: 0.05, depthWrite: false })); STREAM.m.renderOrder = 3; A.scene.add(STREAM.m); }
    const m = STREAM.m; m.position.set(from.x, from.y, from.z); m.scale.set(1, len, 1); m.visible = true;
    return () => { m.visible = false; };
  }
  A.registerSpot({
    id: 'maple.tap', map: 'maple', radius: 1.3,
    where: () => list('taps'),
    label: 'Drink from the outside tap',
    sub: c => c.G.water > 90 ? 'not thirsty — a splash on your face' : 'cold well water',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const st = c.state, r = c.rec, [ox, oz] = fwd(r.yaw), tap = P3(r.x, 0.6, r.z), spout = P3(r.x + ox * 0.06, 0.56, r.z + oz * 0.06);
      st.busy = true;
      const h = at2(c, 'crouch', 0.5, { onLeave: () => { st.busy = false; if (st.snd) st.snd.stop(0.3); if (st.off) st.off(); } });
      c.hands(1, tap, { inT: 0.5, hold: 0.45, out: 0.3, curl: 0.8 });   // twist the handle
      c.later(() => { if (!h.on) return; c.sound('act/mp_tap.mp3', tap, { gain: 0.5 }); st.snd = c.sound('act/d_pour', spout, { gain: 0.55, loop: true }); st.off = stream(c, spout, 0.55); }, 0.7);
      const under = P3(spout.x + ox * 0.05, 0.4, spout.z + oz * 0.05);
      const mouth = out => { const B = c.S && c.S.B.Head; if (!B) return false; B.getWorldPosition(out); out.y -= 0.08; out.x += ox * 0.1; out.z += oz * 0.1; return true; };
      let t = 0; c.tick(dt => {
        if (!h.on || !st.busy) return false; t += dt; const d = t - 1.0;
        if (d > 0 && d < 4.5) { const ph = (d % 1.5) / 1.5; c.hands(0, ph < 0.45 ? under : mouth, { inT: 0.25, hold: 0.12, out: 0.25, curl: 0.35 }); if (Math.abs(ph - 0.62) < dt / 1.5 + 0.001 && c.SND.drink) c.SND.drink(); }
        if (d >= 4.6) { st.busy = false; if (st.snd) st.snd.stop(0.3); if (st.off) st.off(); c.hands(1, tap, { inT: 0.3, hold: 0.3, out: 0.3, curl: 0.8 }); c.later(() => h.on && c.leave('code'), 0.6); return false; }
        return true;
      });
      c.later(() => { if (!h.on) return; c.G.water = Math.min(100, c.G.water + 30); c.toast('Cold water from the garden tap', 'good', '💧'); }, 4.5);
      c.noise(c.at, 3);
    },
    reset(I) { I.state.busy = false; },
  });

  // ---------------------------------------------------------------- houses: the porch light
  const PORCH = { glow: null, dark: null };
  function porchMesh(rec, on) {
    const K = R.K || A.world.kit; if (!K || !K.GEO || !K.GEO.lantern) return;
    if (!PORCH.glow) { PORCH.glow = new THREE.MeshStandardMaterial({ color: 0xfff1d0, emissive: 0xffc878, emissiveIntensity: 1.6, roughness: 0.3, transparent: true, opacity: 0.92 }); PORCH.dark = K.MAT.porchOff || new THREE.MeshStandardMaterial({ color: 0x2a2a26, roughness: 0.4 }); }
    if (!rec.mesh) { rec.mesh = new THREE.Mesh(K.GEO.lantern, PORCH.glow); rec.mesh.position.set(rec.glass.x, 1.82, rec.glass.z); rec.mesh.rotation.y = rec.H.yaw; rec.mesh.scale.setScalar(1.05); A.scene.add(rec.mesh); }
    // a lantern lit at build: the dark overlay hides its glow when it's off; an unlit one: the glow overlay when it's on
    const want = rec.L ? !on : on; rec.mesh.visible = want; rec.mesh.material = rec.L ? PORCH.dark : PORCH.glow;
  }
  A.registerSpot({
    id: 'maple.porch', map: 'maple', radius: 1.4,
    where: () => list('porches'),
    label: c => (c.state.on ?? c.rec.on) ? 'Switch the porch light off' : 'Switch the porch light on',
    sub: c => obk() && !(c.state.on ?? c.rec.on) ? 'a light draws them in the dark' : '',
    use(c) {
      const r = c.rec, st = c.state, on = !(st.on ?? r.on);
      at2(c, 'stand', 0.5);
      c.hands(1, P3(r.glass.x, 1.86, r.glass.z), { inT: 0.35, hold: 0.25, out: 0.35, curl: 0.6 });   // turn the bulb in its socket
      c.later(() => {
        st.on = on; c.SND.mech && c.SND.mech('switch', V3(r.x, 1.9, r.z));
        if (r.L) r.L.broken = !on;
        else if (on && !st.L) { st.L = { x: r.x, y: 1.93, z: r.z, pow: 0.15, dist: 8, angle: 1.3, tx: r.pool.x, tz: r.pool.z, col: 0xffd8a0, reach: -12, broken: false, flicker: false, ph: 0, power: 1, on: false }; A.world.lamps.push(st.L); }
        else if (st.L) st.L.broken = !on;
        porchMesh(r, on);
        if (on && obk()) c.noise(c.at, 6);
      }, 0.4);
      c.later(() => c.leave('code'), 1.0);
    },
    reset(I) { const r = I.rec; if (r.L) r.L.broken = false; if (I.state.L) I.state.L.broken = true; if (r.mesh) r.mesh.visible = false; },
  });

  // (the plastic garden chairs: common.js seats every one of them — 'sit')

  // ---------------------------------------------------------------- yards: flower pots (the spare key under one?)
  A.registerSpot({
    id: 'maple.pot', map: 'maple', radius: 1.25, bias: -0.03,   // [all-i] the pot you aim at beats a bike or ball parked by it
    where: () => list('pots'),
    label: c => c.state.looked ? 'Smell the flowers' : 'Look under the flower pot',
    canUse: (G, P, c) => c.rec.b.broken ? false : true,
    use(c) {
      const r = c.rec, st = c.state, y = r.floorY, me = c.S.pos, yaw = Math.atan2(r.x - me.x, r.z - me.z);
      c.pose('crouch', { at: { x: r.x, z: r.z, y: 0.3, yaw, floorY: y }, back: 0.5, stand: behind(r.x, r.z, yaw, 0.5) });
      if (st.looked) { c.hands(0, P3(r.x, y + 0.42, r.z), { inT: 0.5, hold: 1.2, out: 0.4, curl: 0.3 }); c.later(() => c.think(pick(['Lavender. Smells like Grandma\'s house.', 'Mm. Like summer, before all this.', 'Achoo!']), 2.5), 1.0); c.later(() => c.leave('code'), 2.4); return; }
      // both hands round the pot, tip it back, peek, set it down
      c.hands(1, P3(r.x + 0.12, y + 0.22, r.z), { inT: 0.45, hold: 1.4, out: 0.4, curl: 0.9 }); c.hands(-1, P3(r.x - 0.12, y + 0.22, r.z), { inT: 0.45, hold: 1.4, out: 0.4, curl: 0.9 });
      c.later(() => c.sound('act/m_scrape', r, { n: 6, gain: 0.25, rate: 1.3 }), 0.5);
      c.later(() => {
        st.looked = true;
        const lucky = Math.abs(Math.sin(r.x * 3.1 + r.z * 1.7)) < 0.33;   // the same pots, every run
        if (lucky) { const n = 10; c.addItem('zlux', n); c.SND.keys && c.SND.keys(); c.toast(`A spare key — and Z ${n} folded under it, "for emergencies"`, 'good', '🔑'); }
        else c.think(pick(['Just a woodlouse.', 'Nothing. Not everyone hides a key.', 'A slug. Gross.']), 2.2);
      }, 1.3);
      c.later(() => c.leave('code'), 2.3);
    },
  });

  // ---------------------------------------------------------------- yards: the lawn signs (read them)
  const SIGNS = [['FOR SALE — Maple Hollow Realty', 'Nobody\'s buying now.'], ['VOTE HENDERSON', 'For town council. Seems a long time ago.'], ['GARAGE SALE — Sat 8–2', 'Today! It never got going.'], ['PROUD PARENT OF AN HONOR STUDENT', 'Somebody\'s kid did good.']];
  const signCol = [[178, 29, 29], [29, 58, 122], [242, 210, 58], [29, 90, 46]];
  function signKind(r) {   // which of the four signs: the board's printed colour, read once where your eye meets it
    if (r.kind != null) return r.kind;
    let k = Math.floor(Math.abs(Math.sin(r.x * 7.3 + r.z * 3.7)) * 4) % 4;
    try {
      const ray = new THREE.Raycaster(V3(r.x + Math.sin(r.yaw) * 1.5, 0.82, r.z + Math.cos(r.yaw) * 1.5), V3(-Math.sin(r.yaw), 0, -Math.cos(r.yaw)), 0, 2); ray.camera = A.camera;
      const hit = ray.intersectObjects(A.scene.children, true).find(h => h.distance > 1.3);
      let m = hit && hit.object.material; if (Array.isArray(m)) m = m[hit.face ? hit.face.materialIndex : 0];
      const img = m && m.map && m.map.image, uv = hit && hit.uv;
      if (img && uv && img.getContext) { const d = img.getContext('2d').getImageData(Math.floor(uv.x * img.width), Math.floor((1 - uv.y) * img.height), 1, 1).data; let best = 1e9;
        signCol.forEach((q, i) => { const e = (q[0] - d[0]) ** 2 + (q[1] - d[1]) ** 2 + (q[2] - d[2]) ** 2; if (e < best) { best = e; k = i; } }); }
    } catch { }
    return (r.kind = k);
  }
  A.registerSpot({
    id: 'maple.sign', map: 'maple', radius: 1.5,
    where: () => list('signs'),
    label: 'Read the lawn sign',
    canUse: (G, P, c) => c.rec.b.broken || c.rec.b.T ? false : true,
    use(c) {
      const r = c.rec, k = signKind(r), [t1, t2] = SIGNS[k];
      c.face(r.x, r.z); c.anim('Interact', { up: true });
      c.toast(t1, 'grey', '🪧'); c.later(() => c.think(t2, 2.5), 0.6);
    },
  });

  // ---------------------------------------------------------------- yards: crate stacks, washing lines
  A.registerSpot({
    id: 'maple.crate', map: 'maple', radius: 1.35, los: false,
    where: () => list('crates'),
    label: c => c.state.open ? 'Empty crates' : 'Pry open a crate',
    canUse: (G, P, c) => c.rec.b.broken ? false : c.state.open ? 'Already empty.' : true,
    use(c) {
      const r = c.rec, me = c.S.pos, yaw = Math.atan2(r.x - me.x, r.z - me.z), st = c.state;
      c.pose('crouch', { at: { x: r.x, z: r.z, y: 0.4, yaw, floorY: 0 }, back: 0.55, stand: behind(r.x, r.z, yaw, 0.6) });
      for (let k = 0; k < 3; k++) c.later(() => { c.hands(0, P3(r.x, 0.42 + k * 0.03, r.z), { inT: 0.2, hold: 0.15, out: 0.2, curl: 1 }); c.sound('r/wood_break', r, { n: 6, gain: 0.25 + k * 0.1 }); }, 0.4 + k * 0.5);
      c.later(() => { st.open = true; const id = pick(['beans', 'bottle', 'battery', 'bar', 'soup', 'bandage']); c.addItem(id, 1); c.SND.pickup && c.SND.pickup(); c.toast('Something in the straw: ' + id, 'good', '📦'); c.noise(c.at, 5); }, 2.0);
      c.later(() => c.leave('code'), 2.6);
    },
  });
  function carveCloth(box) {   // fold the pegged-out washing (its own fabric materials, merged) inside the line's box away
    const mats = allMats(), v = V3(); let n = 0;
    const inB = () => v.x >= box[0] && v.x <= box[3] && v.y >= box[1] && v.y <= box[4] && v.z >= box[2] && v.z <= box[5];
    A.scene.traverse(o => {
      if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || mats.has(o.material) || o.material.side !== THREE.DoubleSide || !o.geometry.attributes.position) return;
      const g = o.geometry, p = g.attributes.position, ix = g.index, nt = ix ? ix.count / 3 : p.count / 3; o.updateWorldMatrix(true, false);
      // (no bounding box: some merged chunks carry NaN padding that would log errors) — whole triangles fold to one point
      // inside the box, so nothing half-carved stretches across the yard
      const hit = new Set(); let to = null;
      for (let t = 0; t < nt; t++) { const a = [0, 1, 2].map(j => ix ? ix.getX(t * 3 + j) : t * 3 + j);
        if (a.some(i => (v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld), inB()))) { for (const i of a) hit.add(i); if (!to) to = V3().fromBufferAttribute(p, a[0]); } }
      if (!hit.size) return;
      for (const i of hit) p.setXYZ(i, to.x, to.y, to.z);
      p.needsUpdate = true; n += hit.size;
    });
    return n;
  }
  A.registerSpot({
    id: 'maple.line', map: 'maple', radius: 2.2,
    where: () => list('lines'),
    label: c => c.state.taken ? 'The washing line' : 'Take in the washing',
    canUse: (G, P, c) => c.state.taken ? 'Nothing left on it.' : true,
    use(c) {
      const r = c.rec, st = c.state, me = c.S.pos, [fx, fz] = fwd(r.yaw);
      const px = clamp(me.x, Math.min(r.box[0], r.box[3]) + 0.3, Math.max(r.box[0], r.box[3]) - 0.3), pz = clamp(me.z, r.box[2] + 0.3, r.box[5] - 0.3);
      c.pose('stand', { at: { x: px, z: pz, y: 1.8, yaw: r.yaw, floorY: 0 }, pivot: { x: px - fx * 0.45, z: pz - fz * 0.45 }, stand: { x: px - fx * 0.45, z: pz - fz * 0.45 } });
      c.hands(0, P3(px, 1.84, pz), { inT: 0.45, hold: 0.6, out: 0.5, curl: 0.9 });   // unpeg it
      c.later(() => { c.sound('act/mp_paper', r, { gain: 0.3, rate: 0.7 }); carveCloth(r.box); st.taken = true; c.addItem('bandage', 2); c.toast('Dry washing — torn into clean bandages', 'good', '🩹'); }, 0.9);
      c.later(() => c.leave('code'), 1.8);
    },
  });

  // ---------------------------------------------------------------- garages: the workbench vise (sharpen up) and the pegboard
  A.registerSpot({
    id: 'maple.bench', map: 'maple', radius: 1.4,
    where: () => list('benches'),
    label: 'Sharpen your weapon at the bench',
    sub: c => (ACT() && ACT().mul && ACT().mul('strength') > 1) ? 'already sharp' : 'a file and the vise · hits harder for a while',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const r = c.rec, st = c.state; st.busy = true;
      const h = at2(c, 'lean', 0.55, { bend: 0.3, onLeave: () => { st.busy = false; } });
      const [fx, fz] = fwd(r.yaw), lx = Math.cos(r.yaw), lz = -Math.sin(r.yaw);
      let t = 0; c.tick(dt => {   // a file drawn along the edge: the right hand strokes away, the left steadies
        if (!h.on) return false; t += dt; const k = Math.sin(t * 5.5) * 0.16;
        c.hands(1, P3(r.x - fx * 0.05 + lx * k, 1.02, r.z - fz * 0.05 + lz * k), { inT: 0.08, hold: 0.06, out: 0.2, curl: 0.9 });
        c.hands(-1, P3(r.x - fx * 0.12 + lx * 0.25, 1.0, r.z - fz * 0.12 + lz * 0.25), { inT: 0.2, hold: 0.1, out: 0.3, curl: 0.6 });
        if (t > 3.3) { st.busy = false; c.buff('mp_sharp', 180, { label: 'Sharpened', icon: '🔪', strength: 1.3 }); c.toast('Sharp edge — your swings hit harder for 3 minutes', 'good', '🔪'); c.later(() => h.on && c.leave('code'), 0.3); return false; }
        return true;
      });
      for (let k = 0; k < 4; k++) c.later(() => h.on && c.sound('act/m_scrape', r, { n: 6, gain: 0.35, rate: 1.5 }), 0.3 + k * 0.75);
      c.noise(c.at, 4);
    },
    reset(I) { I.state.busy = false; },
  });
  A.registerSpot({
    id: 'maple.peg', map: 'maple', radius: 1.4,
    where: () => list('pegs'),
    label: c => c.state.took ? 'The pegboard' : 'Take a tool off the pegboard',
    canUse: (G, P, c) => c.state.took ? 'Just screwdrivers and a tape measure left.' : true,
    use(c) {
      const r = c.rec, st = c.state; c.face(r.x, r.z);
      at2(c, 'stand', 0.55);
      c.hands(1, P3(r.x, 1.6, r.z), { inT: 0.4, hold: 0.3, out: 0.5, curl: 1 });
      c.later(() => {
        st.took = true; c.sound('r/metal_hit', r, { n: 5, gain: 0.3, rate: 1.3 });
        const has = id => (c.G.inv && c.G.inv[id] > 0) || (c.G.weapons && c.G.weapons.includes && c.G.weapons.includes(id)) || (c.G.melee && c.G.melee[id] != null);   // [all-i] melee weapons live in G.melee
        if (!has('crowbar')) { c.addItem('crowbar', 1); c.toast('A crowbar off the hooks', 'good', '⚒'); }
        else { c.addItem('battery', 1); c.toast('A pack of batteries from the shelf over it', 'good', '🔋'); }
      }, 0.6);
      c.later(() => c.leave('code'), 1.4);
    },
  });

  // ---------------------------------------------------------------- the Quick Stop: Raj's flat-top, the till, scratch cards, ice, the paper
  A.registerSpot({
    id: 'maple.store', map: 'maple', radius: 1.4, bias: c => (c.rec.k === 'till' && !obk() ? 0.06 : 0),   // [all-i] with Raj behind the counter, aiming at him opens the shop (the till only when you aim right at it)
    where: () => list('store'),
    label: c => ({ grill: 'Fry a burger on the flat-top', till: 'Ring up the till', lotto: 'Buy a scratch card', ice: 'Grab a bag of ice', news: 'Take a newspaper' })[c.rec.k],
    sub: c => ({ grill: obk() ? 'Raj left the gas on' : 'Raj won\'t mind', till: '', lotto: !c.state.free ? 'one\'s been left on the counter' : coins() >= 2 ? 'Z 2' : 'Z 2 — you\'re broke', ice: 'cool down', news: 'Z 1 in the slot' })[c.rec.k],
    canUse: (G, P, c) => c.state.busy ? false : c.rec.k === 'lotto' && c.state.free && coins() < 2 ? 'You need Z 2.' : true,
    use(c) { STORE[c.rec.k](c); },
    reset(I) { I.state.busy = false; },
  });
  const STORE = {
    grill(c) {
      const r = c.rec, st = c.state; st.busy = true;
      const h = at2(c, 'lean', 0.62, { bend: 0.22, onLeave: () => { st.busy = false; if (st.snd) st.snd.stop(0.4); } });
      st.snd = c.sound('act/mp_sizzle.mp3', r, { gain: 0.5, loop: true });
      const lx = Math.cos(r.yaw), lz = -Math.sin(r.yaw), [fx, fz] = fwd(r.yaw);
      let t = 0; c.tick(dt => {
        if (!h.on) return false; t += dt;
        const flip = (t % 1.6) < 0.35, k = flip ? Math.sin((t % 1.6) / 0.35 * Math.PI) : 0;   // slide the spatula under, flip
        c.hands(1, P3(r.x + lx * 0.12 - fx * 0.08, 0.98 + k * 0.12, r.z + lz * 0.12 - fz * 0.08), { inT: 0.12, hold: 0.08, out: 0.3, curl: 0.95 });
        if (t > 5.2) { st.busy = false; if (st.snd) st.snd.stop(0.5); c.SND.eat && c.SND.eat(); c.G.food = Math.min(100, (c.G.food || 0) + 30); c.toast('Hot burger off the grill', 'good', '🍔'); c.later(() => h.on && c.leave('code'), 0.4); return false; }
        return true;
      });
      c.later(() => c.sound('act/mp_fry.mp3', r, { gain: 0.35 }), 1.6);
      c.noise(c.at, 5);
    },
    till(c) {
      const r = c.rec; at2(c, 'stand', 0.5);
      const lx = Math.cos(r.yaw), lz = -Math.sin(r.yaw);
      for (let k = 0; k < 4; k++) c.later(() => { c.hands(1, P3(r.x + lx * (k % 2 ? 0.05 : -0.05), r.y + 0.02, r.z + lz * (k % 2 ? 0.05 : -0.05)), { inT: 0.12, hold: 0.06, out: 0.15, curl: 0.2 }); c.sound('act/sd_beep.mp3', r, { gain: 0.25, rate: 1.4 }); }, 0.3 + k * 0.3);
      c.later(() => { c.sound('act/sd_chime.mp3', r, { gain: 0.35 }); c.think(pick(['No sale. The drawer pops open anyway.', 'Ka-ching.', 'Raj always let me press the button.']), 2.2); }, 1.6);
      c.later(() => c.leave('code'), 2.2);
    },
    async lotto(c) {
      const r = c.rec, st = c.state;
      if (!st.free) st.free = true; else if (!pay(2)) return;
      at2(c, 'lean', 0.5, { bend: 0.2 }); c.hands(1, P3(r.x, r.y + 0.02, r.z), { inT: 0.4, hold: 0.4, out: 0.4, curl: 0.5 });
      c.sound('act/mp_paper.mp3', r, { gain: 0.3 });
      st.busy = true;
      const won = await c.minigame(host => scratchCard(host, c), { title: 'Lucky Maple — scratch 3 alike' });
      st.busy = false;
      if (won > 0) { c.addItem('zlux', won); c.sound('act/sd_chime.mp3', r, { gain: 0.4 }); c.toast(`A winner! Z ${won}`, 'good', '🎟️'); }
      else if (won === 0) c.think(pick(['Nothing. Figures.', 'So close!', 'One more? …No.']), 2);
      c.leave('code');
    },
    ice(c) { iceChest(c); },
    news(c) {
      const r = c.rec; if (!pay(1) && !c.state.free) c.state.free = true;
      at2(c, 'crouch', 0.5); c.hands(1, P3(r.x, r.y + 0.1, r.z), { inT: 0.45, hold: 0.5, out: 0.4, curl: 0.9 });
      c.later(() => { c.sound('act/mp_lid', r, { n: 2, gain: 0.3 }); c.sound('act/mp_paper.mp3', r, { gain: 0.4 }); }, 0.5);
      c.later(() => { c.toast(obk() ? 'THE MAPLE HOLLOW NEWS: "COUNTY HOSPITAL LOCKED DOWN — STAY INDOORS"' : 'THE MAPLE HOLLOW NEWS: "LITTLE LEAGUE FINAL TODAY · FLU SEASON STARTS EARLY"', 'grey', '📰'); }, 1.1);
      c.later(() => c.leave('code'), 2.0);
    },
  };
  function iceChest(c) {
    const r = c.rec; at2(c, 'lean', 0.55, { bend: 0.35 });
    c.hands(0, P3(r.x, r.y, r.z), { inT: 0.4, hold: 0.3, out: 0.3, curl: 0.6 });   // lift the lid
    c.later(() => c.sound('act/mp_lid', r, { n: 2, gain: 0.35 }), 0.4);
    c.later(() => { c.hands(1, P3(r.x, r.y - 0.3, r.z), { inT: 0.35, hold: 0.3, out: 0.4, curl: 1 }); c.sound('r/crunch', r, { n: 7, gain: 0.2, rate: 1.6 }); }, 0.8);
    c.later(() => { c.buff('mp_ice', 90, { label: 'Cooled down', icon: '🧊', stamina: 4, noWinded: true }); c.G.water = Math.min(100, c.G.water + 8); c.toast('Ice on your neck — stamina comes back faster', 'good', '🧊'); }, 1.4);
    c.later(() => c.leave('code'), 1.9);
  }
  function scratchCard(host, c) {
    const W2 = 300, H2 = 186, cv = host.canvas(W2, H2), g = cv.getContext('2d'), SY = ['💎', '💰', '⭐', '🍀', '🍒'], PRIZE = { '💎': 50, '💰': 20, '⭐': 10, '🍀': 5, '🍒': 3 };
    const cells = []; const win = Math.random() < 0.32 ? pick(SY.slice(1)) : null, bag = [];
    if (win) bag.push(win, win, win);
    while (bag.length < 9) { const s = pick(SY); if (s === win || bag.filter(q => q === s).length >= 2) continue; bag.push(s); }
    bag.sort(() => Math.random() - 0.5);
    for (let i = 0; i < 9; i++) cells.push({ s: bag[i], x: 12 + (i % 3) * 96, y: 12 + Math.floor(i / 3) * 56, w: 84, h: 46, hit: new Set(), open: false });
    const draw = () => {
      g.fillStyle = '#f3d36a'; g.fillRect(0, 0, W2, H2);
      for (const q of cells) {
        g.fillStyle = q.open ? '#fffaf0' : '#a8a8b0'; g.fillRect(q.x, q.y, q.w, q.h);
        if (q.open) { g.font = '30px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(q.s, q.x + q.w / 2, q.y + q.h / 2 + 2); }
        else { g.fillStyle = 'rgba(255,255,255,.35)'; for (const k of q.hit) g.fillRect(q.x + (k % 8) * q.w / 8, q.y + Math.floor(k / 8) * q.h / 4, q.w / 8, q.h / 4); }
      }
    };
    const done = () => cells.every(q => q.open);
    const finish = () => { const n = {}; for (const q of cells) n[q.s] = (n[q.s] || 0) + 1; const s = Object.keys(n).find(k => n[k] >= 3); host.foot(s ? `<b>Three ${s} — you win Z ${PRIZE[s]}!</b>` : 'No three alike. Better luck next time.'); setTimeout(() => host.close(s ? PRIZE[s] : 0), 1400); };
    const scratch = (px, py) => {
      for (const q of cells) { if (q.open || px < q.x || px > q.x + q.w || py < q.y || py > q.y + q.h) continue;
        q.hit.add(Math.min(7, Math.floor((px - q.x) / q.w * 8)) + Math.min(3, Math.floor((py - q.y) / q.h * 4)) * 8);
        if (q.hit.size >= 14) { q.open = true; c.sound('act/mp_paper.mp3', null, { gain: 0.12, rate: 1.6 }); } }
      draw(); if (done() && !host._fin) { host._fin = true; finish(); }
    };
    let down = false; const xy = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / b.width * W2, (e.clientY - b.top) / b.height * H2]; };
    cv.addEventListener('pointerdown', e => { down = true; cv.setPointerCapture && cv.setPointerCapture(e.pointerId); scratch(...xy(e)); });
    cv.addEventListener('pointermove', e => { if (down || e.pointerType === 'mouse' && e.buttons) scratch(...xy(e)); });
    cv.addEventListener('pointerup', () => { down = false; });
    const row = document.createElement('div'); row.className = 'mpRow'; host.el.appendChild(row);
    row.appendChild(host.button('Scratch it all', () => { for (const q of cells) q.open = true; draw(); if (!host._fin) { host._fin = true; finish(); } }));
    host.foot(c.touch ? 'Rub the silver with your finger.' : 'Drag the mouse over the silver.');
    draw();
  }

  // ---------------------------------------------------------------- the Gas & Go: pump nozzles, the ice chest, the propane cage (the kiosk itself is shut)
  A.registerSpot({
    id: 'maple.gas', map: 'maple', radius: 1.35,
    where: () => list('gas'),
    label: c => ({ pump: 'Lift the pump nozzle', ice: 'Grab a bag of ice', propane: 'Try the propane cage' })[c.rec.k],
    sub: c => ({ pump: obk() ? 'OUT OF SERVICE' : 'regular unleaded', ice: 'cool down', propane: 'padlocked' })[c.rec.k],
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) { GAS[c.rec.k](c); },
    reset(I) { I.state.busy = false; },
  });
  const GAS = {
    pump(c) {
      const r = c.rec; at2(c, 'stand', 0.55);
      c.hands(1, P3(r.x, 1.05, r.z), { inT: 0.4, hold: 1.6, out: 0.5, curl: 1 });
      c.later(() => c.sound('r/metal_hit', r, { n: 5, gain: 0.18, rate: 1.7 }), 0.45);
      c.later(() => {
        if (obk()) { c.sound('act/sd_beep.mp3', r, { gain: 0.25, rate: 0.7 }); c.think('Squeeze… nothing. The tanks are dry.', 2.4); }
        else { c.sound('act/sd_beep.mp3', r, { gain: 0.3 }); c.think('The screen blinks: PLEASE PAY INSIDE. No car to fill anyway.', 2.8); }
      }, 1.0);
      c.later(() => c.leave('code'), 2.2);
    },
    ice(c) { iceChest(c); },
    propane(c) {
      const r = c.rec; at2(c, 'stand', 0.5);
      for (let k = 0; k < 3; k++) c.later(() => { c.hands(0, P3(r.x, 1.0 + (k % 2) * 0.05, r.z), { inT: 0.12, hold: 0.1, out: 0.15, curl: 1 }); c.sound('r/metal_hit', r, { n: 5, gain: 0.3, rate: 1.2 }); }, 0.3 + k * 0.3);
      c.later(() => c.think(c.state.n++ ? 'Still locked. Propane would go up like a bomb anyway.' : 'Padlocked. The key\'s on Raj\'s ring, wherever he is.', 2.6), 1.2);
      c.state.n ||= 0; c.noise(c.at, 6);
      c.later(() => c.leave('code'), 1.8);
    },
  };

  // ---------------------------------------------------------------- the street: crosswalk buttons, parking meters
  A.registerSpot({
    id: 'maple.xwalk', map: 'maple', radius: 1.25,
    where: () => list('xw'),
    label: 'Press the crosswalk button',
    use(c) {
      const r = c.rec, st = c.state; st.n = (st.n || 0) + 1;
      c.face(r.x, r.z); c.hands(1, P3(r.x, 1.08, r.z), { inT: 0.25, hold: 0.15, out: 0.25, curl: 0.1 });
      c.later(() => c.sound('act/sd_beep.mp3', r, { gain: 0.35, rate: 1.2 }), 0.25);
      if (st.n === 3) c.later(() => c.think('Pressing it more doesn\'t make it faster. Everybody knows that.', 2.6), 0.6);
      else if (st.n === 1) c.later(() => c.think(obk() ? 'WAIT. Ha. As if there\'s traffic.' : 'WAIT.', 1.6), 0.6);
    },
  });
  A.registerSpot({
    id: 'maple.pmeter', map: 'maple', radius: 1.2,
    where: () => list('pmeters'),
    label: 'Feed the parking meter',
    sub: () => 'Z 1 · two hours',
    use(c) {
      const r = c.rec; at2(c, 'stand', 0.5);
      c.hands(1, P3(r.x, 1.25, r.z), { inT: 0.35, hold: 0.25, out: 0.3, curl: 0.6 });
      const paid = pay(1);
      c.later(() => { c.SND.keys && c.SND.keys(); c.think(!paid ? 'No coins. You pretend.' : obk() ? 'Two hours. Nobody\'s writing tickets today.' : 'Two hours of parking. For a car you don\'t have.', 2.4); }, 0.45);
      c.later(() => c.leave('code'), 1.4);
    },
  });

  // ---------------------------------------------------------------- the street: fire hydrants (crank one open: a real jet across the road)
  // [all-i] every hydrant runs on its own (each has its own jet), not one at a time
  const HYDS = new Set(), HYDM = {};
  const hydOf = r => r.zaH || (r.zaH = { r, on: false, pts: null, arc: null, t: 0, snd: null });
  const HV = 6.2, HUP = 0.32;   // the jet's speed (m/s) and how far up it points
  function hydJet(H) {
    const S = hydOf(H);
    if (!S.pts) {
      const n = 420, geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      if (!HYDM.pm) { HYDM.pm = new THREE.PointsMaterial({ color: 0xe4f0f6, size: 0.11, transparent: true, opacity: 0.7, depthWrite: false }); HYDM.arc = new THREE.MeshStandardMaterial({ color: 0xd6e8f2, transparent: true, opacity: 0.55, roughness: 0.05, depthWrite: false }); }
      S.pts = new THREE.Points(geo, HYDM.pm);
      S.pts.frustumCulled = false; S.pts.userData.seeds = Array.from({ length: n }, () => [Math.random(), (Math.random() - 0.5), (Math.random() - 0.5), 0.8 + Math.random() * 0.35, Math.random()]); A.scene.add(S.pts);
    }
    if (!S.arc) {
      const pts = []; for (let k = 0; k <= 24; k++) { const t = k / 24 * flightT(); pts.push(V3(H.nozzle.x + H.dir.x * HV * t, 0.45 + HV * HUP * t - 4.9 * t * t, H.nozzle.z + H.dir.z * HV * t)); }
      S.arc = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.045, 8, false), HYDM.arc); S.arc.renderOrder = 3; A.scene.add(S.arc);
    }
    S.pts.visible = S.arc.visible = true; S.on = true; S.t = 0; HYDS.add(S);
  }
  const flightT = () => (HV * HUP + Math.sqrt((HV * HUP) ** 2 + 2 * 9.8 * 0.43)) / 9.8;
  function hydStep(dt) {
    for (const S of HYDS) {
      const H = S.r, p = S.pts; if (!S.on || !p) { HYDS.delete(S); continue; }
      S.t += dt; const a = p.geometry.attributes.position.array, ramp = Math.min(1, S.t / 1.0), T = flightT();
      S.arc.visible = ramp > 0.3;
      p.userData.seeds.forEach((s, i) => {
        if (s[4] < 0.7) {   // drops flying off the jet, spreading as they go
          s[0] = (s[0] + dt * 1.4) % 1; const t = s[0] * T * ramp, sp = t * 0.9;
          a[i * 3] = H.nozzle.x + H.dir.x * HV * s[3] * t + s[1] * sp; a[i * 3 + 1] = Math.max(0.03, 0.45 + HV * HUP * t - 4.9 * t * t + s[2] * sp * 0.5); a[i * 3 + 2] = H.nozzle.z + H.dir.z * HV * s[3] * t + s[2] * sp;
        } else {             // the splash where it comes down: drops thrown up and out
          s[0] = (s[0] + dt * 2.2) % 1; const t = s[0] * 0.45, L = HV * T * ramp, r = s[1] * 1.6 * t * 2;
          a[i * 3] = H.nozzle.x + H.dir.x * L + r * H.dir.z + s[2] * 0.3; a[i * 3 + 1] = Math.max(0.03, 2.2 * (0.6 + s[3] * 0.4) * t - 4.9 * t * t); a[i * 3 + 2] = H.nozzle.z + H.dir.z * L - r * H.dir.x + s[2] * 0.3;
        }
      });
      p.geometry.attributes.position.needsUpdate = true;
      if (S.t > 25) hydOff(H);
    }
  }
  function hydOff(H) { const S = H && H.zaH; if (!S) return; if (S.snd) S.snd.stop(0.8); S.snd = null; if (S.pts) S.pts.visible = false; if (S.arc) S.arc.visible = false; S.on = false; HYDS.delete(S); }
  const hydOn = r => !!(r.zaH && r.zaH.on);
  A.registerSpot({
    id: 'maple.hydrant', map: 'maple', radius: 1.3,
    where: () => list('hyd'),
    label: c => hydOn(c.rec) ? 'Shut the hydrant' : 'Open the fire hydrant',
    sub: c => hydOn(c.rec) ? '' : obk() ? 'loud — every one of them will hear' : 'with your bare hands. Hard.',
    canUse: (G, P, c) => c.state.busy ? false : true,   // [all-i]
    use(c) {
      const r = c.rec, st = c.state, shut = hydOn(r); st.busy = true;
      const h = at2(c, 'crouch', 0.5, { onLeave: () => { st.busy = false; } });
      const top = P3(r.hx, 0.82, r.hz);
      let t = 0; c.tick(dt => {   // both hands on the operating nut, wrenching it round
        if (!h.on) return false; t += dt; const k = Math.sin(t * 4) * 0.05;
        c.hands(1, P3(top.x + k, top.y, top.z + 0.05), { inT: 0.15, hold: 0.1, out: 0.3, curl: 1 }); c.hands(-1, P3(top.x - k, top.y, top.z - 0.05), { inT: 0.15, hold: 0.1, out: 0.3, curl: 1 });
        if (t > 2.0) { st.busy = false;
          if (shut) { hydOff(r); c.toast('Hydrant shut', 'grey', '🚒'); }
          else { hydJet(r); hydOf(r).snd = c.sound('act/d_pour', r.nozzle, { gain: 1.0, loop: true, rate: 0.6 }); c.sound('act/j_splash', r.nozzle, { n: 2, gain: 0.6 }); c.noise(c.at, obk() ? 18 : 6); c.toast('WHOOSH — water everywhere!', 'good', '🚒'); }
          c.later(() => h.on && c.leave('code'), 0.3); return false; }
        return true;
      });
      c.later(() => c.sound('act/m_scrape', r, { n: 6, gain: 0.35, rate: 0.6 }), 0.3);
    },
    reset(I) { I.state.busy = false; hydOff(I.rec); },
  });

  // ---------------------------------------------------------------- the street: manholes (lift the lid), storm drains (peek in)
  // [all-i] a lid or grate with a car parked over it can't be reached (no kneeling inside the car)
  const carOver = (x, z) => { const D = window.ZA && window.ZA.DRIVE; let L = D && (typeof D.cars === 'function' ? D.cars() : D.cars); if (!Array.isArray(L)) L = [];
    for (const V2 of L) { if (!V2 || (V2.C && V2.C.hidden)) continue; const c = Math.cos(V2.yaw || 0), s = Math.sin(V2.yaw || 0), dx = x - V2.x, dz = z - V2.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
      if (Math.abs(lx) < (V2.hx || 0.9) + 0.45 && Math.abs(lz) < ((V2.spec && V2.spec.L) || 4.6) / 2 + 0.45) return true; }
    const W = A.world; if (W && W.collide) { const hit = W.collide({ x, z, y: 0.2 }, 0.45); if (hit) return true; }
    return false; };
  const MH = { hole: null, lid: null };
  A.registerSpot({
    id: 'maple.manhole', map: 'maple', radius: 1.3, los: false,
    where: () => list('mh'),
    label: c => c.state.open ? 'Slide the manhole cover back' : 'Lift the manhole cover',
    canUse: (G, P, c) => c.state.busy ? false : carOver(c.spot.x, c.spot.z) ? false : true,   // [all-i]
    use(c) {
      const r = c.rec, st = c.state, me = c.S.pos, yaw = Math.atan2(r.x - me.x, r.z - me.z); st.busy = true;
      c.pose('crouch', { at: { x: r.x, z: r.z, y: 0.05, yaw, floorY: 0 }, back: 0.6, stand: behind(r.x, r.z, yaw, 0.6), onLeave: () => { st.busy = false; } });
      c.hands(0, P3(r.x, 0.05, r.z), { inT: 0.5, hold: 1.0, out: 0.4, curl: 1 });
      c.later(() => c.sound('act/m_scrape', r, { n: 6, gain: 0.6, rate: 0.55 }), 0.7);
      c.later(() => {
        st.busy = false; st.open = !st.open;
        if (!st.hole) { st.hole = new THREE.Mesh(new THREE.CircleGeometry(0.33, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x030303 })); st.hole.position.set(r.x, 0.025, r.z); A.scene.add(st.hole);
          st.lid = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.035, 24), (R.K || A.world.kit).MAT.darkMetal); st.lid.position.set(r.x - Math.sin(yaw) * 0.5 + Math.cos(yaw) * 0.45, 0.02, r.z - Math.cos(yaw) * 0.5 - Math.sin(yaw) * 0.45); A.scene.add(st.lid); }
        st.hole.visible = st.lid.visible = st.open;
        if (st.open) c.think(pick(['A rusty ladder down into the dark. It stinks. Not today.', 'Water rushing somewhere down there… and something splashing.', 'Echoes. Drips. Nope.']), 3);
        c.noise(c.at, 5);
      }, 1.4);
      c.later(() => c.leave('code'), 2.0);
    },
    reset(I) { const st = I.state; if (st.hole) { A.scene.remove(st.hole, st.lid); } st.hole = st.lid = null; st.open = false; st.busy = false; },
  });
  A.registerSpot({
    id: 'maple.drain', map: 'maple', radius: 1.4, los: false,
    where: () => list('drains'),
    label: 'Peek into the storm drain',
    canUse: (G, P, c) => !carOver(c.spot.x - Math.sin(c.spot.yaw) * 0.5, c.spot.z - Math.cos(c.spot.yaw) * 0.5),   // [all-i] (where you kneel)
    use(c) {
      const r = c.rec, st = c.state;
      const [fx, fz] = fwd(r.yaw); c.pose('crouch', { at: { x: r.x, z: r.z, y: 0.05, yaw: r.yaw, floorY: 0.11 }, back: 0.55, stand: behind(r.x, r.z, r.yaw, 0.6) }); void fx; void fz;
      c.later(() => {
        if (!st.looked && Math.abs(Math.sin(r.x * 1.3 + r.z * 2.9)) < 0.25) { const n = 2 + Math.floor(Math.random() * 4); c.addItem('zlux', n); c.SND.keys && c.SND.keys(); c.toast(`Coins on the grate — Z ${n}`, 'good', '🪙'); }
        else c.think(pick(['Just leaves and a soda can.', 'Something down there… a red balloon? No. A chip bag.', 'Dark. Water trickling. A smell like old pennies.', 'A tennis ball, out of reach.']), 2.8);
        st.looked = true;
      }, 1.0);
      c.later(() => c.leave('code'), 2.2);
    },
  });
  A.registerSpot({
    id: 'maple.bus', map: 'maple', radius: 1.4,
    where: () => list('bus'),
    label: 'Read the bus stop sign',
    use(c) {
      const r = c.rec; c.face(r.x, r.z); c.anim('Interact', { up: true });
      c.toast('ROUTE 4 · Maple Hollow – County Hospital – Downtown · every 30 min', 'grey', '🚏');
      c.later(() => c.think(obk() ? 'The 12:30 never came. Nothing\'s coming.' : 'Next one\'s at 12:30.', 2.5), 0.8);
    },
  });

  // ---------------------------------------------------------------- the roadblock's police cruiser: the radio through the open window
  const DISPATCH = ['"…all units, Maple Hollow is under quarantine. Hold the perimeter…"', '"…County, we have multiple aggressive subjects on Main, requesting backup…"', '"…shots fired, shots fired, unit 12 do you copy…"', '"…evac helicopters inbound to the school field, ETA unknown…"', '"…do NOT approach. Repeat, do not approach…"'];
  A.registerSpot({
    id: 'maple.copradio', map: 'maple', radius: 1.4, los: false,
    where: () => list('police'),
    label: 'Use the police radio',
    sub: 'lean in through the window',
    canUse: (G, P, c) => { const C = c.rec.C; if (C.hidden || (C.g && !C.g.visible)) return false; if (Math.hypot(C.x - c.rec.cx0, C.z - c.rec.cz0) > 0.5) return false;   /* [all-i] the cruiser was driven off: its radio went with it */ return c.state.busy ? false : true; },
    use(c) {
      const r = c.rec, st = c.state; st.busy = true;
      const h = at2(c, 'lean', 0.6, { bend: 0.45, onLeave: () => { st.busy = false; if (st.snd) st.snd.stop(0.2); } });
      const [fx, fz] = fwd(r.yaw);
      c.hands(1, P3(r.x + fx * 0.35, 1.0, r.z + fz * 0.35), { inT: 0.5, hold: 3.6, out: 0.5, curl: 1 });   // the handset off the dash
      c.later(() => { if (!h.on) return; c.sound('act/sd_beep.mp3', r, { gain: 0.2, rate: 0.8 }); st.snd = c.sound('r/v_radio', r, { n: 13, gain: 0.7 }); c.toast(DISPATCH[(st.k = ((st.k ?? -1) + 1) % DISPATCH.length)], 'grey', '📻'); }, 0.8);
      c.later(() => { st.busy = false; if (h.on) c.leave('code'); }, 4.6);
      c.noise(c.at, 6);
    },
    reset(I) { I.state.busy = false; },
  });

  // ---------------------------------------------------------------- the watchtowers' searchlights (dead — a battery wakes one)
  const BEAM = { mat: null, geo: null };
  function beamOf(L) {
    if (L.beam) return L.beam;
    if (!BEAM.mat) { BEAM.mat = new THREE.MeshBasicMaterial({ color: 0xfff1c8, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      BEAM.geo = new THREE.ConeGeometry(2.6, 34, 24, 1, true).translate(0, -17, 0).rotateX(-Math.PI / 2); BEAM.disc = new THREE.Mesh(new THREE.CircleGeometry(2.4, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xfff1c8, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false })); }
    const g = new THREE.Group(); g.position.set(L.x, L.floorY + L.y + 0.03, L.z); const cone = new THREE.Mesh(BEAM.geo, BEAM.mat); cone.rotation.x = Math.PI; g.add(cone); cone.renderOrder = 4; A.scene.add(g);
    const disc = BEAM.disc.clone(); disc.renderOrder = 4; A.scene.add(disc); L.disc = disc; g.visible = disc.visible = false; L.beam = g; L.yawNow = L.aim; L.pitch = -0.12;
    return g;
  }
  function beamPose(L) { const g = L.beam; g.rotation.set(0, 0, 0); g.rotateY(L.yawNow); g.rotateX(-L.pitch); const d = (L.floorY + L.y) / Math.max(0.08, Math.sin(-L.pitch)), dd = Math.min(34, d) * Math.cos(L.pitch); L.disc.position.set(L.x + Math.sin(L.yawNow) * dd, 0.05, L.z + Math.cos(L.yawNow) * dd); L.disc.visible = g.visible && d < 34; }
  function lightStep(dt) { for (const L of ALL.lights || []) if (L.beam && L.beam.visible) { L.t -= dt; if (L.t <= 0) { L.beam.visible = false; L.disc.visible = false; } } }
  A.registerSpot({
    id: 'maple.searchlight', map: 'maple', radius: 1.3, los: false,
    where: () => list('lights'),
    label: c => c.rec.beam && c.rec.beam.visible ? 'Sweep the searchlight' : 'Switch on the searchlight',
    sub: c => c.rec.beam && c.rec.beam.visible ? 'turn to aim it' : (c.G.inv && c.G.inv.battery > 0) ? 'it takes a battery' : 'dead — needs a battery',
    use(c) {
      const L = c.rec, on = L.beam && L.beam.visible;
      if (!on && !(c.G.inv && c.G.inv.battery > 0)) { c.face(L.x, L.z); c.hands(1, P3(L.x, L.floorY + 1.6, L.z), { inT: 0.3, hold: 0.2, out: 0.3, curl: 0.6 }); c.later(() => { c.SND.mech && c.SND.mech('switch', V3(L.x, L.floorY + 1.6, L.z)); c.think('Click. Nothing. It needs a battery.', 2); }, 0.3); return; }
      if (!on) { c.G.inv.battery--; c.SND.battery && c.SND.battery(); beamOf(L).visible = true; L.t = 120; c.toast('The searchlight blazes on (2 min)', 'good', '🔦'); if (obk()) c.noise({ x: L.x, y: L.floorY, z: L.z }, 12); }
      // hold the handles and swing it with your aim
      const S = c.S, yaw0 = L.yawNow;
      const h = c.pose('stand', { at: { x: L.x, z: L.z, y: L.y, yaw: yaw0, floorY: L.floorY }, back: 0.8, stand: behind(L.x, L.z, yaw0, 0.9),   /* [all-i] behind the lamp, not inside its housing */
        update(dt) { if (!L.beam.visible) return; const cam = A.G.camYaw; if (cam != null) L.yawNow = wrapPi(cam); L.pitch = clamp((A.G.camPitch ?? -0.1) - 0.05, -0.6, -0.04); beamPose(L);
          const [fx, fz] = fwd(L.yawNow); S.yaw = S.aimYaw = S.moveA = L.yawNow; for (const sd of [1, -1]) c.hands(sd, P3(L.x - fx * 0.2 + Math.cos(L.yawNow) * 0.25 * sd * -1, L.floorY + 1.62, L.z - fz * 0.2 + Math.sin(L.yawNow) * 0.25 * sd), { inT: 0.05, hold: 0.06, out: 0.3, curl: 1 }); },
        prompt: () => ({ label: 'Let go of the searchlight', sub: c.touch ? 'drag to aim it' : 'mouse to aim it', go: () => c.leave('use') }) });
      void h; beamPose(L);
    },
    reset(I) { const L = I.rec; if (L.beam) { L.beam.visible = false; L.disc.visible = false; L.yawNow = L.aim; } },
  });

  // ---------------------------------------------------------------- the park: build a sandcastle (and knock it down)
  const SANDM = { m: null };
  function castle(S2, stage) {
    if (!SANDM.m) SANDM.m = new THREE.MeshStandardMaterial({ color: 0xd8bd86, roughness: 1 });
    if (!S2.castle) { S2.castle = new THREE.Group(); S2.castle.position.set(S2.x, 0.25, S2.z); A.scene.add(S2.castle); }
    const g = S2.castle; while (g.children.length) g.remove(g.children[0]);
    const add = (geo, x, y, z, m = SANDM.m) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; g.add(o); return o; };
    if (stage >= 1) add(new THREE.CylinderGeometry(0.26, 0.34, 0.16, 16), 0, 0.08, 0);
    if (stage >= 2) for (const [x, z] of [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]]) { add(new THREE.CylinderGeometry(0.07, 0.08, 0.16, 10), x, 0.24, z); add(new THREE.ConeGeometry(0.08, 0.1, 10), x, 0.37, z); }
    if (stage >= 3) { add(new THREE.CylinderGeometry(0.1, 0.11, 0.24, 12), 0, 0.28, 0); add(new THREE.CylinderGeometry(0.004, 0.004, 0.26, 4), 0, 0.53, 0, (R.K || A.world.kit).MAT.white);
      const fl = new THREE.Shape(); fl.moveTo(0, 0); fl.lineTo(0.1, -0.03); fl.lineTo(0, -0.06); const f = add(new THREE.ShapeGeometry(fl), 0.004, 0.65, 0, new THREE.MeshStandardMaterial({ color: 0xd0302a, side: THREE.DoubleSide })); void f; }
    g.visible = stage > 0;
  }
  A.registerSpot({
    id: 'maple.sand', map: 'maple', radius: 1.6, los: false,
    where: () => list('sand'),
    label: c => c.rec.stage >= 3 ? 'Knock the sandcastle down' : c.rec.stage ? 'Build the sandcastle up' : 'Build a sandcastle',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const S2 = c.rec, st = c.state; st.busy = true;
      if (S2.stage >= 3) {   // a kick: the kid in everyone
        c.face(S2.x, S2.z); const d = c.anim('Push', { up: true });
        c.later(() => { S2.stage = 0; castle(S2, 0); c.sound('r/squish', S2, { n: 6, gain: 0.4 }); c.think('KABOOM. Godzilla wins.', 2); st.busy = false; }, Math.min(0.5, d || 0.4));
        return;
      }
      const h = at2(c, 'crouch', 0.62, { onLeave: () => { st.busy = false; } });
      let t = 0; c.tick(dt => {   // scoop, pat, scoop, pat
        if (!h.on) return false; t += dt; const k = (t % 0.8) / 0.8, up = Math.sin(k * Math.PI) * 0.12;
        c.hands(1, P3(S2.x + 0.12, 0.3 + up, S2.z), { inT: 0.1, hold: 0.08, out: 0.25, curl: 0.5 }); c.hands(-1, P3(S2.x - 0.12, 0.3 + (0.12 - up), S2.z), { inT: 0.1, hold: 0.08, out: 0.25, curl: 0.5 });
        if (Math.abs(k - 0.5) < dt / 0.8) c.sound('r/squish', S2, { n: 6, gain: 0.12, rate: 1.4 });
        if (t > 2.6) { S2.stage++; castle(S2, S2.stage); st.busy = false; c.toast(['A sand mound', 'Four towers!', 'A flag on top — the castle\'s done'][S2.stage - 1], 'good', '🏰'); c.later(() => h.on && c.leave('code'), 0.3); return false; }
        return true;
      });
    },
    reset(I) { I.rec.stage = 0; I.state.busy = false; if (I.rec.castle) I.rec.castle.visible = false; },
  });

  // ================================================================ [push] THE AIM GLOW: whatever E would use glows softly, like items.js
  // Most of these things are merged into the town's geometry (nothing to light up), so each spot gets a stand-in handle:
  // core.js "glows" it by swapping an emissive copy into one invisible proxy mesh, and while it does, ONE soft warm shell
  // (a box / cylinder, up to 3 pieces, shared by every spot — no new lights, no per-spot meshes) is fitted round the thing.
  // The shapes are worked out once per spot (from its record, its collision box), then cached. Things that are real
  // moving meshes (the swings, the seesaw; the mowers and boards already had theirs) glow on their own meshes.
  const GLOW = { mat: null, base: null, proxy: null, shells: [], I: null, W: null, geo: null };   // [push]
  const gB = (x, y, z, sx, sy, sz, ry = 0) => ({ k: 'box', x, y, z, sx, sy, sz, ry });   // [push]
  const gC = (x, y, z, r, h) => ({ k: 'cyl', x, y, z, sx: r * 2, sy: h, sz: r * 2, ry: 0 });   // [push]
  const gQ = (q, y0 = q.y0 || 0, y1 = q.y1, pad = 0.05) => gB(q.x, (y0 + y1) / 2, q.z, q.hx * 2 + pad, y1 - y0 + pad, q.hz * 2 + pad, q.yaw || 0);   // [push] a collision box
  const nearBox = (x, z, r, ok) => { let best = null, bd = r; for (const q of (A.world && A.world.boxes) || []) { const d = Math.hypot(q.x - x, q.z - z); if (d < bd && ok(q)) { bd = d; best = q; } } return best; };   // [push] (once per spot, then cached)
  function glowParts(I) {   // [push] → [{k, x, y, z, sx, sy, sz, ry}] in world space, or null
    const r = I.rec, id = I.def.id, H = r.H, f0 = I.floorY || 0;
    switch (id) {
      case 'maple.hoop': { const h = r.h; if (!h || !h.H) return null; return [gB(h.board.x, 3.3, h.board.z, 0.08, 0.85, 1.2, h.H.yaw), gC(h.rim.x, 3.0, h.rim.z, 0.27, 0.06)]; }
      case 'maple.slide': { const s = R.slide; if (!s) return null; const z0 = s.z + 4.45;   // (the park's local z 0 → world; the ladder and platform, then the chute)
        return [gB(s.x, 0.99, z0 - 3.38, 1.34, 2.0, 2.0), gB(s.x, 0.52, z0 - 0.95, 0.66, 1.06, 2.95)]; }
      case 'maple.grill': { const g = r.g; return g ? [gB(g.x, 0.5, g.z, 0.68, 1.02, 0.68, g.yaw || 0)] : null; }
      case 'maple.garage': { const q = nearBox(I.x, I.z, 0.4, q => (q.y0 || 0) < 0.1 && q.y1 > 1.9 && Math.min(q.hx, q.hz) < 0.12); return q ? [gQ(q, 0, q.y1, 0.12)] : null; }
      case 'maple.hose': { const q = nearBox(I.x, I.z, 0.3, q => q.y1 < 1.1 && (q.y0 || 0) < 0.1); return q ? [gQ(q)] : [gB(I.x, 0.48, I.z, 0.45, 0.96, 0.62)]; }
      case 'maple.mail': { const M = r.M; return M ? [gB(M.x, 1.1, M.z, 0.34, 0.34, 0.56, M.yaw || 0)] : null; }
      case 'maple.piano': { const q = nearBox(I.x, I.z, 0.9, q => q.y1 > 1.1 && q.y1 < 1.4 && Math.max(q.hx, q.hz) > 0.6); return q ? [gQ(q)] : null; }
      case 'maple.tramp': { const T = r.T; return T ? [{ ...gC(T.x, (T.top || 0.96) + 0.02, T.z, (T.R || 1.55) + 0.18, 0.16), soft: 1 }] : null; }
      case 'maple.meter': { if (!H) return null; const [x, z] = HL(H, 6.16, 0.6); return [gB(x, 1.44, z, 0.18, 0.46, 0.34, H.yaw)]; }
      case 'maple.tap': { if (!H) return null; const [x, z] = HL(H, -6.24, 0.3); return [gB(x, 0.6, z, 0.18, 0.2, 0.18, H.yaw)]; }
      case 'maple.porch': { if (!H || !r.glass) return null; return [gB(r.glass.x, 1.94, r.glass.z, 0.22, 0.36, 0.22, H.yaw)]; }
      case 'maple.pot': { const q = r.b && r.b.boxes && r.b.boxes[0]; const b = q && (q.b || q); return b ? [gC(b.x, ((b.y0 || 0) + b.y1) / 2, b.z, b.hx + 0.04, b.y1 - (b.y0 || 0) + 0.05)] : null; }
      case 'maple.sign': { const q = r.b && r.b.boxes && r.b.boxes[0]; const b = q && (q.b || q); return b ? [gB(b.x, (0.42 + b.y1) / 2, b.z, b.hx * 2 + 0.08, b.y1 - 0.42 + 0.06, 0.12, b.yaw || 0)] : null; }
      case 'maple.crate': { const q = r.b && r.b.boxes && r.b.boxes[0]; const b = q && (q.b || q); return b ? [gQ(b)] : null; }
      case 'maple.line': { const b = r.box; return b ? [gB((b[0] + b[3]) / 2, (b[1] + b[4]) / 2, (b[2] + b[5]) / 2, b[3] - b[0] + 0.1, b[4] - b[1] + 0.1, b[5] - b[2] + 0.1)] : null; }
      case 'maple.bench': { const q = nearBox(I.x, I.z, 1.0, q => q.y1 > 0.8 && q.y1 < 1.0 && (q.y0 || 0) < 0.1); return q ? [gQ(q)] : null; }
      case 'maple.peg': { const g = r.g; if (!g || !g.RL) return null; const [x, z] = g.RL(2.7, -0.6); return [gB(x, 1.45, z, 0.08, 0.98, 1.68, g.yaw)]; }
      case 'maple.store': {
        const k = r.k, q = (k === 'ice' || k === 'news') ? nearBox(I.x, I.z, 0.9, q => q.y1 > 0.5 && q.y1 < 1.5 && (q.y0 || 0) < 0.1 && Math.max(q.hx, q.hz) < 1.2) : null;
        if (q) return [gQ(q)];
        if (k === 'grill') return [gB(I.x, 1.0, I.z, 0.62, 0.14, 0.86)];
        if (k === 'till') return [gB(I.x, 1.14, I.z, 0.44, 0.34, 0.4)];
        if (k === 'lotto') return [gB(I.x, 1.1, I.z, 0.42, 0.32, 0.26)];
        return [gB(I.x, 0.5, I.z + (k === 'news' ? 0.25 : 0.4), k === 'news' ? 0.5 : 1.1, 1.0, k === 'news' ? 0.45 : 0.75)];
      }
      case 'maple.gas': {
        if (r.k === 'pump' && r.pump) { const sd = Math.sign(I.z - r.pump[1]) || 1; return [gB(r.pump[0], 1.28, r.pump[1] + sd * 0.47, 0.52, 0.62, 0.1)]; }
        const q = nearBox(I.x, I.z, 0.9, q => q.y1 > 0.5 && q.y1 < 2.2 && (q.y0 || 0) < 0.1 && Math.max(q.hx, q.hz) < 1.3); return q ? [gQ(q)] : [gB(I.x, 0.5, I.z, 1.0, 1.0, 0.7)];
      }
      case 'maple.xwalk': return [gB(I.x, 1.08, I.z, 0.14, 0.22, 0.14, I.yaw)];
      case 'maple.pmeter': return [gB(I.x, 1.36, I.z + 0.1, 0.27, 0.42, 0.23)];
      case 'maple.hydrant': return [gC(r.hx ?? I.x, 0.44, r.hz ?? I.z, 0.22, 0.9)];
      case 'maple.manhole': return [gC(I.x, 0.035, I.z, 0.42, 0.06)];
      case 'maple.drain': { const main = Math.abs(Math.abs(I.z) - 3.9) < 0.05; return [gB(main ? I.x : Math.sign(I.x) * 3.92, 0.05, main ? Math.sign(I.z) * 3.92 : I.z, 1.0, 0.09, 0.5, main ? 0 : Math.PI / 2)]; }
      case 'maple.bus': { const B = A.world && A.world.busStop; return [gB(I.x, 2.5, I.z, 0.52, 0.52, 0.08, B ? B.yaw + Math.PI / 2 : 0), gC(I.x, 1.15, I.z, 0.06, 2.1)]; }
      case 'maple.copradio': { const C = r.C; if (!C) return null; const hx = (C.pf && C.pf.hx) || 0.9, lx = Math.cos(C.yaw), lz = -Math.sin(C.yaw); return [gB(C.x + lx * (hx - 0.05), 1.18, C.z + lz * (hx - 0.05), 0.14, 0.42, 1.1, C.yaw)]; }
      case 'maple.searchlight': return [gB(I.x, f0 + 1.7, I.z, 0.62, 0.55, 0.62, r.aim || 0)];
      case 'maple.sand': return [{ ...gB(-26, 0.14, -22, 3.3, 0.32, 3.3), soft: 1 }];
    }
    return null;
  }
  const MOVING = { 'maple.hoop': 0, 'maple.copradio': 1 };   // [push] (re-fitted every time: the cruiser can be driven off)
  function glowInit() {   // [push]
    if (!GLOW.mat) {
      GLOW.base = new THREE.MeshStandardMaterial({ transparent: true, opacity: 0, depthWrite: false });
      GLOW.proxy = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.01), GLOW.base); GLOW.proxy.visible = false;   // (never drawn: core.js swaps its material while I'm the one)
      GLOW.mat = new THREE.MeshStandardMaterial({ color: 0xfff2d8, emissive: 0xfff2d8, emissiveIntensity: 0.22, transparent: true, opacity: 0.16, depthWrite: false, roughness: 1 });   // (the same soft glow as items.js: one shader)
      GLOW.soft = GLOW.mat.clone(); GLOW.soft.opacity = 0.09;   // (big flat things: a lighter veil)
      GLOW.geo = { box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 20) };
    }
  }
  function glowShell(k) {   // [push]
    let m = GLOW.shells[k];
    if (!m) { m = new THREE.Mesh(GLOW.geo.box, GLOW.mat); m.name = 'mapleGlow'; m.renderOrder = 5; m.castShadow = m.receiveShadow = false; m.frustumCulled = false; m.visible = false; GLOW.shells[k] = m; }
    if (m.parent !== A.scene) A.scene.add(m);   // (a rebuilt scene)
    return m;
  }
  function glowFit(I) {   // [push] place the shared shells round I (true when there's something to show)
    glowInit();
    let parts = I.zaGlowParts;
    if (parts === undefined || MOVING[I.def.id]) { try { parts = glowParts(I); } catch (e) { parts = null; } I.zaGlowParts = parts; }
    if (!parts || !parts.length) return false;
    for (let k = 0; k < 3; k++) {
      const p = parts[k];
      if (!p) { if (GLOW.shells[k]) GLOW.shells[k].visible = false; continue; }
      const m = glowShell(k);
      m.geometry = GLOW.geo[p.k] || GLOW.geo.box; m.material = p.soft ? GLOW.soft : GLOW.mat; m.position.set(p.x, p.y, p.z); m.rotation.set(0, p.ry || 0, 0); m.scale.set(Math.max(0.02, p.sx), Math.max(0.02, p.sy), Math.max(0.02, p.sz)); m.userData.on = true;
    }
    GLOW.n = Math.min(3, parts.length); GLOW.I = I; return true;
  }
  function glowHandle(I) {   // [push] what core.js glows for this spot
    return { traverse(fn) { if (glowFit(I)) fn(GLOW.proxy); } };
  }
  function glowBind() {   // [push] once per map build: every Maple spot without its own mesh gets a handle
    const W = A.world; if (!W || GLOW.W === W) return;
    const L = A.find.spots().filter(I => I.def && typeof I.def.id === 'string' && I.def.id.startsWith('maple.')); if (!L.length) return;
    GLOW.W = W; for (const m of GLOW.shells) m.visible = false;
    // the shell's shader built now, while the map loads (one tiny draw under the ground), not on the first aim
    glowInit(); const m0 = glowShell(0); m0.geometry = GLOW.geo.box; m0.position.set(0, -40, 0); m0.scale.setScalar(0.01); GLOW.warm = 2;
    for (const I of L) {
      I.zaGlowParts = undefined;
      if (I.obj) continue;
      const own = I.def.id === 'maple.swing' ? I.rec.sw && I.rec.sw.obj : I.def.id === 'maple.seesaw' ? R.seesaw && R.seesaw.obj : null;
      I.obj = own || glowHandle(I);
    }
  }
  A.tick(() => {   // [push] bind, and show the shells only while core.js says this is the one
    try {
      if (A.map !== 'maple' || !A.world) { for (const m of GLOW.shells) m.visible = false; return true; }
      glowBind();
      if (!GLOW.proxy) return true;
      const on = GLOW.proxy.material !== GLOW.base && A.G && A.G.state === 'play';
      if (GLOW.warm > 0 && !on) { GLOW.warm--; GLOW.shells[0].visible = true; return true; }
      for (let k = 0; k < GLOW.shells.length; k++) { const m = GLOW.shells[k]; m.visible = on && k < GLOW.n; }
      if (on) { const w = Math.sin(performance.now() / 300); GLOW.mat.opacity = 0.15 + w * 0.03; GLOW.soft.opacity = 0.085 + w * 0.02; }
    } catch (e) { console.error('[act] maple glow', e); }
    return true;
  });

  // ================================================================ every frame: the ball, the swings, the seesaw, the grills, doors, mowers, hoses, mail, boards
  let runId = null;
  A.tick(dt => {
    try {
      if (!A.world || A.map !== 'maple') return true;
      ready();
      if (A.G.runId !== runId) { runId = A.G.runId; if (MOWING) MOWING = null; if (SK) SK = null; HOSE.on = null; if (HOSE.loop) { HOSE.loop.stop(0.1); HOSE.loop = null; } if (HOSE.line) HOSE.line.visible = false; for (const M of R.mowers) stopMower(M); }
      ballStep(dt); swingStep(dt); seesawStep(dt); grillStep(dt); garageStep(dt); mowerStep(dt); hoseStep(dt); mailStep(dt); skateStep(dt); trampStep(dt); hydStep(dt); lightStep(dt);   // [all]
      if (!HOOP.c || !(ACT() && ACT().posed() === 'stand')) { if (HOOP.c && !(ACT() && ACT().pose)) HOOP.c = null; if (HOOP.meterEl && HOOP.meterEl.style.display !== 'none' && !HOOP.c) meter(false); }
    } catch (e) { console.error('[act] maple tick', e); }
    return true;
  });

  // ================================================================ styles
  function css() {
    if (document.getElementById('mpCss')) return;
    const st = document.createElement('style'); st.id = 'mpCss';
    st.textContent = `
#mpMeter { position: fixed; left: 50%; bottom: max(30vh, calc(env(safe-area-inset-bottom) + 150px)); transform: translateX(-50%); z-index: 8; width: min(300px, calc(100vw - 40px)); pointer-events: none; font-family: Oswald, system-ui, sans-serif; color: #f1e6cf; text-align: center; text-shadow: 0 1px 3px #000; }
#mpMeter .tt { font-size: 14px; letter-spacing: .06em; margin-bottom: 4px; }
#mpMeter .bar { position: relative; height: 14px; border-radius: 7px; background: rgba(10,10,9,.65); border: 1px solid rgba(255,210,122,.55); overflow: hidden; }
#mpMeter .sw { position: absolute; left: 42.5%; width: 15%; top: 0; bottom: 0; background: rgba(120,220,110,.55); }
#mpMeter b { position: absolute; top: -2px; bottom: -2px; width: 4px; margin-left: -2px; background: #ffd27a; box-shadow: 0 0 6px #ffd27a; }
.mpLetter { max-width: 420px; padding: 14px 16px; background: #f4efe2; color: #2a241a; border-radius: 4px; font: 16px/1.45 Georgia, serif; box-shadow: 0 2px 10px rgba(0,0,0,.4); overflow-wrap: anywhere; }
.mpKeys { position: relative; display: flex; height: min(150px, 32vh); width: 100%; max-width: 480px; user-select: none; -webkit-user-select: none; touch-action: none; }
.mpKeys .wk { flex: 1; margin: 0 1px; background: linear-gradient(#fffdf6, #e8e2d2); border: 1px solid #6b6455; border-radius: 0 0 6px 6px; display: flex; align-items: flex-end; justify-content: center; padding-bottom: 6px; color: #6b6455; font: 600 12px Oswald, sans-serif; cursor: pointer; min-width: 0; }
.mpKeys .bk { flex: 0 0 0; width: 0; position: relative; z-index: 2; padding: 0; border: 0; background: none; cursor: pointer; }
.mpKeys .bk::before { content: ''; position: absolute; left: min(-14px, -3.2vw); width: min(28px, 6.4vw); height: min(92px, 20vh); top: 0; background: linear-gradient(#2a2622, #0c0b0a); border-radius: 0 0 4px 4px; box-shadow: 0 2px 3px rgba(0,0,0,.5); }
.mpKeys .bk span { position: absolute; left: -8px; top: min(70px, 15vh); color: #ccc; font: 600 11px Oswald, sans-serif; z-index: 3; }
.mpKeys .wk.on { background: #ffd27a; } .mpKeys .bk.on::before { background: #8a6a2a; }
.mpRow { display: flex; flex-wrap: wrap; gap: 8px; justify-content: center; }
`;
    document.head.appendChild(st);
  }
}
