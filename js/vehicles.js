// Zombie_Apocalypse — cars, built properly. The body is three extrusions of the side profile: a thin outer skin
// (door panels with rounded edges and real wheel arches), an inner skin (the wheel tubs) and a centre tub that is
// hollow where a real car is hollow — the cabin, the trunk, the pickup's bed, the SUV's cargo bay, the van's back.
// On top sits a real greenhouse: see-through glass panes, painted pillars and a roof, so you can see the seats, the
// dash and the steering wheel inside. Bumpers, grille, lamps (per car, so an alarm can flash them), its own plate,
// mirrors with glass, wipers, exhaust, dished rims with lug nuts and brake discs, black wheel-well liners.
// Every car is merged into a handful of meshes. Wrecks have the whole nose crumpled (body, bumper, lamps and all),
// cracked glass with panes smashed out; burnt-out ones are a rusty shell sitting on bare rims.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { detailPatch, tier } from './tex.js';   // [design3] [design] tier: phones skip the extra glass reflection and the dial texture

const M = {};
const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; };
function mats() {
  if (M.glass) return M;
  // real glass: tinted, reflective, see-through (double-sided so you see the far window from inside the car too)
  M.glass = new THREE.MeshPhysicalMaterial({ color: 0x1a252e, roughness: 0.04, metalness: 0, transmission: 0, transparent: true, opacity: 0.46, depthWrite: false, envMapIntensity: 2.2, side: THREE.DoubleSide });
  // [design] glass you can tell is there: the sky's reflection takes over toward grazing angles (fresnel), so a raked
  // windscreen reads as glass and a side window you look straight through stays clear
  M.glass.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `#include <opaque_fragment>
    { float fr = 1.0 - clamp(abs(dot(normalize(normal), normalize(vViewPosition))), 0.0, 1.0); fr = fr * sqrt(fr);
      #if defined(USE_ENVMAP) && !defined(VEH_LOW)
        gl_FragColor.rgb += getIBLRadiance(geometryViewDir, geometryNormal, 0.03) * (0.06 + fr * 0.5);
      #endif
      gl_FragColor.a = clamp(gl_FragColor.a + fr * 0.55, 0.0, 0.94); }`); };
  { let low = false; try { low = tier() > 0; } catch (e) { } if (low) M.glass.defines = { VEH_LOW: 1 }; }
  M.glass.customProgramCacheKey = () => 'vehGlassF';
  // cracked safety glass: white crazing over a darker, cloudier pane
  M.broken = new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, (g) => {
    g.fillStyle = 'rgba(24,32,40,0.62)'; g.fillRect(0, 0, 256, 256); g.strokeStyle = 'rgba(225,235,245,0.85)';
    for (let k = 0; k < 3; k++) { const x0 = Math.random() * 256, y0 = Math.random() * 256; for (let i = 0; i < 16; i++) { g.lineWidth = 0.6 + Math.random(); g.beginPath(); g.moveTo(x0, y0); let x = x0, y = y0; const a = Math.random() * 6.28; for (let s = 0; s < 7; s++) { x += Math.cos(a + (Math.random() - 0.5) * 0.6) * 18; y += Math.sin(a + (Math.random() - 0.5) * 0.6) * 18; g.lineTo(x, y); } g.stroke(); } for (let r = 6; r < 70; r += 11) { g.beginPath(); g.arc(x0, y0, r, 0, 7); g.stroke(); } }
  }), roughness: 0.15, metalness: 0.2, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide });
  M.trim = new THREE.MeshStandardMaterial({ color: 0x121314, roughness: 0.55, metalness: 0.2 });
  M.plastic = new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.8 });
  M.chrome = new THREE.MeshStandardMaterial({ color: 0xc8ccd0, roughness: 0.15, metalness: 1 });
  M.mirror = new THREE.MeshStandardMaterial({ color: 0xb4bcc4, roughness: 0.02, metalness: 1 });
  // [realism] tyres: tread blocks and grooves across the crown, a raised lettering band and moulding rings on the sidewalls
  // (lathe uvs: u round the tyre, v across the profile — sidewall, shoulder, tread 0.44..0.56, shoulder, sidewall)
  const tyreT = canvasTex(512, 128, (g, w, h) => {
    g.fillStyle = '#222'; g.fillRect(0, 0, w, h);
    const tr0 = h * 0.42, tr1 = h * 0.58;
    g.fillStyle = '#2b2b2b'; g.fillRect(0, tr0, w, tr1 - tr0);
    g.fillStyle = '#0c0c0c';
    for (let i = 0; i < 64; i++) { const x = i * w / 64; g.fillRect(x, tr0, 2.2, tr1 - tr0); g.fillRect(x + 4, h * 0.47, 3, h * 0.022); g.fillRect(x + 1, h * 0.53, 3, h * 0.022); }   // sipes and lugs
    g.fillRect(0, h * 0.49, w, h * 0.02);   // the centre groove
    for (const y of [h * 0.17, h * 0.83]) {   // [design3] raised sidewall lettering: maker, model and size, twice round
      g.fillStyle = '#272727'; g.fillRect(0, y - h * 0.045, w, h * 0.09);
      g.save(); g.translate(0, y); if (y > h / 2) g.scale(1, -1); g.font = `bold ${h * 0.085 | 0}px Helvetica`; g.textBaseline = 'middle';
      g.fillStyle = '#4a4a4a'; g.fillText('ROADMASTER', 8, 0); g.font = `${h * 0.07 | 0}px Helvetica`; g.fillText('ALL SEASON  P205/65 R16  91H', w * 0.42, 0); g.restore(); }
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, h * 0.08, w, 1); g.fillRect(0, h * 0.92, w, 1);
    g.fillStyle = 'rgba(120,110,95,0.10)'; for (let i = 0; i < 160; i++) g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1);   // road dust
  });
  tyreT.repeat.set(2, 1);
  M.tire = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tyreT, roughness: 0.9, bumpMap: tyreT, bumpScale: 0.6 });
  M.rim = new THREE.MeshStandardMaterial({ color: 0x9a9da2, roughness: 0.35, metalness: 0.9, side: THREE.DoubleSide });
  M.disc = new THREE.MeshStandardMaterial({ color: 0x5a5c60, roughness: 0.55, metalness: 0.8 });
  // [realism] lamp lenses: a headlamp's twin chrome reflector bowls behind clear fluted glass; a tail lamp's ribbed red
  // lens with a darker bezel (one texture each, shared by every car; the lamps' own emissive glow still sits on top)
  const headT = canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = '#9aa2aa'; g.fillRect(0, 0, w, h);
    for (const cx of [w * 0.28, w * 0.72]) {
      const gr = g.createRadialGradient(cx, h / 2, 2, cx, h / 2, h * 0.42); gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.18, '#e8eef4'); gr.addColorStop(0.5, '#b8c2cc'); gr.addColorStop(0.85, '#eef2f6'); gr.addColorStop(1, '#6a7078');
      g.fillStyle = gr; g.beginPath(); g.arc(cx, h / 2, h * 0.42, 0, 7); g.fill();
      g.fillStyle = '#fffbe8'; g.beginPath(); g.arc(cx, h / 2, 4, 0, 7); g.fill();   // the bulb
    }
    g.strokeStyle = 'rgba(255,255,255,0.22)'; g.lineWidth = 1; for (let x = 3; x < w; x += 5) { g.beginPath(); g.moveTo(x, 2); g.lineTo(x, h - 2); g.stroke(); }   // the glass flutes
    g.strokeStyle = '#3a3e44'; g.lineWidth = 4; g.strokeRect(1, 1, w - 2, h - 2);
  });
  const tailT = canvasTex(128, 64, (g, w, h) => {
    g.fillStyle = '#c01818'; g.fillRect(0, 0, w, h);
    for (let y = 4; y < h; y += 6) { g.fillStyle = 'rgba(255,120,110,0.35)'; g.fillRect(0, y, w, 2); g.fillStyle = 'rgba(60,0,0,0.35)'; g.fillRect(0, y + 2, w, 1); }   // ribbed lens
    for (let x = 0; x < w; x += 16) { g.fillStyle = 'rgba(70,0,0,0.25)'; g.fillRect(x, 0, 1, h); }
    g.strokeStyle = '#2a0808'; g.lineWidth = 4; g.strokeRect(1, 1, w - 2, h - 2);
  });
  M.head = new THREE.MeshStandardMaterial({ color: 0xffffff, map: headT, emissiveMap: headT, roughness: 0.05, metalness: 0.35 });
  M.tail = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tailT, emissiveMap: tailT, roughness: 0.15, emissive: 0x400000 });
  const amberT = canvasTex(64, 32, (g, w, h) => { g.fillStyle = '#d88a18'; g.fillRect(0, 0, w, h); for (let x = 2; x < w; x += 5) { g.fillStyle = 'rgba(255,220,140,0.35)'; g.fillRect(x, 0, 2, h); g.fillStyle = 'rgba(90,40,0,0.3)'; g.fillRect(x + 2, 0, 1, h); } g.strokeStyle = '#3a2408'; g.lineWidth = 3; g.strokeRect(1, 1, w - 2, h - 2); });
  M.amber = new THREE.MeshStandardMaterial({ color: 0xffffff, map: amberT, emissiveMap: amberT, roughness: 0.15 });   // [realism] fluted amber lens
  // [design] the instrument cluster you look at from the driver's seat: speedometer and rev counter with ticks and
  // numerals, a fuel and a temperature gauge, warning lamps; faintly backlit (reads at night, no light of its own)
  { const gT = canvasTex(512, 160, (g, w, h) => {
      g.fillStyle = '#0b0c0d'; g.fillRect(0, 0, w, h);
      const dial = (cx, cy, r, n, max, lab) => {
        const gr = g.createRadialGradient(cx, cy, r * 0.2, cx, cy, r); gr.addColorStop(0, '#16181a'); gr.addColorStop(1, '#050606'); g.fillStyle = gr; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill();
        g.strokeStyle = '#6a6e72'; g.lineWidth = 3; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
        for (let i = 0; i <= n * 2; i++) { const a = Math.PI * 0.75 + i / (n * 2) * Math.PI * 1.5, big = i % 2 === 0; g.strokeStyle = i > n * 1.6 ? '#d23a2a' : '#e8e4d8'; g.lineWidth = big ? 2.5 : 1.2; g.beginPath(); g.moveTo(cx + Math.cos(a) * r * (big ? 0.78 : 0.85), cy + Math.sin(a) * r * (big ? 0.78 : 0.85)); g.lineTo(cx + Math.cos(a) * r * 0.93, cy + Math.sin(a) * r * 0.93); g.stroke();
          if (big) { g.fillStyle = '#e8e4d8'; g.font = `bold ${r * 0.17 | 0}px Helvetica`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(Math.round(i / (n * 2) * max)), cx + Math.cos(a) * r * 0.6, cy + Math.sin(a) * r * 0.6); } }
        g.fillStyle = '#9a9890'; g.font = `${r * 0.14 | 0}px Helvetica`; g.fillText(lab, cx, cy + r * 0.45);
        const na = Math.PI * 0.78; g.strokeStyle = '#ff5a1e'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(na) * r * 0.82, cy + Math.sin(na) * r * 0.82); g.stroke(); g.fillStyle = '#2a2c2e'; g.beginPath(); g.arc(cx, cy, r * 0.09, 0, 7); g.fill();
      };
      dial(150, 82, 70, 6, 120, 'MPH'); dial(362, 82, 70, 4, 8, 'x1000 rpm');
      for (const [x, lab] of [[38, 'F'], [474, 'H']]) { g.strokeStyle = '#e8e4d8'; g.lineWidth = 2; g.beginPath(); g.arc(x, 110, 26, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); g.fillStyle = '#e8e4d8'; g.font = 'bold 14px Helvetica'; g.textAlign = 'center'; g.fillText(lab, x, 132); }
      for (const [x, c] of [[232, '#3a1010'], [256, '#3a2a08'], [280, '#0e2a10']]) { g.fillStyle = c; g.fillRect(x - 8, 140, 16, 9); }
    });
    try { M.low = tier() > 0; } catch (e) { M.low = false; }   // [design] phones: no dial face (its own material = a draw call per car)
    M.gauges = new THREE.MeshStandardMaterial({ map: gT, emissiveMap: gT, emissive: 0x6a6258, emissiveIntensity: 0.35, roughness: 0.25, metalness: 0 }); }
  M.reverse = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.1, metalness: 0.2 });
  M.under = new THREE.MeshStandardMaterial({ color: 0x0c0c0c, roughness: 1, side: THREE.DoubleSide });   // underside, liners, carpet
  M.seat = new THREE.MeshStandardMaterial({ color: 0x2a2724, roughness: 0.9 });
  // [design3] nothing plain inside or under the car either: woven seat cloth in stitched pleats, grained dash and trim
  // plastic, gritty underbody, worn metal on the rims and discs (box-projected detail maps: shared, no new draw calls)
  M.seat.color.setHex(0x3a3630); detailPatch(M.seat, 'fabric', { scale: 1.6, pleat: true });
  detailPatch(M.trim, 'plastic', { scale: 2 }); detailPatch(M.plastic, 'plastic', { scale: 2 });
  M.under.color.setHex(0x1a1918); detailPatch(M.under, 'rough');
  detailPatch(M.rim, 'metal', { scale: 3, mid: 0.5 }); detailPatch(M.disc, 'metal', { scale: 3, mid: 0.5 });
  // [realism] a burnt-out shell: soot-black metal with grey ash, blistered paint flecks and rust bleeding through;
  // bare rust is mottled orange-brown with dark pitting; rust patches have ragged edges (alpha-tested)
  const blot = (g, n, col, r0, r1, w, h) => { for (let i = 0; i < n; i++) { g.fillStyle = col(); g.beginPath(); const x = Math.random() * w, y = Math.random() * h, r = r0 + Math.random() * (r1 - r0); for (let a = 0; a < 6.3; a += 0.5) { const rr = r * (0.6 + Math.random() * 0.5); g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr); } g.fill(); } };
  const burntT = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#2a221c'; g.fillRect(0, 0, w, h);
    blot(g, 22, () => `rgba(${80 + Math.random() * 40 | 0},${40 + Math.random() * 16 | 0},${18 + Math.random() * 8 | 0},${0.12 + Math.random() * 0.22})`, 6, 26, w, h);   // rust bleeding through
    blot(g, 34, () => `rgba(10,8,7,${0.35 + Math.random() * 0.4})`, 10, 40, w, h);                                                  // soot
    blot(g, 14, () => `rgba(110,105,98,${0.07 + Math.random() * 0.1})`, 4, 14, w, h);                                           // grey ash
    for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(${150 + Math.random() * 60 | 0},${130 + Math.random() * 40 | 0},110,${Math.random() * 0.35})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 2, 1 + Math.random() * 2); }   // blistered flecks
    for (let i = 0; i < 25; i++) { g.strokeStyle = `rgba(70,36,16,${0.12 + Math.random() * 0.2})`; g.lineWidth = 1 + Math.random() * 2; const x = Math.random() * w; g.beginPath(); g.moveTo(x, Math.random() * h * 0.5); g.lineTo(x + (Math.random() - 0.5) * 6, h * (0.6 + Math.random() * 0.4)); g.stroke(); }   // rust runs
  });
  const rustT = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#3e2416'; g.fillRect(0, 0, w, h);
    blot(g, 50, () => `rgba(${95 + Math.random() * 40 | 0},${45 + Math.random() * 20 | 0},${18 + Math.random() * 10 | 0},${0.25 + Math.random() * 0.3})`, 4, 20, w, h);
    blot(g, 40, () => `rgba(25,14,8,${0.3 + Math.random() * 0.4})`, 2, 10, w, h);
    for (let i = 0; i < 500; i++) { g.fillStyle = `rgba(${Math.random() < 0.6 ? '20,10,5' : '130,70,32'},${Math.random() * 0.45})`; g.fillRect(Math.random() * w, Math.random() * h, 1.5, 1.5); }
  });
  M.burnt = new THREE.MeshStandardMaterial({ color: 0xffffff, map: burntT, roughness: 0.92, metalness: 0.35, bumpMap: burntT, bumpScale: 0.8 });
  M.rust = new THREE.MeshStandardMaterial({ color: 0xffffff, map: rustT, roughness: 0.9, metalness: 0.25, bumpMap: rustT, bumpScale: 1 });
  M.rustPatch = new THREE.MeshStandardMaterial({ color: 0xffffff, map: rustT, roughness: 0.9, metalness: 0.25, alphaTest: 0.5, alphaMap: canvasTex(128, 128, (g, w, h) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.beginPath(); for (let a = 0; a < 6.3; a += 0.25) { const rr = w * (0.3 + Math.random() * 0.17); g.lineTo(w / 2 + Math.cos(a) * rr, h / 2 + Math.sin(a) * rr); } g.fill();
    for (let i = 0; i < 18; i++) { g.beginPath(); const a = Math.random() * 6.3, d = w * (0.3 + Math.random() * 0.15); g.arc(w / 2 + Math.cos(a) * d, h / 2 + Math.sin(a) * d, 3 + Math.random() * 9, 0, 7); g.fill(); }
  }) });
  M.white = new THREE.MeshStandardMaterial({ color: 0xe4e4e0, roughness: 0.5 }); M.white.userData.dt = 'paint';   // [design3]
  M.star = new THREE.MeshStandardMaterial({ map: canvasTex(128, 128, (g) => {   // the blue Star of Life
    g.translate(64, 64); g.fillStyle = '#1550b8'; for (let k = 0; k < 3; k++) { g.save(); g.rotate(k * Math.PI / 3); g.fillRect(-15, -58, 30, 116); g.restore(); }
    g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, -40); g.lineTo(0, 42); g.stroke(); g.beginPath(); g.moveTo(-4, -30); g.bezierCurveTo(14, -24, 12, -10, 0, -6); g.bezierCurveTo(-12, -2, -12, 10, 0, 14); g.bezierCurveTo(10, 18, 10, 28, 2, 32); g.lineWidth = 4; g.stroke();
  }), transparent: true, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2 });
  return M;
}
// every car gets its own plate
function plateMat(text) {
  const L = () => String.fromCharCode(65 + Math.random() * 26 | 0);
  text ||= L() + L() + L() + ' ' + Math.floor(100 + Math.random() * 899);
  const t = canvasTex(128, 64, (g) => { g.fillStyle = '#e8e4d8'; g.fillRect(0, 0, 128, 64); g.strokeStyle = '#30405a'; g.lineWidth = 4; g.strokeRect(2, 2, 124, 60); g.fillStyle = '#20304a'; g.font = 'bold 27px Helvetica'; g.textAlign = 'center'; g.fillText(text, 64, 46, 116); g.font = '9px Helvetica'; g.fillText('MAPLE COUNTY', 64, 14, 116);   /* [fix100] maxWidth */ });
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 });
}
const lamp = (m, e) => { const o = m.clone(); o.emissive = new THREE.Color(e); o.emissiveIntensity = 0; return o; };

