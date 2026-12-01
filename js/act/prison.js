// js/act/prison.js — BLACKWATER PRISON (28–35) [act]
//   28 the weight pile: bench press (6 benches), pull-ups, dumbbell curls — tap-to-lift on the real body, a "Pumped"
//      boost, a full workout counts toward an achievement (if achieve.js has one)
//   29 the basketball court: a live ball you dribble, shoot (rise, release on the meter), rebound; 1-on-1 vs an inmate
//   30 the handball wall: serve and keep the rally going
//   31 the chow line: take a tray, carry it in both hands, sit at a mess table and eat
//   32 the laundry: search the machines, run them (loud: a lure)
//   33 the tower searchlights: work the light from the cab, it follows where you look
//   34 the PA in Control: announce to the yard / a block / the dining hall (the dead come to the speakers)
//   35 the cell door panel in Control: rack the block and segregation doors open or shut
// Everything here is local (multiplayer: other players see doors move through MP.door, nothing else).
import * as THREE from 'three';
import { aimBone, addTurn } from '../soldier.js';
import ACH from '../achieve.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0), DOWN = V(0, -1, 0);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const lerp = (a, b, t) => a + (b - a) * t;
const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
const wrapPi = a => Math.atan2(Math.sin(a), Math.cos(a));
const rnd = (a, b) => a + Math.random() * (b - a);
const pick = L => L[Math.floor(Math.random() * L.length)];
// local frame of a thing at (x, z) turned by yaw (the map kit's convention): local x → (cos, −sin), local z → (sin, cos)
const frame = (x, z, yaw) => { const c = Math.cos(yaw), s = Math.sin(yaw); return (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c]; };
const axesOf = yaw => ({ X: V(Math.cos(yaw), 0, -Math.sin(yaw)), Z: V(Math.sin(yaw), 0, Math.cos(yaw)) });
const fwOf = yaw => V(Math.sin(yaw), 0, Math.cos(yaw));
const leftOf = yaw => V(Math.cos(yaw), 0, -Math.sin(yaw));
const yawTo = (fx, fz, tx, tz) => Math.atan2(tx - fx, tz - fz);
const ach = id => { try { if (ACH && ACH.unlock) ACH.unlock(id); } catch { } };   // (only does something if achieve.js lists it)

// ---------------------------------------------------------------- the plan (prison.js coordinates)
const COURT = { x0: -33, z0: 11, x1: -3, z1: 29 };
const HOOPS = [1, -1].map(e => { const hx = -18 + e * 13.4; return { e, rim: V(hx - e * 0.3, 3.05, 20), boardX: hx, poleX: hx + e * 1.2, three: 6.75 }; });
const CART = { x: -12.5, z: 9.2 };
const PULL = { x: 22.3, z: 22.71, y: 2.43 };
const HANDBALL = { x: 20, z: 38.7, wallZ: 42, x0: 14.4, x1: 25.6 };
const LAUNDRY = { washers: Array.from({ length: 8 }, (_, i) => ({ x: -71.5 + i * 2.6, z: -89, yaw: 0 })), dryers: Array.from({ length: 6 }, (_, i) => ({ x: -65.6 + i * 2.2, z: -67, yaw: Math.PI, dryer: true })) };
const CHOW = { x: -26.5, z: -81.0, y: 0.95 };
const CONTROL = { pa: { x: 19.75, z: 80.0 }, cells: { x: 19.75, z: 87.4 } };
const TOWERS = [[-94, -94, -1, -1, 1], [0, -94.5, 0, -1, 2], [94, -94, 1, -1, 3], [94, 94, 1, 1, 4], [-94, 94, -1, 1, 5]].map(([tx, tz, sx, sz, n]) => ({ tx, tz, n, yaw: Math.atan2(-sx, -sz) }));
const TOWER_Y = 8.6;
const MESS = [];   // mess tables: [x, z, yaw]
for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) MESS.push([-37 + i * 6, -77.5 + j * 2.9, 0]);
for (const cx of [-70, 70]) for (const lx of [-4.2, 4.2]) for (const lz of [-19, -13, -7, 7, 13, 19]) MESS.push([cx + lx, -5 + lz, Math.PI / 2]);
// PA horns: [x, y, z, the way the horn points] — on two of the yard's floodlight masts and the handball wall, under the
// cell houses' roofs, in the dining hall
const SPEAKERS = { yard: [[-43, 8.5, 2.5, Math.atan2(43, 30.5)], [43, 8.5, 60.5, Math.atan2(-43, -27.5)], [20, 4.1, 41.86, Math.PI]], blockA: [[-70, 6.6, -18, Math.PI], [-70, 6.6, 12, 0]], blockB: [[70, 6.6, -18, Math.PI], [70, 6.6, 12, 0]], dining: [[-22, 4.0, -73.2, Math.PI]] };
const ZONES = [['yard', 'The yard'], ['blockA', 'A Block'], ['blockB', 'B Block'], ['dining', 'The dining hall']];
const DOOR_GROUPS = [
  { id: 'A', name: 'A Block', f: D => D.x > -84.5 && D.x < -55.5 && D.z > -45.5 && D.z < 35.5 },
  { id: 'B', name: 'B Block', f: D => D.x > 55.5 && D.x < 84.5 && D.z > -45.5 && D.z < 35.5 },
  { id: 'S', name: 'Segregation', f: D => D.x > -13.5 && D.x < 13.5 && D.z > -50.5 && D.z < -37.5 },
];

// ---------------------------------------------------------------- module state (one map at a time)
let A = null, M = null, BUILD = 0;   // M: this build's meshes and state

export default function setup(api) {
  A = api;
  A.registerPose('prisonBench', BENCH_POSE);
  A.onBuild('prison', K => { try { build(K); } catch (e) { console.error('[act] prison build', e); } });
  try { window.ZA_PRISON = () => M; } catch { }   // (tests)
  registerWeights(); registerCourt(); registerHandball(); registerChow(); registerLaundry(); registerTowers(); registerControl();
  A.onBuild('prison', K => { try { buildAll(K); } catch (e) { console.error('[act] prison all build', e); } });   // [all] 36: everything else
  registerAll();   // [all]
}

// ================================================================ BUILD: the live things (instanced, few draw calls)
function build(K) {
  const W = K.W, MAT = K.MAT, token = ++BUILD;
  M = { W, K, token, level: K.level, runId: null, hud: null };
  const g = {
    rod: new THREE.CylinderGeometry(1, 1, 1, 10).translate(0, 0.5, 0),
    disc: new THREE.CylinderGeometry(1, 1, 1, 18).rotateZ(Math.PI / 2),
    sphere: new THREE.SphereGeometry(1, 20, 14),
  };
  M.g = g;
  // ---- 28: the iron. Bench bars (6) + dumbbell handles (10 on the rack); plates (6×4) + dumbbell heads (10×2)
  const iron = W.actIron;
  if (iron) {
    M.benches = iron.benches.map(([x, z, yaw], i) => ({ i, x, z, yaw, lb: [95, 135, 135, 185, 225, 275][i] }));
    M.bells = iron.bells.map(([x, y, z], i) => ({ i, home: V(x, y, z - 0.25), pos: V(x, y, z - 0.25), axis: V(1, 0, 0), lb: [15, 15, 20, 20, 25, 25, 35, 35, 45, 45][i] }));
    M.rods = new THREE.InstancedMesh(g.rod, MAT.chrome, M.benches.length + M.bells.length);
    M.plates = new THREE.InstancedMesh(g.disc, MAT.pIron, M.benches.length * 4 + M.bells.length * 2);
    for (const m of [M.rods, M.plates]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); K.level.add(m); }
    for (const B of M.benches) { const P = frame(B.x, B.z, B.yaw); const [rx, rz] = P(-0.45, 0); B.rack = V(rx, 1.02, rz); B.bar = B.rack.clone(); B.axis = axesOf(B.yaw).Z; setBenchBar(B); }
    for (const D of M.bells) setBell(D);
    M.rods.instanceMatrix.needsUpdate = M.plates.instanceMatrix.needsUpdate = true;
  }
  // ---- 29: the basketball (a real pebbled ball texture), the ball cart by the court, the rack's spare balls
  M.ballMat = new THREE.MeshStandardMaterial({ map: ballTexture(), roughness: 0.78, metalness: 0 });
  M.ball = { r: 0.12, pos: V(CART.x, 1.02, CART.z), vel: V(), held: false, rest: true, mesh: new THREE.Mesh(g.sphere, M.ballMat), home: V(CART.x, 1.02, CART.z), bounceT: 0, spin: V() };
  M.ball.mesh.scale.setScalar(M.ball.r); M.ball.mesh.castShadow = true; K.level.add(M.ball.mesh);
  { // the ball cart: a steel frame on casters, three spare balls (not live — the live one sits on top)
    const cx = CART.x, cz = CART.z, hx = 0.42, hz = 0.3;
    for (const [px, pz] of [[cx - hx, cz - hz], [cx + hx, cz - hz], [cx - hx, cz + hz], [cx + hx, cz + hz]]) { K.box(px, 0.1, pz, 0.015, 0.9, 0.015, 0, 'chrome'); K.xadd(g.sphere, MAT.black, K.mat4(px, 0.05, pz, 0, 0.05, 0.05, 0.05), false); }
    for (const y of [0.3, 0.88]) { K.box(cx, y, cz - hz, hx, y + 0.02, 0.012, 0, 'chrome'); K.box(cx, y, cz + hz, hx, y + 0.02, 0.012, 0, 'chrome'); K.box(cx - hx, y, cz, 0.012, y + 0.02, hz, 0, 'chrome'); K.box(cx + hx, y, cz, 0.012, y + 0.02, hz, 0, 'chrome'); }
    for (let k = -2; k <= 2; k++) K.box(cx + k * 0.17, 0.3, cz, 0.006, 0.88, 0.006, 0, 'chrome');
    K.box(cx, 0.3, cz, hx, 0.315, hz, 0, 'darkMetal');
    for (const [bx, bz] of [[-0.22, -0.12], [0.03, 0.1], [0.26, -0.08]]) K.xadd(g.sphere, M.ballMat, K.mat4(cx + bx, 0.44, cz + bz, bx * 4, 0.12, 0.12, 0.12));
    K.solid(cx, cz, hx + 0.02, hz + 0.02, 0, 0.9, 'metal', 0, { vault: true });
    M.ball.home.set(cx + 0.02, 0.9 + 0.12, cz); M.ball.pos.copy(M.ball.home);
  }
  M.court = { makes: 0, tries: 0, streak: 0, best: 0 };
  // ---- 30: the handball (a small blue rubber ball)
  M.hball = { r: 0.036, pos: V(HANDBALL.x + 1.2, 0.036, HANDBALL.wallZ - 0.4), vel: V(), held: false, rest: true, mesh: new THREE.Mesh(g.sphere, new THREE.MeshStandardMaterial({ color: 0x1f56d6, roughness: 0.55 })), bounceT: 0, spin: V() };
  M.hball.mesh.scale.setScalar(M.hball.r); M.hball.mesh.castShadow = true; K.level.add(M.hball.mesh); M.hball.mesh.position.copy(M.hball.pos);
  M.hand = { best: 0 };
  // ---- 31: a compartment tray (one, reused), steaming chow on it
  M.tray = makeTray(); M.tray.visible = false; K.level.add(M.tray);
  // ---- 32: the washers' drums (clothes behind the glass, they turn when it runs) + a lamp on every machine's panel
  M.machines = [...LAUNDRY.washers, ...LAUNDRY.dryers].map((m, i) => ({ ...m, i, searched: false, run: 0, snd: null }));
  {
    const drumMat = new THREE.MeshStandardMaterial({ map: clothesTexture(), roughness: 0.9 });
    M.drums = new THREE.InstancedMesh(new THREE.CircleGeometry(0.22, 20), drumMat, LAUNDRY.washers.length);
    M.lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 0.012), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), M.machines.length);
    M.machines.forEach((m, i) => {
      const P = frame(m.x, m.z, m.yaw);
      if (!m.dryer) { const [dx, dz] = P(0, 0.53); m.drumAt = V(dx, 0.76, dz); m.ang = Math.random() * 6; setDrum(m); }
      const [lx, lz] = P(0.38, 0.505); M.lamps.setMatrixAt(i, new THREE.Matrix4().compose(V(lx, 1.33, lz), new THREE.Quaternion().setFromAxisAngle(UP, m.yaw), V(1, 1, 1)));
      M.lamps.setColorAt(i, new THREE.Color(0x2a1a12));
    });
    for (const m of [M.drums, M.lamps]) { m.frustumCulled = false; K.level.add(m); }
  }
  // ---- 33: one searchlight beam + its pool on the ground (shown on the tower you're working)
  {
    // the shaft of light in the air: brightest at the lamp, soft at its edges (seen side-on it's a haze, not a wedge)
    const beamMat = new THREE.ShaderMaterial({ uniforms: { k: { value: 0.1 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
      vertexShader: 'varying float vY; varying float vE; void main(){ vY = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vec3 n = normalize(normalMatrix * normal); vE = abs(dot(n, normalize(-mv.xyz))); gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'uniform float k; varying float vY; varying float vE; void main(){ float a = k * pow(vE, 2.2) * (0.25 + 0.75 * vY * vY); gl_FragColor = vec4(vec3(0.85, 0.9, 1.0) * a, 1.0); }' });
    beamMat.opacity = 1;
    M.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 1, 1, 24, 1, true).translate(0, -0.5, 0), beamMat); M.beam.visible = false; M.beam.renderOrder = 6; M.beam.frustumCulled = false; K.level.add(M.beam);
    const pm = new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xdfe9ff, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    M.pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), pm); M.pool.visible = false; M.pool.renderOrder = 2; K.level.add(M.pool);
  }
  // ---- 34 / 35: Control — a gooseneck PA microphone and the cell-door panel on the consoles; PA horns round the compound
  {
    const { x: ax, z: az } = CONTROL.pa;
    K.xadd(g.rod, MAT.black, K.mat4(ax + 0.32, 1.0, az, 0, 0.07, 0.025, 0.07));                                   // the base
    K.wbeam([ax + 0.32, 1.02, az], [ax + 0.26, 1.28, az], 0.012, 0.012, MAT.chrome);                              // the gooseneck
    K.wbeam([ax + 0.26, 1.28, az], [ax + 0.12, 1.34, az], 0.012, 0.012, MAT.chrome);
    K.xadd(g.sphere, MAT.black, K.mat4(ax + 0.09, 1.345, az, 0, 0.035, 0.03, 0.03));                              // the mic head
    K.box(ax + 0.4, 1.0, az + 0.2, 0.06, 1.03, 0.05, 0, 'redPaint');                                               // the talk button
    const panelMat = K.std({ map: panelTexture(K), roughness: 0.45, metalness: 0.2, emissive: 0xffffff, emissiveMap: null, emissiveIntensity: 0 });
    panelMat.emissiveMap = panelMat.map; panelMat.emissiveIntensity = 0.35;
    const { x: px, z: pz } = CONTROL.cells;
    K.box(px + 0.42, 1.0, pz, 0.36, 1.06, 0.55, 0, 'darkMetal');
    K.xadd(new THREE.PlaneGeometry(1, 1), panelMat, K.mat4(px + 0.42, 1.065, pz, -Math.PI / 2, 0.68, 1.06, 1, -Math.PI / 2, 0));
    const hornM = MAT.alu || MAT.metal, horn = new THREE.CylinderGeometry(0.17, 0.05, 0.32, 14, 1, true).rotateX(Math.PI / 2), drv = new THREE.CylinderGeometry(0.07, 0.07, 0.14, 10).rotateX(Math.PI / 2);
    for (const list of Object.values(SPEAKERS)) for (const [sx, sy, sz, y2] of list) {
      const f = fwOf(y2), mast = Math.abs(sx) === 43, o = mast ? 0.34 : 0.2;
      if (mast) K.box(sx + f.x * 0.2, sy - 0.08, sz + f.z * 0.2, 0.05, sy + 0.08, 0.05, y2, 'darkMetal');   // the bracket off the mast
      K.xadd(horn, hornM, K.mat4(sx + f.x * o, sy, sz + f.z * o, y2, 1, 1, 1, -0.25, 0));
      K.xadd(drv, MAT.darkMetal, K.mat4(sx + f.x * (o - 0.18), sy + 0.03, sz + f.z * (o - 0.18), y2, 1, 1, 1, -0.25, 0));
    }
  }
  // ---- the yard's aluminium bleachers: a seat every 1.6 m on each of the four rows (common.js sits you down on them;
  // your feet rest on the row below)
  if (W.furnRec && !(W.furn || []).some(r => r.kind === 'bleacher')) for (let i = 0; i < 4; i++) for (let x = -29; x <= -9.1; x += 1.6) {
    const top = 0.45 + i * 0.42, fy = i ? top - 0.42 : 0;
    if (i === 0 && Math.abs(x - -18) < 1.3) continue;   // (clear of the 1-on-1 spot in front)
    W.furnRec('bleacher', x, 34 + i * 0.75 - 0.1, top - fy, Math.PI, { floorY: fy, name: 'the bleachers' });
  }
  M.speakers = SPEAKERS;
  M.cells = {};
  M.chow = { t: -1e9 };
  // one clock for all of it (stops when the map is rebuilt)
  A.tick(dt => { if (token !== BUILD) return false; if (A.map === 'prison' && A.G && A.P) { try { master(dt); } catch (e) { console.error('[act] prison', e); } } return true; });
}

// ---------------------------------------------------------------- instanced iron
const mt = new THREE.Matrix4(), qt = new THREE.Quaternion(), st = V(), pt = V(), XA = V(1, 0, 0);
function setBenchBar(B) {
  const ax = B.axis, i = B.i;
  qt.setFromUnitVectors(UP, ax); pt.copy(B.bar).addScaledVector(ax, -1.0);
  M.rods.setMatrixAt(i, mt.compose(pt, qt, st.set(0.015, 2.0, 0.015)));
  qt.setFromUnitVectors(XA, ax);
  let k = 0;
  for (const lz of [-0.82, 0.82]) for (const n of [0, 1]) { pt.copy(B.bar).addScaledVector(ax, lz + Math.sign(lz) * n * 0.05); const r = 0.22 - n * 0.04; M.plates.setMatrixAt(i * 4 + k++, mt.compose(pt, qt, st.set(0.025, r, r))); }
}
function setBell(D) {
  const i = M.benches.length + D.i, ax = D.axis;
  qt.setFromUnitVectors(UP, ax); pt.copy(D.pos).addScaledVector(ax, -0.15);
  M.rods.setMatrixAt(i, mt.compose(pt, qt, st.set(0.018, 0.3, 0.018)));
  qt.setFromUnitVectors(XA, ax);
  const big = 0.07 + D.lb / 45 * 0.035;
  for (const [k, e] of [[0, -0.17], [1, 0.17]]) { pt.copy(D.pos).addScaledVector(ax, e); M.plates.setMatrixAt(M.benches.length * 4 + D.i * 2 + k, mt.compose(pt, qt, st.set(0.05, big, big))); }
}
function setDrum(m) { M.drums.setMatrixAt(m.i, mt.compose(m.drumAt, qt.setFromEuler(new THREE.Euler(0, m.yaw, m.ang, 'YXZ')), st.set(1, 1, 1))); M.drums.instanceMatrix.needsUpdate = true; }

// ---------------------------------------------------------------- textures (drawn once)
function cv(w, h, fn) { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
function ballTexture() {
  return cv(512, 256, (g, w, h) => {
    g.fillStyle = '#c55a1e'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 9000; i++) { const x = Math.random() * w, y = Math.random() * h; g.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.14)' : 'rgba(255,190,140,0.12)'; g.fillRect(x, y, 2, 2); }   // the pebble grain
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(0,0,0,0.25)'); gr.addColorStop(0.5, 'rgba(0,0,0,0)'); gr.addColorStop(1, 'rgba(0,0,0,0.25)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.strokeStyle = '#1a0e08'; g.lineWidth = 5;
    g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2); g.stroke();                                    // the equator
    for (const x of [w * 0.25, w * 0.75]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }   // two meridians
    for (const c0 of [0, w / 2]) { g.beginPath(); for (let y = 0; y <= h; y += 4) { const x = c0 + Math.cos((y / h) * Math.PI * 2) * w * 0.11 * Math.sin((y / h) * Math.PI); y ? g.lineTo((x + w) % w, y) : g.moveTo(x, y); } g.stroke(); }
    g.fillStyle = 'rgba(20,10,5,0.6)'; g.font = 'bold 22px Oswald, sans-serif'; g.fillText('BLACKWATER  D.O.C.', w * 0.32, h * 0.43);   // stencilled: state property
  });
}
function clothesTexture() {
  return cv(128, 128, (g, w, h) => {
    g.fillStyle = '#2a2a2c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) { g.fillStyle = pick(['#d4621c', '#e07a2c', '#e8e4da', '#c9c2b4', '#b4561a', '#56606a']); g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 10 + Math.random() * 22, 6 + Math.random() * 12, Math.random() * 3, 0, Math.PI * 2); g.fill(); }
    const r = g.createRadialGradient(64, 64, 20, 64, 64, 64); r.addColorStop(0, 'rgba(0,0,0,0)'); r.addColorStop(1, 'rgba(0,0,0,0.65)'); g.fillStyle = r; g.fillRect(0, 0, w, h);
  });
}
function glowTexture() {
  const t = cv(128, 128, (g) => { const r = g.createRadialGradient(64, 64, 0, 64, 64, 64); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.55, 'rgba(255,255,255,0.55)'); r.addColorStop(0.85, 'rgba(255,255,255,0.12)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  t.colorSpace = THREE.NoColorSpace; return t;
}
function panelTexture() {
  return cv(512, 340, (g, w, h) => {
    g.fillStyle = '#2b3036'; g.fillRect(0, 0, w, h); g.strokeStyle = '#5a636c'; g.lineWidth = 4; g.strokeRect(6, 6, w - 12, h - 12);
    g.fillStyle = '#d8dde2'; g.font = 'bold 30px Oswald, sans-serif'; g.fillText('CELL DOOR CONTROL', 24, 46);
    g.font = '18px Oswald, sans-serif'; g.fillStyle = '#9aa4ad'; g.fillText('BLACKWATER S.P.  ·  CONTROL 1', 300, 44);
    const rows = ['A BLOCK', 'B BLOCK', 'SEG UNIT'];
    rows.forEach((r, i) => {
      const y = 98 + i * 78; g.fillStyle = '#d8dde2'; g.font = 'bold 24px Oswald, sans-serif'; g.fillText(r, 24, y + 8);
      for (let k = 0; k < 8; k++) { g.fillStyle = k % 3 === 0 ? '#ff4030' : '#38d860'; g.beginPath(); g.arc(160 + k * 26, y, 8, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#111'; g.fillRect(380, y - 18, 46, 36); g.fillStyle = '#c8ccd0'; g.fillRect(392, y - 14, 22, 18);   // the toggle
      g.fillStyle = '#ffd200'; g.fillRect(440, y - 18, 50, 36); g.fillStyle = '#111'; g.font = 'bold 14px Oswald, sans-serif'; g.fillText('RACK', 448, y + 5);
    });
    g.fillStyle = '#b02018'; g.beginPath(); g.arc(w - 50, h - 40, 22, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.font = 'bold 11px sans-serif'; g.fillText('ALL', w - 60, h - 36);
  });
}
function makeTray() {
  const T = new THREE.Group();
  const steel = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.35, metalness: 0.8 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.022, 0.34), steel); T.add(base);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.03, 0.012), steel); for (const z of [-0.165, 0.165]) { const r = rim.clone(); r.position.set(0, 0.012, z); T.add(r); }
  const food = (col, w, d, x, z, h = 0.03) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: col, roughness: 0.85 })); m.scale.set(w, h, d); m.position.set(x, 0.011, z); T.add(m); return m; };
  T.userData.food = [food(0x7a3a1c, 0.12, 0.1, -0.08, 0.04, 0.035), food(0xd9a63a, 0.07, 0.06, 0.13, 0.07), food(0xf0a040, 0.06, 0.05, 0.13, -0.08, 0.025), food(0x6a8a3a, 0.08, 0.05, -0.1, -0.1, 0.02)];
  const spork = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.006, 0.02), new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.6 })); spork.position.set(0.04, 0.016, -0.02); spork.rotation.y = 0.4; T.add(spork);
  T.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return T;
}

