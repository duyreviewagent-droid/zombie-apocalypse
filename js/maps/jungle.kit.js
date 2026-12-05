// Zombie_Apocalypse — JUNGLE CAVE: the building kit.
// The jungle's own canvas textures (mossy temple stone, wet cave rock, canvas tents, palm thatch, big tropical
// leaves, fern fronds, palm fronds, hanging vines, falling water) and its own shapes (giant rainforest trees with
// buttress roots and vines, ferns, palms, stalactites, glowing mineral crystals, bats, a river boat).
// Everything is made once and shared: the map instances / merges it through the world kit K (see kit.js).
import * as THREE from 'three';
import { tier } from '../tex.js';   // (phones / tablets: no normal maps)
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const lerp = (a, b, t) => a + (b - a) * t;
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// smooth value noise (for the terrain and the shapes)
const hh = (x, z) => { const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return s - Math.floor(s); };
export function vnoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz, ux = fx * fx * (3 - 2 * fx), uz = fz * fz * (3 - 2 * fz);
  return lerp(lerp(hh(ix, iz), hh(ix + 1, iz), ux), lerp(hh(ix, iz + 1), hh(ix + 1, iz + 1), ux), uz);
}
export const fbm = (x, z) => vnoise(x, z) * 0.55 + vnoise(x * 2.1 + 7, z * 2.1 - 3) * 0.3 + vnoise(x * 4.3 - 2, z * 4.3 + 9) * 0.15;

