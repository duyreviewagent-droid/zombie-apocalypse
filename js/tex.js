// human-WAR — every texture is painted at load time on a canvas (no image files).
// ground, bark, rock, planks, and the war materials: brick, concrete, sandbags, steel, canvas, crates, signs.
import * as THREE from 'three';
import { C } from './state.js';

// ---- how much the device can take: 0 desktop (nothing changes), 1 tablet (iPad), 2 phone / ?lowpower=1.
// js/mobile.js decides (C.mobile, C.lowPower); if it hasn't run yet, the same rules are applied here.
let TIER = null;
export function tier() {
  if (TIER != null) return TIER;
  try { const q = new URLSearchParams(location.search).get('tier'); if (q != null && /^[012]$/.test(q)) return (TIER = +q); } catch { }   // test hook: ?tier=0|1|2
  let mobile = C.mobile, low = C.lowPower;
  if (mobile === undefined && low === undefined) {
    try {
      const Q = new URLSearchParams(location.search), ua = navigator.userAgent || '', mtp = navigator.maxTouchPoints || 0;
      let coarse = false; try { coarse = matchMedia('(pointer: coarse)').matches; } catch { }
      const iOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && mtp > 1), android = /Android/i.test(ua);
      const touch = Q.has('touch') ? Q.get('touch') !== '0' : (iOS || android || (coarse && mtp > 0));
      const sMin = Math.min(screen.width || innerWidth, screen.height || innerHeight);
      const phone = touch && (/iPhone|iPod/.test(ua) || (android && /Mobile/.test(ua)) || sMin < 560);
      const mem = navigator.deviceMemory || 0, lowMem = (mem && mem <= 4) || (/iPhone/.test(ua) && Math.max(screen.width, screen.height) <= 700);
      low = Q.has('lowpower') || (touch && (phone || lowMem)); mobile = touch || iOS || Q.has('lowpower');
    } catch { low = false; mobile = false; }
  }
  TIER = low ? 2 : mobile ? 1 : 0;
  return TIER;
}
export const isLow = () => tier() > 0;   // any phone or tablet: the cheaper path

export function rng(seed) {   // mulberry32
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const cv = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
// text that always fits: shrink the font's px size until `text` is no wider than maxW (and never taller than maxH); ?dbg warns when it had to
const DBG_TX = (() => { try { return new URLSearchParams(location.search).has('dbg'); } catch { return false; } })();
function fitFont(g, text, font, maxW, maxH = Infinity, minPx = 6) {
  const m = /(\d+(?:\.\d+)?)px/.exec(font); g.font = font; if (!m) return font;
  const px0 = +m[1]; let px = Math.min(px0, maxH);
  g.font = font.replace(m[0], px + 'px');
  for (let k = 0; k < 40 && px > minPx && g.measureText(text).width > maxW; k++) { px = Math.max(minPx, Math.floor(px * 0.94)); g.font = font.replace(m[0], px + 'px'); }
  if (px < px0 && DBG_TX) console.warn(`[tex] shrank "${text}" ${px0}px -> ${px}px to fit ${Math.round(maxW)}px`);
  return g.font;
}
// fit, then draw (maxWidth as a last guarantee nothing spills off the canvas)
function fitText(g, text, x, y, font, maxW, maxH) { fitFont(g, text, font, maxW, maxH); g.fillText(text, x, y, maxW); }
const tex = (c, { srgb = true, repeat = true, aniso = 8 } = {}) => {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso; return t;
};
// tileable value noise into an ImageData-sized float array
function valueNoise(N, octaves, seed) {
  const r = rng(seed), out = new Float32Array(N * N);
  let amp = 1, tot = 0;
  for (const f of octaves) {
    const lat = new Float32Array(f * f); for (let i = 0; i < lat.length; i++) lat[i] = r();
    const at = (i, j) => lat[((j % f + f) % f) * f + ((i % f + f) % f)];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = i / N * f, y = j / N * f, xi = Math.floor(x), yi = Math.floor(y), tx = x - xi, ty = y - yi;
      const sx = tx * tx * (3 - 2 * tx), sy = ty * ty * (3 - 2 * ty);
      const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx, b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
      out[j * N + i] += (a + (b - a) * sy) * amp;
    }
    tot += amp; amp *= 0.55;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}
function paintNoise(g, N, cols, n, jitter = 0, r = Math.random) {
  const img = g.createImageData(N, N), d = img.data;
  for (let i = 0; i < N * N; i++) {
    const v = n[i], k = Math.min(cols.length - 1.001, Math.max(0, v * (cols.length - 1)));
    const a = cols[Math.floor(k)], b = cols[Math.floor(k) + 1], t = k - Math.floor(k), j = (r() - 0.5) * jitter;
    d[i * 4] = a[0] + (b[0] - a[0]) * t + j; d[i * 4 + 1] = a[1] + (b[1] - a[1]) * t + j; d[i * 4 + 2] = a[2] + (b[2] - a[2]) * t + j; d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}
// ---- relief: every brick/board/shingle also paints a height field, turned into a tangent-space normal map
// (Sobel on the height, wrapping at the edges so it tiles; NoColorSpace because it is data, not colour).
// h: Float32Array (W*H, any range) or a canvas (its luminance is the height). strength: slope gain.
// [gfx] rough (optional, Float32Array W*H): a roughness MULTIPLIER per texel (1 = as the material says, 0.5 = twice as
// glossy, 1.25 = rougher), stored in the normal map's alpha (a = m * 0.8, so 1.0 -> 204) and read back by relief()'s
// shader hook — no extra texture to upload or sample. Without it the alpha stays 255 (and is ignored).
export function normalFromHeight(h, strength = 2, W = 0, H = 0, rough = null) {
  if (!(h instanceof Float32Array)) { const cvs = h; W = cvs.width; H = cvs.height; h = lumOf(cvs); }   // a canvas: luminance 0..1
  const [c, g] = cv(W, H), img = g.createImageData(W, H), o = img.data, s8 = strength / 8;
  for (let j = 0; j < H; j++) {
    const ru = ((j + H - 1) % H) * W, r0 = j * W, rd = ((j + 1) % H) * W;   // row above / this / below, wrapping so it tiles
    for (let i = 0; i < W; i++) {
      const il = (i + W - 1) % W, ir = (i + 1) % W;
      // Sobel; canvas rows run down but texture v runs up (flipY), so dY flips sign
      const dx = (h[ru + ir] + 2 * h[r0 + ir] + h[rd + ir]) - (h[ru + il] + 2 * h[r0 + il] + h[rd + il]);
      const dy = (h[rd + il] + 2 * h[rd + i] + h[rd + ir]) - (h[ru + il] + 2 * h[ru + i] + h[ru + ir]);
      const nx = -dx * s8, ny = dy * s8, l = 127.5 / Math.sqrt(nx * nx + ny * ny + 1);
      const k = (r0 + i) * 4; o[k] = 127.5 + nx * l; o[k + 1] = 127.5 + ny * l; o[k + 2] = 127.5 + l; o[k + 3] = rough ? Math.max(80, Math.min(255, rough[r0 + i] * 204)) : 255;   // [gfx] roughness in alpha
    }
  }
  g.putImageData(img, 0, 0);
  const t = tex(c, { srgb: false }); t.colorSpace = THREE.NoColorSpace; return t;
}
// [gfx] luminance (0..1) of a canvas, as a height field
function lumOf(cvs) {
  const W = cvs.width, H = cvs.height, d = cvs.getContext('2d').getImageData(0, 0, W, H).data, h = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) h[i] = (d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114) / 255;
  return h;
}
// [gfx] a roughness sketch: a grey canvas (204 = 1.0x) to paint glossy (darker) and rough (lighter) marks into;
// roughOf() turns it (times an optional per-texel fn) into the multiplier array normalFromHeight stores
function roughCanvas(W, H = W) { const [c, g] = cv(W, H); g.fillStyle = 'rgb(204,204,204)'; g.fillRect(0, 0, W, H); return [c, g]; }
function roughOf(rc, fn = null) {
  const W = rc.width, H = rc.height, d = rc.getContext('2d').getImageData(0, 0, W, H).data, m = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) m[i] = d[i * 4] / 204 * (fn ? fn(i) : 1);
  return m;
}
// [gfx] texture size: desktop gets the big one, phones and tablets are capped (load time, memory, upload)
const SZ = (n, cap = 512) => isLow() ? Math.min(n, cap) : n;
// attach a normal map to a colour texture (t.userData.normal) — world.js: { map: t, normalMap: t.userData.normal, normalScale }
// (phones and tablets: no normal maps at all — no Sobel pass at load, no extra texture to upload and sample)
const withNormal = (t, h, strength, W, H) => { if (!isLow()) t.userData.normal = normalFromHeight(h, strength, W, H); return t; };
// material props in one go: std({ ...TX.relief(TX.brickTexture(), 1.0), roughness: 0.9 })
export function relief(t, scale = 1) {
  const o = { map: t }; if (t.userData.normal && !isLow()) { o.normalMap = t.userData.normal; o.normalScale = new THREE.Vector2(scale, scale); }
  if (o.normalMap && t.userData.rlf) Object.assign(o, rlfProps(t.userData.rlf));   // [gfx]
  return o;
}
// ---- [gfx] the outdoor surfaces' shader hook (desktop only; phones never get it). A texture marked with rlf(t, {...})
// and put on a material through relief() also gets, in the same draw, for a few ALU ops and no new draw calls:
//  m: macro variation — big soft patches lighter/darker and a touch warmer/cooler, f per texture tile (so 6 m of road
//     and 1.5 m of pavement don't repeat the same shade); t: a random tint per tile (each pavement slab poured apart);
//  r: the roughness the texture painted into its normal map's alpha (tar seals and oil glossy, grit and joints rough);
//  b: 1 = anti-tiling: the colour and normal are read twice at random offsets and blended by a slow noise, so the same
//     crack or oil stain doesn't march down the street every 6 m; 2 = each tile randomly mirrored (pavement slabs: the
//     joints stay put, the crack and the gum spots move).
// The GLSL is the same for every material (only uniforms differ), so they share one program per variant.
const RLF_PARS = `
uniform vec4 rlfK; uniform float rlfB;
float rlfH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rlfN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(rlfH(i), rlfH(i + vec2(1.0, 0.0)), f.x), mix(rlfH(i + vec2(0.0, 1.0)), rlfH(i + vec2(1.0, 1.0)), f.x), f.y); }
vec2 rlfFl(vec2 uv) { vec2 c = floor(uv); return step(0.5, vec2(rlfH(c + 3.7), rlfH(c + 9.1))); }
vec4 rlfS(sampler2D s, vec2 uv) {
  if (rlfB < 0.5) return texture2D(s, uv);
  vec2 gx = dFdx(uv), gy = dFdy(uv);
  if (rlfB < 1.5) {
    float l = rlfN(uv * 0.43 + 0.5) * 6.0, ia = floor(l), f = fract(l);
    vec4 a = textureGrad(s, uv + sin(vec2(3.0, 7.0) * ia), gx, gy), b = textureGrad(s, uv + sin(vec2(3.0, 7.0) * (ia + 1.0)), gx, gy);
    return mix(a, b, smoothstep(0.25, 0.75, f));
  }
  vec2 fl = rlfFl(uv), sg = 1.0 - 2.0 * fl;
  return textureGrad(s, mix(fract(uv), 1.0 - fract(uv), fl), gx * sg, gy * sg);
}`;
const RLF_MAP = `
float rlfM = 0.5, rlfA = 0.8;
#ifdef USE_MAP
  { vec4 sampledDiffuseColor = rlfS(map, vMapUv);
    diffuseColor *= sampledDiffuseColor;
    vec2 u = vMapUv * rlfK.w;
    rlfM = rlfN(u) * 0.62 + rlfN(u * 3.3 + 5.3) * 0.38;
    float tn = rlfH(floor(vMapUv) + 1.7), hu = rlfN(u * 0.6 + 11.0);
    diffuseColor.rgb *= (1.0 + (rlfM - 0.5) * 2.0 * rlfK.x) * (1.0 + (tn - 0.5) * 2.0 * rlfK.y);
    diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.96, 0.99, 1.05), vec3(1.05, 1.0, 0.94), hu), min(1.0, rlfK.x * 2.5)); }
#endif
#undef USE_MAP
#include <map_fragment>
#define USE_MAP`;
const RLF_NRM = () => THREE.ShaderChunk.normal_fragment_maps.replace('vec3 mapN = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;',
  `vec4 rlfNs = rlfS(normalMap, vNormalMapUv); vec3 mapN = rlfNs.xyz * 2.0 - 1.0; rlfA = rlfNs.a;
  if (rlfB > 1.5) mapN.xy *= 1.0 - 2.0 * rlfFl(vNormalMapUv);`) + `
  roughnessFactor = clamp(roughnessFactor * mix(1.0, rlfA * 1.25, rlfK.z) * (1.0 + (rlfM - 0.5) * 0.3 * rlfK.z), 0.04, 1.0);`;
function rlfProps(o) {
  const U = { rlfK: { value: new THREE.Vector4(o.m ?? 0.08, o.t ?? 0, o.r ?? 1, o.f ?? 0.25) }, rlfB: { value: o.b ?? 0 } };
  return {
    defines: { STANDARD: '', RLF: '' },   // (keeps materials with and without the hook apart in the program cache)
    customProgramCacheKey: () => 'rlf1',
    onBeforeCompile: sh => {
      Object.assign(sh.uniforms, U);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + RLF_PARS)
        .replace('#include <map_fragment>', RLF_MAP).replace('#include <normal_fragment_maps>', RLF_NRM());
    },
  };
}
// mark a texture for the hook (no-op on phones): rlf(tex(c), { m, t, r, f, b })
const rlf = (t, o) => { if (!isLow()) t.userData.rlf = o; return t; };

export function groundTextures() {
  const N = 512, r = rng(5), G = SZ(1024), S = G / 512;   // [gfx] lawn and dirt 1024 on desktop (they fill half the screen)
  // grass: mottled greens with tiny blade strokes
  const [gc, gg] = cv(G);
  // suburban lawn a few days unmown: greens ~10% duller with a dry straw-yellow octave mixed through
  paintNoise(gg, G, [[40, 50, 24], [56, 70, 30], [72, 86, 38], [86, 92, 46]], valueNoise(G, [4, 16, 64], 3), 14, r);
  { const dry = valueNoise(G, [3, 12, 48], 17), id = gg.getImageData(0, 0, G, G), d = id.data;
    for (let i = 0; i < G * G; i++) { const t = Math.max(0, Math.min(1, (dry[i] - 0.5) * 2.4)) * 0.55; d[i * 4] += (110 - d[i * 4]) * t; d[i * 4 + 1] += (104 - d[i * 4 + 1]) * t; d[i * 4 + 2] += (60 - d[i * 4 + 2]) * t; }
    gg.putImageData(id, 0, 0); }
  // [gfx] the soil and thatch showing between the tufts: dark little gaps first, so the blades sit on something
  for (let k = 0; k < 2600 * S * S; k++) { gg.fillStyle = `rgba(${26 + r() * 16 | 0},${24 + r() * 14 | 0},${12 + r() * 8 | 0},${0.25 + r() * 0.3})`; gg.fillRect(r() * G, r() * G, (1 + r() * 2) * S, (1 + r() * 1.5) * S); }
  for (let k = 0; k < 9000 * S * S; k++) {
    const x = r() * G, y = r() * G, l = (3 + r() * 6) * S, a = -Math.PI / 2 + (r() - 0.5) * 1.1, straw = r() < 0.22;
    gg.strokeStyle = straw ? `rgba(${120 + r() * 40 | 0},${110 + r() * 30 | 0},${56 + r() * 20 | 0},${0.25 + r() * 0.3})` : `rgba(${84 + r() * 50 | 0},${100 + r() * 50 | 0},${32 + r() * 28 | 0},${0.25 + r() * 0.35})`; gg.lineWidth = 0.8 * S;
    gg.beginPath(); gg.moveTo(x, y); gg.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); gg.stroke();
    if (S > 1 && k % 3 === 0) { gg.strokeStyle = 'rgba(16,20,8,0.22)'; gg.lineWidth = 0.7 * S; gg.beginPath(); gg.moveTo(x + S, y + S * 0.6); gg.lineTo(x + Math.cos(a) * l + S, y + Math.sin(a) * l + S * 0.6); gg.stroke(); }   // [gfx] each blade's shadow side
  }
  // dirt path: packed earth, pebbles
  const [dc, dg] = cv(G);
  paintNoise(dg, G, [[66, 50, 36], [92, 72, 52], [112, 92, 68], [128, 108, 82]], valueNoise(G, [8, 32, 128, 512], 9), 18, r);
  for (let k = 0; k < 900 * S * S; k++) {
    const x = r() * G, y = r() * G, s = (0.8 + r() * 2.6) * S, v = 78 + r() * 50 | 0;   // [gfx-i] soil-toned grit, not white dots
    dg.fillStyle = 'rgba(20,14,8,0.35)'; dg.beginPath(); dg.ellipse(x + s * 0.3, y + s * 0.4, s, s * 0.5, 0, 0, 7); dg.fill();   // [gfx] the shadow first, the stone on top
    dg.fillStyle = `rgba(${v},${v - 12},${v - 26},0.7)`;   /* [gfx-i] */ dg.beginPath(); dg.ellipse(x, y, s, s * (0.6 + r() * 0.4), r() * 3, 0, 7); dg.fill();
    dg.fillStyle = 'rgba(230,205,170,0.06)'; dg.beginPath(); dg.ellipse(x - s * 0.25, y - s * 0.25, s * 0.35, s * 0.22, 0, 0, 7); dg.fill();   // [gfx] lit top   [gfx-i] dimmer, smaller
  }
  for (let k = 0; k < 14; k++) drawCrack(dg, r, G, G, r() * G, r() * G, r() * 6.3, 8 + (r() * 8 | 0), 9 * S, (0.6 + r() * 0.8) * S, 0.22);   // [gfx] dried-mud cracks
  // forest floor: dead leaves, needles, twigs over dark humus
  const [lc, lg] = cv(N);
  paintNoise(lg, N, [[30, 22, 14], [52, 38, 22], [70, 52, 30]], valueNoise(N, [8, 32], 13), 10, r);
  const leaf = (x, y, s, a, col) => {
    lg.save(); lg.translate(x, y); lg.rotate(a); lg.fillStyle = col;
    lg.beginPath(); lg.moveTo(-s, 0); lg.quadraticCurveTo(0, -s * 0.55, s, 0); lg.quadraticCurveTo(0, s * 0.55, -s, 0); lg.fill();
    lg.strokeStyle = 'rgba(30,18,8,0.5)'; lg.lineWidth = 0.6; lg.beginPath(); lg.moveTo(-s, 0); lg.lineTo(s, 0); lg.stroke(); lg.restore();
  };
  for (let k = 0; k < 2600; k++) {
    const hue = r(), c = hue < 0.4 ? [120 + r() * 50, 70 + r() * 30, 30] : hue < 0.7 ? [150 + r() * 50, 100 + r() * 30, 40] : hue < 0.9 ? [90, 60 + r() * 20, 30] : [110, 110, 50];
    leaf(r() * N, r() * N, 4 + r() * 7, r() * 6.3, `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${0.55 + r() * 0.4})`);
  }
  for (let k = 0; k < 600; k++) {   // needles + twigs
    const x = r() * N, y = r() * N, a = r() * 6.3, l = 4 + r() * 14;
    lg.strokeStyle = `rgba(${100 + r() * 50 | 0},${70 + r() * 30 | 0},40,0.6)`; lg.lineWidth = r() < 0.15 ? 1.6 : 0.6;
    lg.beginPath(); lg.moveTo(x, y); lg.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); lg.stroke();
  }
  // moss: deep velvety green for the hollow
  const [mc, mg] = cv(N);
  paintNoise(mg, N, [[26, 46, 16], [44, 74, 24], [70, 100, 34], [96, 120, 44]], valueNoise(N, [8, 32, 128], 17), 22, r);
  return { grass: tex(gc), dirt: tex(dc), litter: tex(lc), moss: tex(mc) };
}

