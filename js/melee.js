// Zombie_Apocalypse — hand-to-hand. Fists, a kitchen knife, a baseball bat, a crowbar, a machete, a fire axe — and three secret swords.
// Each swing is a captured move played on the upper body (your legs keep walking under it); the weapon is held in
// the right hand (fingers wrapped round the handle) and lands at the moment the captured hand moves fastest.
// Swings cost stamina — tired swings are slow and weak. Weapons wear out and break. A shove pushes zombies off you.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { boneMap } from './rig.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { weld, fpWeight, fpEye } from './weapons.js';   // [realism] [design] fpWeight/fpEye: first person framing

export const MELEE = {
  fists: { id: 'fists', name: 'FISTS', dmg: 13, reach: 1.1, stam: 6, anims: ['Punch_Jab', 'Punch_Cross'], rate: 1.25, blunt: true, knock: 0.35, dur: Infinity, head: 1.8 },
  knife: { id: 'knife', name: 'KITCHEN KNIFE', dmg: 20, reach: 1.2, stam: 6, anims: ['Punch_Jab', 'Sword_Regular_C'], rate: 1.35, blade: true, knock: 0.1, dur: 70, head: 3.5 },
  bat: { id: 'bat', name: 'BASEBALL BAT', dmg: 32, reach: 1.7, stam: 15, anims: ['Sword_Regular_A', 'Sword_Regular_B'], rate: 1.05, blunt: true, knock: 0.65, dur: 90, head: 2.6, twoHand: true },
  crowbar: { id: 'crowbar', name: 'CROWBAR', dmg: 30, reach: 1.45, stam: 13, anims: ['Sword_Regular_B', 'Sword_Regular_C'], rate: 1.15, blunt: true, knock: 0.5, dur: 260, head: 2.8, twoHand: true },
  machete: { id: 'machete', name: 'MACHETE', dmg: 42, reach: 1.55, stam: 12, anims: ['Sword_Regular_A', 'Sword_Regular_C'], rate: 1.15, blade: true, knock: 0.3, dur: 110, head: 2.6 },
  axe: { id: 'axe', name: 'FIRE AXE', dmg: 70, reach: 1.65, stam: 24, anims: ['Sword_Attack'], rate: 0.95, blade: true, heavy: true, knock: 0.9, dur: 140, head: 2.2, twoHand: true },
  // [armor] the secret swords (hidden one or two to a map: js/act/secrets.js): hit hard, reach past a machete, keep an edge
  katana: { id: 'katana', name: 'KATANA', dmg: 56, reach: 1.8, stam: 14, anims: ['Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_C'], rate: 1.15, blade: true, knock: 0.4, dur: 220, head: 2.7, twoHand: true, sword: true },
  longsword: { id: 'longsword', name: 'LONGSWORD', dmg: 64, reach: 1.9, stam: 17, anims: ['Sword_Regular_B', 'Sword_Attack', 'Sword_Regular_A'], rate: 1.05, blade: true, knock: 0.6, dur: 260, head: 2.5, twoHand: true, sword: true },
  sabre: { id: 'sabre', name: 'CAVALRY SABRE', dmg: 50, reach: 1.75, stam: 12, anims: ['Sword_Regular_C', 'Sword_Regular_A'], rate: 1.2, blade: true, knock: 0.35, dur: 150, head: 2.6, sword: true },
};
export const MELEE_ORDER = ['knife', 'bat', 'crowbar', 'machete', 'axe', 'katana', 'longsword', 'sabre'];