// ---------------------------------------------------------------- canvas textures
function canvas(w, h, fn, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; fn(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
const rgba = (c, k = 1, a = 1) => `rgba(${clamp(c[0] * k, 0, 255) | 0},${clamp(c[1] * k, 0, 255) | 0},${clamp(c[2] * k, 0, 255) | 0},${a})`;
function blot(g, w, h, n, col, r0, r1, r) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = r0 + r() * (r1 - r0), gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr;
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { g.save(); g.translate(ox, oy); g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); g.restore(); }
  }
}
// a height canvas → a normal map (sobel), for relief on stone and rock
function normalFrom(src, strength = 2) {
  const w = src.width, h = src.height, d = src.getContext('2d').getImageData(0, 0, w, h).data;
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d'), out = g.createImageData(w, h);
  const L = (x, y) => d[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (L(x + 1, y) - L(x - 1, y)) * strength, dy = (L(x, y + 1) - L(x, y - 1)) * strength, n = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    out.data[i] = (-dx / n * 0.5 + 0.5) * 255; out.data[i + 1] = (dy / n * 0.5 + 0.5) * 255; out.data[i + 2] = (1 / n * 0.5 + 0.5) * 255; out.data[i + 3] = 255;
  }
  g.putImageData(out, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
// ancient temple stone: big ashlar blocks, chipped corners, dark joints, moss in the joints and on the tops
function stoneTex(seed, moss = 1) {
  const r = rng(seed), W = 512, H = 512;
  const hc = document.createElement('canvas'); hc.width = W; hc.height = H; const hg = hc.getContext('2d');
  hg.fillStyle = '#808080'; hg.fillRect(0, 0, W, H);
  const map = canvas(W, H, (g) => {
    g.fillStyle = '#8a8676'; g.fillRect(0, 0, W, H);
    const rows = 4;
    for (let j = 0; j < rows; j++) {
      const y0 = j * H / rows; let x = -r() * 80;
      while (x < W) {
        const bw = 90 + r() * 110, v = 0.82 + r() * 0.3;
        g.fillStyle = rgba([132, 126, 106], v); g.fillRect(x + 3, y0 + 3, bw - 6, H / rows - 6);
        hg.fillStyle = `rgb(${150 + r() * 40 | 0},0,0)`; hg.fillRect(x + 3, y0 + 3, bw - 6, H / rows - 6);
        for (let k = 0; k < 40; k++) { g.fillStyle = rgba([60, 58, 48], 1, r() * 0.25); g.fillRect(x + r() * bw, y0 + r() * H / rows, 2 + r() * 10, 1 + r() * 3); }
        x += bw;
      }
      g.fillStyle = 'rgba(30,30,24,0.9)'; g.fillRect(0, y0, W, 3);
    }
    blot(g, W, H, 50, 'rgba(40,40,30,0.25)', 10, 50, r);
    blot(g, W, H, Math.round(70 * moss), 'rgba(60,92,34,0.55)', 6, 34, r);
    blot(g, W, H, Math.round(40 * moss), 'rgba(90,120,50,0.45)', 3, 14, r);
    for (let k = 0; k < 3000; k++) { g.fillStyle = r() < 0.5 ? 'rgba(30,28,20,0.18)' : 'rgba(200,196,170,0.12)'; g.fillRect(r() * W, r() * H, 1.5, 1.5); }
    // drip streaks
    for (let k = 0; k < 40; k++) { const x = r() * W, y = r() * H; const gr = g.createLinearGradient(0, y, 0, y + 80); gr.addColorStop(0, 'rgba(30,34,22,0.35)'); gr.addColorStop(1, 'rgba(30,34,22,0)'); g.fillStyle = gr; g.fillRect(x, y, 2 + r() * 5, 80); }
  });
  for (let k = 0; k < 4000; k++) { hg.fillStyle = `rgba(${r() < 0.5 ? 0 : 255},0,0,0.1)`; hg.fillRect(r() * W, r() * H, 2, 2); }
  return { map, ...(tier() ? {} : { normalMap: normalFrom(hc, 3), normalScale: new THREE.Vector2(1.2, 1.2) }) };
}
/* [design] the temple's tier faces (a 3.2 m tile = two 1.6 m tiers): per tier a course of big weathered ashlar, a carved
   frieze of glyph panels (spirals, step-frets, a staring face) in deep relief, a projecting moulding at the top; moss
   creeping down from every ledge, black rain streaks, chipped arrises */
function templeTex(seed) {
  const r = rng(seed), W = 1024, H = 1024, BH = H / 2, PX = W / 3.2;   // (PX: pixels a metre)
  const hc = document.createElement('canvas'); hc.width = W; hc.height = H; const hg = hc.getContext('2d'); hg.fillStyle = '#404040'; hg.fillRect(0, 0, W, H);
  const map = canvas(W, H, (g) => {
    g.fillStyle = '#5a5848'; g.fillRect(0, 0, W, H);
    for (let b = 0; b < 2; b++) {
      const y0 = b * BH;   // canvas y grows down: the moulding at y0 (the tier's top), the base course at the bottom
      const yMould = y0, hMould = 0.2 * PX, yFr = y0 + hMould, hFr = 0.42 * PX, yAsh = yFr + hFr, hAsh = BH - hMould - hFr;
      // the ashlar: two courses of long blocks
      for (let c = 0; c < 2; c++) { const cy = yAsh + c * hAsh / 2; let x = -r() * 120;
        while (x < W) { const bw = 0.9 * PX + r() * 0.9 * PX, v = 0.8 + r() * 0.28; g.fillStyle = rgba([136, 132, 112], v); g.fillRect(x + 4, cy + 4, bw - 8, hAsh / 2 - 8);
          hg.fillStyle = `rgb(${150 + r() * 40 | 0},0,0)`; hg.fillRect(x + 4, cy + 4, bw - 8, hAsh / 2 - 8);
          for (let k = 0; k < 3; k++) { g.fillStyle = 'rgba(48,44,34,0.45)'; const cx = x + (r() < 0.5 ? 4 : bw - 16), yy = cy + (r() < 0.5 ? 4 : hAsh / 2 - 16); g.fillRect(cx, yy, 6 + r() * 10, 6 + r() * 10); }   // chipped corners
          x += bw; } }
      // the frieze: glyph panels in relief
      g.fillStyle = rgba([112, 108, 90], 1); g.fillRect(0, yFr, W, hFr); hg.fillStyle = '#707070'; hg.fillRect(0, yFr, W, hFr);
      const np = 6, pw = W / np;
      for (let i = 0; i < np; i++) {
        const px = i * pw + 6, pyy = yFr + 6, ph = hFr - 12, w2 = pw - 12, cx = px + w2 / 2, cy = pyy + ph / 2, kind = (i + b) % 3;
        g.fillStyle = rgba([142, 138, 116], 0.95 + r() * 0.1); g.fillRect(px, pyy, w2, ph); hg.fillStyle = '#c0c0c0'; hg.fillRect(px, pyy, w2, ph);
        g.strokeStyle = 'rgba(40,38,28,0.85)'; hg.strokeStyle = '#303030'; g.lineWidth = hg.lineWidth = 7; g.lineCap = hg.lineCap = 'round';
        const both = f => { f(g); f(hg); };
        if (kind === 0) both(c => { c.beginPath(); for (let t = 0; t < 14; t += 0.12) { const rr = 4 + t * 3.1, a = t; const X = cx + Math.cos(a) * rr, Y = cy + Math.sin(a) * rr * 0.9; t ? c.lineTo(X, Y) : c.moveTo(X, Y); } c.stroke(); });   // a spiral
        else if (kind === 1) both(c => { c.beginPath(); const s2 = ph / 5; let X = px + 12, Y = pyy + ph - 12; c.moveTo(X, Y); for (let k = 0; k < 4; k++) { Y -= s2; c.lineTo(X, Y); X += s2 * 1.2; c.lineTo(X, Y); } for (let k = 0; k < 4; k++) { Y += s2; c.lineTo(X, Y); X += s2 * 1.2; c.lineTo(X, Y); } c.stroke(); });   // a step fret
        else both(c => { c.strokeRect(cx - w2 * 0.3, cy - ph * 0.36, w2 * 0.6, ph * 0.72); c.beginPath(); c.arc(cx - w2 * 0.13, cy - ph * 0.08, ph * 0.09, 0, 7); c.arc(cx + w2 * 0.13 + ph * 0.09, cy - ph * 0.08, ph * 0.09, 0, 7); c.stroke(); c.beginPath(); c.moveTo(cx - w2 * 0.15, cy + ph * 0.2); c.lineTo(cx + w2 * 0.15, cy + ph * 0.2); c.stroke(); });   // a staring face
        if (r() < 0.3) { g.fillStyle = 'rgba(60,56,44,0.8)'; g.beginPath(); g.ellipse(px + r() * w2, pyy + r() * ph, 10 + r() * 22, 8 + r() * 14, r() * 3, 0, 7); g.fill(); hg.fillStyle = '#202020'; hg.beginPath(); hg.ellipse(px + r() * w2, pyy + r() * ph, 8, 6, 0, 0, 7); hg.fill(); }   // a broken-off piece
      }
      // the moulding: a lit top, a dark shadow under
      const gm = g.createLinearGradient(0, yMould, 0, yMould + hMould); gm.addColorStop(0, rgba([176, 170, 146], 1)); gm.addColorStop(0.6, rgba([130, 126, 106], 1)); gm.addColorStop(1, 'rgba(30,28,20,1)'); g.fillStyle = gm; g.fillRect(0, yMould, W, hMould);
      const gh = hg.createLinearGradient(0, yMould, 0, yMould + hMould); gh.addColorStop(0, '#f0f0f0'); gh.addColorStop(1, '#202020'); hg.fillStyle = gh; hg.fillRect(0, yMould, W, hMould);
      // moss: hanging from the moulding in tongues, and in the joints
      for (let k = 0; k < 26; k++) { const x = r() * W, len = 20 + r() * 120, wd = 10 + r() * 30; const gr = g.createLinearGradient(0, yMould + hMould, 0, yMould + hMould + len); gr.addColorStop(0, 'rgba(66,96,34,0.85)'); gr.addColorStop(1, 'rgba(66,96,34,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, yMould + hMould, wd, len, 0, 0, Math.PI); g.fill(); }
      g.fillStyle = 'rgba(70,100,36,0.8)'; for (let k = 0; k < 40; k++) g.fillRect(r() * W, yMould - 2, 8 + r() * 40, 5 + r() * 6);
    }
    for (let k = 0; k < 50; k++) { const x = r() * W, y = r() * H, gr = g.createLinearGradient(0, y, 0, y + 140); gr.addColorStop(0, 'rgba(24,26,18,0.35)'); gr.addColorStop(1, 'rgba(24,26,18,0)'); g.fillStyle = gr; g.fillRect(x, y, 3 + r() * 7, 140); }   // rain streaks
    blot(g, W, H, 60, 'rgba(60,92,34,0.45)', 6, 36, r);
    for (let k = 0; k < 9000; k++) { g.fillStyle = r() < 0.5 ? 'rgba(30,28,20,0.18)' : 'rgba(210,206,180,0.12)'; g.fillRect(r() * W, r() * H, 1.5, 1.5); }
  });
  return { map, ...(tier() ? {} : { normalMap: normalFrom(hc, 4), normalScale: new THREE.Vector2(1.4, 1.4) }) };
}
// cave rock: dark, wet, layered strata, mineral streaks
function caveRockTex(seed) {
  const r = rng(seed), W = 512, H = 512;
  const hc = document.createElement('canvas'); hc.width = W; hc.height = H; const hg = hc.getContext('2d');
  hg.fillStyle = '#777'; hg.fillRect(0, 0, W, H);
  blot(hg, W, H, 160, 'rgba(255,255,255,0.2)', 8, 50, r); blot(hg, W, H, 160, 'rgba(0,0,0,0.25)', 8, 40, r);
  const map = canvas(W, H, (g) => {
    g.fillStyle = '#4c4840'; g.fillRect(0, 0, W, H);
    blot(g, W, H, 90, 'rgba(90,84,72,0.5)', 20, 80, r); blot(g, W, H, 90, 'rgba(24,22,20,0.5)', 10, 60, r);
    for (let k = 0; k < 24; k++) { const y = r() * H; g.strokeStyle = `rgba(${r() < 0.5 ? '30,28,24' : '120,110,96'},${0.3 + r() * 0.3})`; g.lineWidth = 1 + r() * 4; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= W; x += 32) g.lineTo(x, y + Math.sin(x * 0.02 + k) * 6 + (r() - 0.5) * 4); g.stroke(); hg.strokeStyle = 'rgba(0,0,0,0.5)'; hg.lineWidth = 2; hg.beginPath(); hg.moveTo(0, y); hg.lineTo(W, y + (r() - 0.5) * 8); hg.stroke(); }
    for (let k = 0; k < 30; k++) { const x = r() * W, y = r() * H; const gr = g.createLinearGradient(0, y, 0, y + 120); gr.addColorStop(0, 'rgba(160,150,120,0.3)'); gr.addColorStop(1, 'rgba(160,150,120,0)'); g.fillStyle = gr; g.fillRect(x, y, 3 + r() * 6, 120); }
    for (let k = 0; k < 5000; k++) { g.fillStyle = r() < 0.5 ? 'rgba(10,10,8,0.25)' : 'rgba(150,140,120,0.15)'; g.fillRect(r() * W, r() * H, 1.5, 1.5); }
  });
  // [realism] seeping water: glossy wet runs down the rock and damp patches (a roughness map: dark = wet sheen)
  const rough = tier() ? null : canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, w, h);
    blot(g, w, h, 40, 'rgba(60,60,60,0.55)', 8, 34, r);
    for (let k = 0; k < 46; k++) { const x = r() * w, y = r() * h, L = 40 + r() * 140, gr = g.createLinearGradient(0, y, 0, y + L); gr.addColorStop(0, 'rgba(40,40,40,0.9)'); gr.addColorStop(1, 'rgba(40,40,40,0)'); g.fillStyle = gr; g.fillRect(x, y, 1.5 + r() * 4, L); if (y + L > h) g.fillRect(x, y - h, 1.5 + r() * 4, L); }
  }, false);
  return { map, ...(tier() ? {} : { normalMap: normalFrom(hc, 4), normalScale: new THREE.Vector2(1.5, 1.5), roughnessMap: rough }) };
}
// [realism] rainforest bark: the plain bark under a damp skin of moss cushions, pale lichen rosettes and dark runs
// where the rain streams down the trunk (drawn over the world's bark canvas; its relief normal map is kept)
function mossyBark(src, seed) {
  const r = rng(seed), img = src.image, W = img.width || 512, H = img.height || 1024;
  return canvas(W, H, (g) => {
    g.drawImage(img, 0, 0, W, H);
    g.fillStyle = 'rgba(34,44,26,0.22)'; g.fillRect(0, 0, W, H);
    blot(g, W, H, 46, 'rgba(38,62,20,0.55)', 26, 80, r);
    blot(g, W, H, 110, 'rgba(70,98,32,0.5)', 6, 26, r);
    for (let k = 0; k < 5000; k++) { const v = r(); g.fillStyle = `rgba(${60 + v * 50 | 0},${88 + v * 60 | 0},${26 + v * 22 | 0},${0.12 + r() * 0.25})`; g.fillRect(r() * W, r() * H, 1 + r() * 2, 1 + r() * 2); }
    blot(g, W, H, 26, 'rgba(176,182,156,0.4)', 5, 18, r);
    for (let k = 0; k < 60; k++) { const x = r() * W, y = r() * H, L = 120 + r() * 360, gr = g.createLinearGradient(0, y, 0, y + L); gr.addColorStop(0, 'rgba(14,16,10,0.4)'); gr.addColorStop(1, 'rgba(14,16,10,0)'); g.fillStyle = gr; g.fillRect(x, y, 2 + r() * 7, L); if (y + L > H) g.fillRect(x, y - H, 2 + r() * 7, L); }
  });
}
// [realism] the glow under the cave lake: brighter in the deep middle, dark at the shallow rim, mottled like
// light through water (an emissive map on the lake's disc; uv 0.5,0.5 = the middle)
function lakeGlowTex() {
  const r = rng(97);
  /* [wave3] a soft caustic network (two noise fields' ridges, like light through rippled water) under a radial
     falloff — the old texture drew 220 cartoon ellipses that printed as a tiled cell pattern */
  void r;
  return canvas(256, 256, (g, w, h) => {
    const img = g.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const u = x / w - 0.5, v = y / h - 0.5, d = Math.hypot(u, v) * 2, fall = clamp(1 - Math.pow(d, 2.2), 0, 1);
      const n1 = fbm(x / 26 + 3.1, y / 26 - 1.7), n2 = fbm(x / 19 - 5.3, y / 19 + 8.2), c1 = 1 - Math.abs(n1 - 0.5) * 7, c2 = 1 - Math.abs(n2 - 0.5) * 7;
      const ca = Math.max(0, c1) ** 3 * 0.55 + Math.max(0, c2) ** 3 * 0.4, k = clamp(fall * (0.26 + ca * 0.8), 0, 1) * 255, i = (y * w + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = k; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  });
}
// [realism] a rain puddle on a mud path (alpha: an irregular pool with a soft wet rim)
function puddleTex() {
  const r = rng(131), N = 128;
  return canvas(N, N, (g) => {
    const img = g.createImageData(N, N), o = r() * 50;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const dx = x / N - 0.5, dy = y / N - 0.5, d = Math.hypot(dx, dy) * 2, n = fbm(x / 22 + o, y / 22 - o) * 0.7 + fbm(x / 7 + 3, y / 7 + o) * 0.3;
      const k = clamp((0.62 + (n - 0.5) * 0.9 - d) * 9, 0, 1), i = (y * N + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = k * 255; img.data[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
  }, false);
}
// [realism] drifting mist (alpha wisps that tile): long soft streaks across u, scrolled by the map
function mistTex() {
  const r = rng(151), N = 256;
  return canvas(N, N, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
    for (let k = 0; k < 70; k++) { const x = r() * N, y = r() * N, rx = 30 + r() * 80, ry = 8 + r() * 22; for (const ox of [-N, 0, N]) for (const oy of [-N, 0, N]) { g.save(); g.translate(x + ox, y + oy); g.scale(1, ry / rx); const gr = g.createRadialGradient(0, 0, 0, 0, 0, rx); gr.addColorStop(0, `rgba(255,255,255,${0.12 + r() * 0.18})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, 7); g.fill(); g.restore(); } }
  }, false);
}
// [realism] a tiny painted surroundings cube for things that must NOT mirror the open sky (three ignores a
// material's envMapIntensity when it falls back to scene.environment): the river under the canopy mirrors dark
// green walls of forest with a little sky overhead; the cave's rock and its lake only the dark
function envCube(top, upper, lower, bottom) {
  const face = (a, b) => { const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'), gr = g.createLinearGradient(0, 0, 0, 16); gr.addColorStop(0, a); gr.addColorStop(1, b); g.fillStyle = gr; g.fillRect(0, 0, 16, 16); return c; };
  const sd = () => face(upper, lower), t = new THREE.CubeTexture([sd(), sd(), face(top, top), face(bottom, bottom), sd(), sd()]);
  t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
// tent canvas: woven khaki, stains, seams
function tentTex(col, seed) {
  const r = rng(seed);
  return canvas(256, 256, (g, w, h) => {
    g.fillStyle = rgba(col); g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) { g.fillStyle = rgba(col, 0.92, 0.35); g.fillRect(0, y, w, 1); }
    for (let x = 0; x < w; x += 2) { g.fillStyle = rgba(col, 1.06, 0.2); g.fillRect(x, 0, 1, h); }
    blot(g, w, h, 18, 'rgba(60,50,30,0.25)', 10, 40, r); blot(g, w, h, 8, 'rgba(40,60,30,0.2)', 20, 60, r);
    g.fillStyle = rgba(col, 0.7, 0.8); g.fillRect(0, 126, w, 3); g.fillRect(126, 0, 3, h);
    for (let x = 4; x < w; x += 8) { g.fillStyle = rgba(col, 0.6, 0.6); g.fillRect(x, 127, 3, 1); }
    // [realism] weather: sun-faded patches, tide-marks of old rain, black mildew specks, and mud splashed up the
    // bottom (v 0 = the ground edge of the walls / the eaves: the bottom of the canvas)
    blot(g, w, h, 6, rgba(col, 1.35, 0.18), 30, 70, r);
    for (let k = 0; k < 10; k++) { const x = r() * w, y = r() * h, rad = 10 + r() * 24; g.strokeStyle = 'rgba(70,58,36,0.22)'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(x, y, rad, rad * 0.7, r() * 3, 0, 7); g.stroke(); }
    for (let k = 0; k < 700; k++) { g.fillStyle = `rgba(24,26,18,${0.1 + r() * 0.3})`; g.fillRect(r() * w, h - Math.pow(r(), 2.5) * h * 0.5, 1 + r() * 1.5, 1 + r() * 1.5); }
    { const gr = g.createLinearGradient(0, h, 0, h - 46); gr.addColorStop(0, 'rgba(66,48,28,0.75)'); gr.addColorStop(0.4, 'rgba(66,48,28,0.3)'); gr.addColorStop(1, 'rgba(66,48,28,0)'); g.fillStyle = gr; g.fillRect(0, h - 46, w, 46); }
    for (let k = 0; k < 160; k++) { g.fillStyle = `rgba(70,52,30,${0.2 + r() * 0.4})`; g.beginPath(); g.arc(r() * w, h - Math.pow(r(), 2) * 60, 0.8 + r() * 2.5, 0, 7); g.fill(); }
    // [fix100] rain drips running down from the seams, rusty grommet stains and dried mud smears
    for (let k = 0; k < 26; k++) { const x = r() * w, y0 = r() < 0.5 ? 129 : r() * h * 0.5, L = 20 + r() * 70, gr = g.createLinearGradient(0, y0, 0, y0 + L); gr.addColorStop(0, 'rgba(58,46,28,0.3)'); gr.addColorStop(1, 'rgba(58,46,28,0)'); g.fillStyle = gr; g.fillRect(x, y0, 1 + r() * 2.5, L); }
    for (let x = 16; x < w; x += 32) { const gr = g.createLinearGradient(0, 132, 0, 172); gr.addColorStop(0, 'rgba(120,64,24,0.45)'); gr.addColorStop(1, 'rgba(120,64,24,0)'); g.fillStyle = gr; g.fillRect(x - 1, 132, 3, 40); g.fillStyle = 'rgba(40,36,30,0.8)'; g.beginPath(); g.arc(x, 131, 2.2, 0, 7); g.fill(); }
    for (let k = 0; k < 7; k++) { g.save(); g.translate(r() * w, h - 20 - r() * 70); g.rotate(r() * 3); g.fillStyle = `rgba(78,58,34,${0.2 + r() * 0.25})`; g.beginPath(); g.ellipse(0, 0, 8 + r() * 16, 3 + r() * 5, 0, 0, 7); g.fill(); g.restore(); }
  });
}
// palm thatch: overlapping layers of dry fronds
function thatchTex(seed) {
  const r = rng(seed);
  return canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#6a5634'; g.fillRect(0, 0, w, h);
    for (let row = 0; row < 8; row++) {
      const y0 = row * 32;
      for (let k = 0; k < 260; k++) { const x = r() * w, v = 0.7 + r() * 0.6; g.strokeStyle = rgba([150, 124, 76], v, 0.8); g.lineWidth = 1 + r() * 1.5; g.beginPath(); g.moveTo(x, y0); g.lineTo(x + (r() - 0.5) * 6, y0 + 30 + r() * 8); g.stroke(); }
      const gr = g.createLinearGradient(0, y0, 0, y0 + 34); gr.addColorStop(0, 'rgba(30,22,10,0.5)'); gr.addColorStop(0.25, 'rgba(30,22,10,0)'); g.fillStyle = gr; g.fillRect(0, y0, w, 34);
    }
  });
}
// bamboo / pole wood with nodes
function poleTex(seed) {
  const r = rng(seed);
  return canvas(64, 256, (g, w, h) => {
    g.fillStyle = '#8a7246'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 40; k++) { g.fillStyle = rgba([120, 96, 56], 0.7 + r() * 0.5, 0.5); g.fillRect(r() * w, 0, 1 + r() * 2, h); }
    for (let y = 20; y < h; y += 60 + r() * 20) { g.fillStyle = 'rgba(50,38,20,0.8)'; g.fillRect(0, y, w, 4); g.fillStyle = 'rgba(200,180,130,0.4)'; g.fillRect(0, y + 4, w, 2); }
  });
}
// rope: twisted fibre
function ropeTex() {
  return canvas(64, 64, (g, w, h) => {
    g.fillStyle = '#9a8458'; g.fillRect(0, 0, w, h);
    for (let k = -64; k < 128; k += 8) { g.strokeStyle = 'rgba(70,56,30,0.7)'; g.lineWidth = 3; g.beginPath(); g.moveTo(k, 0); g.lineTo(k + 40, h); g.stroke(); g.strokeStyle = 'rgba(200,180,130,0.4)'; g.lineWidth = 1; g.beginPath(); g.moveTo(k + 3, 0); g.lineTo(k + 43, h); g.stroke(); }
  });
}
// a big glossy tropical leaf cluster (alpha): banana / philodendron / monstera shapes on transparent
function bigLeafTex(seed) {
  const r = rng(seed);
  return canvas(512, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let k = 0; k < 46; k++) {
      const x = r() * w, y = r() * h, a = r() * 6.28, L = 40 + r() * 70, Wd = L * (0.28 + r() * 0.18), v = 0.6 + r() * 0.6;
      const col = [[46, 92, 30], [60, 110, 36], [34, 74, 26], [80, 124, 44], [96, 132, 50]][Math.floor(r() * 5)];
      g.save(); g.translate(x, y); g.rotate(a);
      const gr = g.createLinearGradient(-Wd, 0, Wd, 0); gr.addColorStop(0, rgba(col, v * 0.7)); gr.addColorStop(0.5, rgba(col, v * 1.15)); gr.addColorStop(1, rgba(col, v * 0.75));
      g.fillStyle = gr; g.beginPath(); g.moveTo(0, -L / 2); g.bezierCurveTo(Wd, -L / 3, Wd, L / 3, 0, L / 2); g.bezierCurveTo(-Wd, L / 3, -Wd, -L / 3, 0, -L / 2); g.fill();
      g.strokeStyle = rgba(col, 1.5, 0.7); g.lineWidth = 1.5; g.beginPath(); g.moveTo(0, -L / 2); g.lineTo(0, L / 2); g.stroke();
      g.strokeStyle = rgba(col, 0.6, 0.5); g.lineWidth = 0.8; for (let t = -0.4; t < 0.45; t += 0.12) { g.beginPath(); g.moveTo(0, t * L); g.lineTo(Wd * 0.8, t * L + L * 0.12); g.moveTo(0, t * L); g.lineTo(-Wd * 0.8, t * L + L * 0.12); g.stroke(); }
      if (r() < 0.3) { g.globalCompositeOperation = 'destination-out'; for (let t = -0.3; t < 0.35; t += 0.15) { g.beginPath(); g.ellipse(Wd * 0.55, t * L, Wd * 0.3, 2, 0.3, 0, 7); g.fill(); } g.globalCompositeOperation = 'source-over'; }
      // [realism] (clipped to the leaf) a waxy sheen down one half, a yellowed / dead-brown tip, the odd blight spot
      g.save(); g.beginPath(); g.moveTo(0, -L / 2); g.bezierCurveTo(Wd, -L / 3, Wd, L / 3, 0, L / 2); g.bezierCurveTo(-Wd, L / 3, -Wd, -L / 3, 0, -L / 2); g.clip(); g.globalCompositeOperation = 'source-atop';
      { const sh = g.createLinearGradient(0, 0, Wd, 0); sh.addColorStop(0, 'rgba(220,240,190,0.16)'); sh.addColorStop(1, 'rgba(220,240,190,0)'); g.fillStyle = sh; g.fillRect(0, -L / 2, Wd, L); }
      if (r() < 0.45) { const tip = g.createLinearGradient(0, L / 2, 0, L * (0.05 + r() * 0.25)); tip.addColorStop(0, r() < 0.5 ? 'rgba(120,84,36,0.9)' : 'rgba(150,140,50,0.75)'); tip.addColorStop(1, 'rgba(120,100,40,0)'); g.fillStyle = tip; g.fillRect(-Wd, -L / 2, Wd * 2, L); }
      for (let q = 0; q < 3; q++) if (r() < 0.35) { g.fillStyle = `rgba(${90 + r() * 40 | 0},${70 + r() * 20 | 0},30,0.55)`; g.beginPath(); g.arc((r() - 0.5) * Wd, (r() - 0.5) * L * 0.8, 1.5 + r() * 4, 0, 7); g.fill(); }
      g.restore();
      if (r() < 0.25) { g.globalCompositeOperation = 'destination-out'; for (let q = 0; q < 2; q++) { g.beginPath(); g.arc((r() < 0.5 ? -1 : 1) * Wd * (0.6 + r() * 0.4), (r() - 0.5) * L * 0.6, 2 + r() * 5, 0, 7); g.fill(); } g.globalCompositeOperation = 'source-over'; }
      g.restore();
    }
  });
}
// a fern frond (alpha), drawn along the texture's v axis: stem up the middle, leaflets either side
function frondTex(seed, palm = false) {
  const r = rng(seed);
  return canvas(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const cx = w / 2, col = palm ? [70, 96, 40] : [52, 96, 34];
    g.strokeStyle = rgba(col, 0.7); g.lineWidth = palm ? 5 : 3; g.beginPath(); g.moveTo(cx, h); g.lineTo(cx, 4); g.stroke();
    for (let y = h - 10; y > 8; y -= palm ? 7 : 9) {
      const t = 1 - y / h, L = (palm ? 120 : 110) * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.95) * (0.85 + r() * 0.3) + 6, v = 0.75 + r() * 0.5;
      for (const sd of [-1, 1]) {
        g.fillStyle = r() < (palm ? 0.06 : 0.04) + t * 0.1 ? rgba([118, 92, 46], v) : rgba(col, v); g.beginPath(); g.moveTo(cx, y);   // [realism] the odd dried, browned leaflet (more toward the tip)
        const ex = cx + sd * L, ey = y - L * (palm ? 0.5 : 0.28);
        g.quadraticCurveTo(cx + sd * L * 0.5, y - (palm ? 2 : 6), ex, ey); g.quadraticCurveTo(cx + sd * L * 0.5, y - (palm ? 8 : 14), cx, y - (palm ? 5 : 8)); g.fill();
      }
    }
  });
}
// hanging vines / lianas curtain (alpha)
function vineTex(seed) {
  const r = rng(seed);
  return canvas(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let k = 0; k < 14; k++) {
      let x = r() * w; const len = h * (0.5 + r() * 0.5);
      g.strokeStyle = r() < 0.3 ? rgba([84, 66, 44], 0.7 + r() * 0.4) : rgba([60, 74, 36], 0.7 + r() * 0.4); g.lineWidth = 2 + r() * 4; g.beginPath(); g.moveTo(x, 0);   // [realism] some are bare woody liana / aerial roots
      for (let y = 0; y < len; y += 16) { x += (r() - 0.5) * 6; g.lineTo(x, y); }
      g.stroke();
      for (let y = 10; y < len; y += 8 + r() * 12) { const lx = x + (r() - 0.5) * 12; g.fillStyle = r() < 0.12 ? rgba([110, 92, 48], 0.7 + r() * 0.4) : rgba([[44, 82, 30], [58, 98, 36], [36, 66, 26]][Math.floor(r() * 3)], 0.7 + r() * 0.6); g.beginPath(); g.ellipse(lx, y, 6 + r() * 6, 3 + r() * 3, r() * 3, 0, 7); g.fill(); g.strokeStyle = 'rgba(30,50,20,0.5)'; g.lineWidth = 1; g.beginPath(); g.moveTo(lx - 5, y); g.lineTo(lx + 5, y); g.stroke(); }
    }
  });
}
// falling water: streaks (scrolled downward in the shader by the map's animation)
function fallTex() {
  const r = rng(77);
  return canvas(256, 512, (g, w, h) => {
    g.fillStyle = 'rgba(190,210,210,0.55)'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 500; k++) { const x = r() * w, y = r() * h, L = 30 + r() * 140; g.fillStyle = `rgba(255,255,255,${0.15 + r() * 0.5})`; g.fillRect(x, y, 1 + r() * 3, L); if (y + L > h) g.fillRect(x, y - h, 1 + r() * 3, L); }
    for (let k = 0; k < 200; k++) { const x = r() * w, y = r() * h; g.fillStyle = `rgba(60,80,80,${r() * 0.25})`; g.fillRect(x, y, 2 + r() * 4, 20 + r() * 60); }
    // the sheet's sides fade out (no hard rectangle edge): a mask across u, ragged by streaks
    g.globalCompositeOperation = 'destination-in';
    const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.2, 'rgba(0,0,0,0.9)'); gr.addColorStop(0.5, 'rgba(0,0,0,1)'); gr.addColorStop(0.8, 'rgba(0,0,0,0.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
  });
}
// white water: a ring / strip of churned foam (alpha), soft at both edges across v
function foamTex(seed = 61) {
  const r = rng(seed);
  return canvas(512, 64, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let k = 0; k < 900; k++) { const x = r() * w, y = h * (0.2 + r() * 0.6), rad = 1 + r() * 5; g.fillStyle = `rgba(240,248,246,${0.15 + r() * 0.45})`; g.beginPath(); g.ellipse(x, y, rad * 2, rad, 0, 0, 7); g.fill(); }
    g.globalCompositeOperation = 'destination-in';
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(0.4, 'rgba(0,0,0,1)'); gr.addColorStop(0.6, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
  });
}
// the ripples' relief (a normal map for the river and the sea)
function rippleNormal() {
  const r = rng(89), W = 256, H = 256, hc = document.createElement('canvas'); hc.width = W; hc.height = H; const g = hc.getContext('2d');
  g.fillStyle = '#808080'; g.fillRect(0, 0, W, H);
  for (let k = 0; k < 340; k++) { const x = r() * W, y = r() * H; for (const ox of [-W, 0, W]) for (const oy of [-H, 0, H]) { g.strokeStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.15 + r() * 0.2})`; g.lineWidth = 2 + r() * 3; g.beginPath(); g.ellipse(x + ox, y + oy, 8 + r() * 22, 2 + r() * 3, 0, 0, 7); g.stroke(); } }
  return normalFrom(hc, 2.5);
}
// worn temple flagstones: big irregular slabs, dark gaps with soil and a little moss, worn smooth
function flagTex(seed) {   /* [design] old temple paving: irregular worn stones on a jittered (tileable) grid, not a kitchen-tile checker;
   moss and earth in the joints, a few stones gone to bare earth, leaf litter, sun-bleached tops */
  const r = rng(seed), W = 512, H = 512, N = 6, cs = W / N;
  const hc = document.createElement('canvas'); hc.width = W; hc.height = H; const hg = hc.getContext('2d'); hg.fillStyle = '#202020'; hg.fillRect(0, 0, W, H);
  const J = []; for (let j = 0; j < N; j++) { J.push([]); for (let i = 0; i < N; i++) J[j].push([(r() - 0.5) * cs * 0.5, (r() - 0.5) * cs * 0.45]); }
  const V = (i, j) => { const q = J[((j % N) + N) % N][((i % N) + N) % N]; return [i * cs + q[0], j * cs + q[1]]; };
  const map = canvas(W, H, (g) => {
    g.fillStyle = '#4a4630'; g.fillRect(0, 0, W, H);   // the joints: earth and moss
    blot(g, W, H, 140, 'rgba(58,78,30,0.55)', 3, 12, r);
    let sid = 1;
    const stone = (pts, cx, cy, k) => {
      const seed0 = seed * 977 + (sid++) * 131;
      for (const [ox, oy] of [[0, 0], [-W, 0], [W, 0], [0, -H], [0, H], [-W, -H], [W, H], [-W, H], [W, -H]]) {
        if (cx + ox < -cs * 1.5 || cx + ox > W + cs * 1.5 || cy + oy < -cs * 1.5 || cy + oy > H + cs * 1.5) continue;
        const q = rng(seed0);   // (each wrapped copy draws exactly the same stone: the texture tiles)
        const sh = pts.map(([x, y]) => [cx + ox + (x - cx) * 0.9 + (q() - 0.5) * 3, cy + oy + (y - cy) * 0.9 + (q() - 0.5) * 3]);
        const path = c => { c.beginPath(); sh.forEach(([x, y], n) => n ? c.lineTo(x, y) : c.moveTo(x, y)); c.closePath(); };
        path(g); g.fillStyle = k.col; g.fill(); g.save(); g.clip();
        const gr = g.createRadialGradient(cx + ox - cs * 0.15, cy + oy - cs * 0.15, 2, cx + ox, cy + oy, cs * 0.7); gr.addColorStop(0, 'rgba(235,228,205,0.16)'); gr.addColorStop(1, 'rgba(20,22,12,0.3)'); g.fillStyle = gr; g.fillRect(cx + ox - cs, cy + oy - cs, cs * 2, cs * 2);
        for (let n = 0; n < 26; n++) { g.fillStyle = rgba([70, 66, 52], 1, q() * 0.22); g.fillRect(cx + ox + (q() - 0.5) * cs, cy + oy + (q() - 0.5) * cs, 2 + q() * 10, 1 + q() * 2); }
        if (k.moss) { g.fillStyle = 'rgba(64,90,34,0.5)'; g.beginPath(); g.ellipse(sh[0][0] + (q() - 0.3) * 20, sh[0][1] + (q() - 0.3) * 20, 8 + q() * 22, 6 + q() * 16, q() * 3, 0, 7); g.fill(); }
        if (k.crack) { g.strokeStyle = 'rgba(36,32,24,0.75)'; g.lineWidth = 1.3; g.beginPath(); let x = cx + ox + (q() - 0.5) * cs * 0.6, y = cy + oy - cs * 0.4; g.moveTo(x, y); for (let n = 0; n < 6; n++) { x += (q() - 0.5) * 16; y += cs * 0.14; g.lineTo(x, y); } g.stroke(); }
        g.restore();
        path(hg); hg.fillStyle = `rgb(${k.gone ? 40 : k.h},0,0)`; hg.fill();
      }
    };
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const a = V(i, j), b = V(i + 1, j), c = V(i + 1, j + 1), d = V(i, j + 1), cx = (a[0] + b[0] + c[0] + d[0]) / 4, cy = (a[1] + b[1] + c[1] + d[1]) / 4;
      const t = r(), base = t < 0.35 ? [148, 146, 130] : t < 0.65 ? [132, 128, 112] : t < 0.85 ? [120, 122, 108] : [156, 148, 124], v = 0.78 + r() * 0.3;
      if (r() < 0.07) { stone([a, b, c, d], cx, cy, { col: '#3e3422', gone: true, h: 40 }); continue; }   // a stone gone: bare earth
      const k = () => ({ col: rgba(base, v * (0.92 + r() * 0.14)), moss: r() < 0.45, crack: r() < 0.25, h: 160 + r() * 60 | 0 });
      if (r() < 0.22) { stone([a, b, c], (a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, k()); stone([a, c, d], (a[0] + c[0] + d[0]) / 3, (a[1] + c[1] + d[1]) / 3, k()); }   // a broken stone
      else stone([a, b, c, d], cx, cy, k());
    }
    // leaf litter blown across, darker damp patches
    for (let q = 0; q < 120; q++) { const x = r() * W, y = r() * H; g.fillStyle = rgba(r() < 0.5 ? [120, 72, 30] : [90, 64, 30], 0.8 + r() * 0.4, 0.75); g.beginPath(); g.ellipse(x, y, 2 + r() * 3.5, 1 + r() * 1.6, r() * 3, 0, 7); g.fill(); }
    blot(g, W, H, 14, 'rgba(30,34,20,0.18)', 20, 60, r);
    for (let k = 0; k < 3000; k++) { g.fillStyle = r() < 0.5 ? 'rgba(30,28,20,0.16)' : 'rgba(210,204,180,0.1)'; g.fillRect(r() * W, r() * H, 1.5, 1.5); }
  });
  return { map, ...(tier() ? {} : { normalMap: normalFrom(hc, 3), normalScale: new THREE.Vector2(1, 1) }) };
}
// the sawn / broken end of a log: growth rings, cracks, a darker bark rim
function endGrainTex() {
  const r = rng(71);
  return canvas(128, 128, (g, w, h) => {
    g.fillStyle = '#6a4e30'; g.fillRect(0, 0, w, h);
    const cx = w / 2 + 3, cy = h / 2 - 2;
    for (let k = 60; k > 0; k -= 3) { g.strokeStyle = rgba([150, 116, 74], 0.7 + r() * 0.5, 0.9); g.lineWidth = 1.6; g.beginPath(); g.ellipse(cx, cy, k, k * 0.96, 0, 0, 7); g.stroke(); }
    g.fillStyle = 'rgba(190,156,104,0.35)'; g.beginPath(); g.arc(cx, cy, 42, 0, 7); g.fill();
    for (let k = 0; k < 5; k++) { const a = r() * 6.28; g.strokeStyle = 'rgba(30,20,10,0.8)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a) * (30 + r() * 30), cy + Math.sin(a) * (30 + r() * 30)); g.stroke(); }
    g.strokeStyle = '#3a2a1a'; g.lineWidth = 7; g.beginPath(); g.arc(w / 2, h / 2, 60, 0, 7); g.stroke();
  });
}
// painted sheet metal / enamel / plastic with grime, scratches and a few details (fridge, cooler, generator, drums)
function propTex(kind) {
  const r = rng(kind.length * 31 + 7);
  const grime = (g, w, h, n = 400) => { for (let k = 0; k < n; k++) { g.fillStyle = `rgba(${r() < 0.6 ? '70,56,36' : '30,28,24'},${r() * 0.18})`; g.fillRect(r() * w, r() * h, 1 + r() * 6, 1 + r() * 3); } blot(g, w, h, 10, 'rgba(90,70,40,0.18)', 10, 40, r); for (let k = 0; k < 24; k++) { const x = r() * w, y = h * 0.3 + r() * h * 0.7; const gr = g.createLinearGradient(0, y, 0, h); gr.addColorStop(0, 'rgba(80,60,30,0)'); gr.addColorStop(1, 'rgba(80,60,30,0.3)'); g.fillStyle = gr; g.fillRect(x, y, 2 + r() * 5, h - y); } };
  return canvas(256, 256, (g, w, h) => {
    if (kind === 'fridge') {
      g.fillStyle = '#d4d0c4'; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, h * 0.32, w, 3); g.fillRect(4, 4, w - 8, 2);
      g.fillStyle = '#8a8a86'; g.fillRect(w * 0.82, h * 0.1, 10, h * 0.16); g.fillRect(w * 0.82, h * 0.4, 10, h * 0.3);
      g.fillStyle = '#2a4a7a'; g.fillRect(w * 0.12, h * 0.05, 64, 16); g.fillStyle = '#fff'; g.font = 'bold 12px Helvetica'; g.fillText('BIOCOLD', w * 0.12 + 6, h * 0.05 + 12);
      g.fillStyle = '#f0d020'; g.fillRect(w * 0.2, h * 0.5, 70, 60); g.fillStyle = '#111'; g.font = 'bold 11px Helvetica'; g.fillText('BIOHAZARD', w * 0.2 + 5, h * 0.5 + 16); g.fillText('SAMPLES', w * 0.2 + 10, h * 0.5 + 32); g.fillText('4 °C', w * 0.2 + 20, h * 0.5 + 48);
      grime(g, w, h, 300);
    } else if (kind === 'cooler') {
      g.fillStyle = '#2a5aa0'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#e8e8e0'; g.fillRect(0, 0, w, h * 0.22); g.fillStyle = 'rgba(0,0,0,0.3)'; g.fillRect(0, h * 0.22, w, 3);
      g.fillStyle = '#d8d8d0'; g.fillRect(w * 0.35, h * 0.32, w * 0.3, 12); g.fillStyle = 'rgba(255,255,255,0.15)'; for (let y = h * 0.45; y < h; y += 18) g.fillRect(0, y, w, 2);
      grime(g, w, h, 250);
    } else if (kind === 'generator') {
      g.fillStyle = '#d0a020'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#1e1e1c'; g.fillRect(w * 0.08, h * 0.15, w * 0.4, h * 0.35); for (let y = h * 0.6; y < h * 0.9; y += 10) g.fillRect(w * 0.55, y, w * 0.38, 5);
      g.fillStyle = '#c8c8c0'; for (let i = 0; i < 3; i++) { g.beginPath(); g.arc(w * 0.16 + i * 30, h * 0.3, 8, 0, 7); g.fill(); } g.fillStyle = '#c02010'; g.fillRect(w * 0.12, h * 0.4, 26, 12);
      g.fillStyle = '#111'; g.font = 'bold 22px Helvetica'; g.fillText('POWERMAX', w * 0.52, h * 0.3); g.font = 'bold 13px Helvetica'; g.fillText('5.5 kW  DIESEL', w * 0.55, h * 0.42);
      grime(g, w, h, 600);
    } else {   // oil drums: ribs, a stencilled band, rust
      const base = kind === 'drumRed' ? [150, 40, 30] : kind === 'drumBlue' ? [40, 74, 130] : [120, 80, 50];
      g.fillStyle = rgba(base); g.fillRect(0, 0, w, h);
      for (const y of [h * 0.33, h * 0.66]) { g.fillStyle = rgba(base, 0.6); g.fillRect(0, y - 3, w, 6); g.fillStyle = rgba(base, 1.3); g.fillRect(0, y + 3, w, 2); }
      g.fillStyle = rgba(base, 0.55); g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
      g.fillStyle = 'rgba(240,236,220,0.85)'; g.font = 'bold 22px Helvetica'; g.fillText(kind === 'drumBlue' ? 'WATER' : 'DIESEL', w * 0.1, h * 0.52); g.fillText(kind === 'drumBlue' ? 'POTABLE' : '200 L', w * 0.58, h * 0.52);
      blot(g, w, h, 30, 'rgba(110,60,20,0.5)', 4, 22, r); grime(g, w, h, 500);
    }
  });
}
// the old plane's aluminium skin: panel lines, rivets, a faded stripe and registration, cabin windows, corrosion
function planeTex() {
  const r = rng(91);
  return canvas(512, 256, (g, w, h) => {
    g.fillStyle = '#a4a8a2'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '60,60,60'},${r() * 0.08})`; g.fillRect(r() * w, 0, 30 + r() * 60, h); }
    g.fillStyle = '#7a2420'; g.fillRect(0, h * 0.56, w, 14); g.fillStyle = '#1f3050'; g.fillRect(0, h * 0.56 + 16, w, 5);
    g.strokeStyle = 'rgba(40,40,40,0.5)'; g.lineWidth = 1; for (let x = 0; x < w; x += 48) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); } for (const y of [h * 0.25, h * 0.75]) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
    g.fillStyle = 'rgba(40,40,40,0.45)'; for (let x = 4; x < w; x += 8) for (const y of [h * 0.25 - 3, h * 0.25 + 3, h * 0.75 - 3, h * 0.75 + 3]) g.fillRect(x, y, 1.5, 1.5);
    g.fillStyle = '#1a1e22'; for (let i = 0; i < 6; i++) { const x = 120 + i * 46; g.beginPath(); g.ellipse(x, h * 0.42, 13, 10, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(160,190,210,0.25)'; g.fillRect(x - 9, h * 0.42 - 7, 6, 4); g.fillStyle = '#1a1e22'; }
    g.fillStyle = 'rgba(30,30,30,0.75)'; g.font = 'bold 34px Helvetica'; g.fillText('HP-41K', 360, h * 0.42 + 12);
    blot(g, w, h, 40, 'rgba(90,70,40,0.35)', 6, 30, r); blot(g, w, h, 30, 'rgba(50,70,30,0.35)', 8, 40, r);
    for (let k = 0; k < 40; k++) { const x = r() * w, y = r() * h * 0.5; const gr = g.createLinearGradient(0, y, 0, y + 90); gr.addColorStop(0, 'rgba(70,50,30,0.35)'); gr.addColorStop(1, 'rgba(70,50,30,0)'); g.fillStyle = gr; g.fillRect(x, y, 2 + r() * 4, 90); }
  });
}
// a flame (alpha, additive): a bright core licking up into orange tongues
function flameTex() {
  const r = rng(13);
  return canvas(128, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let k = 0; k < 9; k++) { const cx = w * (0.3 + r() * 0.4), top = h * (0.05 + r() * 0.35), bw = w * (0.12 + r() * 0.14);
      const gr = g.createLinearGradient(0, h, 0, top); gr.addColorStop(0, 'rgba(255,240,190,0.95)'); gr.addColorStop(0.35, 'rgba(255,170,50,0.8)'); gr.addColorStop(0.75, 'rgba(220,70,10,0.45)'); gr.addColorStop(1, 'rgba(120,20,0,0)');
      g.fillStyle = gr; g.beginPath(); g.moveTo(cx - bw, h); g.quadraticCurveTo(cx - bw * 1.2, h * 0.6, cx + (r() - 0.5) * bw, top); g.quadraticCurveTo(cx + bw * 1.2, h * 0.6, cx + bw, h); g.fill(); }
  }, true);
}
// a bed of embers: glowing cracks in grey ash (emissive)
function emberTex() {
  const r = rng(17);
  return canvas(128, 128, (g, w, h) => {
    g.fillStyle = '#2a2622'; g.fillRect(0, 0, w, h);
    blot(g, w, h, 30, 'rgba(120,116,108,0.5)', 4, 14, r);
    for (let k = 0; k < 60; k++) { const x = w / 2 + (r() - 0.5) * w * 0.7, y = h / 2 + (r() - 0.5) * h * 0.7; g.fillStyle = `rgba(255,${80 + r() * 120 | 0},20,${0.5 + r() * 0.5})`; g.beginPath(); g.ellipse(x, y, 2 + r() * 6, 1 + r() * 3, r() * 3, 0, 7); g.fill(); }
  });
}
// river water: ripples (scrolled along the flow)
/* [design] the river's own surface: silty olive-brown water with clouds of suspended mud, long flow lines running
   downstream (the map scrolls along v), bright sky glints on the crests, foam and leaf scraps caught in the current */
function riverTex() {
  const r = rng(89);
  return canvas(256, 512, (g, w, h) => {
    g.fillStyle = '#3e4a34'; g.fillRect(0, 0, w, h);
    blot(g, w, h, 40, 'rgba(110,96,60,0.35)', 20, 70, r); blot(g, w, h, 30, 'rgba(24,40,30,0.4)', 20, 70, r);
    for (let k = 0; k < 220; k++) { const x = r() * w, y = r() * h, L = 30 + r() * 90; g.strokeStyle = `rgba(${r() < 0.55 ? '200,214,196' : '18,30,24'},${0.08 + r() * 0.18})`; g.lineWidth = 0.8 + r() * 1.8; g.beginPath(); g.moveTo(x, y); g.bezierCurveTo(x + (r() - 0.5) * 10, y + L * 0.3, x + (r() - 0.5) * 10, y + L * 0.6, x + (r() - 0.5) * 8, y + L); g.stroke(); }
    for (let k = 0; k < 160; k++) { g.fillStyle = `rgba(240,244,232,${0.2 + r() * 0.35})`; g.beginPath(); g.ellipse(r() * w, r() * h, 0.8 + r() * 2.2, 2 + r() * 5, 0, 0, 7); g.fill(); }
    for (let k = 0; k < 40; k++) { g.fillStyle = r() < 0.5 ? 'rgba(120,84,40,0.8)' : 'rgba(70,96,40,0.8)'; g.beginPath(); g.ellipse(r() * w, r() * h, 1.5 + r() * 2.5, 1 + r() * 1.2, r() * 3, 0, 7); g.fill(); }
  });
}
function rippleTex() {
  const r = rng(88);
  return canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#2c4a40'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 260; k++) { const x = r() * w, y = r() * h; g.strokeStyle = `rgba(${r() < 0.5 ? '160,190,180' : '20,40,34'},${0.1 + r() * 0.25})`; g.lineWidth = 1 + r() * 2; g.beginPath(); g.ellipse(x, y, 6 + r() * 18, 1 + r() * 2, 0, 0, 7); g.stroke(); }
  });
}
// boat hull paint: chipped white over red antifouling, a name board
function hullTex() {
  const r = rng(51);
  return canvas(512, 128, (g, w, h) => {
    g.fillStyle = '#e8e4d8'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#9a2a20'; g.fillRect(0, h * 0.7, w, h * 0.3);
    g.fillStyle = '#1f3c5a'; g.fillRect(0, h * 0.64, w, h * 0.06); g.fillRect(0, 0, w, h * 0.05);
    for (let k = 0; k < 300; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '120,90,60' : '60,50,40'},${r() * 0.35})`; g.fillRect(r() * w, r() * h, 1 + r() * 6, 1 + r() * 3); }
    for (let k = 0; k < 30; k++) { const x = r() * w; const gr = g.createLinearGradient(0, h * 0.05, 0, h * 0.65); gr.addColorStop(0, 'rgba(120,70,30,0.5)'); gr.addColorStop(1, 'rgba(120,70,30,0)'); g.fillStyle = gr; g.fillRect(x, h * 0.05, 2 + r() * 3, h * 0.6); }
    // [fix100] (v: keel 0 → sheer ~0.84, so the canvas top 16% never shows) the antifouling up to a black
    // boot-top waterline band, a green-brown scum line of river growth at the water, a dark gunwale band under the
    // rub rail, and rust: bleeding streaks under the deck fittings and blistered rust patches by the waterline
    g.fillStyle = '#8a2a1e'; g.fillRect(0, h * 0.46, w, h * 0.54);
    for (let k = 0; k < 260; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '60,20,14' : '150,70,50'},${0.15 + r() * 0.3})`; g.fillRect(r() * w, h * 0.46 + r() * h * 0.54, 1 + r() * 8, 1 + r() * 2); }
    g.fillStyle = '#1a1c1e'; g.fillRect(0, h * 0.4, w, h * 0.06);
    { const gr = g.createLinearGradient(0, h * 0.36, 0, h * 0.5); gr.addColorStop(0, 'rgba(70,80,40,0)'); gr.addColorStop(0.45, 'rgba(70,80,40,0.55)'); gr.addColorStop(1, 'rgba(50,56,30,0.2)'); g.fillStyle = gr; g.fillRect(0, h * 0.36, w, h * 0.14); }
    g.fillStyle = '#1f3c5a'; g.fillRect(0, h * 0.15, w, h * 0.05);
    for (let k = 0; k < 22; k++) { const x = r() * w, y0 = h * (0.2 + r() * 0.06), L = h * (0.08 + r() * 0.22), gr = g.createLinearGradient(0, y0, 0, y0 + L); gr.addColorStop(0, 'rgba(130,58,18,0.75)'); gr.addColorStop(0.5, 'rgba(150,80,30,0.35)'); gr.addColorStop(1, 'rgba(150,80,30,0)'); g.fillStyle = gr; g.fillRect(x, y0, 1.5 + r() * 3, L); }
    for (let k = 0; k < 18; k++) { const x = r() * w, y = h * (0.3 + r() * 0.12), rad = 3 + r() * 9; const gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(96,44,16,0.8)'); gr.addColorStop(0.6, 'rgba(140,72,28,0.45)'); gr.addColorStop(1, 'rgba(140,72,28,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  });
}
// labels / signs / papers
export function signTex(lines, bg = '#d8c890', fg = '#222', w = 256, h = 128, font = 'bold 30px Helvetica') {
  return canvas(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const r = rng(lines.join('').length * 7 + 3); for (let k = 0; k < 400; k++) { g.fillStyle = `rgba(80,60,30,${r() * 0.15})`; g.fillRect(r() * w, r() * h, 2 + r() * 8, 1 + r() * 2); }
    // every line shrinks until it fits 90% of the width (no words cut off); the spacing comes from the largest size,
    // and the whole block also shrinks to fit the height
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    const m = font.match(/(\d+)px/), base = m ? +m[1] : 30, at = px => font.replace(/\d+px/, px + 'px');
    const cap = Math.min(base, Math.floor(h * 0.9 / Math.max(1, lines.length) / 1.15));
    const sizes = lines.map(l => { let px = cap; g.font = at(px); while (px > 8 && g.measureText(l).width > w * 0.9) { px--; g.font = at(px); } return px; });
    const step = Math.max(...sizes) * 1.15;
    lines.forEach((l, i) => { g.font = at(sizes[i]); g.fillText(l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * step); });
  });
}

// ---------------------------------------------------------------- shapes
const keep = g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2)); return g; };
export const merge = gs => mergeGeometries(gs.map(keep));
const V = (x, y, z) => new THREE.Vector3(x, y, z);
// a tube along a curve of points, radius tapering r0 → r1; uv wraps once round, v in metres / vScale
function taperTube(pts, r0, r1, radial = 8, vScale = 2) {
  const curve = new THREE.CatmullRomCurve3(pts), seg = Math.max(4, pts.length * 4);
  const g = new THREE.TubeGeometry(curve, seg, 1, radial, false), p = g.attributes.position, uv = g.attributes.uv;
  const frames = curve.computeFrenetFrames(seg, false), L = curve.getLength();
  for (let i = 0; i <= seg; i++) {
    const t = i / seg, c = curve.getPointAt(t), rr = lerp(r0, r1, t);
    for (let j = 0; j <= radial; j++) {
      const k = i * (radial + 1) + j; const v = V(p.getX(k), p.getY(k), p.getZ(k)).sub(c).multiplyScalar(rr).add(c);
      p.setXYZ(k, v.x, v.y, v.z); uv.setXY(k, j / radial, t * L / vScale);
    }
  }
  g.computeVertexNormals(); return g;
}
// a crossed / arched card of foliage: a strip bent along its length (for fronds, leaves, vines)
function arcCard(len, wid, droop, segs = 6) {
  const g = new THREE.PlaneGeometry(wid, len, 1, segs).translate(0, len / 2, 0), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), t = y / len; p.setZ(i, -droop * t * t * len); p.setY(i, y * (1 - droop * 0.35 * t)); p.setX(i, p.getX(i) * (0.4 + Math.sin(Math.min(1, t * 1.1) * Math.PI) * 0.8)); }
  g.computeVertexNormals(); return g;
}
// a giant rainforest tree (kapok / fig): tall straight trunk, plank buttress roots, a few big limbs, a broad
// layered crown of leaf clumps and vines hanging from the limbs. Returns { bark, leaf, vine, h, r }
// (lite: a mid-size canopy tree from the same recipe: fewer limbs, lighter clumps, no fins — the jungle's filler)
function giantTree(seed, H, lite = false) {
  const r = rng(seed), bark = [], leaf = [], vine = [], fins = [];
  // leaf cards round a clump: broad arched leaves sticking out of it, so the crown's edge is leaves, not a ball
  const cards = (c, s, n) => { for (let q = 0; q < n; q++) { const a = q / n * Math.PI * 2 + r() * 0.6, el = (r() - 0.35) * 0.9, card = arcCard(s * (0.7 + r() * 0.4), s * 0.75, 0.35 + r() * 0.4, 3);
    card.rotateX(-Math.PI / 2 + 0.35 - el); card.rotateY(a); card.translate(c.x - Math.sin(a) * s * 0.55, c.y + el * s * 0.25, c.z - Math.cos(a) * s * 0.55); leaf.push(card); } };
  const lean = V((r() - 0.5) * 0.8, 0, (r() - 0.5) * 0.8);
  const top = V(lean.x, H * 0.78, lean.z);
  bark.push(taperTube([V(0, -0.3, 0), V(lean.x * 0.2, H * 0.25, lean.z * 0.2), V(lean.x * 0.6, H * 0.55, lean.z * 0.6), top], lite ? 0.42 : 0.95, lite ? 0.22 : 0.45, lite ? 8 : 12, 3));
  // buttress roots: thin tall fins flaring out from the trunk
  const nB = lite ? 0 : 5 + Math.floor(r() * 3);
  for (let i = 0; i < nB; i++) {
    const a = i / nB * Math.PI * 2 + r() * 0.5, L = 2.2 + r() * 1.8, hgt = 2.4 + r() * 2.2;
    const sh = new THREE.Shape(); sh.moveTo(0, -0.3); sh.lineTo(L, -0.3); sh.quadraticCurveTo(L * 0.35, 0.15, 0.5, hgt); sh.lineTo(0, hgt); sh.closePath();
    const fin = new THREE.ExtrudeGeometry(sh, { depth: 0.22 + r() * 0.1, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 1, curveSegments: 6 });
    fin.translate(0.3, 0, -0.13); fin.rotateY(a);
    const uv = fin.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 3, uv.getY(k) / 3);
    bark.push(fin); fins.push({ a, L, hgt });
  }
  // limbs and crown
  const nL = lite ? 3 + Math.floor(r() * 2) : 4 + Math.floor(r() * 3);
  for (let i = 0; i < nL; i++) {
    const a = i / nL * Math.PI * 2 + r(), y0 = H * (0.62 + r() * 0.15), L = H * (0.22 + r() * 0.12);
    const base = V(lean.x * 0.8, y0, lean.z * 0.8), mid = base.clone().add(V(Math.cos(a) * L * 0.5, L * 0.35, Math.sin(a) * L * 0.5)), end = base.clone().add(V(Math.cos(a) * L, L * 0.45, Math.sin(a) * L));
    bark.push(taperTube([base, mid, end], lite ? 0.24 : 0.38, 0.08, lite ? 5 : 7, 3));
    for (let k = 0; k < (lite ? 2 : 3); k++) {
      const c = end.clone().lerp(mid, k * 0.4).add(V((r() - 0.5) * 2, 0.6 + r() * 1.2, (r() - 0.5) * 2)), s = (lite ? 1.8 : 2.6) + r() * 1.8;
      const cl = new THREE.IcosahedronGeometry(1, lite ? 1 : 2), p = cl.attributes.position;
      for (let q = 0; q < p.count; q++) { const x = p.getX(q), y = p.getY(q), z = p.getZ(q), n = 1 + 0.25 * Math.sin(x * 5.1 + y * 3.3 + k) * Math.cos(z * 4.7 - x * 2.1); p.setXYZ(q, x * s * n, y * s * 0.55 * n, z * s * n); }
      cl.translate(c.x, c.y, c.z); leaf.push(cl);
      cards(c, s, lite ? 6 : 9);
    }
    // vines hanging from the limb
    for (let k = 0; k < (lite ? 1 : 2); k++) {
      const at = base.clone().lerp(end, 0.4 + r() * 0.55), len = Math.min(at.y - 0.6, 6 + r() * 9);
      const vc = new THREE.PlaneGeometry(1.4, len).translate(0, -len / 2, 0); vc.rotateY(r() * 3); vc.translate(at.x, at.y, at.z);
      const uv = vc.attributes.uv; for (let q = 0; q < uv.count; q++) uv.setXY(q, uv.getX(q), uv.getY(q) * len / 9);
      vine.push(vc);
    }
  }
  // a top clump over the trunk
  { const cl = new THREE.IcosahedronGeometry(1, lite ? 1 : 2), s = lite ? 2.8 : 4; cl.scale(s, s * 0.5, s); cl.translate(top.x, top.y + 2, top.z); leaf.push(cl); cards(V(top.x, top.y + 2, top.z), s, lite ? 7 : 10); }
  // lianas wound up the trunk
  const lp = []; for (let k = 0; k <= 14; k++) { const t = k / 14, a = t * 9 + seed; lp.push(V(Math.cos(a) * (0.95 - t * 0.45) + lean.x * t, t * H * 0.7, Math.sin(a) * (0.95 - t * 0.45) + lean.z * t)); }
  if (!lite) bark.push(taperTube(lp, 0.08, 0.05, 5, 1));
  return { bark: merge(bark), leaf: merge(leaf), vine: vine.length ? merge(vine) : null, h: H, r: lite ? 0.5 : 1.15, fins };
}
// a coconut palm: a curved ringed trunk and a crown of drooping fronds
function palmTree(seed) {
  const r = rng(seed), H = 8 + r() * 5, bend = V((r() - 0.5) * 3, 0, (r() - 0.5) * 3);
  const pts = []; for (let k = 0; k <= 5; k++) { const t = k / 5; pts.push(V(bend.x * t * t, t * H, bend.z * t * t)); }
  const trunk = taperTube(pts, 0.24, 0.16, 8, 0.6);
  const top = pts[5], fr = [];
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI * 2 + r() * 0.3, L = 3.4 + r() * 1.2, c = arcCard(L, 1.3, 0.55 + r() * 0.3, 7);
    c.rotateX(-Math.PI / 2 + 0.5 + r() * 0.3); c.rotateY(a); c.translate(top.x, top.y, top.z); fr.push(c);
  }
  const nuts = []; for (let i = 0; i < 4; i++) { const s = new THREE.SphereGeometry(0.13, 8, 6); s.translate(top.x + Math.cos(i * 1.6) * 0.25, top.y - 0.25, top.z + Math.sin(i * 1.6) * 0.25); nuts.push(s); }
  return { trunk: merge([trunk, ...nuts]), fronds: merge(fr), top };
}
// a fern / understory plant: fronds arching out from the middle
function fern(seed, n = 9, L = 1.3) {
  const r = rng(seed), out = [];
  for (let i = 0; i < n; i++) { const c = arcCard(L * (0.7 + r() * 0.5), 0.55, 0.6 + r() * 0.4, 5); c.rotateX(-0.35 - r() * 0.5); c.rotateY(i / n * Math.PI * 2 + r() * 0.4); out.push(c); }
  return merge(out);
}
// a broad-leaf understory plant (elephant ear / banana sucker): a few big leaves on stalks
function bigLeafPlant(seed) {
  const r = rng(seed), out = [];
  for (let i = 0; i < 6; i++) { const c = arcCard(1.6 + r() * 0.8, 0.9, 0.5, 5); c.rotateX(-0.25 - r() * 0.5); c.rotateY(i / 6 * Math.PI * 2 + r()); c.translate(0, 0.2, 0); out.push(c); }
  return merge(out);
}
// a colossal carved stone head (the Olmec kind): a helmeted face, heavy brow, broad flat nose, thick lips, ear
// flaps; the face looks along +z. About 2.6 m tall, base at y 0.
function carvedHead() {
  const g = new THREE.SphereGeometry(1, 48, 36), p = g.attributes.position;
  const bump = (x, y, cx, cy, rx, ry) => Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));
  for (let i = 0; i < p.count; i++) {
    let x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    // a broad, flat face plane in front; the features stand out of it (only on the front: w fades them round the sides)
    const w = smooth(0.2, 0.6, z);
    if (z > 0.5) z = 0.5 + (z - 0.5) * 0.45;
    let f = 0;
    f += 0.42 * bump(x, y, 0, -0.08, 0.2, 0.26);                                   // the broad flat nose
    f += 0.12 * (bump(x, y, 0.2, -0.22, 0.1, 0.08) + bump(x, y, -0.2, -0.22, 0.1, 0.08));   // nostril wings
    f += 0.26 * bump(x, y, 0, -0.44, 0.34, 0.07) + 0.24 * bump(x, y, 0, -0.6, 0.3, 0.07);  // thick lips
    f -= 0.12 * bump(x, y, 0, -0.52, 0.3, 0.025);                                  // the parted mouth
    f -= 0.16 * (bump(x, y, 0.32, 0.16, 0.14, 0.06) + bump(x, y, -0.32, 0.16, 0.14, 0.06));   // heavy-lidded eyes
    f += 0.18 * bump(x, y, 0, 0.3, 0.6, 0.06);                                     // the brow ridge
    f += 0.1 * bump(x, y, 0, -0.82, 0.4, 0.1);                                     // the chin
    z += f * w;
    let d = 1 + 0.12 * (1 - smooth(0.03, 0.09, Math.abs(y - 0.5)));                // the helmet band
    d += 0.1 * Math.exp(-(((Math.abs(x) - 0.98) / 0.14) ** 2 + (y / 0.35) ** 2)) * (1 - w);   // the ear flaps
    if (p.getZ(i) < 0) d *= 1 - 0.15 * -p.getZ(i);                                  // flatter at the back
    x *= d * 1.05; y *= 1.15 * (1 + 0.12 * (1 - smooth(0.03, 0.09, Math.abs(y - 0.5)))); z *= p.getZ(i) < 0 ? d : 1;
    if (y < -0.95) y = -0.95;                                                       // a flat base, sunk in the earth
    p.setXYZ(i, x, y + 0.95, z);
  }
  g.computeVertexNormals(); return g.scale(1.3, 1.1, 1.3);
}
// a stalactite (hangs down from y 0) / stalagmite: a lumpy tapering cone
function dripstone(seed, up = false) {
  const r = rng(seed), g = new THREE.ConeGeometry(0.5, 1, 9, 5, false), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), k = 1 + 0.15 * Math.sin(y * 9 + i) + (r() - 0.5) * 0.1; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
  g.translate(0, 0.5, 0); if (!up) g.rotateX(Math.PI); g.computeVertexNormals(); return g;
}
// a cluster of mineral crystals (the glowing stuff)
function crystals(seed) {
  /* [wave3] real crystal habit: six-sided prisms with pointed terminations, in a cluster from a dark matrix rock;
     uv.v runs 0 at the root → 1 at the tip, so the emissive map glows from inside up (no flat neon cones) */
  const r = rng(seed), out = [];
  for (let i = 0; i < 9; i++) {
    const L = 0.18 + r() * 0.5, rad = 0.035 + r() * 0.05, tip = rad * 1.8, pr = new THREE.CylinderGeometry(rad, rad * 1.08, L, 6, 1, true).translate(0, L / 2, 0), cap = new THREE.ConeGeometry(rad, tip, 6).translate(0, L + tip / 2, 0);
    const c = mergeGeometries([keep(pr), keep(cap)]), p = c.attributes.position, uv = c.attributes.uv;
    for (let k = 0; k < p.count; k++) uv.setXY(k, 0.5, Math.min(1, p.getY(k) / (L + tip)));
    c.rotateZ((r() - 0.5) * (i ? 1.3 : 0.3)); c.rotateY(r() * 6); c.translate((r() - 0.5) * 0.32, -0.04, (r() - 0.5) * 0.32); out.push(c);
  }
  const g = merge(out); g.computeVertexNormals(); return g;
}
// [wave3] the crystals' inner glow: dim at the root, bright through the middle, a hot band near the tip, faint streaks
function crystalGlowTex() {
  const r = rng(53);
  const t = canvas(32, 128, (g, w, h) => {
    const gr = g.createLinearGradient(0, h, 0, 0); gr.addColorStop(0, '#0a0a0a'); gr.addColorStop(0.25, '#3a3a3a'); gr.addColorStop(0.7, '#9a9a9a'); gr.addColorStop(0.9, '#e8e8e8'); gr.addColorStop(1, '#ffffff');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 18; k++) { g.fillStyle = `rgba(0,0,0,${0.08 + r() * 0.12})`; g.fillRect(0, r() * h, w, 1 + r() * 3); }
  });
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; return t;
}
// a bat: two wings and a body (flapped in the map's animation by scaling)
function batGeo() {
  const b = new THREE.SphereGeometry(0.06, 6, 4).scale(1, 0.8, 1.6), wings = [];
  for (const sd of [-1, 1]) { const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(sd * 0.28, 0.06); s.lineTo(sd * 0.34, -0.02); s.lineTo(sd * 0.22, -0.06); s.lineTo(sd * 0.12, -0.03); s.lineTo(0, -0.08); s.closePath(); wings.push(new THREE.ShapeGeometry(s).rotateX(-Math.PI / 2)); }
  return merge([b, ...wings]);
}
// the boat: a planked river/coastal launch, 11 m: hull, deck, wheelhouse (the map adds the solid boxes)
function boatGeos() {
  const L = 11, Bm = 3.2, Dh = 1.6;
  // hull: a lofted shape from cross sections along x (bow at +x)
  const nx = 16, ny = 8, pos = [], uvs = [], idx = [];
  for (let i = 0; i <= nx; i++) {
    const t = i / nx, x = (t - 0.5) * L, bw = Bm / 2 * Math.pow(Math.sin(Math.min(1, (1 - t) * 1.6 + 0.08) * Math.PI / 2), 0.7) * (t < 0.08 ? 0.85 + t * 2 : 1);
    const keel = -Dh + (t > 0.75 ? (t - 0.75) * 2.4 : 0), sheer = 0.25 + Math.pow(Math.max(0, t - 0.6), 2) * 2;
    for (let j = 0; j <= ny; j++) {
      const s = j / ny * 2 - 1, a = s * Math.PI / 2;
      const y = lerp(keel, sheer, 1 - Math.cos(a)), z = Math.sin(a) * bw;
      pos.push(x, y, z); uvs.push(t, (y + Dh) / (Dh + 0.6));
    }
  }
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { const a = i * (ny + 1) + j, b = a + ny + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const hull = new THREE.BufferGeometry(); hull.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hull.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); hull.setIndex(idx); hull.computeVertexNormals();
  // the deck: flat at y 0.2, the hull's outline
  const ds = new THREE.Shape(); for (let i = 0; i <= nx; i++) { const t = i / nx, x = (t - 0.5) * L, bw = Bm / 2 * Math.pow(Math.sin(Math.min(1, (1 - t) * 1.6 + 0.08) * Math.PI / 2), 0.7) * 0.96; i ? ds.lineTo(x, bw) : ds.moveTo(x, bw); } for (let i = nx; i >= 0; i--) { const t = i / nx, x = (t - 0.5) * L, bw = Bm / 2 * Math.pow(Math.sin(Math.min(1, (1 - t) * 1.6 + 0.08) * Math.PI / 2), 0.7) * 0.96; ds.lineTo(x, -bw); }
  const deck = new THREE.ShapeGeometry(ds).rotateX(-Math.PI / 2).translate(0, 0.2, 0);
  { const uv = deck.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) / 1.2, uv.getY(k) / 1.2); }
  const transom = new THREE.BoxGeometry(0.08, 1.55, Bm * 0.82).translate(-L / 2 + 0.04, -0.5, 0);
  const cab = [new THREE.BoxGeometry(3.2, 2.0, 2.3).translate(-1.6, 1.2, 0), new THREE.BoxGeometry(3.6, 0.12, 2.7).translate(-1.6, 2.26, 0)];
  const glass = [new THREE.BoxGeometry(0.04, 0.7, 1.9).translate(0.02, 1.6, 0), new THREE.BoxGeometry(2.4, 0.6, 2.32).translate(-1.7, 1.65, 0)];
  const rail = []; for (const sd of [-1, 1]) rail.push(new THREE.CylinderGeometry(0.03, 0.03, 7.6, 6).rotateZ(Math.PI / 2).translate(0.6, 0.95, sd * 1.42)); for (let x = -3.2; x <= 4.2; x += 1.2) for (const sd of [-1, 1]) rail.push(new THREE.CylinderGeometry(0.025, 0.025, 0.75, 6).translate(x, 0.58, sd * (x > 3 ? 1.1 : 1.42)));
  const mast = [new THREE.CylinderGeometry(0.06, 0.08, 4.2, 8).translate(-1.0, 4.3, 0), new THREE.CylinderGeometry(0.04, 0.04, 1.6, 6).rotateX(Math.PI / 2).translate(-1.0, 5.6, 0)];
  const tyre = []; for (const x of [-3.5, -1.2, 1.2, 3.2]) tyre.push(new THREE.TorusGeometry(0.28, 0.1, 6, 14).translate(x, -0.1, 1.62));
  // [fix100] a rubber rub rail along both sheers, just under the gunwale (drawn with the tyres: no extra draw call)
  for (const sd of [-1, 1]) { const pts = []; for (let i = 0; i <= nx; i++) { const t = i / nx, bw = Bm / 2 * Math.pow(Math.sin(Math.min(1, (1 - t) * 1.6 + 0.08) * Math.PI / 2), 0.7) * (t < 0.08 ? 0.85 + t * 2 : 1); pts.push(V((t - 0.5) * L, 0.25 + Math.pow(Math.max(0, t - 0.6), 2) * 2 - 0.1, sd * (bw + 0.04))); } tyre.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.055, 6)); }
  return { hull: merge([hull, transom]), deck, cab: merge(cab), glass: merge(glass), rail: merge([...rail, ...mast]), tyre: merge(tyre), L, B: Bm };
}
// an A-frame / wall tent's canvas (open front flap), w × d, wall h, ridge hr: local, door faces +z
function tentGeo(w, d, h, hr) {
  const P = [];
  const q = (a, b, c, e) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...a, ...c, ...e], 3)); const L1 = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L2 = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, L1 / 2, 0, L1 / 2, L2 / 2, 0, 0, L1 / 2, L2 / 2, 0, L2 / 2], 2)); g.computeVertexNormals(); P.push(g); };
  const x = w / 2, z = d / 2;
  // [fix100] a subdivided panel that sags between its poles (u along a→b, v along a→e; pushed along dir by
  // amt · sin(πv) · the bays between the frame poles along u), the same uv / winding as q
  const bays = d > 5 ? 2 : 1;
  const sagq = (a, b, e, dir, amt, nu, nv) => {
    const pos = [], uv = [], ix = [], L1 = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), L2 = Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2]);
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, k = amt * Math.sin(Math.PI * v) * (0.35 + 0.65 * Math.abs(Math.sin(Math.PI * u * bays)));
      for (let c = 0; c < 3; c++) pos.push(a[c] + (b[c] - a[c]) * u + (e[c] - a[c]) * v + dir[c] * k);
      uv.push(u * L1 / 2, v * L2 / 2);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const p = j * (nu + 1) + i, p2 = p + nu + 1; ix.push(p, p + 1, p2 + 1, p, p2 + 1, p2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(ix); g.computeVertexNormals(); P.push(g);
  };
  // side walls and roof slopes (both sides, sagging), back wall, back gable, front gable top, half-open flaps
  for (const s of [-1, 1]) { sagq([s * x, 0, -z], [s * x, 0, z], [s * x, h, -z], [-s, 0, 0], 0.07, 8, 3); sagq([s * x, h, -z], [s * x, h, z], [0, hr, -z], [0, -1, 0], hr > 3 ? 0.17 : 0.13, 8, 4); }
  q([-x, 0, -z], [x, 0, -z], [x, h, -z], [-x, h, -z]);
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-x, h, -z, x, h, -z, 0, hr, -z, -x, h, z, x, h, z, 0, hr, z], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0.5, 0.6, 0, 0, 1, 0, 0.5, 0.6], 2)); g.computeVertexNormals(); P.push(g); }
  for (const s of [-1, 1]) q([s * x, 0, z], [s * x * 0.45, 0, z + 0.25], [s * x * 0.4, h, z + 0.05], [s * x, h, z]);   // the flaps tied back
  const g = merge(P); return g;
}

// ---------------------------------------------------------------- the kit
let KIT = null;
export function jungleKit(K) {
  if (KIT && KIT.K === K) return KIT;
  const std = o => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
  const leafy = (map, sway = 0.05, color = 0xffffff, alphaTest = 0.45) => {
    const m = std({ map, color, alphaTest, side: THREE.DoubleSide, roughness: 0.6 });
    const L = K.MAT.leaves;   // borrow the world's foliage shader (sway in the wind, back-lit glow)
    if (L && L.onBeforeCompile) { m.onBeforeCompile = L.onBeforeCompile; m.userData.pk = (L.userData.pk || 'fol') + 'j' + sway; m.customProgramCacheKey = () => m.userData.pk; m.alphaToCoverage = true; }
    return m;
  };
  const forestEnv = envCube('#b4c4c0', '#6a7c58', '#1c2616', '#10140c'), caveEnv = envCube('#8c9088', '#7a7e74', '#50524a', '#383834'), lakeEnv = envCube('#2a2e2a', '#22261f', '#141712', '#0c0e0c');   // (the cave's: a dull grey fill, as the sky env lit it before, without the blue sky in the wet rock)
  const stone = stoneTex(11, 0.55), stone2 = stoneTex(23, 0.3), cave = caveRockTex(5), flags = flagTex(29), ripN = tier() ? null : rippleNormal();
  const M = {
    jStone: std({ ...stone, color: 0xc8c8b8, roughness: 0.95 }),   /* [design] greyer */
    jStone2: std({ ...stone2, color: 0xc8c0b0, roughness: 0.95 }),
    jCave: std({ ...cave, color: 0x9a948a, roughness: 0.8, metalness: 0.05, envMap: caveEnv, emissive: 0x8a8070, emissiveMap: cave.map, emissiveIntensity: 0.85 }),   // [push] a faint bounce fill (emissive, no light): the cave rock never prints as a black hole
    jCaveWet: std({ ...cave, color: 0x6a6660, roughness: 0.35, metalness: 0.1, envMap: caveEnv, emissive: 0x8a8070, emissiveMap: cave.map, emissiveIntensity: 0.6 }),   // [push]
    jTent: std({ map: tentTex([150, 138, 100], 3), roughness: 0.95, side: THREE.DoubleSide }),
    jTent2: std({ map: tentTex([96, 108, 70], 5), roughness: 0.95, side: THREE.DoubleSide }),
    jTentBlue: std({ map: tentTex([104, 128, 146], 7), roughness: 0.95,   /* [fix100] sun-faded blue */ side: THREE.DoubleSide }),
    jThatch: std({ map: thatchTex(9), roughness: 1, side: THREE.DoubleSide }),
    jPole: std({ map: poleTex(13), roughness: 0.8 }),
    jRope: std({ map: ropeTex(), roughness: 1 }),
    jLeaf: leafy(bigLeafTex(17), 0.05),
    jLeaf2: leafy(bigLeafTex(19), 0.05, 0xc8d8a8),
    jFern: leafy(frondTex(21), 0.06),
    jPalm: leafy(frondTex(23, true), 0.07),
    jVine: leafy(vineTex(25), 0.03, 0xb4c09c, 0.3),   // [realism] tinted down: the curtains glowed neon green against the dark rock
    jLeaf3: leafy(bigLeafTex(17), 0.05, 0x9ab088),
    jPalm2: leafy(frondTex(23, true), 0.07, 0xe0e4a8),
    jBark: (() => { const bk = K.TX.barkTexture('oak'); return std({ ...K.TX.relief(bk, 1.6), map: mossyBark(bk, 71), color: 0xc8c0ac, roughness: 0.92 }); })(),   // [realism] mossy, lichened, rain-streaked
    jPalmBark: std({ ...K.TX.relief(K.TX.barkTexture('pine'), 1.0), color: 0xd4c6aa, roughness: 0.95 }),
    jEndGrain: std({ map: endGrainTex(), roughness: 0.9 }),
    jFall: new THREE.MeshStandardMaterial({ map: fallTex(), transparent: true, depthWrite: false, roughness: 0.1, side: THREE.DoubleSide, envMapIntensity: 1.2 }),
    jRiver: new THREE.MeshStandardMaterial({ envMap: forestEnv, map: riverTex() /* [design] */, color: 0xa4a88e, roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.9, envMapIntensity: 1.5, vertexColors: true, ...(ripN ? { normalMap: ripN, normalScale: new THREE.Vector2(0.9, 0.9) } : {}) }),
    jSea: new THREE.MeshStandardMaterial({ map: rippleTex(), color: 0x6a9aa8, roughness: 0.05, metalness: 0.25, transparent: true, opacity: 0.92, envMapIntensity: 1.8, ...(ripN ? { normalMap: ripN.clone(), normalScale: new THREE.Vector2(0.5, 0.5) } : {}) }),
    jFoam: new THREE.MeshStandardMaterial({ map: foamTex(), transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    // [realism] black still water lit from below: a mottled glow deep in the middle, no bright sky in it (the env map
    // is the sky outside; a cave lake only mirrors the dark), a faint ripple
    jLake: new THREE.MeshStandardMaterial({ color: 0x040a09, roughness: 0.06, metalness: 0.1, emissive: 0x2fd07a, emissiveMap: lakeGlowTex(), emissiveIntensity: 1.6, envMap: lakeEnv, envMapIntensity: 1, transparent: true, opacity: 0.96, ...(ripN ? { normalMap: ripN.clone(), normalScale: new THREE.Vector2(0.15, 0.15) } : {}) }),
    jCaveFloor: (() => { const rf = K.TX.relief(K.TX.gravelTexture(), 1.2); return std({ ...rf, color: 0x6a6258, roughness: 0.75, envMap: caveEnv, emissive: 0x8a8070, emissiveMap: rf.map, emissiveIntensity: 0.75 }); })(),   // [push] bounce fill: the gravel floor never goes pitch black
    jSand: std({ map: K.TX.sandTexture(), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    jCrystal: std({ color: 0x2a7a48, emissive: 0x36e070, emissiveMap: crystalGlowTex(), emissiveIntensity: 1.5, roughness: 0.1, metalness: 0.05, flatShading: true, transparent: true, opacity: 0.9, envMap: caveEnv }),   /* [wave3] faceted, glowing from the root up (emissiveMap by height) */   // [realism] glowing green glass, not blown-out white
    jBat: std({ color: 0x1a1612, roughness: 0.9, side: THREE.DoubleSide }),
    jHull: std({ map: hullTex(), roughness: 0.6, side: THREE.DoubleSide }),
    jCanvasGreen: std({ map: tentTex([70, 82, 52], 31), roughness: 1, side: THREE.DoubleSide }),
    jLampOn: std({ color: 0xfff0c8, emissive: 0xffd890, emissiveIntensity: 2.5 }),        // the cave's bulbs (always on)
    jLampOut: std({ color: 0xe8e0c8, emissive: 0xffd890, emissiveIntensity: 0, roughness: 0.3 }),   // outdoor lamps: lit at dusk (the map's anims)
    jBulbs: std({ color: 0xe8e0c8, emissive: 0xffd890, emissiveIntensity: 0, roughness: 0.3 }),     // the camp's bulb string (on the generator)
    jRedLed: std({ color: 0x401010, emissive: 0xff2010, emissiveIntensity: 0 }),
    jFlame: new THREE.MeshBasicMaterial({ map: flameTex(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false }),
    jEmber: std({ map: emberTex(), emissiveMap: null, emissive: 0xff6a20, emissiveIntensity: 0.6, roughness: 1 }),
    jTemple: std({ ...templeTex(37), color: 0xd0d0c0, roughness: 0.95 }),   /* [design] */
    jFlag: std({ ...flags, color: 0xc4c2b4, roughness: 0.92 }),   /* [design] greyer: it read as yellow tile in the sun */
    jCliff: std({ ...cave, color: 0xc8beac, roughness: 0.9 }),   // ([fix100] its maps are cloned + tiled 3× below)
    jFridge: std({ map: propTex('fridge'), roughness: 0.35 }),
    jCooler: std({ map: propTex('cooler'), roughness: 0.5 }),
    jGen: std({ map: propTex('generator'), roughness: 0.55, metalness: 0.2 }),
    jDrumRed: std({ map: propTex('drumRed'), roughness: 0.6, metalness: 0.3 }),
    jDrumBlue: std({ map: propTex('drumBlue'), roughness: 0.6, metalness: 0.3 }),
    jDrumRust: std({ map: propTex('drumRust'), roughness: 0.75, metalness: 0.3 }),
    jPlane: std({ map: planeTex(), roughness: 0.55, metalness: 0.5, side: THREE.DoubleSide }),
    jShelf: std({ map: K.TX.paintedMetalTexture([150, 152, 146]), roughness: 0.5, metalness: 0.5 }),
    jMetalDark: std({ map: K.TX.paintedMetalTexture([56, 60, 62]), roughness: 0.55, metalness: 0.5 }),
    jTarp: std({ map: tentTex([40, 70, 130], 41), roughness: 0.7, side: THREE.DoubleSide }),
    jRuinDark: std({ ...stone, color: 0x888070, roughness: 1 }),
    // [realism] standing water on the mud paths (mirror-smooth, the env sky in it), river mist, waterfall spray
    jPuddle: new THREE.MeshStandardMaterial({ color: 0x3a3022, roughness: 0.03, metalness: 0.0, envMapIntensity: 2.8,   /* [gfx] (was 0x1c1710 / 1.4: a black hole, now it shows the sky) */ alphaMap: puddleTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    jMist: new THREE.MeshBasicMaterial({ color: 0xdfe8e4, alphaMap: mistTex(), transparent: true, depthWrite: false, opacity: 0.4, vertexColors: true, side: THREE.DoubleSide }),
    jSpray: new THREE.PointsMaterial({ color: 0xeef4f2, size: 3.8, sizeAttenuation: true, transparent: true, depthWrite: false, opacity: 0.13, alphaMap: (() => { const t = canvas(64, 64, (g, w) => { const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); gr.addColorStop(0, '#fff'); gr.addColorStop(0.5, '#777'); gr.addColorStop(1, '#000'); g.fillStyle = gr; g.fillRect(0, 0, w, w); }, false); return t; })() }),
  };
  M.jFall.map.wrapS = M.jFall.map.wrapT = THREE.RepeatWrapping; M.jFall.map.repeat.set(1, 2);
  // [fix100] the cliff crags are unit icosahedra scaled up to ~6 m: tile their rock 3× (clones share the image) so it isn't smeared
  for (const k of ['map', 'normalMap', 'roughnessMap']) if (M.jCliff[k]) { M.jCliff[k] = M.jCliff[k].clone(); M.jCliff[k].repeat.set(3, 2.5); M.jCliff[k].needsUpdate = true; }
  M.jEmber.emissiveMap = M.jEmber.map;
  Object.assign(K.MAT, M);
  Object.assign(K.TILE, { jStone: 2.2, jStone2: 2.2, jCave: 4.5, jCaveWet: 7, jCaveFloor: 2.5, jTent: 2, jTent2: 2, jTentBlue: 2, jThatch: 2, jPole: 2, jRope: 0.5, jSand: 6, jRuinDark: 3.2, jFlag: 5, jTemple: 3.2, jCliff: 2.8, jShelf: 1.5, jMetalDark: 1.5, jCanvasGreen: 2, jTarp: 2 });
  const G = {
    giant: [giantTree(3, 26), giantTree(8, 30), giantTree(14, 22), giantTree(19, 28), giantTree(27, 24), giantTree(33, 32), giantTree(41, 25)],
    mid: [giantTree(52, 13, true), giantTree(57, 15, true), giantTree(63, 11, true), giantTree(68, 14, true)],
    head: carvedHead(),
    palm: [palmTree(5), palmTree(9), palmTree(12)],
    fern: [fern(31), fern(37, 7, 1.8)],
    bigLeaf: bigLeafPlant(41),
    stalac: [dripstone(1), dripstone(2)], stalag: dripstone(3, true),
    crystal: crystals(7), bat: batGeo(), boat: boatGeos(),
    tent: tentGeo(3.6, 4.4, 1.5, 2.6), tentBig: tentGeo(5.2, 7.0, 1.8, 3.2),
    leafClump: (() => { const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let q = 0; q < p.count; q++) { const x = p.getX(q), y = p.getY(q), z = p.getZ(q), n = 1 + 0.22 * Math.sin(x * 5 + y * 3) * Math.cos(z * 4 - x * 2); p.setXYZ(q, x * n, y * n * 0.7, z * n); } g.computeVertexNormals(); return g; })(),
    vineCard: new THREE.PlaneGeometry(1.4, 1).translate(0, -0.5, 0),
    pole: new THREE.CylinderGeometry(0.09, 0.11, 1, 8).translate(0, 0.5, 0),
    plank: new THREE.BoxGeometry(1, 0.05, 0.22),
    rope: new THREE.CylinderGeometry(0.025, 0.025, 1, 5).rotateX(Math.PI / 2),
    drum: new THREE.CylinderGeometry(0.29, 0.29, 0.88, 16).translate(0, 0.44, 0),
    log: new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, true).rotateZ(Math.PI / 2),
    logEnds: merge([new THREE.CircleGeometry(0.5, 12).rotateY(Math.PI / 2).translate(0.5, 0, 0), new THREE.CircleGeometry(0.5, 12).rotateY(-Math.PI / 2).translate(-0.5, 0, 0)]),
    skull: new THREE.SphereGeometry(0.1, 8, 6).scale(1, 0.9, 1.15),
  };
  KIT = { K, M, G, signTex, merge };
  return KIT;
}

// ---------------------------------------------------------------- designed fronts (decor.js): the expedition's own cells
// lab bench cupboards, reagent shelves, supply shelves, an olive footlocker, stencilled crates, a steel gun cabinet,
// a topo map, a two-burner camp stove, a canvas cot. One atlas → one material for all of them.
import { decor, P2 as S, XCELLS } from './decor.js';
const JCELLS = [
  ['olive', (g, w, h, r) => { g.fillStyle = '#4e5a38'; g.fillRect(0, 0, w, h); S.speck(g, 0, 0, w, h, 1500, ['rgba(0,0,0,0.12)', 'rgba(255,255,255,0.06)'], r, 2); }, { rough: 0.7, metal: 0.2 }],
  ['labBench', (g, w, h, r) => {   // grey lab cupboards: two doors, a drawer row, hazard labels
    g.fillStyle = '#b8bcbc'; g.fillRect(0, 0, w, h);
    S.bevel(g, 3, 3, w - 6, h * 0.22 - 4, 2, 0.3); S.bar(g, w * 0.35, h * 0.1, w * 0.3, 5);
    for (const x0 of [0, w / 2]) { S.bevel(g, x0 + 3, h * 0.24, w / 2 - 6, h * 0.74, 2, 0.3); S.bar(g, x0 + (x0 ? 10 : w / 2 - 16), h * 0.3, h * 0.2, 5, true); }
    g.fillStyle = '#f0d020'; g.beginPath(); g.moveTo(w * 0.25, h * 0.45); g.lineTo(w * 0.33, h * 0.6); g.lineTo(w * 0.17, h * 0.6); g.fill(); S.text(g, '!', w * 0.25, h * 0.56, h * 0.08, '#111');
    g.fillStyle = '#fff'; g.fillRect(w * 0.6, h * 0.45, w * 0.28, h * 0.12); S.text(g, 'SOLVENTS', w * 0.74, h * 0.51, h * 0.05, '#a01010');
    S.speck(g, 0, 0, w, h, 400, ['rgba(60,50,30,0.15)'], r, 4);
  }, { rough: 0.5, metal: 0.3 }],
  ['reagents', (g, w, h, r) => {   // a shelf bay of reagent bottles, specimen jars, boxes of gloves
    g.fillStyle = '#5a5e5a'; g.fillRect(0, 0, w, h);
    for (let j = 0; j < 4; j++) { const y1 = (j + 1) * h / 4; g.fillStyle = '#9aa09a'; g.fillRect(0, y1 - 5, w, 5);
      let x = 3; while (x < w - 12) { const k = r(); let bw, bh;
        if (k < 0.4) { bw = 12; bh = h / 4 * 0.55; g.fillStyle = r() < 0.5 ? '#7a3a10' : '#2a5a2a'; g.fillRect(x, y1 - 5 - bh, bw, bh); g.fillStyle = '#111'; g.fillRect(x + 3, y1 - 5 - bh - 6, bw - 6, 7); g.fillStyle = '#f4f0e0'; g.fillRect(x + 1, y1 - 5 - bh * 0.6, bw - 2, bh * 0.3); }
        else if (k < 0.65) { bw = 20; bh = h / 4 * 0.6; g.fillStyle = 'rgba(200,220,200,0.6)'; g.fillRect(x, y1 - 5 - bh, bw, bh); g.fillStyle = ['#8aa040', '#c8a060', '#6a8a6a'][(r() * 3) | 0]; g.fillRect(x + 2, y1 - 5 - bh * 0.7, bw - 4, bh * 0.68); g.fillStyle = '#ddd'; g.fillRect(x, y1 - 5 - bh - 4, bw, 5); }
        else { bw = 28; bh = h / 4 * 0.4; g.fillStyle = ['#2a6ac8', '#f0f0f0', '#e8b020'][(r() * 3) | 0]; g.fillRect(x, y1 - 5 - bh, bw, bh); g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(x + 3, y1 - 5 - bh * 0.6, bw - 6, bh * 0.2); }
        x += bw + 2; } }
  }, { rough: 0.35, metal: 0.1 }],
  ['supplies', (g, w, h, r) => {   // expedition supplies: ration boxes, rice sacks, water bottles, rope, fuel cans
    g.fillStyle = '#3a3a34'; g.fillRect(0, 0, w, h);
    for (let j = 0; j < 4; j++) { const y1 = (j + 1) * h / 4; g.fillStyle = '#7a7e70'; g.fillRect(0, y1 - 6, w, 6);
      let x = 3; while (x < w - 12) { const k = r(); let bw, bh;
        if (k < 0.35) { bw = 34; bh = h / 4 * 0.6; g.fillStyle = '#b89a68'; g.fillRect(x, y1 - 6 - bh, bw, bh); g.fillStyle = 'rgba(40,30,20,0.8)'; g.font = 'bold 8px Helvetica'; g.textAlign = 'center'; g.fillText('RATIONS', x + bw / 2, y1 - 6 - bh * 0.5); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y1 - 6 - bh * 0.85, bw, 2); }
        else if (k < 0.55) { bw = 30; bh = h / 4 * 0.7; g.fillStyle = '#e0d4b0'; g.beginPath(); g.moveTo(x, y1 - 6); g.lineTo(x + 4, y1 - 6 - bh); g.lineTo(x + bw - 4, y1 - 6 - bh); g.lineTo(x + bw, y1 - 6); g.fill(); g.fillStyle = '#2a6a3a'; g.fillRect(x + 6, y1 - 6 - bh * 0.6, bw - 12, 6); }
        else if (k < 0.8) { bw = 10; bh = h / 4 * 0.6; g.fillStyle = 'rgba(160,200,230,0.8)'; g.fillRect(x, y1 - 6 - bh, bw, bh); g.fillStyle = '#2a6ac8'; g.fillRect(x, y1 - 6 - bh * 0.6, bw, bh * 0.2); g.fillStyle = '#eee'; g.fillRect(x + 3, y1 - 6 - bh - 4, bw - 6, 5); }
        else { bw = 24; bh = h / 4 * 0.5; g.fillStyle = '#c8a040'; g.beginPath(); g.ellipse(x + bw / 2, y1 - 6 - bh / 2, bw / 2, bh / 2, 0, 0, 7); g.fill(); g.strokeStyle = '#8a6a20'; g.lineWidth = 1.5; for (let q = 3; q < bw / 2; q += 3) { g.beginPath(); g.ellipse(x + bw / 2, y1 - 6 - bh / 2, q, q * bh / bw, 0, 0, 7); g.stroke(); } }
        x += bw + 2; } }
  }, { rough: 0.85, metal: 0 }],
  ['footlocker', (g, w, h, r) => {   // an olive-drab trunk: stencils, latches, corner caps, a name tape
    g.fillStyle = '#4e5a38'; g.fillRect(0, 0, w, h); S.speck(g, 0, 0, w, h, 1500, ['rgba(0,0,0,0.15)', 'rgba(255,255,255,0.06)'], r, 2); S.bevel(g, 0, 0, w, h, 5, 0.35);
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(0, h * 0.22, w, 3);
    for (const x of [w * 0.2, w * 0.8]) { g.fillStyle = '#b8b8a8'; g.fillRect(x - 10, h * 0.16, 20, 24); g.fillStyle = '#333'; g.fillRect(x - 4, h * 0.24, 8, 8); }
    g.fillStyle = '#a8a898'; for (const [x, y] of [[0, 0], [w - 20, 0], [0, h - 20], [w - 20, h - 20]]) g.fillRect(x, y, 20, 20);
    S.text(g, 'HALVORSEN EXP.', w / 2, h * 0.5, h * 0.11, 'rgba(230,226,200,0.85)', 'center', 'bold', 'Impact, Arial Black, sans-serif', w * 0.85);
    S.text(g, 'RIO VERDE · FIELD 3', w / 2, h * 0.68, h * 0.07, 'rgba(230,226,200,0.7)', 'center', 'bold', undefined, w * 0.8);
  }, { rough: 0.7, metal: 0.2 }],
  ['crate', (g, w, h, r) => {   // a stencilled wooden supply crate side
    S.grain(g, 0, 0, w, h, r, [168, 132, 84], false); for (let i = 1; i < 5; i++) { g.fillStyle = 'rgba(60,40,20,0.6)'; g.fillRect(0, i * h / 5, w, 2); }
    g.fillStyle = '#7a5a34'; g.fillRect(0, 0, w, 14); g.fillRect(0, h - 14, w, 14); g.fillRect(0, 0, 14, h); g.fillRect(w - 14, 0, 14, h);
    g.save(); g.translate(w / 2, h / 2); g.rotate(-0.6); g.fillStyle = '#7a5a34'; g.fillRect(-w * 0.7, -7, w * 1.4, 14); g.restore();
    S.text(g, 'FRAGILE', w / 2, h * 0.3, h * 0.12, 'rgba(160,20,10,0.8)', 'center', 'bold', 'Impact, Arial Black, sans-serif');
    S.text(g, 'LAB GLASS · THIS SIDE UP', w / 2, h * 0.7, h * 0.06, 'rgba(20,20,20,0.75)', 'center', 'bold', undefined, w * 0.8);
  }, { rough: 0.85, metal: 0 }],
  ['gunCab', (g, w, h, r) => {   // a steel gun cabinet: two doors with vents, a combination dial, a ranger badge
    g.fillStyle = '#3e4a3a'; g.fillRect(0, 0, w, h);
    for (const x0 of [0, w / 2]) { S.bevel(g, x0 + 3, 3, w / 2 - 6, h - 6, 2, 0.35); for (let k = 0; k < 6; k++) { g.fillStyle = '#141814'; g.fillRect(x0 + w * 0.12, h * (0.08 + k * 0.025), w * 0.26, h * 0.012); } }
    S.knob(g, w / 2, h * 0.5, w * 0.06, '#222'); S.bar(g, w / 2 + 14, h * 0.45, h * 0.12, 6, true);
    g.fillStyle = '#c8a040'; g.beginPath(); g.arc(w * 0.25, h * 0.35, w * 0.07, 0, 7); g.fill(); S.text(g, 'PARK RANGER', w * 0.25, h * 0.45, h * 0.035, '#e8e0c0');
  }, { rough: 0.45, metal: 0.5 }],
  ['map', (g, w, h, r) => {   // a topographic map pinned up, the route marked in red
    g.fillStyle = '#e8e0c4'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 18; i++) { g.strokeStyle = `rgba(150,100,50,${0.3 + r() * 0.3})`; g.lineWidth = 1; g.beginPath(); const cx = w * (0.3 + r() * 0.4), cy = h * (0.3 + r() * 0.4), rad = 10 + i * 6; g.ellipse(cx, cy, rad, rad * 0.7, r(), 0, 7); g.stroke(); }
    g.strokeStyle = '#3a7ac8'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, h * 0.8); g.bezierCurveTo(w * 0.3, h * 0.6, w * 0.5, h * 0.9, w, h * 0.4); g.stroke();
    g.strokeStyle = '#c81a1a'; g.lineWidth = 3; g.setLineDash([8, 6]); g.beginPath(); g.moveTo(w * 0.15, h * 0.9); g.lineTo(w * 0.4, h * 0.55); g.lineTo(w * 0.7, h * 0.25); g.stroke(); g.setLineDash([]);
    g.fillStyle = '#c81a1a'; g.beginPath(); g.arc(w * 0.7, h * 0.25, 7, 0, 7); g.fill(); S.text(g, 'CAVE?', w * 0.7, h * 0.17, 14, '#c81a1a');
    g.strokeStyle = '#333'; g.lineWidth = 3; g.strokeRect(2, 2, w - 4, h - 4); S.text(g, 'RIO VERDE  1:25 000', w / 2, h * 0.06, 13, '#333');
  }, { rough: 0.9, metal: 0 }],
  ['stove', (g, w, h, r) => {   // a two-burner camp stove seen from above, a kettle ring
    g.fillStyle = '#2a5a2a'; g.fillRect(0, 0, w, h); S.bevel(g, 0, 0, w, h, 6, 0.35); g.fillStyle = '#1a1a1a'; g.fillRect(w * 0.06, h * 0.1, w * 0.88, h * 0.8);
    for (const cx of [0.28, 0.72]) { g.strokeStyle = '#606060'; g.lineWidth = 4; g.beginPath(); g.arc(w * cx, h / 2, w * 0.16, 0, 7); g.stroke(); g.fillStyle = '#3a3a3a'; g.beginPath(); g.arc(w * cx, h / 2, w * 0.07, 0, 7); g.fill(); for (let k = 0; k < 4; k++) { g.save(); g.translate(w * cx, h / 2); g.rotate(k * Math.PI / 2); g.fillStyle = '#707070'; g.fillRect(-3, -w * 0.2, 6, w * 0.12); g.restore(); } }
  }, { rough: 0.5, metal: 0.4 }],
  ['tools', ...XCELLS.tools],
];
let JD = null;
export function jungleDecor(K) { const D = decor(K); if (!JD || JD.D !== D) JD = { D, JA: D.atlas('jungle', JCELLS) }; return JD; }


// [gfx] THE RAINFOREST FLOOR IS WET: patches of soaked leaf litter and mud that shine (low roughness, darker, a little
// sky in them), more of it on the trails' mud and in the hollows; a fine "drip" pattern breaks it up so it reads as
// wet leaves, not plastic. Chained onto the world's ground shader (the terrain + the endless sheet). Same on phones
// (a few noise taps, no extra textures).
export function wetFloor(K, gm) {
  if (typeof location !== 'undefined' && /[?&]nomapgfx\b/.test(location.search)) return;   // (tests: before / after)
  const prev = gm.onBeforeCompile, prevKey = gm.customProgramCacheKey ? gm.customProgramCacheKey.bind(gm) : null;
  gm.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(gm, sh, r);
    const hasMask = /vec4 m = texture2D\(mask/.test(sh.fragmentShader), hasN = /varying vec3 vWN;/.test(sh.fragmentShader);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vJW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvJW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vJW; float jWet = 0.0;
      float jh2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float jn2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(jh2(i), jh2(i+vec2(1,0)), f.x), mix(jh2(i+vec2(0,1)), jh2(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 w3 = vJW.xz;
        float n = jn2(w3 * 0.11) * 0.6 + jn2(w3 * 0.37 + 5.0) * 0.4;
        float mudK = ${hasMask ? 'clamp(m.g * 1.4 + m.r * 0.5, 0.0, 1.0)' : '0.0'};
        jWet = smoothstep(0.45, 0.75, n + mudK * 0.3);
        ${hasN ? 'jWet *= smoothstep(0.7, 0.95, vWN.y);' : ''}
        jWet *= 0.55 + 0.45 * jn2(w3 * 2.3);                       // broken up: wet leaves, drier ones on top
        diffuseColor.rgb *= mix(1.0, 0.58, jWet);                  // soaked: darker, richer
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.95, 1.0, 0.9), jWet);
      }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = mix(roughnessFactor, 0.72, jWet);`);
  };
  gm.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|gfx-jwet';
  gm.needsUpdate = true;
}

// ---------------------------------------------------------------- [details] village backyards (Rio Verde's huts)
// the things people leave out behind a jungle hut: a chicken pen and its coop, a hammock between posts, rain barrels,
// stacked firewood, a laundry line, dugout canoes pulled up on the bank, a fishing net drying on a rack, banana
// trees, a lean-to of rusty corrugated tin. Textures are drawn once; geometry is built once and instanced/merged.
function tinTex(seed) {   // [details] corrugated tin, rust bleeding from the nail lines and the lower edge
  const r = rng(seed);
  return canvas(256, 256, (g, w, h) => {
    for (let x = 0; x < w; x++) { const s = 0.5 + 0.5 * Math.sin(x / w * Math.PI * 2 * 16); g.fillStyle = rgba([150, 152, 148], 0.72 + s * 0.42); g.fillRect(x, 0, 1, h); }
    blot(g, w, h, 26, 'rgba(120,64,28,0.55)', 10, 46, r); blot(g, w, h, 14, 'rgba(70,40,20,0.5)', 6, 22, r);
    for (let k = 0; k < 70; k++) { const x = r() * w, y = r() * h * 0.4, L = 20 + r() * 120; const gr = g.createLinearGradient(x, y, x, y + L); gr.addColorStop(0, 'rgba(110,58,24,0.55)'); gr.addColorStop(1, 'rgba(110,58,24,0)'); g.fillStyle = gr; g.fillRect(x, y, 1 + r() * 3, L); }
    const gr = g.createLinearGradient(0, h * 0.75, 0, h); gr.addColorStop(0, 'rgba(96,52,22,0)'); gr.addColorStop(1, 'rgba(96,52,22,0.75)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    for (const y of [10, h / 2, h - 10]) for (let x = 8; x < w; x += 32) { g.fillStyle = 'rgba(40,30,20,0.9)'; g.beginPath(); g.arc(x, y, 2, 0, 7); g.fill(); }
  });
}
function netTex() {   // [details] a knotted fishing net (alpha: the cord only) with cork floats along the top
  return canvas(256, 256, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(70,74,58,1)'; g.lineWidth = 2;
    for (let k = -w; k < w * 2; k += 16) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + h, h); g.stroke(); g.beginPath(); g.moveTo(k, 0); g.lineTo(k - h, h); g.stroke(); }
    g.fillStyle = 'rgba(58,60,46,1)'; for (let x = 0; x < w; x += 8) for (let y = 0; y < h; y += 8) if (((x + y) / 8) % 2 === 0) g.fillRect(x - 1.5, y - 1.5, 3, 3);
    g.fillStyle = '#c89a52'; for (let x = 16; x < w; x += 42) { g.beginPath(); g.ellipse(x, 8, 10, 6, 0, 0, 7); g.fill(); }
    g.strokeStyle = '#8a8270'; g.lineWidth = 3; g.beginPath(); g.moveTo(0, 8); g.lineTo(w, 8); g.stroke();
  });
}
function wireTex() {   // [details] hexagonal chicken wire (alpha)
  return canvas(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(150,150,140,1)'; g.lineWidth = 1.4;
    const s = 8; for (let y = 0; y <= h; y += s * 1.5) for (let x = 0; x <= w; x += s * 1.732) for (const ox of [0, s * 0.866]) { const cx = x + (Math.round(y / (s * 1.5)) % 2 ? ox : 0), cy = y; g.beginPath(); for (let i = 0; i <= 6; i++) { const a = i / 6 * Math.PI * 2 + Math.PI / 6; g.lineTo(cx + Math.cos(a) * s, cy + Math.sin(a) * s); } g.stroke(); }
  });
}
function featherTex(base, seed) {   // [details] overlapping feather scallops, darker tips
  const r = rng(seed);
  return canvas(128, 128, (g, w, h) => {
    g.fillStyle = rgba(base, 0.85); g.fillRect(0, 0, w, h);
    for (let y = -6; y < h + 6; y += 7) for (let x = (y / 7 % 2) * 5; x < w + 6; x += 10) { const v = 0.85 + r() * 0.35; g.fillStyle = rgba(base, v); g.beginPath(); g.ellipse(x, y, 6, 7, 0, 0, Math.PI); g.fill(); g.strokeStyle = rgba(base, 0.55, 0.6); g.lineWidth = 1; g.beginPath(); g.arc(x, y, 6, 0.2, Math.PI - 0.2); g.stroke(); }
  });
}
function bananaLeafTex(seed) {   // [details] a long paddle leaf: pale midrib, fine side veins, wind-torn slits, dry brown edges
  const r = rng(seed);
  return canvas(128, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    const half = y => w * 0.46 * Math.pow(Math.sin(Math.min(1, (y / h) * 1.05 + 0.02) * Math.PI), 0.45);
    for (let y = 0; y < h; y += 2) { const hw = half(y), v = 0.85 + 0.15 * Math.sin(y * 0.3); const torn = r() < 0.05; if (torn) { y += 2 + r() * 4; continue; }
      g.fillStyle = rgba([78, 128, 44], v); g.fillRect(w / 2 - hw, y, hw * 2, 2);
      g.fillStyle = 'rgba(120,96,48,0.8)'; g.fillRect(w / 2 - hw, y, 3, 2); g.fillRect(w / 2 + hw - 3, y, 3, 2); }
    g.globalCompositeOperation = 'source-atop';
    for (let y = 0; y < h; y += 5) { g.strokeStyle = 'rgba(40,80,26,0.35)'; g.lineWidth = 1; g.beginPath(); g.moveTo(w / 2, y); g.lineTo(0, y + 18); g.moveTo(w / 2, y); g.lineTo(w, y + 18); g.stroke(); }
    blot(g, w, h, 8, 'rgba(150,130,60,0.35)', 10, 30, r);
    g.fillStyle = 'rgba(200,214,150,0.95)'; g.fillRect(w / 2 - 2.5, 0, 5, h);
    g.globalCompositeOperation = 'source-over';
  });
}
function laundryTex() {   // [details] four garments in a 2×2 atlas (alpha = their outline): a red shirt, jeans, a striped towel, a sarong
  const r = rng(73);
  return canvas(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    const weave = (x, y, w, h, c) => { for (let k = 0; k < 200; k++) { g.fillStyle = rgba(c, 0.8 + r() * 0.3, 0.35); g.fillRect(x + r() * w, y + r() * h, 1 + r() * 3, 1); } };
    // shirt (top-left)
    g.fillStyle = '#9a3a2c'; g.beginPath(); g.moveTo(30, 8); g.lineTo(98, 8); g.lineTo(124, 34); g.lineTo(108, 50); g.lineTo(98, 40); g.lineTo(98, 122); g.lineTo(30, 122); g.lineTo(30, 40); g.lineTo(20, 50); g.lineTo(4, 34); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(30,20,20,0.35)'; g.lineWidth = 2; for (let x = 36; x < 98; x += 10) { g.beginPath(); g.moveTo(x, 10); g.lineTo(x, 120); g.stroke(); } for (let y = 16; y < 120; y += 10) { g.beginPath(); g.moveTo(30, y); g.lineTo(98, y); g.stroke(); }
    g.fillStyle = '#e8e0d0'; g.fillRect(60, 8, 8, 80);
    // jeans (top-right)
    g.fillStyle = '#3c5476'; g.beginPath(); g.moveTo(148, 6); g.lineTo(236, 6); g.lineTo(240, 124); g.lineTo(204, 124); g.lineTo(192, 46); g.lineTo(180, 124); g.lineTo(144, 124); g.closePath(); g.fill(); weave(144, 6, 96, 118, [90, 110, 140]);
    g.fillStyle = '#2c3e58'; g.fillRect(148, 6, 88, 8);
    // towel (bottom-left)
    for (let y = 134; y < 250; y += 4) { g.fillStyle = ((y - 134) / 4 | 0) % 7 < 2 ? '#2f6a8a' : '#e6dcc4'; g.fillRect(8, y, 112, 4); } weave(8, 134, 112, 116, [200, 190, 170]);
    // sarong (bottom-right): orange-yellow print
    g.fillStyle = '#c88a2a'; g.fillRect(136, 132, 112, 118); for (let k = 0; k < 30; k++) { g.fillStyle = r() < 0.5 ? 'rgba(120,40,20,0.7)' : 'rgba(240,210,120,0.7)'; g.beginPath(); g.arc(136 + r() * 112, 132 + r() * 118, 3 + r() * 6, 0, 7); g.fill(); }
  });
}
function hammockTex() {   // [details] a woven cotton hammock: bright warp stripes, faded by sun, frayed weft
  const r = rng(77), cols = [[170, 60, 40], [220, 170, 60], [60, 110, 90], [230, 220, 190], [50, 70, 120]];
  return canvas(128, 256, (g, w, h) => {
    let x = 0; while (x < w) { const c = cols[(r() * cols.length) | 0], bw = 4 + r() * 14; g.fillStyle = rgba(c, 0.8); g.fillRect(x, 0, bw, h); x += bw; }
    for (let y = 0; y < h; y += 2) { g.fillStyle = `rgba(255,255,255,${0.04 + r() * 0.06})`; g.fillRect(0, y, w, 1); }
    blot(g, w, h, 10, 'rgba(60,50,30,0.18)', 10, 40, r);
  });
}
function dugoutTex() {   // [details] an adzed hardwood dugout: grain along the length, tool marks, a faded blue band under the rim
  const r = rng(79);
  return canvas(512, 128, (g, w, h) => {
    g.fillStyle = '#5a4430'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 260; k++) { const y = r() * h; g.strokeStyle = rgba([r() < 0.5 ? 40 : 96, r() < 0.5 ? 30 : 74, 22], 1, 0.35); g.lineWidth = 1 + r() * 2; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(w * 0.3, y + (r() - 0.5) * 8, w * 0.6, y + (r() - 0.5) * 8, w, y); g.stroke(); }
    for (let k = 0; k < 120; k++) { g.fillStyle = 'rgba(30,22,14,0.25)'; g.beginPath(); g.ellipse(r() * w, r() * h, 6 + r() * 8, 2, 0, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(58,96,120,0.75)'; g.fillRect(0, 4, w, 12); g.fillStyle = 'rgba(200,190,160,0.5)'; g.fillRect(0, 16, w, 3);
    blot(g, w, h, 20, 'rgba(110,100,70,0.3)', 10, 30, r);
  });
}

// a dugout canoe hull (length L along x, open top, pointed raised ends); uv u along, v round. DoubleSide material.
function canoeGeo(L = 5.2, B = 0.42, D = 0.36) {
  const nu = 24, nv = 8, pos = [], uv = [], idx = [];
  for (let i = 0; i <= nu; i++) {
    const u = i / nu, x = (u - 0.5) * L, s = Math.pow(Math.sin(Math.PI * Math.min(0.999, Math.max(0.001, u))), 0.55), rise = Math.pow(Math.abs(u - 0.5) * 2, 4) * 0.16;
    for (let j = 0; j <= nv; j++) { const a = Math.PI * j / nv; pos.push(x, rise + D * (1 - s * Math.sin(a)) - D, B * s * Math.cos(a)); uv.push(u, 0.15 + j / nv * 0.85); }
  }
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const seats = [-0.9, 0.9].map(x => new THREE.BoxGeometry(0.22, 0.04, B * 1.6).translate(x, -0.06, 0));
  return merge([g, ...seats]);
}
// a hammock: a sagging trough of cloth, gathered at both ends (length L along x, local y up, ends at y 0)
function hammockGeo(L = 3.0, W = 0.8, sag = 0.75) {
  const g = new THREE.PlaneGeometry(L, W, 16, 6), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), t = x / (L / 2), k = 0.12 + 0.88 * Math.sqrt(Math.max(0, 1 - t * t)), z = y * k;
    p.setXYZ(i, x, -sag * (1 - t * t) + (z * z) / (W * W) * 0.9 * k, z); }
  g.computeVertexNormals(); return g;
}
// a sheet of corrugated tin w × d, the ridges running along d
function tinSheet(w, d) {
  const g = new THREE.PlaneGeometry(w, d, Math.round(w * 12), 1).rotateX(-Math.PI / 2), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(p.getX(i) / w * Math.PI * 2 * Math.round(w * 6)) * 0.018);
  g.computeVertexNormals(); return g;
}
// a static hen: body, breast, tail fan, neck + head, wings; then the comb/wattle and the beak + legs (own materials)
function henGeos(seed) {
  const r = rng(seed), peck = r() < 0.4, hy = peck ? 0.12 : 0.38, hz = peck ? 0.2 : 0.14;
  const body = new THREE.SphereGeometry(0.15, 10, 8).scale(0.9, 0.85, 1.3).translate(0, 0.24, 0);
  const tail = new THREE.ConeGeometry(0.09, 0.2, 7).scale(0.6, 1, 1.3).rotateX(-0.7).translate(0, 0.36, -0.17);
  const neck = new THREE.CylinderGeometry(0.05, 0.08, 0.16, 7).rotateX(peck ? 1.1 : 0.35).translate(0, (hy + 0.28) / 2, (hz + 0.12) / 2);
  const head = new THREE.SphereGeometry(0.055, 8, 6).scale(0.9, 1, 1.1).translate(0, hy, hz);
  const wings = [-1, 1].map(s => new THREE.SphereGeometry(0.1, 8, 6).scale(0.35, 0.7, 1.2).translate(s * 0.12, 0.25, -0.02));
  const comb = merge([new THREE.BoxGeometry(0.014, 0.045, 0.07).translate(0, hy + 0.06, hz), new THREE.SphereGeometry(0.02, 6, 4).scale(0.6, 1.2, 0.8).translate(0, hy - 0.05, hz + 0.045)]);
  const beak = new THREE.ConeGeometry(0.018, 0.05, 5).rotateX(Math.PI / 2).translate(0, hy - 0.005, hz + 0.07);
  const legs = [-1, 1].flatMap(s => [new THREE.CylinderGeometry(0.008, 0.008, 0.14, 4).translate(s * 0.045, 0.07, 0), new THREE.BoxGeometry(0.05, 0.006, 0.07).translate(s * 0.045, 0.003, 0.02)]);
  return { feather: merge([body, tail, neck, head, ...wings]), comb, yellow: merge([beak, ...legs]) };
}
// a banana plant: a leaning pseudo-stem, long torn paddle leaves arching out, a hanging bunch and the dark bud
function bananaGeos(seed) {
  const r = rng(seed), H = 2.6 + r() * 1.0, lean = V((r() - 0.5) * 0.5, 0, (r() - 0.5) * 0.5), top = V(lean.x, H, lean.z);
  const stem = taperTube([V(0, 0, 0), V(lean.x * 0.4, H * 0.5, lean.z * 0.4), top], 0.16, 0.1, 8, 1.5);
  const lv = []; for (let i = 0; i < 9; i++) { const c = arcCard(1.8 + r() * 0.8, 0.62, 0.45 + r() * 0.45, 7); c.rotateX(-0.25 - r() * 0.6); c.rotateY(i / 9 * Math.PI * 2 + r() * 0.5); c.translate(top.x, top.y - 0.1, top.z); lv.push(c); }
  const fr = [], bx = top.x + 0.25, by = H - 0.5, bz = top.z;
  for (let k = 0; k < 5; k++) for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; fr.push(new THREE.CylinderGeometry(0.025, 0.018, 0.17, 5).rotateZ(0.5).rotateY(a).translate(bx + Math.cos(a) * 0.08, by - k * 0.1, bz + Math.sin(a) * 0.08)); }
  fr.push(new THREE.CylinderGeometry(0.02, 0.02, 0.8, 5).translate(bx, by - 0.15, bz));
  const bud = new THREE.SphereGeometry(0.08, 8, 6).scale(1, 1.8, 1).translate(bx, by - 0.75, bz);
  return { stem: merge([stem, ...fr]), leaves: merge(lv), bud, h: H };
}
// split firewood stacked between end posts (L long, H high, logs 0.45 m deep): bark sides + the pale split ends
function woodStackGeos(L = 2.0, H = 1.0, seed = 83) {
  const r = rng(seed), side = [], ends = [];
  for (let y = 0.07; y < H; y += 0.13) for (let x = -L / 2 + 0.08; x < L / 2 - 0.05; x += 0.15 + r() * 0.02) {
    const rad = 0.06 + r() * 0.02, yy = y + (r() - 0.5) * 0.02, sk = (r() - 0.5) * 0.06, len = 0.42 + r() * 0.08, rot = r() * 6;
    const c = new THREE.CylinderGeometry(rad, rad, len, 5, 1, true).rotateY(rot).rotateX(Math.PI / 2).translate(x + sk, yy, (r() - 0.5) * 0.04); side.push(c);
    for (const s of [-1, 1]) ends.push(new THREE.CircleGeometry(rad, 5).rotateZ(rot).rotateY(s > 0 ? 0 : Math.PI).translate(x + sk, yy, s * len / 2));
  }
  return { side: merge(side), ends: merge(ends) };
}
let VK = null;
export function villageKit(K) {
  if (VK && VK.K === K) return VK;
  const std = o => new THREE.MeshStandardMaterial({ roughness: 0.85, ...o });
  const leafy = (map, color = 0xffffff) => { const m = std({ map, color, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.6 }); const L = K.MAT.leaves; if (L && L.onBeforeCompile) { m.onBeforeCompile = L.onBeforeCompile; m.userData.pk = (L.userData.pk || 'fol') + 'jban'; m.customProgramCacheKey = () => m.userData.pk; m.alphaToCoverage = true; } return m; };
  const M = {
    vTin: std({ map: tinTex(87), roughness: 0.55, metalness: 0.45, side: THREE.DoubleSide }),
    vNet: std({ map: netTex(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 }),
    vWire: std({ map: wireTex(), alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.5 }),
    vHenBrown: std({ map: featherTex([140, 82, 40], 89), roughness: 0.95 }),
    vHenWhite: std({ map: featherTex([220, 212, 196], 91), roughness: 0.95 }),
    vHenBlack: std({ map: featherTex([44, 40, 36], 93), roughness: 0.8 }),
    vComb: std({ color: 0x8a1a12, roughness: 0.7 }),
    vYellow: std({ color: 0xb88a2a, roughness: 0.7 }),
    vBanana: leafy(bananaLeafTex(95)),
    vBananaStem: std({ map: K.TX.barkTexture('pine'), color: 0x8a9a5a, roughness: 0.9 }),
    vBud: std({ color: 0x4a1622, roughness: 0.6 }),
    vLaundry: std({ map: laundryTex(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 1 }),
    vHammock: std({ map: hammockTex(), side: THREE.DoubleSide, roughness: 1 }),
    vDugout: std({ map: dugoutTex(), side: THREE.DoubleSide, roughness: 0.85 }),
    vWater: std({ color: 0x14180e, roughness: 0.05, metalness: 0.2 }),
  };
  M.vTin.map.repeat.set(1, 1);
  const hens = [henGeos(1), henGeos(2), henGeos(3)];
  const laundry = (() => {   // one garment per atlas cell: hung by the top edge, a slight belly in the wind
    const out = []; let x = -2.4;
    for (const [c, w, h] of [[0, 0.7, 0.75], [1, 0.55, 0.95], [2, 0.6, 0.85], [3, 0.95, 0.8], [0, 0.7, 0.75], [2, 0.6, 0.85]]) {
      const g = new THREE.PlaneGeometry(w, h, 3, 3).translate(x + w / 2, -h / 2, 0), p = g.attributes.position, uv = g.attributes.uv, u0 = (c % 2) * 0.5, v0 = c < 2 ? 0.5 : 0;
      for (let i = 0; i < p.count; i++) { const lx = (p.getX(i) - x) / w, ly = -p.getY(i) / h; p.setZ(i, Math.sin(lx * Math.PI) * 0.06 * ly); uv.setXY(i, u0 + uv.getX(i) * 0.5, v0 + uv.getY(i) * 0.5); }
      g.computeVertexNormals(); out.push(g); x += w + 0.12;
    }
    return merge(out);
  })();
  const G = { canoe: canoeGeo(), hammock: hammockGeo(), tin: tinSheet(3.4, 2.6), tinSmall: tinSheet(1.8, 1.4), hens, banana: [bananaGeos(5), bananaGeos(11)], wood: woodStackGeos(), woodSmall: woodStackGeos(1.2, 0.7, 97), laundry,
    net: (() => { const g = new THREE.PlaneGeometry(2.6, 1.6, 10, 6), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, Math.sin(x * 2.3) * 0.06 + Math.cos(y * 3 + x) * 0.04); p.setY(i, y - 0.12 * Math.cos(x / 1.3 * Math.PI / 2)); } g.computeVertexNormals(); return g; })(),
    wire: new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), disc: new THREE.CircleGeometry(0.27, 14).rotateX(-Math.PI / 2) };
  M.vWire.map.repeat.set(1, 1);
  VK = { K, M, G };
  return VK;
}

