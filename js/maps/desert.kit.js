// Zombie_Apocalypse — DESERT VILLAGE: the building kit.
// Everything the desert map draws with: its own canvas textures (lime plaster over mud brick, sandstone, palm
// fronds, sun-bleached planks, striped awning cloth, the sand), a geometry builder that merges boxes and one-off
// shapes per material per 55 m chunk, instanced props per 40 m cell, plank doors that swing (the same door record
// world.js uses, so main.js / zombies.js open, bang on and break them), searchable containers, walkable roofs and
// stairs (W.decks / W.ramps), and the outbreak layer (chaos) — through the host's chaos() when the map system
// passes one in, or a compatible group of our own when it doesn't.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const CH = 55;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s += 0x6D2B79F5; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// ---------------------------------------------------------------- textures (canvas, generated once)
const R0 = rng(4242);
function canvas(w, h, fn, rep = null, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h; fn(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; if (rep) t.repeat.set(rep[0], rep[1]);
  return t;
}
const rgb = (c, k = 1, a = 1) => `rgba(${clamp(c[0] * k, 0, 255) | 0},${clamp(c[1] * k, 0, 255) | 0},${clamp(c[2] * k, 0, 255) | 0},${a})`;
function speckle(g, w, h, n, cols, r = rng(7), sz = 2) { for (let i = 0; i < n; i++) { g.fillStyle = cols[(r() * cols.length) | 0]; const s = 0.5 + r() * sz; g.fillRect(r() * w, r() * h, s, s); } }
function blotch(g, w, h, n, col, rMin, rMax, r = rng(9)) {
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h, rad = rMin + r() * (rMax - rMin), gr = g.createRadialGradient(x, y, 0, x, y, rad);
    gr.addColorStop(0, col); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr;
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) { g.save(); g.translate(ox, oy); g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill(); g.restore(); }
  }
}
// lime/mud plaster: soft trowel blotches, hairline cracks, a band of rising damp and splashed dirt at the foot
function plasterTex(base, seed, patches = 1, rain = true) {   // [fix100] rain=false: indoor walls (no streaks/runnels)
  const r = rng(seed);
  return canvas(512, 512, (g, w, h) => {
    g.fillStyle = rgb(base); g.fillRect(0, 0, w, h);
    blotch(g, w, h, 60, rgb(base, 1.05, 0.12), 20, 70, r); blotch(g, w, h, 60, rgb(base, 0.92, 0.12), 15, 60, r);
    // dust and rain streaks run down from the top, a band of splashed dirt along the foot
    if (rain) for (let i = 0; i < 40; i++) { const x = r() * w, gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, rgb(base, 0.8, 0.12)); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + r() * 6, h * (0.2 + r() * 0.6)); }
    speckle(g, w, h, 9000, [rgb(base, 0.86, 0.35), rgb(base, 1.1, 0.35), rgb(base, 0.78, 0.25)], r, 1.4);
    // patches where the plaster has fallen off and the mud brick shows through
    for (let i = 0; i < patches; i++) {
      const px = r() * w, py = r() * h * 0.8, pw = 22 + r() * 34, ph = 16 + r() * 22;
      g.save(); g.beginPath(); for (let a = 0; a < 6.28; a += 0.5) { const rr = 0.7 + r() * 0.4; g.lineTo(px + Math.cos(a) * pw * rr, py + Math.sin(a) * ph * rr); } g.closePath(); g.clip();
      g.fillStyle = rgb([158, 122, 88]); g.fillRect(px - pw, py - ph, pw * 2, ph * 2);
      g.fillStyle = rgb([118, 88, 62]); for (let y = py - ph; y < py + ph; y += 14) { g.fillRect(px - pw, y, pw * 2, 2); const off = ((y / 14) | 0) % 2 ? 0 : 18; for (let x = px - pw + off; x < px + pw; x += 36) g.fillRect(x, y, 2, 14); }
      g.restore(); g.strokeStyle = rgb(base, 0.72, 0.7); g.lineWidth = 1.5; g.beginPath(); g.ellipse(px, py, pw * 0.95, ph * 0.95, 0, 0, 7); g.stroke();
    }
    g.strokeStyle = rgb(base, 0.74, 0.3); g.lineWidth = 0.7;   // [push] hairline cracks: faint, not drawn-on cartoon lines
    for (let i = 0; i < 14; i++) { let x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 8; k++) { x += (r() - 0.5) * 22; y += r() * 14; g.lineTo(x, y); } g.stroke(); }
    // [realism] rain erosion: wandering runnels the rare storms cut down the mud render (a dark groove with a lit lip,
    // so the normal map reads them as real grooves), trowel sweeps, and broad sun-bleached / shaded areas
    if (rain) for (let i = 0; i < 10; i++) {   // [fix100]
      let x = 12 + r() * (w - 24), y = 8 + r() * h * 0.4; const len = h * (0.2 + r() * 0.35), wd = 1.5 + r() * 2.5; g.lineCap = 'round';
      const pts = [[x, y]]; while (y < pts[0][1] + len) { y += 6 + r() * 8; x += (r() - 0.5) * 5; pts.push([x, y]); }
      for (const [dx, col, lw] of [[1.2, rgb(base, 1.08, 0.22), wd * 0.6], [0, rgb(base, 0.8, 0.26), wd]])   /* [push] subtler runnels (were dark painted stripes) */ { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); pts.forEach(([px, py], k) => k ? g.lineTo(px + dx, py) : g.moveTo(px + dx, py)); g.stroke(); }
    }
    g.lineCap = 'butt';
    for (let i = 0; i < 26; i++) { const rad = 30 + r() * 50, x = rad + 6 + r() * (w - 2 * rad - 12), y = rad + 6 + r() * (h - 2 * rad - 12); g.strokeStyle = rgb(base, r() < 0.5 ? 0.9 : 1.08, 0.12); g.lineWidth = 3 + r() * 5; g.beginPath(); g.arc(x, y, rad, -0.4 - r(), 0.4 + r()); g.stroke(); }
    blotch(g, w, h, 8, rgb(base, 1.1, 0.14), 80, 160, r); blotch(g, w, h, 8, rgb(base, 0.86, 0.14), 80, 160, r);
  });
}
function mudBrickTex() {
  const r = rng(31);
  return canvas(512, 512, (g, w, h) => {
    // sun-dried mud bricks in a mud mortar of nearly the same earth: soft, worn edges, low contrast
    g.fillStyle = '#8c6a48'; g.fillRect(0, 0, w, h);
    const bh = 32, bw = 64;
    for (let y = 0; y < h; y += bh) for (let x = ((y / bh) % 2) * bw / 2 - bw; x < w; x += bw) {
      const k = 0.93 + r() * 0.12, rr = 5 + r() * 4;
      g.fillStyle = rgb([164, 124, 86], k); g.beginPath(); if (g.roundRect) g.roundRect(x + 2.5, y + 2.5, bw - 5, bh - 5, rr); else g.rect(x + 2.5, y + 2.5, bw - 5, bh - 5); g.fill();
      for (let i = 0; i < 26; i++) { g.fillStyle = rgb([128, 94, 62], 0.95 + r() * 0.15, 0.28); g.fillRect(x + 4 + r() * (bw - 10), y + 4 + r() * (bh - 10), 3 + r() * 5, 1); }   // straw
      g.fillStyle = 'rgba(214,184,146,0.16)'; g.fillRect(x + 5, y + 3, bw - 10, 2);
    }
    blotch(g, w, h, 40, 'rgba(150,112,76,0.22)', 20, 70, r); blotch(g, w, h, 30, 'rgba(200,166,124,0.18)', 20, 60, r);
    speckle(g, w, h, 2200, ['rgba(214,190,150,0.22)', 'rgba(70,48,30,0.2)'], r, 1.2);
  });
}
function sandstoneTex() {
  const r = rng(51);
  return canvas(512, 512, (g, w, h) => {
    // irregular flags in courses of different heights, each stone its own width and shade, sandy grout between
    g.fillStyle = '#8e7454'; g.fillRect(0, 0, w, h);
    const rows = [0, 96, 176, 272, 368, 432, 512];
    for (let ri = 0; ri < rows.length - 1; ri++) {
      const y0 = rows[ri], y1 = rows[ri + 1]; let x = -r() * 60;
      while (x < w) {
        const sw = 70 + r() * 110, x1 = Math.min(x + sw, w + 0.01), k = 0.9 + r() * 0.13, tint = r() < 0.2 ? [200, 160, 118] : r() < 0.5 ? [204, 176, 136] : [196, 168, 128];   // [realism] one quarry, close shades
        // the stone may wrap round the right edge (so the texture still tiles)
        for (const ox of x + sw > w ? [0, -w] : [0]) {
          const a = x + ox + 2.5, b = x + ox + sw - 2.5, jt = (r() - 0.5) * 3;
          const gr = g.createLinearGradient(0, y0, 0, y1); gr.addColorStop(0, rgb(tint, k * 1.06)); gr.addColorStop(1, rgb(tint, k * 0.9));
          g.fillStyle = gr; g.beginPath(); g.moveTo(a + 2, y0 + 2.5 + jt); g.lineTo(b - 1, y0 + 2.5); g.lineTo(b, y1 - 3); g.lineTo(a + 1, y1 - 2.5 - jt); g.closePath(); g.fill();
          g.strokeStyle = 'rgba(120,90,60,0.22)'; g.lineWidth = 1;
          for (let q = 0; q < 4; q++) { const yy = y0 + 8 + r() * (y1 - y0 - 16); g.beginPath(); g.moveTo(a + 3, yy); g.bezierCurveTo(a + (b - a) * 0.3, yy + 3, a + (b - a) * 0.7, yy - 3, b - 3, yy); g.stroke(); }
          g.fillStyle = 'rgba(255,240,210,0.16)'; g.fillRect(a + 2, y0 + 3, b - a - 4, 2);   // a worn top arris
          g.fillStyle = 'rgba(60,40,22,0.2)'; g.fillRect(a + 2, y1 - 6, b - a - 4, 3);
          if (r() < 0.3) { g.fillStyle = 'rgba(70,50,30,0.35)'; g.beginPath(); g.ellipse(a + r() * (b - a), y0 + r() * (y1 - y0), 2 + r() * 6, 1.5 + r() * 3, r() * 3, 0, 7); g.fill(); }   // a pit, a chip
        }
        x = x1;
      }
    }
    speckle(g, w, h, 9000, ['rgba(80,56,30,0.28)', 'rgba(240,220,180,0.3)'], r, 1.4);
    // [realism] weathering: wind-blown sand settled over the stones, grime in low spots, sun-bleached faces, lichen dots
    blotch(g, w, h, 34, 'rgba(206,178,136,0.32)', 18, 70, r); blotch(g, w, h, 26, 'rgba(96,70,44,0.16)', 14, 55, r); blotch(g, w, h, 14, 'rgba(250,236,206,0.14)', 30, 90, r);
    for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '110,100,70' : '70,60,44'},${0.12 + r() * 0.16})`; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 3.5, 0, 7); g.fill(); }
    speckle(g, w, h, 5000, ['rgba(196,168,124,0.4)', 'rgba(60,44,28,0.22)'], r, 1);
  });
}
function sandTex() {
  const r = rng(61);
  return canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#d2b083'; g.fillRect(0, 0, w, h);
    blotch(g, w, h, 40, 'rgba(236,206,160,0.35)', 30, 90, r); blotch(g, w, h, 40, 'rgba(170,130,90,0.25)', 30, 90, r);
    // wind ripples
    g.strokeStyle = 'rgba(150,112,72,0.09)'; g.lineWidth = 2;   /* [design] fainter: the fine stripes made moire */
    for (let y = -20; y < h + 20; y += 9) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + Math.sin(x * 0.05 + y * 0.3) * 4 + Math.sin(x * 0.013 + y) * 6); g.stroke(); }
    g.strokeStyle = 'rgba(250,230,190,0.07)';
    for (let y = -16; y < h + 20; y += 9) { g.beginPath(); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + 2 + Math.sin(x * 0.05 + y * 0.3) * 4 + Math.sin(x * 0.013 + y) * 6); g.stroke(); }
    speckle(g, w, h, 14000, ['rgba(120,90,60,0.5)', 'rgba(255,240,210,0.5)', 'rgba(90,70,50,0.4)'], r, 1.2);
    for (let i = 0; i < 120; i++) { g.fillStyle = rgb([130, 110, 90], 0.7 + r() * 0.5); g.beginPath(); g.ellipse(r() * w, r() * h, 1 + r() * 3, 1 + r() * 2, r() * 3, 0, 7); g.fill(); }   // pebbles
  });
}
// [fix100] the sand's own relief: a height field of wind ripples (soft crest, steep lee face) for the normal map
function sandRippleHeight() {
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), r = rng(62);
  const img = g.createImageData(512, 512), d = img.data;
  for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) {
    const u = x / 512 * Math.PI * 2, v = y / 512 * Math.PI * 2;
    const ph = Math.sin(u * 9 + v * 4) + Math.sin(u * 17 - v * 6) * 0.5;   // fine grain along the crests
    const f = (((y + Math.sin(u * 2 + v * 3) * 6 + Math.sin(u * 5) * 3) / (512 / 56)) % 1 + 1) % 1, saw = f < 0.75 ? f / 0.75 : (1 - f) / 0.25;   // asymmetric ripple
    const vv = 110 + saw * 90 + Math.sin(ph) * 6 + (r() - 0.5) * 18; const i = (y * 512 + x) * 4; d[i] = d[i + 1] = d[i + 2] = vv; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); return c;
}
function rockTex(pal = null) {   /* [design] pal: the boulders' own, duller strata (+ dark desert varnish) */
  const r = rng(71);
  return canvas(512, 512, (g, w, h) => {
    // mesa strata: bands of rust, ochre and bone, eroded edges
    let y = 0, prev = null; while (y < h) {
      const bh = 10 + r() * 40, k = r(), P3 = pal || [[168, 92, 58], [190, 136, 90], [206, 172, 136]], c = k < 0.33 ? P3[0] : k < 0.66 ? P3[1] : P3[2], kk = 0.86 + r() * 0.2;
      const gr = g.createLinearGradient(0, y - 6, 0, y + bh); gr.addColorStop(0, prev || rgb(c, kk)); gr.addColorStop(Math.min(0.5, 12 / bh), rgb(c, kk)); gr.addColorStop(1, rgb(c, kk * 0.94));
      g.fillStyle = gr; g.fillRect(0, y - 6, w, bh + 7); prev = rgb(c, kk * 0.94); y += bh;
    }
    // the last band blends back into the first, so the strata still tile
    { const gr = g.createLinearGradient(0, h - 14, 0, h); gr.addColorStop(0, 'rgba(0,0,0,0)'); const c0 = g.getImageData(4, 2, 1, 1).data; gr.addColorStop(1, `rgba(${c0[0]},${c0[1]},${c0[2]},1)`); g.fillStyle = gr; g.fillRect(0, h - 14, w, 14); }
    blotch(g, w, h, 40, 'rgba(120,70,40,0.18)', 20, 80, r); blotch(g, w, h, 30, 'rgba(230,200,160,0.14)', 20, 80, r);
    for (let i = 0; i < 60; i++) { g.strokeStyle = 'rgba(70,40,24,0.35)'; g.lineWidth = 1 + r() * 2; g.beginPath(); let x = r() * w, yy = r() * h; g.moveTo(x, yy); for (let k = 0; k < 5; k++) { yy += 6 + r() * 20; x += (r() - 0.5) * 10; g.lineTo(x, yy); } g.stroke(); }
    speckle(g, w, h, 12000, ['rgba(60,30,18,0.35)', 'rgba(255,230,200,0.3)'], r, 1.8);
    if (pal) blotch(g, w, h, 24, 'rgba(58,40,30,0.32)', 16, 70, r);
  });
}
function plankTex(col, seed) {
  const r = rng(seed);
  return canvas(256, 512, (g, w, h) => {
    const pw = w / 4;
    for (let i = 0; i < 4; i++) {
      g.fillStyle = rgb(col, 0.85 + r() * 0.25); g.fillRect(i * pw, 0, pw, h);
      g.strokeStyle = rgb(col, 0.7, 0.5); for (let k = 0; k < 14; k++) { g.lineWidth = 0.6 + r(); g.beginPath(); const x = i * pw + r() * pw; g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 8, h / 3, x + (r() - 0.5) * 8, h * 0.66, x + (r() - 0.5) * 6, h); g.stroke(); }
      // paint flaking off: the bare grey wood under it
      for (let k = 0; k < 16; k++) { const fx = i * pw + 4 + r() * (pw - 8), fy = r() * h, fw = 0.8 + r() * 2.2, fh = 4 + r() * 14; g.fillStyle = 'rgba(150,140,120,0.8)'; g.beginPath(); g.ellipse(fx, fy, fw, fh, (r() - 0.5) * 0.1, 0, 7); g.fill(); g.fillStyle = 'rgba(20,14,8,0.25)'; g.fillRect(fx - fw, fy - fh, fw * 2, 1); }
      g.fillStyle = 'rgba(20,14,8,0.7)'; g.fillRect(i * pw, 0, 2, h);
    }
  });
}
function woodTex() {   // the rough-hewn beams (vigas, lintels, stall posts)
  const r = rng(81);
  return canvas(128, 512, (g, w, h) => {
    g.fillStyle = '#6a4c30'; g.fillRect(0, 0, w, h);
    for (let k = 0; k < 40; k++) { g.strokeStyle = `rgba(${r() < 0.5 ? '40,26,14' : '140,104,70'},0.45)`; g.lineWidth = 0.5 + r() * 2; g.beginPath(); const x = r() * w; g.moveTo(x, 0); g.bezierCurveTo(x + (r() - 0.5) * 20, h / 3, x + (r() - 0.5) * 20, h * 0.6, x, h); g.stroke(); }
    for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(40,24,12,0.6)'; g.beginPath(); g.ellipse(r() * w, r() * h, 3 + r() * 4, 6 + r() * 8, 0, 0, 7); g.fill(); }
  });
}
function clothTex(a, b, seed) {   // awning cloth: wide stripes, sun-faded, stained; [fix100] 512px, a stitched hem
  const r = rng(seed);
  return canvas(512, 512, (g, w, h) => {
    for (let x = 0; x < w; x += 64) { g.fillStyle = (x / 64) % 2 ? a : b; g.fillRect(x, 0, 64, h); g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x, 0, 1.5, h); }
    blotch(g, w, h, 18, 'rgba(255,245,220,0.25)', 40, 120, r); blotch(g, w, h, 10, 'rgba(70,50,30,0.18)', 20, 80, r);
    for (let y = 0; y < h; y += 2) { g.fillStyle = 'rgba(0,0,0,0.05)'; g.fillRect(0, y, w, 1); }
    for (let x = 0; x < w; x += 2) { g.fillStyle = 'rgba(255,255,255,0.03)'; g.fillRect(x, 0, 1, h); }   // the weave
    // the hem: a doubled fold along the bottom edge, a row of stitches, a fold shadow and a frayed lip
    const hy = h - 34; g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(0, hy - 3, w, 3); g.fillStyle = 'rgba(255,245,225,0.14)'; g.fillRect(0, hy, w, 2);
    g.fillStyle = 'rgba(0,0,0,0.1)'; g.fillRect(0, hy + 2, w, h - hy - 2); g.fillStyle = 'rgba(40,30,20,0.55)';
    for (let x = 3; x < w; x += 9) g.fillRect(x, hy + 10, 5, 1.6);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, h - 3, w, 3);
    for (let x = 0; x < w; x += 3) if (r() < 0.4) { g.fillStyle = 'rgba(230,215,185,0.5)'; g.fillRect(x, h - 3 - r() * 3, 1, 4); }
  });
}
function frondTex() {
  const r = rng(91);
  return canvas(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#6a5a2a'; g.lineWidth = 5; g.beginPath(); g.moveTo(w / 2, h); g.quadraticCurveTo(w / 2 + 6, h / 2, w / 2, 0); g.stroke();
    for (let y = 8; y < h - 10; y += 7) {
      const t = y / h, len = (w / 2 - 6) * Math.sin(Math.PI * Math.min(1, (1 - t) * 1.05 + 0.04)) * (0.85 + r() * 0.2), droop = 26 + t * 10;
      for (const sd of [-1, 1]) {
        const dry = r() < 0.12 + t * 0.15;
        g.strokeStyle = dry ? `rgb(${150 + r() * 30},${120 + r() * 20},60)` : `rgb(${50 + r() * 30},${90 + r() * 40},${30 + r() * 20})`;
        g.lineWidth = 3 + r() * 2; g.beginPath(); g.moveTo(w / 2, y); g.quadraticCurveTo(w / 2 + sd * len * 0.5, y + droop * 0.3, w / 2 + sd * len, y + droop); g.stroke();
      }
    }
  });
}
// the dead fronds that hang down the trunk (the "skirt"): dry, straw-brown, ragged, with gaps you see through
function frondDeadTex() {
  const r = rng(92);
  return canvas(256, 512, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = '#6a5434'; g.lineWidth = 6; g.beginPath(); g.moveTo(w / 2, h); g.quadraticCurveTo(w / 2 - 4, h / 2, w / 2, 0); g.stroke();
    for (let y = 8; y < h - 8; y += 6) {
      const t = y / h, len = (w / 2 - 8) * (0.55 + 0.4 * Math.sin(Math.PI * Math.min(1, (1 - t) * 1.05 + 0.05))) * (0.7 + r() * 0.3);
      for (const sd of [-1, 1]) {
        if (r() < 0.18) continue;   // broken-off leaflets
        const k = r(); g.strokeStyle = k < 0.4 ? `rgb(${150 + r() * 30 | 0},${116 + r() * 20 | 0},${70 + r() * 16 | 0})` : k < 0.8 ? `rgb(${118 + r() * 20 | 0},${90 + r() * 16 | 0},${56 + r() * 12 | 0})` : `rgb(${176 + r() * 24 | 0},${150 + r() * 20 | 0},${104 + r() * 16 | 0})`;
        g.lineWidth = 2.5 + r() * 2; g.beginPath(); g.moveTo(w / 2, y); g.quadraticCurveTo(w / 2 + sd * len * 0.45, y + 4 + r() * 8, w / 2 + sd * len * (0.75 + r() * 0.25), y + 14 + r() * 16); g.stroke();
      }
    }
  });
}
// a prickly pear / saguaro skin: vertical ribs (lit crest, shadowed furrow), dust in the furrows, spine clusters on the crests
function cactusTex() {
  const r = rng(93);
  return canvas(256, 256, (g, w, h) => {
    const nR = 8, rw = w / nR;
    for (let x = 0; x < w; x++) { const ph = (x % rw) / rw, k = 0.66 + 0.4 * Math.sin(ph * Math.PI); g.fillStyle = rgb([84, 118, 64], k); g.fillRect(x, 0, 1, h); }
    blotch(g, w, h, 30, 'rgba(196,176,128,0.2)', 10, 40, r);   // dust
    for (let i = 0; i < nR; i++) { g.fillStyle = 'rgba(170,150,110,0.28)'; g.fillRect(i * rw - 1.5, 0, 3, h); }
    for (let i = 0; i < nR; i++) for (let y = 4 + r() * 8; y < h; y += 13 + r() * 4) { const x = i * rw + rw / 2; g.fillStyle = 'rgba(236,226,190,0.9)'; g.beginPath(); g.arc(x, y, 1.6, 0, 7); g.fill(); g.strokeStyle = 'rgba(240,232,200,0.7)'; g.lineWidth = 0.6; for (let q = 0; q < 4; q++) { const a = r() * 6.28; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5); g.stroke(); } }
    speckle(g, w, h, 1500, ['rgba(40,60,30,0.3)', 'rgba(210,200,150,0.25)'], r, 1.2);
  });
}
// a heap of ground spice: powder with grains, darker shading at the foot, lighter at the crown
function spiceTex(col, seed) {
  const r = rng(seed);
  return canvas(128, 128, (g, w, h) => {
    g.fillStyle = rgb(col); g.fillRect(0, 0, w, h);
    blotch(g, w, h, 16, rgb(col, 1.18, 0.3), 8, 30, r); blotch(g, w, h, 16, rgb(col, 0.75, 0.3), 8, 30, r);
    speckle(g, w, h, 4000, [rgb(col, 0.55, 0.7), rgb(col, 1.3, 0.6), rgb(col, 0.85, 0.8), 'rgba(40,24,10,0.4)'], r, 1.6);
  });
}
// a plastic jerrycan: moulded panel lines, scuffs, a little dust
function jerryTex(col, seed) {
  const r = rng(seed);
  return canvas(128, 128, (g, w, h) => {
    g.fillStyle = rgb(col); g.fillRect(0, 0, w, h);
    g.strokeStyle = rgb(col, 0.7, 0.8); g.lineWidth = 3; g.strokeRect(16, 18, w - 32, h - 36); g.beginPath(); g.moveTo(16, 18); g.lineTo(w - 16, h - 18); g.moveTo(w - 16, 18); g.lineTo(16, h - 18); g.stroke();
    g.strokeStyle = rgb(col, 1.25, 0.5); g.lineWidth = 1; g.strokeRect(18, 20, w - 36, h - 40);
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},${0.05 + r() * 0.12})`; g.fillRect(r() * w, r() * h, 1 + r() * 10, 1); }
    blotch(g, w, h, 6, 'rgba(160,130,90,0.25)', 10, 30, r);
  });
}
// fired clay: speckled body, throwing rings round the pot (horizontal in the texture = round the lathe), a painted band
function clayTex(col, seed) {
  const r = rng(seed);
  return canvas(256, 256, (g, w, h) => {
    g.fillStyle = rgb(col); g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 3 + r() * 4) { g.fillStyle = rgb(col, 0.86 + r() * 0.24, 0.35); g.fillRect(0, y, w, 1 + r() * 2); }
    blotch(g, w, h, 18, rgb(col, 1.15, 0.25), 10, 40, r); blotch(g, w, h, 14, 'rgba(60,36,20,0.2)', 10, 40, r);
    g.fillStyle = 'rgba(50,26,14,0.55)'; g.fillRect(0, h * 0.42, w, 5); g.fillRect(0, h * 0.5, w, 2);
    for (let x = 0; x < w; x += 16) { g.beginPath(); g.moveTo(x, h * 0.44 + 6); g.lineTo(x + 8, h * 0.44 + 14); g.lineTo(x + 16, h * 0.44 + 6); g.strokeStyle = 'rgba(50,26,14,0.5)'; g.lineWidth = 1.5; g.stroke(); }
    speckle(g, w, h, 2500, ['rgba(255,230,200,0.25)', 'rgba(40,20,10,0.3)'], r, 1.2);
  });
}
// desert scrub (creosote, saltbush): a tangle of grey twigs and small dusty olive leaves
function scrubTex() {
  const r = rng(94);
  return canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#5a5a3a'; g.fillRect(0, 0, w, h);
    blotch(g, w, h, 40, 'rgba(40,40,26,0.4)', 8, 30, r);
    g.strokeStyle = 'rgba(70,58,44,0.8)'; for (let i = 0; i < 70; i++) { g.lineWidth = 0.8 + r() * 1.6; let x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 30; y -= 6 + r() * 14; g.lineTo(x, y); } g.stroke(); }
    for (let i = 0; i < 2600; i++) { const k = r(); g.fillStyle = k < 0.4 ? `rgba(${120 + r() * 30 | 0},${128 + r() * 30 | 0},${80 + r() * 20 | 0},0.9)` : k < 0.75 ? `rgba(${90 + r() * 20 | 0},${100 + r() * 24 | 0},${58 + r() * 16 | 0},0.9)` : `rgba(${170 + r() * 30 | 0},${160 + r() * 24 | 0},${120 + r() * 20 | 0},0.7)`; g.beginPath(); g.ellipse(r() * w, r() * h, 1 + r() * 2.2, 0.6 + r() * 1.2, r() * 3, 0, 7); g.fill(); }
  });
}
/* [design] desert scrub as it really grows: a spray of grey-brown twigs from one root, dusty olive leaf clusters toward
   the tips, sky showing through (alpha cards) — not a solid camouflage-printed lump */