export function barkTexture(kind = 'oak') {
  const W = 512, H = 1024, r = rng(kind === 'pine' ? 21 : kind === 'birch' ? 22 : 23);
  const [c, g] = cv(W, H);
  if (kind === 'birch') {
    g.fillStyle = '#d9d5cc'; g.fillRect(0, 0, W, H);
    for (let k = 0; k < 400; k++) { const v = 200 + r() * 40 | 0; g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.5)`; g.fillRect(r() * W, r() * H, 6 + r() * 30, 1 + r() * 2); }
    for (let k = 0; k < 70; k++) {   // lenticels and black scars
      const x = r() * W, y = r() * H, w = 8 + r() * 40, h = 1.5 + r() * 4;
      g.fillStyle = `rgba(20,18,16,${0.6 + r() * 0.4})`; g.beginPath(); g.ellipse(x, y, w / 2, h / 2, 0, 0, 7); g.fill();
    }
  } else {
    const base = kind === 'pine' ? [96, 70, 52] : [104, 94, 82];   // real bark is a mid grey-brown, not near black
    g.fillStyle = `rgb(${base})`; g.fillRect(0, 0, W, H);
    // deep vertical furrows with plates between
    for (let k = 0; k < 140; k++) {
      let x = r() * W; const w = 2 + r() * 6;
      g.strokeStyle = `rgba(30,24,18,${0.35 + r() * 0.35})`; g.lineWidth = w;
      g.beginPath(); g.moveTo(x, -10);
      for (let y = 0; y < H + 20; y += 16) { x += (r() - 0.5) * 9; g.lineTo(x, y); }
      g.stroke();
    }
    for (let k = 0; k < 2600; k++) {
      const v = r(), col = kind === 'pine' ? [130 + v * 50, 92 + v * 30, 66 + v * 20] : [128 + v * 40, 118 + v * 35, 102 + v * 30];
      g.fillStyle = `rgba(${col[0] | 0},${col[1] | 0},${col[2] | 0},${0.12 + r() * 0.18})`;   // the bark plates between the furrows
      g.beginPath(); g.ellipse(r() * W, r() * H, 1 + r() * 3.5, 4 + r() * 18, (r() - 0.5) * 0.2, 0, 7); g.fill();
    }
    // a little lichen
    for (let k = 0; k < 120; k++) { g.fillStyle = `rgba(${120 + r() * 40 | 0},${140 + r() * 30 | 0},${90 + r() * 30 | 0},${0.15 + r() * 0.25})`; g.beginPath(); g.arc(r() * W, r() * H, 1 + r() * 5, 0, 7); g.fill(); }
  }
  // seamless left/right edge; the furrows and plates in relief
  if (isLow()) return tex(c);
  const hh = lumOf(c), t = tex(c);   // [gfx] the deep furrows rougher (and damp-dark), the plates a little smoother
  t.userData.normal = normalFromHeight(hh, 4, W, H, hh.map(v => 1.15 - v * 0.4));
  return rlf(t, { m: 0.06, f: 0.35, r: 1, b: 0 });
}

// A pine bough seen from above: a woody stem with dense needle tufts. Alpha cut-out.
export function rockTexture() {
  const N = 512, r = rng(61);
  const [c, g] = cv(N);
  paintNoise(g, N, [[70, 68, 64], [104, 100, 94], [130, 126, 118], [150, 146, 138]], valueNoise(N, [4, 16, 64, 256], 63), 14, r);
  grain(g, N, N, r, 16, 0.05, 40);   // crystalline grain: mica glints and dark mineral specks
  for (let k = 0; k < 7; k++) drawCrack(g, r, N, N, r() * N, r() * N, r() * 6.3, 10 + (r() * 10 | 0), 10, 0.8 + r() * 1.2, 0.35);   // joints and fractures
  for (let k = 0; k < 4; k++) {   // pale quartz veins
    const pts = []; let x = r() * N, y = r() * N, a = r() * 6.3; for (let s = 0; s < 14; s++) { a += (r() - 0.5) * 0.5; x += Math.cos(a) * 14; y += Math.sin(a) * 14; pts.push([x, y]); }
    g.strokeStyle = `rgba(206,200,188,${0.16 + r() * 0.14})`; g.lineWidth = 1 + r() * 2.5; g.lineJoin = 'round';
    wrap9(g, N, N, () => { g.beginPath(); pts.forEach(([px, py], i) => i ? g.lineTo(px, py) : g.moveTo(px, py)); g.stroke(); });
  }
  // lichen and moss in ragged colonies (a thresholded noise, not round dots), weathering stains under them
  const L = valueNoise(N, [6, 24, 96], 65), M = valueNoise(N, [4, 16, 64], 66), id = g.getImageData(0, 0, N, N), d = id.data;
  for (let i = 0; i < N * N; i++) {
    const l = Math.max(0, Math.min(1, (L[i] - 0.66) * 9)) * 0.5, m = Math.max(0, Math.min(1, (M[i] - 0.68) * 7)) * 0.45, st = (M[i] - 0.5) * 0.14;
    let R = d[i * 4] * (1 - st), G = d[i * 4 + 1] * (1 - st), B = d[i * 4 + 2] * (1 - st);
    R += (176 - R) * l; G += (178 - G) * l; B += (146 - B) * l;   // pale grey-green crustose lichen
    R += (66 - R) * m; G += (84 - G) * m; B += (40 - B) * m;   // moss in the damp spots
    d[i * 4] = R; d[i * 4 + 1] = G; d[i * 4 + 2] = B;
  }
  g.putImageData(id, 0, 0);
  if (isLow()) return tex(c);
  // [gfx] relief (it had none): the grain, the joints and the lichen crusts standing proud; lichen and moss matte,
  // the bare stone a little smoother; read with anti-tiling so a boulder field isn't one rock stamped over and over
  const hh = lumOf(c), ro = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) { const l = Math.max(0, Math.min(1, (L[i] - 0.66) * 9)), m = Math.max(0, Math.min(1, (M[i] - 0.68) * 7)); hh[i] += (l * 0.08 + m * 0.05); ro[i] = 0.86 + l * 0.3 + m * 0.35 + (0.5 - hh[i]) * 0.2; }
  const t = tex(c); t.userData.normal = normalFromHeight(hh, 3.5, N, N, ro);
  return rlf(t, { m: 0.1, f: 0.4, r: 1, b: 1 });
}

let _plank = null;
export function plankTexture() {
  if (_plank) return _plank;
  const W = 512, H = 512, r = rng(71);
  const [c, g] = cv(W, H);
  const rows = 8, ph = H / rows;
  for (let i = 0; i < rows; i++) {
    const v = 0.8 + r() * 0.3, y = i * ph;
    woodGrain(g, 0, y, W, ph, [124 * v, 88 * v, 56 * v], r, { lines: 0.5, knots: r() < 0.5 ? 1 : 0, contrast: 1.4, horizontal: true });
    // weathered: the grain raised and greyed in streaks along the board
    for (let k = 0; k < 30; k++) { g.fillStyle = `rgba(${r() < 0.6 ? '150,140,128' : '40,26,14'},${0.04 + r() * 0.07})`; const x = r() * W, yy = y + 3 + r() * (ph - 6), L = 30 + r() * 160; g.fillRect(x, yy, L, 1); g.fillRect(x - W, yy, L, 1); }
    g.fillStyle = 'rgba(20,12,6,0.85)'; g.fillRect(0, y, W, 2.5);   // the gap between boards
    g.fillStyle = 'rgba(20,12,6,0.25)'; g.fillRect(0, y + 2.5, W, 2);   // shadow cast into it
    g.fillStyle = 'rgba(255,236,200,0.08)'; g.fillRect(0, y + ph - 1.5, W, 1.5);   // the worn top edge of the board below
    for (const x of [10, W - 10]) for (const ny of [y + ph * 0.3, y + ph * 0.7]) {   // nails where the board meets a post, a rust bleed under each
      const gr = g.createLinearGradient(0, ny, 0, ny + 14); gr.addColorStop(0, 'rgba(90,40,14,0.35)'); gr.addColorStop(1, 'rgba(90,40,14,0)'); g.fillStyle = gr; g.fillRect(x - 1.5, ny, 3, 14);
      g.fillStyle = 'rgba(40,34,30,0.9)'; g.beginPath(); g.arc(x, ny, 2, 0, 7); g.fill(); g.fillStyle = 'rgba(150,140,130,0.5)'; g.beginPath(); g.arc(x - 0.5, ny - 0.5, 0.8, 0, 7); g.fill();
    }
    if (r() < 0.4) drawCrack(g, r, W, H, r() * W, y + ph * (0.3 + r() * 0.4), (r() < 0.5 ? 0 : Math.PI) + (r() - 0.5) * 0.1, 6, 10, 1, 0.5);   // a split along the grain
  }
  grime(g, W, H, 77, 0.2, 0);
  grain(g, W, H, r, 6);
  return (_plank = withNormal(tex(c), c, 1.2));
}

export function glowSprite(col = '255,240,200') {
  const [c, g] = cv(128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, `rgba(${col},1)`); gr.addColorStop(0.25, `rgba(${col},0.45)`); gr.addColorStop(1, `rgba(${col},0)`);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return tex(c, { repeat: false });
}
export function blobShadow() {
  const [c, g] = cv(128);
  const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, 'rgba(0,0,0,0.75)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.3)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  return tex(c, { repeat: false });
}

// ---------------------------------------------------------------- war materials
export function brickTexture() {
  const W = SZ(1024), H = W, S = W / 512, r = rng(101);   // [gfx] 1024 on desktop (2 m tile: ~512 px/m)
  const [c, g] = cv(W, H), [rc, rg] = roughCanvas(W, H);
  const [hc, hg] = cv(W, H); hg.fillStyle = '#000'; hg.fillRect(0, 0, W, H);   // height: mortar recessed, bricks proud
  // mortar: sandy grey, uneven, gritty
  paintNoise(g, W, [[112, 106, 96], [132, 126, 114], [150, 144, 132]], valueNoise(W, [16, 64, 256], 103), 18, r);
  rg.fillStyle = 'rgb(250,250,250)'; rg.fillRect(0, 0, W, H);   // [gfx] the mortar is the roughest thing on the wall
  const bw = 64 * S, rows = 22, bh = H / rows, i2 = 2 * S;   // a whole number of courses per tile, so it repeats with no seam
  // a real wall is a blend: mostly reds, some orange, browns, the odd dark over-fired clinker
  const PAL = [[128, 58, 40], [140, 66, 44], [118, 52, 38], [150, 78, 50], [104, 50, 38], [134, 72, 56], [92, 44, 34], [158, 92, 62]];
  for (let row = 0; row < rows; row++) for (let col = 0; col < W / bw; col++) {
    const x0 = col * bw + (row % 2) * bw / 2 + (r() - 0.5) * 2 * S, y = row * bh + (r() - 0.5) * 0.8 * S;
    const q = r(), clinker = q < 0.06, p = clinker ? [62, 36, 30] : PAL[r() * PAL.length | 0], v = 0.86 + r() * 0.24, hv = 200 + r() * 40 | 0;
    const rv = clinker ? 150 : 175 + r() * 45 | 0;   // [gfx] each brick's own sheen; the glassy over-fired ones glossier
    const chips = []; for (let k = 0; k < 6; k++) chips.push([i2 + r() * (bw - 3 * i2), i2 + r() * (bh - 3 * i2), (1 + r() * 3) * S, (1 + r() * 2) * S]);
    const specks = []; for (let k = 0; k < 26 * S; k++) specks.push([r() < 0.5 ? '40,20,14' : '196,130,96', 0.08 + r() * 0.2, i2 + r() * (bw - 3 * i2), i2 + r() * (bh - 3 * i2), (1 + r() * 4) * S * 0.7, (1 + r() * 2.5) * S * 0.7]);
    const pits = []; if (!isLow()) for (let k = 0; k < 10; k++) pits.push([i2 + r() * (bw - 3 * i2), i2 + r() * (bh - 3 * i2), (0.5 + r() * 1.2) * S]);   // [gfx] sand-struck face: little pits
    const corner = r() < 0.12 ? [r() < 0.5 ? i2 : bw - 9 * S, r() < 0.5 ? i2 : bh - 7 * S] : null;
    const face = r() < 0.5, kiss = r() < 0.25 ? 0.12 + r() * 0.12 : 0;   // a flashed (darker) end where bricks touched in the kiln
    for (const x of [x0 - W, x0, x0 + W]) {   // drawn wrapped
      g.fillStyle = `rgb(${p[0] * v | 0},${p[1] * v | 0},${p[2] * v | 0})`; g.fillRect(x + i2, y + i2, bw - 2 * i2, bh - 2 * i2);
      rg.fillStyle = `rgb(${rv},${rv},${rv})`; rg.fillRect(x + i2, y + i2, bw - 2 * i2, bh - 2 * i2);
      if (kiss) { const gr = g.createLinearGradient(face ? x + i2 : x + bw - i2, 0, face ? x + 22 * S : x + bw - 22 * S, 0); gr.addColorStop(0, `rgba(40,18,10,${kiss * 2})`); gr.addColorStop(1, 'rgba(40,18,10,0)'); g.fillStyle = gr; g.fillRect(x + i2, y + i2, bw - 2 * i2, bh - 2 * i2); }
      g.strokeStyle = 'rgba(30,14,8,0.18)'; g.lineWidth = S; g.strokeRect(x + i2 + 0.5 * S, y + i2 + 0.5 * S, bw - 2 * i2 - S, bh - 2 * i2 - S);   // the darker fired skin at the arrises
      g.fillStyle = 'rgba(0,0,0,0.22)'; g.fillRect(x + i2, y + bh - i2, bw - 2 * i2, 1.2 * S);   // the bed joint under each brick sits in shadow
      g.fillStyle = 'rgba(255,230,200,0.06)'; g.fillRect(x + i2, y + i2, bw - 2 * i2, S);   // the top arris catches the sky
      hg.fillStyle = `rgb(${hv},0,0)`; hg.fillRect(x + i2 + 0.5 * S, y + i2 + 0.5 * S, bw - 2 * i2 - S, bh - 2 * i2 - S);   // each brick sits a touch differently
      hg.fillStyle = 'rgba(230,0,0,0.6)'; hg.fillRect(x + i2 + 1.5 * S, y + i2 + 1.5 * S, bw - 2 * i2 - 3 * S, bh - 2 * i2 - 3 * S);   // rounded arrises
      for (const [a, b, w, h] of chips) { hg.fillStyle = 'rgba(0,0,0,0.5)'; hg.fillRect(x + a, y + b, w, h); }   // chips and pits
      for (const [a, b, rr] of pits) { hg.fillStyle = 'rgba(0,0,0,0.35)'; hg.beginPath(); hg.arc(x + a, y + b, rr, 0, 7); hg.fill(); }
      for (const [col, al, a, b, w, h] of specks) { g.fillStyle = `rgba(${col},${al})`; g.fillRect(x + a, y + b, w, h); }
      if (corner) { g.fillStyle = 'rgba(126,118,106,0.9)'; g.fillRect(x + corner[0], y + corner[1], 7 * S, 5 * S); hg.fillStyle = 'rgba(40,0,0,1)'; hg.fillRect(x + corner[0], y + corner[1], 7 * S, 5 * S); rg.fillStyle = 'rgb(250,250,250)'; rg.fillRect(x + corner[0], y + corner[1], 7 * S, 5 * S); }   // a knocked-off corner
    }
  }
  // weathering: a little soft mottling across the wall and faint white efflorescence salts in drifts (no tile-sized gradient: it would band)
  const n = valueNoise(W, [4, 16], 107), ef = valueNoise(W, [3, 12, 48], 108), fine = valueNoise(W, [64, 128], 106);
  const id = g.getImageData(0, 0, W, H), d = id.data;
  for (let i = 0; i < W * H; i++) {
    const f = 1 - (n[i] - 0.5) * 0.12 + (fine[i] - 0.5) * 0.14 + (r() - 0.5) * 0.08, e = Math.max(0, ef[i] - 0.62) * 0.5;
    d[i * 4] = d[i * 4] * f + (210 - d[i * 4]) * e; d[i * 4 + 1] = d[i * 4 + 1] * f + (206 - d[i * 4 + 1]) * e; d[i * 4 + 2] = d[i * 4 + 2] * f + (196 - d[i * 4 + 2]) * e;
  }
  g.putImageData(id, 0, 0);
  if (isLow()) return tex(c);
  // height = red channel of the height canvas + fine grit
  const hd = hg.getImageData(0, 0, W, H).data, hh = new Float32Array(W * H), grit = valueNoise(W, [64, 256, 512], 109);
  for (let i = 0; i < W * H; i++) hh[i] = hd[i * 4] / 255 * 0.85 + grit[i] * 0.15;
  const t = tex(c); t.userData.normal = normalFromHeight(hh, 3 * S, W, H, roughOf(rc, i => 1 + Math.max(0, ef[i] - 0.62) * 0.6));   // [gfx] salts are chalky
  return rlf(t, { m: 0.05, f: 0.18, r: 1, b: 0 });
}
let _concN = null, _concD = null;   // [gfx] painted once at tone 1 (the pour, the relief); each tone is a rescale of it
export function concreteTexture(tone = 1) {
  const N = SZ(1024), S = N / 512;   // [gfx] 1024 on desktop (3 m tile: ~340 px/m)
  const [c, g] = cv(N);
  if (!_concD) _concD = concreteBase(N, S);
  const id = g.createImageData(N, N), d = id.data, b = _concD;
  for (let i = 0; i < b.length; i += 4) { d[i] = b[i] * tone; d[i + 1] = b[i + 1] * tone; d[i + 2] = b[i + 2] * tone; d[i + 3] = 255; }
  g.putImageData(id, 0, 0);
  const t = tex(c); t.userData.normal = isLow() ? null : _concN;
  return rlf(t, { m: 0.1, f: 0.3, r: 1, b: 1 });
}
function concreteBase(N, S) {
  const r = rng(111), tone = 1, [c, g] = cv(N), [rc, rg] = roughCanvas(N);
  paintNoise(g, N, [[96, 94, 90], [122, 120, 115], [140, 138, 132], [156, 154, 148]], valueNoise(N, [3, 8, 32, 128, 256], 113), 12, r);
  grain(g, N, N, r, 12 * tone, 0.03, 36 * tone);   // sand and fine aggregate
  // [gfx] exposed aggregate where the surface has weathered: little rounded stones, pale and dark, with a shadow side
  { const wn = valueNoise(N, [3, 9], 119);
    for (let k = 0; k < 5000 * S * S; k++) { const x = r() * N, y = r() * N; if (wn[(y | 0) * N + (x | 0)] < 0.58 && r() < 0.93) continue;
      const v = (r() < 0.55 ? 104 + r() * 36 : 146 + r() * 40) * tone, s = (0.6 + r() * 1.6) * S;
      g.fillStyle = `rgba(0,0,0,${0.18 + r() * 0.12})`; g.beginPath(); g.ellipse(x + s * 0.35, y + s * 0.4, s, s * 0.8, 0, 0, 7); g.fill();
      g.fillStyle = `rgba(${v | 0},${v - 3 | 0},${v - 9 | 0},${0.6 + r() * 0.35})`; g.beginPath(); g.ellipse(x, y, s, s * (0.65 + r() * 0.3), r() * 3, 0, 7); g.fill(); }
    const id = rg.getImageData(0, 0, N, N), d = id.data; for (let i = 0; i < N * N; i++) { const v = 204 * (0.9 + Math.max(0, wn[i] - 0.45) * 0.6); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; } rg.putImageData(id, 0, 0); }
  for (let k = 0; k < 500 * S * S; k++) { g.fillStyle = `rgba(40,40,40,${0.15 + r() * 0.3})`; g.beginPath(); g.arc(r() * N, r() * N, (0.6 + r() * 2.2) * S, 0, 7); g.fill(); }   // blowholes
  for (let k = 0; k < 5; k++) drawCrack(g, r, N, N, r() * N, r() * N, r() * 6.3, 10 + (r() * 10 | 0), 12 * S, (0.6 + r() * 0.6) * S, 0.3 + r() * 0.15);
  const hh = isLow() ? null : lumOf(c);   // relief from the pits and cracks before the rain streaks go on (streaks are colour only)
  for (let k = 0; k < 14; k++) {   // rain/rust streaks: fade in where the water starts, out where it ends; wrapped
    const x = r() * N, y0 = r() * N, L = N * (0.3 + r() * 0.6), w = (8 + r() * 22) * S, al = 0.08 + r() * 0.12;
    const gr = g.createLinearGradient(0, y0, 0, y0 + L); gr.addColorStop(0, 'rgba(60,50,40,0)'); gr.addColorStop(0.25, `rgba(60,50,40,${al})`); gr.addColorStop(1, 'rgba(60,50,40,0)');
    wrap9(g, N, N, () => { g.save(); g.beginPath(); g.ellipse(x + w / 2, y0 + L / 2, w / 2, L / 2, 0, 0, 7); g.clip(); g.fillStyle = gr; g.fillRect(x, y0, w, L); g.restore(); });
    const gr2 = rg.createLinearGradient(0, y0, 0, y0 + L); gr2.addColorStop(0, 'rgba(150,150,150,0)'); gr2.addColorStop(0.25, `rgba(150,150,150,${al * 3})`); gr2.addColorStop(1, 'rgba(150,150,150,0)');   // [gfx] the run-off path is smoother
    wrap9(rg, N, N, () => { rg.save(); rg.beginPath(); rg.ellipse(x + w / 2, y0 + L / 2, w / 2, L / 2, 0, 0, 7); rg.clip(); rg.fillStyle = gr2; rg.fillRect(x, y0, w, L); rg.restore(); });
  }
  grime(g, N, N, 117, 0.1, 0);
  if (hh) _concN = normalFromHeight(hh, 1.6 * S * 1.5, N, N, roughOf(rc, i => 1.15 - hh[i] * 0.35));   // [gfx] deeper relief; once for every tone
  return g.getImageData(0, 0, N, N).data;
}
export function burlapTexture() {
  const N = 256, r = rng(121);
  const [c, g] = cv(N);
  g.fillStyle = '#8f7d5a'; g.fillRect(0, 0, N, N);
  for (let y = 0; y < N; y += 3) { g.fillStyle = `rgba(60,48,30,${0.25 + r() * 0.15})`; g.fillRect(0, y, N, 1); }
  for (let x = 0; x < N; x += 3) { g.fillStyle = `rgba(180,160,120,${0.12 + r() * 0.1})`; g.fillRect(x, 0, 1, N); }
  const n = valueNoise(N, [4, 16], 123), id = g.getImageData(0, 0, N, N), d = id.data;
  for (let i = 0; i < N * N; i++) { const k = 0.75 + n[i] * 0.5; d[i * 4] *= k; d[i * 4 + 1] *= k; d[i * 4 + 2] *= k * 0.96; }
  g.putImageData(id, 0, 0);
  return tex(c);
}
export function corrugatedTexture(col = [150, 60, 40]) {
  const W = 512, H = 256, r = rng(131);
  const [c, g] = cv(W, H);
  for (let x = 0; x < W; x++) { const s = 0.72 + 0.28 * Math.sin(x / W * Math.PI * 2 * 24); g.fillStyle = `rgb(${col[0] * s | 0},${col[1] * s | 0},${col[2] * s | 0})`; g.fillRect(x, 0, 1, H); }
  for (let k = 0; k < 80; k++) { const x = r() * W, y = r() * H; const gr = g.createRadialGradient(x, y, 0, x, y, 6 + r() * 26); gr.addColorStop(0, 'rgba(100,50,20,0.55)'); gr.addColorStop(1, 'rgba(100,50,20,0)'); g.fillStyle = gr; g.fillRect(x - 40, y - 40, 80, 80); }
  for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(20,14,10,${0.2 + r() * 0.3})`; g.fillRect(r() * W, r() * H, 1, 6 + r() * 30); }
  return tex(c);
}
export function crateTexture() {
  const N = 256, r = rng(141);
  const [c, g] = cv(N);
  for (let i = 0; i < 5; i++) { const v = 0.8 + r() * 0.3; g.fillStyle = `rgb(${120 * v | 0},${96 * v | 0},${58 * v | 0})`; g.fillRect(0, i * N / 5, N, N / 5); g.fillStyle = 'rgba(30,20,10,0.8)'; g.fillRect(0, i * N / 5, N, 2); for (let k = 0; k < 20; k++) { g.strokeStyle = `rgba(70,50,25,${0.2 + r() * 0.3})`; g.beginPath(); const y = i * N / 5 + r() * N / 5; g.moveTo(0, y); g.lineTo(N, y + (r() - 0.5) * 6); g.stroke(); } }
  g.fillStyle = 'rgba(70,52,30,1)'; g.fillRect(0, 0, N, 16); g.fillRect(0, N - 16, N, 16); g.fillRect(0, 0, 16, N); g.fillRect(N - 16, 0, 16, N);
  g.save(); g.translate(N / 2, N / 2); g.rotate(Math.atan2(N, N)); g.fillRect(-N * 0.7, -8, N * 1.4, 16); g.restore();
  g.fillStyle = 'rgba(25,25,20,0.75)'; g.font = 'bold 28px Helvetica, Arial'; g.textAlign = 'center'; fitText(g, 'AMMO', N / 2, N / 2 - 30, 'bold 28px Helvetica, Arial', N - 48); fitText(g, '5.56 MM · 1680 RDS', N / 2, N / 2 + 46, 'bold 14px Helvetica', N - 48);
  return tex(c);
}
export function burntMetalTexture() {
  const N = 512, r = rng(151);
  const [c, g] = cv(N);
  paintNoise(g, N, [[22, 20, 18], [42, 38, 32], [70, 52, 36], [92, 60, 34]], valueNoise(N, [4, 16, 64], 153), 14, r);
  for (let k = 0; k < 120; k++) { g.fillStyle = `rgba(${120 + r() * 60 | 0},${60 + r() * 30 | 0},20,${0.12 + r() * 0.2})`; g.beginPath(); g.arc(r() * N, r() * N, 2 + r() * 18, 0, 7); g.fill(); }
  return tex(c);
}
export function paintedMetalTexture(col = [72, 82, 56]) {
  const N = 256, r = rng(161);
  const [c, g] = cv(N);
  paintNoise(g, N, [col.map(x => x * 0.8), col, col.map(x => x * 1.12)], valueNoise(N, [4, 16, 64], 163), 10, r);
  for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(90,60,30,${0.1 + r() * 0.2})`; g.beginPath(); g.arc(r() * N, r() * N, 1 + r() * 6, 0, 7); g.fill(); }
  for (let k = 0; k < 30; k++) { g.fillStyle = `rgba(40,30,20,${0.15 + r() * 0.2})`; g.fillRect(r() * N, r() * N, 1, 10 + r() * 40); }
  return tex(c);
}
export function canvasClothTexture(col = [86, 90, 62]) {
  const N = 256, r = rng(171);
  const [c, g] = cv(N);
  paintNoise(g, N, [col.map(x => x * 0.82), col, col.map(x => x * 1.1)], valueNoise(N, [4, 16, 64], 173), 12, r);
  for (let y = 0; y < N; y += 2) { g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, y, N, 1); }
  return tex(c);
}
export function gravelTexture() {
  const N = 512, r = rng(181);
  const [c, g] = cv(N);
  paintNoise(g, N, [[78, 72, 62], [104, 96, 84], [124, 116, 102]], valueNoise(N, [8, 32, 128], 183), 20, r);
  for (let k = 0; k < 4000; k++) { const v = 90 + r() * 90 | 0, s = 0.8 + r() * 2.4, x = r() * N, y = r() * N; g.fillStyle = `rgba(${v},${v - 4},${v - 12},0.9)`; g.beginPath(); g.ellipse(x, y, s, s * 0.7, r() * 3, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,0.25)'; g.beginPath(); g.ellipse(x + s * 0.4, y + s * 0.4, s, s * 0.5, 0, 0, 7); g.fill(); }
  return tex(c);
}
// paper silhouette target with scoring rings
export function paperTargetTexture() {
  const W = 256, H = 512;
  const [c, g] = cv(W, H);
  g.fillStyle = '#e8e0cc'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#26303a';
  g.beginPath(); g.ellipse(W / 2, 92, 46, 56, 0, 0, 7); g.fill();                  // head
  g.beginPath(); g.moveTo(W / 2 - 34, 140); g.lineTo(W / 2 + 34, 140); g.quadraticCurveTo(W - 8, 170, W - 10, 260); g.lineTo(W - 18, H - 8); g.lineTo(18, H - 8); g.lineTo(10, 260); g.quadraticCurveTo(8, 170, W / 2 - 34, 140); g.fill();
  g.strokeStyle = 'rgba(232,224,204,0.8)'; g.lineWidth = 3;
  for (const [cy, rx, ry] of [[300, 50, 66], [300, 86, 112], [300, 110, 170]]) { g.beginPath(); g.ellipse(W / 2, cy, rx, ry, 0, 0, 7); g.stroke(); }
  g.beginPath(); g.ellipse(W / 2, 92, 24, 30, 0, 0, 7); g.stroke();
  g.fillStyle = 'rgba(232,224,204,0.9)'; g.font = 'bold 22px Helvetica'; g.textAlign = 'center';
  g.fillText('10', W / 2, 300); g.fillText('8', W / 2, 220); g.fillText('5', W / 2, 440); g.fillText('10', W / 2, 100);
  return tex(c, { repeat: false });
}
export function signTexture(lines, bg = '#2d3524', fg = '#e8e2c8', w = 512, h = 256) {
  const [c, g] = cv(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = fg; g.lineWidth = 8; g.strokeRect(10, 10, w - 20, h - 20);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  const step = Math.min(62, (h - 40) / Math.max(1, lines.length));
  lines.forEach((l, i) => fitText(g, l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * step, `bold ${i ? 30 : 52}px Helvetica, Arial`, w - 44, step * 0.92));
  const id = g.getImageData(0, 0, w, h), d = id.data; for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 20; d[i] += n; d[i + 1] += n; d[i + 2] += n; } g.putImageData(id, 0, 0);
  return tex(c, { repeat: false });
}
// a blast crater seen from above (alpha: dark scorched centre, churned rim)
export function craterTexture() {
  const N = 256, r = rng(191);
  const [c, g] = cv(N);
  const gr = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2);
  gr.addColorStop(0, 'rgba(18,14,10,0.95)'); gr.addColorStop(0.45, 'rgba(34,26,18,0.9)'); gr.addColorStop(0.7, 'rgba(70,54,36,0.7)'); gr.addColorStop(0.85, 'rgba(60,46,30,0.35)'); gr.addColorStop(1, 'rgba(40,30,20,0)');
  g.fillStyle = gr; g.fillRect(0, 0, N, N);
  for (let k = 0; k < 400; k++) { const a = r() * 6.28, d = (0.3 + r() * 0.6) * N / 2, s = 1 + r() * 4; g.fillStyle = `rgba(${30 + r() * 50 | 0},${24 + r() * 36 | 0},${16 + r() * 20 | 0},${0.4 + r() * 0.5})`; g.beginPath(); g.arc(N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d, s, 0, 7); g.fill(); }
  return tex(c, { repeat: false });
}

// ---------------------------------------------------------------- the neighbourhood
// grime: a value-noise multiply so nothing looks freshly painted. (No per-tile darkening at the bottom any more: on a
// repeating texture that put a dark band at every repeat. Wall-base dirt belongs in world space, in the shader.)
function grime(g, N, M, seed, amt = 0.25, bottom = 0) {
  const n = valueNoise(N, [4, 16, 64], seed), id = g.getImageData(0, 0, N, M), d = id.data;
  for (let j = 0; j < M; j++) for (let i = 0; i < N; i++) {
    const k = j * N + i, v = n[(j % N) * N + i];
    const f = 1 - amt * Math.max(0, v - 0.45) * 2;
    d[k * 4] *= f; d[k * 4 + 1] *= f; d[k * 4 + 2] *= f;
  }
  g.putImageData(id, 0, 0);
}
// ---- realism helpers: everything drawn through wrap9 comes back in on the opposite edge, so a crack or patch that
// crosses the tile border never leaves a hard seam where the texture repeats.
// bb = [x0, y0, x1, y1] of what fn draws (optional): copies that would land wholly off the canvas are skipped
function wrap9(g, W, H, fn, bb) {
  for (const oy of [-H, 0, H]) for (const ox of [-W, 0, W]) {
    if (bb && (bb[2] + ox < 0 || bb[0] + ox > W || bb[3] + oy < 0 || bb[1] + oy > H)) continue;
    g.save(); g.translate(ox, oy); fn(); g.restore();
  }
}
// a real crack: a wandering, tapering line (dark core, pale chipped lip beside it) that branches now and then
function drawCrack(g, r, W, H, x, y, a, n, step, w, dark = 0.45, depth = 0) {
  const pts = [[x, y]];
  for (let s = 0; s < n; s++) { a += (r() - 0.5) * 0.85; x += Math.cos(a) * step * (0.5 + r()); y += Math.sin(a) * step * (0.5 + r()); pts.push([x, y]); }
  g.lineJoin = g.lineCap = 'round';
  const bb = [Infinity, Infinity, -Infinity, -Infinity]; for (const [px, py] of pts) { bb[0] = Math.min(bb[0], px - 8); bb[1] = Math.min(bb[1], py - 8); bb[2] = Math.max(bb[2], px + 8); bb[3] = Math.max(bb[3], py + 8); }
  wrap9(g, W, H, () => {
    for (let s = 1; s < pts.length; s++) {
      const t = 1 - s / pts.length * 0.75, [x0, y0] = pts[s - 1], [x1, y1] = pts[s];
      g.strokeStyle = `rgba(178,174,166,${0.12 * t})`; g.lineWidth = w * t * 2.4; g.beginPath(); g.moveTo(x0 + 0.8, y0 + 0.8); g.lineTo(x1 + 0.8, y1 + 0.8); g.stroke();
      g.strokeStyle = `rgba(14,13,12,${dark * (0.55 + 0.45 * t)})`; g.lineWidth = Math.max(0.5, w * t); g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
    }
  }, bb);
  if (depth < 2) for (let i = 2; i < pts.length - 2; i++) if (r() < 0.1) {
    const da = Math.atan2(pts[i + 1][1] - pts[i][1], pts[i + 1][0] - pts[i][0]) + (r() < 0.5 ? 1 : -1) * (0.5 + r() * 0.7);
    drawCrack(g, r, W, H, pts[i][0], pts[i][1], da, Math.max(3, n * 0.45 | 0), step * 0.8, w * 0.6, dark * 0.85, depth + 1);
  }
}
// per-pixel grain: fine random speckle (the "tooth" every real surface has at close range) plus sparse bright/dark grains
function grain(g, W, H, r, amt = 10, sparks = 0, sparkAmt = 40) {
  const id = g.getImageData(0, 0, W, H), d = id.data;
  for (let i = 0; i < W * H; i++) {
    let n = (r() - 0.5) * amt;
    if (sparks && r() < sparks) n += (r() < 0.55 ? 1 : -1) * sparkAmt * (0.5 + r() * 0.5);
    d[i * 4] += n; d[i * 4 + 1] += n; d[i * 4 + 2] += n * 0.97;
  }
  g.putImageData(id, 0, 0);
}
// horizontal lap siding (one texture tile = 1 m), tinted by the material colour
export function sidingTexture(seed = 1) {
  const N = isLow() ? 256 : 512, S = N / 256, r = rng(seed * 31 + 5);
  const [c, g] = cv(N);
  g.fillStyle = '#e8e6e0'; g.fillRect(0, 0, N, N);
  const bh = N / 6;   // boards 16.7 cm
  const hh = new Float32Array(N * N), lump = valueNoise(N, [16, 128], seed * 3 + 11);
  const [sc, sg] = cv(N); sg.fillStyle = '#808080'; sg.fillRect(0, 0, N, N);   // the embossed cedar-grain streaks (fibre-cement / painted wood)
  for (let b = 0; b < 6; b++) {
    const y = b * bh, tone = 1 + (r() - 0.5) * 0.04;   // boards weathered a hair differently
    g.fillStyle = tone > 1 ? `rgba(255,255,255,${(tone - 1) * 4})` : `rgba(0,0,0,${(1 - tone) * 2.4})`; g.fillRect(0, y, N, bh);
    // only the thin drip-edge shadow is baked (ambient-occluded crack under each lap); the slope comes from the normal map
    const gr = g.createLinearGradient(0, y, 0, y + bh); gr.addColorStop(0, 'rgba(0,0,0,0.07)'); gr.addColorStop(0.08, 'rgba(0,0,0,0.0)'); gr.addColorStop(0.86, 'rgba(0,0,0,0.0)'); gr.addColorStop(0.96, 'rgba(40,36,28,0.1)'); gr.addColorStop(1, 'rgba(0,0,0,0.2)');
    g.fillStyle = gr; g.fillRect(0, y, N, bh);
    for (let k = 0; k < 160 * S; k++) {   // long grain streaks, wrapping round the tile edge
      const x = r() * N, yy = y + 2 + r() * (bh - 4), L = (20 + r() * 110) * S, dk = r() < 0.5;
      sg.fillStyle = dk ? `rgba(0,0,0,${0.25 + r() * 0.35})` : `rgba(255,255,255,${0.2 + r() * 0.3})`;
      sg.fillRect(x, yy, L, S * (r() < 0.3 ? 2 : 1)); sg.fillRect(x - N, yy, L, S * (r() < 0.3 ? 2 : 1));
      if (r() < 0.35) { g.fillStyle = `rgba(${dk ? '60,50,40' : '255,255,255'},${0.02 + r() * 0.03})`; g.fillRect(x, yy, L, S); g.fillRect(x - N, yy, L, S); }
    }
    for (let k = 0; k < 3; k++) {   // nail heads, painted over, just under the lap above
      const x = ((k + r() * 0.3) / 3) * N, ny = y + 4 * S;
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.beginPath(); g.arc(x + 0.5, ny + 0.6, 1.4 * S, 0, 7); g.fill();
      g.fillStyle = 'rgba(255,255,255,0.10)'; g.beginPath(); g.arc(x, ny, 1.1 * S, 0, 7); g.fill();
    }
    // mildew / dust caught along the bottom lip
    for (let k = 0; k < 40 * S; k++) { g.fillStyle = `rgba(70,72,50,${0.03 + r() * 0.05})`; const x = r() * N; g.fillRect(x, y + bh - (2 + r() * 5) * S, (1 + r() * 4) * S, (1 + r() * 2) * S); }
  }
  const sd = sg.getImageData(0, 0, N, N).data;
  // height: a sawtooth per board — thin at the top (tucked under the board above), thick at the bottom overlap — plus the grain
  for (let j = 0; j < N; j++) { const t = (j % bh) / bh; for (let i = 0; i < N; i++) { const k = j * N + i; hh[k] = t + (lump[k] - 0.5) * 0.05 + (sd[k * 4] / 255 - 0.5) * 0.035; } }
  grime(g, N, N, seed * 7 + 3, 0.06, 0);   // faint, not cloudy
  grain(g, N, N, r, 5);
  if (isLow()) return tex(c);
  // [gfx] satin paint: a touch glossier on the board faces, chalky along the dusty bottom lip and in the grain
  const ro = new Float32Array(N * N); for (let j = 0; j < N; j++) { const t = (j % bh) / bh; for (let i = 0; i < N; i++) { const k = j * N + i; ro[k] = 0.9 + (lump[k] - 0.5) * 0.3 + Math.max(0, t - 0.86) * 1.4 + Math.abs(sd[k * 4] / 255 - 0.5) * 0.25; } }
  const t = tex(c); t.userData.normal = normalFromHeight(hh, 5, N, N, ro);
  return rlf(t, { m: 0.03, f: 0.15, r: 1, b: 0 });
}
export function shingleTexture(seed = 2) {
  const N = isLow() ? 256 : 512, S = N / 256, r = rng(seed * 13 + 1);
  const [c, g] = cv(N);
  const rh = N / 8, tw = N / 6;
  // 1. the mineral granules: every pixel a little stone — mostly charcoal and slate, some brown, the odd pale one;
  //    blended in drifts (a "weathered wood" blend) so no two tabs are the same colour
  { const blend = valueNoise(N, [6, 24], seed + 7), id = g.createImageData(N, N), d = id.data;
    for (let i = 0; i < N * N; i++) {
      const q = r(), b = blend[i];
      let v = q < 0.5 ? 52 + r() * 18 : q < 0.82 ? 72 + r() * 22 : q < 0.96 ? 92 + r() * 30 : 130 + r() * 50;
      const warm = (b - 0.5) * 22 + (q > 0.7 && q < 0.82 ? 10 : 0);
      d[i * 4] = v + warm; d[i * 4 + 1] = v + warm * 0.55 - 1; d[i * 4 + 2] = v - warm * 0.2 - 3; d[i * 4 + 3] = 255;
    }
    g.putImageData(id, 0, 0); }
  const [hc, hg] = cv(N); hg.fillStyle = '#000'; hg.fillRect(0, 0, N, N);
  for (let row = 0; row < 8; row++) {
    const off = (row % 2) * tw / 2 + (r() - 0.5) * 6 * S, y = row * rh;
    for (let col = 0; col < 6; col++) {
      const x0 = col * tw + off + (r() - 0.5) * 3 * S, v = (r() - 0.5) * 0.22, w = tw - 2 * S;
      const hv = 200 + r() * 50 | 0;
      for (const x of [x0 - N, x0, x0 + N]) {   // drawn wrapped, so the tile repeats with no seam
        g.fillStyle = v > 0 ? `rgba(255,248,236,${v * 0.5})` : `rgba(0,0,0,${-v * 0.9})`; g.fillRect(x + S, y, w, rh);   // this tab's own shade
        g.fillStyle = 'rgba(10,10,10,0.75)'; g.fillRect(x - S, y, 2 * S, rh);   // the keyway slot between tabs
        const gr = hg.createLinearGradient(0, y, 0, y + rh); gr.addColorStop(0, 'rgb(60,0,0)'); gr.addColorStop(1, `rgb(${hv},0,0)`);
        hg.fillStyle = gr; hg.fillRect(x + 1.5 * S, y, w - S, rh);
      }
    }
    // the drip edge: a crisp dark shadow line under the course above, a soft occlusion fading up the tab
    const sh = g.createLinearGradient(0, y + rh - 6 * S, 0, y + rh); sh.addColorStop(0, 'rgba(0,0,0,0)'); sh.addColorStop(0.7, 'rgba(0,0,0,0.22)'); sh.addColorStop(1, 'rgba(0,0,0,0.6)');
    g.fillStyle = sh; g.fillRect(0, y + rh - 6 * S, N, 6 * S);
    g.fillStyle = 'rgba(255,255,255,0.06)'; g.fillRect(0, y, N, S);   // the lit lower lip of the tab just above the shadow
  }
  // algae / runoff streaks: dark vertical stains running down the slope (wrapped)
  for (let k = 0; k < 5; k++) {
    const x = r() * N, w = (6 + r() * 18) * S, y0 = r() * N, L = (40 + r() * 140) * S;
    const gr = g.createLinearGradient(0, y0, 0, y0 + L); gr.addColorStop(0, 'rgba(20,24,18,0)'); gr.addColorStop(0.3, `rgba(20,24,18,${0.12 + r() * 0.12})`); gr.addColorStop(1, 'rgba(20,24,18,0)');
    g.fillStyle = gr; wrap9(g, N, N, () => g.fillRect(x, y0, w, L));
  }
  const hd = hg.getImageData(0, 0, N, N).data, grit = valueNoise(N, [64, 128], seed + 44), hh = new Float32Array(N * N);
  const ro = isLow() ? null : new Float32Array(N * N);   // [gfx] granules: rough all over, a little less where they've washed off
  for (let i = 0; i < N * N; i++) { const gr = (r() - 0.5) * 0.06; hh[i] = hd[i * 4] / 255 + (grit[i] - 0.5) * 0.12 + gr * (isLow() ? 1 : 1.6); if (ro) ro[i] = 1.05 - (grit[i] - 0.5) * 0.35 + gr * 2; }   // granule grit
  grime(g, N, N, seed + 40, 0.18, 0);
  if (isLow()) return tex(c);
  const t = tex(c); t.userData.normal = normalFromHeight(hh, 5, N, N, ro);
  return rlf(t, { m: 0.03, f: 0.2, r: 1, b: 0 });
}
export function asphaltTexture() {
  const N = isLow() ? 512 : 1024, r = rng(211), S = N / 512;   // 1024 px per 6 m tile (~17 px per 10 cm), weathered grey (albedo ~0.1-0.15), not tar black
  const [c, g] = cv(N);
  paintNoise(g, N, [[60, 60, 62], [76, 75, 74], [88, 87, 85], [102, 100, 97]], valueNoise(N, [3, 8, 32, 128, 256], 213), 18, r);
  // the aggregate: every pixel a speck of stone or binder, some bigger stones polished pale by tyres, dark voids between
  grain(g, N, N, r, 14, 0.035, 40);
  // [design] fine, rounded chips (5-15 mm, not 4 cm pale squares that read as a pixel mosaic up close), low contrast
  for (let k = 0; k < 3600 * S * S; k++) { const v = 92 + r() * 46 | 0, s = (0.45 + r() * 0.8) * S; g.fillStyle = `rgba(${v + 4},${v},${v - 5},${0.22 + r() * 0.3})`; g.beginPath(); g.ellipse(r() * N, r() * N, s, s * (0.6 + r() * 0.4), r() * 3, 0, 7); g.fill(); }
  for (let k = 0; k < 2600 * S * S; k++) { g.fillStyle = `rgba(30,30,32,${0.2 + r() * 0.25})`; g.beginPath(); g.ellipse(r() * N, r() * N, (0.4 + r() * 0.6) * S, (0.35 + r() * 0.5) * S, r() * 3, 0, 7); g.fill(); }   // voids between stones
  // utility-cut patches: rectangles of newer, darker, smoother asphalt with a tar-sealed seam round them
  for (let k = 0; k < 2; k++) {
    const x = r() * N, y = r() * N, w = (60 + r() * 120) * S, h = (40 + r() * 90) * S, a = (r() - 0.5) * 0.06;
    const sp = []; for (let q = 0; q < w * h / (14 * S * S); q++) sp.push([r() * w, r() * h, 70 + r() * 50 | 0]);
    wrap9(g, N, N, () => {
      g.save(); g.translate(x, y); g.rotate(a);
      g.fillStyle = 'rgba(34,34,36,0.26)'; g.fillRect(0, 0, w, h);
      for (const [px, py, v] of sp) { g.fillStyle = `rgba(${v},${v},${v},0.25)`; g.fillRect(px, py, S, S); }
      g.strokeStyle = 'rgba(18,18,20,0.45)'; g.lineWidth = 2.5 * S; g.strokeRect(0, 0, w, h);
      g.restore();
    }, [x - 8, y - 8, x + w + 8, y + h + 8]);
  }
  // cracks: long wandering cracks that branch, and one patch of alligator (fatigue) cracking
  for (let k = 0; k < 9; k++) drawCrack(g, r, N, N, r() * N, r() * N, r() * 6.3, 22 + (r() * 14 | 0), 10 * S, (0.5 + r() * 0.6) * S, 0.22 + r() * 0.12);   // [design] hairline, lower contrast
  { const cx = r() * N, cy = r() * N, R = 70 * S, P = [];
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) P.push([cx + i * R / 3 + (r() - 0.5) * R / 4, cy + j * R / 3 + (r() - 0.5) * R / 4, (r() - 0.5) * 6 * S, (r() - 0.5) * 6 * S]);
    g.lineJoin = 'round';
    wrap9(g, N, N, () => { for (let j = 0; j < 7; j++) for (let i = 0; i < 7; i++) {
      const p = P[j * 7 + i], d = Math.hypot(p[0] - cx, p[1] - cy) / R; if (d > 1) continue;
      for (const q of [i < 6 ? P[j * 7 + i + 1] : null, j < 6 ? P[(j + 1) * 7 + i] : null]) if (q) {
        g.strokeStyle = `rgba(16,16,16,${0.45 * (1 - d * 0.7)})`; g.lineWidth = (0.6 + (1 - d)) * S; g.beginPath(); g.moveTo(p[0], p[1]);
        g.quadraticCurveTo((p[0] + q[0]) / 2 + p[2], (p[1] + q[1]) / 2 + p[3], q[0], q[1]); g.stroke();
      }
    } });
  }
  const hh = isLow() ? null : lumOf(c);   // relief from the stones, the voids and the cracks  [gfx] (the normal is made at the end, with the roughness)
  const [rc, rg] = roughCanvas(N);   // [gfx] what's glossy: tar seals and oil; what's rough: the open grit
  // tar-sealed crack repairs: glossy black squiggles laid over a few old cracks
  for (let k = 0; k < 3; k++) {   // each one follows a long, gently wandering crack
    g.strokeStyle = `rgba(30,29,28,${0.26 + r() * 0.1})`; g.lineWidth = (1.8 + r() * 1.0) * S;   /* [design] thinner, softer tar seals */ g.lineJoin = g.lineCap = 'round'; let x = r() * N, y = r() * N, a = r() * 6.3; const segs = [];
    for (let s = 0; s < 7; s++) { a += (r() - 0.5) * 0.9; const mx = x + Math.cos(a) * 30 * S, my = y + Math.sin(a) * 30 * S; a += (r() - 0.5) * 0.9; const nx = mx + Math.cos(a) * 30 * S, ny = my + Math.sin(a) * 30 * S; segs.push([x, y, mx, my, nx, ny]); x = nx; y = ny; }
    wrap9(g, N, N, () => { g.beginPath(); g.moveTo(segs[0][0], segs[0][1]); for (const s of segs) g.quadraticCurveTo(s[2], s[3], s[4], s[5]); g.stroke(); });
    rg.strokeStyle = 'rgb(136,136,136)'; rg.lineWidth = g.lineWidth * 1.3; rg.lineJoin = rg.lineCap = 'round';   // [gfx] the tar is glossy
    wrap9(rg, N, N, () => { rg.beginPath(); rg.moveTo(segs[0][0], segs[0][1]); for (const s of segs) rg.quadraticCurveTo(s[2], s[3], s[4], s[5]); rg.stroke(); });
  }
  // oil drips and stains: a cluster of overlapping blots, darkest in the middle, ragged at the edge
  for (let k = 0; k < 6; k++) {
    const x = r() * N, y = r() * N, s = (10 + r() * 26) * S;
    const B = []; for (let q = 0; q < 6; q++) B.push([x + (r() - 0.5) * s, y + (r() - 0.5) * s * 0.7, s * (0.3 + r() * 0.6), 0.18 + r() * 0.14]);
    wrap9(g, N, N, () => { for (const [ox, oy, rs, al] of B) { const gr = g.createRadialGradient(ox, oy, 0, ox, oy, rs); gr.addColorStop(0, `rgba(36,29,22,${al * 0.7})`); gr.addColorStop(1, 'rgba(36,29,22,0)'); g.fillStyle = gr; g.fillRect(ox - rs, oy - rs, rs * 2, rs * 2); } });
    wrap9(rg, N, N, () => { for (const [ox, oy, rs, al] of B) { const gr = rg.createRadialGradient(ox, oy, 0, ox, oy, rs); gr.addColorStop(0, `rgba(140,140,140,${Math.min(1, al * 3.5)})`); gr.addColorStop(1, 'rgba(140,140,140,0)'); rg.fillStyle = gr; rg.fillRect(ox - rs, oy - rs, rs * 2, rs * 2); } });   // [gfx] oil sheen
  }
  // [gfx] the grit: pale tyre-polished stones a little glossier, the dark voids between them rougher; deeper relief
  const t = tex(c); t.userData.normal = hh && normalFromHeight(hh, 4.2, N, N, roughOf(rc, i => Math.min(1.2, Math.max(0.72, 1.12 - Math.max(0, hh[i] - 0.3) * 1.5))));
  return rlf(t, { m: 0.14, f: 0.42, r: 1, b: 1 });
}
export function sidewalkTexture() {
  const N = isLow() ? 256 : 1024, S = N / 256, r = rng(221);   // tile = one 1.5 m slab  [gfx] 1024 on desktop (~680 px/m)
  const [c, g] = cv(N), [rc, rg] = roughCanvas(N);   // [gfx] + a roughness sketch
  paintNoise(g, N, [[118, 116, 110], [138, 136, 130], [150, 148, 142], [162, 160, 152]], valueNoise(N, [3, 8, 32, 128], 223), 10, r);   // [gfx] a shade darker: real concrete, not paper
  // [gfx] cement-paste mottling: the trowel and the curing leave soft cloudy patches, a little warmer or cooler
  { const n = valueNoise(N, [5, 14], 229), id = g.getImageData(0, 0, N, N), d = id.data;
    for (let i = 0; i < N * N; i++) { const v = (n[i] - 0.5) * 0.16; d[i * 4] *= 1 + v; d[i * 4 + 1] *= 1 + v * 0.95; d[i * 4 + 2] *= 1 + v * 0.8; }
    g.putImageData(id, 0, 0); }
  // broom finish: fine ridges dragged across the slab, a little wavy
  for (let y = 0; y < N; y += 1.5 * S) {
    g.strokeStyle = r() < 0.5 ? `rgba(90,88,84,${0.06 + r() * 0.08})` : `rgba(220,218,212,${0.05 + r() * 0.06})`; g.lineWidth = S * 0.7;
    g.beginPath(); const ph = r() * 6; for (let x = 0; x <= N; x += 16 * S) { const yy = y + Math.sin(x * 0.02 / S + ph) * 1.2 * S; x ? g.lineTo(x, yy) : g.moveTo(x, yy); } g.stroke();
  }
  grain(g, N, N, r, 12, 0.03, 34);   // sand and pores
  // [gfx] worn patches where years of feet have taken the cream off: the sand and the small stones show (pale and dark
  // specks), and pinhole pits; the worn patches are rougher
  { const wn = valueNoise(N, [4, 12], 231);
    for (let k = 0; k < 2600 * S * S / 4; k++) { const x = r() * N, y = r() * N, w = wn[(y | 0) * N + (x | 0)]; if (w < 0.55 && r() < 0.8) continue;
      const v = r() < 0.5 ? 92 + r() * 30 : 170 + r() * 40, s = (0.6 + r() * 1.3) * S * 0.5; g.fillStyle = `rgba(${v | 0},${v - 3 | 0},${v - 8 | 0},${0.45 + r() * 0.4})`; g.beginPath(); g.ellipse(x, y, s * 1.2, s, r() * 3, 0, 7); g.fill(); }
    for (let k = 0; k < 900 * S * S / 4; k++) { const x = r() * N, y = r() * N, s = (0.4 + r() * 0.9) * S * 0.5; g.fillStyle = `rgba(48,46,42,${0.35 + r() * 0.35})`; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); }
    const id = rg.getImageData(0, 0, N, N), d = id.data; for (let i = 0; i < N * N; i++) { const v = 204 * (1 + Math.max(0, wn[i] - 0.5) * 0.5); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; } rg.putImageData(id, 0, 0); }
  // the trowelled margin: a smooth, slightly paler band round the slab with the edging tool's groove inside it
  const m = 9 * S;
  g.fillStyle = 'rgba(160,158,152,0.3)'; for (const [x, y, w, h] of [[0, 0, N, m], [0, N - m, N, m], [0, 0, m, N], [N - m, 0, m, N]]) g.fillRect(x, y, w, h);
  rg.fillStyle = 'rgba(160,160,160,0.8)'; for (const [x, y, w, h] of [[0, 0, N, m], [0, N - m, N, m], [0, 0, m, N], [N - m, 0, m, N]]) rg.fillRect(x, y, w, h);   // [gfx] trowelled smooth
  g.strokeStyle = 'rgba(70,68,64,0.32)'; g.lineWidth = S; g.strokeRect(m, m, N - 2 * m, N - 2 * m);
  g.strokeStyle = 'rgba(235,232,226,0.2)'; g.strokeRect(m + S, m + S, N - 2 * m - 2 * S, N - 2 * m - 2 * S);
  // the joint itself (half on each edge, so neighbouring slabs share it) with dirt washed into it
  for (let q = 0; q < 4; q++) { g.strokeStyle = `rgba(40,38,34,${[0.66, 0.2, 0.09, 0.04][q]})`; g.lineWidth = (2 + q * 2) * S; g.strokeRect(0, 0, N, N); }
  rg.strokeStyle = 'rgb(255,255,255)'; rg.lineWidth = 3 * S; rg.strokeRect(0, 0, N, N);   // [gfx] grit in the joint: dull
  // one fine crack from a corner, a couple of gum spots, a faint leaf stain (each slab repeats, so keep it subtle)
  drawCrack(g, r, N, N, N * 0.02, N * 0.7, -0.6, 9, 12 * S, 0.7 * S, 0.34);
  for (let k = 0; k < 3; k++) { const x = r() * N, y = r() * N, s = (1.5 + r() * 2) * S; g.fillStyle = `rgba(50,48,46,${0.25 + r() * 0.2})`; g.beginPath(); g.ellipse(x, y, s, s * 0.85, r() * 3, 0, 7); g.fill(); rg.fillStyle = 'rgb(110,110,110)'; rg.beginPath(); rg.ellipse(x, y, s, s * 0.85, 0, 0, 7); rg.fill(); }
  { const x = r() * N, y = r() * N; g.save(); g.translate(x, y); g.rotate(r() * 6); g.fillStyle = 'rgba(96,74,48,0.08)'; g.beginPath(); g.ellipse(0, 0, 14 * S, 6 * S, 0, 0, 7); g.fill(); g.restore(); }
  const hh = isLow() ? null : lumOf(c);   // [gfx] relief before the grime (grime is colour only)
  grime(g, N, N, 227, 0.1, 0);
  const t = tex(c); if (hh) t.userData.normal = normalFromHeight(hh, 2.2 * S * 0.75, N, N, roughOf(rc));
  // [gfx] every slab its own: a random mirror per slab (the crack and the gum move about), a per-slab shade, big soft patches
  return rlf(t, { m: 0.07, t: 0.06, f: 0.09, r: 1, b: 2 });
}
// a lived-in (not derelict) wall finish: 0 = striped paper, 1 = small dot paper, 2 = flat matte paint with roller stipple.
// One tile = 2.5 m, so 512 px keeps the pattern fine and the repeat hard to spot.
export function wallpaperTexture(seed, base) {
  const N = 512, r = rng(seed);
  const [c, g] = cv(N);
  g.fillStyle = base; g.fillRect(0, 0, N, N);
  const kind = seed % 3;
  if (kind === 0) for (let x = 0; x < N; x += 32) { g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(x, 0, 12, N); g.fillStyle = 'rgba(0,0,0,0.04)'; g.fillRect(x + 14, 0, 2, N); }
  else if (kind === 1) {   // [design] a printed paper, not blurry dots: a fine trellis of tone-on-tone diamonds, a small four-petal sprig in each, a hairline stripe
    const P = 64;
    for (let y = 0; y <= N; y += P) for (let x = 0; x <= N; x += P) for (const [ox, oy] of [[0, 0], [P / 2, P / 2]]) {
      const cx = x + ox, cy = y + oy;
      g.fillStyle = 'rgba(255,255,255,0.10)'; for (let a = 0; a < 4; a++) { g.beginPath(); g.ellipse(cx + Math.cos(a * Math.PI / 2) * 4.5, cy + Math.sin(a * Math.PI / 2) * 4.5, 4, 2, a * Math.PI / 2, 0, 7); g.fill(); }
      g.fillStyle = 'rgba(70,50,30,0.10)'; g.beginPath(); g.arc(cx, cy, 1.6, 0, 7); g.fill();
    }
    g.strokeStyle = 'rgba(60,44,30,0.05)'; g.lineWidth = 1.2;
    for (let k = -N; k <= N; k += P) { g.beginPath(); g.moveTo(k, 0); g.lineTo(k + N, N); g.stroke(); g.beginPath(); g.moveTo(k + N, 0); g.lineTo(k, N); g.stroke(); }
  }
  if (kind === 2) {   // paint-roller stipple: very fine speckle plus faint vertical roller lanes
    const id = g.getImageData(0, 0, N, N), d = id.data, lanes = valueNoise(N, [6, 24], seed + 9);
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, f = 1 + (r() - 0.5) * 0.035 + (lanes[i] - 0.5) * 0.025; d[k * 4] *= f; d[k * 4 + 1] *= f; d[k * 4 + 2] *= f; }
    g.putImageData(id, 0, 0);
  } else for (let k = 0; k < 6000; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},0.025)`; g.fillRect(r() * N, r() * N, 1, 1); }   // paper tooth
  grime(g, N, N, seed + 3, 0.035, 0);   // just the faint scuffing of a house people live in
  // the odd faint water mark on some walls only
  if (seed % 2) for (let k = 0; k < 2; k++) { const x = r() * N, s = 40 + r() * 80; const gr = g.createLinearGradient(x - s / 2, 0, x + s / 2, 0); gr.addColorStop(0, 'rgba(80,64,40,0)'); gr.addColorStop(0.5, 'rgba(80,64,40,0.02)'); gr.addColorStop(1, 'rgba(80,64,40,0)'); g.fillStyle = gr; g.fillRect(x - s / 2, 0, s, N); }
  return tex(c);
}
// [design] the ceiling: flat white drywall with a light orange-peel spray texture, the odd taped seam, and a faint
// soft shading of age (its own map: the generic detail layer drew wood grain across it). One tile = 3 m.
let ceilTex = null;
export function ceilingTexture() {
  if (ceilTex) return ceilTex;
  const N = 512, r = rng(611), [c, g] = cv(N);
  g.fillStyle = '#f2f0ea'; g.fillRect(0, 0, N, N);
  const n = valueNoise(N, [4, 16, 64, 128], 612), id = g.getImageData(0, 0, N, N), d = id.data;
  for (let i = 0; i < N * N; i++) { const f = 0.955 + n[i] * 0.06 + (r() - 0.5) * 0.02; d[i * 4] *= f; d[i * 4 + 1] *= f; d[i * 4 + 2] *= f * 0.995; }
  g.putImageData(id, 0, 0);
  g.fillStyle = 'rgba(0,0,0,0.018)'; g.fillRect(N / 2 - 10, 0, 20, N);   // a taped seam between two boards
  return withNormal(tex(c), c, 0.8);
}
// painted/stained cabinet wood: fine vertical grain, no board seams (kitchen doors, drawers, TV unit, tables).
// Multiplied by the material colour, so keep it light; one tile = 1 m.
export function cabinetTexture(col = [214, 200, 172], seed = 13) {
  const N = 256, r = rng(seed);
  const [c, g] = cv(N);
  g.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`; g.fillRect(0, 0, N, N);
  const n = valueNoise(N, [2, 8], seed + 1), id = g.getImageData(0, 0, N, N), d = id.data;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const k = j * N + i, f = 0.95 + n[(j >> 3) * N + i] * 0.08; d[k * 4] *= f; d[k * 4 + 1] *= f; d[k * 4 + 2] *= f; }   // long soft streaks running with the grain
  g.putImageData(id, 0, 0);
  for (let k = 0; k < 220; k++) {   // thin wandering grain lines
    const x = r() * N, a = 0.04 + r() * 0.04; g.strokeStyle = `rgba(60,36,18,${a})`; g.lineWidth = 1;
    g.beginPath(); g.moveTo(x, -4); g.bezierCurveTo(x + (r() - 0.5) * 5, N / 3, x + (r() - 0.5) * 5, N * 2 / 3, x + (r() - 0.5) * 3, N + 4); g.stroke();
  }
  for (let k = 0; k < 3; k++) { const x = r() * N, y = r() * N; g.strokeStyle = 'rgba(70,40,20,0.06)'; g.lineWidth = 1; for (let q = 1; q < 5; q++) { g.beginPath(); g.ellipse(x, y, q * 1.6, q * 9, 0, 0, 7); g.stroke(); } }   // a few faint cathedral figures
  return withNormal(tex(c), c, 0.6);
}
// chain-link mesh: transparent background, galvanised wire diamonds ~6 cm across (one tile = 0.6 m, 10 diamonds).
// Use with alphaTest + DoubleSide, repeat (L/0.6, height/0.6) on a single quad (or a box for the propane cage).
let chainTex = null;
export function chainLinkTexture() {
  if (chainTex) return chainTex;
  const N = 256, P = N / 10, [c, g] = cv(N), img = g.createImageData(N, N), d = img.data, w = 1.6;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    // distance to the nearest +45 and -45 wire, in px (lines i+j = kP and i-j = kP), wraps cleanly since N/P is whole
    const a = (i + j + 0.5) % P, b = ((i - j) % P + P + 0.5) % P;
    const da = Math.min(a, P - a) / Math.SQRT2, db = Math.min(b, P - b) / Math.SQRT2, dm = Math.min(da, db);
    const cov = Math.max(0, Math.min(1, w - dm));
    const k = (j * N + i) * 4, shade = da < db ? 175 : 150, knot = Math.max(0, 1 - Math.max(da, db) / 2) * 40;   // the two strands catch light differently; brighter where they twist
    d[k] = d[k + 1] = shade + knot; d[k + 2] = shade + knot - 6; d[k + 3] = cov * 255;
  }
  g.putImageData(img, 0, 0);
  chainTex = tex(c); return chainTex;
}
// scuffed road paint: white base worn through in patches and along tyre tracks (multiply by the line colour)
export function roadPaintTexture(seed = 15) {
  const N = 256, r = rng(seed), [c, g] = cv(N), n = valueNoise(N, [4, 16, 48], seed);
  const img = g.createImageData(N, N), d = img.data;
  for (let i = 0; i < N * N; i++) {
    const v = n[i], worn = v < 0.34 ? 0.62 : v < 0.42 ? 0.62 + (v - 0.34) / 0.08 * 0.38 : 1;   // patches where the asphalt shows through
    const f = worn * (0.9 + r() * 0.1);
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255 * f; d[i * 4 + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  for (let k = 0; k < 60; k++) { g.fillStyle = `rgba(40,40,40,${0.2 + r() * 0.3})`; g.fillRect(r() * N, r() * N, 1 + r() * 3, 1 + r() * 2); }   // grit pressed into the paint
  return tex(c);
}
export function woodFloorTexture(seed = 5) {
  const N = 512, r = rng(seed);
  const [c, g] = cv(N);
  const pw = N / 8;   // 8 boards per tile
  const hh = new Float32Array(N * N).fill(1);   // relief: boards up, the seams between them sunk
  const seam = (x0, y0, w, h) => { for (let j = Math.max(0, y0 | 0); j < Math.min(N, Math.ceil(y0 + h)); j++) for (let i = Math.max(0, x0 | 0); i < Math.min(N, Math.ceil(x0 + w)); i++) hh[j * N + i] = 0; };
  for (let b = 0; b < 8; b++) {
    const off = r() * N; let y = off;   // stagger the butt joints board to board; boards wrap round the tile so it tiles cleanly
    while (y < off + N - 40) {
      const L = Math.min(120 + r() * 260, off + N - y), v = 0.88 + r() * 0.16;   // gentle board-to-board variation (not a checkerboard)
      const last = off + N - y - L < 40 ? off + N - y : L;   // no slivers: the last board fills to where the first began
      for (const yy of [y, y - N]) {   // drawn twice, so a board crossing the tile edge comes back in at the top
        const q = rng(seed * 997 + (y | 0));
        g.fillStyle = `rgb(${132 * v | 0},${92 * v | 0},${58 * v | 0})`; g.fillRect(b * pw, yy, pw, last);
        for (let k = 0; k < 14; k++) { g.strokeStyle = `rgba(60,36,18,${0.1 + q() * 0.14})`; g.lineWidth = 0.6 + q(); const x = b * pw + 2 + q() * (pw - 4); g.beginPath(); g.moveTo(x, yy); g.bezierCurveTo(x + (q() - 0.5) * 6, yy + last / 3, x + (q() - 0.5) * 6, yy + last * 0.66, x + (q() - 0.5) * 4, yy + last); g.stroke(); }
        if (q() < 0.25) { const kx = b * pw + 8 + q() * (pw - 16), ky = yy + 20 + q() * Math.max(1, last - 40); g.strokeStyle = 'rgba(70,40,20,0.18)'; g.lineWidth = 1; for (let n = 1; n < 4; n++) { g.beginPath(); g.ellipse(kx, ky, n * 1.4, n * 4, 0, 0, 7); g.stroke(); } }   // a small knot
        g.fillStyle = 'rgba(20,10,4,0.5)'; g.fillRect(b * pw, yy, pw, 1.5);
      }
      seam(b * pw, (y % N) - 1, pw, 2); if (y % N < 1) seam(b * pw, N - 1, pw, 1);
      y += last;
    }
    g.fillStyle = 'rgba(20,10,4,0.5)'; g.fillRect(b * pw, 0, 1.5, N);
    seam(b * pw, 0, 2, N);
  }
  grime(g, N, N, seed + 9, 0.12, 0);
  const grain = valueNoise(N, [8, 64], seed + 21);
  for (let i = 0; i < N * N; i++) if (hh[i] > 0) hh[i] = 1 + (grain[i] - 0.5) * 0.04;
  return withNormal(tex(c), hh, 3, N, N);
}
export function carpetTexture(col = [110, 100, 88], seed = 7) {
  const N = 256, r = rng(seed);
  const [c, g] = cv(N);
  paintNoise(g, N, [col.map(x => x * 0.8), col, col.map(x => x * 1.1)], valueNoise(N, [16, 64, 256], seed), 30, r);
  grime(g, N, N, seed + 1, 0.4, 0);
  return withNormal(tex(c), c, 1.2);
}
export function tileTexture(a = '#d8d4cc', b = '#c8c2b8', seed = 9) {
  const N = 256, r = rng(seed);
  const [c, g] = cv(N);
  g.fillStyle = '#8c877e'; g.fillRect(0, 0, N, N);
  const t = N / 4;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { const v = 0.94 + r() * 0.08; g.fillStyle = (i + j) % 2 ? a : b; g.globalAlpha = v; g.fillRect(i * t + 1.5, j * t + 1.5, t - 3, t - 3); g.globalAlpha = 1; }
  grime(g, N, N, seed + 2, 0.3, 0);
  return withNormal(tex(c), c, 2.5);
}
export function fabricTexture(col = [96, 104, 120], seed = 11) {
  const N = 128, r = rng(seed);
  const [c, g] = cv(N);
  g.fillStyle = `rgb(${col.join(',')})`; g.fillRect(0, 0, N, N);
  for (let y = 0; y < N; y += 2) { g.fillStyle = `rgba(0,0,0,${0.08 + r() * 0.05})`; g.fillRect(0, y, N, 1); }
  for (let x = 0; x < N; x += 2) { g.fillStyle = `rgba(255,255,255,${0.04 + r() * 0.03})`; g.fillRect(x, 0, 1, N); }
  grime(g, N, N, seed, 0.35, 0);
  return withNormal(tex(c), c, 1.0);
}
// [fix100] curtain cloth: soft vertical folds (lit crest / shadowed trough, ~6 per tile, tiles across), a fine weave,
// a hem band at the bottom and a little sun-fading at the top; the folds also go into the normal map
export function curtainTexture(col = [150, 60, 52], seed = 81) {
  return once('curtain' + col.join(',') + seed, () => {
    const W = isLow() ? 128 : 256, H = W * 2, r = rng(seed), [c, g] = cv(W, H);
    g.fillStyle = `rgb(${col.join(',')})`; g.fillRect(0, 0, W, H);
    const folds = 6, ph = Array.from({ length: 3 }, () => r() * 6.28);
    for (let x = 0; x < W; x++) {
      const u = x / W * 6.2832, f = Math.sin(u * folds + 0.6 * Math.sin(u * 2 + ph[0])) * 0.75 + Math.sin(u * folds * 2 + ph[1]) * 0.25;
      g.fillStyle = f > 0 ? `rgba(255,255,255,${f * 0.16})` : `rgba(0,0,0,${-f * 0.32})`; g.fillRect(x, 0, 1, H);
    }
    for (let y = 0; y < H; y += 2) { g.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.04})`; g.fillRect(0, y, W, 1); }
    for (let x = 0; x < W; x += 2) { g.fillStyle = `rgba(255,255,255,${0.03 + r() * 0.03})`; g.fillRect(x, 0, 1, H); }
    const fade = g.createLinearGradient(0, 0, 0, H * 0.4); fade.addColorStop(0, 'rgba(255,240,210,0.12)'); fade.addColorStop(1, 'rgba(255,240,210,0)'); g.fillStyle = fade; g.fillRect(0, 0, W, H * 0.4);
    g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, H - H * 0.06, W, 2); g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, H - H * 0.06 + 2, W, H * 0.06 - 2);   // hem
    grime(g, W, H, seed, 0.15, 0);
    return withNormal(tex(c), c, 1.6);
  });
}
// kitchen worktop laminate: an almost flat colour with a fine speckle (not the outdoor concrete: no cracks or streaks)
export function laminateTexture(col = [214, 206, 190], seed = 19) {
  const N = 256, r = rng(seed);
  const [c, g] = cv(N);
  paintNoise(g, N, [col.map(x => x * 0.97), col, col.map(x => Math.min(255, x * 1.03))], valueNoise(N, [4, 16, 64], seed), 3, r);
  for (let k = 0; k < 3000; k++) { const d = r() < 0.6; g.fillStyle = d ? 'rgba(60,50,40,0.06)' : 'rgba(255,255,255,0.06)'; g.fillRect(r() * N | 0, r() * N | 0, 1, 1); }
  return tex(c);
}
// a book spine (64 x 256, upright): cloth/paper colour, two gilt or black bands, a pale title label, worn edges
const BOOK_COLS = [[122, 40, 36], [38, 62, 96], [44, 78, 54], [138, 108, 52], [70, 44, 72], [150, 136, 112], [40, 40, 44], [160, 80, 42], [92, 104, 112], [116, 34, 52]];
export function bookSpineTexture(seed = 30) {
  const W = 64, H = 256, r = rng(seed * 7 + 3), [c, g] = cv(W, H);
  const base = BOOK_COLS[seed % BOOK_COLS.length].map(x => x * (0.85 + r() * 0.25));
  const avg = (base[0] + base[1] + base[2]) / 3, col = base.map(x => Math.min(255, avg + (x - avg) * 0.8) | 0);   // ~20% less saturated
  g.fillStyle = `rgb(${col.join(',')})`; g.fillRect(0, 0, W, H);
  // the rounded spine catches light in the middle, darker at both edges
  const sh = g.createLinearGradient(0, 0, W, 0); sh.addColorStop(0, 'rgba(0,0,0,0.3)'); sh.addColorStop(0.35, 'rgba(255,255,255,0.06)'); sh.addColorStop(0.6, 'rgba(255,255,255,0.03)'); sh.addColorStop(1, 'rgba(0,0,0,0.32)');
  g.fillStyle = sh; g.fillRect(0, 0, W, H);
  const gold = r() < 0.6, band = gold ? 'rgba(200,164,84,0.9)' : 'rgba(16,14,12,0.75)';
  for (const f of [0.15, 0.8]) { const y = H * f; g.fillStyle = band; g.fillRect(3, y, W - 6, 4); g.fillRect(3, y + 7, W - 6, 1.5); }
  // the title label: a pale block with a few dark "letters"
  const ly = H * 0.36, lh = H * 0.26, lx = 12, lw = W - 24;
  if (r() < 0.55) { g.fillStyle = 'rgba(232,222,196,0.88)'; g.fillRect(lx, ly, lw, lh); g.fillStyle = 'rgba(30,26,22,0.7)'; }
  else g.fillStyle = gold ? 'rgba(210,176,96,0.85)' : 'rgba(235,228,210,0.75)';
  for (let y = ly + 8; y < ly + lh - 8; y += 9) g.fillRect(W / 2 - 3 - (r() < 0.3 ? 1 : 0), y, 6, 6);
  g.fillRect(lx + 6, ly + lh + 14, lw - 12, 3);   // the author line
  grime(g, W, H, seed + 61, 0.1, 0);
  // scuffed corners
  g.fillStyle = 'rgba(255,255,255,0.08)'; g.fillRect(0, 0, W, 2); g.fillRect(0, H - 2, W, 2);
  return tex(c, { repeat: false });
}
// a dried blood pool / splatter decal (alpha)
export function bloodTexture(seed = 1) {
  const N = 256, r = rng(seed);
  const [c, g] = cv(N);
  const blob = (x, y, s, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, s); gr.addColorStop(0, `rgba(128,8,6,${a})`); gr.addColorStop(0.7, `rgba(150,14,10,${a * 0.85})`); gr.addColorStop(1, 'rgba(70,8,5,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); };
  for (let k = 0; k < 7; k++) blob(N / 2 + (r() - 0.5) * 60, N / 2 + (r() - 0.5) * 60, 20 + r() * 40, 0.9);
  for (let k = 0; k < 40; k++) { const a = r() * 6.28, d = 50 + r() * 70; blob(N / 2 + Math.cos(a) * d, N / 2 + Math.sin(a) * d, 2 + r() * 7, 0.85); }
  for (let k = 0; k < 6; k++) { const a = r() * 6.28; g.strokeStyle = 'rgba(165,18,12,0.85)'; g.lineWidth = 2 + r() * 3; g.beginPath(); g.moveTo(N / 2, N / 2); g.lineTo(N / 2 + Math.cos(a) * (60 + r() * 50), N / 2 + Math.sin(a) * (60 + r() * 50)); g.stroke(); }
  return tex(c, { repeat: false });
}
// car paint with dust and rust spots
export function carPaintTexture(col, seed = 3) {
  const N = 256, r = rng(seed);
  const [c, g] = cv(N);
  g.fillStyle = col; g.fillRect(0, 0, N, N);
  grime(g, N, N, seed, 0.35, 0);
  for (let k = 0; k < 20; k++) { g.fillStyle = `rgba(110,60,30,${r() * 0.5})`; g.beginPath(); g.arc(r() * N, N * 0.6 + r() * N * 0.4, 1 + r() * 4, 0, 7); g.fill(); }
  return tex(c);
}
export function labelTexture(lines, bg, fg, w = 256, h = 128, font = 'bold 40px Helvetica') {
  const [c, g] = cv(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  const step = h / (lines.length + 0.5), lineH = lines.length === 1 ? h * 0.8 : step * 0.95;
  lines.forEach((l, i) => fitText(g, l, w / 2, h / 2 + (i - (lines.length - 1) / 2) * step, font, w * 0.9, lineH));
  return tex(c, { repeat: false });
}
// a clump of leaves (alpha-tested): hundreds of small leaves in mixed greens, a few gone yellow
export function leafTexture(seed = 3, palette = 'oak') {
  const N = 256, r = rng(seed);
  const [c, g] = cv(N);
  g.clearRect(0, 0, N, N);
  const cols = palette === 'pine' ? [[34, 52, 30], [44, 64, 36], [28, 44, 26], [52, 70, 40]] : palette === 'hedge' ? [[42, 62, 26], [54, 76, 32], [36, 52, 22], [64, 84, 36]] : [[62, 90, 36], [78, 106, 42], [50, 76, 32], [94, 116, 48], [124, 124, 56], [104, 128, 50]];
  const n = palette === 'pine' ? 1800 : 1300;
  // leaves grow in sprays: most sit in a few dense clusters (solid cover, darker in the middle) with gaps of sky between,
  // instead of an even sprinkle that alpha-tests into salt-and-pepper stipple. Drawn wrapped so the clump meshes tile seamlessly.
  const CL = []; for (let k = 0; k < 11; k++) CL.push([r() * N, r() * N, N * (0.12 + r() * 0.08)]);
  const gauss = () => (r() + r() + r() - 1.5) / 1.5;
  for (let k = 0; k < n; k++) {
    let x, y, depth = 1;
    if (r() < 0.88) { const [cx, cy, sp] = CL[(r() * CL.length) | 0], ox = gauss(), oy = gauss(); x = cx + ox * sp * 1.6; y = cy + oy * sp * 1.6; depth = Math.min(1, Math.hypot(ox, oy)); }
    else { x = r() * N; y = r() * N; }
    x = ((x % N) + N) % N; y = ((y % N) + N) % N;
    const a = r() * 6.28, v = (0.62 + depth * 0.18) + r() * 0.4, col = cols[Math.floor(r() * cols.length)];
    const rx = 3.2 + r() * 2.5, ry = 1.6 + r() * 1.2, fill = `rgb(${col[0] * v | 0},${col[1] * v | 0},${col[2] * v | 0})`;
    for (const dx of x < 10 ? [0, N] : x > N - 10 ? [0, -N] : [0]) for (const dy of y < 10 ? [0, N] : y > N - 10 ? [0, -N] : [0]) {
      g.fillStyle = fill; g.save(); g.translate(x + dx, y + dy); g.rotate(a);
      if (palette === 'pine') g.fillRect(-0.8, -6, 1.6, 12);
      else { g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, 7); g.fill(); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(-3, -0.2, 6, 0.4); }
      g.restore();
    }
  }
  return tex(c);
}
// [design] the inside of a tree crown: an opaque sheet of shaded leaves (base colour, darker and lighter leaf shapes),
// so the core seen through the gaps reads as deeper foliage, not a smooth dark ball
export function leafCoreTexture(base) {
  const N = 128, r = rng(base[0] * 7 + base[1]), [c, g] = cv(N);
  g.fillStyle = `rgb(${base[0] * 0.8 | 0},${base[1] * 0.8 | 0},${base[2] * 0.8 | 0})`; g.fillRect(0, 0, N, N);
  for (let k = 0; k < 700; k++) { const v = 0.55 + r() * 0.75, x = r() * N, y = r() * N, a = r() * 6.28; g.fillStyle = `rgb(${Math.min(255, base[0] * v) | 0},${Math.min(255, base[1] * v) | 0},${Math.min(255, base[2] * v) | 0})`;
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) { g.save(); g.translate(x + dx, y + dy); g.rotate(a); g.beginPath(); g.ellipse(0, 0, 3 + r() * 2, 1.5 + r(), 0, 0, 7); g.fill(); g.restore(); } }
  return tex(c);
}
// spray paint on a wall: a message in a hurried hand, drips running down (alpha)
export function sprayTexture(lines, col = '#b01810', seed = 1, w = 512, h = 256) {
  const r = rng(seed); const [c, g] = cv(w, h);
  g.clearRect(0, 0, w, h);
  g.fillStyle = col; g.strokeStyle = col; g.textAlign = 'center'; g.textBaseline = 'middle';
  const fs = Math.min(h / lines.length * 0.72, w / Math.max(...lines.map(l => l.length)) * 1.45);
  g.font = `bold ${fs}px "Marker Felt", "Comic Sans MS", Impact, sans-serif`;
  { const wide = lines.reduce((a, l) => g.measureText(l).width > g.measureText(a).width ? l : a, ''); fitFont(g, wide, g.font, w * 0.92); }   // the font may be wider than the guess: never cut a word off
  lines.forEach((l, i) => {
    const y = h / 2 + (i - (lines.length - 1) / 2) * fs * 1.05;
    g.save(); g.translate(w / 2, y); g.rotate((r() - 0.5) * 0.08);
    for (let k = 0; k < 3; k++) { g.globalAlpha = 0.35 + k * 0.25; g.fillText(l, (r() - 0.5) * 3, (r() - 0.5) * 3); }
    g.restore();
  });
  // drips and overspray
  const id = g.getImageData(0, 0, w, h), d = id.data;
  for (let k = 0; k < 40; k++) { const x = (r() * w) | 0, y = (h * 0.2 + r() * h * 0.6) | 0; if (d[(y * w + x) * 4 + 3] < 120) continue; const L = 10 + r() * 50; g.globalAlpha = 0.8; g.fillRect(x, y, 2 + r() * 2, L); }
  g.globalAlpha = 0.06; for (let k = 0; k < 600; k++) { g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 2, 0, 7); g.fill(); }
  g.globalAlpha = 1;
  return tex(c, { repeat: false });
}
// the search-and-rescue X: date top, team left, hazards right, dead bottom
export function femaTexture(seed = 2) {
  const r = rng(seed); const [c, g] = cv(256);
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = '#e8501a'; g.fillStyle = '#e8501a'; g.lineWidth = 9; g.lineCap = 'round';
  g.beginPath(); g.moveTo(40, 40); g.lineTo(216, 216); g.moveTo(216, 40); g.lineTo(40, 216); g.stroke();
  g.font = 'bold 30px Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText('11/3', 128, 52); g.fillText('NG' + (1 + (r() * 9 | 0)), 60, 128); g.fillText(r() < 0.5 ? 'BIO' : 'NE', 196, 128); g.fillText(String(r() < 0.4 ? 0 : 1 + (r() * 4 | 0)), 128, 208);
  return tex(c, { repeat: false });
}
export function handprintTexture(seed = 3) {
  const r = rng(seed); const [c, g] = cv(256);
  g.clearRect(0, 0, 256, 256);
  for (let k = 0; k < 3; k++) {
    const x = 50 + r() * 150, y = 60 + r() * 120, a = (r() - 0.5) * 0.8;
    g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = `rgba(${70 + r() * 30 | 0},6,4,0.85)`;
    g.beginPath(); g.ellipse(0, 18, 20, 24, 0, 0, 7); g.fill();
    for (let f = 0; f < 4; f++) { g.beginPath(); g.ellipse(-15 + f * 10, -16 - (f === 1 || f === 2 ? 6 : 0), 4.5, 15, (f - 1.5) * 0.08, 0, 7); g.fill(); }
    g.beginPath(); g.ellipse(24, 8, 4.5, 12, -0.9, 0, 7); g.fill();
    g.fillRect(-12, 30, 4, 40 + r() * 50); g.fillRect(6, 34, 3, 30 + r() * 40);   // dragged down the wall
    g.restore();
  }
  return tex(c, { repeat: false });
}
// fallen leaves on the ground (alpha): dry browns and yellows
export function leafLitterTexture(seed = 4) {
  const r = rng(seed); const [c, g] = cv(256);
  g.clearRect(0, 0, 256, 256);
  for (let k = 0; k < 520; k++) {
    const d = Math.sqrt(r()) * 120, a = r() * 6.28, x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d;
    const col = [[120, 72, 30], [150, 100, 40], [96, 60, 30], [170, 130, 50], [80, 70, 40]][(r() * 5) | 0], v = 0.7 + r() * 0.4;
    g.fillStyle = `rgba(${col[0] * v | 0},${col[1] * v | 0},${col[2] * v | 0},${0.9 - d / 200})`;
    g.save(); g.translate(x, y); g.rotate(r() * 6.28); g.beginPath(); g.ellipse(0, 0, 4 + r() * 4, 2 + r() * 2, 0, 0, 7); g.fill(); g.restore();
  }
  return tex(c, { repeat: false });
}
// a sheet of paper / a flyer
export function paperTexture(seed = 5) {
  const r = rng(seed); const [c, g] = cv(128, 160);
  g.fillStyle = '#dcd6c6'; g.fillRect(0, 0, 128, 160);
  g.fillStyle = 'rgba(40,40,40,0.55)'; for (let y = 18; y < 150; y += 9) g.fillRect(12, y, 50 + r() * 54, 3);
  g.fillStyle = 'rgba(120,90,50,0.25)'; g.beginPath(); g.arc(r() * 128, r() * 160, 20 + r() * 20, 0, 7); g.fill();
  return tex(c, { repeat: false });
}