// ---------------------------------------------------------------- a small HUD (reps, a meter, the score)
function hud(html, meter = null, col = '#8fe08a') {
  if (!M) return;
  if (!M.hud) {
    let el = document.getElementById('prHud');
    if (!el) {
      el = document.createElement('div'); el.id = 'prHud';
      const st = document.createElement('style'); st.textContent = `#prHud{position:fixed;left:50%;top:calc(env(safe-area-inset-top) + 74px);transform:translateX(-50%);z-index:8;pointer-events:none;min-width:min(240px,calc(100vw - 32px));max-width:calc(100vw - 32px);box-sizing:border-box;padding:7px 12px 9px;background:rgba(10,10,9,.62);border:1px solid rgba(255,210,122,.45);border-radius:7px;color:#f1e6cf;font:14px/1.3 Oswald,system-ui,sans-serif;text-align:center;overflow-wrap:anywhere}#prHud b{color:#ffd27a;font-weight:600}#prHud .m{position:relative;height:9px;margin-top:6px;background:rgba(255,255,255,.12);border-radius:5px;overflow:hidden}#prHud .m i{position:absolute;left:0;top:0;bottom:0;border-radius:5px}#prHud .m em{position:absolute;top:-2px;bottom:-2px;width:3px;background:#fff;border-radius:2px}#prHud .z{position:absolute;top:0;bottom:0;background:rgba(143,224,138,.35)}`;
      document.head.appendChild(st); document.body.appendChild(el);
    }
    M.hud = el;
  }
  const el = M.hud;
  if (html == null) { el.style.display = 'none'; el._h = null; return; }
  let mh = '';
  if (meter) mh = meter.zone ? `<div class="m"><span class="z" style="left:${meter.zone[0] * 100}%;width:${(meter.zone[1] - meter.zone[0]) * 100}%"></span><em style="left:calc(${(meter.v * 100).toFixed(1)}% - 1px)"></em></div>` : `<div class="m"><i style="width:${(clamp(meter.v, 0, 1) * 100).toFixed(1)}%;background:${col}"></i></div>`;
  const h = html + mh;
  if (el._h !== h) { el.innerHTML = h; el._h = h; }
  el.style.display = A.G && A.G.state === 'play' ? '' : 'none';
}
const tapWord = () => A.touch ? 'tap USE' : 'tap E';

// ================================================================ THE CLOCK (every frame, prison only)
function master(dt) {
  const G = A.G, Pl = A.P;
  if (G.runId !== M.runId) { M.runId = G.runId; resetAll(); }
  stepLift(dt);
  stepBall(dt);
  stepHandball(dt);
  stepTray(dt);
  stepLaundry(dt);
  stepSearch(dt);
  if (!M.hudOwner && M.hud && M.hud.style.display !== 'none') hud(null);
  M.hudOwner = null;
  if (!Pl.alive) { dropBall(); dropTray(true); }
}
function resetAll() {
  if (!M) return;
  if (M.benches) { for (const B of M.benches) { B.bar.copy(B.rack); setBenchBar(B); } for (const D of M.bells) { D.pos.copy(D.home); D.axis.set(1, 0, 0); setBell(D); } M.rods.instanceMatrix.needsUpdate = M.plates.instanceMatrix.needsUpdate = true; }
  M.lift = null; M.workout = { bench: false, pull: false, curl: false, done: false };
  const b = M.ball; b.held = false; b.shot = null; b.pos.copy(b.home); b.vel.set(0, 0, 0); b.rest = true; b.mesh.position.copy(b.pos);
  M.hb = null; M.hball.pos.set(HANDBALL.x + 1.2, 0.036, HANDBALL.wallZ - 0.4); M.hball.vel.set(0, 0, 0); M.hball.rest = true; M.hball.mesh.position.copy(M.hball.pos);
  M.tray.visible = false; M.carry = null; M.chow.t = -1e9;
  for (const m of M.machines) { m.searched = false; stopMachine(m, true); }
  M.search = null; hideBeam();
  M.court.makes = M.court.tries = M.court.streak = 0;
}

// ================================================================ 28 · THE WEIGHT PILE
// one engine for all three lifts: each tap pushes (a little less with every rep, more when you're rested or pumped),
// gravity pulls it back; at the top it counts, then it comes down under control.
function makeLift(o) { return { p: 0, v: 0, ph: o.start || 'push', t: 0, reps: 0, last: 0, hold: 0, g: 1.6, downT: o.downT || 0.9, ...o }; }
function liftTap(L) {
  const now = performance.now(); if (now - L.last < 85) return false; L.last = now;
  if (L.ph !== 'push') return false;
  const G = A.G, stam = clamp((G.stam ?? 100) / 100, 0, 1);
  const str = window.ZA_ACT && window.ZA_ACT.mul ? window.ZA_ACT.mul('strength') : 1;
  const k = L.add * Math.pow(135 / (L.eff || L.lb), 0.85) * (0.55 + 0.45 * stam) * (1 - Math.min(0.35, L.reps * 0.025)) * Math.pow(str, 0.7);
  L.v = Math.min(1.25, Math.max(L.v, 0) + k);
  G.stam = Math.max(0, (G.stam ?? 100) - L.cost);
  L.strain = 1;
  return true;
}
function liftStep(L, dt) {
  L.t += dt; L.strain = Math.max(0, (L.strain || 0) - dt * 2.5);
  if (L.ph === 'down') { L.p = Math.max(0, L.p - dt / L.downT); if (L.p <= 0) { L.ph = 'push'; L.t = 0; L.v = 0; } return; }
  if (L.ph === 'top') { L.hold -= dt; if (L.hold <= 0) L.ph = 'down'; return; }
  if (L.ph !== 'push') return;
  L.v = Math.max(-0.8, L.v - L.g * dt); L.p += L.v * dt;
  if (L.p <= 0) { L.p = 0; L.v = 0; }
  if (L.p >= 1) { L.p = 1; L.v = 0; L.reps++; L.ph = 'top'; L.hold = 0.22; L.t = 0; if (L.onRep) L.onRep(L.reps); }
}
function stepLift(dt) {
  const L = M.lift; if (!L) return;
  if (!L.h || !L.h.on) { if (L.end) L.end(); M.lift = null; return; }
  if (L.h.phase !== 'out' && L.h.w > 0.85 && !L.failed) liftStep(L, dt);
  if (L.frame) L.frame(dt);
  if (L.h.phase !== 'out') {
    M.hudOwner = 'lift';
    const failing = L.ph === 'push' && L.t > 4 && L.p < 0.4;
    hud(`<b>${L.title}</b> · ${L.lb} lb · reps <b>${L.reps}</b>/${L.goal}<br>${L.failed ? 'Racked it.' : L.ph === 'unrack' ? (A.touch ? 'USE' : 'E') + ' to unrack the bar' : L.ph === 'pick' ? 'picking them up…' : L.ph === 'lift' ? 'lift off…' : L.ph === 'push' ? (failing ? 'Come on — PUSH! ' : '') + tapWord() + ' fast to lift' : L.ph === 'top' ? 'Up!' : 'down slow…'}`, { v: L.p }, failing ? '#ff9a6a' : '#8fe08a');
    if (L.ph === 'push' && L.t > 8 && L.p < 0.35 && !L.failed) { L.failed = true; if (L.onFail) L.onFail(); }
  }
}
function workoutDone(part, ctx) {
  const W = M.workout; if (W[part]) return; W[part] = true;
  if (W.bench && W.pull && W.curl && !W.done) {
    W.done = true;
    ctx.buff('pumped', 300, { label: 'Pumped (full workout)', icon: '', strength: 1.3, stamina: 4, noWinded: true });
    ctx.toast('Full workout — bench, pull-ups, curls. Hits harder for 5 minutes.', 'good');
    ach('yardIron'); ach('workout');
  }
}
function setDone(L, ctx, part, line) {
  ctx.buff('pumped', 150, { label: 'Pumped', icon: '', strength: 1.15, stamina: 3 });
  ctx.toast(`${L.title}: ${L.reps} reps — ${line}`, 'good');
  workoutDone(part, ctx);
}

// ---- the bench: lie back, feet planted, unrack, press
const BP = { fw: V(), lf: V(), F: V(), H: V(), v1: V(), v2: V(), v3: V(), q: new THREE.Quaternion(), e: new THREE.Euler() };
const BENCH_POSE = {
  enter: 1.2, exit: 0.9,
  pivot(Z) { return { x: Z.at.x, z: Z.at.z }; },
  start(Z) { const S = Z.S; S.B.Hips.getWorldPosition(BP.v1); Z.hip0 = { x: BP.v1.x - S.pos.x, y: BP.v1.y - (S.gy || 0), z: BP.v1.z - S.pos.z }; },
  apply(S, e, Z) {
    const at = Z.at, B = Z.opt.bench, bodyYaw = at.yaw;   // at.yaw: the way the body faces before lying back (feet end)
    const H = BP.H.set(-Math.sin(bodyYaw), 0, -Math.cos(bodyYaw)), F = BP.F.copy(H).negate(), Lf = BP.lf.set(Math.cos(bodyYaw), 0, -Math.sin(bodyYaw));
    // sit on the bench first (the first half), then lie back
    const sit = ease(e * 1.8), back = ease((e - 0.35) / 0.65);
    BP.e.set(-Math.PI / 2 * back, lerp(Z.yaw0, bodyYaw, ease(Math.min(1, e * 2.2))) , 0, 'YXZ'); S.pivot.quaternion.setFromEuler(BP.e);
    const hx = lerp(Z.sx + Z.hip0.x, B.hip.x, sit), hz = lerp(Z.sz + Z.hip0.z, B.hip.z, sit), hy = lerp(at.floorY + Z.hip0.y, at.floorY + 0.58, sit);
    BP.v1.set(0, Z.hip0.y, 0).applyQuaternion(S.pivot.quaternion);
    S.pivot.position.set(hx - BP.v1.x, hy - BP.v1.y, hz - BP.v1.z); S.pivot.updateMatrixWorld(true);
    // legs: thighs out along the bench and a little apart, knees bent, shins down, feet flat on the mat
    const Bn = S.B;
    for (const sd of [1, -1]) {
      const N = sd > 0 ? 'Right' : 'Left', th = Bn[N + 'UpLeg'], kn = Bn[N + 'Leg'], ft = Bn[N + 'Foot'], toe = Bn[N + 'ToeBase'];
      if (!th || !kn || !ft) continue;
      BP.v2.copy(F).multiplyScalar(0.85).addScaledVector(DOWN, 0.42).addScaledVector(Lf, -sd * 0.45).normalize(); aimBone(th, kn, BP.v2, e, true);
      BP.v2.copy(DOWN).addScaledVector(F, 0.12).addScaledVector(Lf, -sd * 0.12).normalize(); aimBone(kn, ft, BP.v2, e, true);
      if (toe) aimBone(ft, toe, BP.v2.copy(F).addScaledVector(DOWN, 0.15).normalize(), e, true);
    }
    addTurn(Bn.Neck, Lf, -0.12 * back);
  },
};
function registerWeights() {
  // ---------------- bench press (six benches, six loads)
  A.registerSpot({
    id: 'prison.bench', map: 'prison', radius: 1.3, los: false,
    where: W => (M && M.benches || []).map(B => { const P = frame(B.x, B.z, B.yaw); const [hx, hz] = P(0.12, 0); B.hip = V(hx, 0, hz); return { x: B.x, z: B.z, y: 0.6, yaw: B.yaw, floorY: 0, rec: B }; }),
    label: c => `Bench press — ${c.rec.lb} lb`,
    sub: c => c.mp ? 'tap-to-lift · 8 reps' : M.workout && M.workout.bench ? 'set done · go again?' : 'tap-to-lift · 8 reps for a set',
    canUse: (G, P, c) => M && M.lift ? false : (G.stam ?? 100) < 12 ? 'Too gassed. Catch your breath first.' : true,
    use(c) { startBench(c, c.rec); },
  });
  // ---------------- pull-ups
  A.registerSpot({
    id: 'prison.pullup', map: 'prison', radius: 1.4, los: false,
    where: { x: PULL.x, z: PULL.z, y: PULL.y - 0.05, yaw: 0, floorY: 0 },
    label: 'Pull-ups', sub: 'jump up, then tap-to-lift · 6 reps',
    canUse: (G) => M && M.lift ? false : (G.stam ?? 100) < 12 ? 'Arms are jelly. Rest a moment.' : true,
    use(c) { startPull(c); },
  });
  // ---------------- dumbbells (two stations on the rack: light pairs and heavy pairs)
  A.registerSpot({
    id: 'prison.curl', map: 'prison', radius: 1.3, los: false,
    where: () => M && M.bells ? [{ x: 11.275, z: 21.85, y: 0.8, yaw: 0, floorY: 0, rec: { pair: [2, 3] } }, { x: 14.275, z: 21.85, y: 0.8, yaw: 0, floorY: 0, rec: { pair: [6, 7] } }] : [],
    label: c => `Dumbbell curls — ${M.bells[c.rec.pair[0]].lb} lb`, sub: 'alternate arms · tap-to-lift · 10 reps',
    canUse: (G) => M && M.lift ? false : (G.stam ?? 100) < 12 ? 'Need a breather first.' : true,
    use(c) { startCurl(c, c.rec.pair.map(i => M.bells[i])); },
  });
}
function startBench(c, B) {
  const S = c.S, Ax = axesOf(B.yaw);
  // feet toward local +x, head under the bar (local −x): the body faces +x before lying back
  const bodyYaw = Math.atan2(Ax.X.x, Ax.X.z);
  const L = makeLift({ title: 'Bench', lb: B.lb, goal: 8, add: 0.5, cost: 0.5, start: 'unrack' });
  const h = c.pose('prisonBench', {
    bench: B, at: { x: B.hip.x, z: B.hip.z, y: 0.5, yaw: bodyYaw, floorY: 0 }, enter: 1.2, exit: 0.9, keepOnHit: false,
    prompt: () => ({ label: L.failed ? 'Get up' : L.ph === 'unrack' ? 'Unrack the bar' : 'Push!', sub: L.failed ? '' : (c.touch ? 'tap USE fast · move to rack it' : 'tap E fast · WASD to rack it'), go: () => { if (L.failed) return c.leave(); if (L.ph === 'unrack') { if (h.w > 0.9) { L.ph = 'lift'; L.t = 0; c.sound('r/metal_hit', B.bar, { n: 5, gain: 0.25, rate: 1.3, ref: 2 }); } return; } if (liftTap(L) && Math.random() < 0.22) c.sound('r/v_pant', c.pos(), { n: 11, gain: 0.35, ref: 2 }); } }),
    onLeave: () => { L.racking = true; },
  });
  if (!h) return;
  L.h = h; M.lift = L;
  const gr = V(), f = V(), s = V(), chest = V(), lock = V(), tmp = V(), Lf = V(), headDir = V(-Math.sin(bodyYaw), 0, -Math.cos(bodyYaw));
  let racked = 0;
  L.onRep = n => { if (n % 3 === 0) c.sound('r/v_pant', c.pos(), { n: 11, gain: 0.4, ref: 2 }); if (n === L.goal) setDone(L, c, 'bench', B.lb >= 225 ? 'big lift.' : 'solid set.'); };
  L.onFail = () => { c.think(pick(['Can\'t... get it... up.', 'Too heavy. Rack it.', 'Nobody spotting. Never again.']), 2.5); L.ph = 'down'; c.later(() => h.leave('fail'), 1.4); };
  L.frame = dt => {
    const e = ease(h.w);
    // where the bar goes: rest on the rack, up to lockout over the shoulders, down to the chest
    const Bn = S.B; if (!Bn.RightArm || !Bn.Spine2 && !Bn.Spine1) return;
    Bn.RightArm.getWorldPosition(tmp); Bn.LeftArm.getWorldPosition(lock); lock.add(tmp).multiplyScalar(0.5);   // between the shoulders
    (Bn.Spine2 || Bn.Spine1).getWorldPosition(chest);
    const arm = 0.56;
    chest.y = Math.max(chest.y + 0.16, 0.62); lock.y += arm;
    let target;
    if (L.racking || L.failed && h.phase === 'out') { racked = Math.min(1, racked + dt / 0.6); target = tmp.copy(B.bar).lerp(B.rack, racked); }
    else if (L.ph === 'unrack') target = tmp.copy(B.rack);
    else if (L.ph === 'lift') { const k = ease(L.t / 0.6); target = tmp.copy(B.rack).lerp(lock, k); if (k >= 1) { L.ph = 'down'; L.p = 1; } }
    else { const p = L.p; target = tmp.copy(chest).lerp(lock, ease(p)); }
    target.y = Math.max(target.y, 0.62);
    // keep the bar along the bench's cross axis, its middle over you
    B.bar.copy(target); setBenchBar(B); M.rods.instanceMatrix.needsUpdate = M.plates.instanceMatrix.needsUpdate = true;
    // hands on the bar, a little wider than the shoulders, knuckles to the sky
    if (e < 0.55 && h.phase !== 'out') return;
    const w = h.phase === 'out' ? Math.min(1, h.w * 1.6) : ease((h.w - 0.55) / 0.45);
    Lf.set(Math.cos(bodyYaw), 0, -Math.sin(bodyYaw));
    for (const sd of [1, -1]) {
      gr.copy(B.bar).addScaledVector(B.axis, (B.axis.dot(Lf) > 0 ? 1 : -1) * -sd * 0.34);
      f.copy(UP).multiplyScalar(0.5).addScaledVector(headDir, 0.85).normalize();   // fingers over the bar, toward the head
      s.copy(Lf).multiplyScalar(sd);
      S.reach(sd, { p: gr, f, s, curl: 1, blend: true }, w * 0.97);
    }
  };
  L.end = () => { B.bar.copy(B.rack); setBenchBar(B); M.rods.instanceMatrix.needsUpdate = M.plates.instanceMatrix.needsUpdate = true; c.sound('r/metal_fall', B.rack, { n: 5, gain: 0.28, rate: 1.2, ref: 2 }); };
  c.later(() => c.sound('act/creak', c.pos(), { n: 2, gain: 0.3, rate: 0.8, ref: 1.5 }), 0.5);
  c.noise(c.pos(), 3);
}
function startPull(c) {
  const S = c.S;
  // face the way you came at it (toward +z or −z), under the middle of the bar
  const yaw = S.pos.z < PULL.z ? 0 : Math.PI, fw = fwOf(yaw), lf = leftOf(yaw);
  const bar = [V(PULL.x, PULL.y, PULL.z).addScaledVector(lf, 0.3), V(PULL.x, PULL.y, PULL.z).addScaledVector(lf, -0.3)];
  const L = makeLift({ title: 'Pull-ups', lb: 175, goal: 6, add: 0.5, cost: 0.6, downT: 0.8 });
  const h = c.pose('hang', {
    at: { x: PULL.x, z: PULL.z, y: PULL.y, yaw, floorY: 0 }, pivot: { x: PULL.x - fw.x * 0.12, z: PULL.z - fw.z * 0.12 }, stand: { x: S.pos.x, z: S.pos.z },
    bar, liftH: 0.52, hangY: 0.2, enter: 0.55,
    prompt: () => ({ label: L.failed ? 'Drop down' : 'Pull!', sub: c.touch ? 'tap USE fast · move to drop' : 'tap E fast · WASD to drop', go: () => { if (L.failed) return c.leave(); if (liftTap(L) && Math.random() < 0.25) c.sound('r/v_pant', c.pos(), { n: 11, gain: 0.35, ref: 2 }); } }),
  });
  if (!h) return;
  L.h = h; M.lift = L;
  { // hang so the hands just reach the bar: shoulder height (standing) + arm length → how far the body comes up off the mat
    const B = S.B, a = V(), b2 = V(), c2 = V(); B.RightArm.getWorldPosition(a); B.RightForeArm.getWorldPosition(b2); B.RightHand.getWorldPosition(c2);
    const armL = a.distanceTo(b2) + b2.distanceTo(c2) + 0.06, sh = a.y - (S.gy || 0);
    h.opt.hangY = clamp(PULL.y - 0.02 - sh - armL, 0.05, 0.7);
  }
  c.sound('r/metal_hit', bar[0], { n: 5, gain: 0.2, rate: 1.5, ref: 2 });
  L.onRep = n => { if (n === L.goal) setDone(L, c, 'pull', 'chin over the bar every time.'); };
  L.onFail = () => { c.think('That\'s all I\'ve got.', 2); c.later(() => h.leave('fail'), 0.8); };
  L.frame = () => {
    h.lift = ease(L.p);
    // knees bent and crossed a little behind (a hanging body, not a plank)
    const B = S.B, k = ease(h.w);
    for (const [N, a] of [['Left', 0.35], ['Right', 0.42]]) { addTurn(B[N + 'UpLeg'], lf, 0.1 * k); addTurn(B[N + 'Leg'], lf, -a * k); }
  };
  L.end = () => c.sound('r/bodyfall', c.pos(-2), { n: 12, gain: 0.18, rate: 1.4, ref: 1.5 });
}
function startCurl(c, pair) {
  const S = c.S, yaw = 0, fw = fwOf(yaw), lf = leftOf(yaw);
  const L = makeLift({ title: 'Curls', lb: pair[0].lb, eff: pair[0].lb * 3.6, goal: 10, add: 0.6, cost: 0.35, downT: 0.7, start: 'pick' });
  let side = 1, pickT = 0, holding = false;
  const h = c.pose('stand', {
    at: { x: c.spot.x, z: c.spot.z, y: 0.8, yaw, floorY: 0 }, pivot: { x: c.spot.x, z: c.spot.z - 0.05 }, enter: 0.4,
    prompt: () => ({ label: L.ph === 'pick' ? 'Picking up…' : L.failed ? 'Put them down' : 'Curl!', sub: c.touch ? 'tap USE fast · move to rack them' : 'tap E fast · WASD to rack them', go: () => { if (L.failed) return c.leave(); liftTap(L); } }),
  });
  if (!h) return;
  L.h = h; M.lift = L;
  const sh = V(), el = V(), hp = V(), f = V(), s = V(), hold = [V(), V()];
  c.anim('PickUp_Table', { fade: 0.25 });
  L.onRep = n => { side = -side; if (n % 2 === 0) c.sound('r/metal_hit', c.pos(), { n: 5, gain: 0.08, rate: 1.8, ref: 1.5 }); if (n === L.goal) setDone(L, c, 'curl', 'arms like hams.'); };
  L.onFail = () => { c.think('Arms are done.', 2); c.later(() => h.leave('fail'), 0.6); };
  L.frame = dt => {
    if (L.ph === 'pick') {
      pickT += dt;
      if (!holding && pickT > 0.55) { holding = true; c.sound('r/metal_hit', pair[0].home, { n: 5, gain: 0.25, rate: 1.4, ref: 2 }); }
      if (pickT > 1.0) { L.ph = 'push'; L.t = 0; c.animStop(0.3); }
      if (!holding) return;
    }
    // each arm: the elbow pinned at your side, the forearm swings up through its arc
    const w = h.phase === 'out' ? Math.min(1, h.w * 1.5) : ease(Math.min(1, h.w));
    for (const sd of [1, -1]) {
      const arm = S.B[sd > 0 ? 'RightArm' : 'LeftArm']; if (!arm) continue;
      arm.getWorldPosition(sh);
      const p = L.ph === 'pick' ? 0 : sd === side ? ease(L.p) : 0;
      const th = 0.12 + p * 2.1;
      el.copy(sh).addScaledVector(DOWN, 0.27).addScaledVector(lf, sd * 0.02).addScaledVector(fw, 0.02);
      f.copy(DOWN).multiplyScalar(Math.cos(th)).addScaledVector(fw, Math.sin(th)).normalize();
      hp.copy(el).addScaledVector(f, 0.3);
      s.copy(lf).multiplyScalar(-sd);
      S.reach(sd, { p: hp, f, s, curl: 1, blend: true }, w * 0.97);
      // the dumbbell in that hand, across the palm
      const D = pair[sd > 0 ? 0 : 1]; S.B[sd > 0 ? 'RightHand' : 'LeftHand'].getWorldPosition(hold[sd > 0 ? 0 : 1]);
      D.pos.copy(hold[sd > 0 ? 0 : 1]).addScaledVector(f, 0.06); D.axis.copy(lf).multiplyScalar(-sd); setBell(D);
    }
    M.rods.instanceMatrix.needsUpdate = M.plates.instanceMatrix.needsUpdate = true;
  };
  L.end = () => { for (const D of pair) { D.pos.copy(D.home); D.axis.set(1, 0, 0); setBell(D); } M.rods.instanceMatrix.needsUpdate = M.plates.instanceMatrix.needsUpdate = true; c.sound('r/metal_fall', pair[0].home, { n: 5, gain: 0.22, rate: 1.3, ref: 2 }); };
}