// ---------------------------------------------------------------- models (origin at the grip, +Y along the handle away from the pinky)
const M = {};
function mats() {
  if (M.wood) return M;
  const c = document.createElement('canvas'); c.width = 64; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = '#b08850'; g.fillRect(0, 0, 64, 256);
  for (let i = 0; i < 40; i++) { g.strokeStyle = `rgba(90,60,30,${0.2 + Math.random() * 0.3})`; g.lineWidth = 0.5 + Math.random() * 1.5; g.beginPath(); const x = Math.random() * 64; g.moveTo(x, 0); g.bezierCurveTo(x + 4, 80, x - 4, 160, x + 2, 256); g.stroke(); }
  for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(80,10,6,${0.3 + Math.random() * 0.5})`; g.beginPath(); g.arc(Math.random() * 64, 10 + Math.random() * 90, 2 + Math.random() * 6, 0, 7); g.fill(); }   // old blood near the end
  const wt = new THREE.CanvasTexture(c); wt.colorSpace = THREE.SRGBColorSpace;
  M.wood = new THREE.MeshStandardMaterial({ map: wt, roughness: 0.55 });
  M.steel = new THREE.MeshStandardMaterial({ color: 0xa8aaae, roughness: 0.32, metalness: 0.95 });
  M.dark = new THREE.MeshStandardMaterial({ color: 0x262626, roughness: 0.55, metalness: 0.4 });
  M.red = new THREE.MeshStandardMaterial({ color: 0x9a1a14, roughness: 0.45, metalness: 0.5 });
  M.grip = new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.9 });
  M.blade = new THREE.MeshStandardMaterial({ color: 0xc8cacc, roughness: 0.22, metalness: 1 });
  M.bloody = new THREE.MeshStandardMaterial({ color: 0x8a8c8e, roughness: 0.3, metalness: 0.9 });
  M.rivet = new THREE.MeshStandardMaterial({ color: 0xb89a5a, roughness: 0.35, metalness: 1 });
  M.tape = new THREE.MeshStandardMaterial({ color: 0x2a2a2c, roughness: 0.95 });
  // [realism] brushed, scuffed steel; chipped paint; a dark coated blade; the bright ground edge
  const cb = document.createElement('canvas'); cb.width = cb.height = 256; const gb = cb.getContext('2d');
  gb.fillStyle = '#dcdcdc'; gb.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 300; i++) { const x = Math.random() * 256; gb.strokeStyle = `rgba(${Math.random() < 0.5 ? '255,255,255' : '80,80,80'},${0.05 + Math.random() * 0.09})`; gb.lineWidth = 0.5 + Math.random(); gb.beginPath(); gb.moveTo(x, Math.random() * 40); gb.lineTo(x + (Math.random() - 0.5) * 3, 256 - Math.random() * 40); gb.stroke(); }
  for (let i = 0; i < 30; i++) { gb.fillStyle = `rgba(${90 + Math.random() * 30},${50 + Math.random() * 20},30,${0.05 + Math.random() * 0.08})`; gb.beginPath(); gb.arc(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 8, 0, 7); gb.fill(); }   // rust and grime
  for (let i = 0; i < 14; i++) { gb.fillStyle = `rgba(90,8,4,${0.35 + Math.random() * 0.4})`; gb.beginPath(); gb.arc(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 4, 0, 7); gb.fill(); }   // dried blood
  const brushed = new THREE.CanvasTexture(cb); brushed.colorSpace = THREE.SRGBColorSpace; brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping;
  const cp = document.createElement('canvas'); cp.width = cp.height = 256; const gp = cp.getContext('2d');
  gp.fillStyle = '#741610'; gp.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) { gp.fillStyle = `rgba(${150 + Math.random() * 40},${150 + Math.random() * 30},${150 + Math.random() * 30},${0.5 + Math.random() * 0.4})`; gp.beginPath(); const x = Math.random() * 256, y = Math.random() * 256; gp.moveTo(x, y); for (let k = 0; k < 5; k++) gp.lineTo(x + (Math.random() - 0.5) * 12, y + (Math.random() - 0.5) * 12); gp.fill(); }   // chips through to bare steel
  for (let i = 0; i < 40; i++) { gp.fillStyle = `rgba(30,10,6,${0.1 + Math.random() * 0.2})`; gp.beginPath(); gp.arc(Math.random() * 256, Math.random() * 256, 2 + Math.random() * 10, 0, 7); gp.fill(); }
  const paint = new THREE.CanvasTexture(cp); paint.colorSpace = THREE.SRGBColorSpace; paint.wrapS = paint.wrapT = THREE.RepeatWrapping;
  M.steel.map = brushed; M.blade.map = brushed; M.blade.roughness = 0.28; M.blade.color.setHex(0xd2d4d6);
  M.paint = new THREE.MeshStandardMaterial({ map: paint, roughness: 0.5, metalness: 0.35 });
  M.worn = new THREE.MeshStandardMaterial({ color: 0x8a8a88, map: brushed, roughness: 0.42, metalness: 0.9 });
  M.coated = new THREE.MeshStandardMaterial({ color: 0x2c2d2e, map: brushed, roughness: 0.6, metalness: 0.5 });
  M.edge = new THREE.MeshStandardMaterial({ color: 0xe8eaec, roughness: 0.16, metalness: 1 });
  swordMats(M, brushed);   // [armor]
  return M;
}
// [armor] the swords' own finishes: a mirror-polished blade with a frosted temper line, a cord-wrapped katana grip over
// ray skin, dark forged iron, aged brass, oiled leather, a rusty cavalry blade
function swordMats(M, brushed) {
  const cv = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t; };
  // tsuka-ito: black silk cord crossing over white ray skin, leaving the little diamond windows
  const ito = cv(64, 256, (g, w, h) => {
    g.fillStyle = '#e9e3d2'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(150,140,120,${0.2 + Math.random() * 0.3})`; g.beginPath(); g.arc(Math.random() * w, Math.random() * h, 0.6 + Math.random() * 1.2, 0, 7); g.fill(); }
    g.lineWidth = 15; g.strokeStyle = '#141416';
    for (let y = -64; y < h + 64; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + 32); g.stroke(); g.beginPath(); g.moveTo(0, y + 32); g.lineTo(w, y); g.stroke(); }
    g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,0.12)';
    for (let y = -64; y < h + 64; y += 32) for (const o of [-4, 4]) { g.beginPath(); g.moveTo(0, y + o); g.lineTo(w, y + 32 + o); g.stroke(); }
  });
  ito.repeat.set(2, 2);
  M.ito = new THREE.MeshStandardMaterial({ map: ito, roughness: 0.75 });
  // oiled brown leather over a wooden grip
  const lea = cv(64, 128, (g, w, h) => { g.fillStyle = '#4a2c18'; g.fillRect(0, 0, w, h); for (let i = 0; i < 160; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '20,10,4' : '120,80,50'},${0.08 + Math.random() * 0.14})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 6, 1 + Math.random() * 2); } });
  M.leather = new THREE.MeshStandardMaterial({ map: lea, roughness: 0.62 });
  M.polish = new THREE.MeshStandardMaterial({ color: 0xdfe2e6, map: brushed, roughness: 0.12, metalness: 1 });
  M.hamon = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.34, metalness: 0.75 });   // the frosted, hardened edge
  M.iron = new THREE.MeshStandardMaterial({ color: 0x2a2724, map: brushed, roughness: 0.55, metalness: 0.8 });
  M.brass = new THREE.MeshStandardMaterial({ color: 0xb08a3e, map: brushed, roughness: 0.38, metalness: 1 });
  M.fuller = new THREE.MeshStandardMaterial({ color: 0x8d9196, map: brushed, roughness: 0.3, metalness: 1 });
  // a cavalry blade a hundred years in a damp trunk: rust bloom over grey steel, the edge rubbed back to metal
  const rust = cv(128, 256, (g, w, h) => {
    g.fillStyle = '#7a7470'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) { const r = 2 + Math.random() * 12; const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1); gr.addColorStop(0, `rgba(${120 + Math.random() * 40},${50 + Math.random() * 20},${16},${0.45 + Math.random() * 0.4})`); gr.addColorStop(1, 'rgba(110,50,20,0)'); g.save(); g.translate(Math.random() * w, Math.random() * h); g.scale(r, r * (0.6 + Math.random())); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); }
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(40,20,10,${0.2 + Math.random() * 0.3})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); }
  });
  M.rust = new THREE.MeshStandardMaterial({ map: rust, roughness: 0.78, metalness: 0.45 });
  M.rustEdge = new THREE.MeshStandardMaterial({ color: 0xb4b2ae, map: brushed, roughness: 0.35, metalness: 0.95 });
}
// [armor] a sword blade from y0 to the point at y1: hw(t) its width (z, 0 → the guard, 1 → the point), bend(t) how far the
// whole blade curves back (−z, a katana's sori), dbl: double-edged (symmetric, an edge each side)
function swordBlade(add, y0, y1, hw, bend, w, bodyM, edgeM, grind, dbl = false) {
  const N = 14, sp = [], ed = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, y = y0 + (y1 - y0) * t, b = bend(t);
    const h = t >= 1 ? 0 : hw(t);
    if (dbl) { sp.push([b - h, y]); ed.push([b + h, y]); }
    else { sp.push([b - h * 0.42, y]); ed.push([b + h * (t > 0.9 ? 1 - (t - 0.9) / 0.1 * 0.85 : 1), y]); }   // the point (kissaki): the edge sweeps up to the spine
  }
  const tipY = y1, tipZ = bend(1) + (dbl ? 0 : -0.002);
  sp[N] = [tipZ, tipY]; ed[N] = [tipZ, tipY];
  const inner = ed.map(([z, y], i) => [z - grind * (1 - i / N * 0.5), y]);
  if (!dbl) {
    ext(add, [...sp, ...inner.slice(0, N).reverse()], w, w * 0.3, bodyM);
    ext(add, [...ed.slice(0, N + 1), ...inner.slice(0, N).reverse()].reverse(), w * 0.5, w * 0.18, edgeM);
    return;
  }
  const innerS = sp.map(([z, y], i) => [z + grind * (1 - i / N * 0.5), y]);
  ext(add, [...innerS.slice(0, N), [tipZ, tipY], ...inner.slice(0, N).reverse()], w, w * 0.3, bodyM);
  ext(add, [...ed.slice(0, N + 1), ...inner.slice(0, N).reverse()].reverse(), w * 0.5, w * 0.18, edgeM);
  ext(add, [...sp.slice(0, N + 1), ...innerS.slice(0, N).reverse()], w * 0.5, w * 0.18, edgeM);
}
// [realism] a flat part cut from its side profile (z towards the edge, y along the handle), `w` thick, edges rounded
function ext(add, pts, w, bev, m) {
  const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))), { depth: Math.max(0.0004, w - bev * 2), bevelEnabled: true, bevelThickness: bev, bevelSize: bev * 0.8, bevelSegments: 1, curveSegments: 3 });
  geo.rotateY(-Math.PI / 2).translate(w / 2 - bev, 0, 0);
  // UVs: the profile in metres, stretched so the brushing runs along the blade
  const uv = geo.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 4, uv.getY(i) * 2);
  return add(geo, m, 0, 0, 0);
}
// a blade: the flat in one material and a thinner, brighter ground edge sticking out along `edge` (z towards the edge)
function blade(add, spine, edge, w, bodyM, edgeM, grind) {
  const inner = edge.map(([z, y]) => [z - grind, y]);
  ext(add, [...spine, ...inner], w, w * 0.3, bodyM);
  ext(add, [...edge.map(([z, y]) => [z, y]), ...inner.map(([z, y]) => [z - grind * 0.5, y]).reverse()].reverse(), w * 0.55, w * 0.2, edgeM);
}
function build(id) {
  const K = mats(), g = new THREE.Group();
  const add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = true; g.add(o); return o; };
  let tip = 0.3;
  if (id === 'bat') {
    const pts = []; for (let i = 0; i <= 12; i++) { const t = i / 12; const r = t < 0.05 ? 0.024 : 0.016 + Math.pow(Math.max(0, t - 0.25) / 0.75, 1.6) * 0.022; pts.push(new THREE.Vector2(r, -0.12 + t * 0.84)); }
    pts.push(new THREE.Vector2(0.0, 0.72));
    add(new THREE.LatheGeometry(pts, 14), K.wood, 0, 0, 0);
    add(new THREE.CylinderGeometry(0.0175, 0.0175, 0.16, 10), K.grip, 0, -0.02, 0);
    for (let i = 0; i < 5; i++) add(new THREE.TorusGeometry(0.0178, 0.0016, 4, 12), K.tape, 0, -0.09 + i * 0.034, 0, Math.PI / 2 + 0.25, 0, 0);   // the tape's wound edges
    tip = 0.68;
  } else if (id === 'crowbar') {
    // [realism] a 24-inch hex-bar wrecking bar: chipped red paint, bare steel worn through at both working ends,
    // a split claw on the hook and a bent chisel at the foot
    add(new THREE.CylinderGeometry(0.0095, 0.0095, 0.6, 6), K.paint, 0, 0.22, 0);
    add(new THREE.TorusGeometry(0.05, 0.0095, 6, 14, Math.PI), K.paint, 0.05, 0.52, 0, 0, 0, 0);
    for (const z of [-0.0045, 0.0045]) add(new THREE.BoxGeometry(0.026, 0.06, 0.007), K.worn, 0.103, 0.497, z, 0, 0, 0.35).geometry.translate(0, -0.005, 0);   // claw tines
    add(new THREE.CylinderGeometry(0.0096, 0.0096, 0.05, 6), K.worn, 0, -0.06, 0);
    add(new THREE.BoxGeometry(0.019, 0.055, 0.007), K.worn, 0, -0.1, 0.008, 0.45, 0, 0);   // chisel
    tip = 0.55;
  } else if (id === 'machete') {
    // [realism] a 45 cm field machete: black-coated carbon steel with a bright ground edge, riveted black grip
    add(new RoundedBoxGeometry(0.03, 0.13, 0.026, 2, 0.009), K.grip, 0, 0.0, 0);
    add(new RoundedBoxGeometry(0.034, 0.012, 0.03, 2, 0.004), K.grip, 0, 0.068, 0);   // guard swell
    for (const y of [-0.035, 0.02]) for (const sx of [1, -1]) add(new THREE.CylinderGeometry(0.0045, 0.0045, 0.003, 8), K.rivet, sx * 0.0152, y, 0, 0, 0, Math.PI / 2);
    blade(add, [[-0.016, 0.06], [-0.017, 0.43], [-0.01, 0.5]], [[0.006, 0.515], [0.03, 0.47], [0.036, 0.38], [0.03, 0.2], [0.022, 0.06]], 0.0026, K.coated, K.blade, 0.008);
    tip = 0.52;
  } else if (id === 'axe') {
    // [realism] a fire axe: a hickory handle, a forged head painted red with the bit ground back to bright steel,
    // a pick on the back
    add(new THREE.CylinderGeometry(0.016, 0.02, 0.86, 10), K.wood, 0, 0.28, 0);
    add(new THREE.CylinderGeometry(0.0175, 0.0175, 0.12, 10), K.tape, 0, -0.06, 0);    // the grip end, taped
    ext(add, [[-0.17, 0.678], [-0.03, 0.715], [0.06, 0.71], [0.125, 0.742], [0.125, 0.592], [0.06, 0.612], [-0.03, 0.615], [-0.17, 0.67]], 0.016, 0.006, K.paint);
    ext(add, [[0.115, 0.736], [0.15, 0.765], [0.161, 0.7], [0.157, 0.63], [0.145, 0.565], [0.115, 0.597]], 0.006, 0.004, K.blade);
    tip = 0.72;
  } else if (id === 'knife') {
    // [realism] a 20 cm chef's knife: black riveted handle, a steel bolster, a satin blade with a curved belly
    add(new RoundedBoxGeometry(0.022, 0.11, 0.02, 2, 0.007), K.dark, 0, 0, 0);
    add(new RoundedBoxGeometry(0.008, 0.012, 0.03, 2, 0.003), K.steel, 0, 0.058, 0.004);   // bolster
    for (const y of [-0.03, 0.0, 0.03]) for (const sx of [1, -1]) add(new THREE.CylinderGeometry(0.0032, 0.0032, 0.003, 8), K.rivet, sx * 0.0113, y, 0, 0, 0, Math.PI / 2);
    blade(add, [[-0.008, 0.062], [-0.008, 0.2], [-0.004, 0.245], [0.0, 0.262]], [[0.004, 0.258], [0.014, 0.232], [0.023, 0.185], [0.027, 0.12], [0.027, 0.068]], 0.0018, K.blade, K.edge, 0.006);
    tip = 0.26;
  } else if (id === 'katana') {
    // [armor] a katana: a 70 cm curved blade, polished, with a frosted temper line along the edge; brass habaki, a dark
    // iron tsuba, the grip in black cord over white ray skin, iron fittings at both ends
    add(new THREE.CylinderGeometry(0.0165, 0.0155, 0.25, 14).scale(0.78, 1, 1), K.ito, 0, -0.055, 0);
    add(new THREE.CylinderGeometry(0.0175, 0.017, 0.022, 14).scale(0.8, 1, 1), K.iron, 0, 0.068, 0);   // fuchi
    add(new THREE.SphereGeometry(0.017, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.8, -0.7, 1), K.iron, 0, -0.18, 0);   // kashira
    add(new THREE.CylinderGeometry(0.04, 0.04, 0.006, 24).scale(0.85, 1, 1.05), K.iron, 0, 0.083, 0);   // tsuba
    add(new RoundedBoxGeometry(0.009, 0.026, 0.034, 2, 0.003), K.brass, 0, 0.1, 0.001);   // habaki
    swordBlade(add, 0.088, 0.8, t => 0.021 - t * 0.005, t => -0.028 * t * t, 0.0062, K.polish, K.hamon, 0.008);
    tip = 0.8;
  } else if (id === 'longsword') {
    // [armor] a medieval longsword: a straight double-edged blade with a fuller down the middle, a steel cross, a leather
    // hand-and-a-half grip with risers, a wheel pommel
    add(new THREE.CylinderGeometry(0.0145, 0.016, 0.23, 12).scale(0.85, 1, 1), K.leather, 0, -0.055, 0);
    for (let i = 0; i < 4; i++) add(new THREE.TorusGeometry(0.0158, 0.0018, 4, 14), K.leather, 0, -0.14 + i * 0.06, 0, Math.PI / 2, 0, 0);   // the risers under the leather
    add(new THREE.CylinderGeometry(0.031, 0.031, 0.02, 18), K.steel, 0, -0.195, 0, 0, 0, Math.PI / 2);   // wheel pommel
    add(new THREE.CylinderGeometry(0.009, 0.007, 0.02, 8), K.steel, 0, -0.218, 0);   // peen
    add(new RoundedBoxGeometry(0.018, 0.017, 0.2, 2, 0.006), K.steel, 0, 0.075, 0);   // the cross
    for (const sz of [1, -1]) add(new THREE.SphereGeometry(0.011, 10, 8), K.steel, 0, 0.073, sz * 0.102);   // its knobbed ends
    swordBlade(add, 0.083, 0.98, t => 0.026 - t * 0.014, () => 0, 0.0055, K.polish, K.edge, 0.006, true);
    for (const sx of [1, -1]) add(new THREE.BoxGeometry(0.0012, 0.5, 0.008), K.fuller, sx * 0.0026, 0.34, 0);   // the fuller, both faces
    tip = 0.98;
  } else if (id === 'sabre') {
    // [armor] a rusty old cavalry sabre: a gently curved single-edged blade gone brown with rust (the edge rubbed bright),
    // a brass three-bar hilt sweeping round the knuckles, a leather grip bound with twisted brass wire
    add(new THREE.CylinderGeometry(0.0135, 0.0155, 0.13, 12).scale(0.8, 1, 1), K.leather, 0, -0.01, 0, 0.12, 0, 0);
    for (let i = 0; i < 7; i++) add(new THREE.TorusGeometry(0.0146, 0.0011, 4, 12), K.brass, 0, -0.065 + i * 0.018, 0.0, Math.PI / 2 + 0.12, 0, 0);
    add(new THREE.SphereGeometry(0.016, 12, 8).scale(0.85, 0.9, 1.2), K.brass, 0, -0.083, -0.012);   // the pommel cap
    add(new RoundedBoxGeometry(0.03, 0.008, 0.085, 2, 0.003), K.brass, 0, 0.062, 0.016);   // the guard plate
    const bow = (dz) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.062, 0.055 + dz), new THREE.Vector3(0, 0.02, 0.068 + dz), new THREE.Vector3(0, -0.04, 0.058 + dz * 0.6), new THREE.Vector3(0, -0.078, 0.008)]), 16, 0.0035, 6);
    add(bow(0), K.brass, 0, 0, 0); add(bow(0.012), K.brass, 0.008, 0, 0); add(bow(0.012), K.brass, -0.008, 0, 0);   // the three bars
    swordBlade(add, 0.066, 0.86, t => 0.02 - t * 0.005, t => -0.04 * t * t, 0.0055, K.rust, K.rustEdge, 0.005);
    tip = 0.86;
  }
  weld(g);   // [realism] one mesh per material (a knife: 10 parts → 5 draw calls)
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  g.userData.tip = tip;
  return g;
}
// [realism] built once per kind and cloned (shared geometry and materials: no rebuilding for the pack's straps)
const BUILT = {};
export function makeMeleeMesh(id) { const src = BUILT[id] || (BUILT[id] = build(id)); const m = src.clone(true); m.userData = { ...src.userData }; return m; }