// ---------------------------------------------------------------- shapes
// side profiles in (z = along the car, y = up); front is +z.
//  side: the silhouette below the windows (outer skin).  pts: the centre tub, hollow where the car is hollow.
//  glass: [rear base, rear top, front top, front base] of the side window outline.  cab: floor height f, cabin z0..z1,
//  where the front seat backs (front) and rear bench (rear) stand.  load: where the cargo sits (floor y, centre z).
const PROFILES = {
  sedan: { L: 4.6, W: 1.82, H: 1.45, wheelZ: [1.42, -1.42], r: 0.34, tumble: 0.2,
    side: [[-2.3, 0.42], [-2.33, 0.82], [-2.18, 0.98], [-1.2, 1.02], [1.12, 1.02], [2.02, 0.9], [2.3, 0.78], [2.33, 0.42]],
    pts: [[-2.3, 0.42], [-2.33, 0.8], [-2.24, 0.8], [-2.24, 0.5], [-1.24, 0.5], [-1.24, 0.95], [-1.0, 0.95], [-1.0, 0.4], [0.98, 0.4], [1.12, 1.0], [2.02, 0.9], [2.3, 0.78], [2.33, 0.42]],
    glass: [[-1.18, 1.04], [-0.73, 1.39], [0.42, 1.42], [1.1, 1.04]], pillars: [-0.05],
    cab: { f: 0.435, z0: -1.0, z1: 0.98, front: 0.02, rear: -0.9 }, load: { y: 0.535, z: -1.74, z0: -2.24, z1: -1.24 } },
  suv: { L: 4.75, W: 1.9, H: 1.8, wheelZ: [1.48, -1.45], r: 0.39, tumble: 0.15, hatchGlass: true,
    side: [[-2.35, 0.5], [-2.38, 1.18], [1.13, 1.2], [2.12, 1.1], [2.38, 0.95], [2.4, 0.5]],
    pts: [[-2.35, 0.5], [-2.38, 0.5], [1.0, 0.5], [1.13, 1.18], [2.12, 1.1], [2.38, 0.95], [2.4, 0.5]],
    glass: [[-2.34, 1.2], [-2.28, 1.72], [0.53, 1.73], [1.13, 1.22]], pillars: [-0.05, -1.25],
    cab: { f: 0.535, z0: -2.36, z1: 1.0, front: -0.08, rear: -1.18 }, load: { y: 0.535, z: -1.86 } },
  pickup: { L: 5.2, W: 1.9, H: 1.8, wheelZ: [1.72, -1.6], r: 0.4, tumble: 0.15,
    side: [[-2.6, 0.55], [-2.62, 1.08], [-0.56, 1.08], [-0.54, 1.22], [1.33, 1.22], [2.32, 1.12], [2.58, 0.98], [2.6, 0.55]],
    pts: [[-2.6, 0.55], [-2.62, 0.65], [-0.6, 0.65], [-0.6, 1.2], [-0.45, 1.2], [-0.45, 0.52], [1.2, 0.52], [1.33, 1.2], [2.32, 1.12], [2.58, 0.98], [2.6, 0.55]],
    glass: [[-0.53, 1.24], [-0.53, 1.71], [0.73, 1.73], [1.33, 1.24]], pillars: [], bed: [-2.6, -0.62],
    cab: { f: 0.555, z0: -0.45, z1: 1.2, front: -0.28, rear: null, bench: true }, load: { y: 0.69, z: -1.6 } },
  van: { L: 5.4, W: 2.0, H: 2.45, wheelZ: [1.85, -1.75], r: 0.4, tumble: 0.08, noRear: true,
    side: [[-2.7, 0.55], [-2.72, 2.45], [0.42, 2.45], [0.42, 1.55], [1.48, 1.52], [2.55, 1.25], [2.7, 1.0], [2.72, 0.55]],
    pts: [[-2.7, 0.55], [-2.72, 0.62], [-1.72, 0.62], [-1.72, 2.36], [-2.72, 2.36], [-2.72, 2.45], [0.42, 2.45], [0.42, 0.65], [1.38, 0.65], [1.48, 1.5], [2.55, 1.25], [2.7, 1.0], [2.72, 0.55]],
    glass: [[0.45, 1.55], [0.5, 2.3], [1.08, 2.37], [1.48, 1.6]], pillars: [],
    cab: { f: 0.685, z0: 0.45, z1: 1.38, front: 0.56, rear: null }, load: { y: 0.655, z: -2.2 } },
};
const shapeOf = pts => { const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]); s.closePath(); return s; };
// a side outline (z,y) with the two wheel arches cut out of its bottom
function archShape(P, top, ar) {
  const s = new THREE.Shape(); const [fz, rz] = P.wheelZ, base = top[0][1];
  s.moveTo(top[0][0], top[0][1]); for (let i = 1; i < top.length; i++) s.lineTo(top[i][0], top[i][1]);
  s.lineTo(fz + ar, base); s.absarc(fz, P.r + 0.02, ar, 0, Math.PI, false);
  s.lineTo(rz + ar, base); s.absarc(rz, P.r + 0.02, ar, 0, Math.PI, false);
  s.lineTo(top[0][0], top[0][1]);
  return s;
}
// extrude a side outline across the car from x0 to x1 with rounded edges; world-ish uvs so paint doesn't stretch
function slabX(shape, x0, x1, bev, curve = 14) {
  const d = Math.max(0.002, x1 - x0 - bev * 2);
  const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: bev > 0, bevelThickness: bev, bevelSize: bev, bevelSegments: bev > 0.03 ? 2 : 1, curveSegments: curve });
  g.rotateY(-Math.PI / 2); g.translate(x1 - bev, 0, 0);   // shape x → car z, extrusion → across the car
  const p = g.attributes.position, uv = g.attributes.uv, nm = g.attributes.normal;
  // [realism] tops (hood, roof, sills) are mapped from above, so paint grime and rust don't streak across them
  for (let i = 0; i < p.count; i++) { const up = nm && Math.abs(nm.getY(i)) > 0.75; uv.setXY(i, (p.getZ(i) + (up ? 0 : p.getX(i) * 0.3)) / 2.2, (up ? p.getX(i) + 7 : p.getY(i)) / 2.2); }
  return g;
}
// the inner skin rides up over each wheel (wheel tubs): lift the tub outline wherever it would cut into an arch
function lift(P, pts) {
  const R = P.r + 0.13, yc = P.r + 0.02;
  const hump = z => { let y = -9; for (const wz of P.wheelZ) { const d = Math.abs(z - wz); if (d < R) y = Math.max(y, yc + Math.sqrt(R * R - d * d)); } return y; };
  const out = [pts[0]];   // extra points only where a floor crosses a wheel
  for (let i = 1; i < pts.length; i++) { const [z0, y0] = pts[i - 1], [z1, y1] = pts[i]; if (Math.abs(y1 - y0) < 0.02 && Math.abs(z1 - z0) > 0.1) { const n = Math.ceil(Math.abs(z1 - z0) / 0.06); for (let k = 1; k < n; k++) { const z = z0 + (z1 - z0) * k / n; if (hump(z) > -9 + 1) out.push([z, y0 + (y1 - y0) * k / n]); } } out.push(pts[i]); }
  const res = out.map((p, i) => i === 0 || i === out.length - 1 ? p : [p[0], Math.max(p[1], hump(p[0]))]);
  return res.filter((p, i) => i === 0 || Math.hypot(p[0] - res[i - 1][0], p[1] - res[i - 1][1]) > 1e-4);
}
// keep the part of a polygon between two z values (to split a side window at its pillars)
function clipZ(poly, lo, hi) {
  const cut = (pts, inside, at) => { const o = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length], ia = inside(a), ib = inside(b); if (ia) o.push(a); if (ia !== ib) { const t = (at - a[0]) / (b[0] - a[0]); o.push([at, a[1] + (b[1] - a[1]) * t]); } } return o; };
  return cut(cut(poly, p => p[0] >= lo, lo), p => p[0] <= hi, hi);
}
function quad(a, b, c, d) {   // two triangles a-b-c, a-c-d with 0..1 uvs
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c, a, c, d].flatMap(v => [v.x, v.y, v.z]), 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1], 2));
  g.computeVertexNormals(); return g;
}
function tireGeo(r, w) {   // rounded shoulders and a slight sidewall bulge
  const R = r, ri = r * 0.62, h = w / 2, V = (a, b) => new THREE.Vector2(a, b);
  const pts = [V(ri, -h), V(R * 0.84, -h - 0.008), V(R - 0.045, -h), V(R - 0.015, -h + 0.014), V(R, -h + 0.045), V(R, h - 0.045), V(R - 0.015, h - 0.014), V(R - 0.045, h), V(R * 0.84, h + 0.008), V(ri, h)];
  return new THREE.LatheGeometry(pts, 22).rotateZ(Math.PI / 2);
}
function rimGeo(r, w) {   // a dished rim: lip, concave face, five spokes standing proud of it, a hub and five lug nuts; outer face is +x
  const rr = r * 0.62, V = (a, b) => new THREE.Vector2(a, b);
  const prof = [V(rr + 0.004, -w * 0.45), V(rr + 0.004, w * 0.3), V(rr + 0.018, w * 0.36), V(rr + 0.012, w * 0.42), V(rr - 0.012, w * 0.4), V(rr * 0.75, w * 0.22), V(r * 0.2, w * 0.12), V(r * 0.17, w * 0.2), V(r * 0.12, w * 0.26), V(0.001, w * 0.27)];
  const parts = [new THREE.LatheGeometry(prof, 22).rotateZ(-Math.PI / 2)];
  for (let k = 0; k < 5; k++) {
    const f = k / 5 * Math.PI * 2, c = Math.cos(f), s = Math.sin(f);
    const a = new THREE.Vector3(w * 0.2, r * 0.17 * c, r * 0.17 * s), b = new THREE.Vector3(w * 0.37, (rr - 0.012) * c, (rr - 0.012) * s);
    const dir = b.clone().sub(a), len = dir.length();
    const sp = new THREE.BoxGeometry(0.035, len, 0.05); sp.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize())); sp.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2); parts.push(sp);
    const nut = new THREE.CylinderGeometry(0.012, 0.012, 0.022, 6).rotateZ(-Math.PI / 2); nut.translate(w * 0.27, 0.06 * Math.cos(f + 0.63), 0.06 * Math.sin(f + 0.63)); parts.push(nut);
  }
  return mergeGeometries(parts.map(p => { const q = p.index ? p.toNonIndexed() : p; for (const k of Object.keys(q.attributes)) if (!['position', 'normal', 'uv'].includes(k)) q.deleteAttribute(k); return q; }));
}
// rounded boxes: small parts get a single rounding segment (they're tiny on screen), big panels two
const RBC = new Map();
const rb = (w, h, d, r = 0.03) => { const k = [w, h, d, r].map(v => v.toFixed(3)).join(); let g = RBC.get(k); if (!g) { g = new RoundedBoxGeometry(w, h, d, Math.max(w, h, d) > 0.7 ? 2 : 1, Math.min(r, w / 2.1, h / 2.1, d / 2.1)); RBC.set(k, g); } return g; };

