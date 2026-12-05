// Zombie_Apocalypse — weather. Rain: a box of falling streaks that follows the camera, moved entirely on the GPU.
// Each drop is a thin camera-facing quad (not a GL line, which is always 1 hairline pixel), leaning with the gusting
// wind; drops splash on the ground (a little crown + a ripple ring) and never fall inside the house you're in or under
// a porch / canopy (world.rainRoofs). Desert maps also get a sandstorm about once a day and a heat-haze shimmer at noon.
import * as THREE from 'three';
import { tier } from './tex.js';
import { PSCALE } from './fx.js';   // [wave3] dust motes: point size in pixels per metre at 1 m
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';   // [extra-i]
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';   // [content] snow on the cars

// how soaked people out in the rain are, 0..1 (people.js / zombies.js: lower skin & cloth roughness by 0.3 * wetK.value)
export const wetK = { value: 0 };
// gusts: a slow, irregular 0..1 swell (world.js can feed the same value into the foliage wind)
export function gust(t) { return 0.5 + 0.5 * Math.sin(t * 0.21) * Math.sin(t * 0.077 + 1.3); }

const SHELTER = `
  uniform vec4 house;    // x, z, cos(yaw), sin(yaw) of the house you're in (w = 2: none)
  uniform vec2 houseHalf;
  uniform vec4 roofs[8]; // porches, canopies: centre x, z, half width, half depth (axis aligned; hw = 0: unused)
  uniform float roofY[8];
  float sheltered(vec3 p){
    if (house.w < 1.5) {
      vec2 d = p.xz - house.xy;
      vec2 l = vec2(d.x * house.z - d.y * house.w, d.x * house.w + d.y * house.z);
      if (abs(l.x) < houseHalf.x + 0.4 && abs(l.y) < houseHalf.y + 0.4) return 1.0;
    }
    for (int i = 0; i < 8; i++) {
      vec4 R = roofs[i];
      if (R.z > 0.0 && p.y < roofY[i] && abs(p.x - R.x) < R.z && abs(p.z - R.y) < R.w) return 1.0;
    }
    return 0.0;
  }`;