// ---------------------------------------------------------------- when does a swing land? (the captured hand's fastest moment)
export function analyseSwings(kind) {
  const root = skClone(kind.root), B = boneMap(root);
  const mixer = new THREE.AnimationMixer(root), out = {};
  const p = new THREE.Vector3(), q = new THREE.Vector3();
  for (const n of ['Punch_Jab', 'Punch_Cross', 'Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_C', 'Sword_Attack', 'Push', 'Zombie_Scratch']) {
    const clip = kind.clips[n]; if (!clip) continue;
    const act = mixer.clipAction(clip); act.play();
    const N = 60, d = clip.duration; let best = -1, hit = d * 0.4;
    for (let i = 0; i <= N; i++) {
      mixer.setTime(Math.min(i / N * d, d - 1e-4)); root.updateMatrixWorld(true);
      B.RightHand.getWorldPosition(p);
      if (i > 0) { const v = p.distanceTo(q); if (v > best && i / N > 0.15 && i / N < 0.8) { best = v; hit = i / N * d; } }
      q.copy(p);
    }
    act.stop(); mixer.uncacheClip(clip);
    out[n] = { hit, dur: d, hitA: Math.max(0, hit - 0.08), hitB: Math.min(d, hit + 0.06) };   // the sweep window round the fastest frame
  }
  return out;
}