// ---------------------------------------------------------------- one car → merged meshes
function piece(list, mat, geo, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const g = (geo.index ? geo.toNonIndexed() : geo.clone());
  if (g.attributes.uv === undefined) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  if (g.attributes.normal === undefined) g.computeVertexNormals();
  g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
  (list.get(mat) || list.set(mat, []).get(mat)).push(g);
}
// a rounded bar from point a to point b; w is its thickness across the car (local x), d its other side
function bar(list, mat, a, b, w, d, r = 0.015) {
  const dir = b.clone().sub(a), len = dir.length(); if (len < 1e-4) return;
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()));
  piece(list, mat, rb(w, len, d, r), (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, e.x, e.y, e.z);
}
// the wreck's crumple: the nose is pushed back about 0.4 m and down, with buckles, the right side dented in (same for every part,
// so bumper, lamps and plate move with the sheet metal). Normals are only recomputed where something moved.
function crumple(geo, P) {
  const p = geo.attributes.position, n = geo.attributes.normal, moved = new Uint8Array(p.count), z0 = P.L / 2 - 0.9;
  for (let i = 0; i < p.count; i++) {
    let z = p.getZ(i), x = p.getX(i), y = p.getY(i);
    if (z > z0) { const d = z - z0, k = d / 0.9; z = z0 + 0.85 * (1 - Math.exp(-d / 0.85)); y -= k * 0.12 - Math.sin(x * 9) * 0.03 * k; x *= 1 - Math.min(k, 1.3) * 0.06; moved[i] = 1; }   // squashed, but front parts stay in front
    if (x > 0 && Math.abs(z + 0.3) < 0.7) { x -= (1 - Math.abs(z + 0.3) / 0.7) * 0.12; moved[i] = 1; }
    p.setXYZ(i, x, y, z);
  }
  const old = n.array.slice(); geo.computeVertexNormals();
  for (let i = 0; i < p.count; i++) if (!moved[i]) n.setXYZ(i, old[i * 3], old[i * 3 + 1], old[i * 3 + 2]);
}
function meshes(list, parent, castM) {
  for (const [mat, geos] of list) { const m = new THREE.Mesh(mergeGeometries(geos), mat); m.castShadow = castM.includes(mat); m.receiveShadow = !mat.transparent; parent.add(m); }
}
// type: sedan | suv | pickup | van ; opts: { wreck, burnt, police, ambulance, white, red, noSearch }
export function buildCar(type, paint, opts = {}) {
  const K = mats(), P = PROFILES[type] || PROFILES.sedan;
  const list = new Map(), wl = new Map(), swl = new Map();   // body parts (crumpled on a wreck), wheel parts (never), the steering wheel
  let swAt = null;
  const W = P.W, hw = W / 2, Gp = P.glass, ar = P.r + 0.07, base = P.side[0][1];
  const burnt = !!opts.burnt, wreck = !!opts.wreck;
  const burn = m => burnt ? K.burnt : m;
  const paintM = burnt ? K.burnt : paint;
  const plateM = burnt ? K.burnt : plateMat(opts.police ? 'MCPD ' + (10 + Math.random() * 89 | 0) : '');
  const amb = burnt ? K.burnt : lamp(K.amber, 0xff8a10), head = burnt ? K.burnt : lamp(K.head, 0xfff2d0);
  const tailM = burn(K.tail), chromeM = burn(K.chrome), trimM = burn(K.trim), plasticM = burn(K.plastic), seatM = burnt ? K.rust : K.seat;

  // ---- body: outer skins, inner skins (wheel tubs), centre tub
  for (const sx of [-1, 1]) {
    piece(list, paintM, slabX(archShape(P, P.side, ar), sx > 0 ? hw - 0.1 : -hw, sx > 0 ? hw : -hw + 0.1, 0.04));
    piece(list, paintM, slabX(archShape(P, lift(P, P.pts), ar), sx > 0 ? hw - 0.3 : -hw + 0.1, sx > 0 ? hw - 0.1 : -hw + 0.3, 0.02));
  }
  const cp = P.pts.map((p, i) => i === 0 || i === P.pts.length - 1 ? [p[0], base - 0.1] : p);
  piece(list, paintM, slabX(shapeOf(cp), -(hw - 0.28), hw - 0.28, 0.03));
  piece(list, K.under, new THREE.BoxGeometry(W - 0.62, 0.04, P.L - 0.6), 0, base - 0.12, 0);   // under-tray
  // wheel wells: a black liner over each tyre and a black inner wall, so you never see daylight through the arch
  for (const wz of P.wheelZ) for (const sx of [-1, 1]) {
    piece(list, K.under, new THREE.CylinderGeometry(ar - 0.045, ar - 0.045, 0.27, 16, 1, true, 0, Math.PI).rotateZ(Math.PI / 2), sx * (hw - 0.165), P.r + 0.02, wz);
    piece(list, K.under, new THREE.BoxGeometry(0.01, ar * 1.1, ar * 2), sx * (hw - 0.29), P.r + 0.02 + ar * 0.4, wz);
  }

  // ---- greenhouse: glass panes, pillars, roof
  const yB = Math.min(Gp[0][1], Gp[3][1]), xb = hw - 0.05, X = y => xb - (y - yB) * P.tumble;
  const V = (sx, z, y, dx = 0) => new THREE.Vector3(sx * (X(y) - dx), y, z);
  const glassM = burnt ? null : wreck ? K.broken : K.glass;
  const lerpY = (a, b, z) => a[1] + (b[1] - a[1]) * THREE.MathUtils.clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
  if (glassM) {
    const cuts = [-99, ...[...P.pillars].sort((a, b) => a - b), 99], panes = [];
    for (const sx of [-1, 1]) for (let i = 0; i < cuts.length - 1; i++) { const poly = clipZ(Gp, cuts[i], cuts[i + 1]); if (poly.length >= 3) panes.push({ sx, poly }); }
    let smash = wreck ? 1 + (Math.random() < 0.5 ? 1 : 0) : 0;   // a wreck has a pane or two smashed out
    while (smash-- > 0 && panes.length > 1) panes.splice(Math.random() * panes.length | 0, 1);
    for (const { sx, poly } of panes) {
      const g = new THREE.ShapeGeometry(shapeOf(poly)), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const z = p.getX(i), y = p.getY(i); p.setXYZ(i, sx * X(y), y, z); }
      g.computeVertexNormals(); piece(list, glassM, g);
    }
    const [g0, g1, g2, g3] = Gp;
    piece(list, glassM, quad(V(-1, g3[0], g3[1], 0.015), V(1, g3[0], g3[1], 0.015), V(1, g2[0], g2[1], 0.015), V(-1, g2[0], g2[1], 0.015)));   // windshield
    if (!P.hatchGlass && !P.noRear) piece(list, glassM, quad(V(1, g0[0], g0[1], 0.015), V(-1, g0[0], g0[1], 0.015), V(-1, g1[0], g1[1], 0.015), V(1, g1[0], g1[1], 0.015)));   // rear window
  }
  {
    const [g0, g1, g2, g3] = Gp, topW = 2 * X((g1[1] + g2[1]) / 2) + 0.08;
    bar(list, paintM, new THREE.Vector3(0, g1[1] + 0.035, g1[0] - 0.03), new THREE.Vector3(0, g2[1] + 0.035, g2[0] + 0.03), topW, 0.055, 0.025);   // roof
    for (const sx of [-1, 1]) {
      bar(list, paintM, V(sx, g1[0] - 0.02, g1[1] + 0.01), V(sx, g2[0] + 0.02, g2[1] + 0.01), 0.06, 0.07);             // roof rail
      bar(list, paintM, V(sx, g3[0] + 0.01, g3[1] - 0.02), V(sx, g2[0], g2[1] + 0.02), 0.055, 0.085);                  // A-pillar
      bar(list, paintM, V(sx, g0[0] - 0.01, g0[1] - 0.02), V(sx, g1[0], g1[1] + 0.02), 0.06, type === 'sedan' ? 0.15 : 0.1);   // C (or D) pillar
      for (const pz of P.pillars) bar(list, trimM, V(sx, pz, lerpY(g0, g3, pz) - 0.02), V(sx, pz, lerpY(g1, g2, pz) + 0.065), 0.055, 0.085);   // B-pillars
      bar(list, type === 'sedan' ? chromeM : trimM, V(sx, g0[0], g0[1] + 0.005, -0.012), V(sx, g3[0], g3[1] + 0.005, -0.012), 0.025, 0.02, 0.008);   // belt trim
    }
    // wipers parked at the bottom of the windshield
    for (const wx of [-0.22, 0.34]) piece(list, trimM, rb(0.5, 0.014, 0.022, 0.006), wx, g3[1] + 0.035, g3[0] - 0.06, 0, 0, wx > 0 ? 0.05 : -0.03);
  }

  // ---- interior: carpet, seats with headrests, rear bench, dash, wheel
  {
    const C = P.cab, f = C.f, iw = W - 0.62, back = (sx, z, w) => {
      if (burnt) {   // the foam and covers are gone: a rusty seat pan, springs and the bare back frame
        piece(list, K.rust, rb(w, 0.03, 0.46, 0.01), sx, f + 0.17, z + 0.27);
        for (let k = 0; k < 4; k++) piece(list, K.under, new THREE.TorusGeometry(0.035, 0.006, 4, 8).rotateX(Math.PI / 2), sx - w / 2 + (k + 0.5) * w / 4, f + 0.2, z + 0.27);
        const A = (dx, dy, dz) => new THREE.Vector3(sx + dx, f + dy, z + dz), e = w / 2 - 0.02;
        bar(list, K.rust, A(-e, 0.18, 0), A(-e, 0.72, -0.1), 0.025, 0.025, 0.008); bar(list, K.rust, A(e, 0.18, 0), A(e, 0.72, -0.1), 0.025, 0.025, 0.008); bar(list, K.rust, A(-e, 0.72, -0.1), A(e, 0.72, -0.1), 0.025, 0.025, 0.008);
        return;
      }
      piece(list, seatM, rb(w, 0.14, 0.48, 0.05), sx, f + 0.14, z + 0.27);                              // cushion
      piece(list, seatM, rb(w, 0.52, 0.12, 0.05), sx, f + 0.47, z, -0.18);                              // backrest
      for (const hx of w > 0.6 ? [-w / 3, w / 3] : [0]) piece(list, seatM, rb(0.24, 0.16, 0.1, 0.04), sx + hx, f + 0.82, z - 0.07, -0.18);   // headrest
    };
    piece(list, K.under, new THREE.BoxGeometry(iw, 0.012, C.z1 - C.z0 - 0.04), 0, f - 0.006, (C.z0 + C.z1) / 2);   // carpet
    if (C.bench) back(0, C.front, iw - 0.04); else for (const sx of [-0.33, 0.33]) back(sx, C.front, 0.46);
    if (C.rear != null) back(0, C.rear, iw - 0.04);
    if (!C.bench && type !== 'van') piece(list, plasticM, rb(0.2, 0.2, 0.55, 0.04), 0, f + 0.1, C.front + 0.3);   // centre console
    const dy = Gp[3][1] - 0.07, dz = C.z1 - 0.14;
    piece(list, plasticM, rb(iw, 0.17, 0.42, 0.06), 0, dy, dz);                                                     // dash
    if (!burnt) { piece(list, plasticM, rb(0.38, 0.07, 0.14, 0.03), 0.33, dy + 0.09, dz - 0.12); piece(list, K.under, rb(0.36, 0.06, 0.01, 0.004), 0.33, dy + 0.09, dz - 0.205); if (!K.low) piece(list, K.gauges, new THREE.PlaneGeometry(0.34, 0.1).rotateY(Math.PI), 0.33, dy + 0.09, dz - 0.2115);   /* [design] the dials */   // [realism] instrument binnacle and its dark dials
      for (const vx of [-0.05, 0.05]) piece(list, trimM, rb(0.06, 0.02, 0.012, 0.004), vx, dy + 0.06, dz - 0.215); piece(list, trimM, rb(0.2, 0.1, 0.012, 0.004), 0, dy - 0.02, dz - 0.215); }   // vents, radio
    if (!burnt) {
      piece(swl, K.trim, new THREE.TorusGeometry(0.17, 0.02, 6, 20));                                              // steering wheel (driver on the left; its own little mesh so it can turn)
      bar(list, K.trim, new THREE.Vector3(0.33, dy + 0.04, dz - 0.28), new THREE.Vector3(0.33, dy - 0.02, dz - 0.1), 0.05, 0.05);
      piece(swl, K.trim, rb(0.32, 0.05, 0.08, 0.02));                                                              // its spokes
      piece(swl, K.trim, new THREE.CylinderGeometry(0.055, 0.065, 0.05, 16).rotateX(Math.PI / 2), 0, 0, -0.012); piece(swl, K.trim, new THREE.CylinderGeometry(0.014, 0.014, 0.004, 12).rotateX(Math.PI / 2), 0, 0, -0.038);   // [design] the horn pad and its badge
      swAt = [0.33, dy + 0.06, dz - 0.3];
      // [design] the rest of a real cabin: door cards in seat cloth with an armrest and a pull, the rear-view mirror on
      // its stem, two sun visors, a gear lever and handbrake on the console, a glovebox line and a dark dash top
      const top = Gp[2], beltY = Gp[3][1] - 0.04, xi = hw - 0.1 - P.tumble * 0.2, dc0 = Math.max(C.z0 + 0.06, C.z0), dc1 = dz - 0.16;
      for (const sx of [-1, 1]) {
        piece(list, seatM, rb(0.022, beltY - f - 0.12, dc1 - dc0, 0.008), sx * xi, (beltY + f + 0.12) / 2, (dc0 + dc1) / 2);
        piece(list, trimM, rb(0.06, 0.035, Math.min(0.5, (dc1 - dc0) * 0.5), 0.012), sx * (xi - 0.03), f + 0.36, dc1 - Math.min(0.5, (dc1 - dc0) * 0.5) / 2 - 0.12);
        piece(list, trimM, rb(0.03, 0.022, 0.1, 0.008), sx * (xi - 0.02), beltY - 0.1, dc1 - 0.18);
        piece(list, plasticM, rb(0.34, 0.012, 0.16, 0.005), sx * 0.33, top[1] - 0.035, top[0] - 0.14, 0.12);
      }
      piece(list, plasticM, rb(0.03, 0.05, 0.03, 0.008), 0, top[1] - 0.04, top[0] - 0.06);
      piece(list, plasticM, rb(0.22, 0.065, 0.03, 0.012), 0, top[1] - 0.095, top[0] - 0.08, 0.1);
      piece(list, K.mirror, new THREE.PlaneGeometry(0.2, 0.05).rotateY(Math.PI), 0, top[1] - 0.095, top[0] - 0.097, -0.1);
      piece(list, K.under, rb(iw - 0.1, 0.012, 0.3, 0.004), 0, dy + 0.088, dz + 0.02);
      piece(list, trimM, rb(0.3, 0.004, 0.006, 0.002), -0.3, dy - 0.02, dz - 0.212);
      if (!C.bench && type !== 'van') { bar(list, trimM, new THREE.Vector3(0, f + 0.2, C.front + 0.42), new THREE.Vector3(0, f + 0.38, C.front + 0.36), 0.014, 0.014, 0.006); piece(list, plasticM, new THREE.SphereGeometry(0.03, 10, 8), 0, f + 0.39, C.front + 0.355);
        bar(list, trimM, new THREE.Vector3(0, f + 0.2, C.front + 0.12), new THREE.Vector3(0, f + 0.27, C.front + 0.3), 0.03, 0.022, 0.008); }
    }
    if (wreck) for (let k = 0; k < 9; k++) piece(list, K.broken, new THREE.BoxGeometry(0.03 + Math.random() * 0.06, 0.004, 0.02 + Math.random() * 0.05), (Math.random() - 0.5) * 0.9, f + 0.215, C.front + 0.1 + Math.random() * 0.4, 0, Math.random() * 6, 0);   // glass on the seats
  }

  // ---- bumpers, grille, lamps, plates
  const fz = P.side[P.side.length - 1][0] + 0.04, bz = P.side[0][0] - 0.05, by = base + 0.08, tall = type === 'suv' || type === 'van';
  if (wreck) piece(list, plasticM, rb(W + 0.04, 0.2, 0.2, 0.06), (Math.random() - 0.5) * 0.1, by - 0.03, fz + 0.03, (Math.random() - 0.5) * 0.2, (Math.random() - 0.5) * 0.15, (Math.random() - 0.5) * 0.25);   // knocked crooked
  else piece(list, type === 'pickup' || type === 'van' ? chromeM : plasticM, rb(W + 0.04, 0.2, 0.2, 0.06), 0, by, fz + 0.03);
  piece(list, type === 'pickup' ? chromeM : plasticM, rb(W + 0.04, 0.2, 0.2, 0.06), 0, by, bz - 0.02);
  // [realism] rubber rub strips along the plastic bumpers, the rear step pad, and tow-hook slots
  const sw = (W - 0.1 - 0.5) / 2, strip = z => { for (const sx of [-1, 1]) piece(list, trimM, rb(sw, 0.045, 0.03, 0.012), sx * (0.25 + sw / 2), by + 0.01, z); };   // either side of the plate
  if (!wreck && type !== 'pickup' && type !== 'van') strip(fz + 0.13);
  if (type !== 'pickup') { strip(bz - 0.12); piece(list, K.under, rb(W * 0.45, 0.012, 0.12, 0.004), 0, by + 0.1, bz - 0.04); }
  piece(list, K.under, rb(0.06, 0.05, 0.02, 0.008), -(hw - 0.42), by - 0.04, bz - 0.12);
  piece(list, trimM, rb(W * 0.42, 0.18, 0.04, 0.02), 0, by + 0.24, fz);
  for (let k = 0; k < 3; k++) piece(list, chromeM, new THREE.BoxGeometry(W * 0.4, 0.012, 0.012), 0, by + 0.18 + k * 0.05, fz + 0.025);
  const lost = wreck ? (Math.random() < 0.5 ? -1 : 1) : 0;   // a wreck has lost one headlight
  for (const sx of [-1, 1]) {
    if (sx !== lost) { piece(list, head, rb(0.36, 0.13, 0.06, 0.03), sx * (hw - 0.24), by + 0.25, fz + 0.005); piece(list, chromeM, rb(0.38, 0.15, 0.03, 0.02), sx * (hw - 0.24), by + 0.25, fz - 0.015); }
    else piece(list, K.under, rb(0.34, 0.12, 0.03, 0.02), sx * (hw - 0.24), by + 0.25, fz - 0.03);   // the empty socket
    piece(list, amb, rb(0.08, 0.06, 0.12, 0.01), sx * (hw + 0.02), by + 0.24, fz - 0.12);                         // front corner indicator
    if (tall) {   // tall cars: vertical tail lamps up the rear corners, reversing lamp and indicator below
      piece(list, tailM, rb(0.085, 0.42, 0.05, 0.02), sx * (hw - 0.05), by + 0.55, bz);
      piece(list, amb, rb(0.085, 0.1, 0.05, 0.02), sx * (hw - 0.05), by + 0.27, bz);
      piece(list, burn(K.reverse), rb(0.085, 0.08, 0.05, 0.02), sx * (hw - 0.05), by + 0.17, bz);
    } else {
      const ty = by + 0.22, tz = bz - 0.005;
      piece(list, tailM, rb(0.3, 0.14, 0.06, 0.03), sx * (hw - 0.22), ty, tz);
      piece(list, chromeM, rb(0.32, 0.16, 0.03, 0.02), sx * (hw - 0.22), ty, tz + 0.02);
      piece(list, amb, rb(0.1, 0.07, 0.06, 0.02), sx * (hw - 0.43), ty + 0.03, tz);
      piece(list, burn(K.reverse), rb(0.1, 0.07, 0.06, 0.02), sx * (hw - 0.43), ty - 0.045, tz);
    }
    piece(list, tailM, rb(0.03, 0.05, 0.1, 0.01), sx * (hw + 0.006), by + 0.2, bz + 0.2);                          // rear side marker
  }
  piece(list, plateM, new THREE.BoxGeometry(0.42, 0.13, 0.01), 0, by + 0.02, fz + 0.135);
  if (type !== 'suv') piece(list, plateM, new THREE.BoxGeometry(0.42, 0.13, 0.01).rotateY(Math.PI), 0, type === 'sedan' ? by + 0.26 : by + 0.02, type === 'sedan' ? bz - 0.01 : bz - 0.13);
  piece(list, burnt ? K.rust : K.chrome, new THREE.CylinderGeometry(0.035, 0.035, 0.25, 10).rotateX(Math.PI / 2), hw - 0.35, base - 0.1, bz + 0.05);   // exhaust
  // door seams and handles, mirrors with glass, rubbing strip, fuel door, antenna
  const seamY0 = base + 0.12, seamY1 = yB - 0.02;
  const seams = type === 'pickup' ? [Gp[3][0] - 0.05, Gp[0][0] + 0.02] : type === 'van' ? [Gp[3][0] - 0.02, Gp[0][0] - 0.03] : type === 'suv' ? [Gp[3][0] - 0.1, P.pillars[0], P.pillars[1]] : [Gp[3][0] - 0.1, P.pillars[0], Gp[0][0] + 0.1];
  for (const sx of [-1, 1]) {
    for (const sz of seams) piece(list, trimM, new THREE.BoxGeometry(0.008, seamY1 - seamY0, 0.012), sx * (hw + 0.004), (seamY0 + seamY1) / 2, sz);
    for (let i = 0; i < seams.length - 1; i++) piece(list, chromeM, rb(0.02, 0.03, 0.14, 0.01), sx * (hw + 0.012), seamY1 - 0.12, seams[i] - 0.25);
    const mz = Gp[3][0] - 0.14, my = Gp[3][1] + 0.08;
    piece(list, paintM, rb(0.17, 0.11, 0.07, 0.03), sx * (hw + 0.12), my, mz);
    bar(list, trimM, new THREE.Vector3(sx * (hw - 0.03), my - 0.04, mz + 0.03), new THREE.Vector3(sx * (hw + 0.06), my - 0.01, mz), 0.03, 0.03, 0.01);
    if (!burnt) piece(list, K.mirror, new THREE.PlaneGeometry(0.14, 0.08).rotateY(Math.PI), sx * (hw + 0.12), my, mz - 0.037);
    piece(list, trimM, new THREE.BoxGeometry(0.01, 0.06, 0.6), sx * (hw + 0.006), base + 0.18, 0);   // rubbing strip
  }
  { const fzz = P.wheelZ[1] - (type === 'pickup' ? 0.0 : 0.3), fy = 2 * P.r + 0.3;   // fuel door on the left rear quarter
    piece(list, trimM, new THREE.BoxGeometry(0.006, 0.17, 0.17), hw + 0.001, fy, fzz); piece(list, paintM, rb(0.012, 0.15, 0.15, 0.02), hw + 0.006, fy, fzz); }
  // [realism] the hood's shut lines: a gap across the cowl below the windshield and down both sides of the hood to the nose
  { const hood = P.side.slice(0, -1).filter(p => p[0] >= Gp[3][0] - 0.02), cz = Gp[3][0] + 0.07, cy = lerpY(hood[0], hood[1], cz) + 0.043;
    if (hood.length >= 2) {
      bar(list, trimM, new THREE.Vector3(-(hw - 0.11), cy, cz), new THREE.Vector3(hw - 0.11, cy, cz), 0.009, 0.009, 0.003);
      for (const sx of [-1, 1]) for (let i = 0; i < hood.length - 1; i++) { const a = hood[i], b = hood[i + 1], za = Math.max(a[0], cz); if (b[0] - za < 0.05) continue;
        bar(list, trimM, new THREE.Vector3(sx * (hw - 0.105), lerpY(a, b, za) + 0.043, za), new THREE.Vector3(sx * (hw - 0.105), b[1] + 0.041, b[0] - 0.02), 0.009, 0.009, 0.003); }
    } }
  if (type === 'sedan' || type === 'pickup') piece(list, trimM, new THREE.CylinderGeometry(0.003, 0.005, 0.75, 5), -(hw - 0.06), lerpY(P.side[4], P.side[5], fz - 0.9) + 0.4, fz - 0.9);   // aerial on the fender

  // ---- wheels: tyre + dished rim + brake disc; flat on a wreck; none left on a burnt car, just rusty rims
  const tg = tireGeo(P.r, 0.24), rg = rimGeo(P.r, 0.24), discG = new THREE.CylinderGeometry(P.r * 0.52, P.r * 0.52, 0.025, 22).rotateZ(Math.PI / 2), calG = rb(0.05, 0.14, 0.09, 0.015);
  for (const wz of P.wheelZ) for (const sx of [-1, 1]) {
    const flat = wreck && !burnt && Math.random() < 0.5, wy = P.r * (flat ? 0.82 : 1), wx = sx * (hw - 0.14);
    if (!burnt) piece(wl, K.tire, tg, wx, wy, wz, 0, 0, 0, 1, flat ? 0.82 : 1, 1);
    piece(wl, burnt ? K.rust : K.rim, rg, wx, wy, wz, 0, sx < 0 ? Math.PI : 0, 0);
    piece(wl, burnt ? K.rust : K.disc, discG, wx - sx * 0.03, wy, wz);
    piece(wl, burnt ? K.rust : K.trim, calG, wx - sx * 0.055, wy + P.r * 0.32, wz - sx * 0 - 0.08, 0.5);
  }

  // ---- greenhouse rust on a burnt car
  if (burnt) {
    const sl = P.side, hi = sl.length - 3;   // a patch on the hood, two on the roof
    const hz = (sl[hi][0] + sl[hi + 1][0]) / 2, hy = lerpY(sl[hi], sl[hi + 1], hz) + 0.045, slope = Math.atan2(sl[hi + 1][1] - sl[hi][1], sl[hi + 1][0] - sl[hi][0]);
    piece(list, K.rustPatch, rb(0.6, 0.008, 0.45, 0.003), (Math.random() - 0.5) * 0.4, hy - 0.008, hz, -slope, Math.random() - 0.5, 0);
    const rs = Math.atan2(Gp[2][1] - Gp[1][1], Gp[2][0] - Gp[1][0]);
    for (let k = 0; k < 2; k++) { const rz = Gp[1][0] + (Gp[2][0] - Gp[1][0]) * (0.25 + k * 0.45); piece(list, K.rustPatch, rb(0.35 + Math.random() * 0.3, 0.008, 0.3 + Math.random() * 0.3, 0.003), (Math.random() - 0.5) * 0.6, lerpY(Gp[1], Gp[2], rz) + 0.064, rz, -rs, Math.random() - 0.5, 0); }
  }

  // police: white doors, a light bar base; ambulance: red stripe, roof panel and the blue Star of Life
  if (opts.police) {
    for (const sx of [-1, 1]) piece(list, opts.white, rb(0.02, 0.5, 2.0, 0.01), sx * (hw + 0.008), base + 0.38, 0.1);
    piece(list, K.trim, rb(1.3, 0.1, 0.32, 0.04), 0, 1.5, -0.1);
  }
  if (opts.ambulance) {
    for (const sx of [-1, 1]) {
      piece(list, opts.red, new THREE.BoxGeometry(0.012, 0.22, P.L * 0.9), sx * (hw + 0.01), 1.3, -0.1);
      piece(list, K.star, new THREE.PlaneGeometry(0.6, 0.6).rotateY(sx * Math.PI / 2), sx * (hw + 0.016), 1.78, -2.15);
    }
    piece(list, opts.red, new THREE.BoxGeometry(W * 0.9, 0.012, 0.6), 0, 2.5, -0.8);
    piece(list, K.white, rb(0.62, 0.08, 0.95, 0.03), -0.25, 0.98, -2.2);                         // the stretcher in the back
    for (const lx of [-0.5, 0]) for (const lz of [-2.6, -1.8]) piece(list, K.chrome, new THREE.CylinderGeometry(0.015, 0.015, 0.3, 6), lx, 0.8, lz);
    piece(list, K.white, rb(0.36, 1.2, 0.9, 0.03), 0.6, 1.3, -2.2);                              // and a supply cabinet
  }

  // ---- load floors: trunk carpet, the pickup's ribbed bed between its wheel tubs, the van's cargo floor
  if (type === 'sedan') piece(list, K.under, new THREE.BoxGeometry(W - 0.62, 0.01, 0.96), 0, P.load.y - 0.005, P.load.z);
  else if (type === 'pickup') {
    const b0 = P.bed[0], bl = -0.62 - b0, bm = (b0 - 0.62) / 2;
    piece(list, K.under, new THREE.BoxGeometry(W - 0.62, 0.02, bl - 0.05), 0, P.load.y - 0.01, bm);
    for (let k = -3; k <= 3; k++) piece(list, trimM, new THREE.BoxGeometry(0.035, 0.012, bl - 0.1), k * 0.17, P.load.y + 0.004, bm);
    for (const sx of [-1, 1]) piece(list, chromeM, rb(0.04, 0.02, bl, 0.008), sx * (hw - 0.05), 1.125, bm);   // bed rail caps
  } else if (type === 'van') piece(list, K.under, new THREE.BoxGeometry(W - 0.22, 0.012, 0.98), 0, P.load.y - 0.006, -2.22);

  // ---- build the meshes (the wreck's crumple goes through every body part — never the wheels)
  const root = new THREE.Group(), g = burnt ? new THREE.Group() : root;
  if (burnt) { g.position.y = -P.r * 0.35; root.add(g); }   // sitting on its rims
  const shadowM = [paintM, K.under];
  for (const [mat, geos] of list) {
    const mg = mergeGeometries(geos); if (wreck) crumple(mg, P);
    const m = new THREE.Mesh(mg, mat); m.castShadow = shadowM.includes(mat); m.receiveShadow = !mat.transparent; g.add(m);
  }
  const n0 = g.children.length; meshes(wl, g, [K.tire, K.rim, K.rust]); const wheelMeshes = g.children.slice(n0);
  let steerWheel = null;
  if (swAt) { steerWheel = new THREE.Group(); steerWheel.position.set(...swAt); steerWheel.rotation.set(0.5, 0, 0); meshes(swl, steerWheel, []); g.add(steerWheel); }

  // ---- the opening: trunk lid (sedan), rear hatch with its glass (suv), tailgate (pickup), two rear doors (van)
  const parts = [];
  const hinge = (px, py, pz, build) => { const piv = new THREE.Group(); piv.position.set(px, py, pz); g.add(piv); const L = new Map(); build(L, (geo) => geo.translate(-px, -py, -pz)); meshes(L, piv, [paintM]); return piv; };
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; g.add(o); return o; };
  if (type === 'sedan') {
    const piv = hinge(0, 1.03, -1.22, (L, T) => {
      piece(L, paintM, T(slabX(shapeOf([[-2.355, 0.8], [-2.19, 0.995], [-1.22, 1.035], [-1.22, 1.0], [-2.2, 0.955], [-2.31, 0.8]]), -(hw - 0.105), hw - 0.105, 0.015)));
      piece(L, chromeM, T(rb(0.2, 0.03, 0.03, 0.01).clone().translate(0, 0.86, -2.36)));   // lock and handle strip
    });
    parts.push({ o: piv, kind: 'hinge', axis: 'x', a: 1.15 });
  } else if (type === 'suv') {
    const hy = Gp[1][1] + 0.07, hz = Gp[1][0] - 0.06;
    const piv = hinge(0, hy, hz, (L, T) => {
      piece(L, paintM, T(rb(W - 0.24, 0.7, 0.05, 0.02).clone().translate(0, 0.86, -2.44)));                                  // lower panel
      for (const sx of [-1, 1]) bar(L, paintM, new THREE.Vector3(sx * (hw - 0.17), 1.18, -2.44).sub(new THREE.Vector3(0, hy, hz)), new THREE.Vector3(sx * (hw - 0.17), hy - 0.02, -2.35).sub(new THREE.Vector3(0, hy, hz)), 0.1, 0.05);
      piece(L, paintM, T(rb(W - 0.24, 0.07, 0.06, 0.02).clone().translate(0, hy - 0.03, -2.35)));                           // top band
      if (glassM) piece(L, glassM, T(quad(new THREE.Vector3(hw - 0.2, 1.21, -2.43), new THREE.Vector3(-(hw - 0.2), 1.21, -2.43), new THREE.Vector3(-(hw - 0.2), hy - 0.05, -2.36), new THREE.Vector3(hw - 0.2, hy - 0.05, -2.36))));
      piece(L, trimM, T(rb(0.45, 0.014, 0.022, 0.006).clone().translate(0.05, 1.25, -2.45)));                                 // rear wiper
      piece(L, chromeM, T(rb(0.2, 0.03, 0.03, 0.01).clone().translate(0, 1.07, -2.475)));                                     // handle
      piece(L, plateM, T(new THREE.BoxGeometry(0.42, 0.13, 0.01).rotateY(Math.PI).translate(0, 0.9, -2.47)));
    });
    parts.push({ o: piv, kind: 'hinge', axis: 'x', a: 1.3 });
  } else if (type === 'pickup') {
    const [b0] = P.bed, gy = 0.7, gz = b0 - 0.05;
    const piv = hinge(0, gy, gz, (L, T) => {
      piece(L, paintM, T(rb(W - 0.22, 0.41, 0.06, 0.02).clone().translate(0, gy + 0.205, gz)));
      piece(L, chromeM, T(rb(0.24, 0.05, 0.02, 0.01).clone().translate(0, gy + 0.3, gz - 0.035)));
    });
    parts.push({ o: piv, kind: 'hinge', axis: 'x', a: -Math.PI / 2 });
  } else if (type === 'van') {
    const zb = P.pts[1][0] - 0.065, y0 = 0.62, y1 = 2.38;
    for (const sx of [-1, 1]) {
      const w = hw - 0.11, px = sx * (hw - 0.1);
      const piv = hinge(px, y0, zb, (L, T) => {
        piece(L, paintM, T(rb(w, y1 - y0, 0.04, 0.02).clone().translate(px - sx * w / 2, (y0 + y1) / 2, zb)));
        if (glassM) piece(L, glassM, T(new THREE.PlaneGeometry(w * 0.7, 0.45).rotateY(Math.PI).translate(px - sx * w / 2, y0 + (y1 - y0) * 0.72, zb - 0.022)));
        piece(L, chromeM, T(rb(0.03, 0.18, 0.03, 0.01).clone().translate(px - sx * (w - 0.08), y0 + 0.75, zb - 0.03)));
        if (opts.ambulance) piece(L, K.star, T(new THREE.PlaneGeometry(0.34, 0.34).rotateY(Math.PI).translate(px - sx * w / 2, y0 + 0.55, zb - 0.022)));
      });
      parts.push({ o: piv, kind: 'hinge', a: -sx * 1.75 });
    }
  }
  // what's in the back (each piece can be moved, knocked over or taken by whoever searches it)
  const cargo = [];
  if (!burnt && !opts.noSearch) {
    const CM = [new THREE.MeshStandardMaterial({ color: 0x8a6a40, roughness: 0.9 }), new THREE.MeshStandardMaterial({ color: 0x3a4a6a, roughness: 0.85 }), new THREE.MeshStandardMaterial({ color: 0x2a6a3a, roughness: 0.3, transparent: true, opacity: 0.85 }), new THREE.MeshStandardMaterial({ color: 0x9a9a9a, roughness: 0.35, metalness: 0.8 })];
    const y = P.load.y, zc = P.load.z;
    const put = (geo, m, x, z, kind, ry = Math.random() * 6) => { const o = add(geo, m, x, y, zc + z); o.rotation.y = ry; cargo.push({ mesh: o, kind }); };
    put(new THREE.BoxGeometry(0.34, 0.24, 0.3).translate(0, 0.12, 0), CM[0], -0.42, 0.05, 'box', 0.2);                        // a cardboard box
    put(new THREE.BoxGeometry(0.4, 0.12, 0.3).translate(0, 0.06, 0), CM[1], 0.28, -0.1, 'cloth');                             // a folded blanket
    put(new THREE.CylinderGeometry(0.04, 0.045, 0.3, 12).translate(0, 0.15, 0), CM[2], 0.05, 0.2, 'bottle');                  // a water bottle
    put(new THREE.CylinderGeometry(0.06, 0.06, 0.16, 14).translate(0, 0.08, 0), CM[3], -0.05, -0.22, 'can');                  // a tin of oil
  }
  // the front doors' outline, for makeDrivable to build doors that swing open on their hinges
  const door = burnt ? null : { zf: Math.min(seams[0], P.wheelZ[0] - ar - 0.01), zr: seams[1], y0: seamY0, y1: seamY1, paint: paintM, glass: glassM, yB, xb, trim: trimM, chrome: chromeM };
  root.userData = { L: P.L, W: P.W, H: P.H, parts, cargo, lamps: burnt ? [] : [amb, head], wheelMeshes, steerWheel, type, door };
  return root;
}
export const CAR_SIZE = Object.fromEntries(Object.entries(PROFILES).map(([k, P]) => [k, { L: P.L, W: P.W, H: P.H }]));
// the shape numbers of a body type (wheel radius, wheel positions, the cabin: floor, seats, dash) for drive.js
export const carSpec = type => PROFILES[type] || PROFILES.sedan;