// ================================================================ [wave3] the jungle's wildlife: capuchin monkeys
// sitting on the big trees' low limbs, scarlet / blue-and-gold macaws perched along them, caimans basking on the
// river banks. Shaped primitives merged per animal, coloured by vertex colours (linear, from sRGB hexes) over one
// fur / scale texture; the head, tail and the caiman's jaw are their own meshes for a couple of rotations a frame.
function wildFurTex() {
  const r = rng(301);
  return canvas(128, 128, (g, w, h) => {
    g.fillStyle = '#d0d0d0'; g.fillRect(0, 0, w, h); g.lineCap = 'round';
    for (let i = 0; i < 2600; i++) { const x = r() * w, y = r() * h, a = 1.4 + (r() - 0.5) * 0.6, l = 2 + r() * 5; g.strokeStyle = r() < 0.5 ? `rgba(60,60,60,${0.2 + r() * 0.3})` : `rgba(255,255,255,${0.2 + r() * 0.3})`; g.lineWidth = 0.6 + r() * 0.8; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  });
}
function scaleTex() {   // caiman hide: rows of rectangular scutes, dark seams, a wet mottle
  const r = rng(303);
  return canvas(128, 128, (g, w, h) => {
    g.fillStyle = '#b8b8b0'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 10) for (let x = (y / 10) % 2 ? 6 : 0; x < w; x += 12) { const k = 150 + r() * 80 | 0; g.fillStyle = `rgb(${k},${k},${k - 6})`; g.fillRect(x + 1, y + 1, 10, 8); g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x + 3, y + 2, 5, 2); }
    for (let k = 0; k < 40; k++) { const x = r() * w, y = r() * h, rad = 5 + r() * 14, gr = g.createRadialGradient(x, y, 0, x, y, rad); gr.addColorStop(0, 'rgba(30,30,20,0.35)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
  });
}
let WK = null;
export function wildKit(K) {
  if (WK && WK.K === K) return WK;
  const PI = Math.PI, UP = V(0, 1, 0), lin = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
  const prep = (g, col) => { g = keep(g); g.computeVertexNormals(); const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const v = typeof col === 'function' ? col(p.getX(i), p.getY(i), p.getZ(i)) : col; c[i * 3] = v[0]; c[i * 3 + 1] = v[1]; c[i * 3 + 2] = v[2]; } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; };
  const mg = parts => { const m = mergeGeometries(parts); m.computeBoundingSphere(); return m; };
  const ell = (rx, ry, rz, x, y, z, ws = 10, hs = 8) => new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz).translate(x, y, z);
  const seg = (a, b, r0, r1, n = 7) => { const d = V().subVectors(b, a), L = d.length(); const g = new THREE.CylinderGeometry(r1, r0, L, n, 1); g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); g.translate(a.x, a.y, a.z); return g; };
  const tube = (pts, r0, r1, n = 6, S = 12) => { const cv = new THREE.CatmullRomCurve3(pts), g = new THREE.TubeGeometry(cv, S, 1, n, false), p = g.attributes.position, c = V();
    for (let i = 0; i < p.count; i++) { const t = Math.floor(i / (n + 1)) / S; cv.getPointAt(t, c); const rr = r0 + (r1 - r0) * t; p.setXYZ(i, c.x + (p.getX(i) - c.x) * rr, c.y + (p.getY(i) - c.y) * rr, c.z + (p.getZ(i) - c.z) * rr); } return g; };
  const DARK = lin(0x141210), std = o => new THREE.MeshStandardMaterial({ roughness: 0.9, vertexColors: true, ...o });
  const M = { wFur: std({ map: wildFurTex(), roughness: 0.95 }), wFeather: std({ roughness: 0.55 }), wHide: std({ map: scaleTex(), roughness: 0.45, metalness: 0.05 }) };
  const G = {};
  // ---- the capuchin, sitting (seat on the branch top at y 0, facing +z): dark body, a cream face, throat and
  // shoulders under a black cap; knees up, one arm on a knee; the long tail hangs down behind the branch
  {
    const BR = lin(0x3a2a1e), CR = lin(0xe6d2a8), FACE = lin(0xc8a088);
    const b = [prep(ell(0.085, 0.13, 0.075, 0, 0.17, 0.005).rotateX(0.15), (x, y, z) => y > 0.2 && z > 0.02 ? CR : BR), prep(ell(0.1, 0.07, 0.09, 0, 0.06, -0.01), BR)];
    for (const s of [-1, 1]) {
      const K0 = V(s * 0.07, 0.13, 0.12);
      b.push(prep(seg(V(s * 0.06, 0.05, 0.0), K0, 0.04, 0.03), BR), prep(seg(K0, V(s * 0.06, 0.0, 0.14), 0.028, 0.022), BR), prep(ell(0.025, 0.014, 0.045, s * 0.06, 0.0, 0.17, 6, 4), DARK));
      const E = s > 0 ? V(0.11, 0.13, 0.07) : V(-0.1, 0.16, 0.1), Hd = s > 0 ? V(0.08, 0.13, 0.14) : V(-0.04, 0.14, 0.16);
      b.push(prep(seg(V(s * 0.08, 0.24, 0.01), E, 0.028, 0.022), (x, y) => y > 0.2 ? CR : BR), prep(seg(E, Hd, 0.022, 0.018), BR), prep(ell(0.022, 0.016, 0.028, Hd.x, Hd.y, Hd.z, 6, 4), DARK));
    }
    const hd = [prep(ell(0.06, 0.06, 0.055, 0, 0.03, 0), CR), prep(ell(0.063, 0.035, 0.058, 0, 0.065, -0.008), DARK), prep(ell(0.04, 0.045, 0.03, 0, 0.015, 0.04), FACE), prep(ell(0.028, 0.022, 0.025, 0, -0.012, 0.06), FACE)];
    for (const s of [-1, 1]) { hd.push(prep(ell(0.009, 0.009, 0.006, s * 0.018, 0.028, 0.066, 6, 4), DARK), prep(ell(0.012, 0.016, 0.008, s * 0.058, 0.03, -0.005, 6, 4), FACE)); }
    G.monkey = { body: mg(b), head: mg(hd), HP: V(0, 0.29, 0.02), tail: mg([prep(tube([V(0, 0, 0), V(0, -0.04, -0.1), V(0, -0.25, -0.13), V(0.01, -0.5, -0.09), V(0.04, -0.6, 0.0), V(0.03, -0.55, 0.05)], 0.022, 0.012), BR)]), TP: V(0, 0.05, -0.07) };
  }
  // ---- the macaws, perched (feet on the branch at y 0, facing +z): body, wings folded down the sides (the
  // scarlet's yellow and blue bands / the blue-and-gold's blue back), the long tail, a bare white face, hooked beak
  const macaw = (main, belly, band, flight, tailC) => {
    const b = [prep(ell(0.055, 0.095, 0.06, 0, 0.12, 0.0).rotateX(-0.3), (x, y, z) => z > 0.02 ? belly : main)];
    for (const s of [-1, 1]) b.push(prep(ell(0.018, 0.1, 0.05, 0, 0, 0).rotateX(-0.35).translate(s * 0.05, 0.1, -0.02), (x, y) => y > 0.15 ? main : y > 0.09 ? band : flight));
    b.push(prep(new THREE.ConeGeometry(0.03, 0.42, 6).scale(1, 1, 0.4).rotateX(PI - 0.35).translate(0, -0.12, -0.11), (x, y) => y < -0.18 ? flight : tailC));
    for (const s of [-1, 1]) b.push(prep(ell(0.012, 0.02, 0.016, s * 0.02, 0.012, 0.02, 6, 4), lin(0x3a3a3a)));
    const hd = [prep(ell(0.04, 0.042, 0.045, 0, 0.0, 0.0), main), prep(new THREE.ConeGeometry(0.022, 0.06, 8).rotateX(PI / 2 + 0.7).translate(0, -0.02, 0.05), lin(0xe8dcc8)), prep(ell(0.016, 0.014, 0.02, 0, -0.035, 0.035, 6, 4), DARK)];
    for (const s of [-1, 1]) { hd.push(prep(ell(0.012, 0.024, 0.026, s * 0.03, -0.004, 0.02, 6, 4), lin(0xf4f0e8)), prep(ell(0.007, 0.007, 0.006, s * 0.036, 0.008, 0.016, 6, 4), DARK)); }
    return { body: mg(b), head: mg(hd), HP: V(0, 0.215, 0.025) };
  };
  G.macaw = [macaw(lin(0xc8201a), lin(0xc8201a), lin(0xf2c21a), lin(0x2050b8), lin(0xc02018)), macaw(lin(0x1c5cb0), lin(0xf0b020), lin(0x2a78c8), lin(0x1a3a90), lin(0x2058a8))];
  // ---- the caiman, basking (belly on the ground, facing +z, ~2.1 m): a flat armoured body with rows of raised
  // scutes, legs splayed out, a long head with eyes and nostrils on top, a lower jaw that gapes, a crested tail
  {
    const BK = lin(0x4a4a34), SID = lin(0x6a6a48), BEL = lin(0xc8c09a), TOO = lin(0xece6d0), MOUTH = lin(0xd8c890);
    const b = [prep(new THREE.SphereGeometry(1, 16, 10).scale(0.24, 0.1, 0.52).translate(0, 0.11, 0.08), (x, y) => y < 0.07 ? BEL : Math.abs(x) > 0.17 ? SID : BK), prep(ell(0.14, 0.08, 0.16, 0, 0.11, 0.56), (x, y) => y < 0.06 ? BEL : BK)];
    for (let z = -0.35; z <= 0.5; z += 0.09) for (const x of [-0.11, -0.04, 0.04, 0.11]) b.push(prep(ell(0.026, 0.018, 0.034, x, 0.205 - Math.abs(x) * 0.25 - Math.max(0, Math.abs(z - 0.08) - 0.3) * 0.15, z, 5, 3), BK));
    for (const s of [-1, 1]) {
      b.push(prep(seg(V(s * 0.17, 0.09, 0.38), V(s * 0.3, 0.05, 0.47), 0.05, 0.035), SID), prep(seg(V(s * 0.3, 0.05, 0.47), V(s * 0.34, 0.015, 0.56), 0.035, 0.03), SID), prep(ell(0.05, 0.014, 0.05, s * 0.36, 0.012, 0.6, 6, 4), SID));
      b.push(prep(seg(V(s * 0.18, 0.09, -0.2), V(s * 0.33, 0.06, -0.28), 0.07, 0.045), SID), prep(seg(V(s * 0.33, 0.06, -0.28), V(s * 0.38, 0.015, -0.16), 0.045, 0.035), SID), prep(ell(0.06, 0.015, 0.06, s * 0.4, 0.012, -0.12, 6, 4), SID));
    }
    const hd = [prep(ell(0.12, 0.065, 0.13, 0, 0.02, 0.04), (x, y) => y < 0 ? BEL : BK), prep(new THREE.SphereGeometry(1, 12, 8).scale(0.085, 0.04, 0.27).translate(0, 0.0, 0.3), (x, y) => y < -0.01 ? MOUTH : BK)];
    for (const s of [-1, 1]) {
      hd.push(prep(ell(0.032, 0.026, 0.034, s * 0.055, 0.07, 0.07, 8, 6), BK), prep(ell(0.012, 0.014, 0.01, s * 0.06, 0.08, 0.1, 6, 4), lin(0x8a7a20)), prep(ell(0.012, 0.01, 0.012, s * 0.016, 0.035, 0.55, 6, 4), BK));
      for (let k = 0; k < 9; k++) { const z = 0.1 + k * 0.05; hd.push(prep(new THREE.ConeGeometry(0.008, 0.026, 4).rotateX(PI).translate(s * (0.08 - k * 0.006), -0.035, z), TOO)); }
    }
    const jaw = [prep(new THREE.SphereGeometry(1, 12, 6, 0, PI * 2, PI / 2, PI / 2).scale(0.085, 0.045, 0.3).translate(0, 0, 0.26), (x, y) => y > -0.005 ? MOUTH : BEL)];
    for (const s of [-1, 1]) for (let k = 0; k < 8; k++) jaw.push(prep(new THREE.ConeGeometry(0.007, 0.022, 4).translate(s * (0.07 - k * 0.006), 0.01, 0.12 + k * 0.05), TOO));
    const tl = tube([V(0, 0, 0), V(0, -0.02, -0.35), V(0.04, -0.06, -0.7), V(0.12, -0.08, -1.05)], 0.15, 0.02, 7); tl.scale(1, 0.75, 1);
    const tail = [prep(tl, (x, y, z) => { const t = Math.min(1, Math.max(0, -z / 1.05)); return y < -0.08 * t - (0.15 - 0.13 * t) * 0.4 ? BEL : BK; })];
    for (let k = 0; k < 12; k++) { const t = k / 12, z = -0.08 - t * 0.95, x = t * t * 0.11; for (const s of (t < 0.4 ? [-1, 1] : [0])) tail.push(prep(new THREE.ConeGeometry(0.018 * (1 - t * 0.6), 0.05 * (1 - t * 0.5), 4).translate(x + s * 0.035, 0.09 * (1 - t) + 0.01 - t * 0.07, z), BK)); }
    G.caiman = { body: mg(b), head: mg(hd), HP: V(0, 0.1, 0.64), jaw: mg(jaw), JP: V(0, -0.02, 0.06), tail: mg(tail), TP: V(0, 0.11, -0.42) };
  }
  // a low limb grown out of a big trunk (along +x from the trunk's middle): the perch
  { const pts = [V(0, -0.45, 0), V(1.2, -0.12, 0.05), V(2.6, 0.12, -0.05), V(4.2, 0.6, 0.1)], cv = new THREE.CatmullRomCurve3(pts), smp = [];
    G.limb = taperTube(pts, 0.34, 0.07, 8, 2);
    for (let i = 0; i <= 60; i++) { const t = i / 60, c = cv.getPointAt(t); smp.push([c.x, c.y, c.z, lerp(0.34, 0.07, t)]); }
    /* the limb's top surface at x along it: [y, z] (where an animal sits) */
    G.limbTop = lx => { let b = smp[0]; for (const q of smp) if (Math.abs(q[0] - lx) < Math.abs(b[0] - lx)) b = q; return [b[1] + b[3] * 0.95, b[2]]; }; }
  WK = { K, M, G };
  return WK;
}
