// human-WAR — effects: muzzle flashes (with real light), tracers, brass, bullet impacts (dirt, sparks,
// splinters, brick dust), explosions (fireball, shock ring, smoke column, flying debris, crater) and the
// smoke and fire that keep burning on wrecks. Particles are soft round points in two pools: light (additive)
// and matter (smoke, dust, dirt).
import * as THREE from 'three';
import { tier, detailTexture } from './tex.js';   // [fix100] detailTexture: debris surface detail

const VS = `
  attribute float size; attribute vec4 col; attribute float rot; varying vec4 vCol; varying float vRot; uniform float pscale;
  void main(){ vCol = col; vRot = rot; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = size * pscale / -mv.z; gl_Position = projectionMatrix * mv; }`;
// [gfx] one shader, three looks (uniform kind): 0 glow — fire and sparks with a white-hot core, broken up by the
// puff noise into licking tongues; 1 smoke/dust — soft billows lit from above (two taps of the puff texture give
// each billow a lit top and a shaded underside), darker in the middle where it's thick; 2 bits — hard little drops
const FS = `
  varying vec4 vCol; varying float vRot; uniform float soft; uniform sampler2D puff; uniform float usePuff; uniform vec3 amb; uniform float kind;
  void main(){
    vec2 c = gl_PointCoord - 0.5;
    float d = length(c); if (d > 0.5) discard;
    float a = soft > 0.5 ? smoothstep(0.5, 0.0, d) : smoothstep(0.5, 0.38, d);
    vec3 col = vCol.rgb;
    if (vRot > 50.0) {   // a tongue of flame: narrow and flickering at the top, round and hot at the base
      float yy = c.y + 0.5, w = 0.06 + 0.36 * pow(yy, 0.8);
      float sway = sin(vRot * 3.0 + yy * 5.0) * 0.06 * (1.0 - yy);
      a = smoothstep(w, w * 0.25, abs(c.x - sway)) * smoothstep(0.0, 0.35, yy) * smoothstep(1.0, 0.8, yy);
      d = length(vec2(c.x * 1.6, (c.y - 0.15) * 0.8));
    }
    if (usePuff > 0.5) {   // [gfx]
      float cs = cos(vRot), sn = sin(vRot); vec2 r = vec2(c.x * cs - c.y * sn, c.x * sn + c.y * cs) + 0.5;
      if (vRot > 50.0) r = vec2(c.x * 0.7 + 0.5 + fract(vRot) * 0.3, c.y * 0.5 + 0.5 - fract(vRot * 7.0) * 0.2);
      float n = texture2D(puff, r).r;
      if (kind > 0.5) {
        // light from above: sample the billow a little toward the light; where it thins out that way, it's lit
        vec2 lu = vec2(-sn, -cs) * 0.07; float n2 = texture2D(puff, r + lu).r;
        float lit = clamp(0.8 + (n - n2) * 2.2 - c.y * 0.5, 0.5, 1.25);
        col *= lit * (1.0 - 0.15 * smoothstep(0.35, 0.0, d));
        a *= mix(smoothstep(0.5, 0.05, d), n * 1.6, 0.5);   // [design] a little less noise in the billows
      } else {
        a *= mix(1.0, n * 1.8, 0.6);
      }
    }
    if (kind < 0.5) { float core = smoothstep(0.32, 0.0, d); col = mix(col, vec3(1.0, 0.96, 0.82), core * 0.5 * vCol.g); a *= 1.0 + core * 0.3; }
    gl_FragColor = vec4(col * amb, vCol.a * a); }`;