function scrubCardTex() {
  const r = rng(95), cv = document.createElement('canvas'); cv.width = cv.height = 256; const g = cv.getContext('2d');
  const tips = [];
  const branch = (x, y, a, len, w, d) => {
    const x1 = x + Math.cos(a) * len, y1 = y - Math.sin(a) * len;
    g.strokeStyle = rgb([92 + r() * 20, 80 + r() * 16, 64 + r() * 12], 1, 1); g.lineWidth = w; g.lineCap = 'round';
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo((x + x1) / 2 + (r() - 0.5) * len * 0.3, (y + y1) / 2, x1, y1); g.stroke();
    if (d <= 0 || len < 10) { tips.push([x1, y1]); return; }
    const n = 2 + (r() < 0.4 ? 1 : 0); for (let i = 0; i < n; i++) branch(x1, y1, a + (r() - 0.5) * 1.1, len * (0.62 + r() * 0.2), Math.max(0.8, w * 0.68), d - 1);
    if (r() < 0.5) tips.push([x1, y1]);
  };
  for (let i = 0; i < 7; i++) branch(128 + (r() - 0.5) * 16, 254, Math.PI / 2 + (i - 3) * 0.24 + (r() - 0.5) * 0.2, 46 + r() * 26, 3.2, 4);
  for (const [x, y] of tips) for (let k = 0; k < 9; k++) {
    const t = r(), c = t < 0.45 ? [118, 126, 78] : t < 0.8 ? [96, 106, 62] : [162, 158, 118];
    g.fillStyle = rgb(c, 0.85 + r() * 0.3, 1); g.beginPath(); g.ellipse(x + (r() - 0.5) * 22, y + (r() - 0.5) * 16, 1.6 + r() * 2.4, 1 + r() * 1.3, r() * 3, 0, 7); g.fill();
  }
  // darker inside / lower (the shade of the bush itself), dusty at the foot
  g.globalCompositeOperation = 'source-atop';
  const gr = g.createLinearGradient(0, 40, 0, 256); gr.addColorStop(0, 'rgba(255,245,220,0.08)'); gr.addColorStop(0.7, 'rgba(20,18,10,0.18)'); gr.addColorStop(1, 'rgba(150,120,80,0.35)'); g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
// [design] a pebble: dusty limestone / basalt / quartz greys and tans (the strata texture made the scree look like orange chips)
function pebbleTex() {
  const r = rng(96);
  return canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#9a8f80'; g.fillRect(0, 0, w, h);
    blotch(g, w, h, 30, 'rgba(70,64,58,0.35)', 10, 50, r); blotch(g, w, h, 26, 'rgba(200,186,160,0.3)', 10, 50, r); blotch(g, w, h, 10, 'rgba(150,104,70,0.25)', 14, 40, r);
    speckle(g, w, h, 6000, ['rgba(40,36,32,0.4)', 'rgba(235,225,205,0.35)', 'rgba(120,110,96,0.5)'], r, 1.6);
  });
}
// the alfalfa in the garden plots: a clump of green blades on a clear background (alpha-tested crossed cards)
function cropTex() {
  const r = rng(95);
  return canvas(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    for (let i = 0; i < 46; i++) {
      const x0 = w / 2 + (r() - 0.5) * 30, ang = (r() - 0.5) * 1.5, len = 50 + r() * 70, x1 = x0 + Math.sin(ang) * len, y1 = h - Math.cos(ang) * len;
      g.strokeStyle = `rgb(${50 + r() * 50 | 0},${100 + r() * 50 | 0},${30 + r() * 20 | 0})`; g.lineWidth = 2 + r() * 2.5; g.beginPath(); g.moveTo(x0, h); g.quadraticCurveTo(x0 + Math.sin(ang) * len * 0.3, h - len * 0.6, x1, y1); g.stroke();
      if (r() < 0.5) { g.fillStyle = `rgb(${70 + r() * 40 | 0},${130 + r() * 40 | 0},${40 + r() * 20 | 0})`; g.beginPath(); g.ellipse(x1, y1, 3 + r() * 3, 2, ang, 0, 7); g.fill(); }
    }
  });
}
// a gas canopy fascia: the brand red with a white pinstripe and a yellow band, grime run down from the top, rivets
function fasciaTex() {
  const r = rng(96);
  return canvas(1024, 64, (g, w, h) => {
    g.fillStyle = '#a8281e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#efe8d8'; g.fillRect(0, 6, w, 5); g.fillStyle = '#e0b030'; g.fillRect(0, h - 16, w, 7); g.fillStyle = '#4a1410'; g.fillRect(0, h - 4, w, 4); g.fillRect(0, 0, w, 2);
    for (let x = 8; x < w; x += 64) { g.fillStyle = 'rgba(30,10,8,0.6)'; g.fillRect(x, 0, 1, h); g.fillStyle = 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(x + 4, 20, 1.3, 0, 7); g.arc(x + 4, h - 22, 1.3, 0, 7); g.fill(); }
    for (let i = 0; i < 60; i++) { const x = r() * w, gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(50,30,20,0.35)'); gr.addColorStop(1, 'rgba(50,30,20,0)'); g.fillStyle = gr; g.fillRect(x, 0, 2 + r() * 8, h * (0.3 + r() * 0.7)); }
    speckle(g, w, h, 3000, ['rgba(0,0,0,0.18)', 'rgba(255,240,220,0.15)'], r, 1.2);
  }, null);
}
// an old petrol pump's face: a white head with the price window and the dial counters, the red body, a brand
// plate, scuffs and rust bleeding from the bolts (UV 0..1 on a plane: one face)
function pumpTex(seed = 97) {
  const r = rng(seed);
  return canvas(256, 512, (g, w, h) => {
    g.fillStyle = '#b02a1e'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ece6d6'; g.fillRect(8, 8, w - 16, 190);
    g.fillStyle = '#1a1c1a'; g.fillRect(28, 30, w - 56, 70); g.fillRect(28, 112, w - 56, 52);
    g.fillStyle = '#e8d070'; g.font = 'bold 40px Helvetica, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('0 0 0 . 0', w / 2, 66, w - 70); g.font = 'bold 30px Helvetica, Arial'; g.fillText('1 . 4 9', w / 2, 139, w - 70);
    g.fillStyle = '#3a3a36'; g.font = 'bold 16px Helvetica, Arial'; g.fillText('LITROS', w / 2, 20, w - 40); g.fillText('PRECIO', w / 2, 182, w - 40);
    g.fillStyle = '#efe8d8'; g.fillRect(8, 214, w - 16, 10);
    g.fillStyle = '#efe8d8'; g.beginPath(); g.arc(w / 2, 300, 52, 0, 7); g.fill(); g.fillStyle = '#b02a1e'; g.beginPath(); g.arc(w / 2, 300, 44, 0, 7); g.fill();
    g.fillStyle = '#efe8d8'; g.font = 'bold 22px Georgia'; g.fillText('SUPER', w / 2, 300, 76);
    g.fillStyle = 'rgba(20,10,8,0.5)'; g.fillRect(30, 380, w - 60, 3); g.fillRect(30, 420, w - 60, 3);
    for (const [x, y] of [[18, 18], [w - 18, 18], [18, h - 18], [w - 18, h - 18], [18, 214], [w - 18, 214]]) { g.fillStyle = '#5a5a56'; g.beginPath(); g.arc(x, y, 4, 0, 7); g.fill(); const gr = g.createLinearGradient(0, y, 0, y + 60); gr.addColorStop(0, 'rgba(110,50,20,0.55)'); gr.addColorStop(1, 'rgba(110,50,20,0)'); g.fillStyle = gr; g.fillRect(x - 2, y, 4, 60); }
    blotch(g, w, h, 14, 'rgba(120,60,30,0.25)', 6, 26, r); speckle(g, w, h, 1800, ['rgba(0,0,0,0.2)', 'rgba(255,240,220,0.18)'], r, 1.3);
    const gr = g.createLinearGradient(0, h - 90, 0, h); gr.addColorStop(0, 'rgba(70,50,30,0)'); gr.addColorStop(1, 'rgba(70,50,30,0.45)'); g.fillStyle = gr; g.fillRect(0, h - 90, w, 90);
  }, null);
}
function palmBarkTex() {
  const r = rng(101);
  return canvas(128, 256, (g, w, h) => {
    g.fillStyle = '#7a6448'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) { g.fillStyle = rgb([120, 98, 70], 0.8 + r() * 0.3); g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + 8 + Math.sin(x * 0.2 + y) * 3); g.lineTo(w, y + 16); g.lineTo(0, y + 16); g.fill(); g.fillStyle = 'rgba(40,28,16,0.6)'; g.fillRect(0, y + 13, w, 3); }
    speckle(g, w, h, 1500, ['rgba(40,30,20,0.4)', 'rgba(200,180,150,0.3)'], r, 1.5);
  });
}
function tileTex(a, b) {   // courtyard / floor tiles: terracotta squares
  const r = rng(111);
  return canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#5a4030'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 64) for (let x = 0; x < w; x += 64) { g.fillStyle = r() < 0.5 ? a : b; g.fillRect(x + 2, y + 2, 60, 60); blotch(g, 0, 0, 0, ''); g.fillStyle = 'rgba(255,240,220,0.08)'; g.fillRect(x + 4, y + 4, 56, 6); }
    // [realism] each hand-made tile its own shade, worn hollow in the middle, chipped corners, dirt packed in the joints
    for (let y = 0; y < h; y += 64) for (let x = 0; x < w; x += 64) {
      g.fillStyle = r() < 0.5 ? `rgba(255,235,210,${r() * 0.12})` : `rgba(40,20,10,${r() * 0.14})`; g.fillRect(x + 2, y + 2, 60, 60);
      const gr = g.createRadialGradient(x + 32, y + 32, 4, x + 32, y + 32, 34); gr.addColorStop(0, 'rgba(255,230,200,0.1)'); gr.addColorStop(1, 'rgba(60,30,15,0.12)'); g.fillStyle = gr; g.fillRect(x + 2, y + 2, 60, 60);
      for (let c = 0; c < 4; c++) if (r() < 0.3) { const cx = x + 2 + (c & 1) * 60, cy = y + 2 + (c >> 1) * 60; g.fillStyle = '#5a4030'; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + ((c & 1) ? -1 : 1) * (3 + r() * 6), cy); g.lineTo(cx, cy + ((c >> 1) ? -1 : 1) * (3 + r() * 6)); g.fill(); }
    }
    g.fillStyle = 'rgba(150,120,84,0.5)'; for (let k = 0; k < h; k += 64) { g.fillRect(0, k, w, 2); g.fillRect(k, 0, 2, h); }
    speckle(g, w, h, 3000, ['rgba(40,24,12,0.25)', 'rgba(255,230,200,0.2)'], r, 1.3);
  });
}
function rugTex(seed) {
  const r = rng(seed), P = [['#8a2a1e', '#d8b060', '#1e2a4a', '#efe4c8'], ['#2a3a5a', '#c89a40', '#7a1e1a', '#e8dcc0'], ['#5a2a3a', '#d8c080', '#2a4a3a', '#f0e4c8']][seed % 3];
  return canvas(256, 384, (g, w, h) => {
    g.fillStyle = P[0]; g.fillRect(0, 0, w, h); g.fillStyle = P[1]; g.fillRect(12, 12, w - 24, h - 24); g.fillStyle = P[0]; g.fillRect(22, 22, w - 44, h - 44);
    g.fillStyle = P[2]; g.beginPath(); g.moveTo(w / 2, 50); g.lineTo(w - 50, h / 2); g.lineTo(w / 2, h - 50); g.lineTo(50, h / 2); g.closePath(); g.fill();
    g.fillStyle = P[3]; g.beginPath(); g.moveTo(w / 2, 100); g.lineTo(w - 90, h / 2); g.lineTo(w / 2, h - 100); g.lineTo(90, h / 2); g.closePath(); g.fill();
    for (let y = 30; y < h - 30; y += 18) for (let x = 30; x < w - 30; x += 18) if (r() < 0.25) { g.fillStyle = P[(r() * 4) | 0]; g.fillRect(x, y, 6, 6); }
    for (let y = 0; y < h; y += 3) { g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, y, w, 1); }
  }, null);
}
function corrTex(col) {
  return canvas(128, 128, (g, w, h) => {
    for (let x = 0; x < w; x++) { const k = 0.75 + 0.25 * Math.sin(x / w * Math.PI * 8); g.fillStyle = rgb(col, k); g.fillRect(x, 0, 1, h); }
    const r = rng(5); blotch(g, w, h, 12, 'rgba(120,60,30,0.4)', 6, 26, r); speckle(g, w, h, 600, ['rgba(80,40,20,0.4)'], r, 2);
  });
}
function asphaltTex() {
  const r = rng(121);
  return canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#5a5650'; g.fillRect(0, 0, w, h);   // sun-bleached grey
    speckle(g, w, h, 30000, ['rgba(30,30,30,0.5)', 'rgba(150,145,135,0.5)', 'rgba(90,86,80,0.6)'], r, 1.6);
    g.strokeStyle = 'rgba(25,22,20,0.7)'; g.lineWidth = 1.2;   // crack network, tar-sealed
    for (let i = 0; i < 18; i++) { let x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 10; k++) { x += (r() - 0.5) * 40; y += (r() - 0.5) * 40; g.lineTo(x, y); } g.stroke(); }
    blotch(g, w, h, 20, 'rgba(200,170,120,0.18)', 30, 90, r);   // drifted sand
  });
}
export function labelTex(lines, bg, fg, w = 512, h = 256, font = 'bold 72px Georgia') {
  return canvas(w, h, (g) => {
    g.fillStyle = bg; g.fillRect(0, 0, w, h);
    const r = rng(lines.join('').length * 13); blotch(g, w, h, 12, 'rgba(255,240,200,0.18)', 20, 80, r); speckle(g, w, h, 2500, ['rgba(0,0,0,0.15)'], r, 1.5);
    g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = font;
    const lh = h / (lines.length + 0.6); lines.forEach((l, i) => g.fillText(l, w / 2, lh * (i + 0.8)));
  }, null);
}