// a printed product label (cans wrap it round, boxes and bags show it on the front)
const BRANDS = {
  can: [['BAKED', 'BEANS', '#a8321e', '#f4e6c0'], ['TOMATO', 'SOUP', '#c81e1e', '#ffffff'], ['SWEET', 'CORN', '#e8c21a', '#1e5a1e'], ['GARDEN', 'PEAS', '#2e7a2e', '#f4f0d8'], ['CHICKEN', 'NOODLE', '#d8c890', '#a01810'], ['PEACHES', 'IN SYRUP', '#f0902a', '#5a2a0a'], ['TUNA', 'CHUNK', '#1e4a8a', '#f4f4f4'], ['CHILI', 'CON CARNE', '#5a1a10', '#f0c040']],
  box: [['CORN', 'FLAKES', '#f0c020', '#b01810'], ['OATY', "O's", '#e8d8a0', '#2050a0'], ['MAPLE', 'CRUNCH', '#8a3a10', '#f8e0a0'], ['RICE', 'POPS', '#2a7ad0', '#ffffff'], ['BRAN', 'FLAKES', '#6a4a2a', '#f0e8d0'], ['CHOCO', 'BITES', '#3a1a10', '#f0a040'], ['PANCAKE', 'MIX', '#e8e0c8', '#c03018'], ['MAC &', 'CHEESE', '#2a5ad0', '#f8d020']],
  bottle: [['COLA', 'CLASSIC', '#b8141c', '#ffffff'], ['ORANGE', 'SODA', '#f07a10', '#ffffff'], ['LEMON', 'LIME', '#2a9a3a', '#f8f060'], ['SPRING', 'WATER', '#e8f2fa', '#2060b0'], ['ICED', 'TEA', '#e8c060', '#6a2a0a'], ['VOLT', 'ENERGY', '#141414', '#9af020']],
  chips: [['POTATO', 'CHIPS', '#e8c020', '#c01818'], ['SALT &', 'VINEGAR', '#2a8ad8', '#ffffff'], ['SOUR', 'CREAM', '#2a9a4a', '#ffffff'], ['BBQ', 'RIDGES', '#8a2a1a', '#f8d040'], ['CHEESE', 'PUFFS', '#f08a20', '#ffffff']],
  jar: [['PEANUT', 'BUTTER', '#c8301e', '#f8e8b0'], ['DILL', 'PICKLES', '#2a6a2a', '#f4f0c8'], ['STRAWBERRY', 'JAM', '#8a1030', '#fbe8e8'], ['CHUNKY', 'SALSA', '#e0a020', '#8a1a10']],   // [fix100]
};
// per-brand cap colour, liquid colour and liquid opacity for the cooler bottles (same order as BRANDS.bottle)
export const BOTTLE_BRANDS = [
  { name: 'cola', cap: 0xc81c1c, liquid: 0x3a1a0a, opacity: 0.88 },
  { name: 'orange', cap: 0xf08a20, liquid: 0xe07010, opacity: 0.8 },
  { name: 'lemon-lime', cap: 0x2a8a3a, liquid: 0xd8f0a0, opacity: 0.45 },
  { name: 'water', cap: 0x2a6ac8, liquid: 0xd8e8f0, opacity: 0.5 },
  { name: 'iced tea', cap: 0xe8c040, liquid: 0x8a4a14, opacity: 0.8 },
  { name: 'energy', cap: 0x181818, liquid: 0xc8e040, opacity: 0.75 },
];
const labelCache = new Map();
// [fix100] the back of a pack: a white "Nutrition Facts" panel (rules + grey rows) and a barcode under it
function sidePanel(g, x, y, w, h, L, seed) {
  const r = rng(77 + seed), ph = h * 0.66;
  g.fillStyle = '#fbfaf4'; g.fillRect(x, y, w, ph); g.strokeStyle = '#111'; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, w - 1, ph - 1);
  g.fillStyle = '#111'; g.textAlign = 'left'; fitText(g, 'Nutrition Facts', x + 3, y + 11, 'bold 11px Helvetica', w - 6);
  g.fillRect(x + 3, y + 14, w - 6, 3);
  const rows = Math.max(3, Math.floor((ph - 22) / 6));
  for (let k = 0; k < rows; k++) { const yy = y + 21 + k * 6; g.fillStyle = 'rgba(20,20,20,0.55)'; g.fillRect(x + 3, yy, (w - 6) * (0.35 + r() * 0.3), 2); g.fillRect(x + w - 3 - (w - 6) * 0.14, yy, (w - 6) * 0.14, 2); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x + 3, yy + 3.5, w - 6, 0.6); }
  const by = y + ph + 4, bh = h - ph - 4, bw = Math.min(w, bh * 2.2);
  g.fillStyle = '#fff'; g.fillRect(x, by, bw, bh);
  g.fillStyle = '#000'; for (let bx = x + 3; bx < x + bw - 3;) { const lw = r() < 0.5 ? 1 : 2; g.fillRect(bx, by + 2, lw, bh - 7); bx += lw + 1 + (r() * 2 | 0); }
  g.font = '5px Helvetica'; g.textAlign = 'center'; g.fillText('0 12345 67890 ' + (seed % 10), x + bw / 2, by + bh - 1, bw - 4);
}
// [fix100] a product's side panel (box sides, bag backs): brand colour band on top, nutrition panel and barcode below
export function productSideTexture(kind, i) {
  const key = 'side' + kind + i; if (labelCache.has(key)) return labelCache.get(key);
  const L = BRANDS[kind][i % BRANDS[kind].length], W = 64, H = 128, [c, g] = cv(W, H);
  g.fillStyle = L[2]; g.fillRect(0, 0, W, H);
  g.fillStyle = L[3]; g.textAlign = 'center'; fitText(g, L[0] + ' ' + L[1], W / 2, 14, 'bold 10px Helvetica', W - 6);
  sidePanel(g, 4, 20, W - 8, H - 26, L, i);
  const t = tex(c); t.wrapS = t.wrapT = 1001; labelCache.set(key, t); return t;
}
export function productTexture(kind, i) {
  const key = kind + i; if (labelCache.has(key)) return labelCache.get(key);
  const L = BRANDS[kind][i % BRANDS[kind].length], W = kind === 'can' || kind === 'bottle' || kind === 'jar' ? 256 : 128, H = kind === 'bottle' ? 64 : 128;
  if (kind === 'jar') {   // [fix100] a wrap-around jar label: cream panel with the brand, a fruit/veg motif, a nutrition strip and a barcode on the back
    const [c, g] = cv(W, H);
    g.fillStyle = L[2]; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(0, 6, W, 3); g.fillRect(0, H - 9, W, 3);
    const cx = W * 0.3;
    g.fillStyle = L[3]; g.beginPath(); g.ellipse(cx, H * 0.5, W * 0.24, H * 0.36, 0, 0, 7); g.fill();
    g.strokeStyle = L[2]; g.lineWidth = 2; g.beginPath(); g.ellipse(cx, H * 0.5, W * 0.22, H * 0.33, 0, 0, 7); g.stroke();
    g.fillStyle = L[2]; g.textAlign = 'center';
    fitText(g, L[0], cx, H * 0.44, 'bold 20px Georgia', W * 0.4);
    fitText(g, L[1], cx, H * 0.66, 'bold italic 22px Georgia', W * 0.4);
    sidePanel(g, W * 0.62, 12, W * 0.34, H - 24, L, i);
    const t = tex(c); t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; labelCache.set(key, t); return t;
  }
  if (kind === 'bottle') {   // a wrap-around label band: two logos round the bottle, a stripe, small print
    const [c, g] = cv(W, H);
    g.fillStyle = L[2]; g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(255,255,255,0.22)'; g.fillRect(0, H * 0.78, W, H * 0.08); g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(0, H * 0.06, W, H * 0.05);
    g.fillStyle = L[3]; g.textAlign = 'center';
    for (let q = 0; q < 2; q++) { const cx = (q + 0.5) * W / 2; fitText(g, L[0], cx, H * 0.48, 'bold italic 22px Helvetica', W / 2 - 30); fitText(g, L[1], cx, H * 0.72, 'bold 13px Helvetica', W / 2 - 30); }
    g.font = '7px Helvetica'; g.globalAlpha = 0.6; g.fillText('500 mL  ·  NUTRITION FACTS', W * 0.5, H * 0.96); g.fillText('▮▯▮▮▯▮▯▮', W * 0.97, H * 0.5); g.globalAlpha = 1;
    const t = tex(c); t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.ClampToEdgeWrapping; labelCache.set(key, t); return t;
  }
  const [c, g] = cv(W, H);
  g.fillStyle = L[2]; g.fillRect(0, 0, W, H);
  // a band, a logo blob, the words
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, H * 0.62, W, H * 0.1);
  g.fillStyle = L[3]; g.textAlign = 'center';
  const reps = kind === 'can' ? 2 : 1;
  for (let r = 0; r < reps; r++) {
    const cx = (r + 0.5) * W / reps;
    fitText(g, L[0], cx, H * 0.34, `bold ${kind === 'can' ? 26 : 22}px Helvetica`, W / reps - 12);
    fitText(g, L[1], cx, H * 0.58, `bold ${kind === 'can' ? 30 : 24}px Helvetica`, W / reps - 12);
    g.beginPath(); g.arc(cx, H * 0.84, 9, 0, 7); g.fill();
  }
  if (kind === 'chips') { g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.ellipse(W * 0.5, H * 0.85, W * 0.3, 8, 0, 0, 7); g.fill(); }
  const t = tex(c); t.wrapS = t.wrapT = 1001; labelCache.set(key, t); return t;
}
// a corrugated-plastic yard sign: a big word, a small line under it, a border, a little weathering
export function yardSignTexture(big, small, bg = '#b21d1d', fg = '#ffffff', seed = 7) {
  const W = 256, H = 192, r = rng(seed);
  const [c, g] = cv(W, H);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  g.strokeStyle = fg; g.lineWidth = 6; g.strokeRect(10, 10, W - 20, H - 20);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  let fs = 64; g.font = `bold ${fs}px Helvetica, Arial`; while (g.measureText(big).width > W - 40 && fs > 20) { fs -= 2; g.font = `bold ${fs}px Helvetica, Arial`; }
  g.fillText(big, W / 2, H * 0.42);
  fs = 22; g.font = `bold ${fs}px Helvetica, Arial`; while (g.measureText(small).width > W - 40 && fs > 10) { fs -= 1; g.font = `bold ${fs}px Helvetica, Arial`; }
  g.fillText(small, W / 2, H * 0.72);
  for (let i = 0; i < 300; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + r() * 0.05})`; g.fillRect(r() * W, r() * H, 1 + r() * 3, 1 + r() * 3); }
  for (let x = 0; x < W; x += 4) { g.fillStyle = 'rgba(0,0,0,0.03)'; g.fillRect(x, 0, 1, H); }   // the flutes of the corrugated plastic
  return tex(c, { repeat: false });
}

// desert ground: wind-rippled pale sand with darker grit and the odd pebble (lazily made, one per page)
let _sand = null;
export function sandTexture() {
  if (_sand) return _sand;
  const N = 512, r = rng(23), [c, g] = cv(N);
  paintNoise(g, N, [[168, 140, 100], [188, 160, 116], [204, 178, 132], [218, 194, 150]], valueNoise(N, [4, 16, 64], 29), 12, r);
  for (let y = 0; y < N; y += 3) { g.strokeStyle = `rgba(120,96,64,${0.04 + r() * 0.05})`; g.lineWidth = 1; g.beginPath(); g.moveTo(0, y); for (let x = 0; x <= N; x += 16) g.lineTo(x, y + Math.sin(x * 0.05 + y * 0.31) * 2.2); g.stroke(); }
  for (let k = 0; k < 1400; k++) { const v = 90 + r() * 90 | 0; g.fillStyle = `rgba(${v},${v - 14},${v - 30},${0.3 + r() * 0.4})`; g.fillRect(r() * N, r() * N, 1 + r() * 1.5, 1 + r() * 1.5); }
  for (let k = 0; k < 120; k++) { const x = r() * N, y = r() * N, s = 1 + r() * 2.2; g.fillStyle = 'rgba(40,30,20,0.3)'; g.beginPath(); g.ellipse(x + 0.6, y + 0.8, s, s * 0.6, 0, 0, 7); g.fill(); g.fillStyle = `rgba(${150 + r() * 60 | 0},${130 + r() * 50 | 0},${100 + r() * 40 | 0},0.9)`; g.beginPath(); g.ellipse(x, y, s, s * 0.7, r() * 3, 0, 7); g.fill(); }
  return (_sand = tex(c));
}

// ================================================================ interior design pass (Maple Hollow houses, store)
// Every generator below is cached by its arguments (one texture per look, shared by every house) and is 512 px or
// smaller. Height fields go through withNormal (desktop only), so phones pay for the colour map alone.
const DCACHE = new Map();
const once = (key, fn) => { if (!DCACHE.has(key)) DCACHE.set(key, fn()); return DCACHE.get(key); };
const rgb = (c, f = 1, a = 1) => `rgba(${Math.min(255, c[0] * f) | 0},${Math.min(255, c[1] * f) | 0},${Math.min(255, c[2] * f) | 0},${a})`;
// draw flowing wood grain into a rect (vertical grain), with an optional knot pushing the lines aside
function woodGrain(g, x0, y0, w, h, col, r, { lines = 0.5, knots = 0, contrast = 1, horizontal = false } = {}) {
  g.save(); g.beginPath(); g.rect(x0, y0, w, h); g.clip();
  if (horizontal) { g.translate(x0 + w, y0); g.rotate(Math.PI / 2); [w, h] = [h, w]; x0 = 0; y0 = 0; }
  g.fillStyle = rgb(col); g.fillRect(x0, y0, w, h);
  const ks = []; for (let k = 0; k < knots; k++) ks.push([x0 + w * (0.2 + r() * 0.6), y0 + h * (0.15 + r() * 0.7), 3 + r() * 5]);
  // soft wide bands (early/late wood), then thin dark grain lines bending round the knots
  const n = Math.max(6, (w * lines) | 0);
  for (let i = 0; i < n; i++) {
    const bx = x0 + (i + r() * 0.8) / n * w, dark = r() < 0.5;
    g.strokeStyle = dark ? `rgba(70,40,18,${(0.05 + r() * 0.12) * contrast})` : `rgba(255,236,200,${(0.03 + r() * 0.05) * contrast})`;
    g.lineWidth = dark ? 0.6 + r() * 1.4 : 1 + r() * 3;
    g.beginPath();
    const ph = r() * 6, amp = 0.6 + r() * 1.6;
    for (let y = y0 - 4; y <= y0 + h + 4; y += 4) {
      let x = bx + Math.sin(y * 0.02 + ph) * amp + Math.sin(y * 0.071 + ph * 2) * amp * 0.4;
      for (const [kx, ky, kr] of ks) { const dy = (y - ky) / (kr * 3.2), dx = x - kx; const push = Math.exp(-dy * dy) * kr * 2.6 / (1 + Math.abs(dx) / (kr * 2)); x += Math.sign(dx || 1) * push; }
      y === y0 - 4 ? g.moveTo(x, y) : g.lineTo(x, y);
    }
    g.stroke();
  }
  for (const [kx, ky, kr] of ks) {   // the knot itself: a dark eye with rings round it
    const gr = g.createRadialGradient(kx, ky, 0, kx, ky, kr * 1.6); gr.addColorStop(0, `rgba(50,24,8,${0.75 * contrast})`); gr.addColorStop(0.5, `rgba(80,44,18,${0.45 * contrast})`); gr.addColorStop(1, 'rgba(80,44,18,0)');
    g.fillStyle = gr; g.beginPath(); g.ellipse(kx, ky, kr * 1.1, kr * 1.7, 0, 0, 7); g.fill();
    g.strokeStyle = `rgba(60,30,10,${0.22 * contrast})`; g.lineWidth = 0.8; for (let q = 1; q < 5; q++) { g.beginPath(); g.ellipse(kx, ky, kr * (1 + q * 0.5), kr * (1.6 + q * 1.1), 0, 0, 7); g.stroke(); }
  }
  for (let k = 0; k < w * h / 60; k++) { g.fillStyle = `rgba(40,20,8,${0.05 + r() * 0.08})`; g.fillRect(x0 + r() * w, y0 + r() * h, 1, 1 + r() * 3); }   // pores
  g.restore();
}
// solid wood with a clear grain and knots (tables, chairs, legs, the dresser, the bookshelf): one tile = 1 m
export function woodGrainTexture(col = [128, 88, 58], seed = 14) {
  return once('wood' + col + seed, () => {
    const N = 512, r = rng(seed), [c, g] = cv(N);
    woodGrain(g, 0, 0, N, N, col, r, { lines: 0.22, knots: 3, contrast: 1.2 });
    // a few board joints (a glued-up top): faint vertical seams
    for (const x of [N * 0.25, N * 0.62]) { g.fillStyle = 'rgba(40,20,8,0.18)'; g.fillRect(x | 0, 0, 1, N); }
    return withNormal(tex(c), c, 0.8);
  });
}
// a cupboard door / drawer front painted or stained, with real panel moulding:
//  style 'shaker' (frame + flat recessed panel), 'raised' (bevelled raised panel), 'louvre' (closet slats),
//  'drawer' (slab with a routed edge), 'slab'. The face is UV-mapped 0..1 (RoundedBox), so `aspect` (w/h) keeps
//  the frame the same width on wide and tall doors.
export function cabinetDoorTexture(style = 'shaker', col = [226, 214, 190], aspect = 1, painted = true, seed = 3) {
  const a = Math.round(aspect * 4) / 4;
  return once('door' + style + col + a + painted + seed, () => {
    const H = a < 0.75 ? 512 : 256, W = Math.max(64, Math.min(512, Math.round(H * a / 32) * 32)), r = rng(seed), [c, g] = cv(W, H);
    const hc = document.createElement('canvas'); hc.width = W; hc.height = H; const hg = hc.getContext('2d');   // height field (white = proud)
    const fill = (x, y, w, h) => painted ? (g.fillStyle = rgb(col), g.fillRect(x, y, w, h), (() => { for (let k = 0; k < w * h / 25; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},0.025)`; g.fillRect(x + r() * w, y + r() * h, 1 + r() * 3, 1); } })()) : woodGrain(g, x, y, w, h, col, r, { lines: 0.3, knots: r() < 0.4 ? 1 : 0, contrast: 1 });
    fill(0, 0, W, H); hg.fillStyle = '#bbb'; hg.fillRect(0, 0, W, H);
    const fr = Math.max(10, Math.min(W, H) * 0.14), e = 3;
    const bevel = (x, y, w, h, inset, light = 1) => {   // a recessed groove round a rectangle: dark top/left, light bottom/right
      g.lineWidth = inset; g.strokeStyle = `rgba(0,0,0,${0.28 * light})`; g.beginPath(); g.moveTo(x, y + h); g.lineTo(x, y); g.lineTo(x + w, y); g.stroke();
      g.strokeStyle = `rgba(255,255,255,${0.22 * light})`; g.beginPath(); g.moveTo(x + w, y); g.lineTo(x + w, y + h); g.lineTo(x, y + h); g.stroke();
      hg.lineWidth = inset; hg.strokeStyle = '#222'; hg.strokeRect(x, y, w, h);
    };
    // the routed outer edge every door has
    g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 2; g.strokeRect(1, 1, W - 2, H - 2); g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 1.5; g.strokeRect(e, e, W - 2 * e, H - 2 * e);
    if (style === 'shaker' || style === 'raised') {
      const x = fr, y = fr, w = W - 2 * fr, h = H - 2 * fr;
      if (!painted) { woodGrain(g, x, y, w, h, col.map(v => v * 0.96), r, { lines: 0.35, contrast: 0.9 }); }   // a panel of its own wood
      // the stiles run the full height: a faint joint where the rails meet them
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(fr - 1, 0, 1, fr); g.fillRect(W - fr, 0, 1, fr); g.fillRect(fr - 1, H - fr, 1, fr); g.fillRect(W - fr, H - fr, 1, fr);
      hg.fillStyle = style === 'raised' ? '#ddd' : '#555'; hg.fillRect(x, y, w, h);
      bevel(x, y, w, h, 3);
      if (style === 'raised') {   // the bevelled field: a lighter inner flat with sloped edges
        const b = Math.min(w, h) * 0.12; g.fillStyle = 'rgba(255,255,255,0.07)'; g.fillRect(x + b, y + b, w - 2 * b, h - 2 * b);
        g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 1; g.beginPath(); for (const [p, q] of [[[x, y], [x + b, y + b]], [[x + w, y], [x + w - b, y + b]], [[x, y + h], [x + b, y + h - b]], [[x + w, y + h], [x + w - b, y + h - b]]]) { g.moveTo(...p); g.lineTo(...q); } g.stroke();
        g.strokeStyle = 'rgba(0,0,0,0.15)'; g.strokeRect(x + b, y + b, w - 2 * b, h - 2 * b);
        hg.fillStyle = '#fff'; hg.fillRect(x + b, y + b, w - 2 * b, h - 2 * b); hg.strokeStyle = '#999'; hg.lineWidth = b * 0.8; hg.strokeRect(x + b * 0.45, y + b * 0.45, w - b * 0.9, h - b * 0.9);
      } else { g.fillStyle = 'rgba(0,0,0,0.05)'; g.fillRect(x, y, w, h); }
    } else if (style === 'louvre') {   // a closet door: stiles and rails framing two banks of slanted slats
      const x = fr * 0.9, w = W - 2 * fr * 0.9, mid = H * 0.5, banks = [[fr, mid - fr * 0.4], [mid + fr * 0.4, H - fr]];
      for (const [ya, yb] of banks) {
        g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x, ya, w, yb - ya); hg.fillStyle = '#333'; hg.fillRect(x, ya, w, yb - ya);
        const sp = Math.max(7, H / 46);
        for (let y = ya + 1; y < yb - sp * 0.4; y += sp) {
          const gr = g.createLinearGradient(0, y, 0, y + sp * 0.85); gr.addColorStop(0, rgb(col, 1.08)); gr.addColorStop(0.75, rgb(col, 0.92)); gr.addColorStop(1, rgb(col, 0.6));
          g.fillStyle = gr; g.fillRect(x, y, w, sp * 0.85); const hgr = hg.createLinearGradient(0, y, 0, y + sp * 0.85); hgr.addColorStop(0, '#fff'); hgr.addColorStop(1, '#777'); hg.fillStyle = hgr; hg.fillRect(x, y, w, sp * 0.85);
        }
        bevel(x, ya, w, yb - ya, 2, 0.8);
      }
    } else if (style === 'drawer') {   // a slab drawer front: a routed groove a little in from the edge
      const m = Math.min(W, H) * 0.12; bevel(m, m, W - 2 * m, H - 2 * m, 2, 0.9);
    }
    // wear: the painted edges rub through a touch near where hands go; a bit of grime at the bottom
    if (painted) for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(150,120,90,${0.04 + r() * 0.05})`; g.fillRect(r() < 0.5 ? r() * 4 : W - r() * 4, r() * H, 1, 2 + r() * 6); }
    const gb = g.createLinearGradient(0, H * 0.8, 0, H); gb.addColorStop(0, 'rgba(60,50,40,0)'); gb.addColorStop(1, 'rgba(60,50,40,0.1)'); g.fillStyle = gb; g.fillRect(0, H * 0.8, W, H * 0.2);
    const t = tex(c, { repeat: false }); if (!isLow()) t.userData.normal = normalFromHeight(hc, 2.2); return t;
  });
}
// a stone/composite worktop: 'granite' (salt-and-pepper speckle), 'butcher' (end-joined maple strips), 'laminate'
// (a speckled formica with a faint pattern), 'marble' (white with grey veins). One tile = 1.5 m.
export function counterTexture(kind = 'granite', seed = 21) {
  return once('ctr' + kind + seed, () => {
    const N = 512, r = rng(seed), [c, g] = cv(N);
    if (kind === 'granite') {
      paintNoise(g, N, [[54, 52, 50], [92, 88, 84], [70, 66, 62], [120, 112, 104]], valueNoise(N, [8, 32, 128], seed), 26, r);
      for (let k = 0; k < 9000; k++) { const s = r(), v = s < 0.45 ? 20 + r() * 30 : s < 0.8 ? 170 + r() * 70 : 0; g.fillStyle = s < 0.8 ? `rgba(${v},${v},${v - 4},${0.5 + r() * 0.5})` : `rgba(${140 + r() * 60 | 0},${70 + r() * 30 | 0},${50 + r() * 20 | 0},0.7)`; g.beginPath(); g.ellipse(r() * N, r() * N, 0.6 + r() * 2.4, 0.5 + r() * 1.6, r() * 3, 0, 7); g.fill(); }
      for (let k = 0; k < 600; k++) { g.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.4})`; g.fillRect(r() * N, r() * N, 1, 1); }   // mica glints
    } else if (kind === 'butcher') {
      const sw = N / 12;
      for (let i = 0; i < 12; i++) { let y = -r() * 200; while (y < N) { const L = 120 + r() * 260, v = 0.86 + r() * 0.26; woodGrain(g, i * sw, y, sw, L, [196 * v, 150 * v, 98 * v], r, { lines: 0.25, contrast: 0.9, knots: 0 }); g.fillStyle = 'rgba(60,30,10,0.35)'; g.fillRect(i * sw, y, sw, 1.5); y += L; } g.fillStyle = 'rgba(60,30,10,0.3)'; g.fillRect(i * sw, 0, 1.2, N); }
      for (let k = 0; k < 30; k++) { g.strokeStyle = `rgba(60,36,20,${0.08 + r() * 0.1})`; g.lineWidth = 0.6; const x = r() * N, y = r() * N, a = r() * 3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 30, y + Math.sin(a) * 30); g.stroke(); }   // knife marks
    } else if (kind === 'marble') {
      paintNoise(g, N, [[226, 224, 220], [238, 236, 232], [246, 245, 242]], valueNoise(N, [4, 16], seed), 4, r);
      for (let k = 0; k < 30; k++) { g.strokeStyle = `rgba(110,110,116,${0.12 + r() * 0.25})`; g.lineWidth = 0.6 + r() * 2.2; let x = r() * N, y = r() * N, a = r() * 6; g.beginPath(); g.moveTo(x, y); for (let s = 0; s < 40; s++) { a += (r() - 0.5) * 0.6; x += Math.cos(a) * 9; y += Math.sin(a) * 9; g.lineTo(x, y); } g.stroke(); }
    } else {   // laminate: a warm speckled formica
      paintNoise(g, N, [[208, 200, 184], [218, 210, 194], [226, 220, 204]], valueNoise(N, [4, 16, 64], seed), 5, r);
      for (let k = 0; k < 7000; k++) { const d = r(); g.fillStyle = d < 0.5 ? 'rgba(90,70,50,0.22)' : d < 0.8 ? 'rgba(150,120,90,0.18)' : 'rgba(255,255,255,0.35)'; g.fillRect(r() * N, r() * N, 1 + r(), 1 + r()); }
    }
    return withNormal(tex(c), c, kind === 'butcher' ? 0.8 : 0.35);
  });
}
// brushed stainless: fine horizontal streaks over a soft cloudy sheen (fridges, the stove, the store's coolers)
export function brushedSteelTexture(seed = 31, vertical = false) {
  return once('steel' + seed + vertical, () => {
    const N = 256, r = rng(seed), [c, g] = cv(N);
    paintNoise(g, N, [[176, 178, 180], [196, 198, 200], [214, 216, 218]], valueNoise(N, [2, 6], seed), 0, r);
    for (let k = 0; k < 1400; k++) { const y = r() * N, v = r() < 0.5 ? 165 + r() * 25 : 218 + r() * 25; g.fillStyle = `rgba(${v},${v},${v + 3},${0.06 + r() * 0.1})`; g.fillRect(r() * N - 40, y, 30 + r() * 220, r() < 0.8 ? 0.6 : 1.2); }
    for (let k = 0; k < 6; k++) { g.fillStyle = 'rgba(120,120,124,0.06)'; g.beginPath(); g.ellipse(r() * N, r() * N, 6 + r() * 10, 4 + r() * 8, 0, 0, 7); g.fill(); }   // a fingerprint smudge or two
    if (vertical) { const [c2, g2] = cv(N); g2.translate(N, 0); g2.rotate(Math.PI / 2); g2.drawImage(c, 0, 0); return tex(c2); }
    return tex(c);
  });
}
// a fridge door (UV 0..1 on the door's face): brushed steel, the freezer split, a badge, an ice dispenser recess
export function fridgeDoorTexture() {
  return once('fridgeDoor', () => {
    const W = 256, H = 512, r = rng(37), [c, g] = cv(W, H);
    g.drawImage(brushedSteelTexture(31).image, 0, 0, W, H / 2); g.drawImage(brushedSteelTexture(31).image, 0, H / 2, W, H / 2);
    const gy = H * 0.36;   // the split between the freezer (top) and the fridge (below)
    g.fillStyle = 'rgba(20,20,22,0.9)'; g.fillRect(0, gy - 2, W, 5); g.fillStyle = 'rgba(255,255,255,0.4)'; g.fillRect(0, gy + 3, W, 1);
    // the dispenser: a dark recess with a paddle, a little display over it
    const dx = W * 0.3, dw = W * 0.4, dy = gy + 26, dh = 110;
    g.fillStyle = '#2a2c30'; g.fillRect(dx, dy, dw, dh); g.fillStyle = '#16181a'; g.fillRect(dx + 8, dy + 30, dw - 16, dh - 40);
    g.fillStyle = '#4a4e54'; g.fillRect(dx + dw / 2 - 10, dy + 34, 20, 40);
    g.fillStyle = '#0e2a3a'; g.fillRect(dx + 10, dy + 6, dw - 20, 16); g.fillStyle = '#6ad0ff'; g.font = 'bold 11px Helvetica'; g.textAlign = 'center'; g.fillText('37°F   ICE', dx + dw / 2, dy + 18);
    g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 1; g.strokeRect(dx + 0.5, dy + 0.5, dw - 1, dh - 1);
    g.fillStyle = 'rgba(40,40,44,0.75)'; g.font = 'bold 14px Helvetica'; g.fillText('FROSTLINE', W / 2, gy - 18);
    // edge shading (rounded door edges), a soft reflection band
    const ed = g.createLinearGradient(0, 0, W, 0); ed.addColorStop(0, 'rgba(0,0,0,0.25)'); ed.addColorStop(0.06, 'rgba(0,0,0,0)'); ed.addColorStop(0.94, 'rgba(0,0,0,0)'); ed.addColorStop(1, 'rgba(0,0,0,0.25)'); g.fillStyle = ed; g.fillRect(0, 0, W, H);
    const rf = g.createLinearGradient(0, 0, W, H * 0.4); rf.addColorStop(0.3, 'rgba(255,255,255,0)'); rf.addColorStop(0.45, 'rgba(255,255,255,0.12)'); rf.addColorStop(0.6, 'rgba(255,255,255,0)'); g.fillStyle = rf; g.fillRect(0, 0, W, H);
    return tex(c, { repeat: false });
  });
}
// the appliance faces in one atlas (one material for all of them):
//   [0, 0.5]x[0.5, 1]  microwave front     [0.5, 1]x[0.5, 1]  oven door window
//   [0, 0.5]x[0.25, 0.5] stove backguard    [0.5, 1]x[0, 0.5]  a TV screen (dark glass with a sheen)
//   [0, 0.5]x[0, 0.25]  dishwasher control strip
export const APPL_UV = { micro: [0, 0.5, 0.5, 1], oven: [0.5, 0.5, 1, 1], panel: [0, 0.25, 0.5, 0.5], tv: [0.5, 0, 1, 0.5], dish: [0, 0, 0.5, 0.25] };
export function applianceAtlas() {
  return once('applAtlas', () => {
    const W = 1024, H = 512, r = rng(41), [c, g] = cv(W, H);
    const steel = brushedSteelTexture(31).image;
    // microwave (0,0)-(512,256): a glass door with the perforated screen, a handle edge, the keypad and clock
    g.fillStyle = '#d8dadc'; g.drawImage(steel, 0, 0, 512, 256);
    g.fillStyle = '#121416'; g.fillRect(14, 16, 340, 224);
    g.fillStyle = '#1e2226'; g.fillRect(34, 34, 300, 188);
    g.fillStyle = 'rgba(80,90,96,0.5)'; for (let y = 38; y < 220; y += 5) for (let x = 38; x < 332; x += 5) g.fillRect(x, y, 2, 2);   // the mesh in the glass
    const sh = g.createLinearGradient(14, 16, 300, 240); sh.addColorStop(0, 'rgba(255,255,255,0.12)'); sh.addColorStop(0.35, 'rgba(255,255,255,0.02)'); sh.addColorStop(0.5, 'rgba(255,255,255,0.1)'); sh.addColorStop(0.55, 'rgba(255,255,255,0)'); g.fillStyle = sh; g.fillRect(14, 16, 340, 224);
    g.fillStyle = '#9a9ea2'; g.fillRect(354, 16, 10, 224);   // the door edge / pull
    g.fillStyle = '#1a1c1e'; g.fillRect(378, 20, 120, 216);   // control panel
    g.fillStyle = '#082a12'; g.fillRect(388, 30, 100, 34); g.fillStyle = '#5aff8a'; g.font = 'bold 26px Courier New, monospace'; g.textAlign = 'center'; g.fillText('12:00', 438, 57);
    const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '+30', '0', 'STOP'];
    g.font = 'bold 12px Helvetica';
    keys.forEach((k, i) => { const x = 392 + (i % 3) * 32, y = 78 + Math.floor(i / 3) * 30; g.fillStyle = '#34383c'; g.fillRect(x, y, 28, 24); g.fillStyle = '#d8dcdf'; g.fillText(k, x + 14, y + 16); });
    g.fillStyle = '#2a7a3a'; g.fillRect(392, 200, 92, 26); g.fillStyle = '#fff'; g.font = 'bold 14px Helvetica'; g.fillText('START', 438, 218);
    // oven door window (512,0)-(1024,256): a steel frame, a dark glass window with the rack inside, a reflection
    g.drawImage(steel, 512, 0, 512, 256);
    g.fillStyle = '#0c0d0e'; g.fillRect(560, 40, 416, 176); g.fillStyle = '#1a1612'; g.fillRect(572, 52, 392, 152);
    g.strokeStyle = 'rgba(120,110,100,0.35)'; g.lineWidth = 2; for (let x = 580; x < 960; x += 14) { g.beginPath(); g.moveTo(x, 140); g.lineTo(x + 6, 190); g.stroke(); } g.beginPath(); g.moveTo(572, 140); g.lineTo(964, 140); g.stroke();
    const ov = g.createLinearGradient(560, 40, 900, 216); ov.addColorStop(0, 'rgba(255,255,255,0.14)'); ov.addColorStop(0.3, 'rgba(255,255,255,0.03)'); ov.addColorStop(0.42, 'rgba(255,255,255,0.12)'); ov.addColorStop(0.48, 'rgba(255,255,255,0)'); g.fillStyle = ov; g.fillRect(560, 40, 416, 176);
    g.strokeStyle = 'rgba(0,0,0,0.5)'; g.lineWidth = 3; g.strokeRect(560, 40, 416, 176);
    // stove backguard (0,256)-(512,384): knob dials printed round where the knobs sit, a clock in the middle
    g.drawImage(steel, 0, 256, 512, 128); g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(0, 256, 512, 128);
    g.fillStyle = '#0a0a0a'; g.fillRect(196, 286, 120, 50); g.fillStyle = '#ff6a2a'; g.font = 'bold 30px Courier New, monospace'; g.fillText('10:30', 256, 322);
    g.fillStyle = '#2a2c2e'; g.font = 'bold 10px Helvetica';
    for (const kx of [56, 132, 380, 456]) { g.strokeStyle = 'rgba(30,30,30,0.6)'; g.lineWidth = 2; g.beginPath(); g.arc(kx, 322, 30, Math.PI * 0.75, Math.PI * 2.25); g.stroke(); for (const [a, t] of [[0.75, 'OFF'], [1.25, 'LO'], [1.75, 'MED'], [2.2, 'HI']]) g.fillText(t, kx + Math.cos(a * Math.PI) * 42, 326 + Math.sin(a * Math.PI) * 42); }
    // TV screen (512,256)-(1024,512): dark glass, a faint diagonal sheen and the odd dust speck
    const tv = g.createLinearGradient(512, 256, 1024, 512); tv.addColorStop(0, '#16181c'); tv.addColorStop(0.4, '#0a0b0d'); tv.addColorStop(0.62, '#1c1f24'); tv.addColorStop(0.66, '#0a0b0d'); tv.addColorStop(1, '#060708'); g.fillStyle = tv; g.fillRect(512, 256, 512, 256);
    for (let k = 0; k < 120; k++) { g.fillStyle = `rgba(255,255,255,${0.03 + r() * 0.05})`; g.fillRect(512 + r() * 512, 256 + r() * 256, 1, 1); }
    g.fillStyle = 'rgba(200,210,220,0.35)'; g.font = 'bold 14px Helvetica'; g.fillText('VISTA', 768, 504);
    // dishwasher control strip (0,384)-(512,512)
    g.drawImage(steel, 0, 384, 512, 128); g.fillStyle = '#1c1e20'; g.fillRect(30, 410, 300, 30);
    g.fillStyle = '#5ad0ff'; g.font = 'bold 13px Helvetica'; ['NORMAL', 'HEAVY', 'QUICK', 'RINSE'].forEach((t, i) => g.fillText(t, 70 + i * 74, 430));
    g.fillStyle = '#3a3e42'; g.fillRect(360, 412, 120, 26); g.fillStyle = '#fff'; g.fillText('START', 420, 430);
    g.fillStyle = '#5a5e62'; g.fillRect(30, 470, 452, 14);   // the handle recess
    return tex(c, { repeat: false });
  });
}
// tiles on a wall: 'subway' (7.5 x 15 cm bevelled, running bond), 'square' (10 cm), bathroom 'mosaic' accent band.
// One tile of texture = 0.6 m.
export function wallTileTexture(kind = 'subway', col = [236, 236, 230], seed = 51) {
  return once('wt' + kind + col + seed, () => {
    const N = 256, r = rng(seed), [c, g] = cv(N), hh = new Float32Array(N * N);
    g.fillStyle = '#b8b4aa'; g.fillRect(0, 0, N, N);   // grout
    const rows = kind === 'subway' ? 8 : 6, cols = kind === 'subway' ? 4 : 6, th = N / rows, tw = N / cols, gw = 2;
    for (let j = 0; j < rows; j++) for (let i = -1; i <= cols; i++) {
      const x = i * tw + (kind === 'subway' && j % 2 ? tw / 2 : 0), y = j * th, v = 0.95 + r() * 0.07;
      const x0 = x + gw / 2, y0 = y + gw / 2, w = tw - gw, h = th - gw;
      const gr = g.createLinearGradient(0, y0, 0, y0 + h); gr.addColorStop(0, rgb(col, v * 1.04)); gr.addColorStop(0.5, rgb(col, v)); gr.addColorStop(1, rgb(col, v * 0.93));
      g.fillStyle = gr; g.fillRect(x0, y0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x0, y0, w, 1.2); g.fillRect(x0, y0, 1.2, h);   // the bevel catching light
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x0, y0 + h - 1.2, w, 1.2); g.fillRect(x0 + w - 1.2, y0, 1.2, h);
      for (let yy = Math.max(0, y0 | 0); yy < Math.min(N, y0 + h); yy++) for (let xx = Math.max(0, x0 | 0); xx < Math.min(N, x0 + w); xx++) { const ex = Math.min(xx - x0, x0 + w - xx, yy - y0, y0 + h - yy); hh[yy * N + xx] = Math.min(1, ex / 3); }
    }
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(255,255,255,${0.05 + r() * 0.08})`; g.beginPath(); g.ellipse(r() * N, r() * N, 2 + r() * 6, 1 + r() * 2, r(), 0, 7); g.fill(); }   // glaze highlights
    return withNormal(tex(c), hh, 2.5, N, N);
  });
}
// upholstery: a real woven cloth (a twill or a chunky basket weave), clean, with a little pile variation.
// UV 0..1 over each cushion face, so the weave is drawn fine.
export function upholsteryTexture(col = [96, 104, 120], seed = 11) {
  return once('uph' + col + seed, () => {
    const N = 256, r = rng(seed), [c, g] = cv(N);
    paintNoise(g, N, [col.map(x => x * 0.9), col, col.map(x => Math.min(255, x * 1.08))], valueNoise(N, [4, 16], seed), 10, r);
    const basket = seed % 2 === 0, img = g.getImageData(0, 0, N, N), d = img.data;
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      let f;
      if (basket) { const ci = (i >> 2) & 1, cj = (j >> 2) & 1, warp = ci ^ cj, u = warp ? (i & 3) / 3 : (j & 3) / 3; f = 0.86 + Math.sin(u * Math.PI) * 0.2 + (warp ? 0.03 : -0.03); }
      else { const t = ((i + j) % 6) / 6, u = (i % 3) / 2; f = 0.88 + Math.sin(t * Math.PI) * 0.12 + (u - 0.5) * 0.04; }   // twill: diagonal ribs
      const k = (j * N + i) * 4; d[k] *= f; d[k + 1] *= f; d[k + 2] *= f;
    }
    g.putImageData(img, 0, 0);
    for (let k = 0; k < 500; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},0.04)`; g.fillRect(r() * N, r() * N, 1 + r() * 3, 1); }   // slubs
    return withNormal(tex(c), c, 1.4);
  });
}
// bedding: 'mattress' (white damask with diamond quilting and tufts), 'pillow' (cotton with a flanged seam),
// 'quilt0..2' (a patchwork / a plaid / a striped duvet), 'knit' (a cable-knit throw)
export function beddingTexture(kind = 'mattress', seed = 61) {
  return once('bed' + kind + seed, () => {
    const N = 256, r = rng(seed), [c, g] = cv(N);
    if (kind === 'mattress') {
      g.fillStyle = '#ece8e0'; g.fillRect(0, 0, N, N);
      for (let k = 0; k < 400; k++) { g.fillStyle = 'rgba(200,192,176,0.25)'; g.beginPath(); g.arc(r() * N, r() * N, 2 + r() * 4, 0, 7); g.fill(); }   // a faint damask
      const s = N / 6;
      for (let q = -6; q <= 12; q++) { for (const sg of [1, -1]) { g.strokeStyle = 'rgba(120,110,96,0.45)'; g.lineWidth = 1.4; g.setLineDash([3, 2]); g.beginPath(); g.moveTo(q * s, sg > 0 ? 0 : N); g.lineTo(q * s + N, sg > 0 ? N : 0); g.stroke(); } }
      g.setLineDash([]);
      for (let j = 0; j <= 6; j++) for (let i = 0; i <= 6; i++) { const x = i * s + (j % 2 ? s / 2 : 0), y = j * s / 1 - s / 2 + s / 2; const gr = g.createRadialGradient(x, y, 0, x, y, 9); gr.addColorStop(0, 'rgba(90,80,70,0.45)'); gr.addColorStop(1, 'rgba(90,80,70,0)'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); }
      return withNormal(tex(c), c, 1.6);
    }
    if (kind === 'pillow') {
      g.fillStyle = '#f2efe8'; g.fillRect(0, 0, N, N);
      for (let k = 0; k < 18; k++) { const y = r() * N; g.strokeStyle = 'rgba(160,150,140,0.12)'; g.lineWidth = 2 + r() * 4; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(N / 3, y + (r() - 0.5) * 40, N * 2 / 3, y + (r() - 0.5) * 40, N, y + (r() - 0.5) * 20); g.stroke(); }   // creases
      g.strokeStyle = 'rgba(150,140,128,0.5)'; g.lineWidth = 1.2; g.setLineDash([4, 3]); g.strokeRect(18, 18, N - 36, N - 36); g.setLineDash([]);
      return withNormal(tex(c), c, 1.0);
    }
    if (kind === 'knit') {
      g.fillStyle = '#3e5a64'; g.fillRect(0, 0, N, N);   // a chunky knit in deep teal: rows of little V stitches, purl ridges between the columns
      for (let x = 0; x < N; x += 16) for (let y = 0; y < N; y += 12) for (const sd of [-1, 1]) {
        const gr = g.createLinearGradient(0, y, 0, y + 12); gr.addColorStop(0, 'rgba(190,220,226,0.55)'); gr.addColorStop(1, 'rgba(120,160,170,0.25)');
        g.fillStyle = gr; g.beginPath(); g.ellipse(x + 8 + sd * 3.6, y + 6, 3.2, 6.2, -sd * 0.6, 0, 7); g.fill(); g.strokeStyle = 'rgba(10,24,30,0.5)'; g.lineWidth = 1; g.stroke();
      }
      for (let x = 0; x < N; x += 16) { g.fillStyle = 'rgba(8,20,26,0.5)'; g.fillRect(x, 0, 1.5, N); }
      return withNormal(tex(c), c, 2);
    }
    const v = +kind.slice(5) || 0;
    if (v === 0) {   // patchwork: squares of small florals and ginghams, stitched
      const P = [['#8a3a3a', '#e8d8c0'], ['#3a5a7a', '#e8e4d8'], ['#6a7a4a', '#f0e8d0'], ['#c8a050', '#f4ecd8'], ['#7a4a6a', '#f0e0e8'], ['#e8e0d0', '#9a6a4a']];
      const s = N / 4;
      for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
        const [a, b] = P[Math.floor(r() * P.length)], x = i * s, y = j * s; g.fillStyle = a; g.fillRect(x, y, s, s);
        if (r() < 0.5) { g.fillStyle = b; g.globalAlpha = 0.45; for (let q = 0; q < s; q += 8) { g.fillRect(x + q, y, 4, s); g.fillRect(x, y + q, s, 4); } g.globalAlpha = 1; }
        else { g.fillStyle = b; for (let q = 0; q < 14; q++) { const fx = x + 6 + r() * (s - 12), fy = y + 6 + r() * (s - 12); for (let p = 0; p < 5; p++) { g.beginPath(); g.arc(fx + Math.cos(p * 1.26) * 2.5, fy + Math.sin(p * 1.26) * 2.5, 1.8, 0, 7); g.fill(); } } }
        g.strokeStyle = 'rgba(255,250,235,0.6)'; g.setLineDash([3, 2]); g.lineWidth = 1; g.strokeRect(x + 3, y + 3, s - 6, s - 6); g.setLineDash([]);
      }
    } else if (v === 1) {   // a tartan plaid
      g.fillStyle = '#2a3a5a'; g.fillRect(0, 0, N, N);
      for (const [o, w, col] of [[0, 40, 'rgba(30,80,50,0.7)'], [64, 12, 'rgba(160,30,30,0.75)'], [128, 40, 'rgba(30,80,50,0.7)'], [192, 12, 'rgba(230,200,90,0.6)'], [100, 4, 'rgba(255,255,255,0.4)']]) { g.fillStyle = col; g.fillRect(o, 0, w, N); g.fillRect(0, o, N, w); }
      for (let y = 0; y < N; y += 2) { g.fillStyle = 'rgba(0,0,0,0.06)'; g.fillRect(0, y, N, 1); }
    } else {   // a soft striped duvet cover with a top band
      g.fillStyle = '#e4e0d6'; g.fillRect(0, 0, N, N);
      for (let x = 0; x < N; x += 32) { g.fillStyle = 'rgba(90,120,150,0.55)'; g.fillRect(x + 4, 0, 10, N); g.fillStyle = 'rgba(90,120,150,0.25)'; g.fillRect(x + 18, 0, 3, N); }
    }
    for (let k = 0; k < 12; k++) { const y = r() * N; g.strokeStyle = 'rgba(0,0,0,0.06)'; g.lineWidth = 3 + r() * 6; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(N / 3, y + (r() - 0.5) * 50, N * 2 / 3, y + (r() - 0.5) * 50, N, y); g.stroke(); }   // soft folds
    return withNormal(tex(c), c, 1.2);
  });
}
// a rug, the whole design on one texture (UV 0..1): 'persian' (borders, a medallion, a field of motifs), 'modern'
// (bold geometric blocks), 'bath' (a soft looped bath mat), 'runner' (a striped kilim)
export function rugTexture(kind = 'persian', seed = 71) {
  return once('rug' + kind + seed, () => {
    const W = 512, H = kind === 'bath' ? 256 : 512, r = rng(seed), [c, g] = cv(W, H);
    const pile = () => { const id = g.getImageData(0, 0, W, H), d = id.data; for (let i = 0; i < W * H; i++) { const f = 0.88 + r() * 0.2; d[i * 4] *= f; d[i * 4 + 1] *= f; d[i * 4 + 2] *= f; } g.putImageData(id, 0, 0); };
    if (kind === 'persian') {
      const red = '#7a1e1a', navy = '#1e2a4a', cream = '#e8d8b0', gold = '#c08a3a';
      g.fillStyle = red; g.fillRect(0, 0, W, H);
      const band = (m, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.strokeRect(m + w / 2, m + w / 2, W - 2 * m - w, H - 2 * m - w); };
      band(6, 26, navy); band(10, 3, gold); band(28, 3, gold);
      for (let k = 0; k < 24; k++) for (const [x, y] of [[20 + k * 20, 19], [20 + k * 20, H - 19], [19, 20 + k * 20], [W - 19, 20 + k * 20]]) { g.fillStyle = cream; g.beginPath(); g.moveTo(x, y - 5); g.lineTo(x + 5, y); g.lineTo(x, y + 5); g.lineTo(x - 5, y); g.fill(); g.fillStyle = red; g.fillRect(x - 1.5, y - 1.5, 3, 3); }
      band(40, 6, cream); band(52, 3, navy);
      g.save(); g.translate(W / 2, H / 2);   // the medallion
      for (const [s, col] of [[150, navy], [128, gold], [112, cream], [90, red], [60, navy], [36, gold], [18, cream]]) { g.fillStyle = col; g.beginPath(); for (let a = 0; a < 16; a++) { const rr = a % 2 ? s : s * 0.78, an = a / 16 * Math.PI * 2; a ? g.lineTo(Math.cos(an) * rr, Math.sin(an) * rr * 0.8) : g.moveTo(rr, 0); } g.closePath(); g.fill(); }
      g.restore();
      // a trellis of small lozenges over the red field (not under the medallion), then quarter-medallions in the corners
      g.strokeStyle = 'rgba(232,216,176,0.22)'; g.lineWidth = 1.5; for (let q = -H; q < W + H; q += 36) { g.beginPath(); g.moveTo(q, 58); g.lineTo(q + H, 58 + H); g.stroke(); g.beginPath(); g.moveTo(q, H - 58); g.lineTo(q + H, -58); g.stroke(); }
      for (const [x, y] of [[58, 58], [W - 58, 58], [58, H - 58], [W - 58, H - 58]]) for (const [s, col] of [[70, navy], [54, gold], [40, cream], [24, red]]) { g.fillStyle = col; g.beginPath(); g.arc(x, y, s, 0, 7); g.fill(); }
      g.save(); g.translate(W / 2, H / 2); for (const [s, col] of [[150, navy], [128, gold], [112, cream], [90, red], [60, navy], [36, gold], [18, cream]]) { g.fillStyle = col; g.beginPath(); for (let a = 0; a < 16; a++) { const rr = a % 2 ? s : s * 0.78, an = a / 16 * Math.PI * 2; a ? g.lineTo(Math.cos(an) * rr, Math.sin(an) * rr * 0.8) : g.moveTo(rr, 0); } g.closePath(); g.fill(); } g.restore();
      band(6, 26, navy); band(10, 3, gold); band(28, 3, gold); band(40, 6, cream);
      for (let k = 0; k < 60; k++) { const x = 70 + r() * (W - 140), y = 70 + r() * (H - 140); if (Math.hypot(x - W / 2, (y - H / 2) / 0.8) < 165) continue; g.fillStyle = r() < 0.5 ? gold : cream; g.globalAlpha = 0.7; g.beginPath(); for (let p = 0; p < 4; p++) { g.ellipse(x + Math.cos(p * 1.57) * 5, y + Math.sin(p * 1.57) * 5, 4, 2, p * 1.57, 0, 7); } g.fill(); g.globalAlpha = 1; }
      for (let x = 0; x < W; x += 5) { g.fillStyle = '#efe6d0'; g.fillRect(x, 0, 2, 4); g.fillRect(x, H - 4, 2, 4); }   // fringe
    } else if (kind === 'modern') {
      g.fillStyle = '#d8d0c0'; g.fillRect(0, 0, W, H);
      const cols = ['#2a4a6a', '#c8823a', '#5a6a5a', '#e8e0d0', '#8a3a2a'];
      for (let k = 0; k < 9; k++) { g.fillStyle = cols[k % cols.length]; g.globalAlpha = 0.85; const x = r() * W, y = r() * H, w = 60 + r() * 200, h = 40 + r() * 160; g.fillRect(x - w / 2, y - h / 2, w, h); }
      g.globalAlpha = 1; g.strokeStyle = '#2a2a2a'; g.lineWidth = 3; for (let k = 0; k < 6; k++) { g.beginPath(); g.moveTo(r() * W, 0); g.lineTo(r() * W, H); g.stroke(); }
      g.strokeStyle = '#3a3a3a'; g.lineWidth = 16; g.strokeRect(8, 8, W - 16, H - 16);
    } else if (kind === 'runner') {
      g.fillStyle = '#a84a2a'; g.fillRect(0, 0, W, H);
      for (let y = 0; y < H; y += 32) { g.fillStyle = ['#e8d8b0', '#2a3a5a', '#d8a040', '#5a2a1a'][(y / 32) % 4]; g.fillRect(0, y, W, 10); for (let x = 0; x < W; x += 24) { g.beginPath(); g.moveTo(x, y + 10); g.lineTo(x + 12, y + 24); g.lineTo(x + 24, y + 10); g.fill(); } }
    } else {   // bath mat: soft loops, a darker border
      g.fillStyle = '#7a9ab0'; g.fillRect(0, 0, W, H);
      for (let k = 0; k < 9000; k++) { g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '20,40,60'},0.12)`; g.beginPath(); g.arc(r() * W, r() * H, 1.5 + r() * 2, 0, 7); g.fill(); }
      g.strokeStyle = 'rgba(30,50,70,0.5)'; g.lineWidth = 14; g.strokeRect(14, 14, W - 28, H - 28);
    }
    pile();
    return withNormal(tex(c, { repeat: false }), c, 1.4);
  });
}
// book spines in one atlas (512 x 512): 8 spines with titles in the top half; under each its cover cloth (rows
// 256..384) and its page edges (384..512) — a book is one box UV-mapped onto its own column.
const TITLES = ['WAR & PEACE', 'MOBY DICK', 'BIRDS OF OHIO', 'THE ATLAS', 'GARDENING', 'DUNE', 'FIRST AID', 'COOKING 101', 'EMMA', 'MAPLE HOLLOW', 'POEMS', 'THE ODYSSEY'];
export function bookAtlasTexture() {
  return once('bookAtlas', () => {
    const N = 512, [c, g] = cv(N), r = rng(77);
    for (let i = 0; i < 8; i++) {
      const x = i * 64, base = BOOK_COLS[(i * 3) % BOOK_COLS.length].map(v => v * (0.85 + r() * 0.25)), col = rgb(base);
      g.fillStyle = col; g.fillRect(x, 0, 64, 384);
      const sh = g.createLinearGradient(x, 0, x + 64, 0); sh.addColorStop(0, 'rgba(0,0,0,0.32)'); sh.addColorStop(0.35, 'rgba(255,255,255,0.08)'); sh.addColorStop(1, 'rgba(0,0,0,0.32)'); g.fillStyle = sh; g.fillRect(x, 0, 64, 256);
      const gold = r() < 0.6, ink = gold ? '#d8b060' : (base[0] + base[1] + base[2] > 380 ? '#1a1612' : '#efe6d0');
      g.fillStyle = gold ? 'rgba(210,170,90,0.9)' : 'rgba(20,16,12,0.7)';
      for (const y of [18, 230]) { g.fillRect(x + 4, y, 56, 4); g.fillRect(x + 4, y + 7, 56, 1.5); }
      g.save(); g.translate(x + 32, 128); g.rotate(Math.PI / 2); g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
      fitText(g, TITLES[(i * 5 + 3) % TITLES.length], 0, -6, 'bold 22px Georgia', 180, 30);
      g.font = '12px Georgia'; g.globalAlpha = 0.85; fitText(g, ['A. SMITH', 'J. DOE', 'M. TWAIN', 'L. ROSE'][i % 4], 0, 16, '12px Georgia', 150, 14); g.restore(); g.globalAlpha = 1;
      grime(g, N, N, 90 + i, 0.06, 0);
      // its cover (a touch darker, a blind-stamped border) and its pages
      g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = 2; g.strokeRect(x + 6, 262, 52, 116);
      g.fillStyle = '#e6dcc4'; g.fillRect(x, 384, 64, 128); for (let y = 386; y < 512; y += 2) { g.fillStyle = `rgba(120,100,70,${0.1 + r() * 0.12})`; g.fillRect(x, y, 64, 1); }
    }
    return tex(c, { repeat: false });
  });
}

// ================================================================ [design2] surface detail for plain-coloured things
// A neutral (near-white, linear) detail map that a material's own colour multiplies: orange-peel paint with scuffs
// and chips, worn painted metal, paint over wood grain, plaster stipple, gritty rubber, moulded plastic, woven cloth,
// glazed ceramic. One 512 px tile = 1 m (world.js projects it box-wise in object space, so it never stretches).
// Mean ≈ 0.95, so the material's colour barely shifts. Cached per kind; phones get 256 px.
export function detailTexture(kind = 'paint') {
  return once('detail' + kind, () => {
    const N = isLow() ? 256 : 512, S = N / 512, r = rng(900 + kind.length * 31 + kind.charCodeAt(0)), [c, g] = cv(N);
    const base = { paint: 246, metal: 240, wood: 246, woodOld: 242, plaster: 247, rough: 236, plastic: 246, fabric: 238, glaze: 250, cotton: 242, wool: 232 }[kind] || 244;   // [fix100] cotton/wool
    // a soft mottle: big uneven patches (paint thickness, oxidation, dust)
    const mot = { paint: 10, metal: 22, wood: 6, woodOld: 12, plaster: 8, rough: 16, plastic: 6, fabric: 14, glaze: 4, cotton: 10, wool: 16 }[kind] ?? 10;
    paintNoise(g, N, [[base - mot, base - mot, base - mot], [base, base, base], [Math.min(255, base + mot * 0.4), Math.min(255, base + mot * 0.4), Math.min(255, base + mot * 0.4)]], valueNoise(N, [2, 6, 18], 400 + base), 0, r);
    const ln = (x, y, a, L, w, col) => wrap9(g, N, N, () => { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * L, y + Math.sin(a) * L); g.stroke(); });
    if (kind === 'metal') {
      for (let k = 0; k < 900; k++) { const y = r() * N; g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '90,90,90'},${0.03 + r() * 0.05})`; g.fillRect(0, y, N, S * (0.5 + r())); }   // brushing / rolling marks
      for (let k = 0; k < 140; k++) ln(r() * N, r() * N, r() * 6.28, (6 + r() * 40) * S, S * (0.6 + r() * 0.8), `rgba(${r() < 0.6 ? '255,255,255' : '60,60,60'},${0.12 + r() * 0.18})`);   // scratches
      for (let k = 0; k < 16; k++) { const x = r() * N, y = r() * N, rr = (3 + r() * 12) * S, e = 0.5 + r(), ea = r() * 3; wrap9(g, N, N, () => { const gr = g.createRadialGradient(x, y, 0, x, y, rr); gr.addColorStop(0, 'rgba(150,92,52,0.55)'); gr.addColorStop(1, 'rgba(150,92,52,0)'); g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rr, rr * e, ea, 0, 7); g.fill(); }); }   // rust blooms  [gfx] (dice rolled once: the wrapped copies match, no seam)
      grime(g, N, N, 941, 0.16, 0);
    } else if (kind === 'wood' || kind === 'woodOld') {   // paint over wood: clean (doors, trim) or weathered (fences)
      const old = kind === 'woodOld';
      for (let k = 0; k < 160; k++) { const x = r() * N, a = old ? 0.04 + r() * 0.07 : 0.015 + r() * 0.03, lw = S * (0.6 + r() * 1.2), b1 = (r() - 0.5) * 8 * S, b2 = (r() - 0.5) * 8 * S; wrap9(g, N, N, () => { g.strokeStyle = `rgba(80,60,40,${a})`; g.lineWidth = lw; g.beginPath(); g.moveTo(x, 0); g.bezierCurveTo(x + b1, N / 3, x + b2, N * 2 / 3, x, N); g.stroke(); }); }   // grain showing through the paint  [gfx] (seamless: same line in every copy, ends meet)
      for (let k = 0; k < (old ? 12 : 0); k++) { const x = r() * N, y = r() * N, w = (4 + r() * 14) * S, h = (10 + r() * 40) * S; wrap9(g, N, N, () => { g.fillStyle = 'rgba(176,134,92,0.45)'; g.beginPath(); g.ellipse(x, y, w / 2, h / 2, 0, 0, 7); g.fill(); g.strokeStyle = 'rgba(90,60,36,0.35)'; g.lineWidth = S; g.stroke(); }); }   // worn through to the wood
      for (let k = 0; k < (old ? 40 : 18); k++) ln(r() * N, r() * N, r() * 6.28, (5 + r() * 20) * S, S, `rgba(70,60,50,${old ? 0.08 + r() * 0.1 : 0.04 + r() * 0.05})`);
      grime(g, N, N, 943, old ? 0.14 : 0.06, 0);
    } else if (kind === 'plaster') {
      grain(g, N, N, r, 9);   // stipple
      for (let k = 0; k < 30; k++) { const x = r() * N, y = r() * N, R = (20 + r() * 60) * S, al = 0.04 + r() * 0.04, lw = S * (2 + r() * 3), a0 = r() * 6; wrap9(g, N, N, () => { g.strokeStyle = `rgba(150,150,150,${al})`; g.lineWidth = lw; g.beginPath(); g.arc(x, y, R, a0, a0 + 1.5); g.stroke(); }); }   // trowel swirls  [gfx] (seamless)
      grime(g, N, N, 947, 0.06, 0);
    } else if (kind === 'rough') {
      grain(g, N, N, r, 26, 0.02, 50);
      for (let k = 0; k < 70; k++) ln(r() * N, r() * N, r() * 6.28, (8 + r() * 40) * S, S * (1 + r() * 3), `rgba(255,255,255,${0.06 + r() * 0.1})`);   // scuffs
      grime(g, N, N, 949, 0.2, 0);
    } else if (kind === 'fabric') {
      const id = g.getImageData(0, 0, N, N), d = id.data, p = Math.max(2, 4 * S | 0);   // [gfx] a divisor of N: no seam
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const w = ((Math.floor(i / p) + Math.floor(j / p)) & 1) ? 1.04 : 0.92, k = (j * N + i) * 4, f = w * (0.96 + r() * 0.08); d[k] *= f; d[k + 1] *= f; d[k + 2] *= f; }   // the weave
      g.putImageData(id, 0, 0);
      grime(g, N, N, 951, 0.2, 0);
    } else if (kind === 'cotton' || kind === 'wool') {   // [fix100] creased cotton (sheets, shirts) / fuzzy wool (blankets, jumpers)
      const wool = kind === 'wool', id = g.getImageData(0, 0, N, N), d = id.data, p = Math.max(2, (wool ? 4 : 2) * S | 0);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const w = wool ? (((i / p | 0) + ((j / (p * 2)) | 0)) & 1 ? 1.03 : 0.93) : ((((i / p | 0) + (j / p | 0)) & 1) ? 1.02 : 0.95), k = (j * N + i) * 4, f = w * (0.95 + r() * (wool ? 0.12 : 0.06)); d[k] *= f; d[k + 1] *= f; d[k + 2] *= f; }   // weave / knit
      g.putImageData(id, 0, 0);
      if (wool) for (let k = 0; k < 2200; k++) ln(r() * N, r() * N, r() * 6.28, (2 + r() * 6) * S, S * 0.6, `rgba(${r() < 0.5 ? '255,255,255' : '90,90,90'},${0.08 + r() * 0.1})`);   // stray fibres
      for (let k = 0; k < (wool ? 10 : 22); k++) {   // creases: a dark fold line with a lit ridge beside it
        const x = r() * N, y = r() * N, a = r() * 6.28, L = (60 + r() * 220) * S, bend = (r() - 0.5) * 60 * S, ex = x + Math.cos(a) * L, ey = y + Math.sin(a) * L;
        for (const [o, col, w] of [[0, `rgba(60,60,60,${0.12 + r() * 0.1})`, 2.2], [2.5, `rgba(255,255,255,${0.1 + r() * 0.08})`, 1.6]]) wrap9(g, N, N, () => { g.strokeStyle = col; g.lineWidth = S * w * (wool ? 2 : 1); g.beginPath(); g.moveTo(x + o * S, y + o * S); g.quadraticCurveTo((x + ex) / 2 + bend, (y + ey) / 2 - bend, ex + o * S, ey + o * S); g.stroke(); });
      }
      grime(g, N, N, 955, wool ? 0.18 : 0.1, 0);
    } else {   // paint / plastic / glaze: orange peel, roller streaks, scuffs, a few chips
      grain(g, N, N, r, kind === 'glaze' ? 3 : 6);
      if (kind === 'paint') for (let k = 0; k < 60; k++) { const x = r() * N; g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '120,120,120'},${0.02 + r() * 0.03})`; g.fillRect(x, 0, (2 + r() * 10) * S, N); }   // roller / brush streaks
      const nS = { paint: 50, plastic: 30, glaze: 8 }[kind] ?? 40;
      for (let k = 0; k < nS; k++) ln(r() * N, r() * N, r() * 6.28, (6 + r() * 26) * S, S * (0.8 + r() * 1.5), `rgba(70,70,70,${0.06 + r() * 0.1})`);   // scuffs
      if (kind !== 'glaze') for (let k = 0; k < (kind === 'paint' ? 14 : 5); k++) { const x = r() * N, y = r() * N, R = (2 + r() * 6) * S, rs = []; for (let q = 0; q < 7; q++) rs.push(R * (0.5 + r() * 0.7)); wrap9(g, N, N, () => { g.fillStyle = 'rgba(120,116,110,0.55)'; g.beginPath(); for (let q = 0; q < 7; q++) { const a = q / 7 * 6.28, rr = rs[q]; q ? g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr) : g.moveTo(x + rr, y); } g.closePath(); g.fill(); }); }   // chips  [gfx] (seamless)
      grime(g, N, N, 953 + base, kind === 'glaze' ? 0.04 : 0.12, 0);
    }
    const t = tex(c, { srgb: false, aniso: 4 }); t.colorSpace = THREE.NoColorSpace;
    // [gfx] desktop: the same detail in relief (orange peel, chips, scratches, stipple, the grain under the paint, the
    // weave), from a softened height so it reads as surface, not sparkle. detailPatch puts it on the material.
    if (!isLow()) { const h = blur3(lumOf(c), N, N), st = { paint: 3, metal: 3.5, wood: 3, woodOld: 4, plaster: 5, rough: 4, plastic: 2.5, fabric: 4, glaze: 1.5, cotton: 3, wool: 4 }[kind] ?? 3; t.userData.normal = normalFromHeight(h, st * N / 512, N, N); t.userData.normal.anisotropy = 4; }
    return t;
  });
}
// [gfx] a 3x3 box blur of a height field (wrapping), so a normal map from per-pixel grain isn't all glitter
function blur3(h, W, H) {
  const o = new Float32Array(W * H);
  for (let j = 0; j < H; j++) { const ju = ((j + H - 1) % H) * W, j0 = j * W, jd = ((j + 1) % H) * W;
    for (let i = 0; i < W; i++) { const il = (i + W - 1) % W, ir = (i + 1) % W; o[j0 + i] = (h[ju + il] + h[ju + i] + h[ju + ir] + h[j0 + il] + h[j0 + i] + h[j0 + ir] + h[jd + il] + h[jd + i] + h[jd + ir]) / 9; } }
  return o;
}
// [design3] put a detail map on a plain material: box-projected in object space (1 tile = 1 m / scale), with the
// fine detail's contrast raised and a procedural mid-scale layer (blotches, faded patches, run-down streaks at
// 0.3–3 m) so a wall, fence or door still reads as a real surface from 10–20 m away. opts.pleat: seat pleats
// (stitched channels every ~9 cm). Shared materials only — no new draw calls; one program per kind/scale.
export function detailPatch(m, kind, o = {}) {
  m.map = detailTexture(kind);
  // [gfx] desktop: the detail's relief too (same box projection: the vertex hook below points vNormalMapUv at it)
  const dN = !isLow() && m.isMeshStandardMaterial && !m.normalMap && m.map.userData.normal;
  if (dN) { m.normalMap = m.map.userData.normal; const k = { paint: 0.5, metal: 0.6, wood: 0.55, woodOld: 0.9, plaster: 0.7, rough: 0.9, plastic: 0.35, fabric: 0.8, glaze: 0.25, cotton: 0.6, wool: 0.9 }[kind] ?? 0.5; m.normalScale = new THREE.Vector2(k, k); }
  const sc = (o.scale || 1).toFixed(3), pleat = !!o.pleat, mid = (o.mid ?? ({ glaze: 0.4, plastic: 0.6, fabric: 0.7, cotton: 0.6, wool: 0.8, metal: 1.2, woodOld: 1.2, rough: 1.1 }[kind] ?? 1)).toFixed(3);
  const k0 = String(m.customProgramCacheKey()), prev = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    if (prev) prev.call(m, sh, r);
    sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      { vec3 dP = transformed, dN = objectNormal;
        #ifdef USE_INSTANCING
          dP = (instanceMatrix * vec4(dP, 1.0)).xyz; dN = mat3(instanceMatrix) * dN;
        #endif
        vec3 aN = abs(dN);
        vMapUv = (aN.y > aN.x && aN.y > aN.z ? dP.xz : (aN.x > aN.z ? dP.zy : dP.xy)) * ${sc};
        #ifdef USE_NORMALMAP
          vNormalMapUv = vMapUv;   // [gfx]
        #endif
      }`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      float dtH(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float dtN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(dtH(i), dtH(i + vec2(1, 0)), f.x), mix(dtH(i + vec2(0, 1)), dtH(i + vec2(1, 1)), f.x), f.y); }`)
      .replace('#include <map_fragment>', `
      { vec2 uvM = vMapUv / ${sc};
        vec3 dtx = texture2D(map, vMapUv).rgb;
        vec3 d = 1.0 - (1.0 - dtx) * 1.6;                       // the fine detail, a bit bolder
        float b = dtN(uvM * 0.45) * 0.55 + dtN(uvM * 1.3 + 7.1) * 0.3 + dtN(uvM * 3.7 + 3.3) * 0.15;   // blotches and faded patches
        float st = dtN(vec2(uvM.x * 5.0, uvM.y * 0.35) + 11.0);                         // streaks running down
        d *= 1.0 + ((b - 0.5) * 0.26 - smoothstep(0.62, 0.9, st) * 0.08) * ${mid};
        /* [wave3] wear and dirt: the dark blotches and run-down streaks are warm brown grime (not grey), and duller */
        float gm = smoothstep(0.55, 0.85, 1.0 - b) * 0.5 + smoothstep(0.62, 0.9, st) * 0.5;
        d *= mix(vec3(1.0), vec3(0.97, 0.93, 0.86), min(1.0, gm * ${mid}));
        dtR = (1.0 + (b - 0.5) * 0.28) * (1.0 + gm * 0.12);
        ${kind === 'metal' ? 'dtRu = clamp((dtx.r - dtx.b) * 5.0, 0.0, 1.0);' : ''}
        ${pleat ? 'float pl = abs(fract(uvM.x * 11.0) - 0.5); d *= mix(0.6, 1.0, smoothstep(0.02, 0.1, pl));' : ''}
        diffuseColor.rgb *= clamp(d, 0.45, 1.2); ${dN ? 'dtL = d.g;' : ''} }`);
    /* [wave3] every device: the roughness varies across the surface with the same blotches (a few ALU ops, no texture):
       polished where hands and wear have rubbed it, matte where the dirt sits; on metal the rust blooms go matte and
       stop being metal */
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nfloat dtR = 1.0, dtRu = 0.0;')
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor * dtR + dtRu * 0.35, 0.04, 1.0);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
      metalnessFactor *= 1.0 - dtRu * 0.7;`);
    if (dN) sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nfloat dtL = 1.0;')   // [gfx]
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      roughnessFactor = clamp(roughnessFactor * mix(1.15, 0.9, smoothstep(0.6, 1.1, dtL)), 0.04, 1.0);   // [gfx] scuffs and grime duller, clean paint a touch glossier`);
  };
  m.customProgramCacheKey = () => k0 + '|dt3w3' + (kind === 'metal' ? 'm' : '') + sc + mid + pleat + (dN ? 'n' : '');   // [gfx] n: with relief   [wave3] w3 + kind (metal's rust branch)
  m.color.multiplyScalar(1.08); m.needsUpdate = true;
  return m;
}
// [fix100] wired safety glass alphaMap (alphaMap reads green): mostly see-through glass (~0.28) with an opaque
// 25 mm square wire mesh welded at the crossings. Use on a transparent material: { transparent: true, alphaMap, map: null }
export function wiredGlassAlpha() {
  return once('wiredGlass', () => {
    const N = isLow() ? 128 : 256, cell = N / 8, [c, g] = cv(N), r = rng(971);
    g.fillStyle = 'rgb(72,72,72)'; g.fillRect(0, 0, N, N);
    for (let k = 0; k < 40; k++) { g.fillStyle = `rgba(255,255,255,${0.02 + r() * 0.03})`; g.fillRect(0, r() * N, N, 1 + r() * 3); }   // faint smears
    g.fillStyle = 'rgb(236,236,236)'; const w = Math.max(1, N / 128);
    for (let k = 0; k < 8; k++) { g.fillRect(k * cell, 0, w, N); g.fillRect(0, k * cell, N, w); }
    for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) g.fillRect(i * cell - w * 0.5, j * cell - w * 0.5, w * 2, w * 2);   // weld dots
    const t = tex(c, { srgb: false, aniso: 4 }); t.colorSpace = THREE.NoColorSpace; return t;
  });
}
// [design2] melamine: the faced board inside cupboards, drawers and closets — a warm white with a faint printed
// grain, and (row 'edge') the PVC edge banding along a shelf's front: a slightly darker strip with a fine line
export function melamineTexture(edge = false) {
  return once('melamine' + edge, () => {
    const N = isLow() ? 128 : 256, r = rng(edge ? 961 : 963), [c, g] = cv(N);
    paintNoise(g, N, [[226, 220, 206], [236, 231, 219], [242, 238, 228]], valueNoise(N, [2, 8, 32], 965), 3, r);
    for (let k = 0; k < 90; k++) { const x = r() * N, a = 0.025 + r() * 0.035; g.strokeStyle = `rgba(150,120,90,${a})`; g.lineWidth = 0.6 + r(); g.beginPath(); g.moveTo(x, -2); g.bezierCurveTo(x + (r() - 0.5) * 6, N / 3, x + (r() - 0.5) * 6, N * 2 / 3, x, N + 2); g.stroke(); }
    if (edge) { g.fillStyle = 'rgba(120,100,80,0.10)'; g.fillRect(0, 0, N, N); for (let k = 0; k < 3; k++) { g.fillStyle = 'rgba(90,70,50,0.18)'; g.fillRect(0, (k + 0.5) * N / 3, N, 1); } }
    grime(g, N, N, 967, 0.12, 0);
    return tex(c);
  });
}