export const PSCALE = { value: 900 };
// how much light falls on smoke, dust and blood (from the sky and the sun): grey smoke at noon, near black at night.
// Fire and sparks glow by themselves (their pool keeps amb at 1).
const AMB = { value: new THREE.Color(1, 1, 1) }, ONE = { value: new THREE.Color(1, 1, 1) };
let PUFF = null;
function puffTex() {
  if (PUFF) return PUFF;
  const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, N, N);
  // [gfx] billows at three scales (big lobes, cauliflower bumps, fine wisps), kept inside a soft round mask
  const blob = (x, y, r, a) => { const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.6, `rgba(255,255,255,${a * 0.45})`); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2); };
  for (let i = 0; i < 7; i++) { const a = Math.random() * 6.28, q = Math.random() * N * 0.2; blob(N / 2 + Math.cos(a) * q, N / 2 + Math.sin(a) * q, 18 + Math.random() * 14, 0.14 + Math.random() * 0.08); }
  for (let i = 0; i < 34; i++) { const a = Math.random() * 6.28, q = Math.sqrt(Math.random()) * N * 0.3; blob(N / 2 + Math.cos(a) * q, N / 2 + Math.sin(a) * q, 7 + Math.random() * 9, 0.12 + Math.random() * 0.16); }
  for (let i = 0; i < 55; i++) { const a = Math.random() * 6.28, q = Math.sqrt(Math.random()) * N * 0.34; blob(N / 2 + Math.cos(a) * q, N / 2 + Math.sin(a) * q, 3 + Math.random() * 4, 0.06 + Math.random() * 0.1); }   // [design] fewer, softer wisps (less grain)
  for (let i = 0; i < 16; i++) { const a = Math.random() * 6.28, q = Math.sqrt(Math.random()) * N * 0.3, r = 5 + Math.random() * 9; g.globalCompositeOperation = 'destination-out'; blob(N / 2 + Math.cos(a) * q, N / 2 + Math.sin(a) * q, r, 0.14); g.globalCompositeOperation = 'source-over'; }   // gaps between the billows
  g.globalCompositeOperation = 'destination-in';
  { const gr = g.createRadialGradient(N / 2, N / 2, N * 0.18, N / 2, N / 2, N / 2); gr.addColorStop(0, 'rgba(0,0,0,1)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, N, N); }
  g.globalCompositeOperation = 'destination-over'; g.fillStyle = '#000'; g.fillRect(0, 0, N, N); g.globalCompositeOperation = 'source-over';
  PUFF = new THREE.CanvasTexture(c); return PUFF;
}
class Pool {
  constructor(scene, n, additive, soft = true, puff = false) {
    this.n = n; this.i = 0; this.live = 0; this.dirty = true; this.keep = 1; this.cool = additive; this.wx = 0; this.wz = 0;   /* [wave3] wx/wz: the breeze that bends rising smoke */   // [gfx] glow cools: white-yellow → orange → deep red
    this.P = new Float32Array(n * 3); this.V = new Float32Array(n * 3); this.L = new Float32Array(n * 4);
    this.C = new Float32Array(n * 4); this.C0 = new Float32Array(n * 4); this.S = new Float32Array(n); this.G = new Float32Array(n * 2); this.R = new Float32Array(n); this.RV = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.P, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('col', new THREE.BufferAttribute(this.C, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.S, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('rot', new THREE.BufferAttribute(this.R, 1).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: { soft: { value: soft ? 1 : 0 }, pscale: PSCALE, puff: { value: puffTex() }, usePuff: { value: puff ? 1 : 0 }, amb: additive ? ONE : AMB, kind: { value: additive ? 0 : soft ? 1 : 2 } }, transparent: true, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    this.pts = new THREE.Points(g, this.mat); this.pts.frustumCulled = false; this.pts.renderOrder = additive ? 6 : 5;   // [gfx] fire glows through its smoke
    scene.add(this.pts); this.g = g;
  }
  emit(x, y, z, vx, vy, vz, life, s0, s1, r, gr, b, a, grav = 0, drag = 0, flame = false) {
    if (this.keep < 1 && Math.random() > this.keep) return;   // phones: a share of the puffs (less overdraw)
    this.dirty = true;
    const i = this.i; this.i = (this.i + 1) % this.n;
    const k = i * 3, o = i * 4;
    this.P[k] = x; this.P[k + 1] = y; this.P[k + 2] = z; this.V[k] = vx; this.V[k + 1] = vy; this.V[k + 2] = vz;
    this.L[o] = life; this.L[o + 1] = life; this.L[o + 2] = s0; this.L[o + 3] = s1;
    this.C0[o] = r; this.C0[o + 1] = gr; this.C0[o + 2] = b; this.C0[o + 3] = a; this.G[i * 2] = grav; this.G[i * 2 + 1] = drag;
    if (flame) { this.R[i] = 60 + Math.random() * 30; this.RV[i] = 2 + Math.random() * 3; } else { this.R[i] = Math.random() * 6.28; this.RV[i] = (Math.random() - 0.5) * 1.2; }   // [gfx] flame flag
  }
  update(dt) {
    // nothing alive and nothing new since the last upload: no work, no upload, no draw
    if (!this.dirty && this.live === 0) return;
    this.dirty = false;
    const { P, V, L, C, C0, S, G, R, RV } = this, wx = this.wx, wz = this.wz, wr = Math.min(1, dt * 0.35);
    let live = 0;
    for (let i = 0; i < this.n; i++) {
      const o = i * 4;
      if (L[o] <= 0) { if (S[i] !== 0) { S[i] = 0; C[o + 3] = 0; } continue; }
      L[o] -= dt; live++;
      const t = 1 - L[o] / L[o + 1], k = i * 3;
      V[k + 1] -= G[i * 2] * dt;
      if (G[i * 2] < 0) { const age = Math.min(1, t * 2.5); V[k] += (wx - V[k]) * wr * age; V[k + 2] += (wz - V[k + 2]) * wr * age; }   /* [wave3] rising smoke leans over in the breeze once it's clear of the fire */
      const dr = Math.exp(-G[i * 2 + 1] * dt); V[k] *= dr; V[k + 1] *= dr; V[k + 2] *= dr;
      P[k] += V[k] * dt; P[k + 1] += V[k + 1] * dt; P[k + 2] += V[k + 2] * dt;
      if (P[k + 1] < 0.02 && G[i * 2] > 0) { P[k + 1] = 0.02; V[k + 1] *= -0.3; V[k] *= 0.6; V[k + 2] *= 0.6; }
      R[i] += RV[i] * dt;
      S[i] = L[o + 2] + (L[o + 3] - L[o + 2]) * Math.sqrt(t);
      const fade = Math.min(1, t * 10) * (1 - t * t);
      if (this.cool) { const h = 1 - t * 0.75; C[o] = C0[o] * (1 - t * 0.45); C[o + 1] = C0[o + 1] * h * h; C[o + 2] = C0[o + 2] * h * h * h; C[o + 3] = C0[o + 3] * fade; }   // [gfx]
      else { C[o] = C0[o]; C[o + 1] = C0[o + 1]; C[o + 2] = C0[o + 2]; C[o + 3] = C0[o + 3] * fade; }
    }
    this.g.attributes.position.needsUpdate = true; this.g.attributes.col.needsUpdate = true; this.g.attributes.size.needsUpdate = true; this.g.attributes.rot.needsUpdate = true;
    this.live = live; this.pts.visible = live > 0;
  }
}

// [gfx] sparks as streaks: a thin glowing line from where each spark was a moment ago to where it is now (one
// LineSegments, one draw only while any are flying), cooling from white-yellow to red as it falls and bounces
class Streaks {
  constructor(scene, n) {
    this.n = n; this.i = 0; this.live = 0;
    this.P = new Float32Array(n * 3); this.V = new Float32Array(n * 3); this.L = new Float32Array(n * 2); this.F = new Float32Array(n); this.B = new Float32Array(n);
    this.pos = new Float32Array(n * 6); this.col = new Float32Array(n * 6);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.g = g;
    this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; scene.add(this.mesh);
  }
  emit(x, y, z, vx, vy, vz, life, floor = 0, b = 1) {
    const i = this.i, k = i * 3; this.i = (this.i + 1) % this.n;
    this.P[k] = x; this.P[k + 1] = y; this.P[k + 2] = z; this.V[k] = vx; this.V[k + 1] = vy; this.V[k + 2] = vz;
    this.L[i * 2] = life; this.L[i * 2 + 1] = life; this.F[i] = floor; this.B[i] = b; this.live = 1;
  }
  update(dt) {
    if (!this.live) return;
    const { P, V, L, F, B, pos, col } = this; let live = 0;
    for (let i = 0; i < this.n; i++) {
      const k = i * 3, o = i * 6;
      if (L[i * 2] <= 0) { if (col[o] || col[o + 3]) { col.fill(0, o, o + 6); } continue; }
      L[i * 2] -= dt; live++;
      const t = Math.max(0, 1 - L[i * 2] / L[i * 2 + 1]);
      V[k + 1] -= 9.8 * dt; const dr = Math.exp(-0.6 * dt); V[k] *= dr; V[k + 2] *= dr;
      P[k] += V[k] * dt; P[k + 1] += V[k + 1] * dt; P[k + 2] += V[k + 2] * dt;
      if (P[k + 1] < F[i] + 0.02 && V[k + 1] < 0) { P[k + 1] = F[i] + 0.02; V[k + 1] *= -0.35; V[k] *= 0.6; V[k + 2] *= 0.6; }
      // tail: ~25 ms of travel back along the velocity, no longer than 35 cm
      const sp = Math.hypot(V[k], V[k + 1], V[k + 2]), q = Math.min(0.016, 0.14 / Math.max(sp, 0.01));   // [design] short streaks (~10-15 cm), not lines across the screen
      pos[o] = P[k]; pos[o + 1] = P[k + 1]; pos[o + 2] = P[k + 2];
      pos[o + 3] = P[k] - V[k] * q; pos[o + 4] = P[k + 1] - V[k + 1] * q; pos[o + 5] = P[k + 2] - V[k + 2] * q;
      const f = (1 - t * t) * B[i], h = 1 - t * 0.8;
      col[o] = f * 1.5; col[o + 1] = f * 1.0 * h * h; col[o + 2] = f * 0.45 * h * h * h;   // head: white-hot [design] warmer, orange-white
      col[o + 3] = f * 0.9; col[o + 4] = f * 0.4 * h * h; col[o + 5] = f * 0.08 * h;    // tail: fading orange
    }
    this.g.attributes.position.needsUpdate = true; this.g.attributes.color.needsUpdate = true;
    if (!live) this.live = 0; this.mesh.visible = live > 0;
  }
  clear() { this.L.fill(0); this.col.fill(0); this.g.attributes.color.needsUpdate = true; this.live = 0; this.mesh.visible = false; }
}
// [gfx] small 3D value noise for the fireball and the light beams
const NOISE3 = `
  float h3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float n3(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z); }
  float fbm3(vec3 p){ return n3(p) * 0.55 + n3(p * 2.03 + 7.1) * 0.3 + n3(p * 4.1 + 3.3) * 0.15; }`;

export function makeFX(scene, world = null) {
  // phones and tablets: smaller pools, a share of the smoke, fewer flash lights (every light costs every pixel)
  const LOW = tier(), PK = LOW > 1 ? 0.4 : LOW ? 0.6 : 1;
  const glow = new Pool(scene, Math.round(2500 * PK), true), smoke = new Pool(scene, Math.round(2200 * PK), false, true, true), bits = new Pool(scene, Math.round(1500 * PK), false, false);
  if (LOW) { smoke.keep = LOW > 1 ? 0.55 : 0.75; bits.keep = LOW > 1 ? 0.6 : 0.8; }
  glow.mat.uniforms.usePuff.value = 1;   // [gfx] fire broken up into tongues by the billow noise
  const streaks = new Streaks(scene, LOW > 1 ? 160 : LOW ? 240 : 400);   // [gfx]
  let gyCache = { x: 1e9, z: 1e9, y: 0 };
  const floorAt = p => { if (Math.abs(p.x - gyCache.x) + Math.abs(p.z - gyCache.z) < 0.5) return gyCache.y; const W = WLD(); let y = 0; if (W && W.groundY) { try { y = W.groundY(p.x, p.z, p.y + 0.05); } catch (e) { y = 0; } } gyCache = { x: p.x, z: p.z, y }; return y; };
  const spray = (p, n, sx, sy, sz, spread, up, life, b = 1) => { const fl = floorAt(p); for (let i = 0; i < n; i++) streaks.emit(p.x, p.y, p.z, sx + rnd(spread), sy + rnd(spread) + Math.random() * up, sz + rnd(spread), life * (0.5 + Math.random()), fl, b); };   // [gfx]
  const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
  // a few lights for flashes. They go through the world's light pool (world.addLight): the pool copies the few that
  // matter onto a fixed set of real lights, so no shader ever recompiles and an idle flash light costs nothing.
  // (world: passed in, or found once the game is up; no world at all (a test page): plain lights in the scene)
  const lights = [], fxLights = [];
  let pooled = false;
  const pool = () => {
    if (pooled) return; const Wd = world || (typeof window !== 'undefined' && window.ZA && window.ZA.world);
    if (!Wd || !Wd.addLight) return; pooled = true; for (const l of fxLights) Wd.addLight(l, scene);
  };
  for (let i = 0; i < (LOW ? 2 : 4); i++) { const l = new THREE.PointLight(0xffb060, 0, 14, 2); fxLights.push(l); lights.push({ l, t: 0, dur: 0.05, peak: 0 }); }
  let li = 0;
  // three steady lights for things that keep burning (a pool of fuel, a lit Molotov rag): held by whoever calls holdLight
  // each frame, flickering like a flame, fading out a moment after the last call
  const held = [];
  for (let i = 0; i < (LOW > 1 ? 1 : LOW ? 2 : 3); i++) { const l = new THREE.PointLight(0xff7a2a, 0, 8, 2); fxLights.push(l); held.push({ l, key: null, hold: 0, peak: 0, cur: 0 }); }
  pool();
  const holdLight = (key, p, peak, dist = 8, col = 0xff7a2a) => {
    let H = held.find(h => h.key === key);
    if (!H) H = held.find(h => h.hold <= 0 && h.cur < 0.05) || held.reduce((a, b) => (b.peak < a.peak ? b : a));
    if (H.key !== key && H.hold > 0 && H.peak >= peak) return;   // both busy with brighter fires
    H.key = key; H.hold = 0.2; H.peak = peak; H.l.distance = dist; H.l.color.setHex(col); H.l.position.copy(p);
  };
  // let go of a held light at once (a thrown Molotov that just smashed: its light is free for the fire pool)
  const dropLight = key => { const H = held.find(h => h.key === key); if (H) { H.hold = 0; H.key = null; H.peak = 0; } };
  const flashLight = (p, peak, dur, dist = 14, col = 0xffb060) => { const L = lights[li++ % lights.length]; L.l.position.copy(p); L.l.distance = dist; L.l.color.setHex(col); L.peak = peak; L.t = dur; L.dur = dur; };
  // muzzle flash: two crossed star cards, scaled per shot
  const starTex = (() => {
    const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
    // [design] a hot white-yellow heart, a tight orange petal round it and sharp uneven spikes (no soft orange disc)
    const gr = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2); gr.addColorStop(0, 'rgba(255,252,235,1)'); gr.addColorStop(0.1, 'rgba(255,226,140,0.95)'); gr.addColorStop(0.26, 'rgba(255,150,50,0.42)'); gr.addColorStop(0.5, 'rgba(255,90,10,0.06)'); gr.addColorStop(1, 'rgba(255,80,0,0)');
    g.fillStyle = gr; g.fillRect(0, 0, N, N);
    g.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 9; i++) { const L = N / 2 * (i % 3 === 0 ? 0.98 : 0.45 + Math.random() * 0.35), w = i % 3 === 0 ? 3.2 : 2; g.save(); g.translate(N / 2, N / 2); g.rotate(i / 9 * Math.PI * 2 + Math.random() * 0.35); const sg = g.createLinearGradient(0, 0, L, 0); sg.addColorStop(0, 'rgba(255,240,190,0.95)'); sg.addColorStop(0.45, 'rgba(255,170,70,0.5)'); sg.addColorStop(1, 'rgba(255,110,20,0)'); g.fillStyle = sg; g.beginPath(); g.moveTo(0, -w); g.quadraticCurveTo(L * 0.4, -w * 0.4, L, 0); g.quadraticCurveTo(L * 0.4, w * 0.4, 0, w); g.fill(); g.restore(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const flashMat = new THREE.MeshBasicMaterial({ map: starTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
  // [gfx] a round hot bloom seen from any side (the star cards alone read as a thin X from behind the gun)
  const coreTex = (() => { const N = 64, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), gr = g.createRadialGradient(N / 2, N / 2, 0, N / 2, N / 2, N / 2); gr.addColorStop(0, 'rgba(255,252,235,1)'); gr.addColorStop(0.14, 'rgba(255,222,150,0.8)'); gr.addColorStop(0.36, 'rgba(255,140,40,0.16)'); gr.addColorStop(1, 'rgba(255,90,10,0)'); g.fillStyle = gr; g.fillRect(0, 0, N, N); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();   // [design] tighter
  const coreMat = new THREE.SpriteMaterial({ map: coreTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const flashes = [];
  for (let i = 0; i < 12; i++) {
    const g = new THREE.Group();
    const a = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), flashMat); const b = a.clone(); b.rotation.y = Math.PI / 2; const c = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.7), flashMat); c.rotation.x = Math.PI / 2;
    const core = new THREE.Sprite(coreMat); core.scale.setScalar(0.75); core.position.z = 0.16;   // [gfx] [design] a tight hot core (1.5 read as a big orange ball)
    a.position.z = b.position.z = 0.5; g.add(a, b, c, core); g.visible = false; scene.add(g); flashes.push({ g, t: 0 });
  }
  let fi = 0;
  // tracers: thin glowing streaks flying along the shot
  const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const tracerGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 4, 1, true).rotateX(Math.PI / 2).translate(0, 0, -0.5);
  const tracers = [];
  for (let i = 0; i < 80; i++) { const m = new THREE.Mesh(tracerGeo, tracerMat); m.visible = false; m.frustumCulled = false; scene.add(m); tracers.push({ m, o: new THREE.Vector3(), d: new THREE.Vector3(), L: 0, s: 0, len: 3 }); }
  let ti = 0;
  // brass casings
  const shellGeo = new THREE.CylinderGeometry(0.0045, 0.0045, 0.022, 6).rotateZ(Math.PI / 2);
  const shellMat = new THREE.MeshStandardMaterial({ color: 0xd4a548, roughness: 0.3, metalness: 1 });
  const shellRed = new THREE.MeshStandardMaterial({ color: 0xa02a1a, roughness: 0.5, metalness: 0.2 });
  const shells = [];
  for (let i = 0; i < 60; i++) { const m = new THREE.Mesh(shellGeo, shellMat); m.visible = false; m.castShadow = false; scene.add(m); shells.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), life: 0, rest: false, bounced: 0 }); }
  let si = 0;
  // debris chunks from explosions
  const chunkGeo = new THREE.DodecahedronGeometry(0.08, 0);
  const chunkMat = new THREE.MeshStandardMaterial({ color: 0x5a5046, roughness: 1, flatShading: true });
  const chunkMats = [chunkMat, new THREE.MeshStandardMaterial({ color: 0x6e665c, roughness: 0.95, flatShading: true }), new THREE.MeshStandardMaterial({ color: 0x3e3a36, roughness: 1, flatShading: true })];   // [design] earth, concrete, asphalt
  const chunks = [];
  for (let i = 0; i < 70; i++) { const m = new THREE.Mesh(chunkGeo, chunkMat); m.visible = false; m.castShadow = true; scene.add(m); chunks.push({ m, v: new THREE.Vector3(), w: new THREE.Vector3(), life: 0 }); }
  let ci = 0;
  // fireball shells and shock rings
  // [gfx] the fireball: a boiling, noise-displaced ball, white-yellow where it's thickest (facing you), orange and
  // sooty red at the rim, burning out from the edges inward as it cools; the shock ring: a soft band of dust
  const ballMat = new THREE.ShaderMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false,
    uniforms: { uK: { value: 0 }, uSeed: { value: 0 }, color: { value: new THREE.Color(1, 0.65, 0.25) }, opacity: { value: 1 } },
    vertexShader: NOISE3 + `uniform float uK; uniform float uSeed; varying vec3 vN; varying vec3 vV; varying float vNz; varying vec3 vP;
      varying vec2 vOff; const mat3 RT = mat3(0.80, 0.36, -0.48, -0.60, 0.48, -0.64, 0.0, 0.80, 0.60);   // [gfx-i] turn the noise off the axes (no boxy bumps)
      void main(){ vec3 p = position; vec3 q = RT * p; float n = fbm3(q * 2.2 + vec3(0.0, -uK * 3.0, uSeed)); vNz = n; vP = q;
        p *= 0.9 + n * 0.22; vec4 mv = modelViewMatrix * vec4(p, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz);
        vec4 c0 = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); vOff = (mv.xy - c0.xy) / max(length(modelMatrix[0].xyz), 1e-4);   // [gfx-i] on-screen offset from the centre, in ball radii
        gl_Position = projectionMatrix * mv; }`,
    fragmentShader: NOISE3 + `uniform float uK; uniform float uSeed; uniform float opacity; varying vec3 vN; varying vec3 vV; varying float vNz; varying vec3 vP;
      varying vec2 vOff;
      void main(){ float fr = abs(dot(normalize(vN), normalize(vV)));
        float n = fbm3(vP * 4.0 + vec3(uSeed, uK * 4.0, 0.0));
        float heat = fr * 0.6 + vNz * 0.45 + n * 0.45 - uK * 1.1 - 0.08;   // [gfx-i] less flat white: inner blobs show orange/yellow
        vec3 c = mix(vec3(0.35, 0.06, 0.01), vec3(1.0, 0.42, 0.08), smoothstep(0.05, 0.45, heat));
        c = mix(c, vec3(1.0, 0.86, 0.55), smoothstep(0.5, 0.85, heat));
        c = mix(c, vec3(1.0, 0.98, 0.9), smoothstep(0.85, 1.1, heat));
        float rr = length(vOff) / (0.92 + n * 0.2);   // [gfx-i] fade by the real on-screen outline, ragged with the noise, not by the sphere normal
        float a = opacity * smoothstep(1.02, 0.55, rr) * smoothstep(-0.25, 0.25, heat);   // [gfx-i]
        gl_FragColor = vec4(c * a * 0.4, a); }` });
  const ringMat = new THREE.ShaderMaterial({   // [gfx-i] the dust ring darkens at night (no spotlight puddle)
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { opacity: { value: 0.6 }, uCol: { value: new THREE.Color(0.75, 0.7, 0.62) }, amb: AMB, uFire: { value: 0 } },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float opacity; uniform vec3 uCol; uniform vec3 amb; uniform float uFire; varying vec2 vP; void main(){ float r = length(vP); float a = smoothstep(0.6, 0.93, r) * smoothstep(1.0, 0.93, r) * opacity; float w = fract(sin(dot(floor(vec2(atan(vP.y, vP.x) * 12.0, 0.0)), vec2(12.9898, 78.233))) * 43758.5453); gl_FragColor = vec4(uCol * amb * (0.45 + 0.55 * clamp(dot(amb, vec3(0.333)) * 2.0, 0.0, 1.0)) + vec3(1.0, 0.5, 0.15) * uFire * (1.0 - r * 0.5), a * (0.5 + 0.5 * w)); }' });
  const flashTex = coreTex;
  const balls = [];
  for (let i = 0; i < 6; i++) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(1, LOW ? 2 : 3), ballMat.clone()); b.visible = false; b.renderOrder = 6; scene.add(b);   // [gfx]
    const r = new THREE.Mesh(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), ringMat.clone()); r.visible = false; scene.add(r);
    const fl = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); fl.visible = false; fl.renderOrder = 7; scene.add(fl);   // [gfx] the first white flash
    balls.push({ b, r, fl, t: 1, size: 1 });
  }
  let bi = 0;
  // [realism] bullet holes: a dark hole in a ring of freshly chipped surface, left on whatever was hit (one instanced
  // mesh, one draw call; the oldest are reused, and each one fades away after a minute or so)
  const HOLE_N = LOW > 1 ? 32 : LOW ? 48 : 96;
  const holeTex = (() => {
    const N = 64, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), m = N / 2;
    { const sg = g.createRadialGradient(m, m, 0, m, m, 31); sg.addColorStop(0, 'rgba(70,64,58,0.55)'); sg.addColorStop(0.55, 'rgba(90,84,78,0.25)'); sg.addColorStop(1, 'rgba(90,84,78,0)'); g.fillStyle = sg; g.fillRect(0, 0, N, N); }   // scuffed, sooty ring
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, r = 10 + Math.random() * 16; g.fillStyle = `rgba(${200 + Math.random() * 55},${200 + Math.random() * 55},${200 + Math.random() * 55},${0.35 + Math.random() * 0.4})`; g.beginPath(); g.ellipse(m + Math.cos(a) * r * 0.5, m + Math.sin(a) * r * 0.5, 2 + Math.random() * 6, 1 + Math.random() * 3, a, 0, 7); g.fill(); }   // chips
    const gr = g.createRadialGradient(m, m, 0, m, m, 15); gr.addColorStop(0, 'rgba(6,5,4,1)'); gr.addColorStop(0.55, 'rgba(14,12,10,0.97)'); gr.addColorStop(1, 'rgba(50,45,40,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(m, m, 15, 0, 7); g.fill();
    for (let i = 0; i < 7; i++) { const a = Math.random() * 6.28; g.strokeStyle = 'rgba(20,18,16,0.6)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(m + Math.cos(a) * 5, m + Math.sin(a) * 5); g.lineTo(m + Math.cos(a + 0.2) * (12 + Math.random() * 14), m + Math.sin(a + 0.2) * (12 + Math.random() * 14)); g.stroke(); }   // hairline cracks
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const holes = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ map: holeTex, transparent: true, depthWrite: false, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), HOLE_N);
  holes.frustumCulled = false; holes.renderOrder = 1; holes.receiveShadow = true;
  { const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < HOLE_N; i++) { holes.setMatrixAt(i, z); holes.setColorAt(i, new THREE.Color(1, 1, 1)); } }
  scene.add(holes);
  // [design] a shot through glass: a small clean hole in a star of radial cracks and a ring or two of crazing (its own
  // instanced mesh: pale lines, not a chipped dark crater)
  const GH_N = LOW ? 12 : 24;
  const glassHoleTex = (() => {
    const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), m = N / 2;
    g.strokeStyle = 'rgba(235,242,248,0.85)'; g.lineCap = 'round';
    for (let i = 0; i < 11; i++) { let a = i / 11 * 6.28 + Math.random() * 0.4, x = m, y = m, L = 20 + Math.random() * 40; g.lineWidth = 0.8 + Math.random() * 0.8; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 5; k++) { a += (Math.random() - 0.5) * 0.35; x += Math.cos(a) * L / 5; y += Math.sin(a) * L / 5; g.lineTo(x, y); } g.stroke(); }
    for (const r of [9 + Math.random() * 4, 18 + Math.random() * 8]) { g.lineWidth = 0.7; g.beginPath(); for (let a = 0; a < 6.3; a += 0.3) { const rr = r * (0.85 + Math.random() * 0.3); a === 0 ? g.moveTo(m + rr, m) : g.lineTo(m + Math.cos(a) * rr, m + Math.sin(a) * rr); } g.closePath(); g.stroke(); }
    const gr = g.createRadialGradient(m, m, 0, m, m, 7); gr.addColorStop(0, 'rgba(10,12,14,0.95)'); gr.addColorStop(0.6, 'rgba(200,210,220,0.9)'); gr.addColorStop(1, 'rgba(230,236,240,0)'); g.fillStyle = gr; g.beginPath(); g.arc(m, m, 7, 0, 7); g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const gHoles = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glassHoleTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), GH_N);
  gHoles.frustumCulled = false; gHoles.renderOrder = 2; { const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < GH_N; i++) gHoles.setMatrixAt(i, z); } gHoles.visible = false; scene.add(gHoles);
  let ghi = 0;
  // [design] an explosion's scorch: a ragged black-brown burn on the ground with soot streaks thrown outward
  const SC_N = LOW ? 4 : 8;
  const scorchTex = (() => { const N = 128, c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d'), m = N / 2;
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, L = 30 + Math.random() * 30; g.strokeStyle = `rgba(14,10,8,${0.15 + Math.random() * 0.25})`; g.lineWidth = 2 + Math.random() * 5; g.beginPath(); g.moveTo(m, m); g.lineTo(m + Math.cos(a) * L, m + Math.sin(a) * L); g.stroke(); }
    const gr = g.createRadialGradient(m, m, 0, m, m, m * 0.75); gr.addColorStop(0, 'rgba(8,6,5,0.95)'); gr.addColorStop(0.45, 'rgba(22,16,12,0.85)'); gr.addColorStop(0.8, 'rgba(45,34,26,0.35)'); gr.addColorStop(1, 'rgba(45,34,26,0)'); g.fillStyle = gr; g.beginPath(); for (let a = 0; a < 6.3; a += 0.25) { const r = m * (0.6 + Math.random() * 0.2); g.lineTo(m + Math.cos(a) * r, m + Math.sin(a) * r); } g.fill();
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const scorch = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: scorchTex, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), SC_N);
  scorch.frustumCulled = false; scorch.renderOrder = 1; scorch.receiveShadow = true; { const z = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < SC_N; i++) scorch.setMatrixAt(i, z); } scorch.visible = false; scene.add(scorch);
  let sci = 0; const afterSmoke = [];   // [design] the smoke that keeps pouring off an explosion for a few seconds
  const holeD = Array.from({ length: HOLE_N }, () => ({ t: 0, s: 0, p: new THREE.Vector3(), q: new THREE.Quaternion() }));
  let hi = 0, holeLive = 0, holeTick = 0;
  const HZ = new THREE.Vector3(0, 0, 1), hq2 = new THREE.Quaternion(), hM = new THREE.Matrix4(), hS = new THREE.Vector3(), hC = new THREE.Color();
  function hole(p, n, mat, big) {
    if (!n || n.lengthSq() < 0.5) return;
    if (mat === 'glass') { const q = hq2.setFromUnitVectors(HZ, n).multiply(new THREE.Quaternion().setFromAxisAngle(HZ, Math.random() * 6.28)); gHoles.setMatrixAt(ghi, hM.compose(hS.copy(p).addScaledVector(n, 0.003), q, new THREE.Vector3().setScalar(0.16 + Math.random() * 0.1))); gHoles.instanceMatrix.needsUpdate = true; gHoles.visible = true; ghi = (ghi + 1) % GH_N; return; }   // [design]
    const soft = mat === 'dirt' || mat === 'grass' || mat === 'mud' || mat === 'sand' || mat === 'cloth' || mat === 'paper' || mat === 'wire' || mat === 'leaves' || mat === 'carpet' || mat === 'fabric';
    const D = holeD[hi], i = hi; hi = (hi + 1) % HOLE_N;
    D.p.copy(p).addScaledVector(n, 0.004); D.q.setFromUnitVectors(HZ, n).multiply(hq2.setFromAxisAngle(HZ, Math.random() * 6.28));
    D.s = (soft ? 0.09 : mat === 'metal' || mat === 'barrel' || mat === 'alu' ? 0.04 : mat === 'wood' || mat === 'plank' ? 0.055 : 0.07) * Math.min(1.5, Math.max(0.45, big)) * (0.85 + Math.random() * 0.3); D.t = 0;
    const c = surf[mat] || surf.dirt;
    // the ring takes the colour of what's underneath, brighter (fresh chips, bare metal, pale torn wood); in soil just a dark scuff
    if (soft) hC.setRGB(c[0] * 0.55, c[1] * 0.5, c[2] * 0.45); else if (mat === 'metal' || mat === 'barrel' || mat === 'alu') hC.setRGB(0.95, 0.95, 0.97); else hC.setRGB(Math.min(1, c[0] * 1.35 + 0.1), Math.min(1, c[1] * 1.35 + 0.1), Math.min(1, c[2] * 1.35 + 0.1));
    holes.setColorAt(i, hC); holes.instanceColor.needsUpdate = true;
    holes.setMatrixAt(i, hM.compose(D.p, D.q, hS.setScalar(D.s))); holes.instanceMatrix.needsUpdate = true;
    holeLive = HOLE_N;
  }
  function holeUpdate(dt) {
    if (!holeLive || (++holeTick & 15)) return;
    let any = 0, ch = false;
    for (let i = 0; i < HOLE_N; i++) { const D = holeD[i]; if (D.s <= 0) continue; D.t += dt * 16; any++;
      if (D.t > 70) { const k = Math.max(0, 1 - (D.t - 70) / 5); if (k <= 0) D.s = 0; holes.setMatrixAt(i, hM.compose(D.p, D.q, hS.setScalar(D.s * k))); ch = true; } }
    if (ch) holes.instanceMatrix.needsUpdate = true;
    if (!any) holeLive = 0;
  }
  const surf = {
    dirt: [0.36, 0.29, 0.21], grass: [0.32, 0.3, 0.2], mud: [0.25, 0.2, 0.15], sand: [0.55, 0.47, 0.34], concrete: [0.62, 0.6, 0.56], brick: [0.55, 0.32, 0.24],
    rock: [0.55, 0.53, 0.5], wood: [0.5, 0.38, 0.24], metal: [0.6, 0.6, 0.6], barrel: [0.6, 0.6, 0.6], cloth: [0.4, 0.42, 0.3], flesh: [0.5, 0.45, 0.4], wire: [0.5, 0.5, 0.5], paper: [0.85, 0.82, 0.74],
    // [realism] the rest of the world's surfaces: white plaster dust off drywall, grey off asphalt, pale chips off tile
    drywall: [0.86, 0.85, 0.8], plaster: [0.84, 0.82, 0.77], tile: [0.8, 0.8, 0.78], glass: [0.72, 0.78, 0.8], asphalt: [0.26, 0.26, 0.26], drive: [0.5, 0.49, 0.46], stone: [0.55, 0.53, 0.5],
    plastic: [0.55, 0.55, 0.55], leaves: [0.3, 0.34, 0.18], plank: [0.5, 0.38, 0.24], alu: [0.7, 0.7, 0.72], carpet: [0.42, 0.37, 0.32], fabric: [0.42, 0.4, 0.36], clay: [0.62, 0.36, 0.22],
  };
  // ---- debris from things that break: wood splinters and broken slats, leaves and twigs, shards of plastic and of a
  // clay pot, clods of soil. Real little pieces (one instanced mesh per kind, tinted per piece) with weight: thrown
  // along the blow, tumbling, bouncing on the ground and coming to rest flat, then sinking away after a while.
  const DEB = {}, dM = new THREE.Matrix4(), dQ = new THREE.Quaternion(), dE = new THREE.Euler(), dS = new THREE.Vector3(), dCol = new THREE.Color();
  const DEB_KIND = {
    splinter: { geo: () => new THREE.BoxGeometry(1, 1, 1), mat: { roughness: 0.9 }, n: 220, size: [[0.16, 0.5], [0.012, 0.03], [0.025, 0.07]], col: [[0.55, 0.42, 0.28], [0.42, 0.3, 0.19], [0.62, 0.5, 0.36]], drag: 0.4, bounce: 0.3, life: [9, 14], dt: ['wood', 3.2, 0.35, true] },
    picket: { geo: () => new THREE.BoxGeometry(1, 1, 1), mat: { roughness: 0.7 }, n: 120, size: [[0.1, 0.38], [0.012, 0.022], [0.04, 0.08]], col: [[0.87, 0.86, 0.82], [0.8, 0.79, 0.75], [0.62, 0.5, 0.36]], drag: 0.4, bounce: 0.3, life: [9, 14], dt: ['woodOld', 1.6, 0.4, true] },
    leaf: { geo: () => { const g = new THREE.PlaneGeometry(1, 1, 1, 1); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setX(i, x * (1 - Math.abs(y) * 0.9)); p.setZ(i, x * x * 0.3); } g.computeVertexNormals(); return g; }, mat: { roughness: 0.8, side: THREE.DoubleSide }, n: 360, size: [[0.05, 0.09], [0.07, 0.13], [1, 1]], col: [[0.2, 0.33, 0.12], [0.26, 0.38, 0.14], [0.17, 0.27, 0.1], [0.32, 0.36, 0.16]], drag: 2.6, bounce: 0.05, life: [8, 13], flutter: true },
    twig: { geo: () => new THREE.CylinderGeometry(0.5, 0.5, 1, 4), mat: { roughness: 0.95 }, n: 140, size: [[0.012, 0.022], [0.15, 0.45], [0.012, 0.022]], col: [[0.3, 0.22, 0.14], [0.24, 0.18, 0.12]], drag: 0.6, bounce: 0.25, life: [9, 14], dt: ['woodOld', 2.0, 0.3, false] },
    plastic: { geo: () => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.5, 0.5, 0, -0.3, -0.45, 0, -0.4, 0, 0.12, 0, 0.5, 0, -0.3, 0, 0, 0.5, 0, 0.12, 0, -0.45, 0, -0.4, 0.5, 0, -0.3, 0, 0.12, 0, 0, 0, 0.5, -0.45, 0, -0.4], 3)); const pa = g.attributes.position.array, uv = []; for (let i = 0; i < pa.length; i += 3) uv.push(pa[i] + 0.5, pa[i + 2] + 0.5 + pa[i + 1]); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals(); return g; }, mat: { roughness: 0.4, side: THREE.DoubleSide }, n: 140, size: [[0.05, 0.14], [0.3, 0.6], [0.05, 0.14]], col: [[0.24, 0.4, 0.25], [0.2, 0.34, 0.22]], drag: 0.5, bounce: 0.45, life: [9, 14], dt: ['plastic', 2.2, 0.3, false] },
    clay: { geo: () => { const g = new THREE.CylinderGeometry(1, 1, 1, 5, 1, true, 0, 1.1); g.translate(0, 0, -1); return g; }, mat: { roughness: 0.85, side: THREE.DoubleSide }, n: 120, size: [[0.05, 0.1], [0.04, 0.1], [0.05, 0.1]], col: [[0.66, 0.34, 0.2], [0.6, 0.3, 0.18], [0.7, 0.4, 0.26]], drag: 0.3, bounce: 0.3, life: [10, 15], dt: ['rough', 1.6, 0.3, false] },
    soil: { geo: () => new THREE.DodecahedronGeometry(0.5, 0), mat: { roughness: 1, flatShading: true }, n: 160, size: [[0.025, 0.06], [0.02, 0.045], [0.025, 0.06]], col: [[0.2, 0.14, 0.09], [0.16, 0.11, 0.07]], drag: 0.3, bounce: 0.1, life: [7, 11] },
    // [fix100] weathered, grey-silvered old wood (fence boards, barn planks, crates left out for years)
    woodOld: { geo: () => new THREE.BoxGeometry(1, 1, 1), mat: { roughness: 0.95 }, n: 140, size: [[0.14, 0.45], [0.012, 0.028], [0.03, 0.08]], col: [[0.52, 0.49, 0.44], [0.44, 0.41, 0.37], [0.58, 0.5, 0.4]], drag: 0.4, bounce: 0.3, life: [9, 14], dt: ['woodOld', 2.6, 0.35, true] },
    metal: { geo: () => new THREE.BoxGeometry(1, 1, 1), mat: { roughness: 0.5, metalness: 0.7 }, n: 60, size: [[0.04, 0.12], [0.004, 0.008], [0.04, 0.1]], col: [[0.2, 0.21, 0.22], [0.45, 0.46, 0.47]], drag: 0.2, bounce: 0.35, life: [9, 14], dt: ['metal', 1.8, 0.25, false] },
  };
  // [fix100] a debris material gets the shared surface-detail tile (tex.js, cached per kind; one clone per pool for its
  // repeat/rotation), its contrast raised so a 20 cm splinter still shows grain and a shard of bin shows scuffs
  function debDetail(m, kind, k, rep, rot) {
    try {
      const t = detailTexture(kind).clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep);
      if (rot) { t.center.set(0.5, 0.5); t.rotation = Math.PI / 2; }
      t.needsUpdate = true; m.map = t;
      m.onBeforeCompile = sh => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#ifdef USE_MAP
        diffuseColor.rgb *= clamp(1.0 - (1.0 - texture2D(map, vMapUv).rgb) * ${k.toFixed(2)}, 0.25, 1.15);
      #endif`); };
      m.customProgramCacheKey = () => 'debDetail' + k;
    } catch (e) { /* no canvas: plain colour */ }
  }
  function debPool(kind) {
    if (DEB[kind]) return DEB[kind];
    const K = DEB_KIND[kind], dmat = new THREE.MeshStandardMaterial(K.mat), im = new THREE.InstancedMesh(K.geo(), dmat, K.n);
    if (K.dt) debDetail(dmat, ...K.dt);   // [fix100] grain / brushed scratches / moulded scuffs instead of flat colour
    im.castShadow = false; im.receiveShadow = true; im.frustumCulled = false; im.count = K.n;
    const z = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < K.n; i++) { im.setMatrixAt(i, z); im.setColorAt(i, dCol.setRGB(1, 1, 1)); }
    scene.add(im);
    const P = { K, im, i: 0, live: 0, d: Array.from({ length: K.n }, () => ({ life: 0, p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(), s: new THREE.Vector3(), rest: false, floor: 0 })) };
    return (DEB[kind] = P);
  }
  // p: where it breaks; dir: the way the blow (or the car) was going; n pieces; power ~0.3 (a knock) .. 2 (a car at speed)
  // spread: how far round the point they start (a fence panel is wide); floor: the ground there (a porch is 0.12)
  // the slot for a new piece: a free one, else one that has lain still a while, else the resting piece nearest its end
  // (never one still in the air unless everything is). A live piece isn't swapped out instantly: it shrinks away
  // over 0.3 s and the new piece starts in its slot after that.
  function debSlot(P) {
    const K = P.K; let best = -1, bl = 1e9;
    for (let n = 0; n < K.n; n++) {
      const i = (P.i + n) % K.n, D = P.d[i]; if (D.pend) continue;
      if (D.life <= 0 || (D.rest && D.life < D.life0 - 3)) { P.i = (i + 1) % K.n; return i; }
      if (D.rest && D.life < bl) { bl = D.life; best = i; }
    }
    if (best < 0) { best = P.i; for (let n = 0; n < K.n && P.d[best].pend; n++) best = (best + 1) % K.n; }
    P.i = (best + 1) % K.n; return best;
  }
  function debStart(P, idx, A) {
    const K = P.K, D = P.d[idx];
    D.p.copy(A.p); D.v.copy(A.v); D.r.set(Math.random() * 6.28, Math.random() * 6.28, Math.random() * 6.28); D.w.set(rnd(14), rnd(14), rnd(14));
    const [a, b] = K.size[0], [c, d] = K.size[1], [e, f] = K.size[2], u = Math.random();
    D.s.set(a + (b - a) * u, c + (d - c) * Math.random(), e + (f - e) * Math.random());
    D.life = D.life0 = K.life[0] + Math.random() * (K.life[1] - K.life[0]); D.rest = false; D.floor = A.floor; D.ph = Math.random() * 6.28; D.fadeOut = 0; D.pend = null;
    const cc = A.tint || K.col[Math.floor(Math.random() * K.col.length)], j = 0.88 + Math.random() * 0.24;
    P.im.setColorAt(idx, dCol.setRGB(cc[0] * j, cc[1] * j, cc[2] * j)); P.im.instanceColor.needsUpdate = true;
  }
  // p: where it breaks; dir: the way the blow (or the car) was going; n pieces; power ~0.3 (a knock) .. 2 (a car at speed)
  // spread: how far round the point they start (a fence panel is wide); floor: the ground there (a porch is 0.12)
  function debris(p, dir, kind = 'splinter', n = 10, power = 1, spread = 0.3, floor = 0, tint = null) {
    const P = debPool(kind), dx = dir ? dir.x : 0, dz = dir ? dir.z : 0;
    for (let k = 0; k < n; k++) {
      const sp = (0.6 + Math.random() * 1.6) * power;
      const A = {
        p: new THREE.Vector3(p.x + rnd(spread), p.y + rnd(spread * 0.5), p.z + rnd(spread)),
        v: new THREE.Vector3(dx * sp * 2.2 + rnd(1.4) * power, (0.8 + Math.random() * 2.4) * Math.min(1.6, power) + 0.4, dz * sp * 2.2 + rnd(1.4) * power),
        floor, tint,
      };
      const idx = debSlot(P), D = P.d[idx];
      if (D.life > 0) { D.pend = A; D.fadeOut = 0.3; }
      else debStart(P, idx, A);
    }
    P.live = P.K.n;
  }
  let debFrame = 0;
  const dq = { x: 0, z: 0, gy: 0 }, mv = new THREE.Vector3();
  const WLD = () => F.world || (typeof window !== 'undefined' && window.ZA && window.ZA.world) || null;
  function debUpdate(dt) {
    const W = WLD(), wallCheck = (++debFrame & 3) === 0;
    // things that move through the litter: you, and anything main.js lists in fx.movers ([{ p, v }], e.g. cars)
    const movers = [];
    { const za = typeof window !== 'undefined' && window.ZA; const pl = za && za.P && za.P.s; if (pl && pl.vel && pl.vel.lengthSq() > 0.25) movers.push({ p: pl.pos, v: pl.vel }); }
    if (F.movers) for (const M of F.movers) if (M && M.p && M.v && M.v.lengthSq() > 0.25) movers.push(M);
    for (const kind in DEB) {
      const P = DEB[kind], K = P.K; if (!P.live) continue;
      let any = 0;
      for (let i = 0; i < K.n; i++) {
        const D = P.d[i]; if (D.life <= 0 && !D.pend) continue;
        D.life -= dt; any++;
        if (D.pend) {   // shrinking away to make room
          D.fadeOut -= dt;
          if (D.fadeOut <= 0) { debStart(P, i, D.pend); }
          else { dQ.setFromEuler(dE.set(D.r.x, D.r.y, D.r.z)); dS.copy(D.s).multiplyScalar(Math.max(0, D.fadeOut / 0.3) * Math.min(1, Math.max(0, D.life / 1.2))); P.im.setMatrixAt(i, dM.compose(D.p, dQ, dS)); continue; }
        }
        if (D.life <= 0) { P.im.setMatrixAt(i, dM.makeScale(0, 0, 0)); continue; }
        // kicked along by a car or your feet
        if (D.rest && movers.length) for (const M of movers) {
          const ex = D.p.x - M.p.x, ez = D.p.z - M.p.z;
          if (ex * ex + ez * ez < 1 && Math.abs(D.p.y - M.p.y) < 1.5) { D.v.set(M.v.x * 0.3 + rnd(0.3), 0.6 + Math.random() * 0.8 * Math.min(1, M.v.length() / 6), M.v.z * 0.3 + rnd(0.3)); D.w.set(rnd(8), rnd(8), rnd(8)); D.rest = false; break; }
        }
        if (!D.rest) {
          D.v.y -= 9.8 * dt; const dr = Math.exp(-K.drag * dt); D.v.x *= dr; D.v.z *= dr; if (K.flutter) { D.v.y *= Math.exp(-K.drag * 0.8 * dt); D.v.x += Math.sin(D.life * 5 + D.ph) * dt * 1.2; D.v.z += Math.cos(D.life * 4 + D.ph) * dt * 1.2; }
          const ox = D.p.x, oz = D.p.z;
          D.p.addScaledVector(D.v, dt); D.r.addScaledVector(D.w, dt);
          // walls: a piece thrown at a house bounces off it instead of ending up inside
          if (wallCheck && W && W.collide && (D.v.x * D.v.x + D.v.z * D.v.z) > 0.01) {
            dq.x = D.p.x; dq.z = D.p.z; dq.gy = D.gnd ?? D.floor;
            try { W.collide(dq, 0.05); } catch (e) { dq.x = D.p.x; dq.z = D.p.z; }
            if (Math.abs(dq.x - D.p.x) + Math.abs(dq.z - D.p.z) > 1e-4) { D.p.x = ox; D.p.z = oz; D.v.x *= -0.3; D.v.z *= -0.3; }
          }
          // the ground where it is now (a splinter off a porch lands on the lawn, not 12 cm above it)
          let gnd = D.floor;
          if (W && W.groundY) { try { gnd = W.groundY(D.p.x, D.p.z, D.p.y + 0.05); } catch (e) { gnd = D.floor; } }
          D.gnd = gnd;
          const fl = gnd + Math.min(D.s.x, D.s.y, D.s.z) * 0.5;
          if (D.p.y < fl) {
            D.p.y = fl; D.v.y *= -K.bounce; D.v.x *= 0.45; D.v.z *= 0.45; D.w.multiplyScalar(0.45);
            if (Math.abs(D.v.y) < 0.5) { D.rest = true; // settle flat: lie on the widest face
              const sx = D.s.x, sy = D.s.y, sz = D.s.z; D.r.set(0, D.r.y, 0);
              if (kind === 'leaf' || kind === 'plastic' || kind === 'clay') D.r.x = -Math.PI / 2 + rnd(0.2);
              else if (sy > sx && sy > sz) D.r.z = Math.PI / 2;   // long along y (a twig): laid down
              D.p.y = gnd + (kind === 'leaf' ? 0.012 : Math.min(sx, sy, sz) * 0.5 + 0.004); }
          }
        }
        // sinking away at the end (into the grass) rather than popping out
        const fade = D.life < 1.2 ? D.life / 1.2 : 1;
        dQ.setFromEuler(dE.set(D.r.x, D.r.y, D.r.z));
        dS.copy(D.s).multiplyScalar(fade);
        P.im.setMatrixAt(i, dM.compose(D.p, dQ, dS));
      }
      P.im.instanceMatrix.needsUpdate = true;
      if (!any) P.live = 0;
    }
  }
  function debClear() { for (const kind in DEB) { const P = DEB[kind]; for (let i = 0; i < P.K.n; i++) { P.d[i].life = 0; P.d[i].pend = null; P.im.setMatrixAt(i, dM.makeScale(0, 0, 0)); } P.im.instanceMatrix.needsUpdate = true; P.live = 0; } }
  // make every pool now (so no material is compiled the moment the first thing breaks)
  for (const k in DEB_KIND) debPool(k);
  // [gfx] the flashlight's beam in the air: a faint soft-edged cone from the lens to what it lights, a little
  // uneven like light through haze, and dust motes drifting through it (lit only inside the cone). Finds the
  // game's torch spotlight in the scene; costs nothing while it's off. Phones: the cone and fewer motes.
  let TORCH = null, torchLook = 0;
  const beamU = { uK: { value: 0 }, uT: { value: 0 } };
  const beamCone = new THREE.Mesh(new THREE.ConeGeometry(1, 1, 32, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false, uniforms: beamU,
      vertexShader: 'varying float vZ; varying vec3 vN; varying vec3 vV; varying vec3 vL; varying float vD; void main(){ vZ = position.z; vL = position; vec4 mv = modelViewMatrix * vec4(position, 1.); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); vD = -mv.z; gl_Position = projectionMatrix * mv; }',
      fragmentShader: NOISE3 + `uniform float uK; uniform float uT; varying float vZ; varying vec3 vN; varying vec3 vV; varying vec3 vL; varying float vD;
        void main(){ float e = abs(dot(normalize(vN), normalize(vV))); float edge = e * e * (3.0 - 2.0 * e);
          float n = n3(vec3(atan(vL.y, vL.x) * 1.6, vZ * 5.0 - uT * 0.35, uT * 0.2));
          float a = uK * pow(1.0 - vZ, 1.4) * smoothstep(0.0, 0.08, vZ) * edge * edge * (0.6 + 0.6 * n) * smoothstep(0.5, 2.2, vD);   // [design] soft at its silhouette, and no frosted slab right in front of your eyes
          gl_FragColor = vec4(vec3(1.0, 0.95, 0.86), a); }` }));
  beamCone.frustumCulled = false; beamCone.visible = false; beamCone.renderOrder = 4; scene.add(beamCone);
  const MOTES = LOW > 1 ? 40 : LOW ? 60 : 140;
  const motes = (() => {
    const g = new THREE.BufferGeometry(), sd = new Float32Array(MOTES * 4), ps = new Float32Array(MOTES * 3);
    for (let i = 0; i < MOTES; i++) { const z = Math.pow(Math.random(), 1.6); sd[i * 4] = rnd(1); sd[i * 4 + 1] = rnd(1); sd[i * 4 + 2] = z; sd[i * 4 + 3] = Math.random() * 100; }
    g.setAttribute('position', new THREE.BufferAttribute(ps, 3)); g.setAttribute('seed', new THREE.BufferAttribute(sd, 4));
    const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: { uK: beamU.uK, uT: beamU.uT, pscale: PSCALE, uS: { value: new THREE.Vector3(1, 1, 1) } },
      vertexShader: `attribute vec4 seed; uniform float uT; uniform float pscale; uniform vec3 uS; uniform float uK; varying float vA;
        void main(){ float ph = seed.w;
          float z = fract(seed.z + uT * 0.012 * (0.5 + fract(ph * 1.7)));
          vec2 xy = seed.xy + vec2(sin(uT * 0.31 + ph), cos(uT * 0.27 + ph * 1.3)) * 0.35;
          float r = length(xy); vA = smoothstep(1.0, 0.55, r) * smoothstep(0.0, 0.06, z) * pow(1.0 - z, 1.2) * (0.55 + 0.45 * sin(uT * 1.7 + ph * 3.0));
          vec3 p = vec3(xy * z, z);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(0.014 * pscale / -mv.z, 1.0, 6.0); vA *= uK * 9.0 * clamp(0.6 / max(-mv.z, 0.2), 0.15, 1.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: 'varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(vec3(1.0, 0.95, 0.85) * vA * smoothstep(0.5, 0.1, d), 1.0); }' }));
    m.frustumCulled = false; m.renderOrder = 4; beamCone.add(m); return m;
  })();
  const bv = new THREE.Vector3();
  function beamUpdate(dt) {
    beamU.uT.value += dt;
    if (!TORCH && (torchLook++ % 60) === 0) for (const o of scene.children) if (o.isSpotLight && Math.abs(o.angle - 0.42) < 0.005 && Math.abs(o.penumbra - 0.5) < 0.01) { TORCH = o; break; }
    const I = TORCH ? TORCH.intensity : 0;
    if (I < 0.5) { beamCone.visible = false; return; }
    const D = TORCH.position.distanceTo(TORCH.target.position), L = Math.min(LOW ? 6 : 9, Math.max(1.2, D + 0.4));
    const rad = L * Math.tan(TORCH.angle) * 0.8;
    beamCone.position.copy(TORCH.position); beamCone.lookAt(bv.copy(TORCH.target.position)); beamCone.scale.set(rad, rad, L);
    // brighter in the dark: the torch is dimmed by day already; a touch less indoors where the room is lit by it
    beamU.uK.value = Math.min(1, I / 90) * (LOW ? 0.18 : 0.26);
    // [mob] a beam with nothing to land on: pointed up past the horizon (into the sky) or at nothing within ~8 m it
    // fades away, instead of a bright solid cone hanging in the air
    { bv.subVectors(TORCH.target.position, TORCH.position); const up = D > 0.01 ? bv.y / D : 0;
      const ss = THREE.MathUtils.smoothstep; beamU.uK.value *= (1 - ss(up, -0.02, 0.22)) * (1 - 0.7 * ss(D, 7, 12)); }   // [mob]
    if (beamU.uK.value < 0.004) { beamCone.visible = false; return; }   // [mob]
    beamCone.visible = true;
  }
  // [mob] dev: the GPU's memory every 30 s of play (textures / geometries / programs), to catch anything that keeps
  // growing. On with ?memlog or ?dbg, or on localhost; kept in window.__memLog too.
  const MEMLOG = (() => { try { const q = new URLSearchParams(location.search); return q.has('memlog') || q.has('dbg') || /^(localhost|127\.0\.0\.1)$/.test(location.hostname); } catch { return false; } })();   // [mob]
  let memT = 0;   // [mob]
  function memLog() {   // [mob]
    const R = typeof window !== 'undefined' && window.ZA && window.ZA.renderer; if (!R) return;
    const m = R.info.memory, e = { t: Math.round(performance.now() / 1000), tex: m.textures, geo: m.geometries, prog: (R.info.programs || []).length };
    (window.__memLog ||= []).push(e); if (window.__memLog.length > 200) window.__memLog.shift();
    console.info(`[mem] textures ${e.tex}  geometries ${e.geo}  programs ${e.prog}`);
  }
  const tv = new THREE.Vector3(), tq = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);
  const F = {
    _noW: 0,
    debris,
    debPools: DEB,   // (for tests)
    get beam() { return { torch: TORCH, cone: beamCone }; },   // [gfx] (for tests)
    lights,
    update(dt, cam) {
      if (!pooled) { pool(); if (!pooled && ++F._noW > 120) { pooled = true; for (const l of fxLights) scene.add(l); } }
      { const wr = typeof window !== 'undefined' && window.ZA && window.ZA.scene && window.ZA.scene.userData.weather, gu = wr ? wr.gustNow || 0 : 0.5; smoke.wx = 0.4 + gu * 0.9; smoke.wz = 0.15 + gu * 0.35; }   /* [wave3] the breeze (same gusts as the rain and the trees) */
      for (let i = afterSmoke.length - 1; i >= 0; i--) { const A = afterSmoke[i]; A.t -= dt; A.e -= dt; if (A.t <= 0) { afterSmoke.splice(i, 1); continue; }   // [design]
        if (A.e <= 0) { A.e = LOW ? 0.3 : 0.1; const d = 0.1 + 0.08 * (1 - A.t / 4); smoke.emit(A.x + rnd(0.8 * A.k), A.y + 0.3, A.z + rnd(0.8 * A.k), rnd(0.4) + 0.3, 1.6 + Math.random() * 1.4, rnd(0.4), 5 + Math.random() * 3, 0.9 * A.k, 4 * A.k, d, d * 0.95, d * 0.9, 0.62 * Math.min(1, A.t), -0.12, 0.25); if (A.t > 2.5 && !LOW && Math.random() < 0.5) glow.emit(A.x + rnd(0.6), A.y + 0.05, A.z + rnd(0.6), rnd(0.1), 0.8 + Math.random(), rnd(0.1), 0.3 + Math.random() * 0.2, 0.5, 0.1, 1, 0.45, 0.12, 0.8, -0.6, 1.5, true); } }
      glow.update(dt); smoke.update(dt); bits.update(dt); streaks.update(dt); debUpdate(dt); holeUpdate(dt); beamUpdate(dt);   // [gfx] streaks, flashlight beam
      if (MEMLOG && (memT += dt) >= 30) { memT = 0; memLog(); }   // [mob]
      if (!F._lights) { F._lights = {}; scene.traverse(o => { if (o.isHemisphereLight) F._lights.hemi = o; else if (o.isDirectionalLight && o.castShadow) F._lights.sun = o; }); }
      { const { hemi, sun } = F._lights, a = AMB.value; a.setRGB(0.12, 0.12, 0.13);
        if (hemi) a.setRGB(hemi.color.r, hemi.color.g, hemi.color.b).multiplyScalar(hemi.intensity * 1.1);
        if (sun) { a.r += sun.color.r * sun.intensity * 0.2; a.g += sun.color.g * sun.intensity * 0.2; a.b += sun.color.b * sun.intensity * 0.2; }
        const fire = held.reduce((m, h) => Math.max(m, h.cur), 0) * 0.02;   // a fire nearby lights its own smoke orange
        a.r = Math.min(1.0, Math.max(0.1, a.r + fire)); a.g = Math.min(1.0, Math.max(0.1, a.g + fire * 0.55)); a.b = Math.min(1.0, Math.max(0.1, a.b + fire * 0.2)); }
      for (const L of lights) { if (L.t > 0) { L.t -= dt; L.l.intensity = Math.max(0, L.t / L.dur) ** 1.5 * L.peak; } else if (L.l.intensity) L.l.intensity = 0; }
      for (const H of held) {
        if (H.hold > 0) { H.hold -= dt; const tgt = H.peak * (0.75 + 0.45 * Math.random()); H.cur += (tgt - H.cur) * Math.min(1, dt * 18); }
        else { H.cur *= Math.exp(-dt * 6); if (H.cur < 0.02) { H.cur = 0; H.key = null; H.peak = 0; } }
        H.l.intensity = H.cur;
      }
      for (const f of flashes) if (f.t > 0) { f.t -= dt; if (f.t <= 0) f.g.visible = false; }
      for (const T of tracers) {
        if (!T.m.visible) continue;
        T.s += dt * T.speed;
        const head = Math.min(T.s, T.L), tail = Math.max(0, head - T.len);
        if (T.s - T.len > T.L) { T.m.visible = false; continue; }
        T.m.position.copy(T.o).addScaledVector(T.d, head);
        T.m.scale.set(T.w, T.w, Math.max(0.01, head - tail));
      }
      for (const s of shells) {
        if (s.life <= 0) continue;
        s.life -= dt; if (s.life <= 0) { s.m.visible = false; continue; }
        if (s.rest) continue;
        s.v.y -= 9.8 * dt; s.m.position.addScaledVector(s.v, dt); s.m.rotation.x += s.w.x * dt; s.m.rotation.y += s.w.y * dt; s.m.rotation.z += s.w.z * dt;
        if (s.m.position.y < (s.fl || 0) + 0.005) { s.m.position.y = (s.fl || 0) + 0.005; s.v.y *= -0.35; s.v.x *= 0.5; s.v.z *= 0.5; s.w.multiplyScalar(0.5); s.bounced++; if (s.bounced === 1 && F.onShellLand) F.onShellLand(s.m.position, !!s.big); if (Math.abs(s.v.y) < 0.4) { s.rest = true; s.m.rotation.set(0, Math.random() * 6, Math.PI / 2 * (Math.random() < 0.5 ? 0 : 1)); s.m.rotation.x = 0; } }
      }
      for (const c of chunks) {
        if (c.life <= 0) continue;
        c.life -= dt; if (c.life <= 0) { c.m.visible = false; continue; }
        c.v.y -= 9.8 * dt; c.m.position.addScaledVector(c.v, dt); c.m.rotation.x += c.w.x * dt; c.m.rotation.y += c.w.y * dt;
        if (c.m.position.y < 0.05) { c.m.position.y = 0.05; c.v.y *= -0.25; c.v.x *= 0.5; c.v.z *= 0.5; c.w.multiplyScalar(0.4); }
        if (c.life < 0.6) { if (!c.s0) c.s0 = c.m.scale.clone(); c.m.scale.copy(c.s0).multiplyScalar(c.life / 0.6); } else c.s0 = null;   // [design] keeps its shape as it sinks
        if (Math.random() < 0.3 && c.v.lengthSq() > 4) smoke.emit(c.m.position.x, c.m.position.y, c.m.position.z, 0, 0.2, 0, 0.8, 0.15, 0.5, 0.18, 0.16, 0.14, 0.5, -0.1, 1);
      }
      for (const B of balls) {
        if (B.t >= 1) continue;
        B.t += dt / 0.55;
        const k = Math.min(1, B.t);
        B.b.scale.setScalar(B.size * (0.45 + Math.sqrt(k) * 0.95)); B.b.material.uniforms.opacity.value = (1 - k * k) * 0.95; B.b.material.uniforms.uK.value = k;   // [gfx]
        B.r.scale.setScalar(B.size * (0.5 + Math.sqrt(k) * 4.5)); B.r.material.uniforms.opacity.value = (1 - k) * 0.2; B.r.material.uniforms.uFire.value = Math.max(0, 1 - k * 3) * 0.25;
        { const fk = Math.min(1, B.t * 4.5); B.fl.visible = fk < 1; B.fl.material.opacity = (1 - fk) ** 2 * 0.85; B.fl.scale.setScalar(B.size * (2.4 + fk * 4)); }
        if (k >= 1) { B.b.visible = false; B.r.visible = false; B.fl.visible = false; }
      }
      void cam;
    },
    muzzle(p, dir, size = 1, light = true) {
      const f = flashes[fi++ % flashes.length];
      f.g.position.copy(p); tq.setFromUnitVectors(Z, dir); f.g.quaternion.copy(tq); f.g.rotateZ(Math.random() * 6.28);
      const s = (0.22 + Math.random() * 0.12) * size; f.g.scale.set(s, s, s * (1.2 + Math.random()));
      f.g.visible = true; f.t = 0.035;
      if (light) flashLight(p, 6 * size, 0.06, 9 * size);
      for (let i = 0; i < 4 * size; i++) smoke.emit(p.x, p.y, p.z, dir.x * 1.5 + rnd(0.3), dir.y * 1.5 + 0.3 + rnd(0.2), dir.z * 1.5 + rnd(0.3), 0.9 + Math.random() * 0.6, 0.06, 0.45 * size, 0.7, 0.68, 0.64, 0.18, -0.15, 2.2);
      for (let i = 0; i < 3; i++) glow.emit(p.x, p.y, p.z, dir.x * 8 + rnd(2), dir.y * 8 + rnd(2), dir.z * 8 + rnd(2), 0.06, 0.04, 0.01, 1, 0.7, 0.3, 1, 0, 0);
    },
    tracer(o, d, L, { speed = 420, w = 1, len = 4 } = {}) {
      const T = tracers[ti++ % tracers.length];
      T.o.copy(o); T.d.copy(d); T.L = L; T.s = Math.random() * 4; T.speed = speed; T.w = w; T.len = len;
      tq.setFromUnitVectors(Z, d); T.m.quaternion.copy(tq);
      T.m.visible = true;
    },
    // kind: false/'pistol' a 9mm case, true/'hull' a red shotgun hull, 'rifle' a long rifle case
    shell(p, dir, red = false) {
      const s = shells[si++ % shells.length], hull = red === true || red === 'hull', rifle = red === 'rifle';
      s.m.material = hull ? shellRed : shellMat; s.big = hull || rifle;
      if (hull) s.m.scale.set(2.6, 2.4, 2.4); else if (rifle) s.m.scale.set(2.9, 1.35, 1.35); else s.m.scale.setScalar(1);
      s.m.position.copy(p); s.v.copy(dir).multiplyScalar(2 + Math.random() * 1.5); s.v.y += 1.5 + Math.random();
      s.w.set(rnd(30), rnd(30), rnd(30)); s.life = 6; s.rest = false; s.bounced = 0; s.m.visible = true; s.fl = floorAt(p) || 0;   /* [design] lands on the floor you're standing on (a porch, a sidewalk, upstairs), not at street level under it */
    },
    impact(p, n, mat = 'dirt', big = 1, opt = null) {
      const c = surf[mat] || surf.dirt;
      if (mat !== 'flesh' && !(opt && opt.nohole)) hole(p, n, mat, big);   // [realism]
      if (mat === 'metal' || mat === 'barrel' || mat === 'alu') {
        for (let i = 0; i < 4 * big; i++) glow.emit(p.x, p.y, p.z, n.x * 3 + rnd(3), n.y * 3 + rnd(3) + 1, n.z * 3 + rnd(3), 0.15 + Math.random() * 0.25, 0.03, 0.01, 1, 0.8, 0.45, 1, 9.8, 0.5);
        spray(p, Math.round(12 * big), n.x * 4, n.y * 4 + 1, n.z * 4, 3, 2, 0.3);   // [design] shorter-lived   // [gfx] a spray of streaking sparks
        glow.emit(p.x + n.x * 0.03, p.y + n.y * 0.03, p.z + n.z * 0.03, 0, 0, 0, 0.06, 0.35, 0.1, 1, 0.9, 0.6, 1, 0, 0);   // [gfx] the hit flash
        flashLight(p, 1.5, 0.04, 4, 0xffd090);
        for (let i = 0; i < 2; i++) smoke.emit(p.x + n.x * 0.04, p.y + n.y * 0.04, p.z + n.z * 0.04, n.x * 0.6 + rnd(0.2), n.y * 0.6 + 0.3, n.z * 0.6 + rnd(0.2), 0.6 + Math.random() * 0.4, 0.05, 0.22 * big, 0.22, 0.21, 0.2, 0.35, -0.1, 3);   // [design] a whiff of dark smoke
        for (let i = 0; i < 3 * big; i++) bits.emit(p.x, p.y, p.z, n.x * 2 + rnd(1.2), n.y * 2 + 1 + Math.random(), n.z * 2 + rnd(1.2), 0.5 + Math.random() * 0.4, 0.012, 0.01, 0.3, 0.3, 0.31, 1, 9.8, 0.5);   // [design] flakes of paint / metal
        return;   // [design] metal doesn't throw a pale dust cloud (it read as a glowing ball at night)
      }
      if (mat === 'flesh') {
        for (let i = 0; i < 6; i++) smoke.emit(p.x, p.y, p.z, n.x * 1 + rnd(0.5), rnd(0.5), n.z * 1 + rnd(0.5), 0.5, 0.05, 0.25, 0.45, 0.42, 0.36, 0.35, 0, 3);
        return;
      }
      const soft = mat === 'dirt' || mat === 'grass' || mat === 'mud' || mat === 'sand';
      /* [wave3] the hit kicks a fast little jet of dust straight off the surface that stops dead in the air, then drifts */
      for (let i = 0; i < (soft ? 4 : 3); i++) { const sp = 3 + Math.random() * 4; smoke.emit(p.x + n.x * 0.03, p.y + n.y * 0.03, p.z + n.z * 0.03, n.x * sp + rnd(0.6), n.y * sp + rnd(0.6) + 0.3, n.z * sp + rnd(0.6), 0.5 + Math.random() * 0.5, 0.05, 0.3 * big, Math.min(1, c[0] * 1.15), Math.min(1, c[1] * 1.15), Math.min(1, c[2] * 1.15), 0.6, -0.05, 7); }
      if (!soft && mat !== 'glass') glow.emit(p.x + n.x * 0.02, p.y + n.y * 0.02, p.z + n.z * 0.02, 0, 0, 0, 0.04, 0.12, 0.04, 0.5, 0.45, 0.38, 0.6, 0, 0);   /* [wave3] a pale wink of powdered stone at the moment of the hit */
      for (let i = 0; i < (soft ? 9 : 6) * big; i++) bits.emit(p.x, p.y, p.z, n.x * 2.5 + rnd(1.5), n.y * 2.5 + 1.5 + Math.random() * (soft ? 3 : 1.5), n.z * 2.5 + rnd(1.5), 0.6 + Math.random() * 0.5, 0.025, 0.02, c[0] * 0.8, c[1] * 0.8, c[2] * 0.8, 1, 9.8, 0.4);
      for (let i = 0; i < (soft ? 5 : 4) * big; i++) smoke.emit(p.x + n.x * 0.05, p.y + n.y * 0.05, p.z + n.z * 0.05, n.x * 0.9 + rnd(0.4), n.y * 0.9 + 0.4 + rnd(0.3), n.z * 0.9 + rnd(0.4), 0.9 + Math.random() * 0.9, 0.1, 0.55 * big, c[0], c[1], c[2], 0.55, -0.1, 2.0);
      if (mat === 'wood' || mat === 'plank' || mat === 'paper') for (let i = 0; i < 5; i++) bits.emit(p.x, p.y, p.z, n.x * 2 + rnd(1.5), rnd(1.5) + 1, n.z * 2 + rnd(1.5), 0.8, 0.035, 0.02, 0.7, 0.58, 0.4, 1, 9.8, 0.6);
    },
    explosion(p, power = 1, opts = {}) {
      { const fy = floorAt(p); scorch.setMatrixAt(sci, hM.compose(hS.set(p.x, fy + 0.02, p.z), hq2.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6.28), new THREE.Vector3(2.6 * power, 1, 2.6 * power))); scorch.instanceMatrix.needsUpdate = true; scorch.visible = true; sci = (sci + 1) % SC_N;
        afterSmoke.push({ x: p.x, y: fy, z: p.z, t: LOW ? 2.5 : 4, e: 0, k: power }); if (afterSmoke.length > 4) afterSmoke.shift(); }   // [design] scorch + lingering smoke
      const B = balls[bi++ % balls.length]; B.t = 0; B.size = 1.8 * power; B.b.position.copy(p); B.b.position.y = Math.max(p.y, 0.6 * power); B.r.position.set(p.x, floorAt(p) + 0.06, p.z); B.b.visible = true; B.r.visible = true;
      B.b.material.uniforms.uSeed.value = Math.random() * 50; B.fl.position.copy(B.b.position); B.fl.visible = true;   // [gfx]
      // [gfx] rolling fire: big billows of flame that boil up and cool to red, then the sparks and burning bits
      for (let i = 0; i < 22 * power; i++) { const a = Math.random() * 6.28, r = Math.random() * 1.2 * power; glow.emit(p.x + Math.cos(a) * r, p.y + 0.4 + Math.random() * power, p.z + Math.sin(a) * r, Math.cos(a) * (1 + Math.random() * 3), 2 + Math.random() * 4 * power, Math.sin(a) * (1 + Math.random() * 3), 0.5 + Math.random() * 0.5, 1.4 * power, 3.6 * power, 1, 0.6 + Math.random() * 0.25, 0.22, 0.3, -1.5, 2.5); }
      spray(tv.set(p.x, p.y + 0.4, p.z), Math.round(60 * power), 0, 4, 0, 11 * power, 9 * power, 1.4);
      flashLight(tv.copy(p).setY(p.y + 1.2), 60 * power, 0.35, 34 * power, 0xffa050);
      for (let i = 0; i < 70 * power; i++) { const a = Math.random() * 6.28, u = Math.random(), sp = 3 + Math.random() * 9 * power; glow.emit(p.x, p.y + 0.3, p.z, Math.cos(a) * sp * (1 - u * 0.5), Math.random() * 7 * power, Math.sin(a) * sp * (1 - u * 0.5), 0.25 + Math.random() * 0.45, 0.4 * power, 0.9 * power, 1, 0.5 + Math.random() * 0.3, 0.12, 1, 2, 3); }
      for (let i = 0; i < 26 * power; i++) glow.emit(p.x, p.y + 0.2, p.z, rnd(12), 3 + Math.random() * 14, rnd(12), 0.6 + Math.random() * 0.8, 0.05, 0.02, 1, 0.75, 0.35, 1, 9.8, 0.3);
      // the smoke column rises and spreads, dirt rains back down
      for (let i = 0; i < (LOW ? 45 : 64) * power; i++) { const a = Math.random() * 6.28, r = Math.random() * 2 * power;   /* [gfx] a thicker column on desktop */ smoke.emit(p.x + Math.cos(a) * r, p.y + 0.3 + Math.random() * 1.5 * power, p.z + Math.sin(a) * r, Math.cos(a) * (1 + Math.random() * 3), 1.5 + Math.random() * 5 * power, Math.sin(a) * (1 + Math.random() * 3), 3 + Math.random() * 4, 0.8 * power, 3.5 * power, 0.16 + Math.random() * 0.06, 0.14 + Math.random() * 0.05, 0.12, 0.75, -0.25, 0.9); }
      const dc = surf[opts.mat || 'dirt'] || surf.dirt;
      for (let i = 0; i < 60 * power; i++) bits.emit(p.x + rnd(0.6), p.y + 0.2, p.z + rnd(0.6), rnd(7), 4 + Math.random() * 10 * power, rnd(7), 1.2 + Math.random() * 1.2, 0.06, 0.04, dc[0] * 0.6, dc[1] * 0.6, dc[2] * 0.6, 1, 9.8, 0.2);
      for (let i = 0; i < 12 * power; i++) {
        const c = chunks[ci++ % chunks.length]; c.m.position.set(p.x + rnd(0.4), p.y + 0.3, p.z + rnd(0.4)); c.v.set(rnd(9), 5 + Math.random() * 9, rnd(9)).multiplyScalar(Math.sqrt(power)); c.w.set(rnd(15), rnd(15), 0); c.life = 2.5 + Math.random() * 2; c.size = 0.35 + Math.random() * 0.8; c.m.scale.set(c.size * (0.7 + Math.random() * 0.8), c.size * (0.45 + Math.random() * 0.5), c.size * (0.7 + Math.random() * 0.8)); c.m.material = chunkMats[(Math.random() * chunkMats.length) | 0]; c.m.visible = true;   /* [design] flat, broken pieces in the ground's own colours (not black balls) */
      }
    },
    smokePuff(p, n = 1, s = 1, dark = 0.2) { for (let i = 0; i < n; i++) smoke.emit(p.x + rnd(0.4), p.y, p.z + rnd(0.4), rnd(0.3) + 0.4, 1.2 + Math.random() * 1.2, rnd(0.3), 5 + Math.random() * 4, 0.6 * s, 3.2 * s, dark, dark * 0.95, dark * 0.9, 0.55, -0.15, 0.3); },
    fire(p, n = 1) { for (let i = 0; i < n; i++) glow.emit(p.x + rnd(0.35), p.y, p.z + rnd(0.35), rnd(0.2), 1 + Math.random() * 1.2, rnd(0.2), 0.4 + Math.random() * 0.4, 0.45, 0.1, 1, 0.45 + Math.random() * 0.3, 0.1, 0.85, -1, 1.5, true); },   // [gfx] flame tongues
    column(p) { smoke.emit(p.x + rnd(4), p.y, p.z + rnd(4), rnd(0.6) + 1.2, 4 + Math.random() * 3, rnd(0.6), 22 + Math.random() * 8, 8, 40, 0.18, 0.17, 0.16, 0.6, -0.05, 0.05); },
    rocketTrail(p, d) {
      glow.emit(p.x, p.y, p.z, -d.x * 4 + rnd(0.6), -d.y * 4 + rnd(0.6), -d.z * 4 + rnd(0.6), 0.08, 0.25, 0.05, 1, 0.7, 0.3, 1, 0, 0);
      smoke.emit(p.x, p.y, p.z, rnd(0.3), rnd(0.3) + 0.2, rnd(0.3), 1.6 + Math.random(), 0.15, 1.2, 0.7, 0.68, 0.64, 0.45, -0.1, 1.2);
    },
    backblast(p, d) { for (let i = 0; i < 30; i++) smoke.emit(p.x, p.y, p.z, d.x * (4 + Math.random() * 6) + rnd(1.5), d.y * 4 + rnd(1) + 0.5, d.z * (4 + Math.random() * 6) + rnd(1.5), 1.2 + Math.random() * 1.2, 0.2, 1.6, 0.6, 0.58, 0.55, 0.5, -0.1, 2.5); flashLight(p, 10, 0.12, 10); },
    // [design] a road flare burning: a fierce red-white jet of flame and a pink-lit plume (the flare lights its own smoke)
    flare(p, k = 1) { glow.emit(p.x + rnd(0.02), p.y + 0.03, p.z + rnd(0.02), rnd(0.15), 0.9 + Math.random() * 0.7, rnd(0.15), 0.14 + Math.random() * 0.12, 0.22 * k, 0.05, 1, 0.32, 0.26, 1, -0.5, 2, true); glow.emit(p.x, p.y + 0.02, p.z, 0, 0.1, 0, 0.08, 0.16, 0.08, 1, 0.85, 0.8, 1, 0, 0); if (Math.random() < 0.4) glow.emit(p.x, p.y + 0.1, p.z, 0, 0.05, 0, 0.25, 0.9 * k, 1.1 * k, 1, 0.12, 0.08, 0.14, 0, 0);   /* a red halo round it */
      if (Math.random() < 0.5) smoke.emit(p.x + rnd(0.05), p.y + 0.2, p.z + rnd(0.05), rnd(0.15), 0.9 + Math.random() * 0.5, rnd(0.15), 3 + Math.random() * 2, 0.15, 1.6, 0.72, 0.42, 0.44, 0.34, -0.12, 0.6); },
    // [design] dust / spray blown out along the ground (a rotor's downwash): fast, low, slowing as it spreads
    blow(p, vx, vz, c = [0.5, 0.46, 0.4], s = 1) { smoke.emit(p.x, p.y + 0.05, p.z, vx, 0.15 + Math.random() * 0.35, vz, 1.1 + Math.random() * 0.9, 0.3 * s, 1.5 * s, c[0], c[1], c[2], 0.42, -0.06, 1.6); },
    // [design] water thrown up (a bow wave, a hull slapping, rotor spray): drops that arc and fall, and a little mist
    splash(p, vx, vy, vz, n = 5, s = 1) { for (let i = 0; i < n; i++) bits.emit(p.x + rnd(0.1), p.y, p.z + rnd(0.1), vx * (0.6 + Math.random() * 0.6) + rnd(0.5), vy * (0.6 + Math.random() * 0.6), vz * (0.6 + Math.random() * 0.6) + rnd(0.5), 0.5 + Math.random() * 0.4, 0.02 * s, 0.012 * s, 0.8, 0.84, 0.86, 0.85, 9.8, 0.3); smoke.emit(p.x, p.y + 0.1, p.z, vx * 0.4, 0.4 + vy * 0.2, vz * 0.4, 0.8 + Math.random() * 0.6, 0.2 * s, 0.9 * s, 0.86, 0.9, 0.92, 0.3, -0.1, 1.8); },
    // [design] tyre smoke: a thick white roll that stays low, trails off behind the wheel and spreads before it lifts
    tyreSmoke(p, vx = 0, vz = 0, k = 1) { if (LOW) k *= 0.7; smoke.emit(p.x + rnd(0.12), p.y + 0.12, p.z + rnd(0.12), vx * 0.3 + rnd(0.4), 0.2 + Math.random() * 0.35, vz * 0.3 + rnd(0.4), 2.2 + Math.random() * 1.4, 0.35, 2.4 * k, 0.84, 0.84, 0.83, 0.5 * Math.min(1, k), -0.08, 1.1); },
    dust(p, n = 6, c = [0.36, 0.3, 0.22], s = 0.5) { for (let i = 0; i < n; i++) smoke.emit(p.x + rnd(0.3), p.y + 0.05, p.z + rnd(0.3), rnd(0.8), 0.3 + Math.random() * 0.6, rnd(0.8), 1.2 + Math.random(), s * 0.3, s, c[0], c[1], c[2], 0.35, -0.2, 2); },
    // a hit: a spray of dark droplets thrown along the blow, a fine red mist, drops falling to the ground
    blood(p, d, amt = 1) {
      const dx = d ? d.x : 0, dy = d ? d.y : 0, dz = d ? d.z : 0;
      /* [wave3] real blood: dark arterial red to near-black drops (not one bright red), big and small, thrown along the blow */
      for (let i = 0; i < 22 * amt; i++) { const k = 0.8 + Math.random() * 2.6, dk = 0.55 + Math.random() * 0.45, big = Math.random() < 0.2; bits.emit(p.x, p.y, p.z, dx * k * 1.4 + rnd(1.3), dy * k + rnd(1) + 0.6, dz * k * 1.4 + rnd(1.3), 0.5 + Math.random() * 0.5, big ? 0.026 + Math.random() * 0.014 : 0.009 + Math.random() * 0.012, big ? 0.02 : 0.006, (Math.random() < 0.3 ? 0.2 : 0.34) * dk, (Math.random() < 0.3 ? 0.03 : 0.018) * dk, 0.016 * dk, 1, 9.8, big ? 0.15 : 0.35); }   // [blood] [design] dark arterial crimson (#5a0a0a-#8a1010), some near-black, finer
      for (let i = 0; i < 4 * amt; i++) bits.emit(p.x + rnd(0.06), p.y - 0.03, p.z + rnd(0.06), dx * 0.3 + rnd(0.15), -0.2 - Math.random() * 0.4, dz * 0.3 + rnd(0.15), 0.45 + Math.random() * 0.3, 0.02, 0.016, 0.24, 0.015, 0.014, 1, 9.8, 0.1);   /* [wave3] drips running straight off the wound */
      for (let i = 0; i < 5 * amt; i++) smoke.emit(p.x + rnd(0.05), p.y + rnd(0.05), p.z + rnd(0.05), dx * 1.1 + rnd(0.4), dy * 0.5 + rnd(0.3), dz * 1.1 + rnd(0.4), 0.3 + Math.random() * 0.3, 0.04, 0.22 * amt, 0.27, 0.025, 0.022, 0.42, 0.5, 4);   /* [wave3] a darker, tighter mist [design] deep crimson, not red paint */
      if (F.onBlood) F.onBlood(p, d, amt);
    },
    // a thrown bottle shattering: glints of glass
    glass(p) { for (let i = 0; i < 26; i++) bits.emit(p.x, p.y + 0.05, p.z, rnd(2.5), 1 + Math.random() * 2.5, rnd(2.5), 0.5 + Math.random() * 0.5, 0.02, 0.012, 0.55, 0.7, 0.6, 1, 9.8, 0.4); for (let i = 0; i < 4; i++) glow.emit(p.x, p.y + 0.05, p.z, rnd(1.5), 1 + Math.random() * 1.5, rnd(1.5), 0.25, 0.02, 0.01, 0.8, 0.9, 0.9, 0.6, 9.8, 0.4); },
    // a pool of burning fuel
    flames(p, r = 1.5, n = 3) {
      // tongues of flame: they lick up fast from the fuel and die within half a metre or so (not floating orbs),
      // the hottest yellow low in the middle, deep orange at the tips
      for (let i = 0; i < n * (LOW ? 2 : 3); i++) { const a = Math.random() * 6.28, q = Math.sqrt(Math.random()) * r, edge = q / Math.max(0.1, r);   /* [design] desktop: a denser bed of tongues */ glow.emit(p.x + Math.cos(a) * q, p.y + 0.04, p.z + Math.sin(a) * q, rnd(0.12), 1.6 + Math.random() * 1.8 * (1 - edge * 0.5), rnd(0.12), 0.25 + Math.random() * 0.3 * (1.2 - edge), 0.8 + Math.random() * 0.6 * (1.2 - edge), 0.34, 1, 0.38 + (1 - edge) * 0.3 + Math.random() * 0.12, 0.06, 0.6, -0.8, 2.2, true); }
      if (Math.random() < (LOW ? 0.3 : 0.8)) { const a = Math.random() * 6.28, q = Math.sqrt(Math.random()) * r * 0.7; glow.emit(p.x + Math.cos(a) * q, p.y + 0.1, p.z + Math.sin(a) * q, 0, 0.3, 0, 0.3 + Math.random() * 0.2, r * (LOW ? 0.8 : 1.0), r * 0.6, 1, 0.55, 0.14, 0.45, 0, 1); }   /* [design] the burning bed under the tongues: one fire, not loose flames */
      if (Math.random() < 0.7) { const a = Math.random() * 6.28, q = Math.random() * r * 0.45; glow.emit(p.x + Math.cos(a) * q, p.y + 0.03, p.z + Math.sin(a) * q, rnd(0.08), 0.9 + Math.random() * 0.8, rnd(0.08), 0.18 + Math.random() * 0.14, 0.55 + Math.random() * 0.3, 0.15, 1, 0.82, 0.45, 0.7, -0.6, 2.5, true); }   /* [wave3] the white-yellow heart low in the fire */
      if (Math.random() < 0.5) glow.emit(p.x + rnd(r * 0.3), p.y + 0.3, p.z + rnd(r * 0.3), 0, 0.4, 0, 0.5, r * 2.4, r * 2.8, 1, 0.42, 0.1, 0.1, 0, 0);   /* [gfx] the heat glow round the fire */ if (Math.random() < 0.3 * n) { const a = Math.random() * 6.28, q = Math.random() * r * 0.8; glow.emit(p.x + Math.cos(a) * q, p.y + 0.3, p.z + Math.sin(a) * q, rnd(0.6), 1.5 + Math.random() * 2, rnd(0.6), 1.2 + Math.random() * 1.2, 0.035, 0.02, 1, 0.55, 0.15, 1, -0.4, 0.8); }   /* [gfx] embers */ if (Math.random() < 0.35 + Math.min(0.2, r * 0.08)) { const sd = 0.06 + Math.random() * 0.08; smoke.emit(p.x + rnd(r * 0.6), p.y + 1.1 + Math.random() * 0.4, p.z + rnd(r * 0.6), rnd(0.3), 1.6 + Math.random(), rnd(0.3), 3 + Math.random() * 2.5, 0.4, 2.2 + Math.random() * 0.8, sd, sd * 0.92, sd * 0.85, 0.6, -0.15, 0.4); }   /* [wave3] sootier, uneven smoke */ holdLight(p, tv.set(p.x, p.y + 0.6, p.z), 4 + r * 2.5, 5 + r * 2.2, 0xff7a2a); },
    // a small flame on a rag or a wick: a few tight tongues of fire and a thread of smoke
    torch(p, s = 1) {
      for (let i = 0; i < 2; i++) glow.emit(p.x + rnd(0.015), p.y, p.z + rnd(0.015), rnd(0.08), 0.5 + Math.random() * 0.5, rnd(0.08), 0.18 + Math.random() * 0.16, 0.13 * s, 0.03 * s, 1, 0.5 + Math.random() * 0.25, 0.12, 0.9, -0.6, 1.5, true);   // [gfx]
      if (Math.random() < 0.25) smoke.emit(p.x, p.y + 0.08, p.z, rnd(0.05), 0.5 + Math.random() * 0.3, rnd(0.05), 1 + Math.random() * 0.6, 0.03, 0.22, 0.12, 0.11, 0.1, 0.35, -0.1, 1);
    },
    holdLight,
    dropLight,
    sparks(p, n = 10) { for (let i = 0; i < Math.ceil(n / 3); i++) glow.emit(p.x, p.y, p.z, rnd(3), Math.random() * 3, rnd(3), 0.3, 0.03, 0.01, 1, 0.8, 0.4, 1, 9.8, 0.5); spray(p, n, 0, 0.5, 0, 3.5, 2.5, 0.5); },   // [gfx] streaks
    clear() { debClear(); for (let i = 0; i < HOLE_N; i++) { holeD[i].s = 0; holes.setMatrixAt(i, hM.makeScale(0, 0, 0)); } holes.instanceMatrix.needsUpdate = true; holeLive = 0; afterSmoke.length = 0; { const z1 = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < SC_N; i++) scorch.setMatrixAt(i, z1); scorch.instanceMatrix.needsUpdate = true; } { const z0 = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < GH_N; i++) gHoles.setMatrixAt(i, z0); gHoles.instanceMatrix.needsUpdate = true; } for (const P of [glow, smoke, bits]) { P.L.fill(0); P.dirty = true; } streaks.clear(); for (const s of shells) { s.life = 0; s.m.visible = false; } for (const c of chunks) { c.life = 0; c.m.visible = false; } for (const T of tracers) T.m.visible = false; for (const H of held) { H.hold = 0; H.cur = 0; H.key = null; H.l.intensity = 0; } },
  };
  return F;
}