// ---------------------------------------------------------------- holding it
const tA = new THREE.Vector3(), tB = new THREE.Vector3(), tC = new THREE.Vector3(), tD = new THREE.Vector3(), mB = new THREE.Matrix4();
const clamp0 = (v, hi) => Math.max(0, Math.min(v, hi));
const qS = new THREE.Quaternion(), AX = new THREE.Vector3(1, 0, 0), UPV = new THREE.Vector3(0, 1, 0), ZV = new THREE.Vector3(0, 0, 1);
const dampK = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
// these captured swings wind up slowly for a long time: start them a beat before the blow, so every swing has the same rhythm
const LEAD = { Sword_Regular_C: 0.42, Sword_Attack: 0.5 };
const fF = new THREE.Vector3(), fU = new THREE.Vector3(), fR = new THREE.Vector3();   // [design]
// [design] first-person swings: hand position p and the weapon's pointing axis s (x right, y up, z ahead of the eye) at
// the ready (R), the top of the wind-up (W), the blow (H) and the end of the follow-through (F); m = which way the edge
// travels at the blow. Picked per weapon and per swing of the combo.
const FPK = {   // (hand points kept inside the arm's reach from the right shoulder, ~0.5 m: a stretched arm fills the screen)
  ready: { R: [[0.16, -0.22, 0.36], [-0.38, 0.62, 0.72]] },
  ready2: { R: [[0.13, -0.25, 0.36], [-0.38, 0.62, 0.72]] },
  swing: { W: [[0.3, 0.0, 0.18], [0.6, 0.75, -0.25]], H: [[0.08, -0.3, 0.3], [-0.85, 0.3, 0.45]], F: [[-0.16, -0.36, 0.2], [-0.6, 0.0, -0.8]], m: [-1, 0, 0.25] },
  back: { W: [[-0.06, -0.12, 0.24], [-0.75, 0.6, -0.2]], H: [[0.0, -0.3, 0.3], [0.78, 0.42, 0.46]], F: [[0.36, -0.36, 0.14], [0.6, 0.0, -0.75]], m: [1, 0, 0.25] },
  chop: { W: [[0.1, 0.02, 0.22], [0.05, 0.6, -0.8]], H: [[0.08, -0.3, 0.3], [-0.05, 0.1, 1]], F: [[0.06, -0.44, 0.2], [0, -0.7, 0.7]], m: [0, -1, 0.3] },
  slash: { W: [[0.28, 0.04, 0.16], [0.45, 0.85, -0.2]], H: [[0.07, -0.28, 0.3], [-0.7, 0.15, 0.7]], F: [[-0.16, -0.4, 0.18], [-0.6, -0.6, 0.4]], m: [-0.8, -0.6, 0.2] },
  slashB: { W: [[-0.06, 0.0, 0.22], [-0.5, 0.82, -0.2]], H: [[0.02, -0.28, 0.3], [0.66, 0.3, 0.7]], F: [[0.36, -0.4, 0.14], [0.6, -0.6, 0.4]], m: [0.8, -0.6, 0.2] },
  stab: { W: [[0.17, -0.28, 0.16], [0, 0.15, 1]], H: [[0.07, -0.2, 0.34], [0, 0.05, 1]], F: [[0.09, -0.22, 0.3], [0, 0.05, 1]], m: [0, 0, 1], stab: true },
};
const _k = { p: [0, 0, 0], s: [0, 0, 0], m: [0, 0, 1], stab: false };
const _ease = (a, b, t) => { const k = Math.max(0, Math.min(1, (t - a) / Math.max(1e-4, b - a))); return k * k * (3 - 2 * k); };
const _mix = (A, B, k, o) => { for (let i = 0; i < 3; i++) o[i] = A[i] + (B[i] - A[i]) * k; return o; };
function fpKeys(W, S, combo, two) {
  const R = (two ? FPK.ready2 : FPK.ready).R;
  if (!S) { _k.p = R[0]; _k.s = R[1]; _k.m = [0, 0, 1]; _k.stab = false; return _k; }
  const n = (combo + 1) % 2, nm = S.name || '';
  const st = W.id === 'knife' ? (nm.startsWith('Punch') ? FPK.stab : FPK.slash) : W.heavy ? FPK.chop : W.blunt ? (n ? FPK.back : FPK.swing) : (n ? FPK.slashB : FPK.slash);
  // times: the wind-up peaks a little before the blow, the follow-through runs on to ~45 % of what's left, then home
  const t = S.t, h = Math.max(0.12, S.hitAt), w = h * 0.72, f = h + (S.end - h) * 0.45, e = S.end;
  const p = [0, 0, 0], s = [0, 0, 0];
  if (t < w) { const k = _ease(0, w, t); _mix(R[0], st.W[0], k, p); _mix(R[1], st.W[1], k, s); }
  else if (t < h) { const k = _ease(w, h, t); _mix(st.W[0], st.H[0], k, p); _mix(st.W[1], st.H[1], k, s); }
  else if (t < f) { const k = _ease(h, f, t); _mix(st.H[0], st.F[0], k, p); _mix(st.H[1], st.F[1], k, s); }
  else { const k = _ease(f, e, t); _mix(st.F[0], R[0], k, p); _mix(st.F[1], R[1], k, s); }
  _k.p = p; _k.s = s; _k.m = st.m; _k.stab = !!st.stab && t > w * 0.5 && t < f; return _k;
}
export class Melee {
  constructor(sol, scene, swings) {
    this.sol = sol; this.scene = scene; this.swings = swings;
    this.meshes = {};
    for (const id of MELEE_ORDER) { const m = makeMeleeMesh(id); m.visible = false; scene.add(m); this.meshes[id] = m; }   // [armor] shared geometry (every townsperson has a set: built once, cloned)
    this.cur = 'fists'; this.swing = null; this.cool = 0; this.combo = 0;
    this.busy = { 1: false, '-1': false };   // a hand doing something else (picking up, eating, holding the pack)
    this.T = { p: new THREE.Vector3(), f: new THREE.Vector3(), s: new THREE.Vector3(), curl: 1 };
    // the left hand on the handle of a two-hander; the right hand resting a long weapon on the shoulder between fights
    this.TL = { p: new THREE.Vector3(), f: new THREE.Vector3(), s: new THREE.Vector3(), curl: 1, blend: true };
    this.TR = { p: new THREE.Vector3(), f: new THREE.Vector3(), s: new THREE.Vector3(), curl: 0, blend: true };
    this.idleT = 0; this.restW = 0; this.twoW = 0;
  }
  get W() { return MELEE[this.cur]; }
  set(id) { this.cur = id; this.swing = null; this.show(true); }
  show(on) { for (const id in this.meshes) this.meshes[id].visible = on && id === this.cur && this.sol.visible; }
  // start a swing; returns false when you can't (already swinging, out of breath)
  attack(stamina, opt = {}) {
    // a click in the last moments of a swing is kept and chains as soon as it ends (smooth combos, no dropped clicks)
    // (any click once the blow has landed counts — not only one in the last split second)
    if (this.swing && !this.swing.push && !opt.push && this.swing.t >= this.swing.hitAt) { this.queued = { stamina, opt }; return false; }
    if (this.swing || this.cool > 0 || this.sol.dead) return false;
    const W = this.W;
    const name = opt.anim || W.anims[this.combo++ % W.anims.length];
    const tired = stamina < W.stam;
    const rate = W.rate * (tired ? 0.65 : 1) * (opt.rate || 1);
    const info = this.swings[name] || { hit: 0.4, dur: 1 };
    // the captured shove stands idle for over a second before the arms go out: start it just before they do
    // (the same for any caller that asks to skip a lead-in with opt.from, in clip seconds)
    const from = clamp0(opt.from != null ? opt.from : name === 'Push' ? info.hit - 0.3 : LEAD[name] ? info.hit - LEAD[name] : 0, info.hit - 0.05);
    // the follow-through is the same clip time for the fade and for the end of the swing (they used to disagree
    // whenever rate wasn't 1, so a new swing could restart the clip mid-motion)
    const follow = Math.min(info.dur, info.hit + 0.35);
    this.sol.playUp(name, { rate, fade: 0.08, from, fadeAt: follow, fadeOut: 0.3 });
    const hitAt = (info.hit - from) / rate;
    this.swing = { name, t: 0, hitAt, end: (follow - from) / rate + 0.12, landed: false, hitSet: new Set(),
      sweepA: (Math.max(from, info.hitA ?? info.hit - 0.08) - from) / rate, sweepB: ((info.hitB ?? info.hit + 0.06) - from) / rate, tired, power: tired ? 0.55 : 1, push: !!opt.push,
      // the whoosh belongs to the fast part of the swing, not the wind-up
      whooshAt: Math.max(0, hitAt - 0.12), whooshed: false };
    return true;
  }
  // how loud the swing's whoosh is: an axe cuts the air, a fist barely does
  get whooshK() { const W = this.W, S = this.swing; return S && S.push ? 0.2 : W.heavy ? 1 : W.id === 'fists' ? 0.15 : W.id === 'knife' ? 0.2 : W.blunt ? 0.6 : 0.35; }
  // returns 'hit' on the frame the swing lands
  update(dt) {
    this.cool -= dt;
    const S = this.swing, W = this.W;
    // a long weapon goes up on the shoulder a moment after the last swing; both hands on it whenever it's swung or held ready
    this.idleT = S ? 0 : this.idleT + dt;
    const restOn = !!W.twoHand && !S && this.idleT > 1.1 && !this.busy[1] && !this.sol.dead;
    this.restW = dampK(this.restW, restOn ? 1 : 0, restOn ? 5 : 16, dt);
    this.twoW = dampK(this.twoW, W.twoHand && !(S && S.push) && !this.busy[-1] && !this.sol.dead ? 1 : 0, 12, dt);
    if (!S) { this.whoosh = false; return null; }
    S.t += dt;
    let ev = null;
    // this.whoosh is true on the one frame the swing's whoosh should start (main.js plays SND.swing(MEL.whooshK) then)
    this.whoosh = false; if (!S.whooshed && S.t >= S.whooshAt) { S.whooshed = true; this.whoosh = true; }
    if (!S.landed && S.t >= S.hitAt) { S.landed = true; ev = 'hit'; }
    // this.sweep is true on every frame the weapon is passing through its arc (around the main hit frame):
    // main.js can test bodies again then, skipping the ones already in swing.hitSet
    this.sweep = S.t >= S.sweepA && S.t <= S.sweepB && ev !== 'hit';
    if (S.t >= S.end) {
      this.swing = null; this.cool = S.push ? 0.35 : 0.12; this.sweep = false;
      const Q = this.queued; this.queued = null;
      if (Q && !this.sol.dead) { this.cool = 0; if (this.attack(Q.stamina, Q.opt)) this.chained = (this.chained || 0) + 1; }   // main.js: charge MEL.W.stam per chained swing
    }
    return ev;
  }
  // put the weapon in the right hand, fingers round the handle
  pose(visible) {
    const id = this.cur;
    for (const k in this.meshes) if (k !== id) this.meshes[k].visible = false;
    if (id === 'fists') { this.fpFists(visible); this.fist(); return; }   // [design]
    const sol = this.sol, show = visible && sol.visible;
    // resting on the shoulder: the right hand comes up in front of the shoulder, the handle laid back over it
    // [design] first person: between swings the weapon is held up at the ready, low right in your view (the swings
    // themselves are the animation's); it never goes up on the shoulder out of sight
    const fw = show ? fpWeight(sol) : 0;
    this.fpW = (this.fpW || 0) + (fw * (this.busy[1] || (this.swing && this.swing.push) ? 0 : 1) - (this.fpW || 0)) * 0.3;   // [design] (swings too: they're keyed below)
    const restW = this.restW * (1 - fw);
    if (show && restW > 0.01 && !this.busy[1] && this.meshes[id]) {
      const yaw = sol.yaw + (sol.twist || 0), fx = Math.sin(yaw), fz = Math.cos(yaw), lx = Math.cos(yaw), lz = -Math.sin(yaw);
      const T = this.TR, sh = sol.B.RightArm.getWorldPosition(tA);
      T.p.set(sh.x + fx * 0.2 + lx * 0.07, sh.y - 0.2, sh.z + fz * 0.2 + lz * 0.07);
      T.s.set(-fx * 0.6 - lx * 0.12, 0.8, -fz * 0.6 - lz * 0.12).normalize();
      T.f.set(lx, 0, lz).addScaledVector(T.s, -(lx * T.s.x + lz * T.s.z)).normalize();
      sol.reach(1, T, restW);
    }
    if (show && this.fpW > 0.01 && this.meshes[id]) {   // [design]
      const y = sol.aimYaw ?? sol.yaw, pt = Math.max(-0.7, Math.min(0.6, sol.aimPitch || 0)), two = !!this.W.twoHand, T = this.TR;
      fF.set(Math.sin(y) * Math.cos(pt), Math.sin(pt), Math.cos(y) * Math.cos(pt)); fU.set(-Math.sin(y) * Math.sin(pt), Math.cos(pt), -Math.cos(y) * Math.sin(pt)); fR.crossVectors(fF, fU);
      // the weapon's own swing, keyed in view space: wind-up, the blow through the middle of the screen, the follow-through
      // and back to the ready (a knife stabs, a bat swings flat and back-hands, an axe chops down, a blade cuts across)
      const S = this.swing, K = fpKeys(this.W, S, this.combo, two);
      const v = (a, out) => out.set(0, 0, 0).addScaledVector(fR, a[0]).addScaledVector(fU, a[1]).addScaledVector(fF, a[2]);
      fpEye(sol, T.p).add(v(K.p, tA)); v(K.s, T.s).normalize();
      if (K.stab) { T.f.copy(fF); T.s.copy(fU); }
      else { v(K.m, T.f); T.f.addScaledVector(T.s, -T.f.dot(T.s)); if (T.f.lengthSq() < 1e-4) T.f.copy(fF).addScaledVector(fR, -0.4); T.f.addScaledVector(T.s, -T.f.dot(T.s)).normalize(); }
      sol.reach(1, T, this.fpW);
    }
    if (!this.place(visible)) return;
    // curl the fingers round it (reach to where the hand already is: only the curl changes) — unless the hand is
    // busy with something else this moment (backpack.js Hands curls it itself)
    if (!this.busy[1]) sol.curlFingers(1, 1, 1);
    // a two-hander: the left hand closes on the handle just below the right (not while it rests on the shoulder)
    const w2 = this.twoW * (1 - this.restW);
    if (show && w2 > 0.01 && !this.busy[-1]) {
      const m = this.meshes[id], T = this.TL;
      tB.copy(UPV).applyQuaternion(m.quaternion); tC.copy(ZV).applyQuaternion(m.quaternion);
      T.p.copy(m.position).addScaledVector(tB, -0.075); T.f.copy(tC); T.s.copy(tB);
      // only where the left arm can really get to it: not at full stretch, not round behind the back (a wind-up)
      const ls = sol.B.LeftArm.getWorldPosition(tD), yaw = sol.yaw + (sol.twist || 0);
      const far = ls.distanceTo(T.p), back = (T.p.x - ls.x) * Math.sin(yaw) + (T.p.z - ls.z) * Math.cos(yaw);
      const ok = (1 - Math.min(1, Math.max(0, (far - 0.5) / 0.1))) * Math.min(1, Math.max(0, (back + 0.05) / 0.12));
      if (w2 * ok > 0.01) sol.reach(-1, T, w2 * ok);
    }
  }
  // just move the weapon to where the right hand is now (after a reach has moved the hand, say)
  place(visible) {
    const B = this.sol.B, id = this.cur;
    const m = this.meshes[id]; if (!m) return false;
    m.visible = visible && this.sol.visible;
    const hand = B.RightHand.getWorldPosition(tA), mid = B.RightHandMiddle1.getWorldPosition(tB);
    const idx = B.RightHandIndex1.getWorldPosition(tC), pin = B.RightHandPinky1.getWorldPosition(tD);
    const f = mid.clone().sub(hand).normalize(), s = idx.clone().sub(pin).normalize();
    // grip point: in the palm, a little past the knuckles' base
    const palm = hand.clone().addScaledVector(f, 0.075);
    // the handle runs along s (out of the thumb side), the edge/face of the weapon points along f (where the fist punches)
    const Y = s.clone().addScaledVector(f, -s.dot(f)).normalize(), Z = f.clone().addScaledVector(Y, -f.dot(Y)).normalize(), X = new THREE.Vector3().crossVectors(Y, Z);
    mB.makeBasis(X, Y, Z); m.quaternion.setFromRotationMatrix(mB);
    // a knife thrust (the jab): the blade turns to point where the fist goes, not out of the thumb side
    if (id === 'knife') {
      const stab = this.swing && this.swing.name.startsWith('Punch') ? 1 : 0;
      this.stabW = (this.stabW || 0) + (stab - (this.stabW || 0)) * 0.25;
      if (this.stabW > 0.001) m.quaternion.multiply(qS.setFromAxisAngle(AX, this.stabW * Math.PI / 2));
    }
    m.position.copy(palm).addScaledVector(Y, -0.03);
    return true;
  }
  // empty hands make fists — but not a hand that's reaching for something, holding something, or on the backpack
  // [design] first person, bare-handed: both fists up in a guard in the lower part of the view; a jab drives the lead
  // (left) fist out and back, a cross the right, each with a little wind-up and a snap back to the guard
  fpFists(visible) {
    const sol = this.sol, fw = visible && sol.visible ? fpWeight(sol) : 0, S = this.swing;
    this.fpW = (this.fpW || 0) + (fw * (S && S.push ? 0 : 1) - (this.fpW || 0)) * 0.3;
    if (this.fpW < 0.01) return;
    const y = sol.aimYaw ?? sol.yaw, pt = Math.max(-0.7, Math.min(0.6, sol.aimPitch || 0));
    fF.set(Math.sin(y) * Math.cos(pt), Math.sin(pt), Math.cos(y) * Math.cos(pt)); fU.set(-Math.sin(y) * Math.sin(pt), Math.cos(pt), -Math.cos(y) * Math.sin(pt)); fR.crossVectors(fF, fU);
    const t = S ? S.t : 0, h = S ? Math.max(0.1, S.hitAt) : 1, e = S ? S.end : 1;
    const out = !S ? 0 : t < h * 0.35 ? -0.25 * _ease(0, h * 0.35, t) : t < h ? -0.25 + 1.25 * _ease(h * 0.35, h, t) : 1 - _ease(h, e, t);   // wind back, punch, return
    const cross = S && /Cross/.test(S.name || ''), bob = Math.sin(performance.now() / 260) * 0.004;
    for (const side of [1, -1]) {
      const T = side > 0 ? this.TR : this.TL, act = S && (cross ? side > 0 : side < 0) ? out : 0;
      fpEye(sol, T.p).addScaledVector(fR, side > 0 ? 0.13 - act * 0.08 : -0.12 + act * 0.1).addScaledVector(fU, -0.13 + act * 0.06 + bob).addScaledVector(fF, 0.3 + act * 0.12);
      T.f.copy(fF).addScaledVector(fU, 0.1 - act * 0.1).normalize(); T.s.copy(fR).multiplyScalar(side > 0 ? -1 : 1).addScaledVector(fU, 0.35).normalize();   /* knuckles forward, thumbs in and up */ T.s.addScaledVector(T.f, -T.s.dot(T.f)).normalize();
      const c0 = T.curl; T.curl = 1; if (!this.busy[side]) sol.reach(side, T, this.fpW); T.curl = c0;
    }
  }
  fist() { if (!this.busy[1]) this.sol.curlFingers(1, 1.05, 1); if (!this.busy[-1]) this.sol.curlFingers(-1, 1.05, 1); }
  tip(out) { const m = this.meshes[this.cur]; if (!m) return this.sol.B.RightHand.getWorldPosition(out); return out.set(0, m.userData.tip, 0).applyQuaternion(m.quaternion).add(m.position); }
  hideAll() { for (const k in this.meshes) this.meshes[k].visible = false; }
}