// ---------------------------------------------------------------- materials
export function makeMats(TX) {
  const std = o => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
  // relief: a normal map from the colour texture's own light/dark (mortar and grout sink, stone faces stand out);
  // desktop only — phones and tablets skip the Sobel pass and the extra texture (tex.js isLow)
  const low = !TX || !TX.normalFromHeight || (TX.isLow && TX.isLow());
  const rel = (t, k = 1, str = 2) => { const o = { map: t }; if (!low) { const n = TX.normalFromHeight(t.image, str); n.repeat.copy(t.repeat); o.normalMap = n; o.normalScale = new THREE.Vector2(k, k); } return o; };
  const M = {};
  const PL = [[222, 196, 160], [214, 178, 136], [232, 216, 190], [200, 160, 118], [226, 204, 176], [190, 150, 112], [236, 226, 206], [208, 186, 150]];
  PL.forEach((c, i) => { M['plaster' + i] = std({ ...rel(plasterTex(c, 300 + i, i % 3 === 0 ? 1 : 0), 0.6, 1.6), roughness: 0.95 }); });
  M.plasterIn = std({ ...rel(plasterTex([236, 228, 210], 399, 0, false), 0.35, 1.2), roughness: 0.95 });   // [fix100] no rain streaks indoors   // whitewashed inside walls
  M.plasterBlue = std({ ...rel(plasterTex([150, 176, 196], 398, 0), 0.6, 1.6), roughness: 0.95 });
  M.mudBrick = std({ ...rel(mudBrickTex(), 0.9, 2.4), roughness: 1 });
  M.sandstone = std({ ...rel(sandstoneTex(), 1.0, 2.6), roughness: 0.95 });
  M.sand = std({ ...rel(sandTex(), 0.7, 1.8), roughness: 1 });
  if (!low) { const sn = TX.normalFromHeight(sandRippleHeight(), 2.2); sn.wrapS = sn.wrapT = THREE.RepeatWrapping; M.sand.normalMap = sn; M.sand.normalScale = new THREE.Vector2(0.9, 0.9); }   // [fix100] real wind ripples in relief   // [realism] ripples and pebbles in relief (desktop)
  M.rock = std({ ...rel(rockTex(), 1.0, 2.2), roughness: 1 });
  // the boulders: the same strata, a touch paler and dustier (sun-bleached sandstone)
  M.boulder = std({ ...rel(rockTex([[150, 112, 86], [172, 146, 116], [196, 182, 158]]), 1.2, 2.6), color: 0xeadcc4, roughness: 1 });   /* [design] duller strata + varnish: they read as orange plastic chips */
  M.beam = std({ ...rel(woodTex(), 0.8, 2.2), roughness: 0.9 });   // [realism] split, checked grain in relief
  M.blueWood = std({ map: plankTex([46, 92, 140], 131), roughness: 0.8 });
  M.greenWood = std({ map: plankTex([60, 110, 90], 132), roughness: 0.8 });
  M.greyWood = std({ map: plankTex([150, 138, 118], 133), roughness: 0.9 });
  M.redWood = std({ map: plankTex([140, 56, 40], 134), roughness: 0.8 });
  M.tile = std({ ...rel(tileTex('#b0603c', '#a85636'), 0.5, 1.6), roughness: 0.8 });
  M.tileB = std({ map: tileTex('#d8d0bc', '#3a5a7a'), roughness: 0.5 });
  M.earth = std({ map: canvas(256, 256, (g, w, h) => { g.fillStyle = '#9a7a58'; g.fillRect(0, 0, w, h); const r = rng(141); blotch(g, w, h, 30, 'rgba(70,50,30,0.25)', 10, 50, r); speckle(g, w, h, 5000, ['rgba(50,36,24,0.35)', 'rgba(200,170,130,0.3)'], r, 1.5); }), roughness: 1 });
  M.awn0 = std({ map: clothTex('#b8402a', '#e8dcc0', 151), side: THREE.DoubleSide, roughness: 0.95 });
  M.awn1 = std({ map: clothTex('#2a5a8a', '#e0d4b8', 152), side: THREE.DoubleSide, roughness: 0.95 });
  M.awn2 = std({ map: clothTex('#c89a30', '#7a3a1e', 153), side: THREE.DoubleSide, roughness: 0.95 });
  M.awn3 = std({ map: clothTex('#3a6a3a', '#e4d6b4', 154), side: THREE.DoubleSide, roughness: 0.95 });
  M.frond = std({ map: frondTex(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.85 });
  M.frondDead = std({ map: frondDeadTex(), alphaTest: 0.45, side: THREE.DoubleSide, roughness: 1 });
  M.palmBark = std({ ...rel(palmBarkTex(), 1.0, 2.6), roughness: 1 });   // [realism] the stubs of old frond bases stand out
  M.asphalt = std({ map: asphaltTex(), roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  M.paintW = std({ color: 0xe6dcc4, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  M.paintY = std({ color: 0xd0a030, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  M.gravel = std({ map: TX && TX.gravelTexture ? TX.gravelTexture() : sandTex(), color: 0xc8b090, roughness: 1 });
  // [realism] the splash zone at the foot of the walls: dirt and damp fading upward (v 0 = ground, 1 = top), ragged
  M.splash = std({ map: canvas(256, 128, (g, w, h) => { const r = rng(171); g.clearRect(0, 0, w, h);
    for (let x = 0; x < w; x += 2) { const top = h * (0.25 + 0.3 * Math.abs(Math.sin(x * 0.031 + 1.3)) + 0.25 * r()); const gr = g.createLinearGradient(0, h, 0, h - top); gr.addColorStop(0, 'rgba(96,70,46,0.8)'); gr.addColorStop(0.55, 'rgba(118,90,62,0.42)'); gr.addColorStop(1, 'rgba(130,100,70,0)'); g.fillStyle = gr; g.fillRect(x, h - top, 2, top); }
    for (let i = 0; i < 900; i++) { const y = h - Math.pow(r(), 2) * h * 0.7; g.fillStyle = `rgba(${r() < 0.5 ? '70,50,32' : '150,120,86'},${0.15 + r() * 0.3})`; g.fillRect(r() * w, y, 1 + r() * 2, 1 + r() * 2); }
  }), transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  M.splash.map.wrapT = THREE.ClampToEdgeWrapping;
  M.wadi = std({ ...rel(canvas(512, 512, (g, w, h) => { g.fillStyle = '#a88a66'; g.fillRect(0, 0, w, h); const r = rng(161); for (let i = 0; i < 900; i++) { const s = 2 + r() * 9; g.fillStyle = rgb([150, 130, 110], 0.6 + r() * 0.6); g.beginPath(); g.ellipse(r() * w, r() * h, s, s * (0.6 + r() * 0.4), r() * 3, 0, 7); g.fill(); } g.strokeStyle = 'rgba(70,50,30,0.5)'; g.lineWidth = 1; for (let i = 0; i < 80; i++) { let x = r() * w, y = r() * h; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (r() - 0.5) * 50; y += (r() - 0.5) * 50; g.lineTo(x, y); } g.stroke(); } }), 1.0, 2.6), roughness: 1 });   // [realism] cobbles and dried-mud cracks in relief
  M.corr = std({ map: corrTex([170, 160, 150]), roughness: 0.6, metalness: 0.5 });
  M.corrRust = std({ map: corrTex([150, 80, 44]), roughness: 0.8, metalness: 0.3 });
  const pm = (c, o = {}) => std({ ...(TX && TX.paintedMetalTexture ? { map: TX.paintedMetalTexture(c) } : { color: new THREE.Color(c[0] / 255, c[1] / 255, c[2] / 255) }), ...o });
  M.metal = std({ color: 0x8a8c8e, roughness: 0.45, metalness: 0.8 });
  M.darkMetal = std({ color: 0x2a2c2e, roughness: 0.5, metalness: 0.7 });
  M.rust = std({ map: corrTex([120, 64, 36]), color: 0xd8c8c0, roughness: 0.85, metalness: 0.35 });
  M.whiteMetal = pm([216, 214, 206], { roughness: 0.4, metalness: 0.45 });
  M.clay = std({ map: clayTex([176, 106, 64], 191), roughness: 0.85 });
  M.clayDark = std({ map: clayTex([122, 74, 46], 192), roughness: 0.9 });
  M.copper = std({ color: 0xb87040, roughness: 0.35, metalness: 0.9 });
  M.brass = std({ color: 0xc0a060, roughness: 0.3, metalness: 1 });
  M.dome = std({ map: plasterTex([238, 232, 216], 397, 0), roughness: 0.6 });
  M.domeGreen = std({ color: 0x3a7a6a, roughness: 0.4, metalness: 0.3 });
  M.glass = new THREE.MeshStandardMaterial({ color: 0xb8c6cc, roughness: 0.05, transparent: true, opacity: 0.3, depthWrite: false });
  M.black = std({ color: 0x141414, roughness: 0.6 });
  M.rubber = std({ color: 0x181818, roughness: 0.9 });
  { /* [design] tyre rubber: a chevron tread across the crown (v 0.35..0.65 of the section), moulded sidewall lettering, dust */
    const tr = (paint) => canvas(256, 128, (g, w, h) => { g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, w, h); g.fillStyle = '#0c0c0c';
      for (let x = 0; x < w; x += 8) { g.beginPath(); g.moveTo(x, h * 0.36); g.lineTo(x + 5, h * 0.5); g.lineTo(x, h * 0.64); g.lineTo(x + 3, h * 0.64); g.lineTo(x + 8, h * 0.5); g.lineTo(x + 3, h * 0.36); g.fill(); }
      g.fillStyle = 'rgba(60,60,60,0.8)'; for (let x = 4; x < w; x += 32) { g.fillRect(x, h * 0.12, 14, 3); g.fillRect(x, h * 0.84, 14, 3); }
      speckle(g, w, h, 2500, ['rgba(160,130,90,0.35)', 'rgba(90,80,60,0.3)'], rng(98), 1.5);
      if (paint) { const r = rng(99); for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(214,208,192,${0.35 + r() * 0.3})`; g.fillRect(r() * w, h * 0.3, 6 + r() * 30, h * (0.1 + r() * 0.3)); } }   // whitewash, flaking (the strip markers)
    });
    M.tyre = std({ map: tr(false), roughness: 0.92 }); M.tyrePaint = std({ map: tr(true), roughness: 0.85 });
  }
  const fab = (c, sd, hex) => std(TX && TX.fabricTexture ? { map: TX.fabricTexture(c, sd), roughness: 1 } : { color: hex, roughness: 1 });
  M.fabricA = fab([138, 58, 42], 201, 0x8a3a2a); M.fabricB = fab([42, 74, 106], 202, 0x2a4a6a); M.fabricC = fab([216, 200, 160], 203, 0xd8c8a0);
  M.rug0 = std({ map: rugTex(0), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
  M.rug1 = std({ map: rugTex(1), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
  M.rug2 = std({ map: rugTex(2), roughness: 1, polygonOffset: true, polygonOffsetFactor: -2 });
  M.water = new THREE.MeshStandardMaterial({ color: 0x3a4a2a, roughness: 0.08, metalness: 0.2 });   // the well: dark, scummed green
  M.waterGlow = new THREE.MeshStandardMaterial({ color: 0x4a6a2a, roughness: 0.1, emissive: 0x2a5a10, emissiveIntensity: 0.5 });
  M.fruit0 = std({ color: 0xd88a20, roughness: 0.5 }); M.fruit1 = std({ color: 0x9a2a1a, roughness: 0.5 }); M.fruit2 = std({ color: 0x6a8a2a, roughness: 0.6 }); M.fruit3 = std({ color: 0x5a3a20, roughness: 0.7 });   // oranges, pomegranates, melons, dates
  M.spice0 = std({ map: spiceTex([200, 80, 26], 171), roughness: 1 }); M.spice1 = std({ map: spiceTex([216, 168, 32], 172), roughness: 1 }); M.spice2 = std({ map: spiceTex([106, 58, 26], 173), roughness: 1 });
  M.burlap = std({ map: TX && TX.burlapTexture ? TX.burlapTexture() : clothTex('#b89a6a', '#a88a5a', 155), color: 0xe8d4b0, roughness: 1 });
  M.jerryR = std({ map: jerryTex([168, 40, 30], 181), roughness: 0.55 }); M.jerryW = std({ map: jerryTex([226, 222, 210], 182), roughness: 0.5 }); M.jerryB = std({ map: jerryTex([40, 80, 150], 183), roughness: 0.55 });
  // the lanterns (oil lamps, bulbs in tin shades): dim by day, bright at night — desert.js drives emissiveIntensity
  M.lanternOn = std({ color: 0xffe0a0, emissive: 0xffb050, emissiveIntensity: 0.4, roughness: 0.3 });
  // [fix100] G.lantern = a tin frame + a glass core in one geometry: its 'aFrame' attribute (1 on the frame) turns
  // those vertices into dark blackened tin with no glow; geometry without it (G.ubox reflectors) reads 0 = all glow
  M.lanternOn.onBeforeCompile = sh => {
    sh.vertexShader = 'attribute float aFrame;\nvarying float vFrame;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFrame = aFrame;');
    sh.fragmentShader = 'varying float vFrame;\n' + sh.fragmentShader
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.06, 0.055, 0.05), vFrame);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.75, vFrame);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.0 - vFrame;');
  };
  M.lanternOn.customProgramCacheKey = () => 'd_lanternFrame';
  M.lanternFrame = M.darkMetal || std({ color: 0x2a2c2e, roughness: 0.5, metalness: 0.7 });   // [fix100] for a split frame/glass draw
  M.canopyStrip = std({ color: 0xf4f2ea, emissive: 0xfff4dc, emissiveIntensity: 0.1, roughness: 0.3 });
  // the warm pool of light a lamp throws on the ground at night (additive, faded at the rim; desert.js fades it in)
  M.pool = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
    const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    return new THREE.MeshBasicMaterial({ map: t, color: 0xffb060, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, visible: false });
  })();
  M.signBack = std({ map: corrTex([150, 146, 138]), roughness: 0.6, metalness: 0.4 });
  M.white = pm([232, 228, 216], { roughness: 0.5 });
  M.red = pm([168, 40, 30], { roughness: 0.5, metalness: 0.2 });
  M.plane = pm([216, 216, 208], { roughness: 0.45, metalness: 0.45 });
  M.planeStripe = pm([138, 42, 30], { roughness: 0.45, metalness: 0.3 });
  M.fascia = std({ map: fasciaTex(), roughness: 0.6, metalness: 0.2 });
  M.pump = std({ map: pumpTex(), roughness: 0.55, metalness: 0.15 });
  for (let i = 0; i < 4; i++) M['goods' + i] = std(TX && TX.productTexture ? { map: TX.productTexture('box', i * 2 + 1), roughness: 0.7 } : { color: [0xa8281e, 0xe8e4d8, 0x2a4a6a, 0xc89a30][i], roughness: 0.7 });
  M.cactus = std({ map: cactusTex(), roughness: 0.85 });
  M.scrub = std({ map: scrubTex(), roughness: 1 });
  M.scrubCard = std({ map: scrubCardTex(), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1 });   /* [design] */
  M.pebble = std({ ...rel(pebbleTex(), 0.8, 2), color: 0xf0e8dc, roughness: 0.95 });   /* [design] */
  M.crop = std({ map: cropTex(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.9 });
  M.blood = std({ color: 0x4a0806, roughness: 0.4, transparent: true, opacity: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  M.soot = std({ color: 0x141210, roughness: 1, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  M.fire = new THREE.MeshBasicMaterial({ color: 0xff8a30 });
  return M;
}

const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
export const mat4 = (x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) => { _q.setFromEuler(_e.set(rx, ry, rz, 'YXZ')); return new THREE.Matrix4().compose(_p.set(x, y, z), _q, _s.set(sx, sy, sz)); };

// ---------------------------------------------------------------- shared prop geometry
// [fix100] a hanging tin lantern, hung from y=0 down to -0.26: hook ring, pierced cone cap, 6 corner struts, base
// tray (the frame) around a glass chimney (the core). Returned both separate and merged with the aFrame flag.
function lanternGeo() {
  const flat = (g, fr) => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); g.setAttribute('aFrame', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(fr), 1)); return g; };
  const parts = [
    new THREE.TorusGeometry(0.025, 0.006, 4, 10).translate(0, -0.02, 0),
    new THREE.ConeGeometry(0.105, 0.07, 6).translate(0, -0.075, 0),
    new THREE.CylinderGeometry(0.105, 0.105, 0.012, 6).translate(0, -0.112, 0),
    new THREE.CylinderGeometry(0.1, 0.085, 0.03, 6).translate(0, -0.245, 0),
  ];
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; parts.push(new THREE.BoxGeometry(0.012, 0.12, 0.012).translate(Math.sin(a) * 0.098, -0.17, Math.cos(a) * 0.098)); }
  const frame = mergeGeometries(parts.map(g => flat(g, 1))), glass = flat(new THREE.CylinderGeometry(0.075, 0.08, 0.12, 12).translate(0, -0.17, 0), 0);
  const lantern = mergeGeometries([frame, glass]); lantern.computeBoundingSphere();
  return { lantern, lanternFrame: frame, lanternGlass: glass };
}
export function makeGeo() {
  const lathe = (pts, seg = 16) => new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg);
  const G = {
    ubox: new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    ucyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 12).translate(0, 0.5, 0),
    // clay pots: a tall water jar, a squat cooking pot, a big storage amphora
    jar: lathe([[0, 0], [0.09, 0], [0.16, 0.12], [0.2, 0.3], [0.17, 0.48], [0.08, 0.6], [0.075, 0.68], [0.1, 0.72], [0.085, 0.73]]),
    pot: lathe([[0, 0], [0.12, 0], [0.2, 0.08], [0.22, 0.18], [0.17, 0.28], [0.18, 0.31], [0.165, 0.32]]),
    amphora: lathe([[0, 0], [0.05, 0], [0.18, 0.25], [0.28, 0.6], [0.24, 0.9], [0.1, 1.05], [0.08, 1.2], [0.12, 1.24], [0.1, 1.25]]),
    // a palm: trunk is a gently tapering cylinder (bent per instance by its matrix), fronds a curved strip
    palmTrunk: (() => { const g = new THREE.CylinderGeometry(0.17, 0.26, 1, 9, 8, true).translate(0, 0.5, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + y * y * 0.35); p.setX(i, p.getX(i) * (1 + 0.06 * Math.sin(y * 60))); p.setZ(i, p.getZ(i) * (1 + 0.06 * Math.sin(y * 60))); } g.computeVertexNormals(); return g; })(),
    frond: (() => { const g = new THREE.PlaneGeometry(1.1, 3.2, 1, 8).translate(0, 1.6, 0).rotateX(-Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const z = -p.getZ(i); p.setY(i, z * 0.45 - z * z * 0.16); p.setX(i, p.getX(i) * (1 - z / 4)); } g.computeVertexNormals(); return g; })(),
    palmCrown: new THREE.SphereGeometry(0.32, 10, 6),
    dates: new THREE.SphereGeometry(0.18, 8, 6).scale(1, 1.4, 1),
    boulder: (() => { const g = new THREE.IcosahedronGeometry(1, 2); const p = g.attributes.position, r = rng(17); for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 0.8 + 0.25 * Math.sin(x * 3.1 + z * 2.3) + 0.12 * Math.sin(y * 5 + x * 4); p.setXYZ(i, x * n, y * n * 0.75, z * n); } g.computeVertexNormals(); return g; })(),
    // a saguaro: ribbed trunk and arm (8 ribs, matching the 8 ribs painted on its skin), rounded tops
    cactus: (() => {
      const rib = (rt, rb, hh, seg = 24) => { const g = new THREE.CylinderGeometry(rt, rb, hh, seg, 6); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + 0.09 * Math.cos(a * 8); p.setX(i, x * k); p.setZ(i, z * k); } return g; };
      const cap = (rr) => { const g = new THREE.SphereGeometry(rr, 24, 6, 0, Math.PI * 2, 0, Math.PI / 2); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + 0.09 * Math.cos(a * 8); p.setX(i, x * k); p.setZ(i, z * k); } return g; };
      const parts = [rib(0.16, 0.2, 2.2).translate(0, 1.1, 0), cap(0.16).translate(0, 2.2, 0), rib(0.1, 0.1, 0.7, 16).translate(0, 1.6, 0).translate(0.38, 0, 0), rib(0.1, 0.1, 0.4, 16).rotateZ(Math.PI / 2).translate(0.2, 1.25, 0), cap(0.1).translate(0.38, 1.95, 0)];
      const m = mergeGeometries(parts.map(g => g.toNonIndexed())); m.computeVertexNormals(); return m;
    })(),
    // a 20-litre jerrycan: the body, a carry handle on top, a spout cap at one corner
    jerry: (() => {
      const body = new THREE.BoxGeometry(0.3, 0.42, 0.17, 2, 2, 1).translate(0, 0.21, 0);
      const handle = new THREE.TorusGeometry(0.06, 0.016, 6, 10, Math.PI).translate(-0.04, 0.42, 0);
      const spout = new THREE.CylinderGeometry(0.03, 0.035, 0.06, 10).translate(0.1, 0.45, 0);
      const ridge = new THREE.BoxGeometry(0.28, 0.02, 0.18).translate(0, 0.21, 0);
      return mergeGeometries([body, handle, spout, ridge].map(g => g.toNonIndexed()));
    })(),
    // [realism] a creosote / saltbush clump: three ragged lobes (spiky, uneven outline) instead of one smooth dome
    scrub: (() => {
      const lobe = (rr, ox, oz, hh, sd) => { const g = new THREE.IcosahedronGeometry(rr, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 0.72 + 0.22 * Math.sin(x * 23 + z * 17 + sd) * Math.sin(y * 19 - x * 13) + 0.14 * Math.sin(z * 31 + y * 7 + sd); p.setXYZ(i, x * n + ox, Math.max(-0.02, y * n * hh + rr * 0.35), z * n + oz); } return g; };
      const g = mergeGeometries([lobe(0.42, 0, 0, 1.05, 1), lobe(0.3, 0.26, 0.14, 0.9, 2), lobe(0.28, -0.2, -0.2, 0.85, 3)].map(x => x.toNonIndexed())); g.computeVertexNormals(); return g;
    })(),
    scrubCard: (() => {   /* [design] three upright cards and three leaning out (a dome of twigs), rooted at y 0 */
      const a = []; for (let k = 0; k < 3; k++) a.push(new THREE.PlaneGeometry(1.15, 1.0).translate(0, 0.5, 0).rotateY(k * Math.PI / 3 + 0.3));
      for (let k = 0; k < 3; k++) a.push(new THREE.PlaneGeometry(1.0, 0.85).translate(0, 0.42, 0).rotateX(-0.5).translate(0, 0, 0.12).rotateY(k * Math.PI * 2 / 3));
      const g = mergeGeometries(a); g.computeBoundingSphere(); return g; })(),
    tuft: (() => { const a = []; for (let k = 0; k < 3; k++) a.push(new THREE.PlaneGeometry(0.7, 0.5).translate(0, 0.25, 0).rotateY(k * Math.PI / 3)); return mergeGeometries(a); })(),
    fruit: new THREE.SphereGeometry(0.06, 8, 6),
    melon: new THREE.SphereGeometry(0.15, 10, 8).scale(1, 0.85, 1.2),
    sack: (() => { const g = new THREE.CylinderGeometry(0.22, 0.26, 0.55, 10, 3).translate(0, 0.275, 0); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y > 0.5) { p.setX(i, p.getX(i) * 0.55); p.setZ(i, p.getZ(i) * 0.55); } } g.computeVertexNormals(); return g; })(),
    spice: new THREE.ConeGeometry(0.16, 0.18, 12).translate(0, 0.09, 0),
    basket: new THREE.CylinderGeometry(0.24, 0.2, 0.16, 14, 1).translate(0, 0.08, 0),
    crate: new THREE.BoxGeometry(0.6, 0.42, 0.42).translate(0, 0.21, 0),
    barrel: new THREE.CylinderGeometry(0.29, 0.29, 0.88, 14).translate(0, 0.44, 0),
    tire: (() => { /* [design] a real tyre section (square shoulders, sidewalls, a bead), not a torus: uv v runs round the section, u round the tyre */
      const P = [[0.2, 0.03], [0.24, 0.0], [0.36, 0.0], [0.405, 0.035], [0.415, 0.11], [0.405, 0.185], [0.36, 0.22], [0.24, 0.22], [0.2, 0.19], [0.2, 0.03]].map(q => new THREE.Vector2(q[0], q[1]));
      const g = new THREE.LatheGeometry(P, 22); g.computeVertexNormals(); return g; })(),
    cushion: new THREE.BoxGeometry(0.6, 0.12, 0.6).translate(0, 0.06, 0),
    ...lanternGeo(),   // [fix100] lantern (frame+glass, one draw), lanternFrame, lanternGlass
    rug: new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    // [realism] a weathered river stone: rounded, lumpy, flattened (not a crisp dodecahedron)
    stone: (() => { const g = new THREE.IcosahedronGeometry(0.3, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), n = 0.85 + 0.18 * Math.sin(x * 11 + z * 7) + 0.08 * Math.sin(y * 17 + x * 9); p.setXYZ(i, x * n * 1.1, y * n * 0.7, z * n); } g.computeVertexNormals(); return g; })(),
    teapot: lathe([[0, 0], [0.06, 0], [0.08, 0.05], [0.07, 0.1], [0.03, 0.13], [0.035, 0.16], [0, 0.17]], 10),
    sphere: new THREE.SphereGeometry(1, 20, 12),
    hemi: new THREE.SphereGeometry(1, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
    cone: new THREE.ConeGeometry(1, 1, 16).translate(0, 0.5, 0),
    tank: new THREE.CylinderGeometry(1, 1, 1, 24).translate(0, 0.5, 0),
    post: new THREE.CylinderGeometry(0.06, 0.06, 1, 6).translate(0, 0.5, 0),
    bucket: new THREE.CylinderGeometry(0.14, 0.11, 0.26, 12, 1, true).translate(0, 0.13, 0),
  };
  return G;
}

// ---------------------------------------------------------------- install into the map kit
// Adds the desert materials to K.MAT (all prefixed 'd_' so they never clash with the world's) and their tiling to
// K.TILE; returns { M (the same materials, unprefixed), G (prop geometry) }.
export function install(K) {
  const M = makeMats(K.TX), G = makeGeo();
  const TILES = { plaster: 6, plasterIn: 8, plasterBlue: 6, mudBrick: 2, sandstone: 4.5, sand: 4, rock: 8, beam: 1.2, tile: 1.6, tileB: 1.2, earth: 2.5, asphalt: 6, paintW: 1, paintY: 1, gravel: 2, wadi: 6, corr: 1.5, corrRust: 1.5, blueWood: 1.2, greenWood: 1.2, greyWood: 1.2, redWood: 1.2, awn: 2, dome: 3 };
  for (const [k, m] of Object.entries(M)) {
    K.MAT['d_' + k] = m;
    const base = k.replace(/\d+$/, '');
    K.TILE['d_' + k] = TILES[k] ?? TILES[base] ?? 2;
  }
  return { M, G };
}

// ---------------------------------------------------------------- designed fronts (decor.js): the village's own cells
// shop shelves full of goods, the café's chalk menu, a painted retablo for the chapel altar, a carved chest front, a
// wardrobe, the mechanic's tool wall and chest. One atlas → one material for all of them.
import { decor, P2 as S, XCELLS, rgb as drgb } from './decor.js';
const DCELLS = [
  ['wood', (g, w, h, r) => S.grain(g, 0, 0, w, h, r, [128, 86, 50]), { rough: 0.75, metal: 0 }],
  // a shop shelf bay: tins, rice and flour bags, bottles of oil, soap boxes, tea packets
  ['shelf', (g, w, h, r) => {
    S.grain(g, 0, 0, w, h, r, [96, 66, 40], false);
    for (let j = 0; j < 4; j++) { const y1 = (j + 1) * h / 4; g.fillStyle = '#5a3a20'; g.fillRect(0, y1 - 7, w, 7); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, y1 - 7 - h / 4 * 0.85, w, h / 4 * 0.85 - 7);
      let x = 4; while (x < w - 12) { const k = r(); let bw, bh;
        if (k < 0.3) { bw = 16; bh = h / 4 * 0.42; g.fillStyle = '#c8ccd0'; g.fillRect(x, y1 - 7 - bh, bw, bh); g.fillStyle = ['#c82a1a', '#e8b020', '#2a7a3a', '#2a4ab0'][(r() * 4) | 0]; g.fillRect(x, y1 - 7 - bh * 0.78, bw, bh * 0.5); g.fillStyle = '#fff'; g.fillRect(x + 3, y1 - 7 - bh * 0.6, bw - 6, 3); }
        else if (k < 0.5) { bw = 12; bh = h / 4 * 0.7; g.fillStyle = ['#d8b030', '#a8c040', '#e8e0c0'][(r() * 3) | 0]; g.fillRect(x + 2, y1 - 7 - bh * 0.8, bw - 4, bh * 0.8); g.fillRect(x + 4, y1 - 7 - bh, bw - 8, bh * 0.2); g.fillStyle = '#c82a1a'; g.fillRect(x + 2, y1 - 7 - bh * 0.5, bw - 4, bh * 0.2); }
        else if (k < 0.75) { bw = 30; bh = h / 4 * 0.6; g.fillStyle = r() < 0.5 ? '#f0ead8' : '#d8c8a0'; g.beginPath(); g.moveTo(x, y1 - 7); g.lineTo(x + 3, y1 - 7 - bh); g.lineTo(x + bw - 3, y1 - 7 - bh); g.lineTo(x + bw, y1 - 7); g.fill(); g.fillStyle = ['#2a6a3a', '#a82a1a', '#2a4a8a'][(r() * 3) | 0]; g.fillRect(x + 6, y1 - 7 - bh * 0.6, bw - 12, bh * 0.25); }
        else { bw = 22; bh = h / 4 * 0.5; g.fillStyle = ['#e85a20', '#2a8ad8', '#f0d020', '#8a3ac8', '#30a060'][(r() * 5) | 0]; g.fillRect(x, y1 - 7 - bh, bw, bh); g.fillStyle = 'rgba(255,255,255,0.7)'; g.fillRect(x + 3, y1 - 7 - bh * 0.7, bw - 6, bh * 0.25); }
        x += bw + 2; } }
  }, { rough: 0.7, metal: 0 }],
  // the café's chalkboard menu
  ['menu', (g, w, h, r) => {
    S.grain(g, 0, 0, w, h, r, [110, 70, 40]); g.fillStyle = '#1e2a24'; g.fillRect(10, 10, w - 20, h - 20); S.speck(g, 10, 10, w - 20, h - 20, 1500, ['rgba(255,255,255,0.05)'], r);
    S.text(g, 'CAFÉ OASIS', w / 2, h * 0.13, h * 0.09, '#f0e6cc', 'center', 'bold', 'Georgia, serif');
    [['QAHWA (coffee)', '2'], ['SHAI · mint tea', '1'], ['FALAFEL', '3'], ['FUL MEDAMES', '3'], ['HUMMUS & BREAD', '2'], ['DATES', '1'], ['LEMONADE', '2']].forEach(([a, b], i) => { const y = h * (0.27 + i * 0.1); S.text(g, a, w * 0.1, y, h * 0.052, '#e8e4d8', 'left', 'normal', 'Georgia, serif', w * 0.62); S.text(g, b, w * 0.88, y, h * 0.055, '#f0c860', 'right', 'bold', 'Georgia, serif'); });
    g.strokeStyle = '#f0c860'; g.lineWidth = 2; g.beginPath(); g.moveTo(w * 0.2, h * 0.2); g.lineTo(w * 0.8, h * 0.2); g.stroke();
  }, { rough: 0.9, metal: 0 }],
  // a painted retablo (the saint, a gold frame) for the chapel altar
  ['retablo', (g, w, h, r) => {
    g.fillStyle = '#b8902a'; g.fillRect(0, 0, w, h); S.bevel(g, 0, 0, w, h, 8, 0.4); g.fillStyle = '#2a3a6a'; g.fillRect(w * 0.1, h * 0.08, w * 0.8, h * 0.84);
    const gr = g.createRadialGradient(w / 2, h * 0.3, 4, w / 2, h * 0.3, w * 0.3); gr.addColorStop(0, '#f8e8a0'); gr.addColorStop(1, 'rgba(248,232,160,0)'); g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#e8c8a0'; g.beginPath(); g.arc(w / 2, h * 0.3, w * 0.08, 0, 7); g.fill();
    g.fillStyle = '#7a2a1a'; g.beginPath(); g.moveTo(w * 0.38, h * 0.4); g.lineTo(w * 0.62, h * 0.4); g.lineTo(w * 0.7, h * 0.85); g.lineTo(w * 0.3, h * 0.85); g.fill();
    g.fillStyle = '#e8dcc0'; g.beginPath(); g.moveTo(w * 0.44, h * 0.4); g.lineTo(w * 0.56, h * 0.4); g.lineTo(w * 0.6, h * 0.85); g.lineTo(w * 0.4, h * 0.85); g.fill();
    g.strokeStyle = '#f0d060'; g.lineWidth = 3; g.beginPath(); g.arc(w / 2, h * 0.3, w * 0.12, 0, 7); g.stroke();
    for (let i = 0; i < 12; i++) { g.fillStyle = ['#c82a1a', '#f0c020', '#e8e8e8'][i % 3]; g.beginPath(); g.arc(w * (0.15 + (i % 6) * 0.14), h * (i < 6 ? 0.9 : 0.12), 5, 0, 7); g.fill(); }
  }, { rough: 0.5, metal: 0.3 }],
  // a carved cedar chest front with brass corners
  ['chest', (g, w, h, r) => {
    S.grain(g, 0, 0, w, h, r, [120, 58, 34], false); S.bevel(g, 0, 0, w, h, 4, 0.4);
    for (let i = 0; i < 3; i++) { const x = w * (0.06 + i * 0.31), ww = w * 0.27; S.inset(g, x, h * 0.18, ww, h * 0.64, 3, 0.4); g.strokeStyle = 'rgba(40,20,10,0.6)'; g.lineWidth = 3; g.beginPath(); for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + Math.PI / 4; g.moveTo(x + ww / 2, h * 0.5); g.lineTo(x + ww / 2 + Math.cos(a) * ww * 0.35, h * 0.5 + Math.sin(a) * h * 0.25); } g.stroke(); g.beginPath(); g.arc(x + ww / 2, h * 0.5, ww * 0.18, 0, 7); g.stroke(); }
    g.fillStyle = '#c8a050'; for (const [x, y] of [[0, 0], [w - 24, 0], [0, h - 24], [w - 24, h - 24]]) g.fillRect(x, y, 24, 24);
    g.fillStyle = '#2a2018'; g.fillRect(w / 2 - 10, h * 0.06, 20, 26); g.fillStyle = '#c8a050'; g.fillRect(w / 2 - 6, h * 0.08, 12, 14);
  }, { rough: 0.6, metal: 0.15 }],
  // a tall painted wardrobe: two doors with carved arches, ring pulls
  ['wardrobe', (g, w, h, r) => {
    S.grain(g, 0, 0, w, h, r, [60, 110, 92]); g.fillStyle = 'rgba(60,110,92,0.6)'; g.fillRect(0, 0, w, h);
    for (const x0 of [0, w / 2]) { S.bevel(g, x0 + 4, 4, w / 2 - 8, h - 8, 3, 0.35); g.strokeStyle = '#e8d8a8'; g.lineWidth = 3; g.beginPath(); g.moveTo(x0 + w * 0.08, h * 0.9); g.lineTo(x0 + w * 0.08, h * 0.3); g.quadraticCurveTo(x0 + w / 4, h * 0.08, x0 + w * 0.42, h * 0.3); g.lineTo(x0 + w * 0.42, h * 0.9); g.closePath(); g.stroke();
      g.fillStyle = '#c84a2a'; g.beginPath(); g.arc(x0 + w / 4, h * 0.42, 8, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(w / 2 - 1.5, 0, 3, h); for (const x of [w / 2 - 12, w / 2 + 12]) { g.strokeStyle = '#c8a050'; g.lineWidth = 3; g.beginPath(); g.arc(x, h * 0.52, 7, 0, 7); g.stroke(); }
  }, { rough: 0.65, metal: 0 }],
  ['tools', ...XCELLS.tools],
  ['toolchest', ...XCELLS.toolchest],
];
let DD = null;
export function desertDecor(K) { const D = decor(K); if (!DD || DD.D !== D) DD = { D, DA: D.atlas('desert', DCELLS) }; return DD; }
void drgb;

// [gfx] THE SAND: wind ripples (shaded and lit: they tilt the normal, so the low sun rakes across them) and, far off on
// the flat, a heat shimmer — the hot air mirrors the hazy sky in wavering pools that slide about. Chained onto the
// world's ground shader (one material: the terrain + the endless sheet). Phones: the ripples' colour only, a still mirage.
export function sandGround(K, gm) {
  if (typeof location !== 'undefined' && /[?&]nomapgfx\b/.test(location.search)) return;   // (tests: before / after)
  const low = !!(K.TX && K.TX.isLow && K.TX.isLow()), uT = { value: 0 };
  const prev = gm.onBeforeCompile, prevKey = gm.customProgramCacheKey ? gm.customProgramCacheKey.bind(gm) : null;
  gm.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(gm, sh, r);
    sh.uniforms.uHeat = uT;
    const hasMask = /float dirtK\b/.test(sh.fragmentShader), hasN = /varying vec3 vWN;/.test(sh.fragmentShader);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSW;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvSW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vSW; uniform float uHeat; float sRip = 0.0, sK = 0.0, sFade = 0.0, sCos = 0.0;
      float sh2(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
      float sn2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(sh2(i), sh2(i+vec2(1,0)), f.x), mix(sh2(i+vec2(0,1)), sh2(i+vec2(1,1)), f.x), f.y); }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec2 w2 = vSW.xz; float dist = length(cameraPosition - vSW);
        sK = ${hasMask ? '1.0 - smoothstep(0.15, 0.5, dirtK)' : '1.0'};
        ${hasN ? 'sK *= smoothstep(0.82, 0.97, vWN.y);' : ''}
        // ripples ~0.55 m apart, crests bent by two layers of noise, running across the prevailing wind
        float ph = dot(w2, vec2(0.83, 0.56)) * 11.5 + sn2(w2 * 0.21) * 7.0 + sn2(w2 * 0.9) * 1.2;
        float aa = clamp(1.0 - fwidth(ph) * 0.35, 0.0, 1.0);
        sFade = aa * aa * (1.0 - smoothstep(10.0, 38.0, dist)) * sK * smoothstep(0.25, 0.75, sn2(w2 * 0.07) * 0.7 + sn2(w2 * 0.23 + 5.0) * 0.3);   /* [design] fade sooner, in patches: no moire */
        float s = sin(ph); sCos = cos(ph);
        sRip = s * 0.5 + 0.5; sRip = sRip * sRip;                          // sharp bright crests, wide soft troughs
        diffuseColor.rgb *= mix(1.0, 0.92 + 0.14 * sRip, sFade);   /* [design] lower contrast */
        // big wind-blown drifts: paler crests, darker hollows (long wavelengths, no aliasing)
        float big = sn2(w2 * 0.045 + 3.0) * 0.65 + sn2(w2 * 0.12) * 0.35;
        diffuseColor.rgb *= mix(1.0, 0.9 + 0.2 * big, sK * 0.8);
      }`);
    if (!low) sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      { vec3 tw = vec3(0.83, 0.0, 0.56) * (-sCos * 0.7 * sFade);   // the slope of the ripple, as a world-space tilt
        normal = normalize(normal + (viewMatrix * vec4(tw, 0.0)).xyz); }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      #ifdef USE_FOG
      { float dist = length(cameraPosition.xz - vSW.xz), hk = smoothstep(30.0, 95.0, dist) * sK;
        if (hk > 0.001) {
          vec2 q = vSW.xz * vec2(0.05, 0.11) + vec2(uHeat * 0.35, uHeat * -0.12);
          float pool = smoothstep(0.52, 0.78, sn2(q) * 0.7 + sn2(q * 2.7 + uHeat * 0.6) * 0.3);
          float wav = 0.75 + 0.25 * sin(vSW.x * 0.9 + uHeat * 5.0 + sn2(vSW.xz * 0.3) * 6.0);
          totalEmissiveRadiance += fogColor * pool * wav * hk * 0.8;
          diffuseColor.rgb *= 1.0 - pool * hk * 0.45;
        } }
      #endif`);
  };
  gm.customProgramCacheKey = () => (prevKey ? prevKey() : '') + '|gfx-sand' + (low ? 'L' : '');
  gm.needsUpdate = true;
  if (!low && K.W && K.W.anims) K.W.anims.push((dt) => { uT.value += Math.min(dt || 0.016, 0.1); });
}

// ================================================================ [details] CAMELS + desert details (caravan camp)
// Dromedaries built from shaped, merged primitives with a vertex-colour pass (dark callused knees, darker hump hair,
// near-black eyes, a red rope halter), one fur material per coat colour; the neck+head, jaw and tail are separate
// meshes so the map can bob, chew and swish them for a few rotations a frame. Plus the camp's props: rusted car
// hulks, satellite dishes, prickly pear / barrel cactus / ocotillo, tumbleweeds, hay bales, a galvanised stock tank.
function furTex(seed) {   // [details] coarse camel wool: short strands at a slant, tufts, dust (neutral; tinted per coat)
  const r = rng(seed);
  return canvas(256, 256, (g, w, h) => {
    g.fillStyle = 'rgb(214,196,168)'; g.fillRect(0, 0, w, h);
    blotch(g, w, h, 30, 'rgba(255,240,215,0.22)', 10, 40, r); blotch(g, w, h, 30, 'rgba(120,90,60,0.16)', 8, 34, r);
    g.lineCap = 'round';
    for (let i = 0; i < 5200; i++) { const x = r() * w, y = r() * h, a = 1.25 + (r() - 0.5) * 0.7, l = 2 + r() * 6; const k = r(); g.strokeStyle = k < 0.45 ? `rgba(110,82,56,${0.18 + r() * 0.25})` : `rgba(250,236,210,${0.15 + r() * 0.25})`; g.lineWidth = 0.6 + r() * 0.9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    speckle(g, w, h, 1500, ['rgba(90,66,44,0.3)', 'rgba(255,245,225,0.3)'], r, 1.2);
  }, [3, 2]);
}
function kilimTex(seed, a, b, c) {   // [details] a woven kilim: bands of stepped diamonds, stripes, a little fading
  const r = rng(seed);
  return canvas(256, 256, (g, w, h) => {
    g.fillStyle = a; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 64) {
      g.fillStyle = c; g.fillRect(0, y, w, 6); g.fillRect(0, y + 58, w, 6); g.fillStyle = b; g.fillRect(0, y + 8, w, 3); g.fillRect(0, y + 53, w, 3);
      for (let x = 0; x < w; x += 32) { for (let s = 0; s < 4; s++) { g.fillStyle = s % 2 ? c : b; const k = 16 - s * 4; g.fillRect(x + 16 - k, y + 32 - (4 - s) * 4, k * 2, (4 - s) * 8); } g.fillStyle = a; g.fillRect(x + 14, y + 30, 4, 4); }
    }
    for (let y = 0; y < h; y += 2) { g.fillStyle = 'rgba(0,0,0,0.07)'; g.fillRect(0, y, w, 1); }
    blotch(g, w, h, 14, 'rgba(255,240,210,0.16)', 20, 60, r); speckle(g, w, h, 2500, ['rgba(0,0,0,0.18)', 'rgba(255,255,255,0.12)'], r, 1.2);
  });
}
function hayTex() {
  const r = rng(611);
  return canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#c8a860'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { const x = r() * w, y = r() * h, l = 6 + r() * 20, a = (r() - 0.5) * 0.5; g.strokeStyle = r() < 0.5 ? `rgba(120,92,40,${0.3 + r() * 0.3})` : `rgba(240,220,150,${0.3 + r() * 0.4})`; g.lineWidth = 0.8 + r(); g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
    for (const u of [0.28, 0.72]) { g.fillStyle = 'rgba(70,50,30,0.75)'; g.fillRect(u * w - 2, 0, 4, h); }   // the twine
  });
}
function hulkTex(paint, seed) {   // [details] a car left in the sun 30 years: chalky paint flaking off orange-brown rust, pits, runs
  const r = rng(seed);
  return canvas(512, 512, (g, w, h) => {
    g.fillStyle = '#7a4424'; g.fillRect(0, 0, w, h);
    blotch(g, w, h, 60, 'rgba(150,80,36,0.35)', 10, 60, r); blotch(g, w, h, 40, 'rgba(50,28,16,0.35)', 6, 40, r);
    for (let i = 0; i < 26; i++) { const x = r() * w, y = r() * h, rx = 20 + r() * 70, ry = 14 + r() * 50; g.fillStyle = rgb(paint, 0.85 + r() * 0.3); g.beginPath(); for (let a = 0; a < 6.3; a += 0.3) { const k = 0.6 + r() * 0.5; g.lineTo(x + Math.cos(a) * rx * k, y + Math.sin(a) * ry * k); } g.closePath(); g.fill(); }
    speckle(g, w, h, 9000, ['rgba(60,30,14,0.5)', 'rgba(190,110,50,0.4)', 'rgba(230,220,200,0.25)'], r, 1.8);
    for (let i = 0; i < 50; i++) { const x = r() * w, gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(110,50,20,0.4)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(x, r() * h * 0.5, 1.5 + r() * 3, h * (0.1 + r() * 0.3)); }
  });
}
function padTex() {   // [details] prickly pear pad: waxy blue-green, areoles with spine tufts in a diamond grid
  const r = rng(612);
  return canvas(256, 256, (g, w, h) => {
    g.fillStyle = '#5e8a4a'; g.fillRect(0, 0, w, h); blotch(g, w, h, 24, 'rgba(160,190,140,0.25)', 10, 50, r); blotch(g, w, h, 14, 'rgba(150,130,80,0.2)', 10, 40, r);
    for (let y = 8; y < h; y += 22) for (let x = ((y / 22) | 0) % 2 ? 19 : 8; x < w; x += 22) { g.fillStyle = 'rgba(120,96,60,0.9)'; g.beginPath(); g.arc(x, y, 2.2, 0, 7); g.fill(); g.strokeStyle = 'rgba(244,236,210,0.8)'; g.lineWidth = 0.6; for (let q = 0; q < 3; q++) { const a = r() * 6.28; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 6, y + Math.sin(a) * 6); g.stroke(); } }
  });
}
let XTRA = null;
export function desertExtras(K) {   // [details] materials (K.MAT d_*) + geometry, built once
  if (XTRA && XTRA.K === K) return XTRA;
  const TX = K.TX, low = !TX || !TX.normalFromHeight || (TX.isLow && TX.isLow());
  const std = o => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
  const rel = (t, k = 1, str = 2) => { const o = { map: t }; if (!low) { const n = TX.normalFromHeight(t.image, str); n.repeat.copy(t.repeat); n.wrapS = n.wrapT = THREE.RepeatWrapping; o.normalMap = n; o.normalScale = new THREE.Vector2(k, k); } return o; };
  const fur = furTex(701), M = {};
  M.camel0 = std({ ...rel(fur, 0.7, 1.4), color: 0xe4c49a, vertexColors: true, roughness: 0.97 });   // sandy
  M.camel1 = std({ ...rel(fur, 0.7, 1.4), color: 0xf4e6cc, vertexColors: true, roughness: 0.97 });   // pale cream
  M.camel2 = std({ ...rel(fur, 0.7, 1.4), color: 0xb47e52, vertexColors: true, roughness: 0.97 });   // rufous brown
  M.kilim0 = std({ map: kilimTex(721, '#9a2a1e', '#e8d8b0', '#24304a'), side: THREE.DoubleSide, roughness: 1 });
  M.kilim1 = std({ map: kilimTex(722, '#2a3a5a', '#d8a040', '#8a2a1e'), side: THREE.DoubleSide, roughness: 1 });
  M.kilim2 = std({ map: kilimTex(723, '#c08a3a', '#5a1e14', '#efe2c0'), roughness: 1 });
  M.hay = std({ ...rel(hayTex(), 0.8, 1.6), roughness: 1 });
  M.hulk0 = std({ ...rel(hulkTex([120, 150, 160], 731), 0.9, 2), roughness: 0.85, metalness: 0.35 });
  M.hulk1 = std({ ...rel(hulkTex([200, 190, 150], 732), 0.9, 2), roughness: 0.85, metalness: 0.35 });
  M.pad = std({ map: padTex(), roughness: 0.75 });
  M.dish = std({ color: 0xd8d6cc, roughness: 0.45, metalness: 0.4, side: THREE.DoubleSide });
  M.galv = std({ color: 0xa8acaa, roughness: 0.5, metalness: 0.75 });
  M.tWater = std({ color: 0x46564a, roughness: 0.06, metalness: 0.3 });
  M.tumble = std({ color: 0x9a8058, roughness: 1 });
  M.rope = std({ color: 0x8a6a44, roughness: 1 });
  /* [wave3] the village animals' coats (the camel wool texture, tinted; vertex colours do bellies, noses, hooves) */
  const coat = c => std({ ...rel(fur, 0.6, 1.2), color: c, vertexColors: true, roughness: 0.95 });
  M.dog0 = coat(0xc89a62); M.dog1 = coat(0x5a4a3c); M.dog2 = coat(0xe0d2b8);
  M.goat0 = coat(0xeee8dc); M.goat1 = coat(0x3a3430); M.goat2 = coat(0x9a6a42);
  M.donkey = coat(0x8e8780);
  for (const [k, m] of Object.entries(M)) { K.MAT['d_' + k] = m; K.TILE['d_' + k] = 2; }
  const G = extraGeo();
  XTRA = { K, M, G, C: camelGeo(), Q: critterGeo() };   /* [wave3] Q: dogs, goats, the donkey */
  return XTRA;
}
const plain = g => { g = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k); return g; };
const mergeP = parts => { const m = mergeGeometries(parts.map(plain)); m.computeBoundingSphere(); return m; };
function extraGeo() {
  const PI = Math.PI, r = rng(741), O = new THREE.Object3D();
  const at = (g, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => { O.position.set(x, y, z); O.rotation.set(rx, ry, rz); O.scale.set(sx, sy, sz); O.updateMatrix(); return g.applyMatrix4(O.matrix); };
  const G = {};
  // a rusted sedan shell, sunk on its rims: body, a tapered cabin, bumpers, rims (one material); the empty window holes + arches (dark)
  {
    const body = new THREE.BoxGeometry(1.76, 0.6, 4.3, 3, 2, 6); { const p = body.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), y = p.getY(i); const e = Math.max(0, (Math.abs(z) - 1.7) / 0.45); p.setX(i, p.getX(i) * (1 - 0.08 * e * e)); if (y > 0) p.setY(i, y - 0.06 * e * e); } }
    body.translate(0, 0.54, 0);
    const cab = new THREE.BoxGeometry(1.5, 0.5, 2.1); { const p = cab.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * 0.8); p.setZ(i, p.getZ(i) * 0.72); } }
    cab.translate(0, 1.09, -0.2);
    const parts = [body, cab];
    for (const sz of [-1, 1]) parts.push(new THREE.BoxGeometry(1.7, 0.16, 0.12).translate(0, 0.42, sz * 2.18));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) parts.push(at(new THREE.CylinderGeometry(0.27, 0.27, 0.16, 14), sx * 0.8, 0.22, sz * 1.35, 0, 0, PI / 2));
    G.hulkBody = mergeP(parts);
    const dk = [];
    for (const sx of [-1, 1]) dk.push(at(new THREE.BoxGeometry(0.02, 0.32, 1.55), sx * 0.683, 1.1, -0.2, 0, 0, sx * 0.29));
    dk.push(at(new THREE.BoxGeometry(1.12, 0.42, 0.02), 0, 1.1, 0.7, -0.5), at(new THREE.BoxGeometry(1.12, 0.38, 0.02), 0, 1.1, -1.1, 0.5));
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) dk.push(at(new THREE.CylinderGeometry(0.4, 0.4, 0.03, 12, 1, false, 0, PI), sx * 0.875, 0.26, sz * 1.35, PI / 2, 0, PI / 2));
    G.hulkDark = mergeP(dk);
  }
  // a satellite dish (faces +z): a shallow paraboloid, the feed arm and its LNB, the mount
  {
    const pts = []; for (let i = 0; i <= 8; i++) { const rr = i / 8 * 0.5; pts.push(new THREE.Vector2(rr, rr * rr * 0.5)); }
    const dish = new THREE.LatheGeometry(pts, 20).rotateX(PI / 2);
    const arm = at(new THREE.CylinderGeometry(0.012, 0.012, 0.62, 5), 0, -0.2, 0.25, 0.9);
    const lnb = new THREE.BoxGeometry(0.06, 0.06, 0.12).translate(0, 0, 0.5);
    const mount = new THREE.BoxGeometry(0.12, 0.16, 0.1).translate(0, 0, -0.04);
    G.dish = mergeP([dish, arm, lnb, mount]);
  }
  // prickly pear: a branching clump of flat oval pads
  {
    const parts = [], pad = () => new THREE.SphereGeometry(1, 12, 8).scale(0.17, 0.21, 0.035);
    const grow = (x, y, z, ry, tilt, lvl) => {
      const g = pad(); O.position.set(x, y, z); O.rotation.set(0, ry, tilt, 'YXZ'); O.scale.set(1, 1, 1); O.updateMatrix(); parts.push(g.applyMatrix4(O.matrix));
      if (lvl >= 3) return; const top = new THREE.Vector3(0, 0.19, 0).applyEuler(new THREE.Euler(0, ry, tilt, 'YXZ'));
      for (const s of (lvl ? [-1, 1] : [-1, 0, 1])) if (r() < 0.85) grow(x + top.x * 1.0, y + top.y, z + top.z, ry + s * 0.6 + (r() - 0.5) * 0.6, tilt * 0.5 + s * 0.45, lvl + 1);
    };
    grow(0, 0.18, 0, 0, 0, 0); grow(0.18, 0.16, 0.1, 1.4, 0.2, 1);
    G.prickly = mergeP(parts);
  }
  // barrel cactus: a squat ribbed ball
  { const g = new THREE.SphereGeometry(0.25, 24, 12); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), a = Math.atan2(z, x), k = 1 + 0.08 * Math.cos(a * 18); p.setX(i, x * k); p.setZ(i, z * k); if (p.getY(i) > 0.2) p.setY(i, 0.2 + (p.getY(i) - 0.2) * 0.5); } g.scale(1, 1.3, 1).translate(0, 0.24, 0); g.computeVertexNormals(); G.barrelC = g; }
  // ocotillo: a fan of thin whip-like canes
  { const parts = []; for (let i = 0; i < 11; i++) { const a = i / 11 * PI * 2 + r(), lean = 0.12 + r() * 0.3, L = 2.0 + r() * 1.4; parts.push(at(new THREE.CylinderGeometry(0.012, 0.028, L, 5, 4).translate(0, L / 2, 0), 0, 0, 0, lean, a, 0)); } G.ocotillo = mergeP(parts); }
  // a tumbleweed: a ball of thin crooked twigs (two shells)
  { const parts = []; for (let i = 0; i < 70; i++) { const u = r() * 2 - 1, a = r() * PI * 2, s = Math.sqrt(1 - u * u), rad = i < 45 ? 0.36 : 0.22; parts.push(at(new THREE.BoxGeometry(0.014, 0.014, 0.3 + r() * 0.2), s * Math.cos(a) * rad, u * rad, s * Math.sin(a) * rad, r() * PI, r() * PI, r() * PI)); } G.tumble = mergeP(parts); }
  G.bale = new THREE.BoxGeometry(0.9, 0.42, 0.46).translate(0, 0.21, 0);
  // a galvanised stock tank (open top, unit radius/height: scale per use) and its water disc
  { const wall = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true).translate(0, 0.5, 0), bot = new THREE.CircleGeometry(1, 28).rotateX(-PI / 2).translate(0, 0.02, 0), rim = new THREE.TorusGeometry(1, 0.03, 6, 28).rotateX(PI / 2).translate(0, 1, 0);
    const inner = new THREE.CylinderGeometry(0.985, 0.985, 0.98, 28, 1, true).scale(-1, 1, 1).translate(0, 0.5, 0);   // inside face
    G.stock = mergeP([wall, inner, bot, rim]); G.stockWater = new THREE.CircleGeometry(0.98, 28).rotateX(-PI / 2); }
  return G;
}