// ================================================================ BALL PHYSICS (the basketball, the handball when it gets away)
const bp = { d: V(), q: V(), n: V(), l: V() };
function ballPhysics(b, dt, court = false) {
  const g = 9.8, r = b.r;
  b.vel.y -= g * dt;
  b.prev = (b.prev || V()).copy(b.pos);
  b.pos.addScaledVector(b.vel, dt);
  let hit = 0;
  // the ground (and the court)
  if (b.pos.y < r) {
    b.pos.y = r;
    if (b.vel.y < -0.6) { hit = Math.max(hit, -b.vel.y); b.vel.y = -b.vel.y * (court ? 0.72 : 0.62); b.vel.x *= 0.86; b.vel.z *= 0.86; }
    else { b.vel.y = 0; const f = Math.exp(-(court ? 0.9 : 2.0) * dt); b.vel.x *= f; b.vel.z *= f; }
  }
  // the hoops: rim (a ring), backboard, pole
  if (court) for (const H of HOOPS) {
    const dx = b.pos.x - H.rim.x, dz = b.pos.z - H.rim.z, dh = Math.hypot(dx, dz);
    if (dh < 0.6 && Math.abs(b.pos.y - H.rim.y) < 0.3) {
      const k = dh > 1e-4 ? 0.23 / dh : 0; bp.q.set(H.rim.x + dx * k, H.rim.y, H.rim.z + dz * k);
      bp.n.subVectors(b.pos, bp.q); const d = bp.n.length();
      if (d < r + 0.012 && d > 1e-5) { bp.n.divideScalar(d); b.pos.copy(bp.q).addScaledVector(bp.n, r + 0.012); const vn = b.vel.dot(bp.n); if (vn < 0) { b.vel.addScaledVector(bp.n, -1.6 * vn); b.vel.multiplyScalar(0.8); hit = Math.max(hit, -vn); b.rimT = 1; b.touched = true; if (b.onRim) b.onRim(-vn); } }
    }
    // the backboard: a steel plate in the x = boardX plane, z 19.1–20.9, y 2.8–3.9
    if (b.pos.z > 19.1 - r && b.pos.z < 20.9 + r && b.pos.y > 2.8 - r && b.pos.y < 3.9 + r && Math.abs(b.pos.x - H.boardX) < r + 0.04) {
      const sd = Math.sign(b.prev.x - H.boardX) || -H.e; b.pos.x = H.boardX + sd * (r + 0.041); if (b.vel.x * sd < 0) { hit = Math.max(hit, Math.abs(b.vel.x)); b.vel.x = -b.vel.x * 0.6; b.rimT = 1; b.touched = true; if (b.onBoard) b.onBoard(); }
    }
    // score: down through the ring
    if (b.shot && !b.shot.scored && b.prev.y >= H.rim.y && b.pos.y < H.rim.y && b.vel.y < 0 && Math.hypot(b.pos.x - H.rim.x, b.pos.z - H.rim.z) < 0.215) { b.shot.scored = true; if (b.onScore) b.onScore(H); }
  }
  // everything solid round it (fences, benches, the bleachers, walls)
  const W = M.W;
  for (const B of W.near(b.pos.x, b.pos.z, 1)) {
    if (B.off || B.zOnly || b.pos.y - r > B.y1 || b.pos.y + r < B.y0) continue;
    const dx = b.pos.x - B.x, dz = b.pos.z - B.z, lx = dx * B.c - dz * B.s, lz = dx * B.s + dz * B.c;
    const cx = clamp(lx, -B.hx, B.hx), cz = clamp(lz, -B.hz, B.hz), cy = clamp(b.pos.y, B.y0, B.y1);
    let nx = lx - cx, ny = b.pos.y - cy, nz = lz - cz, d = Math.hypot(nx, ny, nz);
    if (d >= r) continue;
    if (d < 1e-5) { // inside: out the nearest face
      const ex = B.hx - Math.abs(lx), ez = B.hz - Math.abs(lz), ey = B.y1 - b.pos.y;
      if (ey < ex && ey < ez) { nx = 0; ny = 1; nz = 0; d = 0; b.pos.y = B.y1 + r; } else if (ex < ez) { nx = Math.sign(lx) || 1; ny = nz = 0; } else { nz = Math.sign(lz) || 1; nx = ny = 0; }
    } else { nx /= d; ny /= d; nz /= d; }
    // back to world: local x → (c, −s), local z → (s, c)
    const wx = nx * B.c + nz * B.s, wz = -nx * B.s + nz * B.c;
    const push = r - d; b.pos.x += wx * push; b.pos.y += ny * push; b.pos.z += wz * push;
    const vn = b.vel.x * wx + b.vel.y * ny + b.vel.z * wz;
    if (vn < 0) { b.vel.x -= 1.65 * vn * wx; b.vel.y -= 1.65 * vn * ny; b.vel.z -= 1.65 * vn * wz; hit = Math.max(hit, -vn); if (ny > 0.7 && -vn < 0.6) b.vel.y = 0; }
  }
  // roll: spin the mesh the way it travels
  const sp = Math.hypot(b.vel.x, b.vel.z);
  if (sp > 0.01) { bp.l.set(b.vel.z, 0, -b.vel.x).normalize(); b.mesh.rotateOnWorldAxis(bp.l, sp * dt / r); }
  b.mesh.position.copy(b.pos);
  b.rest = b.pos.y <= r + 0.002 && sp < 0.05 && Math.abs(b.vel.y) < 0.05;
  if (b.rest) b.vel.set(0, 0, 0);
  return hit;
}

// ================================================================ 29 · THE COURT
const onCourt = (x, z, m = 1.5) => x > COURT.x0 - m && x < COURT.x1 + m && z > COURT.z0 - m && z < COURT.z1 + m;
const hoopFor = x => (x > -18 ? HOOPS[0] : HOOPS[1]);
function registerCourt() {
  // pick the ball up (wherever it ended up)
  A.registerSpot({
    id: 'prison.ball', map: 'prison', radius: 1.3, los: false,
    where: () => [{ x: CART.x, z: CART.z, y: 0.15, yaw: 0, floorY: 0 }],
    label: () => M && M.ball.pos.distanceTo(M.ball.home) < 0.3 ? 'Take a basketball from the cart' : 'Pick up the basketball',
    sub: c => `dribble, then ${c.touch ? 'USE' : 'E'} on the court to shoot`,
    canUse: () => !!M && !M.ball.held && !M.carry && !M.lift && M.ball.vel.length() < 3,
    use(c) { grabBall(c); },
  });
  // with the ball: shoot (or put it down off the court)
  A.registerSpot({
    id: 'prison.shoot', map: 'prison', radius: 2.5, los: false,
    where: () => [{ x: 0, z: 0, y: 1.3, yaw: 0, floorY: 0 }],
    label: c => { const S = c.S; if (!onCourt(S.pos.x, S.pos.z, 0.5)) return 'Put the ball down'; const H = hoopFor(S.pos.x), d = Math.hypot(S.pos.x - H.rim.x, S.pos.z - H.rim.z); return d > H.three ? 'Shoot a three' : d < 1.6 ? 'Lay it up' : 'Shoot'; },
    sub: c => onCourt(c.S.pos.x, c.S.pos.z, 0.5) ? (c.touch ? 'USE to rise · USE again at the top' : 'E to rise · E again at the top') + ` · ${M.court.makes}/${M.court.tries}` : '',
    canUse: () => !!M && M.ball.held && !M.lift,
    bias: c => onCourt(c.S.pos.x, c.S.pos.z, 0.5) ? -0.2 : 0.35,   // [act-i] off the court, what you aim at (a door, a cupboard) wins over "put the ball down"
    use(c) { if (!onCourt(c.S.pos.x, c.S.pos.z, 0.5)) { dropBall(true); return; } startShot(c); },
  });
  // 1-on-1 against an inmate: a quick half-court game (first to 7)
  A.registerSpot({
    id: 'prison.oneOnOne', map: 'prison', radius: 1.6, los: false,
    where: [{ x: -18, z: 31.2, y: 1.0, yaw: Math.PI, floorY: 0 }],
    label: 'Play 1-on-1 — first to 7', sub: c => c.G.phase === 'outbreak' ? '' : 'vs. Marcus "Shake" Bell, B-Block',
    canUse: (G) => G.phase === 'outbreak' ? 'Nobody\'s calling next anymore.' : M && (M.ball.held || M.lift) ? false : true,
    use(c) { oneOnOne(c); },
  });
}
function grabBall(c) {
  const b = M.ball;
  c.face(b.pos.x, b.pos.z);
  if (b.pos.y < 0.6) c.anim('PickUp_Table', { fade: 0.2, to: 0.9 });
  c.later(() => { b.held = true; b.shot = null; b.vel.set(0, 0, 0); b.drib = 0; c.sound('r/hit_punch', b.pos, { n: 24, gain: 0.12, rate: 0.7, ref: 1.5 }); }, b.pos.y < 0.6 ? 0.45 : 0.15);
}
function dropBall(soft = false) {
  const b = M && M.ball; if (!b || !b.held) return;
  b.held = false; const S = A.P.s; b.vel.set(Math.sin(S.yaw) * (soft ? 0.8 : 2), soft ? 1.2 : 0.5, Math.cos(S.yaw) * (soft ? 0.8 : 2));
}
const bb = { fw: V(), lf: V(), h: V(), p: V(), f: V(), s: V(), top: V() };
function stepBall(dt) {
  const b = M.ball, Pl = A.P, S = Pl.s, G = A.G;
  // the "shoot" spot rides along with you while you've got the ball
  const shoot = A.find.spots('prison.shoot')[0];
  if (shoot) { if (b.held) { const f = fwOf(S.yaw); shoot.x = S.pos.x + f.x * 0.6; shoot.z = S.pos.z + f.z * 0.6; shoot.floorY = S.gy || 0; } else { shoot.x = 1e4; } }
  const pk = A.find.spots('prison.ball')[0];
  if (pk) { pk.x = b.held ? 1e4 : b.pos.x; pk.z = b.pos.z; pk.y = b.pos.y; }
  if (b.held) {
    // lose it: an attack, getting hit, a seat, a car
    if (!Pl.alive || G.mouse && G.mouse.left || (M.shotPose == null && window.ZA_ACT && window.ZA_ACT.posed())) { dropBall(); return; }
    if (b.hp != null && Pl.hp < b.hp - 0.5) { b.hp = Pl.hp; dropBall(); return; }
    b.hp = Pl.hp;
    if (M.shotPose) return;   // (the shot drives the ball)
    bb.fw.copy(fwOf(S.yaw)); bb.lf.copy(leftOf(S.yaw));
    const gy = S.gy || 0, moving = S.speed > 0.35;
    if (moving) {
      // dribble at your right side, a bounce every step or so
      const rate = 1.5 + Math.min(1.4, S.speed * 0.3); const u0 = b.drib % 1; b.drib += dt * rate; const u = b.drib % 1;
      bb.h.copy(S.pos).addScaledVector(bb.fw, 0.36).addScaledVector(bb.lf, -0.27); bb.h.y = gy + 0.88;
      const y = b.r + (bb.h.y - b.r) * (2 * u - 1) ** 2;
      b.pos.set(bb.h.x, y, bb.h.z);
      if (u0 < 0.5 && u >= 0.5) A.sound('act/mp_bounce', b.pos, { n: 4, gain: 0.55, ref: 2 });
      const w = u < 0.3 || u > 0.7 ? 1 : 0.6;
      bb.p.copy(b.pos); bb.p.y = Math.max(b.pos.y + b.r * 0.9, gy + 0.62);
      bb.f.copy(bb.fw).multiplyScalar(0.5).addScaledVector(DOWN, 0.8).normalize(); bb.s.copy(bb.lf).multiplyScalar(-1);
      S.reach(1, { p: bb.p, f: bb.f, s: bb.s, curl: 0.25, blend: true }, w * 0.9);
    } else {
      // held in both hands at the chest
      b.drib = 0.25;
      b.pos.copy(S.pos).addScaledVector(bb.fw, 0.34); b.pos.y = gy + 1.12;
      for (const sd of [1, -1]) { bb.p.copy(b.pos).addScaledVector(bb.lf, sd * -0.12); bb.f.copy(bb.fw).multiplyScalar(0.6).addScaledVector(UP, 0.6).normalize(); bb.s.copy(UP); S.reach(sd, { p: bb.p, f: bb.f, s: bb.s, curl: 0.3, blend: true }, 0.9); }
    }
    b.mesh.position.copy(b.pos);
    return;
  }
  if (b.rest && b.pos.y <= b.r + 0.01 && !b.shot) { b.mesh.position.copy(b.pos); return; }
  if (b.rest && b.pos.distanceTo(b.home) < 0.05) return;
  const n = 4; let hit = 0;
  for (let i = 0; i < n; i++) hit = Math.max(hit, ballPhysics(b, dt / n, true));
  if (hit > 0.8 && G.t - b.bounceT > 0.08 && !b.rimT) { b.bounceT = G.t; A.sound('act/mp_bounce', b.pos, { n: 4, gain: clamp(hit * 0.12, 0.12, 0.8), ref: 2.5 }); }
  b.rimT = 0;
  if (b.shot) { b.shot.t += dt; if (b.shot.t > 6 || b.rest) { if (!b.shot.scored) { M.court.streak = 0; } b.shot = null; } }
  // through the fence and gone: back to the cart
  if (Math.abs(b.pos.x) > 160 || Math.abs(b.pos.z) > 160 || b.pos.y < -5) { b.pos.copy(b.home); b.vel.set(0, 0, 0); b.rest = true; b.mesh.position.copy(b.pos); }
}
function startShot(c) {
  const b = M.ball, S = c.S, H = hoopFor(S.pos.x), gy = S.gy || 0;
  const yaw = yawTo(S.pos.x, S.pos.z, H.rim.x, H.rim.z), dist = Math.hypot(S.pos.x - H.rim.x, S.pos.z - H.rim.z);
  const pts = dist > H.three ? 3 : 2, lay = dist < 1.6;
  let t = 0, released = false, meter = 0, relT = 0;
  const fw = fwOf(yaw), lf = leftOf(yaw), p = V(), f = V(), s = V(), head = V();
  M.shotPose = true;
  const release = () => {
    if (released || t < 0.25) return;
    released = true; relT = t;
    // the meter: 1 at the top = perfect. Early (rising) falls short, late (falling) goes long.
    const err = 1 - meter, rising = Math.sin(t * Math.PI * 2 / 1.15 - Math.PI / 2) < 0 ? 0 : 1;
    const skill = lay ? 0.35 : 0.6 + dist * 0.06;
    let off = err < 0.05 ? 0 : (err - 0.05) * skill * (rising ? -1 : 1) * 1.8;
    const lat = (Math.random() - 0.5) * err * 0.35;
    const tgt = V().copy(H.rim).addScaledVector(fwOf(yaw), off).addScaledVector(lf, lat); tgt.y += 0.02;
    const T = lay ? 0.55 : 0.78 + dist * 0.055;
    b.held = false; b.touched = false; b.shot = { t: 0, pts, scored: false, perfect: err < 0.05 };
    b.vel.set((tgt.x - b.pos.x) / T, (tgt.y - b.pos.y) / T + 0.5 * 9.8 * T, (tgt.z - b.pos.z) / T);
    M.court.tries++;
    c.sound('r/hit_punch', b.pos, { n: 24, gain: 0.05, rate: 1.6, ref: 1 });
    b.onScore = () => { M.court.makes++; M.court.streak++; M.court.best = Math.max(M.court.best, M.court.streak); c.sound('act/mp_chain', H.rim, { n: 4, gain: 0.8, ref: 3 }); c.toast(`${b.shot && b.shot.perfect && !b.touched ? 'Swish! ' : 'Bucket! '}+${pts} · ${M.court.makes}/${M.court.tries}${M.court.streak > 2 ? ` · ${M.court.streak} in a row` : ''}`, 'good'); if (M.court.streak === 5) { c.buff('hotHand', 90, { label: 'Hot hand', speed: 1.06, stamina: 2 }); c.think('Can\'t miss today.', 2.5); } c.noise(H.rim, 5); };
    b.onRim = v => { if (v > 0.4) c.sound('act/mp_rim', H.rim, { n: 2, gain: clamp(v * 0.25, 0.15, 0.9), ref: 3 }); };
    b.onBoard = () => c.sound('act/mp_board', V(H.boardX, 3.3, 20), { n: 2, gain: 0.7, rate: 0.9, ref: 3 });
    c.later(() => { if (h.on) h.leave('shot'); }, 0.55);
  };
  const h = c.pose('stand', {
    at: { x: S.pos.x, z: S.pos.z, y: 1.6, yaw, floorY: gy }, pivot: { x: S.pos.x, z: S.pos.z }, stand: { x: S.pos.x, z: S.pos.z }, enter: 0.25, exit: 0.3,
    prompt: () => ({ label: released ? (pts === 3 ? 'Three…' : '…') : 'Release!', sub: 'at the top of the meter', go: release }),
    onLeave: () => { M.shotPose = null; if (!released) { b.held = true; } },
    update(dt, hh) {
      t += dt; meter = 0.5 - 0.5 * Math.cos(t * Math.PI * 2 / 1.15);
      if (!released) { M.hudOwner = 'shot'; hud(`<b>${lay ? 'Layup' : pts === 3 ? 'Three' : 'Jumper'}</b> · ${dist.toFixed(1)} m — ${tapWord()} at the top`, { v: meter, zone: [0.95, 1] }); }
      // the ball comes up over your forehead, both hands under it; then the follow-through (wrist snapped at the rim)
      S.B.Head && S.B.Head.getWorldPosition(head);
      const k = ease(Math.min(1, t / 0.3)), ft = released ? ease(Math.min(1, (t - relT) / 0.18)) : 0;
      if (!released) { b.pos.copy(S.pos).addScaledVector(fw, 0.34 - 0.12 * k); b.pos.y = lerp(gy + 1.12, head.y + 0.2, k); b.mesh.position.copy(b.pos); }
      for (const sd of [1, -1]) {
        if (released) { p.copy(head).addScaledVector(fw, 0.45).addScaledVector(lf, -sd * 0.12); p.y += 0.35; f.copy(fw).multiplyScalar(0.6).addScaledVector(DOWN, 0.4 * ft).addScaledVector(UP, 0.6 * (1 - ft)).normalize(); }
        else { p.copy(b.pos).addScaledVector(lf, -sd * 0.11).addScaledVector(DOWN, sd > 0 ? 0.07 : 0.02).addScaledVector(fw, sd > 0 ? -0.06 : 0); f.copy(UP).multiplyScalar(0.8).addScaledVector(fw, 0.4).normalize(); }
        s.copy(lf).multiplyScalar(sd);
        S.reach(sd, { p, f, s, curl: 0.2, blend: true }, ease(hh.w) * 0.95);
      }
    },
  });
  if (!h) { M.shotPose = null; return; }
}