const VS = `
  attribute vec4 drop;   // per drop: x, y, z inside the box, w: random 0..1
  uniform float time, box, height, speed, len, wk;   /* [wave3] wk: streak width per metre away */
  uniform vec3 cam; uniform vec2 wind;
  varying float vA; varying vec2 vUv;
  ${SHELTER}
  void main(){
    float y = mod(drop.y - time * speed * (0.9 + drop.w * 0.2), height);
    vec2 xz = cam.xz + mod(drop.xz - cam.xz + box * 0.5, box) - box * 0.5;
    vec3 top = vec3(xz.x, cam.y - height * 0.35 + y, xz.y);
    /* [wave3] each drop leans a little its own way: a gust isn't one rigid sheet of parallel lines */
    float j = fract(drop.w * 13.7) - 0.5;
    vec3 v = normalize(vec3(wind.x * (1.0 + j * 0.6) + j * 0.05, -1.0, wind.y * (1.0 - j * 0.5) - j * 0.03));
    /* [wave3] a drop right by the lens is short (it only falls a few cm in a frame), not a long white bar across the screen */
    float d0 = length(top - cam);
    float L = len * (0.8 + drop.w * 0.4) * mix(0.4, 1.0, smoothstep(1.5, 7.0, d0));
    vec3 p = top - v * L * position.y;                  // position.y: 0 = top of the streak, 1 = bottom
    vec3 toCam = p - cam; float dist = length(toCam);
    vec3 side = normalize(cross(v, toCam / max(dist, 1e-3)));
    float wdt = max(0.0045, dist * wk);             /* [wave3] about a pixel far off, ~2 px close (was a 10 px bar right by the lens) */
    p += side * wdt * 0.5 * position.x;                 // position.x: -1 .. 1 across
    vA = 1.0 - sheltered(p);
    if (p.y < -0.05) vA = 0.0;
    vA *= smoothstep(box * 0.5, box * 0.25, dist) * smoothstep(1.3, 3.5, dist);   /* [wave3] fade the closest drops out */
    vA *= 0.6 + drop.w * 0.8;
    vUv = vec2(position.x, position.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const FS = `
  uniform float alpha; uniform vec3 col; varying float vA; varying vec2 vUv;
  void main(){
    if (vA < 0.01) discard;
    float across = exp(-vUv.x * vUv.x * 3.5);                   /* [wave3] a bright thin core, soft edges */
    float along = smoothstep(0.0, 0.3, vUv.y) * (1.0 - smoothstep(0.6, 1.0, vUv.y));   // brightest mid-streak, fading at both ends
    gl_FragColor = vec4(col * (0.85 + 0.3 * across), alpha * vA * across * along);
  }`;
// splashes: a little crown of droplets for 0.15 s and a ring spreading out for 0.45 s, at a random spot on the ground
const SVS = `
  attribute vec4 spl;    // per splash: ground x, y, z, phase seed
  uniform float time, cycle, ringK;   /* [wave3] ringK: 0 on dry sand (it soaks the drop up: no ripple) */
  uniform vec3 cam;
  varying float vA; varying vec2 vUv; varying float vKind; varying float vK;
  ${SHELTER}
  void main(){
    float tt = fract(time / cycle + spl.w) * cycle;
    vec3 base = spl.xyz;
    vKind = position.z; vK = 0.0;
    vec3 p;
    if (position.z < 0.5) {   // the crown: a small upright card facing the camera
      float life = 0.15, k = clamp(tt / life, 0.0, 1.0);
      vec3 f = normalize(vec3(cam.x - base.x, 0.0, cam.z - base.z) + 1e-4);
      vec3 rgt = vec3(f.z, 0.0, -f.x);
      float s = 0.035 + 0.05 * k;
      p = base + rgt * position.x * s + vec3(0.0, (position.y * 0.5 + 0.5) * s * 1.3, 0.0);
      vA = tt < life ? (1.0 - k) * smoothstep(0.0, 0.15, k) : 0.0;
    } else {                  // the ripple ring, flat on the ground
      float life = 0.45, k = clamp(tt / life, 0.0, 1.0);
      float s = 0.03 + 0.2 * k;
      p = base + vec3(position.x * s, 0.004, position.y * s);
      vA = tt < life ? (1.0 - k) * (1.0 - k) * 0.8 * ringK : 0.0;
      vK = k;
    }
    vA *= 1.0 - sheltered(base + vec3(0.0, 0.1, 0.0));
    vA *= smoothstep(16.0, 8.0, length(base - cam));
    vUv = position.xy;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const SFS = `
  uniform float alpha; uniform vec3 col; varying float vA; varying vec2 vUv; varying float vKind; varying float vK;
  void main(){
    if (vA < 0.01) discard;
    float a;
    if (vKind < 0.5) {         // three thin rays fanning up from the bottom centre, with a droplet at each tip
      vec2 q = vec2(vUv.x, vUv.y * 0.5 + 0.5);
      a = 0.0;
      for (int i = 0; i < 3; i++) {
        float ang = (float(i) - 1.0) * 0.55;
        vec2 dir = vec2(sin(ang), cos(ang));
        float t = clamp(dot(q, dir), 0.0, 1.0);
        float d = length(q - dir * t);
        a += exp(-d * d * 900.0) * (0.4 + 0.6 * t) + exp(-dot(q - dir * 0.95, q - dir * 0.95) * 260.0);
      }
    } else {
      float d = length(vUv);
      a = smoothstep(0.72, 0.9, d) * (1.0 - smoothstep(0.9, 1.0, d));
      /* [wave3] a fainter second ring following the first, and a little dark dimple where the drop went in */
      float d2 = d * 1.6;
      a += (smoothstep(0.72, 0.9, d2) * (1.0 - smoothstep(0.9, 1.0, d2))) * 0.5 * smoothstep(0.1, 0.35, vK);
      a += smoothstep(0.25, 0.0, d) * (1.0 - vK) * 0.35;
    }
    gl_FragColor = vec4(col, clamp(a, 0.0, 1.0) * alpha * vA);
  }`;
// sand: fine grains streaking past on the wind and a few big dusty puffs that make the storm feel thick
const DVS = `
  attribute vec4 sd;     // x, y, z inside the box, w: random 0..1
  uniform float time, box, height, k, light;
  uniform vec3 cam; uniform vec2 wind;
  varying float vA; varying vec2 vUv; varying float vPuff;
  void main(){
    float puff = step(0.88, sd.w);
    float sp = mix(9.0, 13.0, fract(sd.w * 7.31)) * mix(1.0, 0.55, puff);
    vec2 w = normalize(wind + vec2(1e-4));
    vec2 xz = sd.xz + w * time * sp;
    xz += vec2(sin(time * 1.3 + sd.w * 40.0), cos(time * 1.1 + sd.w * 23.0)) * 0.6;   // turbulence
    xz = cam.xz + mod(xz - cam.xz + box * 0.5, box) - box * 0.5;
    float yy = mod(sd.y + sin(time * 0.9 + sd.w * 31.0) * 0.8, height);
    vec3 p = vec3(xz.x, cam.y - 3.0 + yy, xz.y);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    float s = puff > 0.5 ? 1.6 + 2.2 * fract(sd.w * 13.7) : 0.025 + 0.04 * fract(sd.w * 17.3);
    // grains are smeared along the wind (motion blur): stretch the card the way they move on screen
    vec3 vw = (viewMatrix * vec4(w.x, 0.0, w.y, 0.0)).xyz;
    vec2 ax = length(vw.xy) > 1e-3 ? normalize(vw.xy) : vec2(1.0, 0.0);
    vec2 off = puff > 0.5 ? position.xy * s : ax * position.x * s * 4.0 + vec2(-ax.y, ax.x) * position.y * s;
    mv.xy += off;
    float dist = length(p - cam);
    vA = k * smoothstep(box * 0.5, box * 0.3, dist) * smoothstep(0.3, 1.5, dist) * (puff > 0.5 ? 0.12 : 0.55);
    vUv = position.xy; vPuff = puff;
    gl_Position = projectionMatrix * mv;
  }`;
const DFS = `
  uniform vec3 col; uniform float light; varying float vA; varying vec2 vUv; varying float vPuff;
  void main(){
    float d = dot(vUv, vUv);
    float a = vPuff > 0.5 ? exp(-d * 2.6) : exp(-d * 3.0);
    if (a * vA < 0.003) discard;
    gl_FragColor = vec4(col * light, a * vA);
  }`;
// [wave3] dust motes: specks of dust and pollen drifting in the air round you, catching the sun as they tumble (one
// draw of tiny additive points, wrapped round the camera like the rain). Thick in the desert's dry air, a few in town,
// gone in rain and at night. Depth-tested, so walls in front hide them.
const MVS = `
  attribute vec4 md;     // x, y, z inside the box, w: random 0..1
  uniform float time, k, pscale; uniform vec3 cam, box;
  varying float vA;
  void main(){
    float w = md.w;
    vec3 o = md.xyz + vec3(sin(time * 0.13 + w * 40.0) * 0.7 + time * 0.05, sin(time * 0.09 + w * 17.0) * 0.35 + time * 0.012 * (w - 0.4), cos(time * 0.11 + w * 23.0) * 0.7 + time * 0.03);
    o = mod(o - cam + box * 0.5, box) - box * 0.5;
    vec3 p = cam + o + vec3(0.0, -0.4, 0.0);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    float dist = -mv.z;
    float tw = 0.5 + 0.5 * sin(time * (0.7 + w * 1.6) + w * 60.0);   // a flat flake glints as it turns to the sun
    vA = k * smoothstep(box.x * 0.5, box.x * 0.2, length(o.xz)) * smoothstep(box.y * 0.5, box.y * 0.3, abs(o.y)) * /* [wave3] no pop at the box's top/bottom wrap either */ smoothstep(0.3, 0.9, dist) * (0.25 + 0.75 * tw * tw);
    vA *= 1.0 - 0.85 * smoothstep(0.02, 0.3, normalize(p - cameraPosition).y);   /* [design] seen up against the bright sky a speck reads as a daytime star: there it all but vanishes (as real dust does) */
    gl_PointSize = clamp((0.010 + 0.008 * fract(w * 9.1)) * pscale / max(dist, 0.1), 1.0, 4.0);
    gl_Position = projectionMatrix * mv;
  }`;
const MFS = `
  uniform vec3 col; varying float vA;
  void main(){
    float d = length(gl_PointCoord - 0.5); if (d > 0.5 || vA < 0.004) discard;
    gl_FragColor = vec4(col * vA * smoothstep(0.5, 0.05, d), 1.0);
  }`;
// [design] eave drips: in rain, water runs off the roofs' edges in beaded threads — a drop forms at the gutter line,
// falls (accelerating, a short streak) and is gone at the ground. Each instance: eave x, y, z, phase; one draw, desktop
// and tablets only (phones keep their cost).
const DVS2 = `
  attribute vec4 drp; uniform float time; uniform vec3 cam; varying float vA; varying vec2 vUv;
  void main(){
    float cyc = 0.75 + fract(drp.w * 7.13) * 0.5, tt = fract(time / cyc + drp.w) * cyc;
    float hang = 0.18, fall = max(tt - hang, 0.0), y = drp.y - 0.5 * 9.8 * fall * fall;
    float len = 0.02 + min(0.35, 9.8 * fall * 0.035);
    vec3 base = vec3(drp.x, max(y, 0.0), drp.z);
    vec3 f = normalize(vec3(cam.x - base.x, 0.0, cam.z - base.z) + 1e-4), rgt = vec3(f.z, 0.0, -f.x);
    vec3 p = base + rgt * position.x * 0.006 + vec3(0.0, position.y * len, 0.0);
    vA = (y > 0.05 ? 1.0 : 0.0) * smoothstep(18.0, 6.0, length(base - cam)) * (tt < hang ? tt / hang * 0.6 : 1.0);
    vUv = position.xy;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const DFS2 = `
  uniform float alpha; uniform vec3 col; varying float vA; varying vec2 vUv;
  void main(){ if (vA < 0.01) discard; float a = exp(-vUv.x * vUv.x * 3.0) * smoothstep(0.0, 0.3, vUv.y) * (1.0 - smoothstep(0.7, 1.0, vUv.y)); gl_FragColor = vec4(col, a * alpha * vA); }`;
// heat haze: the image ripples a little where you look across a long stretch of hot ground. It reads the scene depth
// so only things far away swim (30 m+), never the wall or the person in front of you, and never the sky.
const HAZE = {
  uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, time: { value: 0 }, k: { value: 0 }, hy: { value: 0.5 }, near: { value: 0.1 }, far: { value: 1000 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: `
    #include <packing>
    uniform sampler2D tDiffuse, tDepth; uniform float time, k, hy, near, far; varying vec2 vUv;
    float distAt(vec2 uv){ float d = texture2D(tDepth, uv).x; return d >= 0.99999 ? -1.0 : -perspectiveDepthToViewZ(d, near, far); }
    void main(){
      float dist = distAt(vUv);
      float m = dist < 0.0 ? 0.0 : smoothstep(28.0, 70.0, dist) * (1.0 - smoothstep(hy - 0.01, hy + 0.03, vUv.y)) * smoothstep(hy - 0.35, hy - 0.05, vUv.y);
      vec2 o = vec2(sin(vUv.y * 300.0 + time * 7.0 + sin(vUv.x * 37.0 + time * 2.3) * 2.0),
                    cos(vUv.y * 190.0 - time * 5.0 + vUv.x * 29.0)) * vec2(0.0016, 0.0006) * k * m;
      vec2 uv2 = vUv + o;
      if (distAt(uv2) < 20.0 && distAt(uv2) >= 0.0) uv2 = vUv;   // don't pull a near object's edge into the haze
      gl_FragColor = texture2D(tDiffuse, uv2);
    }`,
};
class HazePass extends ShaderPass {
  // [extra-i] the haze draws into its own private colour target (no depth attached), then that is copied back. The depth it
  // samples is attached to the composer's targets, so drawing straight into one of them was a WebGL feedback loop
  // (INVALID_OPERATION every frame, black screen at desert noon).
  render(renderer, writeBuffer, readBuffer, dt, mask) {
    const comp = this.comp, srt = comp && comp.sceneRT;   // [extra] the RenderPass's own target (after AO the read buffer's depth is just cleared)
    this.uniforms.tDepth.value = (srt && srt.depthTexture) || readBuffer.depthTexture || null;
    if (!this.uniforms.tDepth.value) { this.uniforms.k.value = 0; }   // [extra] no depth: no warp (never sample a missing texture)
    const w = readBuffer.width, h = readBuffer.height;
    if (!this.priv) this.priv = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
    else if (this.priv.width !== w || this.priv.height !== h) this.priv.setSize(w, h);
    if (!this.cq) {
      this.cmat = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = texture2D(t, vUv); }' });
      this.cq = new FullScreenQuad(this.cmat);
    }
    this.uniforms.tDiffuse.value = readBuffer.texture;
    this.fsQuad.material = this.material;
    renderer.setRenderTarget(this.priv); renderer.clear(); this.fsQuad.render(renderer);
    this.cmat.uniforms.t.value = this.priv.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    if (!this.renderToScreen && this.clear) renderer.clear(renderer.autoClearColor, renderer.autoClearDepth, renderer.autoClearStencil);
    this.cq.render(renderer);
  }
  dispose() { super.dispose(); this.priv && this.priv.dispose(); this.cmat && this.cmat.dispose(); this.cq && this.cq.dispose(); }
}

// [sky] rain far off: two soft walls of falling streaks round the camera (18 m and 42 m out), so the street fades into
// grey sheets of rain that sweep across on the gusts instead of ending where the drop box ends. Depth-tested: walls,
// cars and people in front of a curtain hide it, so it only ever shows as rain *between* you and the far things.
const CVS = `
  uniform vec3 cam; varying vec3 vW; varying float vR;
  void main(){
    vR = length(position.xz);
    vec3 p = vec3(cam.x + position.x, cam.y - 6.0 + position.y, cam.z + position.z);
    vW = p;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const CFS = `
  uniform float time, k, gustK; uniform vec3 col, cam; uniform vec2 wind; varying vec3 vW; varying float vR;
  float hh(float n){ return fract(sin(n) * 43758.5453); }
  void main(){
    vec3 d = vW - cam; float ang = atan(d.z, d.x);
    float far = step(30.0, vR);
    float y = vW.y;
    float u = ang * vR + y * (wind.x * 0.6 + wind.y * 0.3);           // slant with the wind
    float cols = mix(9.0, 5.0, far);                                   // streaks per metre (fewer, finer far off)
    float c = floor(u * cols), r = hh(c + far * 71.0);
    float v = fract((y + time * (9.0 + r * 3.0)) / (0.9 + r * 0.9) + r * 13.1);
    float streak = smoothstep(0.0, 0.25, v) * (1.0 - smoothstep(0.35, 0.6, v)) * (1.0 - abs(fract(u * cols) - 0.5) * 2.0);
    // sheets: broad bands of heavier rain drifting sideways on the gusts
    float sheet = 0.55 + 0.45 * sin(ang * 3.0 + time * (0.25 + gustK * 0.5) + sin(ang * 7.0 - time * 0.13) * 0.8);
    float hz = smoothstep(-0.5, 2.5, y - cam.y + 6.0) * (1.0 - smoothstep(14.0, 26.0, y - cam.y + 6.0));
    float mist = mix(0.10, 0.20, far) * sheet;                         // the haze of countless drops too small to see
    float gh = y - cam.y + 1.6, spray = smoothstep(1.1, 0.0, gh) * step(-0.3, gh) * 0.16 * (1.0 - far * 0.4);   // [fix100] the low white bounce-spray hanging over the street in a downpour
    float a = (mist + spray * k + streak * mix(0.18, 0.10, far) * (0.6 + 0.4 * sheet)) * hz * k;
    if (a < 0.003) discard;
    gl_FragColor = vec4(col, a);
  }`;
// [gfx] ================================================================ the sky, finished off
// A second dome over world.js's sky (same sunDir / zen / hor / sunCol / night / cloud uniforms, shared by reference),
// drawn as a transparent pass at the far plane so it only ever touches sky pixels (one draw, no overdraw on the town).
// It adds what the base sky lacks: a deep blue zenith on clear days, the twilight colours (a gold-orange horizon on the
// sun's side, the pink "belt of Venus" over the blue earth shadow opposite, a violet zenith), a wide sunlit haze round
// the sun, a layer of sun-lit volumetric-looking cumulus (bright tops, grey bellies, silver edges toward the sun, pink
// undersides at sunset, moonlit rims at night, a dark moving rain deck, lit from inside by lightning), crisp coloured
// twinkling stars + the Milky Way between the clouds, and a moon halo. Premultiplied output: rgb is added over the sky.
const SKY2_VS = `varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0); gl_Position = p.xyww; }`;
const SKY2_FS = `
  uniform vec3 sunDir, zen, hor, sunCol, moonDir, boltDir, fogCol, airCol; uniform float night, cloud, time, rain, sunny, boltK, airK, blueK; varying vec3 vDir;   // [gfx2] airCol / airK: the blue air of a fine day
  uniform float blood, fogK;   /* [content] the blood moon; a fog morning washing the sky out */
  float h2(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float h3(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p, int o){ float s = 0.0, a = 0.5; for (int i = 0; i < OCT; i++){ if (i >= o) break; s += a * vn(p); p = p * 2.07 + vec2(1.7, 9.2); a *= 0.5; } return s; }
  float lum(vec3 c){ return dot(c, vec3(0.3, 0.59, 0.11)); }
  void over(inout vec4 acc, vec3 c, float a){ acc.rgb = c * a + acc.rgb * (1.0 - a); acc.a = a + acc.a * (1.0 - a); }
  void main(){
    vec3 d = normalize(vDir);
    if (d.y < -0.08) discard;
    float up = max(d.y, 0.0), day = 1.0 - night, s = max(dot(d, sunDir), 0.0);
    float clear = 1.0 - smoothstep(0.3, 0.95, cloud);
    float sunUp = smoothstep(-0.06, 0.06, sunDir.y);
    // twilight: the sun within ~15 degrees of the horizon, either side
    float tw = (1.0 - smoothstep(0.05, 0.32, sunDir.y)) * smoothstep(-0.22, -0.03, sunDir.y) * (1.0 - min(rain * 1.5, 1.0));
    vec2 hx = normalize(d.xz + 1e-5), sx = normalize(sunDir.xz + 1e-5);
    float side = clamp(dot(hx, sx) * 0.5 + 0.5, 0.0, 1.0);   // [gfx-i] >1 made pow(1-side) NaN: a dotted line up the sky                          // 1: the sun's side of the sky, 0: opposite
    vec4 acc = vec4(0.0);
    // ---- the clear sky: deep blue overhead, the white haze kept to the horizon
    vec3 deep = mix(zen * vec3(0.62, 0.86, 1.22) * (1.0 + sunny * 0.15), vec3(0.15, 0.33, 0.72) * (0.8 + 0.4 * lum(hor)), airK * 0.75);   // [gfx2] a real blue overhead on a fine day
    over(acc, deep, blueK * min(0.9, mix(clear, 1.0, airK * 0.8) * day * (1.0 - rain) * (1.0 - tw * 0.55) * smoothstep(0.0, 0.45, up) * (0.42 + sunny * 0.25 + airK * 0.7)));   // [gfx2] (over an overcast base sky too: blue between sky2's clouds)
    over(acc, airCol, airK * (1.0 - smoothstep(0.0, 0.32, up)) * 0.55);   // [gfx2] the horizon takes the colour of the air the town fades into (no beige band)
    // ---- twilight colours
    vec3 warm = sunCol * vec3(1.15, 0.72, 0.42);
    over(acc, mix(vec3(0.10, 0.12, 0.30), vec3(0.30, 0.20, 0.42), side) * (0.6 + day * 0.6), tw * smoothstep(0.1, 0.8, up) * 0.62 * (1.0 - rain));   // violet zenith   // [gfx2] deeper: the blue-violet top over an orange horizon
    acc.rgb += warm * tw * exp(-up * 7.0) * pow(side, 3.0) * (0.85 + clear * 0.6);                                     // the glowing horizon under the sun
    acc.rgb += warm * tw * exp(-up * 2.2) * pow(side, 6.0) * 0.25;
    float belt = smoothstep(0.02, 0.07, up) * (1.0 - smoothstep(0.12, 0.3, up)) * pow(1.0 - side, 1.5);
    over(acc, vec3(0.95, 0.5, 0.55) * (0.55 + 0.45 * day), tw * belt * 0.38 * clear);                                        // belt of Venus
    over(acc, vec3(0.22, 0.27, 0.42) * (0.5 + 0.5 * day), tw * (1.0 - smoothstep(0.0, 0.05, up)) * pow(1.0 - side, 1.5) * 0.4 * clear);   // the earth's shadow
    // ---- the air lit round the sun (wide, soft: the haze a low sun shines through)
    acc.rgb += sunCol * (pow(s, 5.0) * 0.16 + pow(s, 32.0) * 0.32 + pow(s, 400.0) * 0.9) * day * sunUp * (1.0 - cloud * 0.45) * (1.0 - min(rain * 1.6, 1.0)) * (1.0 + tw * 0.8);
    // ---- night sky: stars (coloured, crisp, twinkling) and the Milky Way
    float starK = night * smoothstep(0.02, 0.2, d.y) * (1.0 - smoothstep(0.75, 1.05, cloud)) * (1.0 - smoothstep(0.05, 0.4, rain));   /* [wave3] raining: a solid deck overhead, no stars */
    vec3 stars = vec3(0.0);
    if (starK > 0.01) {
      vec3 q = d * STARRES; vec3 c = floor(q); float hs = h3(c);
      vec3 o = vec3(h3(c + 7.1), h3(c + 13.7), h3(c + 3.3)) * 0.6 + 0.2;
      float r = length(fract(q) - o);
      float sz = 0.15 + 0.17 * pow(fract(hs * 41.0), 3.0);
      float st = step(0.968, hs) * smoothstep(sz, sz * 0.2, r);
      float tw2 = 0.65 + 0.35 * sin(time * (2.0 + hs * 5.0) + hs * 80.0);
      vec3 sc = mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.65), fract(hs * 17.0));
      stars = sc * st * tw2 * (0.6 + 1.6 * pow(fract(hs * 97.0), 3.0));
      vec3 gp = normalize(vec3(0.35, 0.55, -0.76));                   // the galactic plane's pole
      float g = dot(d, gp), band = exp(-g * g * 22.0);
      float mw = band * (0.55 + 0.45 * fbm(vec2(atan(d.x, d.z) * 3.0, g * 9.0), 3)) * smoothstep(0.42, 0.72, fbm(d.xz * 9.0 / (d.y + 0.4), 3));
      stars += vec3(0.55, 0.6, 0.8) * mw * 0.11 + vec3(0.7, 0.75, 0.95) * band * 0.025;
      stars *= starK;
    }
    // ---- the moon's halo (a soft aura and the faint 22 degree ring on a hazy night)
    float mc = max(dot(d, moonDir), 0.0), mang = acos(min(mc, 1.0));
    vec3 moonGlow = vec3(0.6, 0.7, 0.95) * (exp(-mang * 30.0) * 0.18 + exp(-pow((mang - 0.384) / 0.022, 2.0)) * 0.035 * (0.3 + cloud)) * night * smoothstep(-0.02, 0.05, d.y);
    /* [content] the BLOOD MOON: the same disc as the dome's (0.036 across), deep copper-red, in a wide red halo */
    if (blood > 0.001) {
      vec3 bu = normalize(cross(moonDir, vec3(0.0, 1.0, 0.0))), bv = cross(bu, moonDir);
      vec2 bq = vec2(dot(d, bu), dot(d, bv)) / 0.036; float br = length(bq);
      float bd = smoothstep(1.02, 0.94, br) * step(0.0, dot(d, moonDir)) * smoothstep(-0.02, 0.03, d.y);
      float bm = 0.75 + 0.25 * vn(bq * 2.3 + 3.7) - 0.12 * smoothstep(0.5, 0.8, vn(bq * 6.0 + 1.3));
      vec3 bcol = mix(vec3(0.32, 0.03, 0.015), vec3(0.78, 0.14, 0.05), pow(max(1.0 - br * br, 0.0), 0.6)) * bm;
      over(acc, bcol, bd * blood * night);
      moonGlow = mix(moonGlow, vec3(0.9, 0.12, 0.06) * (exp(-mang * 14.0) * 0.5 + exp(-mang * 3.0) * 0.12) * night * smoothstep(-0.02, 0.05, d.y), blood);
      over(acc, vec3(0.16, 0.025, 0.02), blood * night * 0.45 * (1.0 - smoothstep(0.0, 0.7, up)));   /* the low sky glows a sick red */
    }
    // ---- clouds
    float cd = 0.0; vec3 cc = vec3(0.0);
    if (d.y > -0.01) {
      vec2 q = d.xz / (up + 0.09) * 0.42;
      vec2 wnd = vec2(time * 0.010, time * 0.004) * (1.0 + rain * 2.5);
      q += mod(wnd, 256.0);
      #if WARP
      q += (vec2(vn(q * 0.6), vn(q * 0.6 + 5.2)) - 0.5) * 1.1;
      #endif
      float n = fbm(q, OCT);
      float cov = mix(0.585, 0.42, cloud) - rain * 0.1 + night * (1.0 - rain) * 0.07 + airK * 0.08;   // [gfx2] airK: a fine day opens blue gaps between the clouds
      cd = smoothstep(cov, cov + 0.1 + cloud * 0.16, n) * smoothstep(-0.01, 0.12, d.y);
      float thick = smoothstep(cov + 0.04, cov + 0.3, n);
      // light: is there more cloud a step toward the sun (in the layer's own plane)? then this bit is in shade
      vec2 toS = sunDir.xz / (abs(sunDir.y) + 0.25);
      float n2 = fbm(q + normalize(toS + 1e-4) * 0.16, OCT - 1);
      float lit = clamp(0.62 + (n - n2) * 6.0, 0.0, 1.0) * (1.0 - thick * 0.45);
      float sunL = day * sunUp * (1.0 - rain * 0.7);
      vec3 amb = mix(mix(hor, zen, 0.45), mix(airCol, zen, 0.3) * 0.95, airK * 0.6) * mix(0.9, 0.4, rain) * (0.7 + 0.25 * clear);   // [gfx2] cooler cloud shade (blue sky bounce), not beige
      vec3 sunT = mix(vec3(1.0), sunCol, 0.55 + tw * 0.45 - airK * 0.3) * (1.25 + sunny * 0.25);   // [gfx2] whiter sunlit tops at midday
      cc = amb * (0.74 - thick * 0.46) + sunT * lit * sunL * (1.0 - thick * 0.3) * (1.0 + airK * 0.25);   // [gfx2] whiter sunlit tops, greyer bellies: the cumulus reads round
      cc += sunCol * pow(s, 10.0) * (1.0 - thick) * 2.2 * sunL;                            // silver linings toward the sun
      cc += warm * tw * (1.0 - lit) * 0.7 * smoothstep(0.0, 0.25, 1.0 - up);              // sunset: the bellies glow pink-orange
      cc = mix(cc, cc * vec3(0.32, 0.34, 0.4), rain * thick);                              // rain: heavy, dark undersides
      // at night: almost black, the edges near the moon picking up its light
      cc = mix(cc, vec3(0.045, 0.05, 0.07) * (0.6 + 0.4 * (1.0 - thick)) + vec3(0.55, 0.62, 0.8) * (pow(mc, 12.0) * 0.35 + pow(mc, 3.0) * 0.06) * (1.0 - thick * 0.7), night);
      cc = mix(cc, vec3(0.07, 0.015, 0.012) * (0.6 + 0.4 * (1.0 - thick)) + vec3(0.9, 0.18, 0.08) * (pow(mc, 10.0) * 0.45 + pow(mc, 3.0) * 0.1) * (1.0 - thick * 0.6), blood * night);   /* [content] blood moon: red-lit cloud */
      // lightning: the deck lights up from inside, brightest round the bolt
      cc += vec3(0.75, 0.8, 1.0) * boltK * (0.25 + 2.2 * pow(max(dot(d, boltDir), 0.0), 5.0)) * (0.35 + thick);
      // far off they melt into the horizon haze (the fog colour where the town meets the sky)
      float far = 1.0 - smoothstep(0.0, 0.22, up);
      cc = mix(cc, mix(mix(hor, airCol, airK), fogCol, 0.5), far * 0.75);   // [gfx2]
      cd *= 1.0 - smoothstep(0.035, 0.0, mang) * 0.55 * (1.0 - thick);                     // thin cloud lets the moon through
    }
    over(acc, mix(hor, zen, 0.6), night * smoothstep(0.05, 0.4, rain) * 0.92 * smoothstep(-0.02, 0.1, d.y));   /* [wave3] raining at night: an unbroken deck veils the dome's own stars too */
    acc.rgb += (stars + moonGlow) * (1.0 - cd) * (1.0 - acc.a * 0.5);
    over(acc, cc, cd * mix(0.9, 1.0, rain));
    // lightning without a visible bolt (behind the deck): the whole sky flickers
    acc.rgb += vec3(0.5, 0.55, 0.7) * boltK * 0.12 * (1.0 - cd);
    over(acc, fogCol, fogK * mix(0.97, 0.75, smoothstep(0.0, 0.8, up)));   /* [content] fog: no sky, only the grey-white murk */
    gl_FragColor = acc;
  }`;
// [gfx] the atmosphere post pass (desktop / Mac only: it needs the scene depth). One full-screen pass + a quarter-size
// god-ray pass: (1) distance haze recoloured to the sky behind it (warm and bright toward the sun, the sky's own
// horizon colour elsewhere: no grey band where the town meets the sky), (2) a ground mist that pools low (dawn, night,
// rain), (3) light shafts from the bright sky round the sun, blocked by roofs, trees and clouds, (4) in rain, a wet
// sheen: the ground picks up the sky at grazing angles.
const RAYS_FS = `
  uniform sampler2D tDepth, tCol; uniform vec2 sunUV; uniform float aspect; varying vec2 vUv;
  void main(){
    vec2 dl = sunUV - vUv; vec2 st = dl / 24.0;
    float j = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);   // a per-pixel jitter: no steps in the shafts
    vec2 uv = vUv + st * j; float acc = 0.0, w = 1.0;
    for (int i = 0; i < 24; i++) {
      uv += st;
      vec2 cu = clamp(uv, 0.001, 0.999);
      float sky = step(0.99999, texture2D(tDepth, cu).x);
      vec3 c = texture2D(tCol, cu).rgb; float L = dot(c, vec3(0.3, 0.59, 0.11)); L = (L == L) ? min(L, 4.0) : 0.0;   // [gfx-i] a NaN sky pixel must not streak
      float near = exp(-length((cu - sunUV) * vec2(aspect, 1.0)) * 7.0);   // only the sky right round the sun shines through
      acc += sky * near * clamp(L - 0.9, 0.0, 3.0) * w; w *= 0.94;
    }
    gl_FragColor = vec4(acc / 24.0, 0.0, 0.0, 1.0);
  }`;
const ATMO_FS = `
  #include <packing>
  uniform sampler2D tDiffuse, tDepth, tRays; uniform mat4 projInv, camWorld; uniform vec2 rTexel;
  uniform vec3 camPos, sunDir, sunCol, fogCol, horCol, mistCol; uniform float fogD, rayK, mistK, mistH, gY, glowK, wetK2, lowSun;
  uniform mat4 viewProj; uniform float refK, cN, cF;   // [gfx2] the screen-space reflections on wet ground
  varying vec2 vUv;
  void main(){
    vec4 c = texture2D(tDiffuse, vUv);
    float dz = texture2D(tDepth, vUv).x;
    vec4 vp = projInv * vec4(vUv * 2.0 - 1.0, dz * 2.0 - 1.0, 1.0); vp /= vp.w;
    vec3 wp = (camWorld * vec4(vp.xyz, 1.0)).xyz, rd = wp - camPos;
    float dist = length(rd); vec3 dir = rd / max(dist, 1e-4);
    vec3 gN = cross(dFdx(wp), dFdy(wp)); float flatK = smoothstep(0.94, 0.985, abs(gN.y) / max(length(gN), 1e-6));   // [gfx2] is this pixel level ground? (the normal from the depth; outside any branch)
    if (dz < 0.99999) {
      float s = max(dot(dir, sunDir), 0.0);
      // the fog the materials already mixed in (FogExp2) gets the colour of the sky behind it
      float fogF = 1.0 - exp(-fogD * fogD * dist * dist);
      vec3 hc = horCol + sunCol * glowK * (pow(s, 2.5) * (0.06 + lowSun * 0.2) + pow(s, 7.0) * 0.14 + pow(s, 40.0) * 0.22);   /* [design] less milk toward a low sun */
      c.rgb += (hc - fogCol) * fogF * 0.7;
      // ground mist: the density falls off with height above the ground (integrated along the ray)
      float h0 = max(camPos.y - gY, 0.0), h1 = max(wp.y - gY, 0.0), dh = h1 - h0;
      float e0 = exp(-h0 / mistH), e1 = exp(-h1 / mistH);
      float od = mistK * dist * (abs(dh) > 0.01 ? (e0 - e1) * mistH / dh : e0);
      float mist = (1.0 - exp(-od)) * smoothstep(1.5, 8.0, dist);
      c.rgb = mix(c.rgb, mistCol + sunCol * glowK * pow(s, 4.0) * 0.25, clamp(mist, 0.0, 0.7));
      // rain: wet ground catches the sky at grazing angles (fades out near you and far off)
      float g = step(wp.y, gY + 0.25) * smoothstep(2.0, 6.0, dist) * (1.0 - smoothstep(40.0, 80.0, dist));
      float fr = pow(1.0 - clamp(-dir.y, 0.0, 1.0), 5.0);
      c.rgb += hc * fr * g * wetK2 * 0.3 * (1.0 - min(refK, 1.0) * 0.7);   // [gfx2] (the reflections below carry most of it now)
      // [gfx2] reflections: wet streets (rain; a damp sheen on the town's tarmac at night) mirror the lamps, the lit
      // windows, the cars and the sky. The mirrored ray is marched through the depth buffer in growing steps; a hit
      // takes the scene's colour there, smeared a little down the screen (the long glints of a wet road), a miss the sky.
      float rk = refK * g * flatK * smoothstep(3.0, 8.0, dist);   // (not right at your feet: too close for the trick to hold)
      if (rk > 0.003) {
        vec3 rr = vec3(dir.x, -dir.y, dir.z);
        float jt = 0.25 + 0.5 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));   // (interleaved-gradient noise: an even, fine dither)
        float stp = 0.2 + dist * 0.035; vec3 p = wp + rr * stp * jt; vec3 rc = hc * 0.4; float ha = 0.0;
        for (int i = 0; i < SSR_N; i++) {
          p += rr * stp; stp *= 1.2;
          vec4 cp = viewProj * vec4(p, 1.0); if (cp.w <= 0.0) break;
          vec3 nd = cp.xyz / cp.w; vec2 su = nd.xy * 0.5 + 0.5;
          if (su.x < 0.0 || su.x > 1.0 || su.y < 0.0 || su.y > 1.0) break;
          float sd = texture2D(tDepth, su).x; if (sd >= 0.99999) continue;
          float vz = perspectiveDepthToViewZ(nd.z * 0.5 + 0.5, cN, cF), sz = perspectiveDepthToViewZ(sd, cN, cF);
          if (vz < sz && sz - vz < stp * 1.6 + 0.35) {
            vec2 e = smoothstep(0.0, 0.1, su) * (1.0 - smoothstep(0.9, 1.0, su)); vec2 dv = vec2(0.0, rTexel.y * 3.0);
            vec3 t0 = min(texture2D(tDiffuse, su).rgb, vec3(5.0)), t1 = min(texture2D(tDiffuse, su - dv).rgb, vec3(5.0)), t2 = min(texture2D(tDiffuse, su - dv * 2.0).rgb, vec3(5.0));
            ha = e.x * e.y * (1.0 - smoothstep(0.5, 1.0, float(i) / float(SSR_N)));
            rc = mix(rc, t0 * 0.5 + t1 * 0.3 + t2 * 0.2, ha); break;
          }
        }
        float fr2 = min(0.55, 0.04 + 0.96 * pow(1.0 - clamp(-dir.y, 0.0, 1.0), 5.0));
        c.rgb = c.rgb * (1.0 - 0.3 * rk) + rc * fr2 * rk * 0.75;   // (wet tarmac goes darker, the mirror image sits in it)
      }
    }
    vec2 rt = rTexel;   // (a small blur over the quarter-size shafts)
    float ry = texture2D(tRays, vUv + rt).r + texture2D(tRays, vUv - rt).r + texture2D(tRays, vUv + vec2(rt.x, -rt.y)).r + texture2D(tRays, vUv + vec2(-rt.x, rt.y)).r;
    float air = dz < 0.99999 ? mix(0.15, 1.0, smoothstep(3.0, 45.0, dist)) : 1.0;   // shafts hang in the air: little of it between you and things close by
    c.rgb += sunCol * ry * 0.25 * rayK * air;
    gl_FragColor = c;
  }`;
class AtmoPass extends ShaderPass {
  constructor() {
    super({
      uniforms: { tDiffuse: { value: null }, tDepth: { value: null }, tRays: { value: null }, projInv: { value: new THREE.Matrix4() }, camWorld: { value: new THREE.Matrix4() },
        camPos: { value: new THREE.Vector3() }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, fogCol: { value: new THREE.Color() }, horCol: { value: new THREE.Color() }, mistCol: { value: new THREE.Color() },
        fogD: { value: 0 }, rayK: { value: 0 }, rTexel: { value: new THREE.Vector2() }, viewProj: { value: new THREE.Matrix4() }, refK: { value: 0 }, cN: { value: 0.05 }, cF: { value: 1500 },   /* [gfx2] */ mistK: { value: 0 }, mistH: { value: 2.5 }, gY: { value: 0 }, glowK: { value: 0 }, wetK2: { value: 0 }, lowSun: { value: 0 } },
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: ATMO_FS, defines: { SSR_N: 14 },   // [gfx2]
    });
    this.material.depthTest = this.material.depthWrite = false;
    this.rmat = new THREE.ShaderMaterial({ uniforms: { tDepth: { value: null }, tCol: { value: null }, sunUV: { value: new THREE.Vector2() }, aspect: { value: 1 } }, depthTest: false, depthWrite: false,
      vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`, fragmentShader: RAYS_FS });
    this.rq = new FullScreenQuad(this.rmat);
    this.black = new THREE.DataTexture(new Uint8Array(4), 1, 1); this.black.needsUpdate = true;
  }
  render(renderer, writeBuffer, readBuffer) {
    const comp = this.comp, srt = comp && comp.sceneRT, depth = (srt && srt.depthTexture) || readBuffer.depthTexture || null;
    const U = this.uniforms, w = readBuffer.width, h = readBuffer.height;
    if (!this.cq) {
      this.cmat = new THREE.ShaderMaterial({ uniforms: { t: { value: null } }, depthTest: false, depthWrite: false,
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform sampler2D t; varying vec2 vUv; void main(){ gl_FragColor = texture2D(t, vUv); }' });
      this.cq = new FullScreenQuad(this.cmat);
    }
    if (!depth) {   // (no depth this frame: pass the picture through untouched)
      this.cmat.uniforms.t.value = readBuffer.texture; renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.cq.render(renderer); return;
    }
    U.tDepth.value = depth; U.tDiffuse.value = readBuffer.texture;
    // the light shafts, at a quarter of the size (they're soft anyway)
    if (U.rayK.value > 0.001) {
      const rw = Math.max(1, w >> 2), rh = Math.max(1, h >> 2);
      if (!this.rrt) this.rrt = new THREE.WebGLRenderTarget(rw, rh, { type: THREE.HalfFloatType, depthBuffer: false });
      else if (this.rrt.width !== rw || this.rrt.height !== rh) this.rrt.setSize(rw, rh);
      this.rmat.uniforms.tDepth.value = depth; this.rmat.uniforms.tCol.value = readBuffer.texture; this.rmat.uniforms.aspect.value = w / Math.max(1, h);
      renderer.setRenderTarget(this.rrt); this.rq.render(renderer);
      U.tRays.value = this.rrt.texture; U.rTexel.value.set(1.5 / rw, 1.5 / rh);
    } else U.tRays.value = this.black;
    this.fsQuad.material = this.material;
    // never draw into the target whose depth we're reading (a WebGL feedback loop): go through a private target then
    const loop = !this.renderToScreen && writeBuffer.depthTexture && writeBuffer.depthTexture === depth;
    if (loop) {
      if (!this.priv) this.priv = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false });
      else if (this.priv.width !== w || this.priv.height !== h) this.priv.setSize(w, h);
      renderer.setRenderTarget(this.priv); this.fsQuad.render(renderer);
      this.cmat.uniforms.t.value = this.priv.texture;
      renderer.setRenderTarget(writeBuffer); this.cq.render(renderer);
    } else { renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer); this.fsQuad.render(renderer); }
  }
  dispose() { super.dispose(); for (const o of [this.priv, this.rrt, this.cmat, this.rmat, this.cq, this.rq, this.black]) o && o.dispose(); }
}
// [content] SNOW: soft round flakes drifting down slowly, swaying, carried by the wind (GPU, one draw, like the rain)
const SNVS = `
  attribute vec4 drop;
  uniform float time, box, height, speed, size;
  uniform vec3 cam; uniform vec2 wind;
  varying float vA; varying vec2 vUv;
  ${SHELTER}
  void main(){
    float tm = mod(time, 2000.0);
    float y = mod(drop.y - tm * speed * (0.7 + drop.w * 0.6), height);
    vec2 xz = cam.xz + mod(drop.xz + wind * tm - cam.xz + box * 0.5, box) - box * 0.5;
    float ph = drop.w * 40.0 + tm * (0.7 + drop.w * 0.9);
    xz += vec2(sin(ph), cos(ph * 0.83)) * 0.3;
    vec3 c = vec3(xz.x, cam.y - height * 0.4 + y, xz.y);
    vec3 toCam = cam - c; float dist = length(toCam);
    vec3 f = toCam / max(dist, 1e-3);
    vec3 r = normalize(cross(vec3(0.0, 1.0, 0.0), f) + vec3(1e-4, 0.0, 0.0)); vec3 u = cross(f, r);
    float s = size * (0.55 + drop.w * 0.9) * max(1.0, dist * 0.07);
    vec3 p = c + (r * position.x + u * position.y) * s;
    vA = 1.0 - sheltered(c);
    if (c.y < -0.05) vA = 0.0;
    vA *= smoothstep(box * 0.5, box * 0.3, dist) * smoothstep(0.35, 1.1, dist);
    vUv = position.xy;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }`;
const SNFS = `
  uniform float alpha; uniform vec3 col; varying float vA; varying vec2 vUv;
  void main(){
    if (vA < 0.01) discard;
    float r = dot(vUv, vUv); if (r > 1.0) discard;
    float a = 1.0 - r; a *= a;
    gl_FragColor = vec4(col, alpha * vA * a);
  }`;
const quadGeo = (inst, attrName, arr, extraKind = false) => {
  const g = new THREE.InstancedBufferGeometry();
  const P = extraKind
    ? [-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0, -1, -1, 1, 1, -1, 1, -1, 1, 1, 1, 1, 1]
    : [-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0];
  if (!extraKind && attrName === 'sd') P.splice(0, 12, -1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0);
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(extraKind ? [0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7] : [0, 1, 2, 2, 1, 3]);
  const a = new THREE.InstancedBufferAttribute(arr, 4); g.setAttribute(attrName, a);
  g.instanceCount = inst;
  return [g, a];
};
const HAZE_OFF = { off: true };   // [extra-i]
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function makeRain(scene, N = 9000) {
  // phones and tablets: fewer drops (a smaller box round the camera keeps it just as dense near you), no heat haze pass
  const LOW = tier();
  if (LOW) N = Math.round(N * (LOW > 1 ? 0.4 : 0.6));
  const box = LOW > 1 ? 24 : LOW ? 28 : 34, height = LOW > 1 ? 12 : LOW ? 14 : 16, NS = LOW > 1 ? 260 : LOW ? 400 : 600, ND = LOW > 1 ? 1100 : LOW ? 1700 : 2600, CYCLE = 0.6;
  // ---- the drops
  const drop = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) { drop[i * 4] = Math.random() * box; drop[i * 4 + 1] = Math.random() * height; drop[i * 4 + 2] = Math.random() * box; drop[i * 4 + 3] = Math.random(); }
  const [g] = quadGeo(N, 'drop', drop);
  const shelter = {
    house: { value: new THREE.Vector4(0, 0, 1, 2) }, houseHalf: { value: new THREE.Vector2(1, 1) },
    roofs: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) }, roofY: { value: new Array(8).fill(0) },
  };
  const uni = {
    time: { value: 0 }, box: { value: box }, height: { value: height }, speed: { value: 11 }, len: { value: 0.55 }, wk: { value: LOW ? 0.002 : 0.0012 },   /* [wave3] phones render fewer pixels: a hair-thin streak broke into dashes */
    cam: { value: new THREE.Vector3() }, wind: { value: new THREE.Vector2(0.12, 0.05) }, ...shelter,
    alpha: { value: 0.3 }, col: { value: new THREE.Color(0xb8c0c8) },
  };
  const m = new THREE.ShaderMaterial({ uniforms: uni, vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, fog: false });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 5; mesh.visible = false;
  scene.add(mesh);
  // ---- the splashes (each one is re-placed on the CPU when its cycle wraps: ~17 a frame)
  const spl = new Float32Array(NS * 4), cyc = new Int32Array(NS).fill(-1);
  for (let i = 0; i < NS; i++) spl[i * 4 + 3] = Math.random();
  const [sg, sAttr] = quadGeo(NS, 'spl', spl, true);
  const suni = { time: uni.time, cycle: { value: CYCLE }, ringK: { value: 1 }, cam: uni.cam, ...shelter, alpha: { value: 0.4 }, col: { value: new THREE.Color(0xc8d0d8) } };
  const sm = new THREE.ShaderMaterial({ uniforms: suni, vertexShader: SVS, fragmentShader: SFS, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const splashes = new THREE.Mesh(sg, sm); splashes.frustumCulled = false; splashes.renderOrder = 5; splashes.visible = false;
  scene.add(splashes);
  // [design] eave drips (see DVS2): desktop 90, tablets 50; none on phones
  const NDR = LOW > 1 ? 0 : LOW ? 50 : 90, drp = new Float32Array(Math.max(1, NDR) * 4), drT = { t: -9 };
  const [dg2, dAttr] = quadGeo(Math.max(1, NDR), 'drp', drp);
  const duni2 = { time: uni.time, cam: uni.cam, alpha: { value: 0.5 }, col: { value: new THREE.Color(0xc8d0d8) } };
  const drips = new THREE.Mesh(dg2, new THREE.ShaderMaterial({ uniforms: duni2, vertexShader: DVS2, fragmentShader: DFS2, transparent: true, depthWrite: false, fog: false }));
  drips.frustumCulled = false; drips.renderOrder = 5; drips.visible = false; drips.name = 'eaveDrips'; scene.add(drips);
  function placeDrips(W, cam) {   // spread the drips along the eaves of the roofs near you (re-done every couple of seconds)
    let n = 0; const roofs = ((W && W.roofs) || []).filter(r => r.yE > 1.5 && Math.hypot(r.x - cam.x, r.z - cam.z) < Math.sqrt(r.r2 || 0) + 16);
    if (!roofs.length) return 0;
    for (let i = 0; i < NDR; i++) {
      const R = roofs[i % roofs.length], sd = Math.random() < 0.5 ? -1 : 1, lx = (Math.random() * 2 - 1) * R.RX, lz = sd * (R.RZ + 0.08);
      drp[n * 4] = R.x + lx * R.c + lz * R.s; drp[n * 4 + 1] = R.yE - 0.12; drp[n * 4 + 2] = R.z - lx * R.s + lz * R.c; drp[n * 4 + 3] = Math.random(); n++;
    }
    dAttr.needsUpdate = true; return n;
  }
  // ---- desert sand
  const sd = new Float32Array(ND * 4);
  for (let i = 0; i < ND; i++) { sd[i * 4] = Math.random() * 30; sd[i * 4 + 1] = Math.random() * 10; sd[i * 4 + 2] = Math.random() * 30; sd[i * 4 + 3] = Math.random(); }
  const [dg] = quadGeo(ND, 'sd', sd);
  const duni = { time: uni.time, box: { value: 30 }, height: { value: 10 }, k: { value: 0 }, light: { value: 1 }, cam: uni.cam, wind: { value: new THREE.Vector2(1, 0.3) }, col: { value: new THREE.Color(0xc8a878) } };
  const dm = new THREE.ShaderMaterial({ uniforms: duni, vertexShader: DVS, fragmentShader: DFS, transparent: true, depthWrite: false, fog: false });
  const sand = new THREE.Mesh(dg, dm); sand.frustumCulled = false; sand.renderOrder = 6; sand.visible = false;
  scene.add(sand);
  // ---- [wave3] dust motes (desktop 240, iPad 140, phone 70: one draw)
  const NM = LOW > 1 ? 70 : LOW ? 140 : 240, mbox = new THREE.Vector3(9, 4.5, 9);
  const md = new Float32Array(NM * 4);
  for (let i = 0; i < NM; i++) { md[i * 4] = Math.random() * 9; md[i * 4 + 1] = Math.random() * 4.5; md[i * 4 + 2] = Math.random() * 9; md[i * 4 + 3] = Math.random(); }
  const mg = new THREE.BufferGeometry(); mg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(NM * 3), 3)); mg.setAttribute('md', new THREE.BufferAttribute(md, 4));
  const muni = { time: uni.time, cam: uni.cam, box: { value: mbox }, k: { value: 0 }, pscale: PSCALE, col: { value: new THREE.Color(1, 0.92, 0.78) } };
  const motes = new THREE.Points(mg, new THREE.ShaderMaterial({ uniforms: muni, vertexShader: MVS, fragmentShader: MFS, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
  motes.frustumCulled = false; motes.renderOrder = 5; motes.visible = false; motes.name = 'dustMotes';
  scene.add(motes);
  let moteK = 0;
  let skyInfo = null; const fogSky = new THREE.Color();   // [design] info.sky
  // ---- [sky] the far rain curtains (desktop and iPad: one draw, a cheap streak hash; small phones skip them)
  let curtain = null, cuni = null;
  if (LOW <= 1) {
    const parts = [18, 42].map(r => new THREE.CylinderGeometry(r, r, 26, LOW ? 28 : 40, 1, true).translate(0, 13, 0));
    const pos = [], idx = []; let base = 0;
    for (const pg of parts) { const pa = pg.attributes.position.array; for (let i = 0; i < pa.length; i++) pos.push(pa[i]); for (const ix of pg.index.array) idx.push(ix + base); base += pa.length / 3; pg.dispose(); }
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); cg.setIndex(idx);
    cuni = { time: uni.time, cam: uni.cam, wind: uni.wind, k: { value: 0 }, gustK: { value: 0 }, col: { value: new THREE.Color(0x9aa2aa) } };
    curtain = new THREE.Mesh(cg, new THREE.ShaderMaterial({ uniforms: cuni, vertexShader: CVS, fragmentShader: CFS, transparent: true, depthWrite: false, fog: false, side: THREE.BackSide }));
    curtain.frustumCulled = false; curtain.renderOrder = 4; curtain.visible = false;
    scene.add(curtain);
  }
  // ---- [content] SNOW (Maple, picked at set-up; events.js drives R.ext.snow): flakes, white roofs / roads / lawns /
  // car tops (no shader recompiles: the materials' own colour + emissive are moved, one instanced draw for the car caps)
  const NSN = LOW > 1 ? 2400 : LOW ? 3600 : 6500, snBox = LOW > 1 ? 20 : LOW ? 24 : 30, snH = LOW > 1 ? 10 : 12;
  const snD = new Float32Array(NSN * 4);
  for (let i = 0; i < NSN; i++) { snD[i * 4] = Math.random() * snBox; snD[i * 4 + 1] = Math.random() * snH; snD[i * 4 + 2] = Math.random() * snBox; snD[i * 4 + 3] = Math.random(); }
  const sng = new THREE.InstancedBufferGeometry();
  sng.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0], 3)); sng.setIndex([0, 1, 2, 2, 1, 3]);
  sng.setAttribute('drop', new THREE.InstancedBufferAttribute(snD, 4)); sng.instanceCount = NSN;
  const snU = { time: { value: 0 }, box: { value: snBox }, height: { value: snH }, speed: { value: 1.05 }, size: { value: LOW ? 0.03 : 0.025 }, cam: uni.cam, wind: { value: new THREE.Vector2(0.3, 0.1) }, ...shelter, alpha: { value: 0.85 }, col: { value: new THREE.Color(1, 1, 1) } };
  const snMesh = new THREE.Mesh(sng, new THREE.ShaderMaterial({ uniforms: snU, vertexShader: SNVS, fragmentShader: SNFS, transparent: true, depthWrite: false, fog: false }));
  snMesh.frustumCulled = false; snMesh.renderOrder = 5; snMesh.visible = false; snMesh.name = 'snow'; scene.add(snMesh);
  const EXT = { snow: 0, fog: 0, blood: 0, cover: 0 };   // 0..1 each, set every frame by events.js (host-synced online)
  const SC = { W: null, mats: null, caps: null, capL: null, capT: 0, grass: null };
  const snowCol = new THREE.Color(), white = new THREE.Color(1, 1, 1), capM4 = new THREE.Matrix4(), capQ = new THREE.Quaternion(), capP = new THREE.Vector3(), capS = new THREE.Vector3();
  // [key, how much it whitens 0..1]: roofs, roads and walks, the lawns, hedges and pines a little (frosted)
  const SNOW_MATS = [['road', 0.82], ['walk', 0.92], ['drive', 0.92], ['concrete', 0.7], ['curb', 0.8], ['roadLine', 0.85], ['roadWhite', 0.85], ['shingle0', 0.95], ['shingle1', 0.95], ['shingle2', 0.95], ['plank', 0.5], ['dirt', 0.9], ['mulch', 0.9], ['gravel', 0.85], ['leafLitter', 0.95], ['hedge', 0.45], ['needles', 0.4], ['leaves', 0.32], ['leaves2', 0.32], ['leafCore', 0.3], ['leafCoreFall', 0.3]];   // [design] the street trees frosted too (they stood out bright green on a white street)
  function snowOff() {
    if (SC.W) for (const m of SC.W.snowDecals || []) if (m.userData.op0 != null) m.opacity = m.userData.op0;
    if (SC.mats) { for (const r of SC.mats) { r.m.color.copy(r.c0); r.m.emissive.copy(r.e0); r.m.emissiveIntensity = r.ei0; } SC.mats = null; if (SC.W) SC.W._wetK = undefined; }   // (setTime re-wets them next frame if it's raining)
    if (SC.caps) SC.caps.visible = false;
    if (SC.grass && SC.W && SC.W.grass && SC.W.grass.mesh) SC.W.grass.mesh.visible = SC.grass.v; SC.grass = null;
  }
  function snowCover(W, k, dt) {
    if (SC.W !== W) { snowOff(); if (SC.caps) { SC.caps.removeFromParent(); SC.caps.geometry.dispose(); SC.caps = null; } SC.W = W; }
    if (!W || k < 0.003) { if (SC.mats || (SC.caps && SC.caps.visible) || SC.grass) snowOff(); return; }
    if (!SC.mats) {
      const M = W.MAT || {}, list = SNOW_MATS.map(([key, a]) => [M[key], a]);
      if (W.ground && W.ground.material) list.push([W.ground.material, 0.97]);
      SC.mats = []; const seen = new Set();
      for (const [m, a] of list) if (m && m.isMeshStandardMaterial && !seen.has(m)) { seen.add(m); SC.mats.push({ m, a, c0: m.color.clone(), e0: m.emissive.clone(), ei0: m.emissiveIntensity }); }
    }
    // the snow is lit by the sky: bright by day, blue-grey under the moon (red under a blood moon: the hemi colour carries it)
    const day = Math.min(1, W.daylight ?? 1), Lt = 0.035 + day * 0.62 + (W.moonLight || 0) * 0.05;
    snowCol.copy(W.hemi ? W.hemi.color : white).lerp(white, 0.55).multiplyScalar(Lt);
    for (const m of W.snowDecals || []) { if (m.userData.op0 == null) m.userData.op0 = m.opacity; m.opacity = m.userData.op0 * (1 - Math.min(1, k * 1.2) * 0.92); }   /* [design] patches, sealed cracks and tyre paths under the snow (no dark squares on a white road) */
    for (const r of SC.mats) { const a = k * r.a; r.m.color.copy(r.c0).multiplyScalar(1 - a * 0.6); r.m.emissive.copy(r.e0).multiplyScalar(r.ei0).lerp(snowCol, a); r.m.emissiveIntensity = 1; }
    if (W.grass && W.grass.mesh) { if (!SC.grass) SC.grass = { v: W.grass.mesh.visible }; W.grass.mesh.visible = SC.grass.v && k < 0.35; }   // the lawn blades are under the snow
    // the cars: a soft pillow of snow on the roof, the hood and the trunk (one instanced draw)
    if (!SC.caps) {
      const L = [];
      for (const c of W.cars || []) {
        const pf = c.pf; if (!pf || !c.g) continue;
        L.push([c, pf.H - 0.015, (pf.c0 + pf.c1) / 2, pf.cx * 1.72, 0.1, (pf.c1 - pf.c0) * 0.6]);
        if (pf.z1 - pf.c1 > 0.55) L.push([c, pf.belt - 0.06, (pf.c1 + pf.z1) / 2 + 0.05, pf.hx * 1.6, 0.07, (pf.z1 - pf.c1) * 0.68]);
        if (pf.c0 - pf.z0 > 0.55) L.push([c, pf.belt - 0.06, (pf.z0 + pf.c0) / 2 - 0.02, pf.hx * 1.6, 0.07, (pf.c0 - pf.z0) * 0.62]);
      }
      const n = Math.max(1, L.length);
      SC.caps = new THREE.InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 2, 0.45), new THREE.MeshLambertMaterial({ color: 0xf3f6fa }), n);
      SC.caps.count = L.length; SC.caps.frustumCulled = false; SC.caps.name = 'snowCaps'; SC.capL = L; SC.capT = 0; scene.add(SC.caps);
    }
    SC.caps.visible = SC.capL.length > 0;
    if ((SC.capT -= dt) <= 0 && SC.caps.visible) {
      SC.capT = 0.25;
      const sy = 0.25 + 0.75 * Math.min(1, k * 1.4);
      SC.capL.forEach(([c, y, z, sx, h, sz], i) => {
        const g = c.g, gone = !g.parent || !g.visible || (c.box && c.box.off && c.cab && c.cab.off);
        if (gone) capM4.makeScale(0, 0, 0);
        else { capP.set(0, y + h * sy * 0.35, z); capS.set(sx, h * sy, sz); capM4.compose(capP, capQ, capS); capM4.premultiply(g.matrixWorld); }
        SC.caps.setMatrixAt(i, capM4);
      });
      SC.caps.instanceMatrix.needsUpdate = true;
    }
  }
  // fog mornings, the blood moon and snow: thicker / tinted air and a tinted key light (from the base setTime laid this
  // frame: fresh = world.setTime has re-based the fog colour since we last touched it)
  const redSun = new THREE.Color(1.0, 0.2, 0.12), redSky = new THREE.Color(0.55, 0.09, 0.07), airTC = new THREE.Color();
  function airMods(W, fresh) {
    const e = EXT; if (!scene.fog || e.snow + e.fog + e.blood < 0.001) return;
    const lit = W ? 0.22 + 0.78 * Math.min(1, W.daylight ?? 1) : 1, nt = W ? W.night || 0 : 0;
    scene.fog.density = scene.fog.density * (1 + e.snow * 0.9 + e.fog * 4.5) + e.fog * e.fog * (LOW ? 0.026 : 0.03);
    fogSet = scene.fog.density;
    if (!fresh) return;
    if (e.fog > 0.001) scene.fog.color.lerp(airTC.setRGB(0.66, 0.68, 0.7).multiplyScalar(lit), e.fog * 0.85);
    if (e.snow > 0.001) scene.fog.color.lerp(airTC.setRGB(0.8, 0.82, 0.86).multiplyScalar(lit), e.snow * 0.55);
    if (e.blood > 0.001) scene.fog.color.lerp(airTC.setRGB(0.15, 0.02, 0.016), e.blood * nt * 0.8);
    if (W && W.sun && W.hemi) {
      if (e.blood > 0.001 && nt > 0.05) { const b = e.blood * nt; W.sun.color.lerp(redSun, b * 0.8); W.sun.intensity *= 1 + b * 0.8; W.hemi.color.lerp(redSky, b * 0.55); W.hemi.intensity *= 1 + b * 0.15; }
      if (e.fog > 0.001) { W.sun.intensity *= 1 - e.fog * 0.55; W.hemi.intensity *= 1 + e.fog * 0.25; }   // the sun lost in the murk: soft, shadowless light
    }
  }
  // ---- [sky] lightning: a real forked bolt in the sky, far off over the rooftops, for the instant of each flash
  // (main.js rolls the strike and the thunder; we only draw it). A jagged main channel with a few dying branches,
  // built as flat ribbons facing the camera at the moment of the strike: a white-hot core in a blue-violet glow.
  const boltMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide });
  const boltGeo = new THREE.BufferGeometry();
  const bolt = new THREE.Mesh(boltGeo, boltMat); bolt.frustumCulled = false; bolt.renderOrder = 3; bolt.visible = false;
  scene.add(bolt);
  let boltT = -1, lastBF = 0;
  const bDir = new THREE.Vector3(), bSide = new THREE.Vector3();
  function makeBolt(cam, close, ahead = false, distOv = 0) {
    const za = ZA(), camO = za && za.camera;
    let a;
    if (camO && (ahead || Math.random() < 0.7)) { camO.getWorldDirection(bDir); a = Math.atan2(bDir.z, bDir.x) + (Math.random() - 0.5) * (ahead ? 0.4 : 1.6); }   // mostly somewhere you can see it
    else a = Math.random() * Math.PI * 2;
    const dist = distOv || Math.min(820, 260 + (1 - close) * 560), cx = cam.x + Math.cos(a) * dist, cz = cam.z + Math.sin(a) * dist;
    const top = 230 + Math.random() * 120;
    bSide.set(-Math.sin(a), 0, Math.cos(a));   // across the line of sight
    const P = [], C = [], I = [];
    const ribbon = (pts, w, glowW, b) => {   // pts: [x, y, z]...; a crisp core and a wide glow that fades to nothing at its edges
      for (const [ww, mid, edge] of [[glowW, 0.3 * b, 0], [w, 1.0 * b, 0.55 * b]]) {
        const s = P.length / 3, glow = ww === glowW;
        for (const q of pts) {
          P.push(q[0] - bSide.x * ww, q[1], q[2] - bSide.z * ww, q[0], q[1], q[2], q[0] + bSide.x * ww, q[1], q[2] + bSide.z * ww);
          for (const c of [edge, mid, edge]) C.push(c * (glow ? 0.7 : 1), c * (glow ? 0.75 : 1), c);   // the glow a little violet-blue
        }
        for (let i = 0; i < pts.length - 1; i++) { const j = s + i * 3; I.push(j, j + 1, j + 3, j + 3, j + 1, j + 4, j + 1, j + 2, j + 4, j + 4, j + 2, j + 5); }
      }
    };
    const walk = (x, y, z, yEnd, step, jag) => {
      const pts = [[x, y, z]];
      while (y > yEnd) {
        y -= step * (0.6 + Math.random() * 0.8);
        const o = (Math.random() - 0.5) * jag;
        x += bSide.x * o + (Math.random() - 0.5) * jag * 0.3; z += bSide.z * o + (Math.random() - 0.5) * jag * 0.3;
        pts.push([x, Math.max(y, yEnd), z]);
      }
      return pts;
    };
    const main = walk(cx, top, cz, 0, 9, 14);
    ribbon(main, 0.45, 9, 1);
    const nb = 2 + Math.floor(Math.random() * 3);
    for (let b = 0; b < nb; b++) {
      const at = main[1 + Math.floor(Math.random() * Math.min(main.length - 2, main.length * 0.6))];
      const br = walk(at[0], at[1], at[2], at[1] - 30 - Math.random() * 70, 7, 16);
      ribbon(br, 0.25, 5, 0.5);
    }
    boltGeo.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    boltGeo.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
    boltGeo.setIndex(I);
    boltMat.color.setRGB(1.6, 1.65, 2.0);
    sky2U.boltDir.value.set(cx - cam.x, top * 0.5, cz - cam.z).normalize();   // [gfx] the cloud deck lights up round it
    boltT = 0;
  }
  // ---- [gfx] the sky overlay (all devices; phones: fewer cloud octaves, no domain warp, coarser stars)
  const sky2U = {
    sunDir: { value: new THREE.Vector3(0, 1, 0) }, zen: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunCol: { value: new THREE.Color() }, moonDir: { value: new THREE.Vector3(0, 1, 0) },
    night: { value: 0 }, cloud: { value: 0.6 }, time: { value: 0 }, rain: { value: 0 }, sunny: { value: 0 }, boltK: { value: 0 }, boltDir: { value: new THREE.Vector3(0, 1, 0) }, fogCol: { value: new THREE.Color() },
    airCol: { value: new THREE.Color() }, airK: { value: 0 }, blueK: { value: 1 },   // [gfx2]   // [design] blueK: how much clear-sky blue this map's sky takes (W.preset.blue)
    blood: { value: 0 }, fogK: { value: 0 },   // [content]
  };
  const sky2 = new THREE.Mesh(new THREE.SphereGeometry(500, 32, 16), new THREE.ShaderMaterial({
    uniforms: sky2U, vertexShader: SKY2_VS, fragmentShader: SKY2_FS, side: THREE.BackSide, transparent: true, depthWrite: false, depthTest: true, fog: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    defines: { OCT: LOW > 1 ? 3 : LOW ? 4 : 5, WARP: LOW ? 0 : 1, STARRES: LOW ? '130.0' : '160.0' },
  }));
  sky2.renderOrder = -9; sky2.frustumCulled = false; sky2.name = 'sky2'; scene.add(sky2);
  let baseDome = null, atmo = null, atmoComp = null, fogMine = null, airK = 0;   // [gfx2] airK
  const airCol = new THREE.Color();   // [gfx2]
  const fogHor = new THREE.Color(), sunScr = new THREE.Vector3(), camFwd = new THREE.Vector3();
  const findDome = () => { baseDome = null; for (const o of scene.children) if (o !== sky2 && o.material && o.material.uniforms && o.material.uniforms.zen && o.material.uniforms.sunDir) { baseDome = o; break; } };
  const amb = ambientLife(scene, LOW);   // [fix100] birds, butterflies, fireflies, dust devils, blowing newspaper
  // ---- heat haze pass (put into the composer once, right after the scene render)
  let haze = null, hazeComposer = null;
  const hv = new THREE.Vector3(), fwd = new THREE.Vector3(), sandCol = new THREE.Color(0xc8a878), tc = new THREE.Color();
  let roofT = 0, fogSet = -1, fogBase = 0;
  const ZA = () => (typeof window !== 'undefined' && window.ZA) || null;
  function shelterUpd(dt, cam, house, W) {   // [content] (was inline in the rain: the snow shelters the same way)
    if (house) shelter.house.value.set(house.x, house.z, Math.cos(house.yaw), Math.sin(house.yaw)), shelter.houseHalf.value.set(house.hw, house.hd);
    else shelter.house.value.w = 2;
    // the 8 nearest porch roofs / canopies (world.rainRoofs: [{ x, z, hw, hd, y }])
    if ((roofT -= dt) <= 0) {
      roofT = 0.5;
      const list = (W && W.rainRoofs) || [];
      const near = list.length > 8 ? list.map(q => [q, (q.x - cam.x) ** 2 + (q.z - cam.z) ** 2]).sort((a, b) => a[1] - b[1]).slice(0, 8).map(a => a[0]) : list;
      for (let i = 0; i < 8; i++) { const q = near[i]; if (q) { shelter.roofs.value[i].set(q.x, q.z, q.hw, q.hd); shelter.roofY.value[i] = q.y; } else shelter.roofs.value[i].set(0, 0, 0, 0); }
    }
  }
  const R = {
    ext: EXT, snowMesh: snMesh, get snowCaps() { return SC.caps; },   // [content]
    // [content] main.js calls this right after a late world.setTime (paused, dead, in the bag...): put the fog / blood moon back
    after() { try { const za = ZA(), W = za && za.world; if (!scene.fog || EXT.snow + EXT.fog + EXT.blood < 0.001) return; if (scene.fog.density === fogSet) return; const fresh = !(fogMine && scene.fog.color.equals(fogMine)); airMods(W, fresh); if (fogMine) fogMine.copy(scene.fog.color); sky2U.fogCol.value.copy(scene.fog.color); } catch (e) { R.afterErr = String(e); } },
    mesh, splashes, sand, motes, wetK, gust, curtain, bolt, get amb() { return amb; },   // [fix100] amb: ambient life
    strike(close = 0.5, dist = 0) { const za = ZA(); if (za && za.camera) makeBolt(za.camera.position, close, true, dist); },   // test hook (boltHold: keep it on screen)
    gustNow: 0,
    noAtmo: typeof location !== 'undefined' && /[?&]noatmo/.test(location.search), noSky2: typeof location !== 'undefined' && /[?&]nosky2/.test(location.search),   // [gfx] A/B switches
    get sky2() { return sky2; }, get atmo() { return atmo; },   // [gfx]
    // the desert sandstorm: one a day at a random hour (force: start one now, for tests / the story)
    storm: { k: 0, day: -1, start: -1, end: -1, on: false },
    onSandstorm: null,
    startSandstorm(hours = 1.2) {
      const za = ZA(); const h = za && za.G ? za.G.hour : 12;
      R.storm.start = h; R.storm.end = h + hours; R.storm.day = za && za.G ? za.G.day : 0; R.storm.forced = true;
    },
    update(dt, t, cam, k, house, night) {
      const za = ZA(), W = za && za.world, G = za && za.G;
      const gu = R.gustNow = gust(t);
      const airFresh = !!scene.fog && !(fogMine && scene.fog.color.equals(fogMine));   // [content] world.setTime re-based the fog / lights this frame
      // ---- [content] snow
      snMesh.visible = EXT.snow > 0.02 && !!(G && G.state !== 'title');
      if (snMesh.visible) {
        sng.instanceCount = Math.floor(NSN * Math.min(1, EXT.snow * 1.15));
        snU.time.value = t; uni.cam.value.copy(cam);
        snU.wind.value.set(0.25 + 0.5 * gu, 0.08 + 0.2 * gu);
        const fc = scene.fog ? scene.fog.color : null, L0 = fc ? fc.r * 0.3 + fc.g * 0.59 + fc.b * 0.11 : 0.6;
        snU.col.value.setScalar(Math.min(1, Math.max(0.2, L0 * 1.5))); if (fc) snU.col.value.lerp(fc, 0.15);
        snU.alpha.value = (0.6 + 0.3 * EXT.snow) * (night ? 0.75 : 1);
        if (!mesh.visible) shelterUpd(dt, cam, house, W);
      }
      try { snowCover(W, G && G.state !== 'title' ? (EXT.cover ?? EXT.snow) : 0, dt); } catch (e) { R.snowErr = String(e); }
      // ---- rain
      mesh.visible = k > 0.02;
      if (mesh.visible) {
        g.instanceCount = Math.floor(N * Math.min(1, k * 1.1));
        uni.time.value = t; uni.cam.value.copy(cam);
        uni.wind.value.set(0.1 + k * 0.35 * gu, 0.05 + k * 0.15 * gu);
        // drops are lit by the scene: grey-white by day, only faint glints in the dark (the fog colour tracks the light)
        const dry = !!(W && W.presetName === 'desert');   /* [wave3] */
        const fc = scene.fog ? scene.fog.color : null, L0 = fc ? fc.r * 0.3 + fc.g * 0.59 + fc.b * 0.11 : 0.55, lum = fc ? Math.min(1, Math.max(0.12, L0 * 1.8)) : 1;
        /* [wave3] against a bright sky rain shows as faint grey threads, not white bars; the desert's thin shower is lighter still */
        uni.alpha.value = (0.2 + k * 0.16) * (night ? 0.7 : 1) * (1 - 0.3 * smooth(0.45, 0.8, L0)) * (dry ? 0.8 : 1) * (LOW ? 1.1 : 1);   /* [wave3] phones: the thinner streaks need a touch more to show at all */
        uni.col.value.setHex(0xb8c0c8).multiplyScalar(lum * 0.92); suni.col.value.setHex(0xc8d0d8).multiplyScalar(lum * 0.9);
        if (fc) { tc.setScalar(L0).lerp(fc, 0.3).multiplyScalar(1.25); uni.col.value.lerp(tc, 0.45); }   // [sky] drops pick up the colour of the sky they fall against   /* [wave3] mostly desaturated: the desert's sand-coloured fog made them cream-yellow */
        suni.ringK.value = dry ? 0.3 : 1;   /* [wave3] dry sand drinks the drops: few ripples (only on the town's paving) */
        shelterUpd(dt, cam, house, W);   // [content] (shared with the snow)
        // splashes: re-seat each one on the ground when its cycle comes round
        splashes.visible = true; sg.instanceCount = Math.floor(NS * Math.min(1, k * 1.3));
        suni.alpha.value = (0.22 + k * 0.2) * (night ? 0.6 : 1);
        let dirty = false;
        for (let i = 0; i < sg.instanceCount; i++) {
          const c = Math.floor(t / CYCLE + spl[i * 4 + 3]);
          if (c === cyc[i]) continue;
          cyc[i] = c; dirty = true;
          const a = Math.random() * 6.283, rr = 0.8 + Math.pow(Math.random(), 0.7) * 14;   // denser near you
          const x = cam.x + Math.cos(a) * rr, z = cam.z + Math.sin(a) * rr;
          let y = 0; try { if (W && W.groundY) y = W.groundY(x, z) || 0; } catch (e) { y = 0; }
          spl[i * 4] = x; spl[i * 4 + 1] = y + 0.01; spl[i * 4 + 2] = z;
        }
        if (dirty) sAttr.needsUpdate = true;
        // [design] a few of the splashes land on the parked cars' roofs and hoods (the drum of rain on a car)
        if (W && W.cars && Math.random() < 0.3) { const near = W.cars.filter(c => c && !c.dead && Math.hypot(c.x - cam.x, c.z - cam.z) < 12); if (near.length) { const i = Math.floor(Math.random() * sg.instanceCount), C = near[(Math.random() * near.length) | 0], a = Math.random() * 6.283, q = Math.random() * 0.6; spl[i * 4] = C.x + Math.cos(a) * q; spl[i * 4 + 1] = (C.h || 1.45) + 0.01; spl[i * 4 + 2] = C.z + Math.sin(a) * q; sAttr.needsUpdate = true; } }
        if (NDR) { if (t - drT.t > 2.5 || !drips.visible) { drT.t = t; dg2.instanceCount = placeDrips(W, cam); } drips.visible = dg2.instanceCount > 0 && !house; duni2.col.value.copy(suni.col.value); duni2.alpha.value = 0.55 * Math.min(1, k * 1.5) * (night ? 0.6 : 1); }
      } else { splashes.visible = false; drips.visible = false; }
      // [sky] the far curtains: same light as the drops, a touch of the fog colour so they melt into the distance
      if (curtain) {
        curtain.visible = k > 0.05;
        if (curtain.visible) {
          cuni.k.value = smooth(0.05, 0.8, k) * (night ? 0.75 : 1); cuni.gustK.value = gu;
          if (scene.fog) cuni.col.value.copy(scene.fog.color).lerp(uni.col.value, 0.45); else cuni.col.value.copy(uni.col.value);
        }
      }
      // [sky] lightning: a new strike shows up as G.boltFlash jumping back up (main.js sets it to 0.35)
      {
        const bf = (G && G.boltFlash) || 0;
        if (bf > lastBF + 0.1 && k > 0.3) {
          const C = za && za.C, base = W && W.night > 0.5 ? 0.45 : 0.18;
          const close = C ? Math.min(1, Math.max(0, (C.flash || 0) / base - 0.5)) : Math.random();
          try { makeBolt(cam, close); } catch (e) { boltT = -1; R.boltErr = String(e); }
        }
        lastBF = bf;
        if (boltT >= 0) {
          boltT += dt;
          // a return stroke, a dim gap, a second stroke down the same channel, then a fading flicker
          const f = R.boltHold ? 1 : boltT < 0.06 ? 1 : boltT < 0.11 ? 0.15 : boltT < 0.18 ? 0.85 : boltT < 0.42 ? 0.5 * (1 - (boltT - 0.18) / 0.24) * (0.6 + 0.4 * Math.sin(boltT * 90)) : 0;
          bolt.visible = f > 0.01;
          if (bolt.visible) boltMat.opacity = f; else if (boltT > 0.42) boltT = -1;
        } else bolt.visible = false;
      }
      // ---- how soaked you are: wet through in ~20 s of hard rain, dry in a few minutes
      const out = house ? 0 : 1;
      if (k * out > wetK.value) wetK.value = Math.min(k * out, wetK.value + dt * 0.05 * (0.3 + k));
      else wetK.value = Math.max(0, wetK.value - dt * 0.004);
      // ---- the desert
      const desert = !!(W && W.presetName === 'desert') && G && G.state !== 'title';
      let sk = 0, hk = 0;
      if (desert) {
        const S = R.storm, h = G.hour;
        if (S.day !== G.day && !S.forced) {   // plan today's storm
          S.day = G.day; S.start = 9 + Math.random() * 9; S.end = S.start + 0.8 + Math.random() * 0.7; S.on = false;
        }
        sk = smooth(S.start, S.start + 0.25, h) * (1 - smooth(S.end - 0.25, S.end, h));
        if (h > S.end) S.forced = false;
        if (sk > 0.05 && !S.on) {
          S.on = true;
          try { R.onSandstorm && R.onSandstorm(); } catch (e) { /* the announcement is optional */ }
          try { window.dispatchEvent(new CustomEvent('za:sandstorm')); } catch (e) { /* no window in tests */ }
        }
        if (sk < 0.01 && h > S.end) S.on = false;
        hk = smooth(10.5, 11.5, h) * (1 - smooth(15.5, 16.5, h)) * (1 - sk) * (1 - (G.insideK || 0) * 0.8);
      }
      R.storm.k = sk;
      // [gfx] the sky overlay follows the base sky's uniforms; the fog takes on the colour of the horizon it melts into
      if (!baseDome || baseDome.parent !== scene) findDome();
      sky2.visible = !!baseDome && !R.noSky2;
      const camO = za && za.camera, insideK = (G && G.insideK) || 0;
      if (baseDome) {
        const b = baseDome.material.uniforms;
        sky2U.sunDir.value.copy(b.sunDir.value); sky2U.moonDir.value.copy(b.moonDir.value); sky2U.zen.value.copy(b.zen.value); sky2U.hor.value.copy(b.hor.value); sky2U.sunCol.value.copy(b.sunCol.value);
        sky2U.night.value = b.night.value; sky2U.cloud.value = b.cloud.value; sky2U.time.value = t % 7200; sky2U.rain.value = Math.max(k, EXT.snow * 0.6); sky2U.sunny.value = Math.min(1, (W && W.sunny) || 0) * (1 - k) * (1 - EXT.snow) * (1 - EXT.fog); sky2U.blood.value = EXT.blood; sky2U.fogK.value = Math.min(1, EXT.fog * 0.95 + EXT.snow * 0.3);   // [content]
        sky2U.boltK.value = bolt.visible ? boltMat.opacity : 0;
        sky2.position.copy(camO ? camO.position : cam);
        { const sd0 = b.sunDir.value, up0 = smooth(0.02, 0.3, sd0.y), hl = b.hor.value.r * 0.3 + b.hor.value.g * 0.59 + b.hor.value.b * 0.11;   // [gfx2] the blue air of a fine day:
          // [design] the map's own sky (info.sky, see maps/kit.js): maxBlue caps the clear-day blue (prison 0.15: its cold grey
          // overcast isn't painted over with a blue sky); an overcast map with no cap gets a light one; else the preset's hint
          const MI = (za && za.MAPINFO) || (W && W.mapInfo), SKY = MI && MI.sky, PRb = W && W.preset;
          const blueK = SKY ? (SKY.maxBlue ?? (SKY.overcast ? 0.4 : 1)) : PRb ? (PRb.blue ?? (PRb.cloud >= 0.8 ? 0.15 : 1)) : 1; sky2U.blueK.value = blueK; skyInfo = SKY || null;
          airK = blueK * (1 - b.night.value) * up0 * (1 - Math.min(1, k * 1.5)) * (1 - sk) * (1 - b.cloud.value * 0.45) * (W && W.presetName === 'desert' ? 0.55 : W && W.presetName === 'jungle' ? 0.5 : 0.85);   // [gfx2] (the jungle keeps its humid haze)   // [gfx2] distance goes blue-grey, not beige (less in the desert's dust)
          airCol.setRGB(0.62, 0.74, 0.9).multiplyScalar(hl / 0.716 * 1.02); airCol.lerpColors(b.hor.value, airCol, Math.min(1, airK));   // [gfx2] same brightness as the horizon, bluer
          sky2U.airCol.value.copy(airCol); sky2U.airK.value = airK; }   // [gfx2]
        if (scene.fog && !R.noSky2 && !(fogMine && scene.fog.color.equals(fogMine))) {   // (only when world.setTime re-based it this frame: never compounds)
          const sd = b.sunDir.value, tw = (1 - smooth(0.05, 0.32, sd.y)) * smooth(-0.22, -0.03, sd.y);
          fogHor.copy(airCol).lerp(b.sunCol.value, tw * 0.25);   // [gfx2] airCol (the horizon, bluer by day)
          scene.fog.color.lerp(fogHor, (0.3 + tw * 0.25) * (1 - b.night.value * 0.4) * (1 - sk) * (1 - Math.min(1, k * 1.5)));   // (rain: the fog stays rain-grey)
          if (skyInfo && skyInfo.overcast && skyInfo.day && skyInfo.day.fog != null) scene.fog.color.lerp(fogSky.set(skyInfo.day.fog), 0.5 * (1 - b.night.value) * (1 - Math.min(1, k * 1.5)));   // [design] info.sky: the map keeps its own grey air
        }
        sky2U.fogCol.value.copy(scene.fog ? scene.fog.color : b.hor.value);
      }
      // [gfx] the atmosphere pass (Mac / desktop only: phones have no scene depth to read)
      const comp2 = za && za.composer;
      if (comp2 && !LOW && baseDome && camO && !R.noAtmo) {
        if (atmoComp !== comp2) {
          atmoComp = comp2; atmo = null;
          try {
            if (comp2.renderTarget1 && comp2.renderTarget1.depthTexture) {
              atmo = new AtmoPass(); atmo.comp = comp2;
              const bi = comp2.passes.findIndex(p => p.constructor && p.constructor.name === 'UnrealBloomPass');
              const oi = comp2.passes.findIndex(p => p.constructor && p.constructor.name === 'OutputPass');
              comp2.insertPass(atmo, bi >= 0 ? bi : oi >= 0 ? oi : comp2.passes.length);   // before the bloom: the shafts and the sun haze glow too
            }
          } catch (e) { atmo = null; R.atmoErr = String(e); }
        }
        if (atmo) {
          const U = atmo.uniforms, b = baseDome.material.uniforms, sd = b.sunDir.value, nt = b.night.value, cl = b.cloud.value;
          const sunUp = smooth(-0.06, 0.06, sd.y), glow = (1 - nt) * sunUp * (1 - cl * 0.45) * (1 - Math.min(1, k * 1.6)) * (1 - sk);   // (rain: the sun is gone behind the deck)
          U.projInv.value.copy(camO.projectionMatrixInverse); U.camWorld.value.copy(camO.matrixWorld); U.camPos.value.setFromMatrixPosition(camO.matrixWorld);
          U.sunDir.value.copy(sd); U.sunCol.value.copy(b.sunCol.value); U.horCol.value.copy(airCol);   // [gfx2] airCol
          U.fogCol.value.copy(scene.fog ? scene.fog.color : b.hor.value); U.fogD.value = scene.fog ? scene.fog.density : 0;
          U.glowK.value = glow * (1 - EXT.fog * 0.9); U.lowSun.value = 1 - smooth(0, 0.55, sd.y);   // [content] fog: no warm sun haze
          if (EXT.fog > 0.001) U.horCol.value.lerp(U.fogCol.value, Math.min(1, EXT.fog * 1.1));   // [content] the murk is grey all round
          // ground mist: thick at dawn, some at night, in rain; a wisp by day; none indoors or in the desert's dry air
          const hr = G ? G.hour : 12, dawn = smooth(4.5, 6, hr) * (1 - smooth(7.5, 9.5, hr));
          const desertK = W && W.presetName === 'desert' ? 0.35 : 1;
          U.mistK.value = (0.004 + dawn * 0.014 + nt * 0.012 + k * 0.006) * desertK * (1 - insideK) * (1 - sk);
          U.mistK.value += EXT.fog * 0.05 * (1 - insideK); U.mistH.value = 1.8 + k * 1.5 + dawn + EXT.fog * 5;   // [content] fog morning
          U.mistCol.value.copy(U.fogCol.value).lerp(b.hor.value, 0.3).multiplyScalar((1 + (1 - nt) * 0.08) * (1 - k * 0.4));
          try { U.gY.value = W && W.groundY ? W.groundY(U.camPos.value.x, U.camPos.value.z) || 0 : 0; } catch (e) { U.gY.value = 0; }
          U.wetK2.value = k * (1 - insideK);
          { const pn = W && W.presetName, damp = pn === 'desert' ? 0 : pn === 'jungle' ? 0.25 : 0.5;   // [gfx2] reflections: soaked in rain, a damp sheen at night
            U.refK.value = Math.min(1, k * 1.6 + nt * damp) * (1 - insideK); U.cN.value = camO.near; U.cF.value = camO.far;
            U.viewProj.value.copy(camO.matrixWorld).invert().premultiply(camO.projectionMatrix); }   // [gfx2]
          // the light shafts: only when you're looking toward a sun that's up
          camO.getWorldDirection(camFwd);
          const facing = smooth(0.0, 0.35, camFwd.dot(sd));
          let rk = 0;
          if (facing > 0 && glow > 0.01) {
            sunScr.copy(U.camPos.value).addScaledVector(sd, 1000).project(camO);
            atmo.rmat.uniforms.sunUV.value.set(sunScr.x * 0.5 + 0.5, sunScr.y * 0.5 + 0.5);
            rk = facing * glow * (1 - smooth(1.0, 1.9, Math.max(Math.abs(sunScr.x), Math.abs(sunScr.y)))) * (1 - insideK * 0.6) * (1 + U.lowSun.value * 0.8);
          }
          U.rayK.value = rk * 0.5;
          atmo.enabled = true;
        }
      } else if (atmo && (R.noAtmo || LOW)) atmo.enabled = false;
      if (scene.fog) {
        // world.setTime re-bases the fog each frame; if it didn't this frame, start from the last base so it can't compound
        if (scene.fog.density !== fogSet) fogBase = scene.fog.density;
        if (sk > 0.001) {
          const lit = W ? 0.3 + 0.7 * Math.min(1, W.daylight ?? 1) : 1;
          scene.fog.density = fogBase * (1 + 3 * sk) + 0.02 * sk;   // x4, plus enough dust that you really can't see far
          scene.fog.color.lerp(tc.copy(sandCol).multiplyScalar(lit), sk * 0.85);
          fogSet = scene.fog.density;
        } else if (!LOW && airK > 0.01) { scene.fog.density = fogBase * (1 - 0.25 * airK); fogSet = scene.fog.density; }   // [gfx2] clearer air on a fine day (Mac / desktop only: on phones the fog sets the draw distance)
        else { scene.fog.density = fogBase; fogSet = -1; }
      }
      airMods(W, airFresh);   // [content] fog mornings, snow, the blood moon
      if (scene.fog) (fogMine || (fogMine = new THREE.Color())).copy(scene.fog.color);   // [gfx] (what we left it at: see the fog sync above)
      if (scene.fog && EXT.snow + EXT.fog + EXT.blood > 0.001) sky2U.fogCol.value.copy(scene.fog.color);   // [content]
      sand.visible = sk > 0.01;
      if (sand.visible) {
        uni.time.value = t; uni.cam.value.copy(cam);
        duni.k.value = sk;
        duni.light.value = W ? 0.3 + 0.75 * Math.min(1, W.daylight ?? 1) : 1;
        const ang = 0.4 + Math.sin(t * 0.03) * 0.3;   // the storm comes from one side, veering slowly
        duni.wind.value.set(Math.cos(ang), Math.sin(ang)).multiplyScalar(0.7 + gu * 0.6);
      }
      // [wave3] dust motes: catch the sun by day; thick in the desert (and in a sandstorm's tail), washed out of the air by rain
      {
        const b = baseDome && baseDome.material.uniforms, sunY = b ? b.sunDir.value.y : 0.5, dl = W ? Math.min(1, W.daylight ?? 1) : 1;
        const pn = W && W.presetName, base = pn === 'desert' ? 1 : pn === 'jungle' ? 0.8 : 0.55;
        const tgt = (G && G.state !== 'title' ? 1 : 0) * base * dl * smooth(0.02, 0.25, sunY) * (1 - Math.min(1, k * 2.5)) * (1 - sk * 0.6) * (night ? 0 : 1) * (1 + insideK * 0.4);
        moteK += (tgt - moteK) * Math.min(1, dt * 0.8);
        motes.visible = moteK > 0.02;
        if (motes.visible) {
          uni.time.value = t; uni.cam.value.copy(cam);
          muni.k.value = moteK * 0.7;
          if (b) muni.col.value.copy(b.sunCol.value).lerp(tc.setRGB(1, 0.95, 0.85), 0.5); else muni.col.value.setRGB(1, 0.92, 0.78);
        }
      }
      // heat haze
      const comp = za && za.composer;
      if (comp && !LOW && (hk > 0.01 || haze)) {
        if (haze !== HAZE_OFF && (!haze || hazeComposer !== comp)) {   // [extra-i] HAZE_OFF: it broke once, never again
          hazeComposer = comp; haze = null;
          try {
            // [extra] the composer is built with scene depth (main.js buildComposer); the haze goes right after the AO pass
            if (comp.renderTarget1 && comp.renderTarget1.depthTexture) {
              haze = new HazePass(HAZE); haze.comp = comp;
              const ai = comp.passes.findIndex(p => p.gtaoMaterial || (p.constructor && p.constructor.name === 'GTAOPass'));
              comp.insertPass(haze, ai >= 0 ? ai + 1 : Math.min(1, comp.passes.length));
            }
          } catch (e) { haze = null; }
        }
        if (haze && haze !== HAZE_OFF && haze.enabled && (haze.chk = (haze.chk || 0) + 1) <= 4 && haze.chk >= 2) {   // [extra-i] safety net
          try {
            const gl = (comp.renderer || za.renderer).getContext();
            if (gl.getError() === 1282) { comp.removePass(haze); haze.dispose(); haze = HAZE_OFF; R.hazeOff = true; }
          } catch (e) { }
        }
        if (haze && haze !== HAZE_OFF) {
          haze.enabled = hk > 0.01;
          if (haze.enabled) {
            const camO = za.camera;
            haze.uniforms.time.value = t; haze.uniforms.k.value = hk; haze.uniforms.near.value = camO.near; haze.uniforms.far.value = camO.far;
            camO.getWorldDirection(fwd); fwd.y = 0; if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1); fwd.normalize();
            hv.setFromMatrixPosition(camO.matrixWorld).addScaledVector(fwd, 2000).project(camO);
            haze.uniforms.hy.value = Math.min(1.2, Math.max(-0.2, hv.y * 0.5 + 0.5));
          }
        }
      }
      R.hazeK = hk;
      try { amb.update(dt, t, { W, G, cam, k, night, house, gust: gu, sk }); } catch (e) { R.ambErr = String(e); }   // [fix100]
    },
  };
  scene.userData.weather = R;   // (reachable from tests and other modules: ZA.scene.userData.weather)
  return R;
}

// ================================================================ [fix100] ambient life
// ambientLife(scene): the world feels alive between the zombies. Flocks of birds wheeling over every map by day
// (crows, gulls over the stadium, high soaring vultures over the desert); butterflies in the jungle by day and
// fireflies blinking in it at night; dust devils spinning across the desert flats (the noon heat haze is the haze
// pass above); sheets of newspaper blown down the street on Maple and round the stadium concourse.
// One draw call per kind, only the current map's kinds visible; birds / butterflies / paper are a few dozen
// instance matrices on the CPU, fireflies and the dust devils move entirely on the GPU. Phones get about half.
const AVS_FF = `
  attribute vec4 sd; uniform float time, box, base, k; uniform vec3 cam; varying float vA;
  void main(){
    vec2 xz = sd.xz * box + vec2(sin(time * 0.31 + sd.w * 17.0), cos(time * 0.27 + sd.w * 11.0)) * 1.4;
    xz = cam.xz + mod(xz - cam.xz + box * 0.5, box) - box * 0.5;
    vec3 p = vec3(xz.x, base + 0.35 + sd.y * 2.6 + sin(time * 0.8 + sd.w * 23.0) * 0.35, xz.y);
    float bl = pow(max(0.0, sin(time * (0.7 + sd.w * 0.9) + sd.w * 40.0)), 5.0);
    float d = length(p - cam);
    vA = k * bl * smoothstep(box * 0.5, box * 0.3, d);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_PointSize = 0.22 * 700.0 / max(0.5, -mv.z);
    gl_Position = projectionMatrix * mv;
  }`;
const AFS_FF = `
  varying float vA;
  void main(){ float d = length(gl_PointCoord - 0.5); float a = exp(-d * d * 60.0) + exp(-d * d * 10.0) * 0.35; if (a * vA < 0.01) discard;
    gl_FragColor = vec4(vec3(0.75, 1.0, 0.35) * (1.0 + exp(-d * d * 200.0)), a * vA); }`;
const AVS_DD = `
  attribute vec4 sd; uniform float time, light; uniform vec4 dv[2]; uniform vec3 cam; varying float vA; varying float vT;
  void main(){
    vec4 D = sd.z < 0.5 ? dv[0] : dv[1];          // x, ground y, z, strength
    float H = 14.0 + 6.0 * D.w;
    float u = fract(sd.x + time * 0.18 * (0.8 + sd.w * 0.4));   // rising up the column
    float h = u * H, ring = step(0.82, sd.w);                  // a few grains skirting the base as a dust ring
    float r = ring > 0.5 ? 2.0 + sd.y * 3.5 : 0.35 + pow(u, 1.4) * 4.2;
    float ang = sd.y * 6.2832 + time * (ring > 0.5 ? 1.4 : 4.5 - u * 2.5);
    vec3 p = vec3(D.x + cos(ang) * r + sin(time * 0.7 + u * 3.0) * u * 1.6, D.y + (ring > 0.5 ? sd.x * 0.8 : h), D.z + sin(ang) * r);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    float s = ring > 0.5 ? 2.2 : 0.7 + u * 2.6;
    gl_PointSize = s * 700.0 / max(1.0, -mv.z);
    vA = D.w * (ring > 0.5 ? 0.16 : 0.22 * smoothstep(0.0, 0.08, u) * (1.0 - smoothstep(0.6, 1.0, u))) * smoothstep(3.0, 10.0, length(p - cam));
    vT = sd.w;
    gl_Position = projectionMatrix * mv;
  }`;
const AFS_DD = `
  uniform float light; varying float vA; varying float vT;
  void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); a *= a; if (a * vA < 0.004) discard;
    gl_FragColor = vec4(mix(vec3(0.78, 0.66, 0.5), vec3(0.66, 0.54, 0.4), vT) * light, a * vA); }`;
function ambientLife(scene, LOW) {
  const rnd = (a, b) => a + Math.random() * (b - a), tm = { value: 0 }, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(), V = new THREE.Vector3(), col = new THREE.Color();
  const flap = (m, amp, freq) => {   // wings (|x| beyond the body) beat up and down, out of phase per instance
    m.onBeforeCompile = sh => {
      sh.uniforms.time = tm;
      sh.vertexShader = 'uniform float time;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        { float ph = float(gl_InstanceID) * 1.913, ax = abs(transformed.x);
          float glide = ${freq < 12 ? 'smoothstep(-0.3, 0.5, sin(time * 0.33 + ph))' : '1.0'};
          float w = sin(time * ${freq.toFixed(1)} * (0.9 + fract(ph) * 0.2) + ph) * glide;
          transformed.y += ax * w * ${amp.toFixed(2)}; transformed.x *= 1.0 - abs(w) * ${(amp * 0.35).toFixed(2)}; }`);
    };
    m.customProgramCacheKey = () => 'ambFlap' + amp + freq;
  };
  const canvasTex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const A = { kinds: {} };
  // ---- birds: a body, a head, a tail fan and two swept wings with feathered (textured) tips
  const NB = LOW > 1 ? 14 : 24;
  {
    const P = [0, 0, 0.16, 0.05, 0, 0, 0, 0.035, 0, 0, 0, 0.16, 0, 0.035, 0, -0.05, 0, 0, 0, 0, 0.16, -0.05, 0, 0, 0, -0.03, 0, 0, 0, 0.16, 0, -0.03, 0, 0.05, 0, 0,   // body (front)
      0.05, 0, 0, 0, 0.035, 0, 0, 0, -0.22, 0, 0.035, 0, -0.05, 0, 0, 0, 0, -0.22, -0.05, 0, 0, 0, -0.03, 0, 0, 0, -0.22, 0, -0.03, 0, 0.05, 0, 0, 0, 0, -0.22,   // body (back)
      0, 0.01, -0.18, -0.07, 0, -0.32, 0.07, 0, -0.32,   // tail
      0.04, 0.01, 0.06, 0.4, 0.02, -0.04, 0.04, 0.01, -0.07, 0.4, 0.02, -0.04, 0.32, 0.01, -0.14, 0.04, 0.01, -0.07,   // right wing
      -0.04, 0.01, 0.06, -0.04, 0.01, -0.07, -0.4, 0.02, -0.04, -0.4, 0.02, -0.04, -0.04, 0.01, -0.07, -0.32, 0.01, -0.14];   // left wing
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
    const uv = []; for (let i = 0; i < P.length; i += 3) uv.push(Math.min(1, Math.abs(P[i]) / 0.4), 0.5 + P[i + 2] * 2); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
    const tex = canvasTex(64, 64, (c, w, h) => { const gr = c.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#d8d8d8'); gr.addColorStop(0.6, '#bdbdbd'); gr.addColorStop(1, '#6a6a6a'); c.fillStyle = gr; c.fillRect(0, 0, w, h); c.strokeStyle = 'rgba(30,30,30,0.5)'; for (let x = 30; x < w; x += 5) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x - 6, h); c.stroke(); } });
    const m = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }); flap(m, 0.9, 9);
    const im = new THREE.InstancedMesh(g, m, NB); im.frustumCulled = false; im.visible = false; im.castShadow = false; scene.add(im);
    for (let i = 0; i < NB; i++) im.setColorAt(i, col.setRGB(1, 1, 1));
    const flocks = Array.from({ length: LOW > 1 ? 2 : 3 }, (_, f) => ({ x: 0, z: 0, y: 30, a: Math.random() * 6.28, r: rnd(10, 22), w: rnd(0.12, 0.22) * (f % 2 ? -1 : 1), vx: 0, vz: 0, set: false }));
    const birds = Array.from({ length: NB }, (_, i) => ({ f: i % flocks.length, ph: Math.random() * 6.28, dr: rnd(-4, 4), dy: rnd(-2, 2), sp: rnd(0.9, 1.1) }));
    A.kinds.birds = { im, flocks, birds, kind: '' };
  }
  // ---- butterflies: two painted wings on a hinge (white-based pattern tinted per butterfly: morpho blue, monarch, yellow)
  const NBF = LOW > 1 ? 10 : 20;
  {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.04, 0.07, 0, 0.05, 0.08, 0, -0.04, 0, 0, 0.04, 0.08, 0, -0.04, 0, 0, -0.04, 0, 0, 0.04, 0, 0, -0.04, -0.08, 0, -0.04, 0, 0, 0.04, -0.08, 0, -0.04, -0.07, 0, 0.05], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0.5, 1, 1, 1, 1, 0, 0.5, 1, 1, 0, 0.5, 0, 0.5, 1, 0.5, 0, 0, 0, 0.5, 1, 0, 0, 0, 1], 2)); g.computeVertexNormals();
    const tex = canvasTex(128, 64, (c, w, h) => {
      for (const s of [-1, 1]) {
        c.save(); c.translate(w / 2, 0); c.scale(s, 1);
        c.fillStyle = '#141210'; c.beginPath(); c.moveTo(0, 2); c.bezierCurveTo(40, -6, 66, 10, 60, 30); c.bezierCurveTo(58, 46, 40, 64, 4, 60); c.closePath(); c.fill();   // the black border
        c.fillStyle = '#fff'; c.beginPath(); c.moveTo(3, 8); c.bezierCurveTo(36, 2, 54, 14, 50, 30); c.bezierCurveTo(48, 42, 34, 54, 6, 52); c.closePath(); c.fill();
        c.strokeStyle = 'rgba(20,18,16,0.8)'; c.lineWidth = 1.5; for (let k = 0; k < 5; k++) { c.beginPath(); c.moveTo(3, 30); c.lineTo(50 - k * 4, 6 + k * 11); c.stroke(); }   // veins
        c.fillStyle = '#fffbe8'; for (let k = 0; k < 6; k++) { c.beginPath(); c.arc(54 - k * 2, 14 + k * 7, 1.6, 0, 7); c.fill(); }   // white spots along the edge
        c.restore();
      }
      c.fillStyle = '#1a1612'; c.fillRect(w / 2 - 2, 6, 4, 48);   // the body
    });
    const m = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide, alphaTest: 0.5 }); flap(m, 1.6, 17);   // (unpainted canvas is clear: the wing shape)
    const im = new THREE.InstancedMesh(g, m, NBF); im.frustumCulled = false; im.visible = false; scene.add(im);
    const COLS = [[0.2, 0.45, 1.0], [1.0, 0.5, 0.08], [1.0, 0.85, 0.2], [0.95, 0.95, 0.9], [0.55, 0.9, 0.35]];
    for (let i = 0; i < NBF; i++) { const c = COLS[i % COLS.length]; im.setColorAt(i, col.setRGB(c[0], c[1], c[2])); }
    const bf = Array.from({ length: NBF }, () => ({ x: 0, z: 0, ox: 0, oz: 0, ph: Math.random() * 6.28, f: rnd(0.3, 0.6), set: false }));
    A.kinds.bfly = { im, bf };
  }
  // ---- fireflies (GPU)
  {
    const N = LOW > 1 ? 70 : 140, box = 34, sd = new Float32Array(N * 4);
    for (let i = 0; i < N * 4; i++) sd[i] = Math.random();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('sd', new THREE.Float32BufferAttribute(sd, 4));
    const u = { time: tm, box: { value: box }, base: { value: 0 }, k: { value: 0 }, cam: { value: new THREE.Vector3() } };
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, vertexShader: AVS_FF, fragmentShader: AFS_FF, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    pts.frustumCulled = false; pts.visible = false; pts.renderOrder = 6; scene.add(pts);
    A.kinds.ff = { pts, u };
  }
  // ---- dust devils (GPU, up to two at a time)
  {
    const N = LOW > 1 ? 260 : 520, sd = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) { sd[i * 4] = Math.random(); sd[i * 4 + 1] = Math.random(); sd[i * 4 + 2] = i % 2; sd[i * 4 + 3] = Math.random(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(N * 3), 3)); g.setAttribute('sd', new THREE.Float32BufferAttribute(sd, 4));
    const u = { time: tm, light: { value: 1 }, cam: { value: new THREE.Vector3() }, dv: { value: [new THREE.Vector4(), new THREE.Vector4()] } };
    const pts = new THREE.Points(g, new THREE.ShaderMaterial({ uniforms: u, vertexShader: AVS_DD, fragmentShader: AFS_DD, transparent: true, depthWrite: false, fog: false }));
    pts.frustumCulled = false; pts.visible = false; pts.renderOrder = 6; scene.add(pts);
    A.kinds.dd = { pts, u, d: [{ t: -1 }, { t: -rnd(10, 30) }] };
  }
  // ---- wind-blown newspaper: a printed, slightly curled sheet tumbling down the street on the gusts
  const NP = LOW > 1 ? 6 : 10;
  {
    const g = new THREE.PlaneGeometry(0.38, 0.29, 4, 1); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Math.pow(p.getX(i) / 0.19, 2) * 0.025); g.computeVertexNormals();
    const tex = canvasTex(256, 192, (c, w, h) => {
      c.fillStyle = '#e4ddcb'; c.fillRect(0, 0, w, h);
      c.fillStyle = '#2a2724'; c.fillRect(10, 8, w - 20, 16);   // headline
      c.fillStyle = '#7d7468'; c.fillRect(10, 32, 110, 70);     // a photo
      c.fillStyle = 'rgba(40,36,32,0.55)';
      for (let col2 = 0; col2 < 4; col2++) for (let y = col2 < 2 ? 110 : 32; y < h - 8; y += 5) { const x0 = 10 + col2 * 60; c.fillRect(x0, y, 52 - (Math.random() < 0.15 ? 20 : 0), 2); }
      c.fillStyle = 'rgba(120,100,60,0.18)'; c.beginPath(); c.arc(w * 0.7, h * 0.7, 30, 0, 7); c.fill();   // a water stain
    });
    const m = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
    const im = new THREE.InstancedMesh(g, m, NP); im.frustumCulled = false; im.visible = false; im.receiveShadow = true; scene.add(im);
    const sh = Array.from({ length: NP }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), r: new THREE.Vector3(), w: new THREE.Vector3(), set: false, air: 0 }));
    A.kinds.paper = { im, sh };
  }
  const hide = () => { for (const k of ['birds', 'bfly', 'paper']) A.kinds[k].im.visible = false; A.kinds.ff.pts.visible = false; A.kinds.dd.pts.visible = false; };
  // o: { W, G, cam, k (rain), night, house, gust, sk (sandstorm) }
  A.update = (dt, t, o) => {
    const { W, G, cam } = o;
    if (!W || (G && G.state === 'title' && !W.mapId)) { hide(); return; }
    tm.value = t;
    const map = W.mapId || 'maple', day = Math.min(1, W.daylight ?? 1), inside = !!o.house || (G && G.insideK > 0.5);
    let gy = 0; try { gy = W.groundY ? W.groundY(cam.x, cam.z) || 0 : 0; } catch (e) { gy = 0; }
    const ground = (x, z) => { try { return W.groundY ? W.groundY(x, z) || 0 : 0; } catch (e) { return gy; } };
    // birds
    {
      const B = A.kinds.birds, on = day > 0.3 && o.k < 0.45 && o.sk < 0.2;
      B.im.visible = on;
      if (on) {
        const kind = map === 'stadium' ? 'gull' : map === 'desert' ? 'vulture' : 'crow';
        if (B.kind !== kind) { B.kind = kind; for (let i = 0; i < NB; i++) B.im.setColorAt(i, kind === 'gull' ? col.setRGB(1, 1, 1) : kind === 'vulture' ? col.setRGB(0.26, 0.2, 0.16) : col.setRGB(0.16, 0.16, 0.18)); B.im.instanceColor.needsUpdate = true; for (const f of B.flocks) f.set = false; }
        const sc = kind === 'vulture' ? 2.6 : kind === 'gull' ? 1.5 : 1.1;
        for (const f of B.flocks) {
          if (!f.set || Math.hypot(f.x - cam.x, f.z - cam.z) > 160) {   // a new flock somewhere you can see it
            const a = Math.random() * 6.28, d = rnd(30, 90); f.x = cam.x + Math.cos(a) * d; f.z = cam.z + Math.sin(a) * d; f.y = gy + (kind === 'vulture' ? rnd(45, 70) : rnd(18, 40)); f.set = true;
            const h = Math.random() * 6.28; f.vx = Math.cos(h) * rnd(2, 5); f.vz = Math.sin(h) * rnd(2, 5);
          }
          f.a += f.w * dt * (kind === 'vulture' ? 0.6 : 1); f.x += f.vx * dt * 0.4; f.z += f.vz * dt * 0.4;
        }
        for (let i = 0; i < NB; i++) {
          const b = B.birds[i], f = B.flocks[b.f], a = f.a * b.sp + b.ph * (kind === 'vulture' ? 1 : 0.25), r = f.r + b.dr;
          const x = f.x + Math.cos(a) * r, z = f.z + Math.sin(a) * r, y = f.y + b.dy + Math.sin(t * 0.5 + b.ph) * 1.2;
          const yaw = Math.atan2(-Math.sin(a) * Math.sign(f.w), Math.cos(a) * Math.sign(f.w));
          E.set(0, yaw, -Math.sign(f.w) * 0.35, 'YXZ'); Q.setFromEuler(E);
          B.im.setMatrixAt(i, M.compose(V.set(x, y, z), Q, S.setScalar(sc)));
        }
        B.im.instanceMatrix.needsUpdate = true;
      }
    }
    // butterflies (jungle, by day)
    {
      const F = A.kinds.bfly, on = map === 'jungle' && day > 0.45 && o.k < 0.3 && !inside;
      F.im.visible = on;
      if (on) {
        for (let i = 0; i < NBF; i++) {
          const b = F.bf[i];
          if (!b.set || Math.hypot(b.ox - cam.x, b.oz - cam.z) > 22) { const a = Math.random() * 6.28, d = rnd(3, 16); b.ox = cam.x + Math.cos(a) * d; b.oz = cam.z + Math.sin(a) * d; b.gy = ground(b.ox, b.oz); b.set = true; }
          const tt = t * b.f + b.ph, x = b.ox + Math.sin(tt) * 2.2 + Math.sin(tt * 2.7) * 0.6, z = b.oz + Math.cos(tt * 0.8) * 2.0, y = b.gy + 0.7 + Math.sin(tt * 1.9) * 0.4 + Math.abs(Math.sin(t * 3.1 + b.ph)) * 0.15;
          const yaw = Math.atan2(Math.cos(tt) * 2.2, -Math.sin(tt * 0.8) * 1.6);
          E.set(0.35, yaw, 0, 'YXZ'); Q.setFromEuler(E);
          F.im.setMatrixAt(i, M.compose(V.set(x, y, z), Q, S.setScalar(1.2)));
        }
        F.im.instanceMatrix.needsUpdate = true;
      }
    }
    // fireflies (jungle, at night)
    {
      const F = A.kinds.ff, k = map === 'jungle' && !inside ? (1 - Math.min(1, day / 0.35)) * (1 - Math.min(1, o.k * 2)) : 0;
      F.pts.visible = k > 0.02;
      if (F.pts.visible) { F.u.k.value = k; F.u.cam.value.copy(cam); F.u.base.value = gy; }
    }
    // dust devils (desert, the hot middle of the day, never inside a sandstorm)
    {
      const D = A.kinds.dd, on = map === 'desert' && G && G.hour > 9.5 && G.hour < 18 && o.sk < 0.1;
      let any = false;
      for (let j = 0; j < 2; j++) {
        const d = D.d[j], v = D.u.dv.value[j];
        if (!on) { v.w = 0; continue; }
        if (d.t < 0) { d.t += dt; if (d.t >= 0) { const a = Math.random() * 6.28, dist = rnd(35, 90); d.x = cam.x + Math.cos(a) * dist; d.z = cam.z + Math.sin(a) * dist; d.life = rnd(22, 45); d.hx = rnd(-1, 1); d.hz = rnd(-1, 1); } else { v.w = 0; continue; } }
        d.t += dt; d.x += (d.hx * 2.2 + Math.sin(t * 0.3 + j) * 1.5) * dt; d.z += (d.hz * 2.2 + Math.cos(t * 0.23 + j * 2) * 1.5) * dt;
        const k = smooth(0, 4, d.t) * (1 - smooth(d.life - 5, d.life, d.t));
        if (d.t > d.life) { d.t = -rnd(8, 40); v.w = 0; continue; }
        v.set(d.x, ground(d.x, d.z), d.z, k); any = true;
      }
      D.pts.visible = any;
      if (any) { D.u.cam.value.copy(cam); D.u.light.value = 0.35 + 0.75 * day; }
    }
    // newspaper (Maple and the stadium)
    {
      const P = A.kinds.paper, on = (map === 'maple' || map === 'stadium') && !inside;
      P.im.visible = on;
      if (on) {
        const wa = t * 0.02 + 0.7, gu = o.gust, wx = Math.cos(wa) * (1.2 + gu * 4.5) * (1 - o.k * 0.7), wz = Math.sin(wa) * (1.2 + gu * 4.5) * (1 - o.k * 0.7);
        for (let i = 0; i < NP; i++) {
          const s = P.sh[i], dx = s.p.x - cam.x, dz = s.p.z - cam.z;
          if (!s.set || dx * dx + dz * dz > 30 * 30) {   // a new sheet, upwind of you, so it blows past
            const a = Math.atan2(-wz, -wx) + rnd(-1.2, 1.2), d = rnd(6, 26); s.p.set(cam.x + Math.cos(a) * d, 0, cam.z + Math.sin(a) * d); s.p.y = ground(s.p.x, s.p.z) + 0.01;
            s.v.set(0, 0, 0); s.r.set(0, Math.random() * 6.28, 0); s.w.set(0, 0, 0); s.set = true; s.air = 0;
          }
          const gyy = ground(s.p.x, s.p.z), onG = s.p.y <= gyy + 0.02;
          const lift = onG && gu > 0.62 && Math.random() < dt * 1.5 * (1 - o.k);   // a gust picks it up
          if (lift) { s.v.y = rnd(1.2, 3.2); s.w.set(rnd(-6, 6), rnd(-3, 3), rnd(-6, 6)); s.air = 1; }
          const drag = onG ? 1.8 : 1.1;
          s.v.x += (wx * (onG ? 0.5 : 1) - s.v.x) * Math.min(1, drag * dt); s.v.z += (wz * (onG ? 0.5 : 1) - s.v.z) * Math.min(1, drag * dt);
          if (!onG) { s.v.y -= 2.4 * dt; s.v.y *= 1 - Math.min(1, 1.2 * dt); }   // a sheet falls slowly, fluttering
          s.p.addScaledVector(s.v, dt);
          if (s.p.y <= gyy + 0.01) { s.p.y = gyy + 0.01; s.v.y = 0; s.r.x *= 1 - Math.min(1, 6 * dt); s.r.z *= 1 - Math.min(1, 6 * dt); s.w.multiplyScalar(1 - Math.min(1, 4 * dt)); if (onG && Math.hypot(s.v.x, s.v.z) > 0.5) s.r.y += (Math.sin(t * 3 + i) * 0.6) * dt; }   // flat on the ground, skidding along
          else s.r.addScaledVector(s.w, dt);
          E.set(s.r.x, s.r.y, s.r.z, 'YXZ'); Q.setFromEuler(E);
          P.im.setMatrixAt(i, M.compose(V.copy(s.p), Q, S.setScalar(1)));
        }
        P.im.instanceMatrix.needsUpdate = true;
      }
    }
  };
  return A;
}