// ---- the camel
const CAM = { cy: 1.38, rx: 0.4, ry: 0.42, rz: 0.92, drop: 0.75 };
function camDeform(x, y, z) {   // torso-local → shaped (hump, deep chest, tucked flank, withers higher than croup)
  const h = Math.exp(-(((z + 0.02) / 0.36) ** 2)) * Math.max(0, y / CAM.ry) ** 2;
  y += 0.42 * h; x *= 1 - 0.36 * h;
  if (y < 0 && z > 0.2) y -= 0.14 * Math.min(1, (z - 0.2) / 0.5) * (-y / CAM.ry);
  if (y < 0 && z < -0.3) y += 0.12 * Math.min(1, (-z - 0.3) / 0.5) * (-y / CAM.ry);
  return [x, y + z * 0.07, z];
}
// a point on the torso surface: th 0 = top, ±PI/2 = the sides; z along the body; out: push it outward (blankets)
export function camSurf(th, z, out = 1) {
  const s = Math.sqrt(Math.max(0, 1 - (z / CAM.rz) ** 2)); const [x, y] = camDeform(CAM.rx * Math.sin(th) * s, CAM.ry * Math.cos(th) * s, z);
  return [x * out, CAM.cy + y * out, z];
}
let CAMG = null;
export function camelGeo() {
  if (CAMG) return CAMG;
  const PI = Math.PI, V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
  const prep = (g, col) => { g.computeVertexNormals(); g = plain(g); const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const v = typeof col === 'function' ? col(p.getX(i), p.getY(i), p.getZ(i)) : col; c[i * 3] = v[0]; c[i * 3 + 1] = v[1]; c[i * 3 + 2] = v[2]; } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; };
  const ell = (rx, ry, rz, x, y, z, ws = 14, hs = 10) => new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz).translate(x, y, z);
  const seg = (a, b, r0, r1, n = 10) => { const d = V().subVectors(b, a), L = d.length(); const g = new THREE.CylinderGeometry(r1, r0, L, n, 2); g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); g.translate(a.x, a.y, a.z); return g; };
  const W1 = [1, 1, 1], KNEE = [0.5, 0.44, 0.38], DARK = [0.07, 0.055, 0.05], HALT = [0.62, 0.16, 0.1], PADC = [0.42, 0.36, 0.3];
  const merge = parts => { const m = mergeGeometries(parts); m.computeBoundingSphere(); return m; };
  const torso = dy => { const g = new THREE.SphereGeometry(1, 30, 20).scale(CAM.rx, CAM.ry, CAM.rz); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const [x, y, z] = camDeform(p.getX(i), p.getY(i), p.getZ(i)); p.setXYZ(i, x, y + CAM.cy - dy, z); } return prep(g, (x, y) => { const yy = y + dy; return yy > 1.95 ? [0.86, 0.8, 0.74] : yy < 1.05 ? [1.06, 1.04, 1.0] : W1; }); };
  const foot = (x, y, z) => [prep(ell(0.105, 0.045, 0.13, x, y, z + 0.03, 10, 6), PADC)];
  // standing body: torso, shoulders and thighs blended in, the long knobbly legs, the chest pad
  const stand = [torso(0)];
  for (const sx of [-1, 1]) {
    const x = sx * 0.2;
    stand.push(prep(ell(0.13, 0.32, 0.2, x, 1.12, 0.58), W1), prep(ell(0.14, 0.36, 0.25, sx * 0.21, 1.14, -0.6), W1));
    const E = V(x, 0.98, 0.6), Kn = V(x, 0.56, 0.62), F = V(x, 0.13, 0.6);
    stand.push(prep(seg(Kn, E, 0.06, 0.1), W1), prep(ell(0.072, 0.085, 0.08, x, 0.56, 0.625, 10, 8), (px, py, pz) => pz > 0.64 ? KNEE : W1), prep(seg(F, Kn, 0.042, 0.05), W1), prep(ell(0.055, 0.06, 0.06, x, 0.14, 0.6, 8, 6), W1), ...foot(x, 0.045, 0.6));
    const S = V(sx * 0.21, 0.9, -0.5), Hk = V(x, 0.56, -0.74), F2 = V(x, 0.13, -0.63);
    stand.push(prep(seg(Hk, S, 0.06, 0.12), W1), prep(ell(0.062, 0.08, 0.075, x, 0.56, -0.745, 10, 8), W1), prep(seg(F2, Hk, 0.042, 0.05), W1), prep(ell(0.055, 0.06, 0.06, x, 0.14, -0.63, 8, 6), W1), ...foot(x, 0.045, -0.63));
  }
  stand.push(prep(ell(0.13, 0.06, 0.16, 0, 0.86, 0.42, 10, 6), KNEE));
  // couched ("kush"): the same torso lowered onto the folded legs, knees forward, hocks back, chest pad on the sand
  const D = CAM.drop, kush = [torso(D)];
  for (const sx of [-1, 1]) {
    const x = sx * 0.21;
    kush.push(prep(ell(0.13, 0.3, 0.2, x, 1.12 - D, 0.58), W1), prep(ell(0.16, 0.3, 0.3, sx * 0.25, 0.42, -0.5), W1));
    const Kn = V(x, 0.09, 0.86), E = V(x, 0.4, 0.62);
    kush.push(prep(seg(Kn, E, 0.07, 0.1), W1), prep(ell(0.075, 0.07, 0.085, x, 0.09, 0.87, 10, 8), KNEE), prep(seg(V(x, 0.07, 0.45), Kn, 0.045, 0.05), W1), ...foot(x, 0.04, 0.38));
    const St = V(sx * 0.33, 0.2, -0.2), Hk = V(sx * 0.3, 0.09, -0.95);
    kush.push(prep(seg(Hk, St, 0.065, 0.11), W1), prep(ell(0.065, 0.07, 0.08, sx * 0.3, 0.09, -0.96, 10, 8), KNEE), prep(seg(V(sx * 0.3, 0.06, -0.55), Hk, 0.045, 0.05), W1));
  }
  kush.push(prep(ell(0.14, 0.06, 0.17, 0, 0.11, 0.42, 10, 6), KNEE));
  // the neck (pivot at its base, NP): a tapering, side-flattened tube down from the withers and up in an S to the head
  const NP = V(0, 1.6, 0.72), HP = V(0, 1.98, 1.72);
  const curve = new THREE.CatmullRomCurve3([V(0, 1.6, 0.66), V(0, 1.4, 1.05), V(0, 1.44, 1.38), V(0, 1.7, 1.62), V(0, 1.98, 1.72)]);
  const tube = new THREE.TubeGeometry(curve, 22, 1, 12, false); { const p = tube.attributes.position, n = 13, c = V(); for (let i = 0; i < p.count; i++) { const t = Math.floor(i / n) / 22; curve.getPointAt(t, c); const rr = 0.26 - 0.15 * Math.pow(t, 0.8); p.setXYZ(i, c.x + (p.getX(i) - c.x) * rr * 0.75, c.y + (p.getY(i) - c.y) * rr * 1.1, c.z + (p.getZ(i) - c.z) * rr); } }
  tube.translate(-NP.x, -NP.y, -NP.z);
  const neck = merge([prep(tube, (x, y) => y < -0.25 ? [1.04, 1.02, 0.98] : W1), prep(ell(0.13, 0.14, 0.15, 0, -0.02, -0.02), W1)]);
  // the head (pivot HP, +z forward, the map pitches it): cranium, long muzzle, split upper lip, eyes under heavy brows, small ears, a rope halter
  const head = [];
  { const cr = ell(0.11, 0.12, 0.15, 0, 0.02, 0.03, 16, 12), mz = new THREE.SphereGeometry(1, 16, 12).scale(0.085, 0.095, 0.21); { const p = mz.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i), k = 1 - 0.28 * Math.max(0, z / 0.21); p.setX(i, p.getX(i) * k); } } mz.translate(0, -0.02, 0.24);
    head.push(prep(cr, W1), prep(mz, (x, y, z) => z > 0.38 ? [0.8, 0.72, 0.66] : W1));
    for (const sx of [-1, 1]) {
      head.push(prep(ell(0.045, 0.05, 0.06, sx * 0.03, -0.06, 0.39, 10, 8), [0.82, 0.74, 0.68]), prep(ell(0.028, 0.028, 0.028, sx * 0.097, 0.05, 0.1, 10, 8), DARK), prep(ell(0.045, 0.025, 0.055, sx * 0.085, 0.085, 0.1, 10, 6), W1));
      head.push(prep(ell(0.01, 0.02, 0.012, sx * 0.04, 0.0, 0.435, 6, 4), DARK));
      const ear = new THREE.ConeGeometry(0.035, 0.09, 8).translate(0, 0.045, 0).rotateZ(-sx * 0.6).rotateX(-0.3).translate(sx * 0.07, 0.12, -0.05); head.push(prep(ear, W1));
    }
    head.push(prep(new THREE.TorusGeometry(0.1, 0.012, 6, 18).scale(1, 1.05, 1).translate(0, -0.025, 0.25), HALT), prep(new THREE.TorusGeometry(0.125, 0.012, 6, 18).rotateX(-0.35).translate(0, 0.0, -0.02), HALT));
    head.push(prep(new THREE.CylinderGeometry(0.01, 0.01, 0.27, 5).rotateX(PI / 2 - 0.15).translate(0.105, -0.02, 0.12), HALT), prep(new THREE.CylinderGeometry(0.01, 0.01, 0.27, 5).rotateX(PI / 2 - 0.15).translate(-0.105, -0.02, 0.12), HALT));
  }
  const headG = merge(head);
  // the lower jaw (pivot under the cheek): chews side to side
  const jaw = merge([prep(ell(0.065, 0.04, 0.19, 0, -0.02, 0.18, 12, 8), W1), prep(ell(0.05, 0.03, 0.05, 0, -0.012, 0.35, 10, 6), [0.82, 0.74, 0.68])]);
  // the tail (pivot at the root)
  const tail = merge([prep(seg(V(0, 0, 0), V(0, -0.52, -0.09), 0.035, 0.022, 6), W1), prep(new THREE.ConeGeometry(0.05, 0.2, 7).rotateX(PI).translate(0, -0.6, -0.1), [0.45, 0.36, 0.3])]);
  CAMG = { stand: merge(stand), kush: merge(kush), neck, head: headG, jaw, tail, NP, HP, JP: V(0, -0.075, 0.04), TP: V(0, 1.5, -0.95), drop: D };
  return CAMG;
}