// ---- 1-on-1: a half-court game in an overlay (you see the court from above; one big button and a meter)
function oneOnOne(c) {
  c.face(-18, 20);
  c.minigame(host => {
    const W = 320, Hh = 230, cvs = host.canvas(W, Hh), g = cvs.getContext('2d');
    if (innerHeight < 520) cvs.style.height = 'min(230px, 30vh)';   // (a phone on its side: the buttons must fit under it)
    host.title('1-on-1 vs "Shake" Bell');
    const info = document.createElement('div'); info.style.cssText = 'font-size:16px;line-height:1.25;text-align:center;min-height:2.5em'; host.el.appendChild(info);
    const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:center'; host.el.appendChild(row);
    host.foot(c.touch ? 'Pick a move, then tap again when the needle hits the green.' : 'Pick a move (1 / 2 / 3), then Space or E when the needle hits the green.');
    const st = { me: 0, him: 0, poss: 'me', phase: 'choose', move: null, t: 0, needle: 0, zone: [0.4, 0.6], ball: { x: 160, y: 200 }, msg: 'Your ball. Check it up.', anim: null, hisMove: null };
    const moves = { drive: { n: 'Drive', pts: 1, zone: 0.2, speed: 1.6, block: 0.32 }, jumper: { n: 'Pull-up', pts: 1, zone: 0.16, speed: 1.25, block: 0.18 }, three: { n: 'Step-back 3', pts: 2, zone: 0.1, speed: 1.05, block: 0.1 } };
    const btns = {};
    const mk = (id, label) => { const b = host.button(label, () => press(id)); row.appendChild(b); btns[id] = b; };
    mk('drive', '1 · Drive'); mk('jumper', '2 · Pull-up'); mk('three', '3 · Step-back 3'); mk('go', 'Shoot!');
    const show = () => { for (const k of ['drive', 'jumper', 'three']) btns[k].style.display = st.phase === 'choose' && st.poss === 'me' ? '' : 'none'; btns.go.style.display = st.phase === 'meter' ? '' : 'none'; btns.go.innerHTML = st.poss === 'me' ? 'Shoot!' : 'Contest!'; info.innerHTML = `<b style="color:#ffd27a">YOU ${st.me}</b> — ${st.him} SHAKE<br>${st.msg}`; };
    const startMeter = (zoneW, speed) => { st.phase = 'meter'; st.t = 0; const c0 = rnd(0.25, 0.75 - zoneW); st.zone = [c0, c0 + zoneW]; st.speed = speed; show(); };
    const press = id => {
      if (st.phase === 'over') return;
      if (st.phase === 'choose' && st.poss === 'me' && moves[id]) { st.move = moves[id]; st.msg = `${st.move.n}…`; startMeter(st.move.zone, st.move.speed); return; }
      if (st.phase === 'meter' && id === 'go') {
        const inZ = st.needle >= st.zone[0] && st.needle <= st.zone[1], near = Math.min(Math.abs(st.needle - st.zone[0]), Math.abs(st.needle - st.zone[1]));
        if (st.poss === 'me') {
          const p = inZ ? 0.88 - st.move.block * 0.3 : Math.max(0.05, 0.4 - near * 2.2) - st.move.block * 0.2;
          finish(Math.random() < p, 'me', st.move.pts, inZ);
        } else {
          const m = st.hisMove, p = (inZ ? 0.22 : 0.62) + (m.pts > 1 ? -0.12 : 0);
          finish(Math.random() < p, 'him', m.pts, inZ);
        }
      }
    };
    const finish = (made, who, pts, good) => {
      st.phase = 'flight'; st.t = 0;
      st.anim = { made, who, pts, from: { ...st.ball } };
      c.sound('r/hit_punch', c.pos(), { n: 24, gain: 0.05, rate: 1.6, ref: 1 });
      st.msg = who === 'me' ? (made ? (good ? 'Wet. Cash.' : 'Ugly — but it drops!') : (good ? 'Rattled out…' : 'Bricked it.')) : (made ? pick(['He hits it in your eye.', 'Too quick.', '"Get that weak stuff outta here!" — no wait, it went in.']) : (good ? 'Got a hand on it — BLOCKED!' : 'He misses. Your ball.'));
      show();
    };
    const next = () => {
      const a = st.anim; st.anim = null;
      if (a.made) { if (a.who === 'me') st.me += a.pts; else st.him += a.pts; }
      if (st.me >= 7 || st.him >= 7) { st.phase = 'over'; const won = st.me > st.him; st.msg = won ? 'Game. Shake shakes your hand.' : 'Shake takes it. "Run it back tomorrow."'; show(); const b = host.button('Done', () => host.close(won ? 'won' : 'lost')); row.appendChild(b); return; }
      // possession: loser of the point gets the ball (make-it-take-it off)
      st.poss = a.made ? (a.who === 'me' ? 'him' : 'me') : (a.who === 'me' ? 'him' : 'me');
      st.ball = { x: 160, y: 200 };
      if (st.poss === 'me') { st.phase = 'choose'; st.msg = 'Your ball.'; show(); }
      else { st.hisMove = pick([moves.drive, moves.drive, moves.jumper, moves.three]); st.msg = `Shake: ${st.hisMove.n.toLowerCase()} — contest it!`; startMeter(0.15, st.hisMove.speed * 1.1); }
    };
    host.onKey((code, down) => { if (!down) return; if (code === 'Digit1') press('drive'); else if (code === 'Digit2') press('jumper'); else if (code === 'Digit3') press('three'); else if (code === 'Space' || code === 'KeyE' || code === 'Enter') press('go'); });
    host.onTick(dt => {
      st.t += dt;
      if (st.phase === 'meter') { st.needle = 0.5 - 0.5 * Math.cos(st.t * Math.PI * st.speed); if (st.poss === 'him' && st.t > 3.2) press('go'); }
      if (st.phase === 'flight' && st.t > 1.1) next();
      draw();
    });
    const draw = () => {
      g.clearRect(0, 0, W, Hh);
      g.fillStyle = '#7c7366'; g.fillRect(0, 0, W, Hh);                               // worn concrete
      g.strokeStyle = 'rgba(240,236,224,.75)'; g.lineWidth = 2;
      g.strokeRect(8, 8, W - 16, Hh - 16); g.strokeRect(W / 2 - 40, 8, 80, 90);
      g.beginPath(); g.arc(W / 2, 98, 40, 0, Math.PI); g.stroke(); g.beginPath(); g.arc(W / 2, 22, 120, 0.12, Math.PI - 0.12); g.stroke();
      g.fillStyle = '#ddd'; g.fillRect(W / 2 - 22, 10, 44, 4); g.strokeStyle = '#e86a1c'; g.beginPath(); g.arc(W / 2, 22, 8, 0, Math.PI * 2); g.stroke();
      // the players
      const sway = Math.sin(st.t * 6) * 6;
      const me = st.poss === 'me' ? { x: 160 + sway, y: 170 } : { x: 160, y: 120 }, him = st.poss === 'me' ? { x: 160 - sway * 0.8, y: 128 } : { x: 160 + sway, y: 170 };
      const dot = (p, col, lab) => { g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.ellipse(p.x + 2, p.y + 4, 13, 7, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = col; g.beginPath(); g.arc(p.x, p.y, 12, 0, Math.PI * 2); g.fill(); g.fillStyle = '#111'; g.font = 'bold 11px Oswald, sans-serif'; g.textAlign = 'center'; g.fillText(lab, p.x, p.y + 4); };
      dot(him, '#e07a2c', 'S'); dot(me, '#f0e6cf', 'YOU');
      // the ball
      let bx = (st.poss === 'me' ? me : him).x + 12, by = (st.poss === 'me' ? me : him).y - 6, bz = 0;
      if (st.phase === 'flight' && st.anim) { const k = Math.min(1, st.t / 0.9); bx = lerp(bx, W / 2 + (st.anim.made ? 0 : 14), k); by = lerp(by, 22, k); bz = Math.sin(k * Math.PI) * 26; }
      g.fillStyle = '#c55a1e'; g.beginPath(); g.arc(bx, by - bz, 6 + bz * 0.06, 0, Math.PI * 2); g.fill(); g.strokeStyle = '#1a0e08'; g.lineWidth = 1; g.stroke();
      // the meter
      if (st.phase === 'meter') { const y = Hh - 22, x0 = 30, x1 = W - 30; g.fillStyle = 'rgba(0,0,0,.55)'; g.fillRect(x0, y - 6, x1 - x0, 12); g.fillStyle = '#5fd35a'; g.fillRect(x0 + st.zone[0] * (x1 - x0), y - 6, (st.zone[1] - st.zone[0]) * (x1 - x0), 12); g.fillStyle = '#fff'; g.fillRect(x0 + st.needle * (x1 - x0) - 2, y - 10, 4, 20); }
    };
    show(); draw();
  }, { title: '1-on-1' }).then(r => {
    if (r === 'won') { c.toast('You beat Shake Bell 1-on-1. The yard will hear about it.', 'good'); c.buff('yardRep', 240, { label: 'Yard legend', stamina: 3, speed: 1.05 }); ach('oneOnOne'); }
    else if (r === 'lost') c.think('Run it back tomorrow.', 2.5);
  });
}

// ================================================================ 30 · HANDBALL (the wall)
const HG = 9.8;
function arcV(a, b, T) { return V((b.x - a.x) / T, (b.y - a.y) / T + 0.5 * HG * T, (b.z - a.z) / T); }
function registerHandball() {
  A.registerSpot({
    id: 'prison.handball', map: 'prison', radius: 1.5, los: false,
    where: [{ x: HANDBALL.x, z: HANDBALL.z, y: 1.0, yaw: 0, floorY: 0 }],
    label: 'Play handball', sub: () => M && M.hand.best ? `best rally ${M.hand.best}` : 'slap it off the wall, keep the rally going',
    canUse: () => !!M && !M.ball.held && !M.lift && !M.carry,
    use(c) { startHandball(c); },
  });
}
function startHandball(c) {
  const S = c.S, b = M.hball, yaw = 0, fw = fwOf(yaw), lf = leftOf(yaw);
  const HB = M.hb = { rally: 0, segs: null, si: 0, st: 0, ph: 'serve', speed: 1, hitT: -9, missT: 0 };
  const hitZone = (lat = 0) => V(S.pos.x, 0.95, S.pos.z).addScaledVector(fw, 0.42).addScaledVector(lf, -0.34 + lat);
  const plan = from => {
    const sp = HB.speed, wx = clamp(from.x + rnd(-1.0, 1.0), HANDBALL.x0, HANDBALL.x1);
    const Wp = V(wx, rnd(0.9, 1.9), HANDBALL.wallZ - b.r), R = hitZone(rnd(-0.18, 0.18)), Fp = V(lerp(wx, R.x, 0.55), b.r, lerp(HANDBALL.wallZ, R.z, 0.5) + rnd(-0.3, 0.3));
    const T1 = 0.5 / sp, T2 = 0.42 / sp, T3 = 0.4 / sp;
    HB.segs = [{ a: from.clone(), v: arcV(from, Wp, T1), T: T1, end: 'wall' }, { a: Wp, v: arcV(Wp, Fp, T2), T: T2, end: 'floor' }, { a: Fp, v: arcV(Fp, R, T3), T: T3, end: 'you' }];
    HB.si = 0; HB.st = 0; HB.ph = 'fly';
  };
  const hit = () => {
    const now = A.G.t;
    if (HB.ph === 'serve') {
      // toss it up out of the left hand, slap it with the right
      b.pos.copy(hitZone()); b.mesh.position.copy(b.pos);
      c.hands(1, out => (out.copy(b.pos), true), { inT: 0.12, hold: 0.04, out: 0.3, curl: 0.15 });
      c.sound('r/hit_punch', b.pos, { n: 24, gain: 0.3, rate: 1.25, ref: 2 });
      HB.rally = 0; HB.speed = 1; plan(b.pos); return;
    }
    if (HB.ph === 'miss') { HB.ph = 'serve'; return hit(); }
    if (HB.ph !== 'fly' || HB.si !== 2 || now - HB.hitT < 0.25) return;
    const seg = HB.segs[2], dt = HB.st - seg.T;
    if (dt < -0.26 || dt > 0.2) { c.hands(1, out => (out.copy(b.pos), true), { inT: 0.1, hold: 0.02, out: 0.25, curl: 0.15 }); HB.hitT = now; return; }   // (swung and missed: too early)
    HB.hitT = now; HB.rally++; HB.speed = Math.min(1.7, 1 + HB.rally * 0.045) * (Math.abs(dt) < 0.08 ? 1.05 : 0.95);
    c.hands(1, out => (out.copy(b.pos), true), { inT: 0.08, hold: 0.04, out: 0.28, curl: 0.15 });
    c.sound('r/hit_punch', b.pos, { n: 24, gain: 0.32, rate: 1.25, ref: 2 });
    plan(b.pos.clone());
    if (HB.rally > M.hand.best) M.hand.best = HB.rally;
    if (HB.rally === 10) c.think('Ten. The old-timers used to do this for hours.', 2.5);
    if (HB.rally === 20) { c.buff('quickHands', 120, { label: 'Quick hands', speed: 1.05 }); ach('handball'); }
  };
  const h = c.pose('stand', {
    at: { x: HANDBALL.x, z: HANDBALL.z, y: 1.0, yaw, floorY: 0 }, pivot: { x: HANDBALL.x, z: HANDBALL.z }, enter: 0.35,
    prompt: () => ({ label: HB.ph === 'serve' ? 'Serve' : HB.ph === 'miss' ? 'Serve again' : 'Hit it!', sub: HB.ph === 'fly' ? `rally ${HB.rally} · ${tapWord()} as it comes back` : `${c.touch ? 'move' : 'WASD'} to stop · best ${M.hand.best}`, go: hit }),
    onLeave: () => { if (M.hb === HB) { if (HB.ph === 'fly') { HB.ph = 'free'; } M.hb = null; } },
  });
  if (!h) return;
  HB.h = h; HB.c = c;
  b.pos.copy(S.pos).addScaledVector(lf, 0.25).addScaledVector(fw, 0.3); b.pos.y = 1.0; b.mesh.position.copy(b.pos); b.vel.set(0, 0, 0); b.rest = false;
}
function stepHandball(dt) {
  const b = M.hball, HB = M.hb;
  if (HB && HB.h && HB.h.on && HB.ph !== 'free') {
    M.hudOwner = 'hb'; hud(`<b>Handball</b> · rally <b>${HB.rally}</b> · best ${M.hand.best}${HB.ph === 'fly' && HB.si === 2 ? `<br>${tapWord()} now!` : ''}`);
    if (HB.ph === 'serve') { const S = A.P.s, lf = leftOf(0), fw = fwOf(0); b.pos.set(S.pos.x, 1.0, S.pos.z).addScaledVector(lf, 0.24).addScaledVector(fw, 0.32); b.mesh.position.copy(b.pos); HB.c.hands(-1, out => (out.copy(b.pos).y -= 0.02, true), { inT: 0.2, hold: 0.2, out: 0.2, curl: 0.5 }); return; }
    if (HB.ph === 'fly') {
      HB.st += dt; let seg = HB.segs[HB.si];
      while (HB.si < 2 && HB.st >= seg.T) {
        HB.st -= seg.T; const end = V().copy(seg.a).addScaledVector(seg.v, seg.T); end.y -= 0.5 * HG * seg.T * seg.T;
        if (seg.end === 'wall') A.sound('act/mp_bounce', end, { n: 4, gain: 0.45, rate: 1.9, ref: 3 });
        else A.sound('act/mp_bounce', end, { n: 4, gain: 0.3, rate: 2.1, ref: 2 });
        HB.si++; seg = HB.segs[HB.si];
      }
      const t = HB.st; b.pos.copy(seg.a).addScaledVector(seg.v, t); b.pos.y -= 0.5 * HG * t * t;
      b.mesh.rotateX(dt * 18); b.mesh.position.copy(b.pos);
      if (HB.si === 2 && HB.st > seg.T + 0.2) {   // got past you
        HB.ph = 'miss'; b.vel.copy(seg.v); b.vel.y -= HG * t; b.rest = false;
        if (HB.rally >= 3) HB.c.think(pick([`Rally of ${HB.rally}. Not bad.`, 'Too slow.', 'Lost it.']), 1.8);
      }
      return;
    }
  }
  if (HB && (!HB.h || !HB.h.on)) M.hb = null;
  // the ball on its own: rolls about, bounces off the wall and the benches
  if (!b.rest) { for (let i = 0; i < 3; i++) ballPhysics(b, dt / 3, false); b.mesh.position.copy(b.pos); }
}

// ================================================================ 31 · THE CHOW LINE (a tray, carried, eaten at a table)
function registerChow() {
  A.registerSpot({
    id: 'prison.chow', map: 'prison', radius: 1.6,
    where: [{ x: CHOW.x, z: CHOW.z, y: CHOW.y, yaw: Math.PI, floorY: 0 }],
    label: c => c.G.phase === 'outbreak' ? 'Scrape together a tray' : 'Get a tray of chow',
    sub: c => c.G.phase === 'outbreak' ? 'cold chili mac — still food' : 'chili mac, cornbread, canned peaches',
    canUse: (G) => !M ? false : M.carry ? false : G.t - M.chow.t < 150 && M.chow.t > -1e8 ? 'You just ate. The line isn\'t going anywhere.' : true,
    use(c) { takeTray(c); },
  });
  // every stool at every mess table (the dining hall, the two dayrooms): sit; with a tray, eat
  A.registerSpot({
    id: 'prison.mess', map: 'prison', radius: 1.1, los: false,
    where: () => MESS.flatMap(([x, z, yaw]) => { const P = frame(x, z, yaw); return [[-0.55, -0.72], [0.55, -0.72], [-0.55, 0.72], [0.55, 0.72]].map(([lx, lz]) => { const [sx, sz] = P(lx, lz), [tx, tz] = P(lx * 0.75, lz * 0.3); return { x: sx, z: sz, y: 0.48, yaw: lz < 0 ? yaw : yaw + Math.PI, floorY: 0, rec: { tx, tz, table: [x, z, yaw] } }; }); }),
    label: () => M && M.carry ? 'Sit down and eat' : 'Sit at the table',
    sub: () => M && M.carry ? 'set the tray down, dig in' : '',
    canUse: () => !!M && !M.ball.held && !M.lift,
    use(c) { sitMess(c); },
  });
}
function takeTray(c) {
  const S = c.S;
  c.face(CHOW.x, CHOW.z - 0.5);
  const h = c.pose('lean', { at: { x: CHOW.x, z: CHOW.z, y: CHOW.y, yaw: Math.PI, floorY: 0 }, pivot: { x: CHOW.x, z: CHOW.z + 0.62 }, bend: 0.22, enter: 0.4 });
  if (!h) return;
  // the tray off the stack, then a ladle of this and a scoop of that
  const stack = V(-31.9, 0.95, -81.2), wells = V(CHOW.x - 0.2, 1.0, CHOW.z - 0.45);
  c.hands(-1, { x: S.pos.x - 0.35, y: 0.98, z: CHOW.z - 0.1 }, { inT: 0.3, hold: 1.6, out: 0.3, curl: 0.8 });
  c.later(() => { c.hands(1, wells, { inT: 0.3, hold: 0.35, out: 0.25, curl: 0.9 }); c.sound('r/metal_hit', wells, { n: 5, gain: 0.12, rate: 1.9, ref: 1.5 }); }, 0.35);
  c.later(() => { c.hands(1, { x: wells.x + 0.4, y: wells.y, z: wells.z }, { inT: 0.25, hold: 0.3, out: 0.25, curl: 0.9 }); c.sound('r/metal_hit', wells, { n: 5, gain: 0.1, rate: 2.1, ref: 1.5 }); }, 1.05);
  c.later(() => { if (!h.on) return; h.leave('done'); startCarry(c); c.sound('r/metal_fall', c.pos(), { n: 5, gain: 0.1, rate: 1.6, ref: 1.5 }); }, 1.75);
  void stack;
}
function startCarry(c) {
  const T = M.tray; T.visible = true; T.userData.food.forEach(m => (m.visible = true));
  M.carry = { t: 0, hp: c.P.hp, c };
}
const tc = { fw: V(), lf: V(), p: V(), f: V(), s: V() };
function stepTray(dt) {
  const K = M.carry; if (!K) return;
  const Pl = A.P, S = Pl.s, G = A.G, T = M.tray;
  if (K.sitting) return;   // (on the table: sitMess drives it)
  K.t += dt;
  // drop it: an attack, getting hurt, a seat that isn't for eating, a car
  if (!Pl.alive) { dropTray(true); return; }
  if (G.state !== 'play') return;
  const posed = window.ZA_ACT && window.ZA_ACT.posed();
  if (G.mouse && G.mouse.left || Pl.hp < K.hp - 0.5 || (posed && K.t > 0.9) || (A.P.s && A.P.s.jump && A.P.s.jump.y > 0.3)) { dropTray(); return; }
  K.hp = Pl.hp;
  tc.fw.copy(fwOf(S.yaw)); tc.lf.copy(leftOf(S.yaw));
  const gy = S.gy || 0, bob = Math.sin(K.t * 9) * 0.008 * Math.min(1, S.speed);
  T.position.copy(S.pos).addScaledVector(tc.fw, 0.42); T.position.y = gy + 1.0 + bob; T.rotation.set(0, S.yaw, 0);
  for (const sd of [1, -1]) {
    tc.p.copy(T.position).addScaledVector(tc.lf, -sd * 0.22).addScaledVector(tc.fw, -0.02); tc.p.y += 0.01;
    tc.f.copy(tc.fw); tc.s.copy(UP);
    S.reach(sd, { p: tc.p, f: tc.f, s: tc.s, curl: 0.55, blend: true }, Math.min(1, K.t * 3) * 0.95);
  }
}
function dropTray(silent = false) {
  const K = M && M.carry; if (!K) return;
  M.carry = null;
  if (silent) { M.tray.visible = false; return; }
  // it hits the floor: a clatter, chow everywhere
  const T = M.tray, p = T.position.clone(); let t = 0, vy = 0;
  T.userData.food.forEach(m => (m.visible = false));
  K.c.sound('r/metal_fall', p, { n: 5, gain: 0.55, rate: 1.3, ref: 3 }); K.c.noise(p, 9);
  A.tick(dt => { t += dt; vy -= 9.8 * dt; T.position.y = Math.max(0.012, T.position.y + vy * dt); T.rotation.x = Math.min(0.08, T.rotation.x + dt); if (t > 2.5) { T.visible = false; return false; } return true; });
}
function sitMess(c) {
  const eat = !!M.carry, r = c.rec;
  const h = c.pose('sit', { slump: 0.08, sub: c.touch ? 'move the stick to get up' : 'W A S D to get up',
    update(dt, hh) { if (hh.phase === 'on') c.G.stam = Math.min(100, (c.G.stam || 0) + dt * 5); },
    onLeave: () => { if (M.carry && M.carry.sitting) { M.carry = null; c.later(() => { if (!M.carry) M.tray.visible = false; }, 20); } } });
  if (!h || !eat) return;
  const K = M.carry; K.sitting = true;
  const T = M.tray; const fw = fwOf(c.spot.yaw);
  c.later(() => { T.position.set(r.tx, 0.765, r.tz).addScaledVector(fw, 0.0); T.rotation.set(0, c.spot.yaw, 0); c.sound('r/metal_hit', T.position, { n: 5, gain: 0.12, rate: 1.8, ref: 1.5 }); }, 0.6);
  // three spoonfuls: the hand to the tray, then up to the mouth (Consume); the food goes down
  const bites = 3;
  for (let i = 0; i < bites; i++) c.later(() => {
    if (!h.on || h.phase === 'out') return;
    c.hands(1, { x: r.tx, y: 0.8, z: r.tz }, { inT: 0.25, hold: 0.15, out: 0.2, curl: 0.8 });
    c.later(() => { if (!h.on) return; c.anim('Consume', { up: true }); A.SND.eat && i === 0 && A.SND.eat(); const f = T.userData.food; for (const m of f) m.scale.y *= 0.6; if (i === bites - 1) f.forEach(m => (m.visible = false)); }, 0.45);
  }, 1.0 + i * 1.7);
  c.later(() => {
    if (!h.on) return;
    const G = c.G, P = c.P, hot = G.phase !== 'outbreak';
    G.food = clamp((G.food ?? 50) + (hot ? 50 : 40), 0, 100); G.water = clamp((G.water ?? 50) + 10, 0, 100); P.hp = Math.min(P.maxHp || 100, P.hp + (hot ? 15 : 8)); G.stam = 100;
    M.chow.t = G.t;
    c.toast(hot ? 'Chili mac, cornbread, peaches. Hot, at least. (+food, +health)' : 'Cold chili mac. You eat every bite. (+food)', 'good');
    if (M.carry === K) M.carry = null;
    c.later(() => { if (!M.carry) T.visible = false; }, 20);
  }, 1.0 + bites * 1.7 + 0.4);
}

// ================================================================ 32 · THE LAUNDRY
function registerLaundry() {
  A.registerSpot({
    id: 'prison.laundry', map: 'prison', radius: 1.3,
    where: () => M ? M.machines.map(m => { const P = frame(m.x, m.z, m.yaw); const [x, z] = P(0, 0.56); return { x, z, y: 0.76, yaw: m.yaw + Math.PI, floorY: 0, rec: m }; }) : [],
    label: c => { const m = c.rec, n = m.dryer ? 'dryer' : 'washer'; return !m.searched ? `Check the ${n}` : m.run > 0 ? `Stop the ${n}` : `Start the ${n}`; },
    sub: c => { const m = c.rec; return !m.searched ? 'people leave things in their pockets' : m.run > 0 ? `running · ${Math.ceil(m.run)} s` : c.world.powerOn === 0 ? 'no power' : 'loud — the dead come to the noise'; },
    canUse: (G, P, c) => c.rec.searched && c.rec.run <= 0 && c.world.powerOn === 0 ? 'Dead. The power\'s out in here.' : true,
    use(c) { const m = c.rec; if (!m.searched) searchMachine(c, m); else if (m.run > 0) { pressMachine(c, m); c.later(() => stopMachine(m), 0.3); } else { pressMachine(c, m); c.later(() => startMachine(c, m), 0.3); } },
  });
}
function pressMachine(c, m) {
  const P = frame(m.x, m.z, m.yaw); const [x, z] = P(0.32, 0.52);
  c.face(m.x, m.z); c.hands(1, { x, y: 1.3, z }, { inT: 0.25, hold: 0.2, out: 0.3, curl: 0.5 });
  c.later(() => c.SND.mech && c.SND.mech('switch', V(x, 1.3, z)), 0.25);
}
const FINDS = [[null, 34], ['bandage', 14], ['battery', 9], ['pills', 7], ['chips', 7], ['soda', 6], ['bar', 6], ['zlux', 12], ['cigs', 5]];
function searchMachine(c, m) {
  const P = frame(m.x, m.z, m.yaw); const [dx, dz] = P(0, 0.5);
  const h = c.pose('crouch', { enter: 0.4, back: 0.12 }); if (!h) return;
  c.face(m.x, m.z);
  c.later(() => { c.hands(1, { x: dx, y: 0.74, z: dz }, { inT: 0.3, hold: 1.0, out: 0.35, curl: 0.6 }); c.sound('r/door_open', V(dx, 0.76, dz), { n: 3, gain: 0.12, rate: 1.6, ref: 1.5 }); }, 0.35);
  c.later(() => c.sound('r/rummage', V(dx, 0.76, dz), { n: 29, gain: 0.5, ref: 1.5 }), 0.6);
  c.later(() => {
    m.searched = true;
    let tot = FINDS.reduce((s, f) => s + f[1], 0), r = Math.random() * tot, got = null;
    for (const [id, w] of FINDS) { r -= w; if (r <= 0) { got = id; break; } }
    const n = m.dryer ? 'dryer' : 'washer';
    if (got === 'zlux') { const amt = 5 + Math.floor(Math.random() * 4) * 5; c.addItem('zlux', amt); c.toast(`A few bills, washed soft as tissue, in a jumpsuit pocket (+${amt} zLux)`, 'good'); }
    else if (got === 'cigs') c.toast(`Half a pack of smokes in the ${n} — soaked. Useless.`, 'grey');
    else if (!got) c.toast(pick(['Wet jumpsuits. Socks. Nothing.', `Just towels in this ${n}.`, 'A sock with a bar of soap knotted in it. Somebody\'s weapon. You leave it.', 'Empty.']), 'grey');
    else { c.addItem(got, 1); c.toast(`Found in the ${n}: ${{ bandage: 'a clean towel — tears into a bandage', battery: 'batteries (somebody\'s radio)', pills: 'a twist of painkillers', chips: 'a bag of chips, dry', soda: 'a can of soda', bar: 'an energy bar' }[got] || got}`, 'good'); }
    if (h.on) h.leave('done');
  }, 1.55);
}
function startMachine(c, m) {
  if (m.run > 0) return;
  m.run = 45; m.noiseT = 0;
  const at = V(m.x, 0.8, m.z);
  m.snd = c.sound('act/p_washer', at, { loop: true, gain: m.dryer ? 0.7 : 0.85, rate: m.dryer ? 0.82 : 1, ref: 3, vary: 0.08 });
  M.lamps.setColorAt(m.i, new THREE.Color(m.dryer ? 0xffb030 : 0x40ff70)); M.lamps.instanceColor.needsUpdate = true;
  c.noise(at, 16);
  if (c.G.phase === 'outbreak') c.think(pick(['That\'ll pull them in.', 'Loud. Good — be somewhere else.', 'Ring the dinner bell.']), 2.2);
}
function stopMachine(m, quiet = false) {
  if (m.snd) { m.snd.stop(0.4); m.snd = null; }
  if (m.run > 0 && !quiet) A.sound('act/p_buzzer', V(m.x, 1.2, m.z), { gain: 0.35, ref: 3 });
  m.run = 0;
  if (M && M.lamps) { M.lamps.setColorAt(m.i, new THREE.Color(0x2a1a12)); if (M.lamps.instanceColor) M.lamps.instanceColor.needsUpdate = true; }
}
function stepLaundry(dt) {
  for (const m of M.machines) {
    if (m.run <= 0) continue;
    m.run -= dt; m.noiseT -= dt;
    if (!m.dryer) { m.ang += dt * (m.run < 8 ? 14 : 4.5); setDrum(m); }
    if (m.noiseT <= 0) { m.noiseT = 3; A.noise(V(m.x, 0.8, m.z), m.dryer ? 14 : 16); if (m.dryer) A.sound('r/bodyfall', V(m.x, 0.8, m.z), { n: 12, gain: 0.08, rate: 1.6, ref: 2 }); }
    if (m.run <= 0) stopMachine(m);
  }
}

// ================================================================ 33 · THE TOWER SEARCHLIGHTS
function registerTowers() {
  A.registerSpot({
    id: 'prison.searchlight', map: 'prison', radius: 1.4,
    where: () => TOWERS.map(T => { const P = frame(T.tx, T.tz, T.yaw); const [x, z] = P(-0.7, -1.8); const [lx, lz] = P(1.6, -1.6); return { x, z, y: 1.05, yaw: T.yaw + Math.PI, floorY: TOWER_Y, rec: { ...T, lamp: V(lx, TOWER_Y + 3.15, lz), P } }; }),
    label: 'Work the searchlight', sub: c => c.world.powerOn === 0 ? '' : 'it goes where you look',
    canUse: (G, P, c) => c.world.powerOn === 0 ? 'No power to the light.' : !M || M.search ? false : true,
    use(c) { startSearchlight(c); },
  });
}
function startSearchlight(c) {
  const T = c.rec, W = c.world;
  // the tower's own lamp record (W.lamps: it gets one of the pooled spot lights when it's the brightest near you)
  const L = (W.lamps || []).find(l => Math.abs(l.x - T.lamp.x) < 0.6 && Math.abs(l.z - T.lamp.z) < 0.6 && Math.abs(l.y - T.lamp.y) < 0.6);
  const S0 = { L, tx: L && L.tx, tz: L && L.tz, reach: L && L.reach, angle: L && L.angle, dist: L && L.dist, pow: L && L.pow };
  const [cx, cz] = T.P(0, 14), tgt = V(L ? L.tx : cx, 0, L ? L.tz : cz);
  const stick = (() => { const [x, z] = T.P(-0.7, -2.0); return V(x, TOWER_Y + 1.05, z); })(), edge = (() => { const [x, z] = T.P(-1.2, -1.85); return V(x, TOWER_Y + 1.0, z); })();
  const h = c.pose('stand', { enter: 0.4, prompt: () => ({ label: 'Let go of the light', sub: c.touch ? 'drag to aim it · move to step away' : 'look to aim it · WASD to step away', go: () => c.leave() }), onLeave: () => { endSearch(); } });
  if (!h) return;
  c.hands(1, stick, { inT: 0.35, hold: Infinity, curl: 1 }); c.hands(-1, edge, { inT: 0.45, hold: Infinity, curl: 0.6 });
  c.SND.mech && c.SND.mech('switch', stick);
  if (L) { L.reach = 1e5; L.angle = 0.2; L.dist = 110; L.pow = Math.max(L.pow || 1, 4.5); }
  M.search = { c, h, T, L, S0, tgt, lit: V().copy(tgt), seenT: 0, counted: 0, stick };
}
function endSearch() {
  const Q = M && M.search; if (!Q) return;
  M.search = null;
  if (Q.L) Object.assign(Q.L, { tx: Q.S0.tx, tz: Q.S0.tz, reach: Q.S0.reach, angle: Q.S0.angle, dist: Q.S0.dist, pow: Q.S0.pow });
  hideBeam();
}
function hideBeam() { if (M && M.beam) { M.beam.visible = false; M.pool.visible = false; } }
const sr = { ray: new THREE.Raycaster(), ndc: new THREE.Vector2(), v: V(), d: V() };
function stepSearch(dt) {
  const Q = M.search; if (!Q) return;
  if (!Q.h.on) { endSearch(); return; }
  const G = A.G, cam = A.camera;
  // where you look → a point on the ground (clamped: not under the tower, not past the woods)
  if (A.touch || !G.mouse || G.mouse.x == null || G.scoped) sr.ndc.set(0, 0); else sr.ndc.set(G.mouse.x / innerWidth * 2 - 1, -(G.mouse.y / innerHeight) * 2 + 1);
  sr.ray.setFromCamera(sr.ndc, cam);
  const r = sr.ray.ray;
  if (r.direction.y < -0.02) { const k = -r.origin.y / r.direction.y; Q.tgt.set(r.origin.x + r.direction.x * k, 0, r.origin.z + r.direction.z * k); }
  else Q.tgt.set(r.origin.x + r.direction.x * 90, 0, r.origin.z + r.direction.z * 90);
  const base = Q.T, dx = Q.tgt.x - base.tx, dz = Q.tgt.z - base.tz, d = Math.hypot(dx, dz);
  if (d < 10) { Q.tgt.x = base.tx + dx / (d || 1) * 10; Q.tgt.z = base.tz + dz / (d || 1) * 10; } else if (d > 120) { Q.tgt.x = base.tx + dx / d * 120; Q.tgt.z = base.tz + dz / d * 120; }
  // a heavy lamp on a yoke: it swings after your aim, it doesn't snap
  const k = 1 - Math.exp(-dt * 3.2); Q.lit.x += (Q.tgt.x - Q.lit.x) * k; Q.lit.z += (Q.tgt.z - Q.lit.z) * k;
  const lamp = base.lamp;
  if (Q.L) { Q.L.tx = Q.lit.x; Q.L.tz = Q.lit.z; }
  // the pooled real spot light that has this lamp: aim it now (the world re-aims only twice a second)
  if (!M.spots || M.spotsT !== M.token) { M.spots = []; A.scene.traverse(o => { if (o.isSpotLight) M.spots.push(o); }); M.spotsT = M.token; }
  for (const pl of M.spots) if (pl.userData.lamp === Q.L) { pl.target.position.set(Q.lit.x, 0, Q.lit.z); pl.target.updateMatrixWorld(); }
  // the beam through the air and its pool on the ground
  const night = clamp((0.6 - (A.world.daylight ?? 1)) * 2.5, 0, 1);
  sr.d.set(Q.lit.x - lamp.x, -lamp.y, Q.lit.z - lamp.z); const L2 = sr.d.length(); sr.d.divideScalar(L2);
  const B = M.beam; B.visible = true; B.position.copy(lamp); B.quaternion.setFromUnitVectors(UP, sr.d.clone().negate()); const rad = Math.tan(0.13) * L2; B.scale.set(rad, L2, rad);
  B.material.uniforms.k.value = 0.03 + night * 0.16;
  const Pm = M.pool; Pm.visible = true; Pm.position.set(Q.lit.x, 0.07, Q.lit.z); const ps = rad * 2.4 / Math.max(0.35, -sr.d.y); Pm.scale.set(ps, 1, rad * 2.4); Pm.rotation.y = Math.atan2(sr.d.x, sr.d.z); Pm.material.opacity = 0.06 + night * 0.3;
  // anything walking in the light
  Q.seenT -= dt;
  if (Q.seenT <= 0) {
    Q.seenT = 0.6; let n = 0;
    for (const u of zList()) { if (!u || !u.alive || !u.active) continue; if (Math.hypot(u.s.pos.x - Q.lit.x, u.s.pos.z - Q.lit.z) < rad * 1.3) n++; }
    if (n > 0 && n !== Q.counted && G.phase === 'outbreak') Q.c.think(n === 1 ? 'One of them. In the light.' : `${n} of them down there.`, 1.6);
    Q.counted = n; Q.n = n;
  }
  M.hudOwner = 'search'; hud(`<b>Tower ${base.n} searchlight</b>${Q.n ? ` · <b>${Q.n}</b> in the light` : ''}<br>${night < 0.3 ? 'daylight: the beam barely shows' : 'sweep the compound'}`);
}
const zList = () => { try { return (window.ZA && window.ZA.Z && window.ZA.Z.list) || []; } catch { return []; } };

// ================================================================ 34 / 35 · CONTROL: THE PA, THE CELL DOORS
function registerControl() {
  A.registerSpot({
    id: 'prison.pa', map: 'prison', radius: 1.4,
    where: [{ x: CONTROL.pa.x, z: CONTROL.pa.z, y: 1.15, yaw: Math.PI / 2, floorY: 0 }],
    label: 'Make a PA announcement', sub: c => c.world.powerOn === 0 ? '' : 'the speakers carry — the dead come to them',
    canUse: (G, P, c) => c.world.powerOn === 0 ? 'Dead air. No power.' : M && M.paT && G.t < M.paT ? 'The system\'s still squealing. Give it a moment.' : true,
    use(c) { paAnnounce(c); },
  });
  A.registerSpot({
    id: 'prison.cells', map: 'prison', radius: 1.4,
    where: [{ x: CONTROL.cells.x, z: CONTROL.cells.z, y: 1.1, yaw: Math.PI / 2, floorY: 0 }],
    label: 'Cell door control panel', sub: 'rack the block doors open or shut',
    canUse: (G, P, c) => c.world.powerOn === 0 ? 'The panel\'s dark. No power.' : true,
    use(c) { cellPanel(c); },
  });
}
const LINES = [
  ['count', 'Count time. All inmates return to your cells for count.'],
  ['chow', 'Chow line is open. Dining hall, by tier.'],
  ['yard', 'Yard is open. Yard is open.'],
  ['lock', 'LOCKDOWN. All inmates, on the ground. Lockdown.'],
  ['help', 'This is Control. Any staff, any survivors — make your way to Administration.'],
];
function paAnnounce(c) {
  const mic = V(CONTROL.pa.x + 0.09, 1.345, CONTROL.pa.z), btn = V(CONTROL.pa.x + 0.4, 1.04, CONTROL.pa.z + 0.2);
  const h = c.pose('stand', { enter: 0.35 }); if (!h) return;
  c.hands(1, btn, { inT: 0.35, hold: Infinity, curl: 0.5 });
  c.minigame(host => {
    host.title('PA system — Control 1');
    let zone = 'yard', line = null;
    const lab = t => { const d = document.createElement('div'); d.style.cssText = 'align-self:stretch;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#ffd27a'; d.textContent = t; host.el.appendChild(d); };
    const wrap = () => { const d = document.createElement('div'); d.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:center;align-self:stretch'; host.el.appendChild(d); return d; };
    lab('Speakers'); const zr = wrap();
    const zb = {}; for (const [id, name] of ZONES) { const b = host.button(name, () => { zone = id; for (const k in zb) zb[k].style.outline = k === zone ? '2px solid #ffd27a' : ''; }); zr.appendChild(b); zb[id] = b; }
    zb.yard.style.outline = '2px solid #ffd27a';
    lab('Say'); const lr = wrap(); lr.style.flexDirection = 'column';
    for (const [id, text] of LINES) { const b = host.button(`“${text}”`, () => { line = [id, text]; host.close({ zone, line }); }); b.style.fontSize = '15px'; b.style.textAlign = 'left'; lr.appendChild(b); }
    host.foot('Every speaker in the zone plays it. Anything that can hear will come.');
    host.onKey((code, down) => { if (!down) return; const n = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3, Digit5: 4 }[code]; if (n != null) host.close({ zone, line: LINES[n] }); });
  }, { title: 'PA' }).then(r => {
    if (!r) { if (h.on) h.leave('done'); return; }
    // key the mic: the chime goes out of every speaker in that zone; you lean in and say it
    c.hands(-1, mic, { inT: 0.3, hold: 2.6, out: 0.4, curl: 0.4 });
    c.sound('r/hit_punch', btn, { n: 24, gain: 0.05, rate: 2, ref: 1 });
    const spk = SPEAKERS[r.zone] || [];
    c.sound('act/sd_chime', V(CONTROL.pa.x, 2.4, CONTROL.pa.z), { gain: 0.35, ref: 2 });
    for (const [x, y, z] of spk) { c.sound('act/sd_chime', V(x, y, z), { gain: 1, ref: 14, delay: 0.05 }); }
    c.later(() => { c.toast(`PA, ${ZONES.find(z => z[0] === r.zone)[1]}: “${r.line[1]}”`, 'grey'); for (const [x, y, z] of spk) c.noise(V(x, 0, z), r.zone === 'yard' ? 60 : 40); }, 1.4);
    M.paT = c.G.t + 12;
    if (c.G.phase === 'outbreak') c.later(() => c.think(r.zone === 'yard' ? 'Every one of them in earshot is heading for the yard now.' : 'That\'ll draw them. Hope nobody I like is in there.', 3), 3.5);
    c.later(() => { if (h.on) h.leave('done'); }, 2.4);
  });
}
function cellPanel(c) {
  const W = c.world, groups = DOOR_GROUPS.map(g => ({ ...g, doors: W.doors.filter(D => !D.broken && g.f(D)) }));
  const panel = V(CONTROL.cells.x + 0.42, 1.08, CONTROL.cells.z);
  const h = c.pose('stand', { enter: 0.35 }); if (!h) return;
  c.hands(1, panel, { inT: 0.35, hold: Infinity, curl: 0.3 });
  const isOpen = g => g.doors.length && g.doors.filter(D => D.want > 0.5).length >= g.doors.length / 2;
  const actions = [];
  c.minigame(host => {
    host.title('Cell door control');
    const list = document.createElement('div'); list.style.cssText = 'display:flex;flex-direction:column;gap:8px;align-self:stretch'; host.el.appendChild(list);
    const render = () => {
      list.innerHTML = '';
      for (const g of groups) {
        const row = document.createElement('div'); row.style.cssText = 'display:flex;align-items:center;gap:10px;justify-content:space-between;flex-wrap:wrap;padding:6px 8px;border:1px solid rgba(255,255,255,.12);border-radius:6px';
        const open = isOpen(g), nm = document.createElement('div'); nm.innerHTML = `<b style="font-size:18px">${g.name}</b><br><span style="font-size:13px;color:${open ? '#8fe08a' : '#ff8a70'}">● ${g.doors.length ? (open ? 'OPEN' : 'SECURED') : 'NO SIGNAL'} · ${g.doors.length} doors</span>`;
        row.appendChild(nm);
        if (g.doors.length) row.appendChild(host.button(open ? 'Rack shut' : 'Rack open', () => { const want = !isOpen(g); for (const D of g.doors) D.want = want ? 1 : 0; actions.push([g, want]); render(); }));
        list.appendChild(row);
      }
    };
    render();
    host.foot('Doors take a hit before they give. Shut ones keep the dead in (or out).');
    const done = host.button('Done', () => host.close(true)); host.el.appendChild(done);
    host.onKey((code, down) => { if (down && (code === 'Enter' || code === 'KeyE')) host.close(true); });
  }, { title: 'Cell doors' }).then(() => {
    // what you switched: the doors move (and other players see it), the rack buzzer and the bang of steel at each
    const last = new Map(); for (const [g, want] of actions) last.set(g, want);
    for (const [g, want] of last) {
      for (const D of g.doors) { W.setDoor(D, want); try { c.MP && c.MP.door && c.MP.door(D, want); } catch { } }
      const pts = g.doors.slice(0, 3);
      pts.forEach((D, i) => { c.sound('act/p_buzzer', V(D.x, 2.4, D.z), { gain: 0.7, ref: 6, delay: i * 0.05 }); c.sound('r/door_bang', V(D.x, 1.2, D.z), { n: 9, gain: 0.5, ref: 5, delay: 0.6 + i * 0.12 }); c.noise(V(D.x, 0, D.z), 14); });
    }
    if (last.size) { c.sound('act/p_buzzer', panel, { gain: 0.3, ref: 1.5 }); c.toast([...last].map(([g, w]) => `${g.name}: ${w ? 'open' : 'shut'}`).join(' · '), 'grey'); }
    if (h.on) h.leave('done');
  });
}

// ================================================================ 36 · EVERYTHING ELSE IN BLACKWATER [all]
// "I said EVERYTHING, not just the main stuff": every bunk (top ones too), every cell's shelf, photo and footlocker,
// the segregation cells, the hospital beds and the exam table, every desk chair and computer, the booth stools and
// visiting phones, the lobby benches, the picnic tables, the warden's couch and bookcases, every wall clock,
// extinguisher, notice board and breaker panel, the CCTV, the kitchen's ranges / sinks / fryers / steam kettles /
// dishwasher, the laundry's folding tables and carts, the sump pumps, the shop's vises, lathe, drill press and tool
// boards, the metal detector and the X-ray belt, the sally-port button, the tower radios, both rims and the court's
// loose ball. Plain kinds go into world.furn / world.containers so common.js treats them like every other one
// (every bunk lies down the same, every sink runs the same); prison-only things are spots here.
// Positions come from the map plan (maps/prison.js): built once, nothing scans the scene per frame.
const BLOCKS = [{ id: 'A', cx: -70, cz: -5, yr: 1 }, { id: 'B', cx: 70, cz: -5, yr: -1 }];
const forCells = fn => { for (const B of BLOCKS) for (const r of [-1, 1]) for (const y0 of [0, 3.4]) for (let k = 0; k < 24; k++) { if (!(y0 > 0) && r === B.yr && k === 18) continue; fn(B, r, y0, k, B.cz - 36 + 3 * k); } };
const SEG = Array.from({ length: 6 }, (_, i) => ({ i, cx: -9 + i * 3.6, z: -44 }));
const UY = 3.8;
// desks (x, z, yaw as the kit built them: the sitter is at local +z, facing −z)
const DESKS = [
  { id: 'seg', x: 9, z: -40.4, yaw: Math.PI, name: 'the log computer' },
  { id: 'hale', x: 33, z: -71, yaw: Math.PI, name: 'Dr. Hale\'s computer' },
  { id: 'crib', x: 79, z: -86.8, yaw: 0, name: 'the tool crib computer' },
  { id: 'okafor', x: 12, z: 85, yaw: -Math.PI / 2, name: 'Sgt. Okafor\'s computer' },
];
// wall things: [x, y (over the floor), z, the way the wall faces (into the room)]
const CLOCKS = [[-73.2, 3.0, -44.8, 0], [66.8, 3.0, -44.8, 0], [-52.14, 3.2, -78, -Math.PI / 2], [-2.14, 3.0, -74, -Math.PI / 2], [39.84, 2.7, -81.2, -Math.PI / 2], [81.84, 3.6, -76, -Math.PI / 2], [12.84, 2.6, -42.6, -Math.PI / 2]];
const EXTS = [[-52.14, 0.95, -75, -Math.PI / 2], [-41.84, 0.95, -76.5, Math.PI / 2], [39.84, 0.95, -83, -Math.PI / 2], [52.14, 0.95, -74, Math.PI / 2], [12.84, 0.95, -40.5, -Math.PI / 2]];
const NOTICES = [
  { k: 'dayroom', x: -64.8, y: 1.85, z: -44.75, wy: 0 }, { k: 'dayroom', x: 75.2, y: 1.85, z: -44.75, wy: 0 },
  { k: 'count', x: -70, y: 3.1, z: -44.78, wy: 0 }, { k: 'count', x: 70, y: 3.1, z: -44.78, wy: 0 },
  { k: 'gym', x: 8.5, y: 1.6, z: 9.64, wy: 0 },
  { k: 'laundry', x: -52.17, y: 1.5, z: -81.5, wy: -Math.PI / 2 },
  { k: 'dining', x: -41.8, y: 1.5, z: -72, wy: Math.PI / 2 }, { k: 'kitchen', x: -41.8, y: 1.9, z: -82.9, wy: Math.PI / 2 },
];
const PANELS = [[-52.3, 1.65, -72.8, -Math.PI / 2], [52.3, 1.75, -70.5, Math.PI / 2]];
const PICNIC = [[6, 50], [14, 52], [22, 50], [-6, 52], [-14, 50]];
const CARTS = [[-70.5, -72], [-55.5, -84], [-55, -74]];
const BENCHES_W = [[59, -82], [65, -82], [71, -82], [59, -76], [65, -76], [71, -76]];
MESS.push([-9, 79, 0], [-9, 85, 0], [-9, 90, 0]);   // [all] the visiting room's contact tables (same stools, same chow)

let X = null;   // this build's bits for section 36

// ---------------------------------------------------------------- records and containers (in the build, deduped)
function buildAll(K) {
  const W = K.W; if (!W) return;
  X = { token: BUILD, MAT: K.MAT, hidden: [], ballHid: false, det: null };
  const houseAt = (x, z, fy) => { try { return W.houseAt ? W.houseAt(x, z, fy + 0.5) || null : null; } catch { return null; } };
  const R = (kind, x, z, y, yaw, o = {}) => {
    if (!W.furnRec) return null;
    const fy = o.floorY || 0;
    if ((W.furn || []).some(r => r.kind === kind && Math.abs((r.floorY || 0) - fy) < 0.5 && Math.abs((r.y || 0) - y) < 0.3 && Math.hypot(r.x - x, r.z - z) < 0.3)) return null;   // (recorded already)
    return W.furnRec(kind, x, z, y, yaw, { house: houseAt(x, z, fy), ...o });
  };
  const C = (kind, x, z, y, label, yaw, o = {}) => {
    const fy = o.floorY || 0;
    if (W.containers.some(c => Math.abs((c.floorY || 0) - fy) < 0.5 && Math.hypot(c.x - x, c.z - z) < 0.45)) return null;
    return (K.container || W.container)(kind, x, z, y, label, yaw, houseAt(x, z, fy), o);
  };
  // ---- the cells: the TOP bunk too, the paperback on the shelf, the footlocker under every bunk (half had none)
  forCells((B, r, y0, k, z0) => {
    const bx = B.cx + r * 11.95;
    R('bunk', bx, z0 + 0.58, 1.53, Math.PI / 2, { floorY: y0, w: 0.78, l: 1.95, name: 'the top bunk', edge: [bx + 0.25, z0 + 1.02] });
    R('books', B.cx + r * 13.6, z0 + 1.45, 1.66, r > 0 ? Math.PI / 2 : -Math.PI / 2, { floorY: y0, name: 'a paperback off the shelf' });
    C(k % 3 ? 'dresser' : 'nightstand', B.cx + r * 10.7, z0 + 0.55, 0.3, 'Footlocker', r * Math.PI / 2, { floorY: y0 });
  });
  // ---- segregation: the concrete bunk, its edge, the steel toilet-sink, under the bunk
  for (const s of SEG) {
    const tx = s.cx + 1.1, tz = s.z - 5.85;
    R('bunk', s.cx - 1.1, s.z - 4.875, 0.53, Math.PI, { w: 0.9, l: 1.95, name: 'the concrete bunk', edge: [s.cx - 0.42, s.z - 4.6] });
    R('chair', s.cx - 0.75, s.z - 4.5, 0.53, Math.PI / 2, { name: 'the edge of the bunk' });
    R('toilet', tx, tz + 0.42, 0.41, 0, { name: 'the steel toilet', lever: [tx - 0.25, tz + 0.32], leverY: 0.75 });
    R('sink', tx, tz + 0.22, 0.97, Math.PI, { tap: [tx + 0.12, tz + 0.08], tapY: 1.0 });
    C('dresser', s.cx - 1.1, s.z - 3.6, 0.3, 'Under the bunk', 0);
  }
  // ---- the infirmary: eight hospital beds (head to the north wall), the exam table, the exam room sink, the wall
  // medicine cabinets, the staff lockers
  for (let i = 0; i < 8; i++) R('bunk', 11 + i * 3.6, -88.5, 0.74, Math.PI, { w: 0.9, l: 2.0, name: i === 0 ? 'patient zero\'s bed' : 'the hospital bed', edge: [11 + i * 3.6, -87.35] });   // [all-i] the spot on the open foot of the bed (its frame is solid), like every bunk
  R('bed', 24, -72.6, 0.96, -Math.PI / 2, { w: 0.7, l: 2.3, name: 'the exam table' });
  R('sink', 28.57, -69.9, 0.9, Math.PI / 2, { tap: [28.83, -70.06], tapY: 1.1, name: 'the exam room sink' });
  C('medicine', 8.75, -75.5, 1.2, 'Medicine cabinet', Math.PI / 2);
  C('medicine', 39.25, -85.5, 1.2, 'Medicine cabinet', -Math.PI / 2);
  C('closet', 37, -68.0, 1.0, 'Staff lockers', Math.PI);
  // ---- desk chairs (sit), the kitchen's six ranges and two sinks
  for (const D of DESKS) { const P = frame(D.x, D.z, D.yaw), [x, z] = P(0, 0.75); R('chair', x, z, 0.5, D.yaw + Math.PI, { name: 'the desk chair' }); }
  for (const px of [-35.2, -33.0, -30.8]) for (const dx of [-0.5, 0.5]) R('stove', px + dx, -89.3, 0.95, Math.PI, { gas: true, hobY: 0.93, name: 'the range' });
  for (const sz of [-85.2, -87.0]) R('sink', -41.51, sz, 0.9, -Math.PI / 2, { tap: [-41.78, sz + 0.2], tapY: 1.1, name: 'the pot sink' });
  // ---- Administration: the lobby benches, the visiting booths' stools, the warden's chair, couch and bookcases;
  // records' filing cabinets
  for (const bz of [82, 84]) for (const bx of [-4.5, -3.5]) R('bench', bx, bz, 0.45, 0, { name: 'the lobby bench' });
  for (let i = 0; i < 5; i++) for (const sd of [-1, 1]) R('stool', -14 + sd * 0.8, 75.75 + i * 2.8, 0.47, sd < 0 ? Math.PI / 2 : -Math.PI / 2, { name: 'the booth stool' });
  R('chair', 14, 86.95, 0.5, Math.PI, { floorY: UY, name: 'the warden\'s chair' });
  for (const sx of [18.5, 19.25, 20.0]) R('sofa', sx, 81.75, 0.45, 0, { floorY: UY, name: 'the warden\'s couch' });
  for (const bz of [75.4, 78.0]) for (const sd of [-1, 1]) for (let k = 0; k < 6; k++) R('books', 9 + k * 2, bz + sd * 0.38, 1.3, sd > 0 ? Math.PI : 0, { floorY: UY, name: 'a book off the warden\'s shelves' });
  for (const fz of [76.2, 78.2, 80.2]) C('cabinet', -21, fz, 0.9, 'Filing cabinet', Math.PI / 2, { floorY: UY });
  // ---- the shop: a tool drawer in every workbench pedestal; the laundry carts are searched by hand (a spot)
  for (const [wx, wz] of BENCHES_W) C('shed', wx, wz + 0.4, 0.95, 'Workbench tool drawer', 0);
  // ---- the yard's picnic tables (each was set down a little askew: its yaw is on its collision box), the dock's edge
  for (const [tx, tz] of PICNIC) {
    const b = (W.boxes || []).find(o => Math.abs(o.x - tx) < 0.01 && Math.abs(o.z - tz) < 0.01 && Math.abs(o.hx - 1.1) < 0.01 && Math.abs(o.hz - 0.4) < 0.01);
    const ty = b ? b.yaw : 0, P = frame(tx, tz, ty);
    for (const e of [-0.85, 0.85]) for (const lx of [-0.5, 0.5]) { const [x, z] = P(lx, e); R('bench', x, z, 0.45, e < 0 ? ty : ty + Math.PI, { name: 'the picnic bench' }); }
  }
  R('seat', -145, -80.95, 0.42, Math.PI, { name: 'the edge of the dock' });
  // per frame: the loose ball's pick-up spot follows the ball; the metal detector notices you walk through it
  const token = BUILD;
  A.tick(dt => { if (token !== BUILD || !X) return false; if (A.map === 'prison' && A.G && A.P) { try { allTick(dt); } catch (e) { console.error('[act] prison all', e); } } return true; });
}

// hide a small piece of the merged / instanced scenery (the court's loose ball, an extinguisher lifted off its
// bracket): every triangle wholly inside the box collapses to a point. Returns restore(). Runs once per use, only over
// meshes of the given materials whose bounds reach the box.
function hideRegion(cx, cy, cz, hx, hy, hz, mats) {
  const lo = V(cx - hx, cy - hy, cz - hz), hi = V(cx + hx, cy + hy, cz + hz), bb = new THREE.Box3(lo, hi), saved = [];
  const inB = (x, y, z) => x >= lo.x && x <= hi.x && y >= lo.y && y <= hi.y && z >= lo.z && z <= hi.z;
  const mm = new THREE.Matrix4(), pv = V(), sv = V(), qv = new THREE.Quaternion(), sb = new THREE.Sphere();
  A.scene.traverse(o => {
    if (!o.isMesh || !o.geometry || !mats.includes(o.material)) return;
    if (o.isInstancedMesh) {
      for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, mm); mm.decompose(pv, qv, sv); pv.applyMatrix4(o.matrixWorld); if (!inB(pv.x, pv.y, pv.z) || sv.lengthSq() < 1e-8) continue; saved.push({ o, i, m: mm.clone() }); o.setMatrixAt(i, mm.makeScale(0, 0, 0)); o.instanceMatrix.needsUpdate = true; }
      return;
    }
    const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
    sb.copy(g.boundingSphere).applyMatrix4(o.matrixWorld); if (!bb.intersectsSphere(sb)) return;
    const pa = g.attributes.position, A0 = pa.array, idx = g.index ? g.index.array : null, n = idx ? idx.length : pa.count;
    const wv = i => { pv.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld); return inB(pv.x, pv.y, pv.z); };
    const hit = new Set();
    for (let t = 0; t + 2 < n; t += 3) { const a = idx ? idx[t] : t, b = idx ? idx[t + 1] : t + 1, c = idx ? idx[t + 2] : t + 2; if (wv(a) && wv(b) && wv(c)) { hit.add(a); hit.add(b); hit.add(c); } }
    if (!hit.size) return;
    const first = [...hit][0], keep = [A0[first * 3], A0[first * 3 + 1], A0[first * 3 + 2]], old = [];
    for (const i of hit) { old.push([i, A0[i * 3], A0[i * 3 + 1], A0[i * 3 + 2]]); A0[i * 3] = keep[0]; A0[i * 3 + 1] = keep[1]; A0[i * 3 + 2] = keep[2]; }
    pa.needsUpdate = true; saved.push({ o, old });
  });
  return () => { for (const s of saved) { if (s.old) { const A0 = s.o.geometry.attributes.position.array; for (const [i, x, y, z] of s.old) { A0[i * 3] = x; A0[i * 3 + 1] = y; A0[i * 3 + 2] = z; } s.o.geometry.attributes.position.needsUpdate = true; } else { s.o.setMatrixAt(s.i, s.m); s.o.instanceMatrix.needsUpdate = true; } } };
}