// ================================================================ [content] the crowbar's other job: padlocked supply
// crates (a few on every map, by the sheds, garages, police cars and stores). With a crowbar in the pack you pry the
// hasp off (the fire axe smashes the padlock instead); inside: crossbows, bows, flare guns and what they shoot,
// firecrackers, ammunition. Each one is built into the map (solid: you can't walk through it) by ACT.onBuild, and used
// through the one-button chooser (an ACT spot). Opening one is your own (online, everybody gets their own crate).
const CRATE_LOOT = [['crossbow', 1, 1, 0.55], ['bolts', 3, 6, 1.6], ['bow', 1, 1, 0.5], ['arrows', 3, 6, 1.4], ['flaregun', 1, 1, 0.6], ['flares', 2, 3, 1.3], ['firecracker', 2, 4, 1.7], ['ammo9', 6, 12, 1], ['shells', 3, 6, 0.8], ['bandage', 1, 2, 0.9], ['medkit', 1, 1, 0.35]];
const ARS_IDS = new Set(['crossbow', 'bolts', 'bow', 'arrows', 'flaregun', 'flares', 'firecracker']);
function crateMats(K) {
  if (K.MAT.arsCrate) return K.MAT;
  const T = K.THREE;
  // olive-drab painted planks with dark gaps, chipped to bare pine, a stencilled SUPPLIES and an arrow
  const side = K.ctex(256, 128, (g, w, h) => {
    g.fillStyle = '#4c5232'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 4; i++) { const y = i * h / 4; g.fillStyle = `rgba(${60 + Math.random() * 20},${66 + Math.random() * 16},${38 + Math.random() * 12},1)`; g.fillRect(0, y + 2, w, h / 4 - 3); g.fillStyle = 'rgba(15,14,8,0.85)'; g.fillRect(0, y, w, 2); }
    for (let i = 0; i < 160; i++) { g.strokeStyle = `rgba(30,28,16,${0.08 + Math.random() * 0.12})`; g.lineWidth = 0.6; g.beginPath(); const y = Math.random() * h; g.moveTo(Math.random() * w, y); g.lineTo(Math.random() * w, y + (Math.random() - 0.5) * 2); g.stroke(); }   // grain
    for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(${170 + Math.random() * 30},${140 + Math.random() * 20},95,${0.5 + Math.random() * 0.4})`; g.beginPath(); const x = Math.random() * w, y = Math.random() * h; g.moveTo(x, y); for (let k = 0; k < 4; k++) g.lineTo(x + (Math.random() - 0.5) * 9, y + (Math.random() - 0.5) * 6); g.fill(); }   // chips
    g.fillStyle = 'rgba(225,220,190,0.78)'; g.font = 'bold 26px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('SUPPLIES', w / 2, h * 0.47);
    g.font = 'bold 13px Arial, sans-serif'; g.fillText('NSN 8465-01  ·  THIS SIDE UP  ↑', w / 2, h * 0.72);
  });
  K.MAT.arsCrate = K.std({ map: side, roughness: 0.82 });
  K.MAT.arsBatten = K.std({ color: 0x3e4429, roughness: 0.85 });
  K.MAT.arsStrap = K.std({ color: 0x3a3a38, roughness: 0.45, metalness: 0.8 });
  K.MAT.arsBrass = K.std({ color: 0xb08a3e, roughness: 0.35, metalness: 1 });
  K.MAT.arsRope = K.std({ color: 0x8a7650, roughness: 0.95 });
  void T; return K.MAT;
}
export function setupCrates(ACT, E) {
  ACT.onBuild('*', K => {
    const W = K.W, T = K.THREE, MT = crateMats(K), crates = (W.arsCrates = []);
    const anchors = W.containers.filter(c => ['shed', 'garage', 'police', 'truck', 'store', 'register', 'car', 'attic', 'closet', 'ambulance'].includes(c.kind) && (c.floorY || 0) < 0.4 && (c.y || 0) < 1.8);
    const hash = (x, z) => { const s = Math.sin(x * 12.9898 + z * 78.233 + (W.mapId || 'm').length * 3.1) * 43758.5453; return s - Math.floor(s); };
    anchors.sort((a, b) => hash(a.x, a.z) - hash(b.x, b.z));
    const free = (x, z, fy) => {
      const B = W.bounds; if (B && (x < B.x0 + 2 || x > B.x1 - 2 || z < B.z0 + 2 || z > B.z1 - 2)) return false;
      for (const b of W.boxes) { if (b.pass || b.y1 < fy + 0.1 || b.y0 > fy + 1.2) continue; const dx = x - b.x, dz = z - b.z; if (dx * dx + dz * dz > (b.r + 0.9) ** 2) continue; const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c; if (Math.abs(lx) < b.hx + 0.6 && Math.abs(lz) < b.hz + 0.6) return false; }
      for (const D of W.doors) if (Math.hypot(D.x - x, D.z - z) < 2) return false;
      for (const c of W.containers) if (Math.hypot(c.x - x, c.z - z) < 1.2) return false;
      for (const f of W.furn || []) if (Math.hypot(f.x - x, f.z - z) < 1.2) return false;
      for (const c of crates) if (Math.hypot(c.x - x, c.z - z) < 20) return false;
      try { if (W.houseAt) for (const [ox, oz] of [[0, 0], [1.3, 0], [-1.3, 0], [0, 1.3], [0, -1.3]]) if (W.houseAt(x + ox, z + oz, fy + 0.5)) return false; } catch (e) { }   // out in the open, off the walls
      try { if (W.groundKind && /road|asphalt|water/.test(W.groundKind(x, z, fy) || '')) return false; } catch (e) { }   // never in the road (traffic) or the water
      return true;
    };
    const want = E.mobile ? 3 : 4;
    for (const a of anchors) {
      if (crates.length >= want) break;
      const fy = a.floorY || 0; let at = null;
      for (let R = 1.6; R <= 4.6 && !at; R += 0.5) for (let k = 0; k < 14 && !at; k++) { const ang = k / 14 * Math.PI * 2 + hash(a.x, a.z) * 6; const x = a.x + Math.cos(ang) * R, z = a.z + Math.sin(ang) * R; let gy = fy; try { if (W.groundY) gy = W.groundY(x, z, fy + 0.5) || fy; } catch (e) { } if (Math.abs(gy - fy) < 0.35 && free(x, z, gy)) at = { x, z, gy }; }
      if (!at) continue;
      const yaw = Math.atan2(a.x - at.x, a.z - at.z) + Math.PI;   // its front faces away from the shed (you stand clear of it)
      buildCrate(K, T, MT, at.x, at.z, at.gy, yaw, crates);
    }
  });
  ACT.registerSpot({
    id: 'content.crate', map: '*', radius: 1.7, bias: -0.04,
    where: W => (W.arsCrates || []).map(r => ({ x: r.x, z: r.z, y: 0.62, yaw: r.yaw + Math.PI, floorY: r.gy, obj: r.lid, rec: r })),
    label: ctx => { const G = ctx.G; return G.melee.crowbar != null ? 'Pry open the supply crate' : G.melee.axe != null ? 'Smash the crate\'s padlock' : 'Supply crate'; },
    sub: ctx => ctx.G.melee.crowbar != null ? 'with the crowbar' : ctx.G.melee.axe != null ? 'with the fire axe' : 'padlocked',
    canUse: (G, P, ctx) => ctx.rec.open ? false : (G.melee.crowbar != null || G.melee.axe != null) ? true : 'Padlocked. A crowbar would pry the hasp off.',
    use: ctx => openCrate(ctx, E),
    reset: inst => { const r = inst.rec; if (!r || !r.lid) return; r.open = false; r.busy = false; r.lidP.rotation.x = 0; r.lock.visible = true; r.lock.position.copy(r.lockHome); r.lock.rotation.set(0, 0, 0); },
  });
}
function buildCrate(K, T, MT, x, z, gy, yaw, crates) {
  const W2 = 0.92, H = 0.52, D = 0.58, c = Math.cos(yaw), s = Math.sin(yaw);
  const L = (lx, lz) => [x + lx * c + lz * s, z - lx * s + lz * c];   // crate space → world (THREE's rotation.y)
  const part = (geo, mat, lx, y, lz, ry = 0, rx = 0, rz = 0) => { const [wx, wz] = L(lx, lz); K.xadd(geo, mat, K.mat4(wx, gy + y, wz, yaw + ry, 1, 1, 1, rx, rz)); };
  part(new T.BoxGeometry(W2, H - 0.06, D), MT.arsCrate, 0, (H - 0.06) / 2 + 0.03, 0);                 // the body
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) part(new T.BoxGeometry(0.05, H - 0.02, 0.05), MT.arsBatten, sx * (W2 / 2 - 0.015), H / 2, sz * (D / 2 - 0.015));   // corner battens
  for (const sz of [-1, 1]) part(new T.BoxGeometry(W2 + 0.02, 0.05, 0.03), MT.arsBatten, 0, 0.055, sz * (D / 2 + 0.005));   // skids
  for (const sx of [-0.28, 0.28]) part(new T.BoxGeometry(0.035, 0.012, D + 0.012), MT.arsStrap, sx, H - 0.08, 0);   // steel straps (round the body)
  for (const sx of [-1, 1]) { part(new T.TorusGeometry(0.045, 0.008, 6, 12, Math.PI), MT.arsRope, sx * (W2 / 2 + 0.01), H * 0.6, 0, Math.PI / 2, 0, Math.PI); part(new T.BoxGeometry(0.012, 0.03, 0.12), MT.arsBatten, sx * (W2 / 2 + 0.006), H * 0.6, 0); }   // rope handles
  part(new T.BoxGeometry(0.06, 0.07, 0.008), MT.arsStrap, 0, H - 0.1, D / 2 + 0.006);                 // the hasp plate
  // the lid, on its hinge along the back edge (opens up and back)
  const [px, pz] = L(0, -D / 2);
  const lidP = new T.Group(); lidP.position.set(px, gy + H - 0.03, pz); lidP.rotation.y = yaw; K.level.add(lidP);
  const lid = new T.Mesh(new T.BoxGeometry(W2 + 0.02, 0.06, D + 0.02), MT.arsCrate); lid.position.set(0, 0.03, D / 2); lid.castShadow = true; lid.receiveShadow = true; lidP.add(lid);
  for (const lx of [-0.3, 0, 0.3]) { const b = new T.Mesh(new T.BoxGeometry(0.06, 0.02, D), MT.arsBatten); b.position.set(lx, 0.07, D / 2); lid.add(b); }
  const hasp = new T.Mesh(new T.BoxGeometry(0.04, 0.09, 0.008), MT.arsStrap); hasp.position.set(0, -0.05, D + 0.017); lidP.add(hasp);
  // the padlock: a brass body and a steel shackle through the staple
  const lock = new T.Group(); const lb = new T.Mesh(new T.BoxGeometry(0.05, 0.045, 0.02), MT.arsBrass); lb.position.y = -0.03; lock.add(lb);
  const sh = new T.Mesh(new T.TorusGeometry(0.016, 0.004, 6, 12, Math.PI), MT.arsStrap); sh.position.y = -0.008; lock.add(sh);
  const [lx2, lz2] = L(0, D / 2 + 0.03); lock.position.set(lx2, gy + H - 0.09, lz2); lock.rotation.y = yaw; K.level.add(lock);
  K.solid(x, z, W2 / 2 + 0.02, D / 2 + 0.02, yaw, gy + H + 0.03, 'wood', gy);
  crates.push({ x, z, gy, yaw, lid, lidP, lock, lockHome: lock.position.clone(), open: false });
}
function openCrate(ctx, E) {
  const r = ctx.rec, G = ctx.G; if (r.open || r.busy) return;
  const tool = G.melee.crowbar != null ? 'crowbar' : 'axe';
  r.busy = true;
  if (G.weapon !== tool && E.equipMelee) E.equipMelee(tool);   // the tool comes off the pack into your hand
  ctx.face(r.x, r.z);
  const at = ctx.pos(0.5);
  ctx.anim(tool === 'axe' ? 'Sword_Attack' : 'Fixing_Kneeling', tool === 'axe' ? { up: true } : {});
  ctx.sound('act/creak', at, { n: 2, gain: 0.5, rate: 0.8 });
  ctx.later(() => { ctx.sound('r/metal_hit', at, { n: 5, gain: 0.7 }); ctx.noise(at, 12); }, tool === 'axe' ? 0.45 : 0.7);
  ctx.later(() => {
    ctx.sound('r/wood_break', at, { n: 6, gain: 0.55 }); ctx.sound('act/mp_lid', at, { n: 2, gain: 0.5, delay: 0.15 });
    r.open = true; r.busy = false;
    // the lid swings up and back, the padlock drops in the dirt
    let k = 0, lv = 0; ctx.tick(dt => { k = Math.min(1, k + dt * 2.4); r.lidP.rotation.x = -1.95 * (1 - Math.pow(1 - k, 3)); lv -= 9.8 * dt; r.lock.position.y = Math.max(r.gy + 0.02, r.lock.position.y + lv * dt); r.lock.rotation.x += dt * 7; if (r.lock.position.y <= r.gy + 0.021) r.lock.rotation.set(Math.PI / 2, r.yaw, 0); return k < 1 || r.lock.position.y > r.gy + 0.021; });
    // what's inside: two or three things, at least one of the new arsenal
    const got = [], pickW = () => { let t = 0; for (const it of CRATE_LOOT) t += it[3]; let q = Math.random() * t; for (const it of CRATE_LOOT) { q -= it[3]; if (q <= 0) return it; } return CRATE_LOOT[0]; };
    const n = 2 + (Math.random() < 0.45 ? 1 : 0);
    for (let i = 0; i < n * 3 && got.length < n; i++) { const it = pickW(); if (got.some(g => g[0] === it[0])) continue; if (i === n * 3 - 1 || got.length < n - 1 || got.some(g => ARS_IDS.has(g[0])) || ARS_IDS.has(it[0])) got.push([it[0], it[1] + Math.floor(Math.random() * (it[2] - it[1] + 1))]); }
    if (!got.some(g => ARS_IDS.has(g[0]))) got.push(['firecracker', 2]);
    for (const [id, cnt] of got) ctx.addItem(id, cnt);
    const ITEMS0 = (E.ITEMS || {});
    ctx.toast('Supply crate: ' + got.map(([id, cnt]) => (ITEMS0[id] ? ITEMS0[id].name : id) + (cnt > 1 ? ' ×' + cnt : '')).join(', '), 'good', 'box');
    if (G.melee[tool] != null && isFinite(G.melee[tool])) G.melee[tool] = Math.max(1, G.melee[tool] - (tool === 'crowbar' ? 6 : 10));   // it takes a little out of the tool
  }, tool === 'axe' ? 0.75 : 1.1);
}