// ================================================================ [wave3] village animals: stray dogs, goats, a donkey
// Built like the camels: shaped primitives merged per animal with a vertex-colour pass (pale bellies and muzzles,
// dark noses, hooves, eyes, a donkey's dorsal stripe), one fur material per coat; the head (and tail) are their own
// small meshes so the map can turn them for a couple of rotations a frame. Body space: +z forward, y up, feet at 0.
let CRG = null;
export function critterGeo() {
  if (CRG) return CRG;
  const PI = Math.PI, V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
  const prep = (g, col) => { g.computeVertexNormals(); g = plain(g); const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const v = typeof col === 'function' ? col(p.getX(i), p.getY(i), p.getZ(i)) : col; c[i * 3] = v[0]; c[i * 3 + 1] = v[1]; c[i * 3 + 2] = v[2]; } g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); return g; };
  const ell = (rx, ry, rz, x, y, z, ws = 12, hs = 8) => new THREE.SphereGeometry(1, ws, hs).scale(rx, ry, rz).translate(x, y, z);
  const seg = (a, b, r0, r1, n = 8) => { const d = V().subVectors(b, a), L = d.length(); const g = new THREE.CylinderGeometry(r1, r0, L, n, 1); g.translate(0, L / 2, 0); g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, d.normalize())); g.translate(a.x, a.y, a.z); return g; };
  const tube = (pts, r0, r1, n = 7) => { const cv = new THREE.CatmullRomCurve3(pts), S = 10, g = new THREE.TubeGeometry(cv, S, 1, n, false), p = g.attributes.position, c = V();
    for (let i = 0; i < p.count; i++) { const t = Math.floor(i / (n + 1)) / S; cv.getPointAt(t, c); const rr = r0 + (r1 - r0) * t; p.setXYZ(i, c.x + (p.getX(i) - c.x) * rr, c.y + (p.getY(i) - c.y) * rr, c.z + (p.getZ(i) - c.z) * rr); } return g; };
  const merge = parts => { const m = mergeGeometries(parts); m.computeBoundingSphere(); return m; };
  const W1 = [1, 1, 1], DARK = [0.08, 0.07, 0.06], HOOF = [0.22, 0.19, 0.16], PALE = [1.25, 1.22, 1.15];
  // a torso: an ellipsoid with a deeper chest, a tucked waist and a darker back / paler belly
  const torso = (rx, ry, rz, cy, cz = 0, col = null) => {
    const g = new THREE.SphereGeometry(1, 20, 14).scale(rx, ry, rz), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { let x = p.getX(i), y = p.getY(i), z = p.getZ(i); if (y < 0 && z > 0) y -= 0.18 * ry * (z / rz) * (-y / ry); if (y < 0 && z < -0.2 * rz) y += 0.22 * ry * ((-z / rz - 0.2) / 0.8) * (-y / ry); p.setXYZ(i, x, y + cy, z + cz); }
    return prep(g, col || ((x, y) => y > cy + ry * 0.7 ? [0.8, 0.76, 0.72] : y < cy - ry * 0.55 ? [1.12, 1.08, 1.04] : W1));
  };
  // a leg: upper and lower segments with a knee knob, a hoof or a paw
  const leg = (out, x, top, knee, foot, r0, r1, hoof) => {
    out.push(prep(seg(V(x, knee[0], knee[1]), V(x, top[0], top[1]), r1 * 1.15, r0), W1), prep(ell(r1 * 1.25, r1 * 1.4, r1 * 1.3, x, knee[0], knee[1], 8, 6), W1), prep(seg(V(x, foot[0], foot[1]), V(x, knee[0], knee[1]), r1 * 0.85, r1), W1));
    if (hoof) out.push(prep(new THREE.CylinderGeometry(r1 * 0.9, r1 * 1.1, hoof, 8).translate(x, hoof / 2, foot[1]), HOOF));
    else out.push(prep(ell(r1 * 1.15, r1 * 0.75, r1 * 1.6, x, r1 * 0.7, foot[1] + r1 * 0.7, 8, 6), W1));
  };
  const eyes = (out, x, y, z, r) => { for (const s of [-1, 1]) out.push(prep(ell(r, r, r * 0.8, s * x, y, z, 8, 6), DARK)); };
  const C = {};
  // ---- the stray dog (a lean, short-coated village dog, ~0.55 m at the shoulder): standing, and lying sphinx-like
  {
    const b = [torso(0.12, 0.125, 0.3, 0.44), prep(ell(0.1, 0.125, 0.13, 0, 0.44, 0.19), (x, y) => y < 0.38 ? [1.15, 1.1, 1.05] : W1)];
    for (const s of [-1, 1]) { const x = s * 0.07; b.push(prep(ell(0.055, 0.11, 0.1, x, 0.42, -0.19), W1)); leg(b, x, [0.4, 0.2], [0.22, 0.22], [0.02, 0.22], 0.04, 0.026); leg(b, x, [0.38, -0.22], [0.16, -0.29], [0.02, -0.24], 0.045, 0.024); }
    b.push(prep(seg(V(0, 0.47, 0.22), V(0, 0.6, 0.34), 0.075, 0.055), W1));
    const lie = [torso(0.13, 0.105, 0.29, 0.14, -0.03), prep(ell(0.1, 0.1, 0.12, 0, 0.15, 0.16), W1)];
    for (const s of [-1, 1]) { lie.push(prep(seg(V(s * 0.07, 0.07, 0.17), V(s * 0.07, 0.03, 0.38), 0.032, 0.026), W1), prep(ell(0.03, 0.02, 0.045, s * 0.07, 0.02, 0.41, 8, 6), W1)); lie.push(prep(ell(0.065, 0.08, 0.13, s * 0.11, 0.1, -0.17), W1), prep(ell(0.026, 0.02, 0.05, s * 0.15, 0.02, -0.02, 8, 6), W1)); }
    lie.push(prep(seg(V(0, 0.16, 0.2), V(0, 0.25, 0.29), 0.075, 0.055), W1));
    const hd = [prep(ell(0.065, 0.07, 0.08, 0, 0.02, 0.01), W1), prep(new THREE.SphereGeometry(1, 10, 8).scale(0.036, 0.035, 0.085).translate(0, -0.015, 0.1), (x, y, z) => z > 0.15 ? [0.6, 0.55, 0.5] : W1), prep(ell(0.02, 0.016, 0.014, 0, 0.0, 0.185, 8, 6), DARK), prep(ell(0.03, 0.014, 0.07, 0, -0.045, 0.08, 8, 6), W1)];
    for (const s of [-1, 1]) hd.push(prep(new THREE.ConeGeometry(0.028, 0.08, 6).translate(0, 0.04, 0).rotateX(-0.15).rotateZ(-s * 0.35).translate(s * 0.04, 0.07, -0.015), (x, y, z) => z > -0.005 ? [0.75, 0.68, 0.62] : W1));
    eyes(hd, 0.042, 0.035, 0.06, 0.012);
    C.dog = { body: merge(b), lie: merge(lie), head: merge(hd), HP: V(0, 0.62, 0.36), HPlie: V(0, 0.27, 0.31),
      tail: merge([prep(tube([V(0, 0, 0), V(0, -0.06, -0.1), V(0, -0.17, -0.15), V(0, -0.24, -0.12)], 0.024, 0.012), W1)]), TP: V(0, 0.5, -0.29),
      tailLie: merge([prep(tube([V(0, 0, 0), V(0.06, -0.06, -0.08), V(0.14, -0.08, -0.06), V(0.2, -0.08, 0.06)], 0.024, 0.012), W1)]), TPlie: V(0, 0.14, -0.31) };
  }
  // ---- the goat (~0.65 m: a deep barrel, thin legs on dark hooves, swept-back horns, a beard, a short flagged tail)
  {
    const b = [torso(0.15, 0.17, 0.36, 0.6)];
    for (const s of [-1, 1]) { const x = s * 0.08; b.push(prep(ell(0.07, 0.12, 0.1, x, 0.58, 0.22), W1), prep(ell(0.07, 0.13, 0.12, x, 0.56, -0.22), W1)); leg(b, x, [0.52, 0.24], [0.3, 0.25], [0.0, 0.24], 0.036, 0.024, 0.05); leg(b, x, [0.52, -0.25], [0.27, -0.31], [0.0, -0.26], 0.04, 0.024, 0.05); }
    const gNB = V(0, 0.62, 0.27), gNeck = merge([prep(seg(V(0, 0.64, 0.28), V(0, 0.86, 0.4), 0.075, 0.05), W1), prep(ell(0.07, 0.08, 0.07, 0, 0.64, 0.28, 8, 6), W1)].map(g => g.translate(-gNB.x, -gNB.y, -gNB.z)));
    const hd = [prep(ell(0.06, 0.07, 0.08, 0, 0.02, 0), W1), prep(new THREE.SphereGeometry(1, 10, 8).scale(0.042, 0.05, 0.1).rotateX(0.35).translate(0, -0.045, 0.09), (x, y, z) => z > 0.16 ? [0.55, 0.5, 0.46] : W1), prep(new THREE.ConeGeometry(0.022, 0.08, 6).rotateX(PI).translate(0, -0.12, 0.08), [0.7, 0.66, 0.6])];
    for (const s of [-1, 1]) {
      hd.push(prep(ell(0.06, 0.014, 0.026, 0, 0, 0, 8, 6).rotateZ(s * 0.5).translate(s * 0.075, 0.01, -0.02), W1));
      hd.push(prep(tube([V(s * 0.025, 0.07, 0.0), V(s * 0.032, 0.13, -0.04), V(s * 0.045, 0.15, -0.11), V(s * 0.06, 0.12, -0.17)], 0.018, 0.006, 6), [0.42, 0.38, 0.32]));
    }
    eyes(hd, 0.048, 0.035, 0.035, 0.012);
    C.goat = { body: merge(b), neck: gNeck, NB: gNB, head: merge(hd), HP: V(0, 0.86, 0.4), tail: merge([prep(new THREE.ConeGeometry(0.03, 0.1, 6).translate(0, 0.05, 0).rotateX(-0.6), W1)]), TP: V(0, 0.68, -0.34) };
  }
  // ---- the donkey (~1.05 m: a big head on a thick neck, long ears, a pale muzzle and belly, the dark dorsal stripe
  // and shoulder cross, a stiff dark mane, a cow-like tail with a tuft)
  {
    const tcol = (x, y, z) => (y > 1.17 && Math.abs(x) < 0.045) || (Math.abs(z - 0.36) < 0.035 && y > 0.98) ? [0.45, 0.42, 0.4] : y < 0.78 ? PALE : W1;
    const b = [torso(0.22, 0.26, 0.56, 0.95, 0, tcol)];
    for (const s of [-1, 1]) { const x = s * 0.12; b.push(prep(ell(0.1, 0.2, 0.16, x, 0.88, 0.38), W1), prep(ell(0.11, 0.22, 0.2, x, 0.88, -0.38), W1)); leg(b, x, [0.8, 0.4], [0.44, 0.42], [0.0, 0.41], 0.06, 0.04, 0.08); leg(b, x, [0.82, -0.42], [0.42, -0.5], [0.0, -0.43], 0.065, 0.04, 0.08); }
    const dNB = V(0, 1.02, 0.4), dNeck = merge([prep(seg(V(0, 1.0, 0.42), V(0, 1.33, 0.72), 0.16, 0.1, 10), (x, y) => y < 1.08 ? PALE : W1), prep(seg(V(0, 1.14, 0.42), V(0, 1.44, 0.7), 0.03, 0.035, 6).scale(0.8, 1, 1), [0.35, 0.32, 0.3]), prep(ell(0.15, 0.17, 0.13, 0, 1.0, 0.42, 10, 8), W1)].map(g => g.translate(-dNB.x, -dNB.y, -dNB.z)));
    const hd = [prep(ell(0.09, 0.1, 0.12, 0, 0.03, -0.01), W1), prep(new THREE.SphereGeometry(1, 12, 10).scale(0.075, 0.085, 0.18).rotateX(0.45).translate(0, -0.1, 0.15), (x, y, z) => z > 0.18 || y < -0.15 ? [1.4, 1.38, 1.32] : W1)];
    for (const s of [-1, 1]) { hd.push(prep(ell(0.012, 0.018, 0.01, s * 0.03, -0.17, 0.29, 6, 4), DARK)); hd.push(prep(new THREE.ConeGeometry(0.045, 0.27, 7).scale(1, 1, 0.55).translate(0, 0.135, 0).rotateX(-0.25).rotateZ(-s * 0.32).translate(s * 0.05, 0.1, -0.06), (x, y) => y > 0.3 ? [0.3, 0.28, 0.26] : W1)); }
    hd.push(prep(ell(0.03, 0.04, 0.03, 0, 0.12, 0.0, 8, 6), [0.35, 0.32, 0.3]));
    eyes(hd, 0.075, 0.045, 0.04, 0.016);
    C.donkey = { body: merge(b), neck: dNeck, NB: dNB, head: merge(hd), HP: V(0, 1.33, 0.72),
      tail: merge([prep(seg(V(0, -0.46, -0.08), V(0, 0, 0), 0.022, 0.032, 6), W1), prep(new THREE.ConeGeometry(0.05, 0.2, 7).rotateX(PI).translate(0, -0.55, -0.09), [0.3, 0.28, 0.26])]), TP: V(0, 1.02, -0.56) };
  }
  CRG = C;
  return C;
}