function allTick(dt) {
  if (!M) return;
  const b = M.ball;
  // the court's second ball (merged into the court when it was built) goes: there's one ball, the live one, and it
  // starts where that one lay
  if (!X.ballHid && A.scene) {
    X.ballHid = true;
    try { hideRegion(-21, 0.12, 23, 0.14, 0.14, 0.14, [X.MAT.orange]); } catch (e) { console.error(e); }
    if (b && b.rest && !b.held && b.pos.distanceTo(b.home) < 0.05) { b.pos.set(-21, b.r, 23); b.mesh.position.copy(b.pos); }
  }
  // "Pick up the basketball" is wherever the ball is
  if (!X.ballI || (X.ballN = (X.ballN || 0) + 1) % 90 === 0) X.ballI = A.find.spots('prison.ball')[0];
  const I = X.ballI;
  if (I && b) { I.x = b.pos.x; I.z = b.pos.z; I.y = Math.max(0.12, b.pos.y); }
  // the metal detector in the lobby: walk through it with anything metal and it goes off
  const S = A.P && A.P.s; if (!S) return;
  const inArch = Math.abs(S.pos.x) < 1.05 && Math.abs(S.pos.z - 88) < 0.35 && (S.gy || 0) < 0.5;
  if (inArch && !X.det && A.world.powerOn !== 0) { X.det = true; detectorBeep(); } else if (!inArch && Math.abs(S.pos.z - 88) > 0.8) X.det = false;
}
function metalOn(G) { const inv = (G && G.inv) || {}; return ['pistol', 'shotgun', 'sniper', 'knife', 'machete', 'axe', 'crowbar', 'keys', 'ammo9', 'shells', 'rifleAmmo', 'keycardRed', 'keycardBlue', 'keycardGreen', 'keycardGold', 'sewerKey', 'flashlight', 'battery'].filter(k => (inv[k] || 0) > 0); }
function detectorBeep() {
  const at = V(0, 2.2, 88);
  if (metalOn(A.G).length) { A.sound('act/sd_beep_long', at, { gain: 0.8, ref: 5 }); A.noise(at, 14); }
  else A.sound('act/sd_beep', at, { gain: 0.35, ref: 3 });
}