// ---------------------------------------------------------------- a parked car made drivable (done the first time someone gets in)
// The body goes into its own group so it can roll and pitch on its springs; the merged wheels are swapped for four
// live ones (hub → steers, spin → rolls) with the brake caliper fixed to the hub; tail and reversing lamps get their
// own materials so this car's brake lights can come on.
const WHEEL_GEO = {};
export function makeDrivable(root, type) {
  const U = root.userData; if (U.live) return U.live;
  const K = mats(), P = carSpec(type), hw = P.W / 2;
  const body = new THREE.Group(); body.name = 'body';
  for (const o of [...root.children]) if (!U.wheelMeshes.includes(o)) body.add(o);
  root.add(body);
  for (const m of U.wheelMeshes) root.remove(m);
  const G = WHEEL_GEO[type] ||= { tg: tireGeo(P.r, 0.24), rg: rimGeo(P.r, 0.24), dg: new THREE.CylinderGeometry(P.r * 0.52, P.r * 0.52, 0.025, 22).rotateZ(Math.PI / 2), cg: rb(0.05, 0.14, 0.09, 0.015) };
  const wheels = [];
  for (const wz of P.wheelZ) for (const sx of [-1, 1]) {
    const hub = new THREE.Group(); hub.position.set(sx * (hw - 0.14), P.r, wz); root.add(hub);
    const spin = new THREE.Group(); hub.add(spin);
    const t = new THREE.Mesh(G.tg, K.tire); t.castShadow = true; spin.add(t);
    const rm = new THREE.Mesh(G.rg, K.rim); rm.rotation.y = sx < 0 ? Math.PI : 0; rm.castShadow = true; spin.add(rm);
    const d = new THREE.Mesh(G.dg, K.disc); d.position.x = -sx * 0.03; spin.add(d);
    const c = new THREE.Mesh(G.cg, K.trim); c.position.set(-sx * 0.055, P.r * 0.32, -0.08); c.rotation.x = 0.5; hub.add(c);
    for (const o of [t, rm, d, c]) o.receiveShadow = true;
    wheels.push({ hub, spin, front: wz > 0, sx });
  }
  const tail = K.tail.clone(), rev = K.reverse.clone(); rev.emissive = new THREE.Color(0xfff4e0); rev.emissiveIntensity = 0;
  body.traverse(o => { if (!o.isMesh) return; if (o.material === K.tail) o.material = tail; else if (o.material === K.reverse) o.material = rev; });
  // the amber lamps split left and right, so each side's indicator can blink on its own (both: the hazards)
  const ind = splitAmber(body, U.lamps[0]);
  if (ind) U.lamps = [ind[0], ind[1], U.lamps[1]];   // (an alarm flashes both, as before)
  return (U.live = { body, wheels, r: P.r, tail, rev, head: U.lamps[U.lamps.length - 1], ind, steerWheel: U.steerWheel, doors: U.door ? [frontDoor(body, P, U.door, 1), frontDoor(body, P, U.door, -1)] : [] });
}
function splitAmber(body, amb) {
  if (!amb) return null;
  let mesh = null; body.traverse(o => { if (o.isMesh && o.material === amb) mesh = o; });
  if (!mesh) return null;
  const g = mesh.geometry, pos = g.attributes.position, idx = g.index ? g.index.array : null, n = idx ? idx.length : pos.count;
  const L = [], R = [];
  for (let i = 0; i < n; i += 3) {
    const a = idx ? idx[i] : i, b = idx ? idx[i + 1] : i + 1, c = idx ? idx[i + 2] : i + 2;
    ((pos.getX(a) + pos.getX(b) + pos.getX(c)) > 0 ? L : R).push(a, b, c);
  }
  const mk = (list, m) => { const gg = new THREE.BufferGeometry(); for (const k in g.attributes) gg.setAttribute(k, g.attributes[k]); gg.setIndex(list); const o = new THREE.Mesh(gg, m); o.position.copy(mesh.position); o.quaternion.copy(mesh.quaternion); o.scale.copy(mesh.scale); o.castShadow = mesh.castShadow; mesh.parent.add(o); return o; };
  const mL = amb, mR = amb.clone();
  mk(L, mL); mk(R, mR); mesh.parent.remove(mesh);
  return [mL, mR];   // [left (+x), right]
}
// a smashed or crashed car's glass: the crazed safety-glass look (put back for a new run)
export function crackGlass(root, on = true) {
  const K = mats();
  root.traverse(o => {
    if (!o.isMesh) return;
    if (on && o.material === K.glass) { o.userData.glass0 = o.material; o.material = K.broken; }
    else if (!on && o.userData.glass0) { o.material = o.userData.glass0; delete o.userData.glass0; }
  });
}
// a front door that can swing open: a Group pivoted at its A-pillar hinge (rotation.y = open angle, +sx side) with the
// panel, its window, inner trim and handle; and the dark door opening it leaves in the body. Both hidden while shut
// (the body's own skin is the closed door), so a shut door looks exactly as before.
function frontDoor(body, P, D, sx) {
  const K = mats(), hw = P.W / 2, len = D.zf - D.zr, X = y => D.xb - (y - D.yB) * P.tumble;
  const hinge = new THREE.Group(); hinge.position.set(sx * hw, 0, D.zf); body.add(hinge);
  const door = new THREE.Group(); hinge.add(door);
  const h = D.y1 - D.y0 + 0.02, yc = (D.y0 + D.y1) / 2;
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true; door.add(o); return o; };
  add(rb(0.05, h, len - 0.01, 0.015), D.paint, -sx * 0.02, yc, -len / 2);                                // the panel
  add(new THREE.BoxGeometry(0.02, h - 0.06, len - 0.08), K.seat, -sx * 0.055, yc, -len / 2);             // inner trim
  add(new THREE.BoxGeometry(0.03, 0.04, 0.32), K.trim, -sx * 0.07, yc + 0.08, -len / 2 + 0.05);          // armrest
  add(rb(0.02, 0.03, 0.14, 0.01), D.chrome, sx * 0.012, D.y1 - 0.12, -len + 0.25);                        // handle
  // window frame and glass, following the side window between the two seams
  const poly = clipZ(P.glass, D.zr + 0.02, D.zf - 0.02);
  if (poly.length >= 3) {
    if (D.glass) {
      const g = new THREE.ShapeGeometry(shapeOf(poly)), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const z = p.getX(i), y = p.getY(i); p.setXYZ(i, sx * X(y) - sx * hw, y, z - D.zf); }
      g.computeVertexNormals(); const m = new THREE.Mesh(g, D.glass); door.add(m);
    }
    for (let i = 0; i < poly.length; i++) {   // the frame round it
      const a = poly[i], b = poly[(i + 1) % poly.length];
      const A = new THREE.Vector3(sx * X(a[1]) - sx * hw, a[1], a[0] - D.zf), Bv = new THREE.Vector3(sx * X(b[1]) - sx * hw, b[1], b[0] - D.zf);
      const L = A.distanceTo(Bv); if (L < 0.02) continue;
      const o = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, L), D.trim); o.position.copy(A).add(Bv).multiplyScalar(0.5); o.lookAt(o.position.clone().add(Bv.clone().sub(A))); door.add(o);
    }
  }
  // the opening: dark sill, floor and the inside of the B-pillar seen through it
  const hole = new THREE.Mesh(new THREE.PlaneGeometry(len - 0.04, h - 0.03).rotateY(sx * Math.PI / 2), K.under);
  hole.position.set(sx * (hw + 0.004), yc, D.zf - len / 2); body.add(hole);
  hinge.visible = false; hole.visible = false;
  return { hinge, hole, open: 0, sx };
}
// open a door 0..1 (about 65 degrees at 1)
export function setDoor(D, k) {
  if (!D) return;
  D.open = k; D.hinge.rotation.y = -D.sx * 1.13 * k;
  D.hinge.visible = D.hole.visible = k > 0.002;
}