// ---------------------------------------------------------------- small shared pieces
// a soft puff of spray / steam (a few sprites, pooled, fading as they grow)
let PUFF = null;
function puff(p, v, { n = 3, col = 0xffffff, life = 1.4, s0 = 0.12, s1 = 0.9, a = 0.5, rise = 0.2 } = {}) {
  if (!PUFF) {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d'), rg = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    rg.addColorStop(0, 'rgba(255,255,255,0.9)'); rg.addColorStop(0.5, 'rgba(255,255,255,0.35)'); rg.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = rg; g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(cv);
    PUFF = { list: Array.from({ length: 48 }, () => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0 })); s.visible = false; s.frustumCulled = false; A.scene.add(s); return { s, t: 0, life: 1, v: V(), s0: 0, s1: 1, a: 0.5, rise: 0 }; }), i: 0, on: false };
  }
  if (!PUFF.list[0].s.parent) for (const q of PUFF.list) A.scene.add(q.s);   // (a new map's scene)
  for (let k = 0; k < n; k++) {
    const q = PUFF.list[PUFF.i++ % PUFF.list.length];
    q.s.position.set(p.x + rnd(-0.03, 0.03), p.y + rnd(-0.03, 0.03), p.z + rnd(-0.03, 0.03)); q.v.set(v.x * rnd(0.8, 1.2) + rnd(-0.2, 0.2), v.y + rnd(-0.1, 0.1), v.z * rnd(0.8, 1.2) + rnd(-0.2, 0.2));
    q.t = 0; q.life = life * rnd(0.8, 1.2); q.s0 = s0; q.s1 = s1; q.a = a; q.rise = rise; q.s.material.color.set(col); q.s.visible = true;
  }
  if (!PUFF.on) { PUFF.on = true; A.tick(dt => { let live = 0; for (const q of PUFF.list) { if (!q.s.visible) continue; q.t += dt; const k = q.t / q.life; if (k >= 1) { q.s.visible = false; continue; } live++; q.v.multiplyScalar(Math.max(0, 1 - dt * 2.2)); q.v.y += q.rise * dt; q.s.position.addScaledVector(q.v, dt); q.s.scale.setScalar(lerp(q.s0, q.s1, Math.sqrt(k))); q.s.material.opacity = q.a * (1 - k) * Math.min(1, k * 8); } if (!live) { PUFF.on = false; return false; } return true; }); }
}
// a terminal screen (a computer, the CCTV): green text on black
function screen(c, title, html, foot = '') {
  return c.minigame(host => {
    host.title(title);
    const d = document.createElement('div');
    d.style.cssText = 'align-self:stretch;max-width:560px;margin:0 auto;font:14px/1.5 ui-monospace,Menlo,Consolas,monospace;color:#a6ffbc;background:#04120a;border:1px solid #1f5a33;border-radius:6px;padding:12px 14px;white-space:pre-wrap;word-break:break-word;box-shadow:inset 0 0 28px rgba(60,255,120,.14)';
    d.innerHTML = html; host.el.appendChild(d);
    host.el.appendChild(host.button('Done', () => host.close(true)));
    host.foot(foot || (c.touch ? '' : 'E or Esc to close'));
    host.onKey((code, down) => { if (down && (code === 'KeyE' || code === 'Enter' || code === 'Space')) host.close(true); });
  }, { title });
}
// a sheet of paper (a notice board): dark ink on paper, a tip in green under it
function paper(c, title, lines, tip) {
  return c.minigame(host => {
    host.title(title);
    const d = document.createElement('div');
    d.style.cssText = 'align-self:stretch;max-width:480px;margin:0 auto;font:16px/1.5 Georgia,serif;color:#2a2418;background:#efe7d2;border-radius:4px;padding:14px 16px;box-shadow:0 6px 18px rgba(0,0,0,.4)';
    d.innerHTML = lines.map(l => `<div>· ${esc(l)}</div>`).join('');
    host.el.appendChild(d);
    if (tip) { const t = document.createElement('div'); t.style.cssText = 'max-width:480px;font:14px/1.4 Oswald,system-ui,sans-serif;color:#bfe8b0'; t.textContent = '✎ ' + tip; host.el.appendChild(t); }
    host.el.appendChild(host.button('OK', () => host.close(true)));
    host.foot(c.touch ? '' : 'E or Esc to close');
    host.onKey((code, down) => { if (down && (code === 'KeyE' || code === 'Enter' || code === 'Space')) host.close(true); });
  }, { title });
}
const esc = s => String(s).replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[ch]);
const hhmm = G => { const h = ((G.hour ?? 12) % 24 + 24) % 24, hh = Math.floor(h), mm = Math.floor((h - hh) * 60); return `${(hh + 11) % 12 + 1}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'AM' : 'PM'}`; };
const powered = c => c.world.powerOn !== 0;
// press a button / flip a switch: a hand to it, a click
function press(c, p, side = 1) { c.hands(side, p, { inT: 0.25, hold: 0.2, out: 0.3, curl: 0.5 }); c.later(() => c.SND.mech && c.SND.mech('switch', V(p.x, p.y, p.z)), 0.25); }
const S0 = c => ({ x: c.S.pos.x, z: c.S.pos.z });   // where you stood (where you step back to)
const spot = def => A.registerSpot({ map: 'prison', ...def });