// ---------------------------------------------------------------- bicycles
// A 26" town bike, front is +z, left is +x, standing on y = 0: a diamond frame of round tubes (top, down and seat
// tubes, chain and seat stays), a fork that steers round a raked head tube, two wheels with tyres, rims, hubs and 32
// spokes each, a chainring and cog joined by the chain, cranks with pedals that stay level, a saddle on its post,
// swept-back bars with grips, brake levers and a bell, mudguards and a kickstand.
// userData: { rear (spin), front (spin), steer (turns about the head tube), crank (turns), pedals [L, R],
//             grips [L, R] and saddle (Object3Ds to put hands and seat on), stand (the kickstand), r, base }
const BK = {};
function bikeMats() {
  if (BK.black) return BK;
  BK.black = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.85 });
  BK.chrome = new THREE.MeshStandardMaterial({ color: 0xbfc3c8, roughness: 0.22, metalness: 1 });
  BK.chain = new THREE.MeshStandardMaterial({ color: 0x3c3d40, roughness: 0.5, metalness: 0.8 });
  BK.saddle = new THREE.MeshStandardMaterial({ color: 0x2a211c, roughness: 0.6 });
  detailPatch(BK.black, 'rough', { scale: 2, mid: 0.6 }); detailPatch(BK.saddle, 'fabric', { scale: 2, pleat: true }); detailPatch(BK.chain, 'metal', { scale: 3, mid: 0.4 });   // [design3]
  return BK;
}
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
function tube(list, mat, a, b, r, seg = 8) {   // a round tube from a to b
  const dir = b.clone().sub(a), len = dir.length(); if (len < 1e-4) return;
  const g = new THREE.CylinderGeometry(r, r, len, seg, 1, false);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), dir.normalize())); g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  piece(list, mat, g);
}
const BIKE_WHEEL = {};
function bikeWheel(r) {   // tyre, rim, hub and 32 spokes on the axle (x axis), as [geometry, material] pairs
  if (BIKE_WHEEL[r]) return BIKE_WHEEL[r];
  const B = bikeMats(), L = new Map();
  piece(L, B.black, new THREE.TorusGeometry(r - 0.024, 0.024, 8, 40).rotateY(Math.PI / 2));
  piece(L, B.chrome, new THREE.TorusGeometry(r - 0.05, 0.011, 5, 40).rotateY(Math.PI / 2));
  piece(L, B.chrome, new THREE.CylinderGeometry(0.02, 0.02, 0.11, 10).rotateZ(Math.PI / 2));                       // hub
  for (const sx of [-1, 1]) piece(L, B.chrome, new THREE.CylinderGeometry(0.03, 0.03, 0.006, 12).rotateZ(Math.PI / 2), sx * 0.035, 0, 0);   // flanges
  for (let k = 0; k < 32; k++) {   // spokes: alternate flanges, laced a little tangent like a real wheel
    const a = k / 32 * Math.PI * 2, sx = k % 2 ? 1 : -1, ah = a + (k % 4 < 2 ? 0.35 : -0.35);
    tube(L, B.chrome, V3(sx * 0.035, Math.sin(ah) * 0.027, Math.cos(ah) * 0.027), V3(sx * 0.004, Math.sin(a) * (r - 0.058), Math.cos(a) * (r - 0.058)), 0.0016, 3);
  }
  piece(L, B.chain, rb(0.012, 0.04, 0.012, 0.004), 0, r - 0.075, 0);                                                // the valve
  return (BIKE_WHEEL[r] = [...L].map(([m, gs]) => [mergeGeometries(gs), m]));
}
// a bike's paint job (not one flat colour): metallic flake in the paint, cream pinstripes and lugs where the tubes meet
// (each tube's UV runs 0..1 along it, so the bands land at its ends), the maker's name down the middle, a little wear
const BIKE_NAMES = ['ROADSTER', 'HOLLOW CYCLES', 'SCHWINN-ISH', 'TOURER', 'CRUISER 3', 'COMET', 'RAMBLER', 'LIBERTY'];
export function bikePaint(hex, i = 0) {
  const col = new THREE.Color(hex), css = '#' + col.getHexString(), lite = '#' + col.clone().offsetHSL(0, -0.1, 0.18).getHexString(), dark = '#' + col.clone().offsetHSL(0, 0, -0.16).getHexString();
  const map = canvasTex(64, 512, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, dark); gr.addColorStop(0.35, lite); gr.addColorStop(0.55, css); gr.addColorStop(1, dark);   // the light across the round tube
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 1400; k++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); }   // flake
    for (const y of [0, h - 26]) { g.fillStyle = '#d8d2c0'; g.fillRect(0, y, w, 26); g.fillStyle = '#9a958a'; g.fillRect(0, y + (y ? 0 : 22), w, 4); }   // lugs at the ends
    g.fillStyle = '#f2ecd8'; for (const y of [40, 46, h - 50, h - 44]) g.fillRect(0, y, w, 2);   // pinstripes
    g.save(); g.translate(w / 2, h / 2); g.rotate(Math.PI / 2); g.font = 'bold 30px Helvetica'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillText(BIKE_NAMES[i % BIKE_NAMES.length], 1.5, 1.5); g.fillStyle = '#f4efe2'; g.fillText(BIKE_NAMES[i % BIKE_NAMES.length], 0, 0); g.restore();
    for (let k = 0; k < 30; k++) { g.fillStyle = `rgba(40,36,30,${0.15 + Math.random() * 0.25})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 2); }   // chips
  });
  map.wrapS = map.wrapT = THREE.ClampToEdgeWrapping;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.32, metalness: 0.45 });
}
export function buildBike(paint) {
  const B = bikeMats(), r = 0.335;
  const root = new THREE.Group(), list = new Map(), fl = new Map();
  const RA = V3(0, r, -0.53), BB = V3(0, 0.29, -0.06), ST = V3(0, 0.8, -0.22), H0 = V3(0, 0.67, 0.42), H1 = V3(0, 0.85, 0.36);
  const axis = H1.clone().sub(H0).normalize(), FA = H0.clone().addScaledVector(axis, -(H0.y - r) / axis.y).add(V3(0, 0, 0.04));   // fork rake: the axle a little ahead of the steering line
  // ---- the frame
  tube(list, paint, ST, H1.clone().lerp(H0, 0.12), 0.017);                       // top tube
  tube(list, paint, BB, H0.clone().lerp(H1, 0.12), 0.02);                        // down tube
  tube(list, paint, BB, ST.clone().add(V3(0, 0.03, -0.01)), 0.018);              // seat tube
  tube(list, paint, H0.clone().addScaledVector(axis, -0.02), H1.clone().addScaledVector(axis, 0.03), 0.021);   // head tube
  for (const sx of [-1, 1]) {
    tube(list, paint, BB.clone().add(V3(sx * 0.02, 0, 0)), RA.clone().add(V3(sx * 0.065, 0, 0)), 0.01);       // chain stays
    tube(list, paint, ST.clone().add(V3(sx * 0.018, -0.03, -0.01)), RA.clone().add(V3(sx * 0.065, 0.01, 0)), 0.009);   // seat stays
    piece(list, B.chrome, rb(0.012, 0.03, 0.03, 0.005), sx * 0.068, r, RA.z);                                  // dropouts
  }
  piece(list, B.chrome, new THREE.CylinderGeometry(0.024, 0.024, 0.075, 12).rotateZ(Math.PI / 2), 0, BB.y, BB.z);   // bottom bracket shell
  // saddle on its post
  const SP = ST.clone().add(V3(0, 0.13, -0.045));
  tube(list, B.chrome, ST, SP, 0.0135);
  piece(list, B.saddle, rb(0.17, 0.055, 0.15, 0.025), 0, SP.y + 0.03, SP.z - 0.05);
  piece(list, B.saddle, rb(0.07, 0.045, 0.16, 0.02), 0, SP.y + 0.027, SP.z + 0.07, -0.05);
  for (const sx of [-1, 1]) tube(list, B.chrome, V3(sx * 0.04, SP.y + 0.005, SP.z - 0.1), V3(sx * 0.03, SP.y - 0.06, SP.z - 0.17), 0.004, 4);   // saddle springs
  // drivetrain: chainring with its spider, cog, the chain (top and bottom runs), mudguard over the back wheel
  const dx = -0.075;
  piece(list, B.chain, new THREE.TorusGeometry(0.095, 0.006, 4, 42).rotateY(Math.PI / 2), dx, BB.y, BB.z);
  for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2; tube(list, B.chrome, V3(dx, BB.y, BB.z), V3(dx, BB.y + Math.sin(a) * 0.09, BB.z + Math.cos(a) * 0.09), 0.006, 4); }
  piece(list, B.chain, new THREE.TorusGeometry(0.038, 0.006, 4, 20).rotateY(Math.PI / 2), dx, RA.y, RA.z);
  for (const s of [1, -1]) tube(list, B.chain, V3(dx, BB.y + s * 0.098, BB.z), V3(dx, RA.y + s * 0.041, RA.z), 0.005, 4);
  piece(list, paint, new THREE.TorusGeometry(r + 0.03, 0.014, 4, 18, Math.PI * 0.62).rotateY(Math.PI / 2).rotateX(-0.25), 0, r, RA.z);
  // kickstand (folded up while riding)
  const stand = new THREE.Group(); stand.position.set(0.04, BB.y - 0.02, BB.z - 0.12); root.add(stand);
  { const L = new Map(); tube(L, B.chain, V3(0, 0, 0), V3(0.13, -0.26, -0.05), 0.008, 5); piece(L, B.black, rb(0.04, 0.01, 0.03, 0.004), 0.13, -0.265, -0.05); meshes(L, stand, []); }
  // ---- the steering: everything that turns, built in bike space then moved into the head tube's frame
  const headQ = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), axis);
  const head = new THREE.Group(); head.position.copy(H0); head.quaternion.copy(headQ); root.add(head);
  const steer = new THREE.Group(); head.add(steer);
  const toHead = new THREE.Matrix4().compose(H0, headQ, V3(1, 1, 1)).invert();
  const crown = H0.clone().addScaledVector(axis, -0.06);
  for (const sx of [-1, 1]) tube(fl, B.chrome, crown.clone().add(V3(sx * 0.045, 0, 0)), FA.clone().add(V3(sx * 0.05, 0, 0)), 0.012, 6);   // fork legs
  piece(fl, B.chrome, rb(0.12, 0.03, 0.05, 0.01), crown.x, crown.y, crown.z);
  const stemTop = H1.clone().addScaledVector(axis, 0.12), barC = stemTop.clone().add(V3(0, 0.03, -0.02));
  tube(fl, B.chrome, H1, stemTop, 0.013);
  tube(fl, B.chrome, stemTop, barC, 0.012);
  const grips = [];
  for (const sx of [-1, 1]) {   // swept back bars, grips, a brake lever each side
    const mid = barC.clone().add(V3(sx * 0.16, 0.01, 0)), end = barC.clone().add(V3(sx * 0.3, 0.0, -0.09));
    tube(fl, B.chrome, barC, mid, 0.011); tube(fl, B.chrome, mid, end, 0.011);
    const gA = mid.clone().lerp(end, 0.35), gc = gA.clone().lerp(end, 0.5);
    tube(fl, B.black, gA, end.clone().add(end.clone().sub(mid).normalize().multiplyScalar(0.01)), 0.017, 8);
    tube(fl, B.chain, mid.clone().add(V3(0, 0.005, 0.01)), gc.clone().add(V3(0, -0.015, 0.06)), 0.005, 4);   // lever
    grips.push(gc);
  }
  piece(fl, B.chrome, new THREE.SphereGeometry(0.022, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), barC.x + 0.1, barC.y + 0.012, barC.z);   // the bell
  piece(fl, paint, new THREE.TorusGeometry(r + 0.03, 0.014, 4, 14, Math.PI * 0.5).rotateY(Math.PI / 2).rotateX(Math.PI / 3), FA.x, FA.y, FA.z);   // front mudguard
  for (const [, gs] of fl) for (const gg of gs) gg.applyMatrix4(toHead);
  meshes(fl, steer, [B.chrome]);
  const gripObj = grips.map(p => { const o = new THREE.Object3D(); o.position.copy(p).applyMatrix4(toHead); steer.add(o); return o; });
  // ---- wheels
  const wheel = (parent, at) => { const sp = new THREE.Group(); sp.position.copy(at); parent.add(sp); for (const [geo, m] of bikeWheel(r)) { const o = new THREE.Mesh(geo, m); o.castShadow = m === B.black; o.receiveShadow = true; sp.add(o); } return sp; };
  const rear = wheel(root, RA), front = wheel(steer, FA.clone().applyMatrix4(toHead));
  // ---- cranks and pedals (the pedals counter-turn so they stay level)
  const crank = new THREE.Group(); crank.position.copy(BB); root.add(crank);
  const pedals = [];
  { const L = new Map(); for (const sx of [-1, 1]) { const y = sx > 0 ? 0.17 : -0.17; piece(L, B.chrome, rb(0.016, 0.19, 0.03, 0.007), sx * 0.09, y / 2, 0); piece(L, B.chrome, new THREE.CylinderGeometry(0.008, 0.008, 0.06, 6).rotateZ(Math.PI / 2), sx * 0.115, y, 0); } meshes(L, crank, [B.chrome]); }
  for (const sx of [1, -1]) {   // [left, right]
    const pd = new THREE.Group(); pd.position.set(sx * 0.155, sx > 0 ? 0.17 : -0.17, 0); crank.add(pd);
    const L = new Map(); piece(L, B.black, rb(0.09, 0.022, 0.065, 0.006)); piece(L, B.chrome, rb(0.1, 0.008, 0.075, 0.003), 0, 0.012, 0); meshes(L, pd, []);
    pedals.push(pd);
  }
  meshes(list, root, [paint, B.chrome]);
  const saddle = new THREE.Object3D(); saddle.position.set(0, SP.y + 0.06, SP.z - 0.06); root.add(saddle);
  root.userData = { rear, front, steer, crank, pedals, grips: [gripObj[1], gripObj[0]], saddle, stand, r, base: 1.09, kind: 'bike' };   // grips: [left (+x), right]
  return root;
}
// a parked bike is drawn as a few merged meshes (one per material) baked from its posed rig; the live rig (wheels,
// cranks, steering — 20-odd meshes) only shows while someone's riding it
export function bikeParked(root, on) {
  const U = root.userData;
  if (U.baked) { root.remove(U.baked); for (const m of U.baked.children) m.geometry.dispose(); U.baked = null; }
  const live = root.children;
  if (!on) { for (const o of live) o.visible = true; return; }
  for (const o of live) o.visible = true;
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), by = new Map(), mm = new THREE.Matrix4();
  root.traverse(o => { if (!o.isMesh) return; const gg = o.geometry.clone().applyMatrix4(mm.multiplyMatrices(inv, o.matrixWorld)); (by.get(o.material) || by.set(o.material, []).get(o.material)).push(gg); });
  const baked = new THREE.Group(); baked.name = 'baked';
  for (const [m, gs] of by) { const mesh = new THREE.Mesh(mergeGeometries(gs), m); for (const gg of gs) gg.dispose(); mesh.castShadow = true; mesh.receiveShadow = true; baked.add(mesh); }
  for (const o of live) o.visible = false;
  root.add(baked); U.baked = baked;
}

// ---------------------------------------------------------------- [content] motorbikes, dirt bikes and quads (ATVs)
// Built like the bicycle (front +z, left +x, standing on y = 0) and ridden with the same rig, so drive.js poses them
// the same way: userData { rear, front (spin), steer (turns about the head tube), crank (unused, kept still), pedals
// [L, R] (the foot pegs), grips [L, R], saddle, pillion (the passenger's seat), ppegs [L, R], stand (side stand),
// r, base (wheelbase), L, headM / tailM (this one's own lamp lenses), lampF / lampR (where the lamps are), kind }.
// A quad has four wheels instead: wheels [{ hub (steers), spin, front, sx }], and no side stand to speak of.
const MB = {};
function motoMats() {
  if (MB.engine) return MB;
  const K = mats();
  MB.engine = new THREE.MeshStandardMaterial({ color: 0x3c3e42, roughness: 0.42, metalness: 0.75 });
  MB.alu = new THREE.MeshStandardMaterial({ color: 0xb4b8be, roughness: 0.3, metalness: 0.9 });
  MB.frame = new THREE.MeshStandardMaterial({ color: 0x141518, roughness: 0.38, metalness: 0.35 });
  MB.leather = new THREE.MeshStandardMaterial({ color: 0x1a1817, roughness: 0.55 });
  MB.fin = new THREE.MeshStandardMaterial({ color: 0x6a6c70, roughness: 0.4, metalness: 0.8 });
  detailPatch(MB.engine, 'metal', { scale: 3, mid: 0.45 }); detailPatch(MB.leather, 'fabric', { scale: 2, pleat: true }); detailPatch(MB.frame, 'rough', { scale: 2, mid: 0.6 }); detailPatch(MB.fin, 'metal', { scale: 4, mid: 0.5 });
  // tyres: a road tyre (a sipe pattern either side of the crown) and a knobby (square blocks standing off the carcass).
  // Torus uvs: u round the wheel, v round the tube — the crown is at v = 0 / 1, the sidewalls at 0.25 / 0.75
  const tyre = knob => canvasTex(512, 64, (g, w, h) => {
    g.fillStyle = '#1b1b1b'; g.fillRect(0, 0, w, h);
    if (knob) { for (let i = 0; i < 40; i++) { const x = i * w / 40; g.fillStyle = '#3a3a3a'; for (const [y0, y1] of [[0, 9], [h - 9, h]]) g.fillRect(x + (i % 2) * 5, y0, 8, y1 - y0); g.fillRect(x + 3, i % 2 ? 11 : h - 15, 6, 4); } }
    else { g.fillStyle = '#2c2c2c'; g.fillRect(0, 0, w, 7); g.fillRect(0, h - 7, w, 7); g.fillStyle = '#090909'; for (let i = 0; i < 48; i++) { const x = i * w / 48; g.fillRect(x, 1, 7, 2); g.fillRect(x + 5, h - 3, 7, 2); } }
    g.save(); g.font = 'bold 9px Helvetica'; g.fillStyle = '#3d3d3d'; for (const x of [40, 296]) { g.fillText(knob ? 'TRAILCLAW MX' : 'ROADMASTER SPORT', x, h * 0.27); g.fillText(knob ? '80/100-21' : '120/70 ZR17', x + 120, h * 0.77); } g.restore();
    for (let i = 0; i < 90; i++) { g.fillStyle = 'rgba(130,115,90,0.12)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 1); }   // dust
  });
  for (const k of ['road', 'knob']) { const t = tyre(k === 'knob'); MB[k] = new THREE.MeshStandardMaterial({ color: 0xffffff, map: t, bumpMap: t, bumpScale: k === 'knob' ? 2.5 : 0.8, roughness: 0.92 }); }
  MB.dial = new THREE.MeshStandardMaterial({ roughness: 0.2, emissive: 0xffffff, emissiveIntensity: 0.25, map: canvasTex(128, 128, g => {
    g.fillStyle = '#0c0c0e'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#e8e2d0'; g.fillStyle = '#e8e2d0'; g.lineWidth = 2;
    g.beginPath(); g.arc(64, 64, 52, Math.PI * 0.75, Math.PI * 2.25); g.stroke(); g.font = '11px Helvetica'; g.textAlign = 'center';
    for (let i = 0; i <= 8; i++) { const a = Math.PI * 0.75 + i / 8 * Math.PI * 1.5; g.beginPath(); g.moveTo(64 + Math.cos(a) * 46, 64 + Math.sin(a) * 46); g.lineTo(64 + Math.cos(a) * 52, 64 + Math.sin(a) * 52); g.stroke(); g.fillText(String(i * 20), 64 + Math.cos(a) * 36, 68 + Math.sin(a) * 36); }
    g.strokeStyle = '#ff5a2a'; g.lineWidth = 3; g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + Math.cos(2.6) * 44, 64 + Math.sin(2.6) * 44); g.stroke(); g.fillText('km/h', 64, 100);
  }) });
  MB.dial.emissiveMap = MB.dial.map;
  MB.plateW = new THREE.MeshStandardMaterial({ roughness: 0.5, map: canvasTex(128, 96, g => { g.fillStyle = '#f2f0e6'; g.fillRect(0, 0, 128, 96); g.fillStyle = '#111'; g.font = 'bold 70px Helvetica'; g.textAlign = 'center'; g.fillText('27', 64, 74); g.strokeStyle = '#222'; g.lineWidth = 4; g.strokeRect(2, 2, 124, 92); }) });
  MB.rack = new THREE.MeshStandardMaterial({ color: 0x1d1e20, roughness: 0.5, metalness: 0.5 });
  MB.plate = plateMat(); MB.K = K; MB.chain = bikeMats().chain;
  return MB;
}
// a moto's paint: deep gloss with metal flake, a two-pinstripe band and the maker's name on both sides of the tank
// (sphere uvs: u = 0 and 0.5 are the two sides). `plain` is the same paint without the lettering, for the panels
const MOTO_NAMES = ['HOLLOW 750', 'RIDGEBACK', 'COMET TWIN', 'DUSTRUNNER', 'VANDAL 450', 'TRAILHAWK'];
export function motoPaint(hex, i = 0, name = null) {
  const col = new THREE.Color(hex), css = '#' + col.getHexString(), lite = '#' + col.clone().offsetHSL(0, -0.05, 0.16).getHexString(), dark = '#' + col.clone().offsetHSL(0, 0, -0.18).getHexString();
  const draw = text => canvasTex(512, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, lite); gr.addColorStop(0.45, css); gr.addColorStop(1, dark); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 2600; k++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.1})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 1); }
    if (text) {
      g.fillStyle = 'rgba(245,240,228,0.92)'; g.fillRect(0, h * 0.58, w, 5); g.fillRect(0, h * 0.66, w, 2);
      g.font = 'italic bold 40px Helvetica'; g.textAlign = 'center'; g.textBaseline = 'middle';
      for (const x of [0, w / 2, w]) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillText(text, x + 2, h * 0.47 + 2); g.fillStyle = '#f6f1e4'; g.fillText(text, x, h * 0.47); }
    }
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(30,26,22,${0.1 + Math.random() * 0.2})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 2); }   // stone chips
  });
  const mk = map => { const m = new THREE.MeshStandardMaterial({ map, roughness: 0.24, metalness: 0.5, envMapIntensity: 1.3 }); return m; };
  return { tank: mk(draw(name || MOTO_NAMES[i % MOTO_NAMES.length])), plain: mk(draw(null)) };
}
// a coil spring from a to b (a shock absorber's)
function spring(list, mat, a, b, r, turns, wire = 0.006) {
  const dir = b.clone().sub(a), len = dir.length(), q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), dir.clone().normalize());
  const curve = new THREE.Curve(); curve.getPoint = (t, out = new THREE.Vector3()) => out.set(Math.cos(t * turns * Math.PI * 2) * r, t * len, Math.sin(t * turns * Math.PI * 2) * r).applyQuaternion(q).add(a);
  piece(list, mat, new THREE.TubeGeometry(curve, turns * 10, wire, 4, false));
}
function motoWheel(r, tw, opt) {   // tyre, rim (cast or spoked), hub and the brake disc, on the axle (x), as [geometry, material] pairs
  const k = [r, tw, opt.knob, opt.spoked].join(); if (motoWheel[k]) return motoWheel[k];
  const B = motoMats(), L = new Map(), K = B.K, rr = r - tw * 0.95;
  piece(L, opt.knob ? B.knob : B.road, new THREE.TorusGeometry(r - tw / 2, tw / 2, 12, 44).rotateY(Math.PI / 2).scale(0.85, 1, 1));
  piece(L, opt.spoked ? K.chrome : B.frame, new THREE.TorusGeometry(rr, 0.014, 6, 40).rotateY(Math.PI / 2));
  for (const sx of [-1, 1]) piece(L, opt.spoked ? K.chrome : B.frame, new THREE.TorusGeometry(rr, 0.008, 4, 40).rotateY(Math.PI / 2), sx * 0.028, 0, 0);
  piece(L, B.alu, new THREE.CylinderGeometry(0.045, 0.05, 0.14, 14).rotateZ(Math.PI / 2));   // hub
  if (opt.spoked) for (let i = 0; i < 32; i++) { const a = i / 32 * Math.PI * 2, sx = i % 2 ? 1 : -1, ah = a + (i % 4 < 2 ? 0.3 : -0.3); tube(L, K.chrome, V3(sx * 0.05, Math.sin(ah) * 0.04, Math.cos(ah) * 0.04), V3(sx * 0.012, Math.sin(a) * (rr - 0.01), Math.cos(a) * (rr - 0.01)), 0.0022, 3); }
  else for (let i = 0; i < 5; i++) { const a = i / 5 * Math.PI * 2; for (const da of [-0.13, 0.13]) bar(L, B.frame, V3(0, Math.sin(a) * 0.05, Math.cos(a) * 0.05), V3(0, Math.sin(a + da) * (rr - 0.01), Math.cos(a + da) * (rr - 0.01)), 0.03, 0.022, 0.008); }
  // the disc: a drilled-looking steel ring on a carrier
  piece(L, K.disc, new THREE.CylinderGeometry(r * 0.52, r * 0.52, 0.006, 28, 1, true).rotateZ(Math.PI / 2), 0.075, 0, 0);
  piece(L, K.disc, new THREE.RingGeometry(r * 0.3, r * 0.52, 28).rotateY(Math.PI / 2), 0.078, 0, 0);
  piece(L, K.disc, new THREE.RingGeometry(r * 0.3, r * 0.52, 28).rotateY(-Math.PI / 2), 0.072, 0, 0);
  piece(L, B.alu, new THREE.CylinderGeometry(r * 0.3, r * 0.3, 0.02, 12).rotateZ(Math.PI / 2), 0.07, 0, 0);
  return (motoWheel[k] = [...L].map(([m, gs]) => [mergeGeometries(gs), m]));
}
const lampMats = () => { const K = mats(); const headM = K.head.clone(); headM.emissive = new THREE.Color(0xfff2d8); headM.emissiveIntensity = 0; const tailM = K.tail.clone(); tailM.emissive = new THREE.Color(0xff2412); tailM.emissiveIntensity = 0.12; return { headM, tailM }; };
// style: 'street' (a naked twin: round headlamp, teardrop tank, two-up seat, low pipes) | 'dirt' (tall, knobby, a plate
// number, high fenders and a high pipe)
export function buildMoto(paint, style = 'street') {
  const B = motoMats(), K = B.K, dirt = style === 'dirt', r = dirt ? 0.34 : 0.31;
  const root = new THREE.Group(), list = new Map(), fl = new Map(), { headM, tailM } = lampMats();
  const RA = V3(0, r, -0.7), SP = V3(0, dirt ? 0.5 : 0.42, -0.2);
  const H0 = dirt ? V3(0, 0.84, 0.5) : V3(0, 0.72, 0.52), H1 = dirt ? V3(0, 1.1, 0.4) : V3(0, 0.98, 0.42);
  const axis = H1.clone().sub(H0).normalize(), FA = H0.clone().addScaledVector(axis, -(H0.y - r) / axis.y).add(V3(0, 0, 0.03));
  const P = paint.plain, T = paint.tank;
  // ---- frame: twin spars from the head back to the swingarm pivot, a cradle under the engine, the seat subframe
  for (const sx of [-1, 1]) {
    tube(list, B.frame, H1.clone().add(V3(sx * 0.03, -0.02, 0)), V3(sx * 0.13, dirt ? 0.9 : 0.8, -0.08), 0.022);
    tube(list, B.frame, V3(sx * 0.13, dirt ? 0.9 : 0.8, -0.08), SP.clone().add(V3(sx * 0.12, 0, 0)), 0.022);
    tube(list, B.frame, V3(sx * 0.13, dirt ? 0.9 : 0.8, -0.08), V3(sx * 0.1, dirt ? 0.98 : 0.86, -0.78), 0.014);       // seat rail
    tube(list, B.frame, SP.clone().add(V3(sx * 0.12, 0.06, 0)), V3(sx * 0.1, dirt ? 0.94 : 0.84, -0.58), 0.012);       // its strut
    tube(list, B.frame, H0.clone().add(V3(sx * 0.03, 0, 0)), V3(sx * 0.08, 0.26, 0.24), 0.017);                      // cradle down tubes
    tube(list, B.frame, V3(sx * 0.08, 0.26, 0.24), V3(sx * 0.09, 0.24, -0.16), 0.017);
    tube(list, B.frame, V3(sx * 0.09, 0.24, -0.16), SP.clone().add(V3(sx * 0.12, -0.02, 0)), 0.017);
    piece(list, B.alu, new THREE.CylinderGeometry(0.03, 0.03, 0.03, 10).rotateZ(Math.PI / 2), sx * 0.14, SP.y, SP.z); // pivot bolts
  }
  tube(list, B.frame, H0.clone().addScaledVector(axis, -0.03), H1.clone().addScaledVector(axis, 0.03), 0.034, 12); // head tube
  // ---- the engine: crankcase with chrome side covers, finned barrel(s) leaning forward, the head with its rocker cover
  piece(list, B.engine, rb(0.3, 0.27, 0.42, 0.06), 0, 0.42, 0.04);
  for (const sx of [-1, 1]) { piece(list, K.chrome, new THREE.CylinderGeometry(0.1, 0.11, 0.03, 22).rotateZ(Math.PI / 2), sx * 0.155, 0.41, sx > 0 ? -0.04 : 0.06); piece(list, B.alu, new THREE.TorusGeometry(0.1, 0.008, 4, 22).rotateY(Math.PI / 2), sx * 0.17, 0.41, sx > 0 ? -0.04 : 0.06); }
  const bar0 = V3(0, 0.56, 0.16), bAx = V3(0, Math.cos(dirt ? 0.1 : 0.4), Math.sin(dirt ? 0.1 : 0.4));
  const tilt = dirt ? -0.1 : -0.4;
  for (let i = 0; i < 7; i++) { const c = bar0.clone().addScaledVector(bAx, i * 0.034); piece(list, B.fin, rb(dirt ? 0.2 : 0.34, 0.012, dirt ? 0.2 : 0.22, 0.004), c.x, c.y, c.z, tilt, 0, 0); }
  { const c = bar0.clone().addScaledVector(bAx, 0.11); piece(list, B.engine, rb(dirt ? 0.13 : 0.26, 0.24, 0.15, 0.03), c.x, c.y, c.z, tilt, 0, 0); }
  { const c = bar0.clone().addScaledVector(bAx, 0.27); piece(list, K.chrome, rb(dirt ? 0.16 : 0.3, 0.06, 0.18, 0.025), c.x, c.y, c.z, tilt, 0, 0); }
  piece(list, B.engine, new THREE.CylinderGeometry(0.035, 0.04, 0.1, 10).rotateX(Math.PI / 2), 0.05, 0.62, -0.06);   // carburettor
  piece(list, B.frame, new THREE.CylinderGeometry(0.06, 0.05, 0.08, 14).rotateX(Math.PI / 2), 0.05, 0.62, -0.14);   // air box
  // ---- the exhaust: header out of the head, round under (street) or up high (dirt), into a muffler with a black end cap
  const xh = -0.08, hd = bar0.clone().addScaledVector(bAx, 0.18).add(V3(xh, 0, 0.08));
  if (!dirt) {
    const pts = [hd, V3(xh - 0.03, 0.42, 0.34), V3(-0.13, 0.22, 0.2), V3(-0.15, 0.22, -0.18), V3(-0.17, 0.33, -0.34)];
    for (let i = 0; i < pts.length - 1; i++) tube(list, K.chrome, pts[i], pts[i + 1], 0.022, 10);
    tube(list, K.chrome, V3(-0.17, 0.33, -0.34), V3(-0.19, 0.46, -0.82), 0.055, 18);
    piece(list, B.frame, new THREE.CylinderGeometry(0.056, 0.056, 0.03, 18).rotateX(Math.PI / 2 - 0.26), -0.19, 0.465, -0.835);
  } else {
    const pts = [hd, V3(-0.07, 0.58, 0.36), V3(-0.16, 0.45, 0.2), V3(-0.15, 0.64, -0.2), V3(-0.15, 0.76, -0.36)];
    for (let i = 0; i < pts.length - 1; i++) tube(list, K.chrome, pts[i], pts[i + 1], 0.02, 10);
    tube(list, B.alu, V3(-0.15, 0.76, -0.36), V3(-0.15, 0.9, -0.78), 0.05, 16);
    piece(list, B.frame, new THREE.CylinderGeometry(0.051, 0.051, 0.03, 16).rotateX(Math.PI / 2 - 0.32), -0.15, 0.905, -0.79);
  }
  // ---- tank (the lettered paint), the seat, side panels, tail, rear lamp and plate
  if (!dirt) {
    piece(list, T, new THREE.SphereGeometry(1, 28, 18), 0, 0.95, 0.18, 0.08, 0, 0, 0.17, 0.13, 0.27);
    piece(list, K.chrome, new THREE.CylinderGeometry(0.035, 0.035, 0.02, 14), 0, 1.075, 0.24);
    piece(list, B.leather, rb(0.27, 0.09, 0.44, 0.04), 0, 0.92, -0.2, -0.04);
    piece(list, B.leather, rb(0.24, 0.08, 0.34, 0.035), 0, 0.965, -0.56, -0.08);
    piece(list, K.chrome, new THREE.TorusGeometry(0.11, 0.009, 5, 16, Math.PI).rotateX(-Math.PI / 2), 0, 0.95, -0.68);   // grab rail
    for (const sx of [-1, 1]) piece(list, P, rb(0.025, 0.15, 0.3, 0.012), sx * 0.13, 0.76, -0.3);
    piece(list, P, rb(0.2, 0.11, 0.3, 0.04), 0, 0.9, -0.74, 0.18);
    piece(list, P, new THREE.TorusGeometry(r + 0.05, 0.03, 6, 16, Math.PI * 0.45).rotateY(Math.PI / 2).rotateX(0.95), 0, r, RA.z);   // rear hugger
  } else {
    piece(list, T, new THREE.SphereGeometry(1, 24, 16), 0, 1.0, 0.18, 0.12, 0, 0, 0.15, 0.11, 0.22);
    for (const sx of [-1, 1]) piece(list, P, rb(0.03, 0.18, 0.28, 0.02), sx * 0.16, 0.92, 0.26, 0, sx * 0.15, 0);   // radiator shrouds
    piece(list, B.leather, rb(0.22, 0.08, 0.86, 0.035), 0, 1.0, -0.26, 0.03);
    for (const sx of [-1, 1]) { piece(list, P, rb(0.02, 0.2, 0.34, 0.015), sx * 0.12, 0.86, -0.44); piece(list, B.plateW, new THREE.PlaneGeometry(0.22, 0.15).rotateY(sx * Math.PI / 2), sx * 0.132, 0.87, -0.46); }
    piece(list, P, rb(0.18, 0.025, 0.5, 0.012), 0, 1.0, -0.84, 0.26);   // the long upswept rear fender
  }
  const tailZ = dirt ? -1.04 : -0.88, tailY = dirt ? 0.92 : 0.9;
  piece(list, tailM, rb(0.12, 0.05, 0.04, 0.012), 0, tailY, tailZ);
  for (const sx of [-1, 1]) { piece(list, K.amber, new THREE.SphereGeometry(0.022, 8, 6), sx * 0.12, tailY - 0.04, tailZ + 0.03); tube(list, B.frame, V3(sx * 0.05, tailY - 0.04, tailZ + 0.05), V3(sx * 0.11, tailY - 0.04, tailZ + 0.03), 0.006, 4); }
  piece(list, B.plate, rb(0.18, 0.12, 0.008, 0.003), 0, tailY - 0.15, tailZ - 0.01, -0.25);
  // ---- the swingarm with the chain run on the left, the rear shock(s), the rear brake caliper
  for (const sx of [-1, 1]) { bar(list, dirt ? B.alu : B.frame, SP.clone().add(V3(sx * 0.11, 0, 0)), RA.clone().add(V3(sx * 0.09, 0, 0)), 0.03, 0.06, 0.012); piece(list, B.alu, rb(0.02, 0.05, 0.05, 0.008), sx * 0.095, RA.y, RA.z); }
  piece(list, B.chain, new THREE.TorusGeometry(0.1, 0.008, 4, 30).rotateY(Math.PI / 2), 0.1, RA.y, RA.z);
  piece(list, B.chain, new THREE.TorusGeometry(0.04, 0.008, 4, 16).rotateY(Math.PI / 2), 0.1, 0.4, -0.1);
  for (const s of [1, -1]) tube(list, B.chain, V3(0.1, 0.4 + s * 0.042, -0.1), V3(0.1, RA.y + s * 0.1, RA.z), 0.007, 4);
  if (!dirt) for (const sx of [-1, 1]) { const a = V3(sx * 0.12, 0.4, -0.58), b = V3(sx * 0.11, 0.82, -0.52); tube(list, B.frame, a, b, 0.016); spring(list, K.chrome, a.clone().lerp(b, 0.15), a.clone().lerp(b, 0.8), 0.028, 8); }
  else { const a = V3(0, 0.42, -0.36), b = V3(0, 0.86, -0.18); tube(list, B.alu, a, b, 0.02); spring(list, P, a.clone().lerp(b, 0.12), a.clone().lerp(b, 0.75), 0.034, 7, 0.007); }
  piece(list, B.alu, rb(0.04, 0.08, 0.1, 0.012), -0.1, RA.y + 0.07, RA.z + 0.08);
  // ---- foot pegs (yours and the passenger's), the brake pedal and gear lever
  const pegs = [], ppegs = [];
  for (const sx of [1, -1]) {   // [left, right]
    const py = dirt ? 0.44 : 0.36, pz = dirt ? -0.1 : -0.12;
    piece(list, B.alu, rb(0.03, 0.03, 0.08, 0.01), sx * 0.13, py, pz); piece(list, B.frame, new THREE.CylinderGeometry(0.016, 0.016, 0.11, 8).rotateZ(Math.PI / 2), sx * 0.2, py, pz);
    bar(list, B.alu, V3(sx * 0.17, py + 0.01, pz + 0.02), V3(sx * 0.19, py + 0.04, pz + 0.2), 0.012, 0.012, 0.004);   // brake pedal / gear lever
    const o = new THREE.Object3D(); o.position.set(sx * 0.2, py + 0.02, pz); root.add(o); pegs.push(o);
    if (!dirt) { piece(list, B.alu, rb(0.02, 0.1, 0.03, 0.008), sx * 0.13, 0.48, -0.47, 0.5); piece(list, B.frame, new THREE.CylinderGeometry(0.014, 0.014, 0.09, 8).rotateZ(Math.PI / 2), sx * 0.18, 0.44, -0.5); }
    const pp = new THREE.Object3D(); pp.position.set(sx * 0.19, dirt ? 0.52 : 0.46, dirt ? -0.42 : -0.5); root.add(pp); ppegs.push(pp);
  }
  // ---- the side stand (folded up while riding, like the bicycle's)
  const stand = new THREE.Group(); stand.position.set(0.12, 0.3, -0.12); root.add(stand);
  { const L = new Map(); tube(L, B.frame, V3(0, 0, 0), V3(0.17, -0.28, -0.06), 0.013, 6); piece(L, B.frame, rb(0.06, 0.012, 0.05, 0.005), 0.17, -0.288, -0.06); meshes(L, stand, []); }
  // ---- the steering: forks, triple clamps, headlamp, the clock, bars with grips and levers, mirrors, the front fender
  const headQ = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), axis);
  const head = new THREE.Group(); head.position.copy(H0); head.quaternion.copy(headQ); root.add(head);
  const steer = new THREE.Group(); head.add(steer);
  const toHead = new THREE.Matrix4().compose(H0, headQ, V3(1, 1, 1)).invert();
  const top = H1.clone().addScaledVector(axis, 0.05), low = H0.clone().addScaledVector(axis, -0.05);
  for (const sx of [-1, 1]) {
    const st = top.clone().add(V3(sx * 0.1, 0, 0)), axle = FA.clone().add(V3(sx * 0.1, 0, 0)), mid = st.clone().lerp(axle, dirt ? 0.42 : 0.55);
    tube(fl, dirt ? K.chrome : K.chrome, st.clone().addScaledVector(axis, 0.03), mid, dirt ? 0.026 : 0.021, 12);
    tube(fl, dirt ? P : B.alu, mid.clone().addScaledVector(axis, 0.04), axle, dirt ? 0.032 : 0.027, 12);
    piece(fl, B.frame, new THREE.CylinderGeometry(dirt ? 0.03 : 0.025, dirt ? 0.03 : 0.025, 0.02, 12), mid.x, mid.y, mid.z);
  }
  piece(fl, B.alu, rb(0.27, 0.035, 0.08, 0.015), top.x, top.y, top.z); piece(fl, B.alu, rb(0.27, 0.04, 0.09, 0.015), low.x, low.y, low.z);
  piece(fl, B.alu, rb(0.05, 0.1, 0.06, 0.012), -0.1, FA.y + 0.06, FA.z - 0.07);   // front caliper
  const barC = top.clone().add(V3(0, dirt ? 0.07 : 0.05, dirt ? -0.02 : -0.05));
  const grips = [];
  for (const sx of [-1, 1]) {
    const mid = barC.clone().add(V3(sx * 0.14, 0.03, -0.02)), end = barC.clone().add(V3(sx * (dirt ? 0.41 : 0.35), dirt ? 0.06 : 0.04, dirt ? -0.06 : -0.1));
    tube(fl, dirt ? B.alu : K.chrome, barC, mid, 0.012); tube(fl, dirt ? B.alu : K.chrome, mid, end, 0.012);
    const gA = mid.clone().lerp(end, 0.45); tube(fl, B.frame, gA, end.clone().addScaledVector(end.clone().sub(mid).normalize(), 0.012), 0.019, 10);
    piece(fl, B.alu, rb(0.05, 0.05, 0.05, 0.012), gA.x - sx * 0.01, gA.y + 0.01, gA.z);                                  // switch / master cylinder
    tube(fl, B.alu, gA.clone().add(V3(0, 0.01, 0.02)), gA.clone().lerp(end, 0.8).add(V3(0, 0.0, 0.07)), 0.006, 4);        // lever
    if (!dirt) { const m0 = gA.clone().add(V3(-sx * 0.03, 0.03, 0)), m1 = m0.clone().add(V3(sx * 0.05, 0.19, 0.03)); tube(fl, K.chrome, m0, m1, 0.006, 5); piece(fl, B.frame, new THREE.CylinderGeometry(0.05, 0.05, 0.02, 16).rotateX(Math.PI / 2), m1.x, m1.y + 0.02, m1.z, 0, 0, 0, 1.3, 0.8, 1); piece(fl, K.mirror, new THREE.CircleGeometry(0.046, 16), m1.x, m1.y + 0.02, m1.z - 0.011, 0, Math.PI, 0, 1.3, 0.8, 1); }
    else piece(fl, P, rb(0.025, 0.06, 0.14, 0.02), end.x - sx * 0.02, end.y, end.z + 0.06, 0, sx * 0.25, 0);               // hand guard
    grips.push(gA.clone().lerp(end, 0.5));
  }
  let lampF;
  if (!dirt) {
    lampF = V3(0, top.y - 0.12, top.z + 0.2);
    piece(fl, K.chrome, new THREE.CylinderGeometry(0.1, 0.08, 0.12, 22).rotateX(Math.PI / 2), lampF.x, lampF.y, lampF.z - 0.05);
    piece(fl, headM, new THREE.CircleGeometry(0.092, 22), lampF.x, lampF.y, lampF.z + 0.012);
    piece(fl, K.chrome, new THREE.TorusGeometry(0.095, 0.01, 5, 24), lampF.x, lampF.y, lampF.z + 0.012);
    for (const sx of [-1, 1]) { tube(fl, B.frame, V3(sx * 0.1, lampF.y, lampF.z - 0.06), V3(sx * 0.11, lampF.y + 0.02, lampF.z - 0.16), 0.008, 5); piece(fl, K.amber, new THREE.SphereGeometry(0.022, 8, 6), sx * 0.17, lampF.y - 0.01, lampF.z - 0.06); tube(fl, B.frame, V3(sx * 0.09, lampF.y - 0.01, lampF.z - 0.08), V3(sx * 0.16, lampF.y - 0.01, lampF.z - 0.06), 0.006, 4); }
    piece(fl, B.frame, new THREE.CylinderGeometry(0.055, 0.06, 0.05, 18), 0, top.y + 0.06, top.z + 0.05, -0.6);       // the clock
    piece(fl, B.dial, new THREE.CircleGeometry(0.05, 18).rotateX(-Math.PI / 2), 0, top.y + 0.087, top.z + 0.065, -0.6);
    piece(fl, P, new THREE.TorusGeometry(r + 0.045, 0.028, 6, 16, Math.PI * 0.55).rotateY(Math.PI / 2).rotateX(Math.PI * 0.18), FA.x, FA.y, FA.z);   // fender
  } else {
    lampF = V3(0, low.y + 0.05, low.z + 0.2);
    piece(fl, B.plateW, rb(0.24, 0.22, 0.02, 0.02), lampF.x, lampF.y + 0.03, lampF.z - 0.02, -0.35);   // the number board
    piece(fl, headM, rb(0.1, 0.06, 0.02, 0.01), lampF.x, lampF.y - 0.02, lampF.z + 0.005, -0.35);
    piece(fl, P, rb(0.17, 0.02, 0.5, 0.012), 0, low.y - 0.06, low.z + 0.18, 0.12);   // the high front fender ("beak")
  }
  for (const [, gs] of fl) for (const gg of gs) gg.applyMatrix4(toHead);
  meshes(fl, steer, [K.chrome, B.alu, P]);
  const gripObj = grips.map(p => { const o = new THREE.Object3D(); o.position.copy(p).applyMatrix4(toHead); steer.add(o); return o; });
  // ---- wheels
  const wopt = { knob: dirt, spoked: dirt }, tw = dirt ? 0.1 : 0.12;
  const wheel = (parent, at, w) => { const sp = new THREE.Group(); sp.position.copy(at); parent.add(sp); for (const [geo, m] of motoWheel(r, w, wopt)) { const o = new THREE.Mesh(geo, m); o.castShadow = m === B.road || m === B.knob; o.receiveShadow = true; sp.add(o); } return sp; };
  const rear = wheel(root, RA, tw + 0.03), front = wheel(steer, FA.clone().applyMatrix4(toHead), tw);
  const crank = new THREE.Group(); root.add(crank);
  meshes(list, root, [P, T, B.engine, B.frame, K.chrome]);
  const saddle = new THREE.Object3D(); saddle.position.set(0, dirt ? 1.04 : 0.97, dirt ? -0.16 : -0.22); root.add(saddle);
  const pillion = new THREE.Object3D(); pillion.position.set(0, dirt ? 1.04 : 1.01, dirt ? -0.55 : -0.58); root.add(pillion);
  root.userData = { rear, front, steer, crank, pedals: pegs, grips: [gripObj[1], gripObj[0]], saddle, pillion, ppegs, stand, r, base: FA.z - RA.z, L: 2.1, headM, tailM, lampF, lampR: V3(0, tailY, tailZ - 0.03), kind: dirt ? 'dirt' : 'moto' };
  return root;
}
// a quad: fat knobbly tyres on four corners (the front ones steer on their own knuckles), plastic fenders over them, a
// tank and seat down the middle, racks fore and aft, twin lamps in the nose, the engine and a-arms under it all
export function buildQuad(paint) {
  const B = motoMats(), K = B.K, r = 0.29, tw = 0.25, hw = 0.5, wz = [0.62, -0.6];
  const root = new THREE.Group(), list = new Map(), { headM, tailM } = lampMats(), P = paint.plain, T = paint.tank;
  // frame, engine, a-arms and the rear axle
  for (const sx of [-1, 1]) { tube(list, B.frame, V3(sx * 0.16, 0.3, 0.75), V3(sx * 0.16, 0.3, -0.62), 0.022); tube(list, B.frame, V3(sx * 0.16, 0.3, 0.55), V3(sx * 0.14, 0.62, 0.42), 0.018); tube(list, B.frame, V3(sx * 0.16, 0.3, -0.35), V3(sx * 0.15, 0.66, -0.4), 0.018); }
  piece(list, B.engine, rb(0.34, 0.3, 0.44, 0.06), 0, 0.42, 0.0);
  for (let i = 0; i < 6; i++) piece(list, B.fin, rb(0.3, 0.012, 0.22, 0.004), 0, 0.6 + i * 0.03, 0.12, -0.2);
  piece(list, K.chrome, new THREE.CylinderGeometry(0.1, 0.1, 0.03, 20).rotateZ(Math.PI / 2), 0.18, 0.42, -0.02);
  for (const sx of [-1, 1]) for (const dy of [0.04, -0.06]) { tube(list, B.frame, V3(sx * 0.16, 0.3 + dy, wz[0] + 0.08), V3(sx * (hw - 0.12), r + dy * 0.5, wz[0] + 0.02), 0.014); tube(list, B.frame, V3(sx * 0.16, 0.3 + dy, wz[0] - 0.12), V3(sx * (hw - 0.12), r + dy * 0.5, wz[0] - 0.02), 0.014); }
  for (const sx of [-1, 1]) { const a = V3(sx * 0.22, 0.32, wz[0] - 0.05), b = V3(sx * 0.17, 0.66, wz[0] - 0.16); tube(list, B.frame, a, b, 0.014); spring(list, P, a.clone().lerp(b, 0.15), a.clone().lerp(b, 0.8), 0.03, 7, 0.007); }
  tube(list, B.alu, V3(-(hw - 0.12), r, wz[1]), V3(hw - 0.12, r, wz[1]), 0.03);
  { const a = V3(0, 0.34, -0.35), b = V3(0, 0.7, -0.5); tube(list, B.frame, a, b, 0.02); spring(list, P, a.clone().lerp(b, 0.1), a.clone().lerp(b, 0.75), 0.04, 7, 0.008); }
  tube(list, K.chrome, V3(-0.12, 0.5, 0.2), V3(-0.2, 0.36, -0.2), 0.022); tube(list, K.chrome, V3(-0.2, 0.36, -0.2), V3(-0.22, 0.5, -0.55), 0.022); tube(list, B.alu, V3(-0.22, 0.5, -0.55), V3(-0.24, 0.58, -0.86), 0.05, 16);
  // the plastics: front and rear fender pods (each a wide arch over its wheels), the nose, tank cover, side panels
  for (const [z, len] of [[wz[0] + 0.02, 0.62], [wz[1] - 0.04, 0.66]]) {
    for (const sx of [-1, 1]) {
      piece(list, P, new THREE.TorusGeometry(r + 0.1, 0.05, 6, 18, Math.PI * 0.95).rotateY(Math.PI / 2).rotateX(Math.PI * 0.025).scale(1, 0.95, len / (2 * (r + 0.1))), sx * hw, r + 0.02, z, 0, 0, 0, 2.6, 1, 1);
      piece(list, P, rb(0.36, 0.035, len * 0.92, 0.015), sx * (hw - 0.03), r + 0.38, z);
    }
    piece(list, P, rb(0.56, 0.05, len * 0.7, 0.02), 0, r + 0.37, z);
  }
  piece(list, P, rb(0.62, 0.22, 0.22, 0.06), 0, 0.62, wz[0] + 0.33, -0.3);    // the nose
  for (const sx of [-1, 1]) { piece(list, headM, rb(0.16, 0.07, 0.03, 0.02), sx * 0.17, 0.62, wz[0] + 0.45, -0.3); piece(list, K.chrome, rb(0.18, 0.09, 0.02, 0.02), sx * 0.17, 0.62, wz[0] + 0.437, -0.3); }
  piece(list, T, new THREE.SphereGeometry(1, 24, 14), 0, 0.78, 0.2, 0, 0, 0, 0.2, 0.12, 0.24);
  piece(list, K.chrome, new THREE.CylinderGeometry(0.035, 0.035, 0.02, 14), 0, 0.9, 0.24);
  piece(list, B.leather, rb(0.32, 0.12, 0.7, 0.05), 0, 0.82, -0.25);
  for (const sx of [-1, 1]) { piece(list, P, rb(0.03, 0.22, 0.6, 0.02), sx * 0.19, 0.66, -0.1); piece(list, B.frame, rb(0.24, 0.025, 0.4, 0.008), sx * 0.34, 0.34, 0.0); for (let k = 0; k < 4; k++) piece(list, B.alu, rb(0.22, 0.012, 0.012, 0.004), sx * 0.34, 0.355, -0.15 + k * 0.1); }   // footwells with their grip bars
  // racks: tube frames with cross bars, front and back
  for (const [z0, z1, y] of [[wz[0] - 0.05, wz[0] + 0.3, 0.74], [wz[1] - 0.35, wz[1] + 0.12, 0.76]]) {
    for (const sx of [-1, 1]) tube(list, B.rack, V3(sx * 0.36, y, z0), V3(sx * 0.36, y, z1), 0.012);
    for (let k = 0; k <= 4; k++) { const z = z0 + (z1 - z0) * k / 4; tube(list, B.rack, V3(-0.36, y, z), V3(0.36, y, z), 0.01); }
    for (const sx of [-1, 1]) for (const z of [z0, z1]) tube(list, B.rack, V3(sx * 0.36, y, z), V3(sx * 0.3, y - 0.06, z), 0.01);
  }
  const tailZ = wz[1] - 0.42;
  piece(list, tailM, rb(0.16, 0.05, 0.03, 0.012), 0, 0.66, tailZ); piece(list, B.plate, rb(0.18, 0.1, 0.008, 0.003), 0, 0.53, tailZ - 0.01, -0.1);
  // the four wheels: the fronts on knuckles that steer, all four spinning
  const wheels = [], tg = tireGeo(r, tw), rg = rimGeo(r, tw);
  for (const z of wz) for (const sx of [-1, 1]) {
    const hub = new THREE.Group(); hub.position.set(sx * hw, r, z); root.add(hub);
    const spin = new THREE.Group(); hub.add(spin);
    const t = new THREE.Mesh(tg, B.knob); t.castShadow = true; spin.add(t);
    const rm = new THREE.Mesh(rg, K.rim); rm.rotation.y = sx < 0 ? Math.PI : 0; spin.add(rm);
    if (z > 0) { const kn = new THREE.Mesh(rb(0.05, 0.12, 0.08, 0.015), B.alu); kn.position.x = -sx * 0.1; hub.add(kn); }
    wheels.push({ hub, spin, front: z > 0, sx });
  }
  // handlebars on their column, grips, the thumb throttle, a little dash
  const steer = new THREE.Group(); steer.position.set(0, 0.86, 0.44); steer.rotation.x = -0.35; root.add(steer);
  const fl = new Map(), grips = [];
  tube(fl, B.frame, V3(0, -0.2, 0), V3(0, 0.12, 0), 0.02);
  for (const sx of [-1, 1]) { const mid = V3(sx * 0.12, 0.16, 0), end = V3(sx * 0.36, 0.19, -0.04); tube(fl, K.chrome, V3(0, 0.12, 0), mid, 0.012); tube(fl, K.chrome, mid, end, 0.012); const gA = mid.clone().lerp(end, 0.5); tube(fl, B.frame, gA, end, 0.02, 10); tube(fl, B.alu, gA.clone().add(V3(0, 0.01, 0.02)), gA.clone().lerp(end, 0.7).add(V3(0, 0, 0.07)), 0.006, 4); grips.push(gA.clone().lerp(end, 0.5)); }
  piece(fl, P, rb(0.26, 0.08, 0.14, 0.03), 0, 0.12, 0.04); piece(fl, B.dial, new THREE.CircleGeometry(0.04, 16).rotateX(-Math.PI / 2 + 0.35), 0, 0.165, 0.03);
  meshes(fl, steer, [K.chrome]);
  const gripObj = grips.map(p => { const o = new THREE.Object3D(); o.position.copy(p); steer.add(o); return o; });
  meshes(list, root, [P, T, B.engine, B.frame, B.leather, B.rack]);
  const pegs = [1, -1].map(sx => { const o = new THREE.Object3D(); o.position.set(sx * 0.33, 0.37, 0.02); root.add(o); return o; });
  const saddle = new THREE.Object3D(); saddle.position.set(0, 0.89, -0.2); root.add(saddle);
  const stand = new THREE.Group(); root.add(stand); const crank = new THREE.Group(); root.add(crank);
  root.userData = { wheels, steer, crank, stand, pedals: pegs, grips: [gripObj[1], gripObj[0]], saddle, r, base: wz[0] - wz[1], L: 2.0, W: 2 * hw + tw, headM, tailM, lampF: V3(0, 0.62, wz[0] + 0.47), lampR: V3(0, 0.66, tailZ - 0.03), kind: 'quad', quad: true, rear: null, front: null };
  return root;
}

// ================================================================ [air] a light police / news helicopter (Bell 206 class)
// The cabin is one smooth shell lofted from rings (a teardrop, flat-bellied, the nose dropped a little); the windscreen, the
// chin windows and the door windows are cut out of it and filled with real glass, so the seats, the panel, the sticks and
// whoever's flying are seen inside. Its livery is painted on (stripes, the agency's name on the doors, the right way round
// on both sides). Tail boom, fin, stabiliser with end plates and the nav lights, skids on arched cross-tubes, the engine
// cowling, the exhaust, a two-blade main rotor and a tail rotor that blur into discs as they spin up, a searchlight and
// a FLIR ball under the nose. Local frame: +z the nose, +x the LEFT side, y up from the bottom of the skids.
const HL = {
  police: { name: 'police helicopter', top: '#14223d', bot: '#eef0ee', s1: '#d9a326', s2: '#3a7cc8', text: 'POLICE', tcol: '#14223d', boom: 'MAPLE COUNTY SHERIFF', reg: 'N911MC' },
  news: { name: 'news helicopter', top: '#f2f2ef', bot: '#f2f2ef', s1: '#c8201c', s2: '#f0a020', text: 'NEWS 4', tcol: '#c8201c', boom: 'KDSR  SKY 4', reg: 'N4KD' },
  corrections: { name: 'prison helicopter', top: '#28331f', bot: '#e8e6dc', s1: '#e07818', s2: '#28331f', text: 'CORRECTIONS', tcol: '#28331f', boom: 'STATE DEPT. OF CORRECTIONS', reg: 'N22DC' },
};
export const heliLivery = k => HL[k] || HL.police;
const H_ZN = 1.95, H_ZT = -1.9, H_N = 32;   // the cabin shell: nose z, tail z, segments round
// the shell's radius along its length (z → r), its centre height and the belly line
const H_PROF = [[1.95, 0.0], [1.9, 0.3], [1.78, 0.52], [1.55, 0.66], [1.2, 0.73], [0.7, 0.765], [0.1, 0.77], [-0.5, 0.74], [-1.0, 0.66], [-1.4, 0.5], [-1.7, 0.33], [-1.9, 0.22]];
const hY0 = z => 1.34 - 0.14 * Math.max(0, Math.min(1, (z - 0.9) / 1.05)) ** 1.5 + 0.2 * Math.max(0, Math.min(1, (-z - 0.9) / 1.0));
const H_WX = 0.88, H_HY = 1.0, H_BELLY = 0.6;
function hLivery(L) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512; const g = c.getContext('2d');
  // two halves: left half = the left side (nose at its left edge), right half = the right side (tail at its left edge)
  for (const side of [0, 1]) {
    g.save(); g.beginPath(); g.rect(side * 512, 0, 512, 512); g.clip(); g.translate(side * 512, 0);
    const X = z => side === 0 ? (H_ZN - z) / (H_ZN - H_ZT) * 512 : (z - H_ZT) / (H_ZN - H_ZT) * 512;   // z → px
    const Yv = ny => (1 - (ny + 1) / 2) * 512;                                                         // ny → px
    g.fillStyle = L.bot; g.fillRect(0, 0, 512, 512);
    g.fillStyle = L.top; g.fillRect(0, 0, 512, Yv(0.02));
    // the stripes sweep up to the nose
    const band = (n0, n1, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(X(-1.95), Yv(n0)); g.lineTo(X(0.6), Yv(n0)); g.lineTo(X(1.98), Yv(n0 + 0.55)); g.lineTo(X(1.98), Yv(n1 + 0.55)); g.lineTo(X(0.6), Yv(n1)); g.lineTo(X(-1.95), Yv(n1)); g.closePath(); g.fill(); };
    band(-0.02, -0.1, L.s1); band(-0.13, -0.2, L.s2);
    g.fillStyle = '#2a2c2e'; g.fillRect(0, Yv(-0.82), 512, 512);   // the belly: grimy dark grey
    g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(0, Yv(-0.8), 512, 3);
    // door seams and handles (the doors are on the cabin's sides, front and rear)
    g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = 2;
    for (const [z0, z1] of [[0.02, 0.75], [-0.88, -0.06]]) { g.strokeRect(Math.min(X(z0), X(z1)), Yv(0.74), Math.abs(X(z1) - X(z0)), Yv(-0.78) - Yv(0.74)); g.fillStyle = '#8a8e92'; g.fillRect(Math.min(X(z0), X(z1)) + (side === 0 ? Math.abs(X(z1) - X(z0)) - 20 : 6), Yv(-0.05), 14, 5); }
    // the agency's name on the doors (stretched up: a texel here is ~2.7× taller than it is long)
    g.save(); g.translate(X(-0.1), Yv(-0.47)); g.scale(1, 2.6); g.fillStyle = L.tcol; g.font = `bold ${L.text.length > 8 ? 24 : 34}px Helvetica, Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(L.text, 0, 0, 190); g.restore();
    g.restore();
  }
  // a little road grime and rivet lines
  g.fillStyle = 'rgba(60,50,40,0.06)'; for (let i = 0; i < 500; i++) g.fillRect(Math.random() * 1024, 300 + Math.random() * 212, 2 + Math.random() * 5, 1);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function hShell() {
  // rings along z; the two seam columns (straight up, straight down) are doubled so each side has its own u
  const N = H_N, pos = [], uv = [], ny0 = [], nx0 = [], zs = [];
  const lerpR = z => { for (let i = 1; i < H_PROF.length; i++) { const [za, ra] = H_PROF[i - 1], [zb, rb2] = H_PROF[i]; if (z <= za && z >= zb) { const k = (za - z) / (za - zb); const s = k * k * (3 - 2 * k); return ra + (rb2 - ra) * (i === 1 ? Math.sqrt(k) : s * 0.35 + k * 0.65); } } return 0.2; };
  const ZS = []; for (let i = 0; i <= 26; i++) { const k = i / 26; ZS.push(H_ZN - (H_ZN - H_ZT) * (0.55 * k * k + 0.45 * k)); }   // finer at the nose
  // angle 0 = +x (left), π/2 = up, π = right, 3π/2 = down: the left side's columns run -π/2 .. π/2, the right side's π/2 .. 3π/2
  const runs = [[], []]; for (let j = 0; j <= N / 2; j++) runs[0].push(-Math.PI / 2 + j / N * Math.PI * 2); for (let j = N / 2; j <= N; j++) runs[1].push(-Math.PI / 2 + j / N * Math.PI * 2);
  const idxOf = []; let n = 0;
  for (let s = 0; s < 2; s++) { idxOf[s] = []; for (let i = 0; i < ZS.length; i++) { idxOf[s][i] = []; const z = ZS[i], r = Math.max(0.0005, lerpR(z)), y0 = hY0(z);
    for (let j = 0; j < runs[s].length; j++) { const a = runs[s][j], cx = Math.cos(a), cy = Math.sin(a);
      const x = cx * r * H_WX, y = y0 + Math.max(cy * r * H_HY, -Math.min(H_BELLY, r * 0.82));
      pos.push(x, y, z); const zu = (z - H_ZT) / (H_ZN - H_ZT); uv.push(s === 0 ? 0.5 * (1 - zu) : 0.5 + 0.5 * zu, (cy + 1) / 2); nx0.push(cx); ny0.push(cy); zs.push(z); idxOf[s][i][j] = n++; } } }
  const body = [], glass = [];
  const isGlass = (nx, ny, z) => {
    if (z > 0.72 && ny > -0.02 && ny < 0.86 && Math.abs(nx) > 0.05 && !(z < 0.95 && Math.abs(nx) < 0.62)) return true;   // the windscreen (a centre post), wrapping round to the doors' front edge
    if (z > 1.28 && ny < -0.12 && ny > -0.72 && Math.abs(nx) > 0.16) return true;                                      // the chin windows by the pedals
    if (z < 0.66 && z > 0.06 && ny > 0.06 && ny < 0.7 && Math.abs(nx) > 0.55) return true;                            // front door windows
    if (z < -0.12 && z > -0.82 && ny > 0.06 && ny < 0.64 && Math.abs(nx) > 0.55) return true;                         // rear door windows
    return false;
  };
  for (let s = 0; s < 2; s++) for (let i = 0; i < ZS.length - 1; i++) for (let j = 0; j < runs[s].length - 1; j++) {
    const a = idxOf[s][i][j], b = idxOf[s][i + 1][j], c = idxOf[s][i + 1][j + 1], d = idxOf[s][i][j + 1];
    const mnx = (nx0[a] + nx0[c]) / 2, mny = (ny0[a] + ny0[c]) / 2, mz = (zs[a] + zs[c]) / 2;
    const T = isGlass(mnx, mny, mz) ? glass : body;
    T.push(a, b, c, a, c, d);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex([...body, ...glass]); g.computeVertexNormals();
  // outward normals (the winding may come out inside-out) and the doubled seam columns averaged (no crease on the spine)
  const nm = g.attributes.normal, p = g.attributes.position;
  { let out = 0; for (let i = 0; i < p.count; i += 7) { const z = p.getZ(i); out += nm.getX(i) * p.getX(i) + nm.getY(i) * (p.getY(i) - hY0(z)); } if (out < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } g.computeVertexNormals(); } }
  for (let i = 0; i < ZS.length; i++) for (const [ja, jb] of [[0, runs[1].length - 1], [runs[0].length - 1, 0]]) {
    const A = idxOf[0][i][ja], B = idxOf[1][i][jb];
    const x = nm.getX(A) + nm.getX(B), y = nm.getY(A) + nm.getY(B), z = nm.getZ(A) + nm.getZ(B), l = Math.hypot(x, y, z) || 1;
    nm.setXYZ(A, x / l, y / l, z / l); nm.setXYZ(B, x / l, y / l, z / l);
  }
  const ix = Array.from(g.index.array), bodyG = g.clone(), glassG = g.clone();   // (the same, corrected winding)
  bodyG.setIndex(ix.slice(0, body.length)); glassG.setIndex(ix.slice(body.length));
  return { body: bodyG, glass: glassG };
}
const HMAT = {};
function heliMats() {
  if (HMAT.metal) return HMAT;
  const K = mats();
  HMAT.metal = new THREE.MeshStandardMaterial({ color: 0x55595e, roughness: 0.45, metalness: 0.75 }); detailPatch(HMAT.metal, 'metal', { scale: 3, mid: 0.5 });
  HMAT.blade = new THREE.MeshStandardMaterial({ color: 0x26282a, roughness: 0.55, metalness: 0.3 });
  HMAT.tip = new THREE.MeshStandardMaterial({ color: 0xe8e2d0, roughness: 0.5 });
  HMAT.dark = K.trim; HMAT.plastic = K.plastic; HMAT.seat = K.seat; HMAT.chrome = K.chrome; HMAT.glass = K.glass;
  HMAT.panel = new THREE.MeshStandardMaterial({ color: 0x1a1c1e, roughness: 0.7, map: canvasTex(256, 96, (g, w, h) => {
    g.fillStyle = '#16181a'; g.fillRect(0, 0, w, h);
    for (const [x, sc] of [[8, '#0c2a3a'], [92, '#0c2a1e'], [176, '#2a1a0c']]) { g.fillStyle = sc; g.fillRect(x, 10, 72, 52); g.strokeStyle = '#4a5058'; g.strokeRect(x, 10, 72, 52); }
    g.strokeStyle = '#7ad0ff'; g.lineWidth = 2; g.beginPath(); g.moveTo(12, 40); g.lineTo(76, 34); g.stroke(); g.fillStyle = '#6a4a2a'; g.fillRect(12, 40, 64, 18);   // artificial horizon
    g.strokeStyle = '#7aff9a'; g.beginPath(); g.arc(128, 36, 18, 0, 6.28); g.stroke();                                              // a map / torque dial
    g.fillStyle = '#ffb04a'; g.font = '10px Helvetica'; g.fillText('TRQ  RPM  T4', 182, 30); g.fillText('98   100  710', 182, 46);
    for (let i = 0; i < 12; i++) { g.fillStyle = i % 3 ? '#3a3e44' : '#a8aab0'; g.fillRect(8 + i * 20, 72, 12, 8); }                 // switches
  }) });
  HMAT.panel.emissive = new THREE.Color(0xffffff); HMAT.panel.emissiveMap = HMAT.panel.map; HMAT.panel.emissiveIntensity = 0.0;
  HMAT.disc = new THREE.MeshBasicMaterial({ map: canvasTex(256, 256, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, w * 0.03, w / 2, h / 2, w / 2);
    gr.addColorStop(0, 'rgba(30,30,32,0)'); gr.addColorStop(0.12, 'rgba(30,30,32,0.35)'); gr.addColorStop(0.9, 'rgba(36,36,38,0.22)'); gr.addColorStop(0.96, 'rgba(220,215,200,0.30)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  }), transparent: true, depthWrite: false, opacity: 0, side: THREE.DoubleSide });
  HMAT.beam = new THREE.MeshBasicMaterial({ color: 0xfff2d0, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: true });
  return HMAT;
}
export function buildHeli(livery = 'police') {
  const L = heliLivery(livery), K = mats(), Hm = heliMats();
  const paint = new THREE.MeshStandardMaterial({ map: hLivery(L), roughness: 0.32, metalness: 0.35 });   // (its own livery map: no detail patch, which would replace it)
  const root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const list = new Map();
  // ---- the cabin shell and its glass
  const sh = hShell();
  const shell = new THREE.Mesh(sh.body, paint); shell.castShadow = true; shell.receiveShadow = true; body.add(shell);
  const gl = new THREE.Mesh(sh.glass, Hm.glass); gl.renderOrder = 2; body.add(gl);
  // ---- inside: the floor, four seats, the instrument panel on its pedestal, the sticks and pedals
  piece(list, K.under, rb(1.18, 0.05, 2.6, 0.02), 0, 0.78, -0.1);
  for (const sx of [-1, 1]) {
    const x = sx * 0.36;
    piece(list, Hm.seat, rb(0.46, 0.1, 0.46, 0.04), x, 1.0, 0.36);                 // cushion
    piece(list, Hm.seat, rb(0.46, 0.62, 0.1, 0.04), x, 1.32, 0.08, -0.14);          // back
    piece(list, Hm.dark, rb(0.4, 0.2, 0.4, 0.02), x, 0.87, 0.36);                   // the seat box
    piece(list, Hm.seat, rb(0.36, 0.12, 0.06, 0.03), x, 1.66, 0.04, -0.14);         // head rest
    piece(list, Hm.dark, new THREE.BoxGeometry(0.05, 0.02, 0.6), x - 0.12, 1.45, 0.2, 0.6);   // harness straps
    piece(list, Hm.dark, new THREE.BoxGeometry(0.05, 0.02, 0.6), x + 0.12, 1.45, 0.2, 0.6);
    tube(list, Hm.dark, V3(x, 0.82, 0.62), V3(x, 1.12, 0.74), 0.016);              // the cyclic stick
    piece(list, Hm.plastic, rb(0.05, 0.12, 0.05, 0.02), x, 1.16, 0.75, 0.3);         // its grip
    tube(list, Hm.dark, V3(x + 0.24, 0.85, 0.2), V3(x + 0.26, 0.98, 0.58), 0.016);   // the collective lever (by the left hand)
    piece(list, Hm.plastic, rb(0.06, 0.06, 0.12, 0.02), x + 0.26, 0.99, 0.6);
    for (const px of [-0.09, 0.09]) piece(list, Hm.metal, rb(0.08, 0.14, 0.03, 0.01), x + px, 0.86, 1.18, -0.6);   // pedals
  }
  piece(list, Hm.seat, rb(1.1, 0.1, 0.44, 0.04), 0, 1.0, -0.55); piece(list, Hm.seat, rb(1.1, 0.6, 0.1, 0.04), 0, 1.32, -0.82, -0.1);   // the back bench
  piece(list, Hm.dark, rb(0.34, 0.5, 0.36, 0.04), 0, 1.02, 0.92, -0.1);           // the centre pedestal (radios)
  piece(list, Hm.dark, rb(1.0, 0.1, 0.22, 0.03), 0, 1.38, 1.12, -0.5);            // the glare shield
  piece(list, Hm.panel, new THREE.PlaneGeometry(0.9, 0.34).rotateX(-0.5), 0, 1.29, 1.04);   // the panel faces you
  piece(list, Hm.dark, rb(1.0, 0.36, 0.06, 0.02), 0, 1.27, 1.08, -0.5);
  // ---- tail boom, fins, stabiliser, the tail rotor's gearbox and the drive shaft cover
  const boomA = V3(0, 1.58, -1.75), boomB = V3(0, 1.72, -6.0);
  { const len = boomA.distanceTo(boomB), gb = new THREE.CylinderGeometry(0.105, 0.21, len, 18, 1, false); gb.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), boomB.clone().sub(boomA).normalize())); gb.translate((boomA.x + boomB.x) / 2, (boomA.y + boomB.y) / 2, (boomA.z + boomB.z) / 2);
    const u = gb.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, 0.5 + 0.0, 0.62); piece(list, paint, gb); }   // the boom wears the top colour
  tube(list, paint, V3(0, 1.8, -1.9), V3(0, 1.86, -5.8), 0.045, 6);               // the shaft cover along its top
  const fin = new THREE.Shape(); fin.moveTo(0, 0); fin.lineTo(-0.55, 1.05); fin.lineTo(-0.92, 1.12); fin.lineTo(-0.62, 0); fin.lineTo(-0.55, -0.42); fin.lineTo(-0.3, -0.45); fin.closePath();
  { const fg = new THREE.ExtrudeGeometry(fin, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelSegments: 1 }); fg.rotateY(-Math.PI / 2); fg.translate(0.025, 1.72, -5.82); const u = fg.attributes.uv; for (let i = 0; i < u.count; i++) u.setXY(i, 0.5, 0.8); piece(list, paint, fg); }
  piece(list, paint, rb(1.9, 0.045, 0.34, 0.02), 0, 1.66, -4.55);                  // the horizontal stabiliser
  for (const sx of [-1, 1]) piece(list, paint, rb(0.04, 0.42, 0.36, 0.015), sx * 0.95, 1.72, -4.58);   // its end plates
  tube(list, Hm.metal, V3(0, 1.34, -5.5), V3(0, 0.95, -6.2), 0.02);                // the tail skid (stinger)
  piece(list, Hm.metal, rb(0.22, 0.22, 0.3, 0.05), 0.05, 1.98, -6.0);              // the tail rotor gearbox
  // ---- the engine: cowling, the air intakes, the exhaust stack, the mast fairing, the antennas
  piece(list, paint, rb(0.78, 0.38, 1.7, 0.16), 0, 2.08, -0.72);
  for (const sx of [-1, 1]) piece(list, Hm.dark, rb(0.02, 0.14, 0.4, 0.01), sx * 0.39, 2.1, -0.4);   // intake grilles
  { const ex = new THREE.CylinderGeometry(0.11, 0.13, 0.34, 14, 1, true); ex.rotateX(-1.1); piece(list, Hm.metal, ex, 0, 2.24, -1.55); piece(list, Hm.dark, new THREE.CircleGeometry(0.1, 14).rotateX(-1.1 + Math.PI / 2), 0, 2.33, -1.7); }
  tube(list, Hm.metal, V3(0, 2.2, -0.12), V3(0, 2.72, -0.12), 0.07, 12);          // the mast
  piece(list, Hm.dark, rb(0.08, 0.25, 0.02, 0.01), 0, 2.38, -1.2, -0.5);           // antenna blades
  piece(list, Hm.dark, rb(0.06, 0.18, 0.02, 0.01), 0, 0.62, -0.6, 2.6);
  // ---- skids on their arched cross tubes, with steps
  for (const sx of [-1, 1]) {
    const pts = [V3(sx * 0.98, 0.07, -1.45), V3(sx * 0.98, 0.07, 0.9), V3(sx * 0.98, 0.11, 1.3), V3(sx * 0.98, 0.3, 1.55), V3(sx * 0.98, 0.44, 1.58)];
    piece(list, Hm.metal, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.2), 18, 0.045, 8, false));
    piece(list, Hm.metal, new THREE.SphereGeometry(0.045, 8, 6), sx * 0.98, 0.07, -1.45);
    piece(list, Hm.dark, rb(0.26, 0.03, 0.2, 0.01), sx * 0.86, 0.38, 0.42);       // the step
    for (const z of [0.72, -0.72]) {
      const arch = [V3(sx * 0.98, 0.07, z), V3(sx * 0.9, 0.5, z), V3(sx * 0.6, 0.74, z), V3(0, 0.78, z)];
      piece(list, Hm.metal, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(arch), 10, 0.04, 8, false));
    }
  }
  // ---- under the nose: the searchlight in its yoke, the FLIR ball; on the sides: the agency's name on the boom
  piece(list, Hm.dark, rb(0.08, 0.2, 0.08, 0.02), -0.42, 0.64, 1.28);
  piece(list, Hm.metal, new THREE.CylinderGeometry(0.14, 0.12, 0.3, 16).rotateX(Math.PI / 2), -0.42, 0.52, 1.3);
  const lensM = new THREE.MeshStandardMaterial({ color: 0xf4f0e0, roughness: 0.05, metalness: 0.4, emissive: new THREE.Color(0xfff0c8), emissiveIntensity: 0 });
  piece(list, lensM, new THREE.CircleGeometry(0.12, 16), -0.42, 0.52, 1.452);
  piece(list, K.white, new THREE.SphereGeometry(0.16, 16, 12), 0.36, 0.5, 1.45);
  piece(list, Hm.glass, new THREE.CircleGeometry(0.08, 12), 0.36, 0.5, 1.611);
  const boomT = canvasTex(512, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = L.s1; g.font = `bold ${L.boom.length > 18 ? 26 : 32}px Helvetica, Arial`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(L.boom, w / 2, h / 2 - 2, w - 10); });
  boomT.wrapS = boomT.wrapT = THREE.ClampToEdgeWrapping;
  const boomM = new THREE.MeshStandardMaterial({ map: boomT, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
  const regT = canvasTex(256, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = livery === 'news' ? '#202020' : '#e8e8e4'; g.font = 'bold 40px Helvetica, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(L.reg, w / 2, h / 2); });
  regT.wrapS = regT.wrapT = THREE.ClampToEdgeWrapping;
  const regM = new THREE.MeshStandardMaterial({ map: regT, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
  for (const sx of [-1, 1]) {
    piece(list, boomM, new THREE.PlaneGeometry(1.7, 0.21).rotateY(sx * Math.PI / 2).rotateX(sx * 0.0), sx * 0.188, 1.63, -2.85);
    piece(list, regM, new THREE.PlaneGeometry(0.72, 0.18).rotateY(sx * Math.PI / 2), sx * 0.047, 2.18, -5.95);
  }
  // ---- lights: red (left) / green (right) on the stabiliser's ends, white on the tail, a red beacon on top, a strobe below
  const navR = new THREE.MeshStandardMaterial({ color: 0x601010, emissive: new THREE.Color(0xff2010), emissiveIntensity: 0.6, roughness: 0.2 });
  const navG = new THREE.MeshStandardMaterial({ color: 0x106020, emissive: new THREE.Color(0x20ff50), emissiveIntensity: 0.6, roughness: 0.2 });
  const beaconM = new THREE.MeshStandardMaterial({ color: 0x701010, emissive: new THREE.Color(0xff1a10), emissiveIntensity: 0, roughness: 0.2, transparent: true, opacity: 0.9 });
  const strobeM = new THREE.MeshStandardMaterial({ color: 0xdddddd, emissive: new THREE.Color(0xffffff), emissiveIntensity: 0, roughness: 0.2 });
  piece(list, navR, new THREE.SphereGeometry(0.045, 8, 6), 0.98, 1.68, -4.4); piece(list, navG, new THREE.SphereGeometry(0.045, 8, 6), -0.98, 1.68, -4.4);
  piece(list, strobeM, new THREE.SphereGeometry(0.04, 8, 6), 0, 1.72, -6.18);
  piece(list, beaconM, new THREE.CylinderGeometry(0.05, 0.06, 0.09, 10), 0, 2.33, -0.2);
  piece(list, beaconM, new THREE.CylinderGeometry(0.05, 0.06, 0.07, 10), 0, 0.68, -0.25);
  meshes(list, body, [paint, Hm.metal, K.under, Hm.seat]);
  // ---- the main rotor: hub, yoke, pitch links, two blades with tip stripes; the blur disc
  const rotor = new THREE.Group(); rotor.position.set(0, 2.78, -0.12); body.add(rotor);
  const rl = new Map();
  piece(rl, Hm.metal, new THREE.CylinderGeometry(0.11, 0.13, 0.2, 14), 0, 0, 0);
  piece(rl, Hm.metal, rb(0.95, 0.09, 0.2, 0.04), 0, 0.04, 0);
  piece(rl, Hm.dark, new THREE.CylinderGeometry(0.06, 0.06, 0.12, 10), 0, 0.16, 0);
  for (const sx of [-1, 1]) {
    piece(rl, Hm.blade, rb(4.7, 0.04, 0.33, 0.015), sx * 2.85, 0.03, 0, 0, 0, sx * -0.012);   // the blade (a little droop)
    piece(rl, Hm.tip, rb(0.3, 0.045, 0.335, 0.015), sx * 5.0, 0.0, 0, 0, 0, sx * -0.012);
    tube(rl, Hm.metal, V3(sx * 0.32, -0.12, 0.12), V3(sx * 0.42, 0.04, 0.12), 0.015);       // pitch links
  }
  meshes(rl, rotor, [Hm.blade]);
  const blades = rotor.children.slice();
  const disc = new THREE.Mesh(new THREE.CircleGeometry(5.15, 40).rotateX(-Math.PI / 2), Hm.disc.clone()); disc.position.y = 0.03; disc.renderOrder = 3; disc.visible = false; rotor.add(disc);
  // ---- the tail rotor (left side): two blades on the gearbox's shaft
  const tail = new THREE.Group(); tail.position.set(0.2, 1.98, -6.0); body.add(tail);
  const tl = new Map();
  piece(tl, Hm.metal, new THREE.CylinderGeometry(0.05, 0.05, 0.12, 10).rotateZ(Math.PI / 2), 0, 0, 0);
  for (const sy of [-1, 1]) { piece(tl, Hm.blade, rb(0.03, 0.7, 0.12, 0.01), 0.03, sy * 0.4, 0); piece(tl, Hm.tip, rb(0.032, 0.08, 0.122, 0.01), 0.03, sy * 0.72, 0); }
  meshes(tl, tail, []);
  const tailBlades = tail.children.slice();
  const tdisc = new THREE.Mesh(new THREE.CircleGeometry(0.8, 24).rotateY(Math.PI / 2), Hm.disc.clone()); tdisc.position.x = 0.04; tdisc.visible = false; tail.add(tdisc);
  // ---- the searchlight's beam (a soft cone, shown at night with the lamp on)
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 4.2, 26, 20, 1, true).translate(0, -13, 0), Hm.beam.clone()); beam.position.set(-0.42, 0.52, 1.3); beam.rotation.x = -0.55; beam.visible = false; beam.renderOrder = 4; body.add(beam);
  // seats and hands (local points): pilot on the right, a passenger on the left
  const at = (x, y, z, parent = body) => { const o = new THREE.Object3D(); o.position.set(x, y, z); parent.add(o); return o; };
  root.userData = {
    kind: 'heli', livery: L, body, rotor, blades, disc, tail, tailBlades, tdisc, beam, lensM, navR, navG, beaconM, strobeM, panelM: Hm.panel, paint,
    seats: [{ hip: at(-0.36, 1.12, 0.36), feet: [at(-0.45, 0.86, 1.14), at(-0.27, 0.86, 1.14)], hands: [at(-0.12, 1.0, 0.6), at(-0.36, 1.2, 0.76)] },     // [left hand on the collective, right on the cyclic]
            { hip: at(0.36, 1.12, 0.36), feet: [at(0.27, 0.86, 1.1), at(0.45, 0.86, 1.1)], hands: [at(0.5, 1.12, 0.62), at(0.22, 1.12, 0.62)] }],
    doors: [at(-1.25, 0, 0.35), at(1.25, 0, 0.35)],
    R: 5.15, hx: 1.05, hz: 1.95, boomZ: -6.1,
  };
  return root;
}

// ================================================================ [air] a motor boat: a 5.4 m open runabout with an outboard
// The hull is lofted from V-shaped sections (keel, chine, gunwale) bow to transom, painted in bands: red antifouling below
// the waterline, a navy boot stripe, white topsides. Foredeck, a curved windscreen, the helm console with its wheel and
// gauges, two bucket seats and a back bench, a stainless bow rail and cleats, the outboard on the transom with its
// propeller, the name on both bows. Local frame as the cars: +z the bow, +x the LEFT, y up from the keel.
const BM = {};
export function buildBoat(name = 'MARLIN', paint = 0xf0eee8) {
  const K = mats();
  if (!BM.red) {
    BM.red = new THREE.MeshStandardMaterial({ color: 0x8a2018, roughness: 0.8, side: THREE.DoubleSide }); detailPatch(BM.red, 'rough', { scale: 2 });
    BM.navy = new THREE.MeshStandardMaterial({ color: 0x1a2a4a, roughness: 0.35, side: THREE.DoubleSide });
    BM.deck = new THREE.MeshStandardMaterial({ color: 0xe6e2d6, roughness: 0.85 }); detailPatch(BM.deck, 'rough', { scale: 4, mid: 0.6 });
    BM.inner = new THREE.MeshStandardMaterial({ color: 0xd8d4c8, roughness: 0.7, side: THREE.DoubleSide });
    BM.teak = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.6 }); detailPatch(BM.teak, 'wood', { scale: 3 });
    BM.motor = new THREE.MeshStandardMaterial({ color: 0x1c1d20, roughness: 0.35, metalness: 0.4 });
    BM.prop = new THREE.MeshStandardMaterial({ color: 0x9aa0a6, roughness: 0.3, metalness: 0.9 });
    BM.vinyl = new THREE.MeshStandardMaterial({ color: 0xe8e2d4, roughness: 0.55 }); detailPatch(BM.vinyl, 'fabric', { scale: 2, pleat: true });
  }
  const top = new THREE.MeshStandardMaterial({ color: paint, roughness: 0.3, metalness: 0.05, side: THREE.DoubleSide }); detailPatch(top, 'paint', { scale: 2 });
  // sections: z → half-beam at the gunwale, at the chine; the keel's and the sheer's heights
  const ZB = 2.7, ZT = -2.7, NS = 22;
  const sec = z => {
    const f = (z - ZT) / (ZB - ZT), bow = Math.max(0, (f - 0.55) / 0.45);             // 0 at the transom … 1 at the stem
    const bg = 1.05 * (1 - bow ** 2.2) + 0.02, bc = 0.8 * (1 - bow ** 1.6) + 0.0;   // (the topsides flare out above the chine)
    const yk = 0.0 + 0.36 * bow ** 2.4, yc = 0.22 + 0.34 * bow ** 1.8, yg = 0.92 + 0.3 * bow ** 1.5;
    return { bg, bc, yk, yc, yg };
  };
  const zs = []; for (let i = 0; i <= NS; i++) zs.push(ZT + (ZB - ZT) * i / NS);
  // a band of the hull between two section lines (fa, fb: functions section → [x, y] for the right side, mirrored)
  const band = (mat, fa, fb, list) => {
    const pos = [], idx = [];
    for (const sx of [1, -1]) { const b0 = pos.length / 3; zs.forEach(z => { const S = sec(z); const a = fa(S), b = fb(S); pos.push(sx * a[0], a[1], z, sx * b[0], b[1], z); });
      for (let i = 0; i < zs.length - 1; i++) { const a = b0 + i * 2; if (sx > 0) idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); else idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getZ(i) / 2; uv[i * 2 + 1] = p.getY(i) / 2; } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    piece(list, mat, g);
  };
  const L = new Map();
  const side = (S, k) => [S.bc + (S.bg - S.bc) * k, S.yc + (S.yg - S.yc) * k];
  band(BM.red, S => [0, S.yk], S => [S.bc, S.yc], L);                                   // the bottom
  band(BM.red, S => side(S, 0), S => side(S, 0.16), L);                                 // up to the waterline
  band(BM.navy, S => side(S, 0.16), S => side(S, 0.27), L);                             // the boot stripe
  band(top, S => side(S, 0.27), S => side(S, 1), L);                                    // the topsides
  // the transom: a flat panel across the stern; a motor well notch is left to the outboard's bracket
  { const S = sec(ZT), sh = new THREE.Shape(); sh.moveTo(-S.bg, S.yg); sh.lineTo(-S.bc, S.yc); sh.lineTo(0, S.yk); sh.lineTo(S.bc, S.yc); sh.lineTo(S.bg, S.yg); sh.lineTo(0.3, S.yg); sh.lineTo(0.3, S.yg - 0.22); sh.lineTo(-0.3, S.yg - 0.22); sh.lineTo(-0.3, S.yg); sh.closePath();
    piece(L, top, new THREE.ShapeGeometry(sh), 0, 0, ZT); }
  // the cockpit floor, the inner liner, the foredeck, the gunwale caps
  piece(L, BM.deck, new THREE.BoxGeometry(1.7, 0.04, 3.9), 0, 0.38, -0.7);
  const zd = 1.05;   // where the foredeck starts
  { const pos = [], idx = []; const n0 = zs.findIndex(z => z >= zd); for (let i = n0; i < zs.length; i++) { const S = sec(zs[i]); pos.push(S.bg - 0.02, S.yg - 0.01, zs[i], -(S.bg - 0.02), S.yg - 0.01, zs[i]); } for (let i = 0; i < zs.length - n0 - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); if (g.attributes.normal.getY(0) < 0) { const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } g.computeVertexNormals(); }
    const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getX(i); uv[i * 2 + 1] = p.getZ(i); } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); piece(L, BM.deck, g); }
  for (const sx of [-1, 1]) {   // gunwale caps (teak) bow to stern, an inner liner panel down to the floor
    const pts = zs.map(z => { const S = sec(z); return V3(sx * (S.bg - 0.03), S.yg + 0.02, z); });
    piece(L, BM.teak, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.035, 6, false));
    const ip = [], ii = []; zs.forEach((z, i) => { if (z > zd + 0.1) return; const S = sec(z); ip.push(sx * (S.bg - 0.08), S.yg, z, sx * (S.bg - 0.12), 0.4, z); }); for (let i = 0; i < ip.length / 6 - 1; i++) { const a = i * 2; ii.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ip, 3)); g.setIndex(ii); g.computeVertexNormals(); const p = g.attributes.position, uv = new Float32Array(p.count * 2); for (let i = 0; i < p.count; i++) { uv[i * 2] = p.getZ(i); uv[i * 2 + 1] = p.getY(i); } g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); piece(L, BM.inner, g);
  }
  // the windscreen: a curved tinted pane in an aluminium frame, across the cockpit at the foredeck's edge
  { const S = sec(zd), w = S.bg - 0.06, pts = []; for (let k = 0; k <= 12; k++) { const a = -1 + 2 * k / 12; pts.push(V3(a * w, S.yg, zd + 0.22 * (1 - a * a) - 0.05)); }
    const pos = [], idx = []; pts.forEach(p => { pos.push(p.x, p.y, p.z, p.x * 0.96, p.y + 0.38, p.z - 0.16); }); for (let i = 0; i < pts.length - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); piece(L, K.glass, g);
    piece(L, K.chrome, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V3(p.x * 0.96, p.y + 0.38, p.z - 0.16))), 24, 0.014, 5, false)); }
  // the helm console (right side), its wheel, gauges, the throttle; the passenger's console (left)
  for (const sx of [-1, 1]) piece(L, top, rb(0.52, 0.62, 0.5, 0.06), sx * 0.48, 0.68, 0.58);
  piece(L, K.trim, rb(0.46, 0.04, 0.3, 0.02), -0.48, 1.0, 0.62, -0.35);
  const gauge = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3, map: canvasTex(64, 64, (g, w, h) => { g.fillStyle = '#111'; g.beginPath(); g.arc(32, 32, 30, 0, 7); g.fill(); g.strokeStyle = '#ddd'; g.lineWidth = 2; for (let i = 0; i < 9; i++) { const a = 2.4 + i * 0.58; g.beginPath(); g.moveTo(32 + Math.cos(a) * 24, 32 + Math.sin(a) * 24); g.lineTo(32 + Math.cos(a) * 29, 32 + Math.sin(a) * 29); g.stroke(); } g.strokeStyle = '#f84'; g.beginPath(); g.moveTo(32, 32); g.lineTo(14, 22); g.stroke(); }) });
  for (const gx of [-0.6, -0.4]) piece(L, gauge, new THREE.CircleGeometry(0.06, 16).rotateX(-0.35), gx, 1.03, 0.6);
  piece(L, K.chrome, new THREE.CylinderGeometry(0.02, 0.02, 0.22, 8).rotateX(0.6), -0.2, 1.02, 0.5);   // the throttle lever
  piece(L, K.trim, rb(0.06, 0.06, 0.08, 0.02), -0.2, 1.12, 0.44);
  for (const sx of [-1, 1]) { const x = sx * 0.48; piece(L, BM.vinyl, rb(0.48, 0.12, 0.46, 0.05), x, 0.72, -0.05); piece(L, BM.vinyl, rb(0.48, 0.48, 0.1, 0.05), x, 0.98, -0.3, -0.12); piece(L, K.trim, new THREE.CylinderGeometry(0.05, 0.08, 0.3, 10), x, 0.52, -0.05); }
  piece(L, BM.vinyl, rb(1.7, 0.14, 0.5, 0.05), 0, 0.68, -2.05); piece(L, BM.vinyl, rb(1.7, 0.36, 0.1, 0.05), 0, 0.86, -2.4, 0.15);   // the back bench
  // bow rail and cleats, the stern light pole, the name on the bows
  for (const sx of [-1, 1]) { const pts = [1.5, 1.9, 2.3, 2.6].map(z => { const S = sec(z); return V3(sx * (S.bg - 0.06) * (z > 2.55 ? 0.3 : 1), S.yg + 0.3, z); }); piece(L, K.chrome, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.014, 5, false)); for (const p of pts.slice(0, 3)) tube(L, K.chrome, V3(p.x, p.y - 0.3, p.z), p, 0.012, 5); }
  for (const [x, z] of [[0, 2.55], [0.7, -2.4], [-0.7, -2.4]]) { const S = sec(z); piece(L, K.chrome, rb(0.18, 0.04, 0.05, 0.015), x, S.yg + 0.05, z); }
  tube(L, K.chrome, V3(0.75, 0.98, -2.5), V3(0.75, 1.9, -2.5), 0.015); piece(L, K.white, new THREE.SphereGeometry(0.04, 8, 6), 0.75, 1.92, -2.5);
  const nameT = canvasTex(256, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.fillStyle = '#1a2a4a'; g.font = 'italic bold 40px Georgia'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, w / 2, h / 2, w - 8); });
  nameT.wrapS = nameT.wrapT = THREE.ClampToEdgeWrapping;
  const nameM = new THREE.MeshStandardMaterial({ map: nameT, transparent: true, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false });
  for (const sx of [-1, 1]) { const z = 1.55, S = sec(z), S2 = sec(z + 0.1), yaw = Math.atan2(S2.bg - S.bg, 0.1); const pl = new THREE.PlaneGeometry(0.9, 0.22).rotateY(sx > 0 ? Math.PI / 2 - yaw : -Math.PI / 2 + yaw); piece(L, nameM, pl, sx * (side(S, 0.62)[0] + 0.012), side(S, 0.62)[1], z); }
  // ---- the outboard: bracket, cowling, the leg down past the keel, the skeg; the propeller spins
  const root = new THREE.Group(), hull = new THREE.Group(); root.add(hull);
  meshes(L, hull, [top, BM.red, BM.deck]);
  const motor = new THREE.Group(); motor.position.set(0, 0.86, ZT - 0.18); hull.add(motor);
  const ml = new Map();
  piece(ml, BM.motor, rb(0.42, 0.5, 0.56, 0.12), 0, 0.28, -0.12);
  piece(ml, K.white, rb(0.44, 0.04, 0.58, 0.02), 0, 0.12, -0.12);
  piece(ml, BM.motor, rb(0.16, 0.95, 0.22, 0.05), 0, -0.4, -0.08);
  piece(ml, BM.motor, rb(0.2, 0.14, 0.42, 0.06), 0, -0.86, -0.02);
  piece(ml, BM.motor, rb(0.04, 0.22, 0.24, 0.01), 0, -1.0, -0.06);
  piece(ml, K.chrome, rb(0.3, 0.2, 0.08, 0.02), 0, 0.0, 0.14);
  meshes(ml, motor, [BM.motor]);
  const prop = new THREE.Group(); prop.position.set(0, -0.86, -0.27); motor.add(prop);
  { const pl = new Map(); piece(pl, BM.prop, new THREE.CylinderGeometry(0.035, 0.05, 0.12, 8).rotateX(Math.PI / 2)); for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; piece(pl, BM.prop, rb(0.03, 0.16, 0.09, 0.02), Math.sin(a) * 0.09, Math.cos(a) * 0.09, 0, 0.35, 0, -a); } meshes(pl, prop, []); }
  const at = (x, y, z) => { const o = new THREE.Object3D(); o.position.set(x, y, z); hull.add(o); return o; };
  root.userData = {
    kind: 'boat', hull, motor, prop,
    seats: [{ hip: at(-0.48, 0.82, -0.02), feet: [at(-0.56, 0.42, 0.42), at(-0.4, 0.42, 0.42)], hands: [at(-0.6, 1.1, 0.46), at(-0.36, 1.1, 0.46)], wheel: true },
            { hip: at(0.48, 0.82, -0.02), feet: [at(0.4, 0.42, 0.4), at(0.56, 0.42, 0.4)], hands: [at(0.62, 0.86, 0.12), at(0.34, 0.86, 0.12)] }],
    wheelAt: V3(-0.48, 1.08, 0.5), L: ZB - ZT, hx: 1.05, hz: 2.7, draft: 0.3, stern: ZT,
  };
  // the steering wheel: a rim, three spokes, the hub (turns with the helm)
  const wheel = new THREE.Group(); wheel.position.copy(root.userData.wheelAt); wheel.rotation.x = -0.75; hull.add(wheel);
  { const wl2 = new Map(); piece(wl2, K.trim, new THREE.TorusGeometry(0.17, 0.016, 6, 24)); for (let k = 0; k < 3; k++) { const a = k / 3 * Math.PI * 2; piece(wl2, K.chrome, rb(0.012, 0.16, 0.012, 0.004), Math.sin(a) * 0.08, Math.cos(a) * 0.08, 0, 0, 0, -a); } piece(wl2, K.chrome, new THREE.CylinderGeometry(0.03, 0.03, 0.04, 10).rotateX(Math.PI / 2)); meshes(wl2, wheel, []); }
  root.userData.wheel = wheel;
  return root;
}