// ---------------------------------------------------------------- the spots
function registerAll() {
  // ---- a photo taped up in every cell
  const PHOTOS = ['a little girl holding up a fish almost as big as she is', 'a woman on a porch swing, laughing at whoever took it', 'a birthday cake with way too many candles', 'two boys in matching Little League uniforms', 'a dog in a Santa hat. It does not look happy about it', 'a pickup with JUST MARRIED on the tailgate', 'a beach. On the back, in pencil: COME HOME', 'a baby asleep on a big man\'s chest'];
  spot({
    id: 'prison.photo', radius: 1.9, bias: -0.04, los: false,
    canUse: (G, P, c) => { const S = c.S, W = c.world, I = c.spot; if (!W.los || !S) return true; const nx = -Math.sin(I.yaw), nz = -Math.cos(I.yaw); return W.los(new THREE.Vector3(S.pos.x, (S.gy || 0) + 1.15, S.pos.z), new THREE.Vector3(I.x + nx * 0.4, I.floorY + 1.6, I.z + nz * 0.4)); },   // (your own cell: the top bunk's frame doesn't hide it)   // [all-i] the photo you look up at wins over the bunk below it; the point stands just proud of the wall
    where: () => { const o = []; forCells((B, r, y0, k, z0) => o.push({ x: B.cx + r * 13.71, z: z0 + 0.51, y: 1.85, yaw: r > 0 ? Math.PI / 2 : -Math.PI / 2, floorY: y0, rec: { n: (k * 7 + (r > 0 ? 3 : 0) + (y0 > 0 ? 5 : 0) + (B.id === 'B' ? 1 : 0)) % PHOTOS.length } })); return o; },
    label: 'Look at the photo', sub: 'taped to the wall',
    use(c) {
      c.face(); c.hands(1, { x: c.at.x - Math.sin(c.spot.yaw) * 0.03, y: c.at.y - 0.08, z: c.at.z - Math.cos(c.spot.yaw) * 0.03 }, { inT: 0.4, hold: 1.4, out: 0.4, curl: 0.2 });
      c.later(() => c.sound('act/page', c.at, { n: 3, gain: 0.25, rate: 1.3, ref: 1 }), 0.4);
      c.think(`A photo: ${PHOTOS[c.rec.n]}.`, 3.5);
    },
  });
  // ---- every wall clock
  spot({
    id: 'prison.clock', radius: 3.2, los: false,   // [all-i] a clock up by the ceiling: seen from right under it too (the check is to a point below it, on your side of the wall)
    canUse: (G, P, c) => { const S = c.S, W = c.world, I = c.spot; if (!W.los || !S) return true; const dx = S.pos.x - I.x, dz = S.pos.z - I.z, L = Math.hypot(dx, dz) || 1, k = Math.min(0.3, L * 0.5);
      return W.los(new THREE.Vector3(S.pos.x, (S.gy || 0) + 1.15, S.pos.z), new THREE.Vector3(I.x + dx / L * k, I.floorY + Math.min(I.y, 2.2), I.z + dz / L * k)) ? true : false; },
    where: CLOCKS.map(([x, y, z, wy]) => ({ x, z, y, yaw: wy + Math.PI, floorY: 0 })),
    label: 'Check the time', sub: c => hhmm(c.G),
    use(c) {
      c.face(); c.anim('Interact', { up: true });
      const h = c.G.hour ?? 12, pre = c.G.phase !== 'outbreak';
      const tail = pre ? (h < 11.5 ? 'Count\'s at 11:30.' : h < 16 ? 'Next count\'s at four.' : h < 21.5 ? 'Count at 9:30, then lights out.' : 'Lights out.') : (h >= 19 || h < 6 ? 'Dark soon. Or dark already.' : 'Still daylight. Use it.');
      c.think(`${hhmm(c.G)}. ${tail}`, 3);
    },
  });
  // ---- every fire extinguisher: lift it off the bracket, turn round, spray, hang it back
  spot({
    id: 'prison.ext', radius: 1.4,
    where: [...EXTS.map(([x, y, z, wy]) => { const n = fwOf(wy); return { x: x + n.x * 0.1, z: z + n.z * 0.1, y: y + 0.28, yaw: wy + Math.PI, floorY: 0, rec: { x: x + n.x * 0.1, y: y, z: z + n.z * 0.1, wy, box: false } }; }),
      ...BLOCKS.map(B => ({ x: B.cx - 6.15, z: -44.6, y: 1.3, yaw: Math.PI, floorY: 0, rec: { x: B.cx - 6.15, y: 1.05, z: -44.6, wy: 0, box: true } }))],
    label: c => (c.state.charge ?? 3) > 0 ? 'Use the fire extinguisher' : 'The fire extinguisher', sub: c => (c.state.charge ?? 3) > 0 ? 'pull the pin, squeeze' : 'empty',
    canUse: (G, P, c) => (c.state.charge ?? 3) <= 0 ? 'Empty. Just a red can now.' : c.state.busy ? false : true,
    use(c) { extinguisher(c); },
    reset(I) { if (I.state.hide) I.state.hide(); if (I.state.held) I.state.held.removeFromParent(); },
  });
  // ---- notice boards, the count board, the gym rules
  spot({
    id: 'prison.notice', radius: 2.2,
    where: NOTICES.map(n => { const f = fwOf(n.wy); return { x: n.x + f.x * 0.02, z: n.z + f.z * 0.02, y: n.y, yaw: n.wy + Math.PI, floorY: 0, rec: n }; }),
    label: c => c.rec.k === 'count' ? 'Read the count board' : c.rec.k === 'gym' ? 'Read the yard rules' : 'Read the notices',
    use(c) { const N = NOTE_TEXT[c.rec.k]; c.face(); c.anim('Interact', { up: true }); c.sound('act/page', c.at, { n: 3, gain: 0.3, ref: 1.2 }); c.later(() => paper(c, N[0], N[1], N[2]), 0.35); },
  });
  // ---- breaker panels (laundry, shop)
  spot({
    id: 'prison.panel', radius: 1.4,
    where: PANELS.map(([x, y, z, wy]) => ({ x, z, y, yaw: wy + Math.PI, floorY: 0 })),
    label: 'Open the breaker panel', sub: c => powered(c) ? 'everything\'s on' : 'the power\'s out',
    use(c) {
      const h = c.pose('stand', { stand: S0(c), back: 0.5 }); if (!h) return;
      c.hands(-1, c.at, { inT: 0.3, hold: 0.3, out: 0.3, curl: 0.8 }); c.later(() => c.sound('r/door_open', c.at, { n: 3, gain: 0.2, rate: 1.8, ref: 1.5 }), 0.3);
      for (let i = 0; i < 3; i++) c.later(() => press(c, { x: c.at.x, y: c.at.y + 0.15 - i * 0.12, z: c.at.z }), 0.8 + i * 0.45);
      c.later(() => { c.think(powered(c) ? 'Every breaker ON. You flick a couple anyway — click, click. Fine.' : 'All tripped. You throw the main: clunk. Nothing. The fault\'s further up the line.', 3.5); if (h.on) h.leave('done'); }, 2.3);
    },
  });
  // ---- the CCTV: the wall in Control and the monitors in each block's bubble
  spot({
    id: 'prison.cctv', radius: 1.6,
    where: [...[78, 82, 84, 86, 90].map(z => ({ x: 19.75, z, y: 1.15, yaw: Math.PI / 2, floorY: 0, rec: { where: 'Control' } })), ...BLOCKS.map(B => ({ x: B.cx - B.yr * 2.15, z: B.cz, y: 1.2, yaw: B.yr > 0 ? Math.PI / 2 : -Math.PI / 2, floorY: 0, rec: { where: B.id + ' Block bubble', block: B.id } })).map(o => ({ ...o, y: 1.45 }))],   // [all-i] the bubble's monitors stand on top of its desk: aim at the screens, seen over the counter
    label: c => c.rec.block ? 'Peer at the bubble\'s monitors' : 'Watch the security cameras', sub: c => powered(c) ? 'every camera in the compound' : 'the screens are dark',
    canUse: (G, P, c) => powered(c) ? true : 'Dark screens. No power.',
    use(c) {
      const h = c.pose(c.rec.block ? 'stand' : 'lean', { stand: S0(c), back: c.rec.block ? 0.45 : 0.55, bend: 0.2 }); if (!h) return;
      if (!c.rec.block) c.hands(0, { x: c.at.x + 0.3, y: 1.02, z: c.at.z }, { inT: 0.35, hold: Infinity, curl: 0.4 });
      c.sound('act/sd_beep', c.at, { gain: 0.15, ref: 1.2 });
      c.later(() => screen(c, 'CCTV — ' + c.rec.where, cctvText(c), 'red: the dead the cameras can see').then(() => { if (h.on) h.leave('done'); }), 0.5);
    },
  });
  // ---- the desk computers (sit in the chair, type)
  spot({
    id: 'prison.computer', radius: 1.5, bias: -0.03,
    where: DESKS.map(D => { const P = frame(D.x, D.z, D.yaw), [x, z] = P(0, 0.08), [mx, mz] = P(0, -0.12), [sx, sz] = P(0, 0.75); return { x: mx, z: mz, y: 1.12,   /* [all-i] the monitor, not the keyboard (clear of the chair and the desk drawer) */ yaw: D.yaw + Math.PI, floorY: 0, rec: { ...D, chair: { x: sx, z: sz }, key: { x, z } } }; }),
    label: c => 'Use ' + c.rec.name, sub: c => powered(c) ? 'it\'s still logged in' : 'no power',
    canUse: (G, P, c) => powered(c) ? true : 'The screen\'s dead. No power.',
    use(c) {
      const r = c.rec, k = r.key;
      const h = c.pose('sit', { at: { x: r.chair.x, z: r.chair.z, y: 0.5, yaw: c.spot.yaw, floorY: 0 }, hands: 'free', stand: S0(c), slump: 0.02 }); if (!h) return;
      c.later(() => c.sound('act/creak', c.at, { n: 2, gain: 0.3, rate: 1.4, ref: 1.2 }), 0.6);
      let t = 0, typing = true;
      c.tick(dt => { if (!h.on || !typing) return false; t += dt; if (t > 0.8) { for (const sd of [1, -1]) c.hands(sd, out => (out.set(k.x + Math.cos(c.spot.yaw) * 0.1 * -sd + Math.sin(t * 13 + sd) * 0.015, 0.8, k.z - Math.sin(c.spot.yaw) * 0.1 * -sd + Math.cos(t * 11) * 0.012), true), { inT: 0.2, hold: 0.08, out: 0.3, curl: 0.3 }); if (Math.random() < dt * 9) c.SND.mech && c.SND.mech('dry', V(k.x, 0.8, k.z)); } return true; });
      c.later(() => { if (!h.on) { typing = false; return; } typing = false; screen(c, r.name.replace(/^the /, '').replace(/^./, ch => ch.toUpperCase()), COMPUTER[r.id]).then(() => { if (h.on) h.leave('done'); }); }, 2.2);
    },
  });
  // ---- the laundry: fold what's on the tables, dig through the carts
  spot({
    id: 'prison.fold', radius: 1.3,
    where: () => { const o = []; for (const tz of [-81, -75]) for (let i = 0; i < 5; i++) o.push({ x: -67.6 + i * 2.2, z: tz, y: 0.98, yaw: 0, floorY: 0, rec: { tz } }); return o; },
    label: 'Fold the laundry', sub: c => (c.state.n || 0) ? `${c.state.n} folded` : 'jumpsuits, still warm',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const st = c.state, side = c.S.pos.z > c.rec.tz ? 1 : -1, yaw = side > 0 ? Math.PI : 0;
      st.busy = true;
      const h = c.pose('lean', { at: { x: c.spot.x, z: c.rec.tz + side * 0.55, y: 0.98, yaw, floorY: 0 }, pivot: { x: c.spot.x, z: c.rec.tz + side * 1.05 }, stand: S0(c), bend: 0.3, onLeave: () => { st.busy = false; } }); if (!h) { st.busy = false; return; }
      const p = V(c.spot.x, 1.0, c.rec.tz + side * 0.3), lf = leftOf(yaw);
      // grab two corners, shake it out, fold in half, fold again, smooth it down
      const steps = [[0.35, 0.18, 1.0], [0.25, 0.2, 1.25], [0.12, 0.08, 1.05], [0.06, 0.05, 1.03], [0.0, 0.0, 1.01]];
      steps.forEach(([w, f, y], i) => c.later(() => { if (!h.on) return; for (const sd of [1, -1]) c.hands(sd, { x: p.x + lf.x * w * sd + Math.sin(yaw) * -f, y, z: p.z + lf.z * w * sd + Math.cos(yaw) * -f }, { inT: 0.25, hold: 0.25, out: 0.3, curl: 0.8 }); if (i === 1) c.sound('r/rummage', p, { n: 29, gain: 0.25, rate: 1.3, ref: 1.2 }); }, 0.45 + i * 0.5));
      c.later(() => { if (!h.on) return; st.n = (st.n || 0) + 1; c.toast(st.n === 1 ? 'Folded. Sleeves in, half, half again — the trusty way.' : st.n === 5 ? 'Five folded. The laundry trusty would hire you.' : `${st.n} folded`, 'grey'); h.leave('done'); }, 3.2);
    },
  });
  spot({
    id: 'prison.cart', radius: 1.3,
    where: CARTS.map(([x, z]) => ({ x, z, y: 1.1, yaw: 0, floorY: 0 })),
    label: c => c.state.searched ? 'Laundry cart' : 'Dig through the laundry cart', sub: c => c.state.searched ? 'nothing but laundry' : 'people leave things in their pockets',
    canUse: (G, P, c) => c.state.searched ? 'Just dirty laundry now.' : true,
    use(c) {
      const yaw = yawTo(c.S.pos.x, c.S.pos.z, c.spot.x, c.spot.z);
      const h = c.pose('lean', { at: { x: c.spot.x, z: c.spot.z, y: 0.9, yaw, floorY: 0 }, back: 0.75, stand: S0(c), bend: 0.45 }); if (!h) return;
      const p = V(c.spot.x, 0.75, c.spot.z);
      c.tick((() => { let t = 0; return dt => { t += dt; if (!h.on || t > 1.8) return false; if (t > 0.4) for (const sd of [1, -1]) c.hands(sd, out => (out.set(p.x + Math.sin(t * 7 + sd) * 0.12, p.y + Math.cos(t * 9 * sd) * 0.05, p.z + Math.cos(t * 6) * 0.1), true), { inT: 0.15, hold: 0.06, out: 0.3, curl: 0.6 }); return true; }; })());
      c.later(() => c.sound('r/rummage', p, { n: 29, gain: 0.5, ref: 1.5 }), 0.45);
      c.later(() => {
        c.state.searched = true;
        let tot = FINDS.reduce((s, f) => s + f[1], 0), r = Math.random() * tot, got = null;
        for (const [id, w] of FINDS) { r -= w; if (r <= 0) { got = id; break; } }
        if (got === 'zlux') { const amt = 5 + Math.floor(Math.random() * 4) * 5; c.addItem('zlux', amt); c.toast(`Folded bills in a jumpsuit pocket (+${amt} zLux)`, 'good'); }
        else if (!got || got === 'cigs') c.toast(pick(['Jumpsuits. Socks. A sock with no friend.', 'Towels, sheets, nothing in the pockets.', 'A letter, soaked through. The ink\'s all run.']), 'grey');
        else { c.addItem(got, 1); c.toast(`In a pocket in the cart: ${{ bandage: 'a clean towel — it tears into a bandage', battery: 'a battery', pills: 'a twist of painkillers', chips: 'a bag of chips', soda: 'a can of soda', bar: 'an energy bar' }[got] || got}`, 'good'); }
        if (h.on) h.leave('done');
      }, 1.9);
    },
    reset(I) { I.state.searched = false; },
  });
  // ---- machines you switch on and walk away from: the sump pumps, the dishwasher, the fryers
  const MACH = [
    ...[-85, -81.5].map(pz => ({ x: -77.45, z: pz, y: 1.0, yaw: -Math.PI / 2, rec: { kind: 'pump', name: 'the sump pump', snd: 'act/p_washer', rate: 0.55, gain: 0.9, noise: 16, dur: 40 } })),
    { x: -41.25, z: -86.1, y: 0.85, yaw: -Math.PI / 2, rec: { kind: 'dish', name: 'the dishwasher', snd: 'act/p_washer', rate: 1.25, gain: 0.7, noise: 10, dur: 35 } },
    ...[-29.05, -28.15].map(fx => ({ x: fx, z: -89.0, y: 0.95, yaw: Math.PI, rec: { kind: 'fryer', name: 'the fryer', snd: 'act/mp_fry', rate: 1, gain: 0.6, noise: 5, dur: 45 } })),
  ];
  spot({
    id: 'prison.machine', radius: 1.4,
    where: MACH.map(m => ({ ...m, floorY: 0 })),
    label: c => (c.state.run ? 'Switch off ' : 'Switch on ') + c.rec.name, sub: c => c.state.run ? `running · ${Math.ceil(c.state.run.dur - c.state.run.t)} s` : !powered(c) ? 'no power' : c.rec.kind === 'fryer' ? 'hot oil — it spits' : 'loud — the dead come to the noise',
    canUse: (G, P, c) => !c.state.run && !powered(c) ? 'Dead. No power.' : true,
    use(c) {
      const st = c.state, r = c.rec, p = V(c.at.x, c.at.y, c.at.z);
      c.face(); press(c, p);
      if (st.run) { stopMachine2(st); c.later(() => c.sound('r/metal_hit', p, { n: 5, gain: 0.1, rate: 1.6, ref: 1.5 }), 0.3); return; }
      c.later(() => {
        st.snd = c.sound(r.snd, p, { loop: true, gain: r.gain, rate: r.rate, ref: 3, vary: 0 }); st.run = { t: 0, dur: r.dur }; c.noise(p, r.noise);
        if (r.kind === 'fryer') c.think('The oil starts to crackle. Nothing to fry — but it sure smells like the chow hall.', 3);
        else if (r.kind === 'pump') c.think('The pump coughs, then roars. You can feel it in your teeth.', 3);
        let nt = 0;
        c.tick(dt => { const R2 = st.run; if (!R2) return false; R2.t += dt; nt += dt; if (nt > 4) { nt = 0; c.noise(p, r.noise); } if (r.kind === 'fryer' && Math.random() < dt * 2) puff(V(p.x, p.y + 0.05, p.z - 0.15), V(0, 0.25, 0), { n: 1, col: 0xdddddd, life: 2, s0: 0.1, s1: 0.5, a: 0.25, rise: 0.15 }); if (r.kind === 'dish' && Math.random() < dt * 0.6) puff(V(p.x, p.y + 0.1, p.z), V(0.1, 0.3, 0), { n: 1, life: 1.8, s0: 0.1, s1: 0.5, a: 0.25, rise: 0.2 }); if (R2.t >= R2.dur) { stopMachine2(st); return false; } return true; });
      }, 0.35);
    },
    reset(I) { stopMachine2(I.state); },
  });
  // ---- the steam kettles: stir (and on a calm day, a ladle of grits)
  spot({
    id: 'prison.kettle', radius: 1.4,
    where: [-23.5, -21].map(px => ({ x: px, z: -88.1, y: 1.0, yaw: Math.PI, floorY: 0, rec: { px, pz: -88.65 } })),
    label: 'Stir the steam kettle', sub: c => c.G.phase !== 'outbreak' && !c.state.ate ? 'grits — still warm' : 'the paddle\'s still in it',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const st = c.state, r = c.rec; st.busy = true;
      const h = c.pose('lean', { stand: S0(c), back: 0.55, bend: 0.25, onLeave: () => { st.busy = false; } }); if (!h) { st.busy = false; return; }
      const ctr = V(r.px, 1.02, r.pz); let t = 0;
      c.tick(dt => { if (!h.on) return false; t += dt; if (t > 0.4 && t < 3.6) { const a = t * 4; c.hands(0, out => (out.set(ctr.x + Math.cos(a) * 0.22, 1.12, ctr.z + Math.sin(a) * 0.22), true), { inT: 0.25, hold: 0.06, out: 0.3, curl: 0.9 }); if (Math.random() < dt * 3) puff(V(ctr.x + rnd(-0.3, 0.3), 1.05, ctr.z + rnd(-0.3, 0.3)), V(0, 0.4, 0), { n: 1, life: 2.2, s0: 0.15, s1: 0.8, a: 0.22, rise: 0.25 }); } return t < 3.8; });
      c.later(() => c.sound('act/j_slosh', ctr, { gain: 0.5, ref: 1.5 }), 0.5); c.later(() => c.sound('act/j_slosh', ctr, { gain: 0.4, rate: 0.9, ref: 1.5 }), 2.0);
      c.later(() => {
        if (!h.on) return;
        if (c.G.phase !== 'outbreak' && !st.ate) { st.ate = true; c.anim('Consume', { up: true }); c.G.food = clamp((c.G.food ?? 50) + 12, 0, 100); c.toast('A ladle of grits, straight off the paddle. (+food)', 'good'); }
        else c.think(c.G.phase === 'outbreak' ? 'Cold grits, set like cement. The paddle stands up in it.' : 'Stirred. Somebody\'s got to.', 3);
        h.leave('done');
      }, 3.9);
    },
    reset(I) { I.state.ate = false; I.state.busy = false; },
  });
  // ---- the shop: grind a shiv at any vise; run the lathe and the drill press; read the tool boards
  spot({
    id: 'prison.vise', radius: 1.3,
    where: BENCHES_W.map(([wx, wz]) => ({ x: wx + 0.9, z: wz + 0.25, y: 1.0, yaw: Math.PI, floorY: 0 })),
    label: c => c.state.made ? 'Work at the vise' : 'Grind a shiv in the vise', sub: c => c.state.made ? 'nothing left to grind' : 'scrap steel and a file — a blade',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const st = c.state; st.busy = true;
      const h = c.pose('lean', { stand: S0(c), back: 0.55, bend: 0.28, onLeave: () => { st.busy = false; } }); if (!h) { st.busy = false; return; }
      const p = V(c.at.x, 1.08, c.at.z), lf = leftOf(Math.PI); let t = 0, nx = 0;
      c.hands(-1, { x: p.x + lf.x * 0.12, y: 1.06, z: p.z + 0.05 }, { inT: 0.3, hold: Infinity, curl: 0.9 });
      const dur = st.made ? 1.6 : 4.2;
      c.tick(dt => { if (!h.on) return false; t += dt; if (t > 0.4 && t < dur) { const k = Math.sin(t * 7); c.hands(1, out => (out.set(p.x - lf.x * (0.05 + k * 0.12), 1.12 + k * 0.01, p.z + 0.06), true), { inT: 0.2, hold: 0.06, out: 0.3, curl: 0.9 }); nx -= dt; if (nx <= 0) { nx = 0.55; c.sound('act/m_scrape', p, { n: 6, gain: 0.35, rate: 1.5, ref: 1.5 }); if (Math.random() < 0.5 && window.ZA && ZA.fx && ZA.fx.sparks) ZA.fx.sparks(p, 3); } } return t < dur + 0.2; });
      c.later(() => {
        if (!h.on) return;
        if (!st.made) { st.made = true; c.addItem('knife', 1); c.toast('A shiv: scrap steel, filed to a point, tape for a grip. (+knife)', 'good'); c.noise(p, 4); }
        else c.think('Tightened. Loosened. Nothing else in here worth sharpening.', 2.5);
        h.leave('done');
      }, dur + 0.1);
    },
    reset(I) { I.state.made = false; I.state.busy = false; },
  });
  spot({
    id: 'prison.lathe', radius: 1.4,
    where: [{ x: 56.0, z: -68.75, y: 1.3, yaw: Math.PI, floorY: 0, rec: { name: 'the lathe', rate: 1.7, sparks: false } }, { x: 59.75, z: -68.95, y: 1.2, yaw: Math.PI, floorY: 0, rec: { name: 'the drill press', rate: 2.1, sparks: true } }],
    label: c => 'Run ' + c.rec.name, sub: c => powered(c) ? 'loud — the dead come to the noise' : 'no power',
    canUse: (G, P, c) => c.state.busy ? false : !powered(c) ? 'Dead. No power.' : true,
    use(c) {
      const st = c.state, r = c.rec, p = V(c.at.x, c.at.y, c.at.z); st.busy = true;
      const h = c.pose('stand', { stand: S0(c), back: 0.55, onLeave: () => { st.busy = false; if (st.snd) st.snd.stop(0.4); } }); if (!h) { st.busy = false; return; }
      press(c, V(p.x + 0.35, p.y - 0.1, p.z + 0.2));
      c.later(() => { st.snd = c.sound('act/p_washer', p, { loop: true, gain: 0.7, rate: r.rate, ref: 3, vary: 0 }); c.noise(p, 15); }, 0.35);
      let t = 0, nx = 0;
      c.tick(dt => { if (!h.on) return false; t += dt; if (t > 0.8 && t < 5) { const k = Math.sin(t * 2.5); c.hands(0, out => (out.set(p.x + k * 0.04, p.y + (r.sparks ? 0.25 - Math.min(0.2, (t - 0.8) * 0.06) : 0), p.z + 0.12), true), { inT: 0.3, hold: 0.06, out: 0.3, curl: 0.8 }); nx -= dt; if (nx <= 0) { nx = 0.7; c.sound('act/m_scrape', p, { n: 6, gain: 0.45, rate: r.sparks ? 1.8 : 1.2, ref: 2 }); if (window.ZA && ZA.fx && ZA.fx.sparks) ZA.fx.sparks(V(p.x, p.y - (r.sparks ? 0.1 : 0), p.z), 5); c.noise(p, 15); } } return t < 5.4; });
      c.later(() => { if (!h.on) return; if (st.snd) st.snd.stop(0.6); st.snd = null; c.toast(r.sparks ? 'Three clean holes in a steel plate. Shop teacher would be proud.' : 'A bar of steel turned smooth and shiny. Useless — but nice.', 'grey'); h.leave('done'); }, 5.5);
    },
    reset(I) { if (I.state.snd) I.state.snd.stop(0.1); I.state.busy = false; },
  });
  spot({
    id: 'prison.tools', radius: 2.2,
    where: [{ x: 66, z: -66.3, y: 2.0, yaw: 0, floorY: 0, rec: { crib: false } }, { x: 74.65, z: -88.95, y: 1.3, yaw: Math.PI, floorY: 0, rec: { crib: true } }],
    label: 'Look over the tool board', sub: 'a shadow board: every tool has its outline',
    use(c) { c.face(); c.anim('Interact', { up: true }); c.later(() => c.sound('r/keys', c.at, { n: 7, gain: 0.25, ref: 1.5 }), 0.3); c.think(c.rec.crib ? 'Every hook padlocked. Three outlines are empty: a hammer, a box cutter, a chisel. Somebody signed those out and never came back.' : 'Every tool on a cable, every cable padlocked to the board. Nobody\'s walking out of shop with a wrench.', 4.5); },
  });
  // ---- the infirmary's eye chart
  spot({
    id: 'prison.eyechart', radius: 3.6,
    where: [{ x: 20.15, z: -70, y: 1.6, yaw: -Math.PI / 2, floorY: 0 }],
    label: 'Read the eye chart', sub: 'cover one eye',
    use(c) {
      c.face(); c.hands(-1, out => { const B = c.S.B.Head; if (!B) return false; B.getWorldPosition(out); out.x += Math.sin(c.S.yaw) * 0.1 + Math.cos(c.S.yaw) * 0.04; out.z += Math.cos(c.S.yaw) * 0.1 - Math.sin(c.S.yaw) * 0.04; return true; }, { inT: 0.35, hold: 2.6, out: 0.4, curl: 0.2 });
      const L = ['E.', 'F... P.', 'T, O, Z.', 'L, P, E, D.', 'P... E, C, F, D?', 'The bottom line\'s a grey smudge. Good enough to see them coming.'];
      L.forEach((l, i) => c.later(() => c.think(l, 1.1), i * 0.6));
    },
  });
  // ---- the lobby: the metal detector, the X-ray belt
  spot({
    id: 'prison.detector', radius: 1.6,
    where: [{ x: 0, z: 88.0, y: 1.3, yaw: 0, floorY: 0 }],
    label: 'Test the metal detector', sub: c => powered(c) ? (c.touch ? 'or just walk through it' : 'or just walk through it') : 'no power',
    canUse: (G, P, c) => powered(c) ? true : 'Dead. No power.',
    use(c) { const sd = c.S.pos.z < 88 ? -1 : 1; c.face(0, 88); c.hands(1, out => (out.set(c.S.pos.x * 0.5, 1.2, 88 + sd * 0.1 + Math.sin(performance.now() / 120) * 0.15), true), { inT: 0.3, hold: 1.0, out: 0.3, curl: 0.9 }); c.later(() => { c.sound('r/keys', V(0, 1.2, 88), { n: 7, gain: 0.4, ref: 1.5 }); }, 0.3); c.later(() => { A.sound('act/sd_beep_long', V(0, 2.2, 88), { gain: 0.8, ref: 5 }); c.noise(c.at, 14); c.think('BEEEP. Yep, it works. So does everybody\'s hearing.', 2.5); }, 0.8); },
  });
  spot({
    id: 'prison.xray', radius: 1.5,
    where: [{ x: -3.5, z: 89.35, y: 1.08, yaw: 0, floorY: 0 }],
    label: 'Put your stuff through the X-ray', sub: c => powered(c) ? 'see your own bag the way the guards do' : 'no power',
    canUse: (G, P, c) => c.state.busy ? false : powered(c) ? true : 'The belt won\'t move. No power.',
    use(c) {
      const st = c.state; st.busy = true;
      const yaw = c.S.pos.z > 89.35 ? Math.PI : 0, h = c.pose('lean', { at: { x: -3.5, z: 89.35, y: 1.08, yaw, floorY: 0 }, back: 0.65, stand: S0(c), bend: 0.25, onLeave: () => { st.busy = false; if (st.snd) st.snd.stop(0.2); } }); if (!h) { st.busy = false; return; }
      c.hands(0, { x: -3.9, y: 1.12, z: 89.35 }, { inT: 0.35, hold: 0.4, out: 0.3, curl: 0.6 });
      c.later(() => { st.snd = c.sound('act/p_washer', V(-3.5, 1.0, 89.35), { loop: true, gain: 0.3, rate: 2.4, ref: 2, vary: 0 }); }, 0.5);
      c.later(() => { if (st.snd) st.snd.stop(0.3); st.snd = null; if (!h.on) return; screen(c, 'X-RAY — Lane 1', xrayText(c.G)).then(() => { if (h.on) h.leave('done'); }); }, 2.2);
    },
  });
  // ---- the visiting booths' phones
  spot({
    id: 'prison.vphone', radius: 1.3,
    where: () => { const o = []; for (let i = 0; i < 5; i++) for (const sd of [-1, 1]) o.push({ x: -14 + sd * 0.36, z: 75.75 + i * 2.8, y: 1.32, yaw: sd < 0 ? Math.PI / 2 : -Math.PI / 2, floorY: 0, rec: { sd, i } }); return o; },
    label: 'Pick up the visiting phone', sub: c => c.G.phase === 'outbreak' ? 'nobody on the other side of the glass' : 'talk through the glass',
    use(c) {
      const ear = out => { const B = c.S.B.Head; if (!B) return false; B.getWorldPosition(out); out.x += Math.cos(c.S.yaw) * 0.09; out.z -= Math.sin(c.S.yaw) * 0.09; out.y -= 0.02; return true; };
      c.face(); c.hands(-1, c.at, { inT: 0.3, hold: 0.1, out: 0.2, curl: 0.9 });
      c.later(() => { c.hands(-1, ear, { inT: 0.35, hold: 3.0, out: 0.45, curl: 0.9 }); c.sound('r/metal_hit', c.at, { n: 5, gain: 0.08, rate: 2.2, ref: 1 }); }, 0.35);
      c.later(() => { c.sound('r/v_murmur', V(c.at.x - c.rec.sd * 1.2, 1.4, c.at.z), { n: 9, gain: c.G.phase === 'outbreak' ? 0.08 : 0.25, rate: 0.9, ref: 1.2 }); c.think(c.G.phase === 'outbreak' ? 'Dead line. Just your own breathing in the earpiece, and the glass.' : 'Just a hum on the line. Visiting hours are Sunday.', 3); }, 0.8);
      c.later(() => c.sound('r/metal_hit', c.at, { n: 5, gain: 0.1, rate: 2, ref: 1 }), 3.8);
    },
  });
  // ---- the sally-port booth's gate button
  spot({
    id: 'prison.sally', radius: 1.4,
    where: [{ x: 51.9, z: 97.75, y: 1.0, yaw: 0, floorY: 0 }],
    label: 'Hit the sally-port gate button', sub: 'the big gates on the road',
    use(c) { press(c, c.at); c.later(() => { c.sound('act/p_buzzer', V(44, 3, 100), { gain: 0.9, ref: 8 }); c.noise(V(44, 0, 100), 30); c.think(powered(c) ? 'BZZT. The gates don\'t budge. Lockdown overrides come from Control — and Control\'s gone quiet.' : 'Nothing. No power, no gates.', 3.5); }, 0.35); },
  });
  // ---- every guard tower's radio
  spot({
    id: 'prison.tradio', radius: 1.3,
    where: () => TOWERS.map(T => { const P = frame(T.tx, T.tz, T.yaw), [x, z] = P(0.9, -1.8); return { x, z, y: 1.05, yaw: T.yaw + Math.PI, floorY: TOWER_Y, rec: T }; }),
    label: 'Call Control on the tower radio', sub: c => `Tower ${c.rec.n}`,
    use(c) {
      c.face(); c.hands(-1, out => { const B = c.S.B.Head; if (!B) return false; B.getWorldPosition(out); out.x += Math.sin(c.S.yaw) * 0.12; out.z += Math.cos(c.S.yaw) * 0.12; out.y -= 0.08; return true; }, { inT: 0.35, hold: 3.2, out: 0.4, curl: 0.9 });
      c.later(() => c.sound('r/v_radio', c.at, { n: 13, gain: 0.35, rate: 0.95, ref: 1.5 }), 0.5);
      c.later(() => c.think(c.G.phase === 'outbreak' ? `"Control, Tower ${c.rec.n}, come in." ... Static. Then a voice, very far off, and gone.` : `"Tower ${c.rec.n} to Control, radio check." — "Loud and clear, ${c.rec.n}."`, 3.5), 0.9);
    },
  });
  // ---- both rims: jump up and hang on it (the chain net rattles)
  spot({
    id: 'prison.rim', radius: 1.7, los: false,
    where: HOOPS.map(H => ({ x: H.rim.x, z: H.rim.z, y: 2.9, yaw: H.e > 0 ? Math.PI / 2 : -Math.PI / 2, floorY: 0, rec: H })),
    label: 'Jump and hang on the rim', sub: 'like you just dunked it',
    canUse: (G) => !M || M.ball.held || M.lift ? false : (G.stam ?? 100) < 15 ? 'Legs are done. Catch your breath.' : true,
    use(c) { rimHang(c, c.rec); },
  });
}
function stopMachine2(st) { if (!st) return; if (st.snd) st.snd.stop(0.6); st.snd = null; st.run = null; }
function extinguisher(c) {
  const st = c.state, r = c.rec, n = fwOf(r.wy), p = V(r.x, r.y + 0.25, r.z);
  const MATS = [X.MAT.redPaint, X.MAT.black].filter(Boolean);
  st.busy = true;
  // (interrupted at any point: it goes back on its bracket)
  const done = () => { st.busy = false; if (st.held) { st.held.removeFromParent(); st.held = null; } if (st.snd) { st.snd.stop(0.2); st.snd = null; } if (st.hide) { st.hide(); st.hide = null; } };
  // 1: face the wall, lift it off the bracket (both hands)
  const h1 = c.pose('stand', { at: { x: p.x, z: p.z, y: 1.0, yaw: r.wy + Math.PI, floorY: 0 }, back: 0.5, stand: S0(c), onLeave: () => done() }); if (!h1) { done(); return; }
  c.hands(0, p, { inT: 0.35, hold: 0.3, out: 0.3, curl: 0.9 });
  c.later(() => {
    if (!h1.on) return;
    try { st.hide = hideRegion(r.x, r.y + 0.3, r.z, 0.12, 0.32, 0.12, MATS); } catch (e) { console.error(e); }
    st.held = makeExt(); A.scene.add(st.held);
    c.sound('r/metal_hit', p, { n: 5, gain: 0.25, rate: 0.8, ref: 1.5 });
    // 2: turn round into the room, pull the pin, squeeze
    h1.opt.onLeave = () => { };
    const back = V(r.x + n.x * 0.55, 0, r.z + n.z * 0.55);
    const h2 = c.pose('stand', { at: { x: back.x + n.x * 0.4, z: back.z + n.z * 0.4, y: 1.0, yaw: r.wy, floorY: 0 }, pivot: { x: back.x, z: back.z }, stand: { x: back.x, z: back.z }, enter: 0.5, onLeave: () => done(), prompt: () => ({ label: 'Hang it back', sub: (st.charge ?? 3) + ' left', go: () => c.leave('use') }) });
    if (!h2) { done(); return; }
    let t = 0;
    const tmp = V(), fw = V();
    c.tick(dt => {
      if (!st.held || !h2.on) return false; t += dt;
      const S = c.S, B = S.B.RightHand; if (!B) return true;
      B.getWorldPosition(tmp); fw.set(Math.sin(S.yaw), 0, Math.cos(S.yaw));
      st.held.position.copy(tmp).addScaledVector(fw, 0.06); st.held.position.y -= 0.32; st.held.rotation.set(0, S.yaw, 0);
      // hands: the right on the handle, the left steering the hose out front
      c.hands(1, out => (out.set(back.x + fw.x * 0.28 - Math.cos(S.yaw) * 0.1, 1.0, back.z + fw.z * 0.28 + Math.sin(S.yaw) * 0.1), true), { inT: 0.3, hold: 0.06, out: 0.3, curl: 0.9 });
      c.hands(-1, out => (out.set(back.x + fw.x * 0.55 + Math.cos(S.yaw) * 0.12, 1.05, back.z + fw.z * 0.55 - Math.sin(S.yaw) * 0.12), true), { inT: 0.3, hold: 0.06, out: 0.3, curl: 0.9 });
      if (t > 0.7 && t < 3.7) {
        if (!st.snd) { st.snd = c.sound('act/mp_spray', tmp, { loop: true, gain: 0.7, rate: 0.55, ref: 2, vary: 0 }); c.sound('act/m_hiss', tmp, { n: 3, gain: 0.5, ref: 2 }); c.noise(tmp, 8); }
        if (Math.random() < dt * 22) puff(V(back.x + fw.x * 0.65, 1.05, back.z + fw.z * 0.65), V(fw.x * 4.5, 0.1, fw.z * 4.5), { n: 2, life: 1.8, s0: 0.15, s1: 1.4, a: 0.55, rise: 0.05 });
      }
      if (t >= 3.7 && st.snd) { st.snd.stop(0.3); st.snd = null; st.charge = (st.charge ?? 3) - 1; c.think(st.charge > 0 ? 'Whoosh. That could blind a few of them, at least.' : 'Pfft. Empty.', 2.5); }
      if (t >= 4.4) {   // 3: hang it back on its bracket
        c.sound('r/metal_hit', p, { n: 5, gain: 0.2, rate: 0.9, ref: 1.5 });
        h2.leave('done');   // (onLeave: done() puts it back)
        return false;
      }
      return true;
    });
  }, 0.55);
}
let EXT_GEO = null;
function makeExt() {
  if (!EXT_GEO) EXT_GEO = { body: new THREE.CylinderGeometry(0.075, 0.075, 0.42, 14).translate(0, 0.21, 0), top: new THREE.SphereGeometry(0.075, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.42, 0), head: new THREE.BoxGeometry(0.03, 0.1, 0.03).translate(0, 0.49, 0), lever: new THREE.BoxGeometry(0.03, 0.02, 0.15).translate(0, 0.54, 0.03), red: new THREE.MeshStandardMaterial({ color: 0xb01a14, roughness: 0.4, metalness: 0.2 }), blk: new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.6 }) };
  const g = new THREE.Group(), E2 = EXT_GEO;
  g.add(new THREE.Mesh(E2.body, E2.red), new THREE.Mesh(E2.top, E2.red), new THREE.Mesh(E2.head, E2.blk), new THREE.Mesh(E2.lever, E2.blk));
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function rimHang(c, H) {
  const S = c.S, e = H.e, yaw = e > 0 ? Math.PI / 2 : -Math.PI / 2, fw = fwOf(yaw), lf = leftOf(yaw);
  const front = V(H.rim.x - e * 0.2, H.rim.y + 0.01, H.rim.z);   // the near edge of the ring (you came at it from the court)
  const bar = [front.clone().addScaledVector(lf, 0.16), front.clone().addScaledVector(lf, -0.16)];
  const at = { x: front.x - fw.x * 0.12, z: front.z, y: H.rim.y, yaw, floorY: 0 };
  let t = 0;
  const h = c.pose('hang', {
    at, pivot: { x: front.x - fw.x * 0.2, z: front.z - fw.z * 0.2 }, stand: { x: front.x - fw.x * 0.9, z: front.z - fw.z * 0.9 }, bar, liftH: 0.3, hangY: 0.9, enter: 0.45,
    prompt: () => ({ label: 'Let go', sub: c.touch ? 'or move' : 'or WASD', go: () => c.leave('use') }),
    update(dt, hh) { t += dt; if (hh.phase === 'on') { hh.lift = 0.5 + Math.sin(t * 3.2) * 0.25 * Math.max(0, 1 - t * 0.3); c.G.stam = Math.max(0, (c.G.stam ?? 100) - dt * 6); if ((c.G.stam ?? 100) < 5 || t > 8) c.leave('tired'); } },
    onLeave: () => c.later(() => c.sound('r/bodyfall', c.pos(-2.9), { n: 12, gain: 0.2, rate: 1.3, ref: 1.5 }), 0.35),
  });
  if (!h) return;
  { const B = S.B, a = V(), b2 = V(), c2 = V(); if (B.RightArm && B.RightForeArm && B.RightHand) { B.RightArm.getWorldPosition(a); B.RightForeArm.getWorldPosition(b2); B.RightHand.getWorldPosition(c2); const armL = a.distanceTo(b2) + b2.distanceTo(c2) + 0.06, sh = a.y - (S.gy || 0); h.opt.hangY = clamp(H.rim.y - 0.15 - sh - armL, 0.2, 1.4); } }
  c.later(() => { c.sound('act/mp_rim', front, { n: 2, gain: 0.6, ref: 2 }); c.sound('act/mp_chain', front, { n: 4, gain: 0.5, ref: 2 }); c.noise(front, 6); }, 0.3);
  c.later(() => { if (h.on) c.sound('act/mp_chain', front, { n: 4, gain: 0.3, ref: 2 }); }, 1.4);
}
const CCTV_ZONES = [['A Block', -84, -45, -56, 35], ['B Block', 56, -45, 84, 35], ['The yard', -40, 4, 40, 62], ['Dining hall', -42, -90, -2, -66], ['Laundry', -82, -90, -52, -66], ['Infirmary', 8, -90, 40, -66], ['Vocational shop', 52, -90, 82, -66], ['Segregation', -13, -50, 13, -38], ['Administration', -22, 74, 22, 94], ['Sally port', 36, 62, 52, 100], ['Staff lot', -60, 112, 32, 152]];
function cctvText(c) {
  const zs = zList().filter(u => u.active && u.alive !== false && !u.dead && u.s && u.s.pos), me = c.S.pos;
  const rows = CCTV_ZONES.map(([n, x0, z0, x1, z1], i) => {
    const k = zs.filter(u => u.s.pos.x > x0 && u.s.pos.x < x1 && u.s.pos.z > z0 && u.s.pos.z < z1).length, here = me.x > x0 && me.x < x1 && me.z > z0 && me.z < z1;
    return `CAM ${String(i + 1).padStart(2, '0')}  ${esc(n).padEnd(16, '.')} ${k ? `<span style="color:#ff6a5a">● ${k} moving</span>` : '<span style="color:#6a9a76">clear</span>'}${here ? '  <span style="color:#ffd27a">◀ you</span>' : ''}`;
  });
  return `<span style="color:#ff5a4a">● REC</span>  ${hhmm(c.G)}\n\n` + rows.join('\n');
}
const NICE = { ammo9: '9mm rounds', shells: 'shotgun shells', rifleAmmo: 'rifle rounds', keycardRed: 'red keycard', keycardBlue: 'blue keycard', keycardGreen: 'green keycard', keycardGold: 'gold keycard', sewerKey: 'a big old key', gascan: 'gas can', medkit: 'first-aid kit' };
function xrayText(G) {
  const inv = (G && G.inv) || {}, ids = Object.keys(inv).filter(k => (inv[k] || 0) > 0 && k !== 'zlux');
  const metal = metalOn(G);
  if (!ids.length) return 'LANE 1: empty tray.\n\nNothing on the screen but the belt.';
  return ids.map(id => `${metal.includes(id) ? '<span style="color:#ff9a5a">▣</span>' : '<span style="color:#7fd0ff">▢</span>'} ${esc(NICE[id] || id.replace(/([A-Z])/g, ' $1').toLowerCase())}${inv[id] > 1 ? ' ×' + inv[id] : ''}`).join('\n') + `\n\n${metal.length ? '<span style="color:#ff9a5a">METAL — SECONDARY SEARCH</span>' : 'CLEAR'}`;
}
const NOTE_TEXT = {
  dayroom: ['DAYROOM NOTICES', ['Count times: 6:00 · 11:30 · 16:00 · 21:30 — be standing at your door.', 'Commissary is Tuesday. $85 a week, max.', 'No standing on tables. No passing items between tiers.', 'Phone calls: 15 minutes, collect only.', 'Law library sign-up: see your unit officer.'], 'Control can rack a whole block\'s doors shut from one panel.'],
  count: ['THE COUNT', ['A Block: 392', 'B Block: 388', 'Segregation: 6', 'Infirmary: 9', 'Last count 06:00 — CLEAR', '11:30 count: (never written in)'], 'Nobody finished the 11:30 count. That\'s when it started.'],
  gym: ['YARD RULES', ['Weights: two sets, then rotate.', 'Spot each other on the bench.', 'No contact on the court. Fights = 30 days, no yard.', 'When the recall horn sounds, walk to the gate.'], 'Pumped muscles hit harder: lift before a fight.'],
  laundry: ['LAUNDRY EXCHANGE', ['A Block: Monday & Thursday', 'B Block: Tuesday & Friday', 'Whites separate. NO bleach without the officer.', 'Anything left in a machine is contraband.'], 'The washers are loud. Loud draws them in — or draws them away from you.'],
  dining: ['MENU — SATURDAY', ['Breakfast: grits, toast, coffee', 'Lunch: chili mac, cornbread, peaches', 'Dinner: turkey loaf, mashed potatoes, green beans', 'Special diets: see the line officer.'], 'A hot tray of chow at a table heals you.'],
  kitchen: ['KITCHEN — SHARPS', ['Every knife is on a tether and signed out.', 'Sharps count at the end of every shift.', 'Burns: cold water for 10 minutes, then report it.'], 'The prep table drawers still have a knife or two.'],
};
const COMPUTER = {
  seg: 'SEGREGATION UNIT — OBSERVATION LOG\n\n10:48  Cell 4 (Dorsey) banging. Says the man in 3 "won\'t wake up".\n11:02  Cell 3 checked through the slot. Inmate unresponsive.\n       Called medical.\n11:20  Medical not answering.\n11:34  Cell 3 — inmate ON HIS FEET at the door. Not answering.\n       Hands on the slot. Won\'t let go.\n11:41  LOCKDOWN from Control. Holding position.\n11:4_',
  hale: 'Dr. R. HALE — PATIENT NOTES\n\nPt #0, transfer from County.\n  Fever 104.9. Pupils fixed, but he TRACKS movement.\n  Bit Nurse Ames, 10:52 — right forearm.\n  Restraints applied. Sedation: no effect at 3x dose.\n\nAmes: fever by 11:20.\n\nAnyone bitten is infected. Antibiotics slow the fever.\nThey do not stop it.\n\nRequested CDC 11:05. Line busy. Line busy. Line busy.',
  crib: 'TOOL CRIB — SIGN-OUT                  SAT\n\nHammer, 16 oz ........ OUT  (#4471)\nBox cutter ........... MISSING\nChisel, 1" ........... OUT  (#3302)\nCrowbar .............. IN   (desk)\nBolt cutters ......... OUT  (Maintenance)\n\n09:10  Count discrepancy reported to Control.\n       Shop closed till it\'s found.',
  okafor: 'CONTROL 1 — SHIFT LOG   Sgt. D. Okafor\n\n06:00  Morning count clear. 1,184.\n09:30  Transport from County, 3 inmates. One sick.\n10:55  Code blue, Infirmary.\n11:12  Code blue, Infirmary (2nd).\n11:30  No radio from Tower 3.\n11:41  FACILITY LOCKDOWN. Gates sealed.\n\nNote to relief: blue card\'s in my desk. Stair gate\n needs red, blue AND green. Warden\'s upstairs.',
};
