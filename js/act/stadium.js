// js/act/stadium.js — HARBOR CITY STADIUM [act] (40–44, 58): a football to kick about, goals that count, a penalty
// shootout against a real keeper, the big screen's message, sitting in the stands to watch (and cheer: the whole
// ground follows you), the dressing rooms' showers and the kit on the pegs, the PA, and a timed lap of the pitch.
// Everything here is LOCAL (single player and online alike): your own practice ball, your own keeper, your screen
// message, your lap clock. The match ball, the players and the crowd belong to js/maps/stadium*.js (read, never moved).
// Sounds: real recordings only (web/sounds/act/sd_*.mp3 — see sounds/act/CREDITS.txt; voices are sounds/r/v_*).
import * as THREE from 'three';
import { Soldier, addTurn } from '../soldier.js';
import * as LOOKS from '../looks.js';

export default function setup(A) {
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const wrapPi = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
  const ON = () => A.map === 'stadium';
  // the ground's numbers (js/maps/stadium.js): half pitch, the stands' front walls, the rows, the first floor
  const PX = 52.5, PZ = 34, GZ = 3.66, BAR = 2.44, NETD = 2.0, R = 0.11;
  const V0 = 1.8, D = 0.8, RISE = 0.38, Y0 = 0.5, L1 = 0.5 + 14 * 0.38;
  const rowV = i => V0 + i * D, rowY = i => Y0 + i * RISE;
  const STANDS = [
    { id: 'N', O: [0, -40], o: [0, -1], L: 50, rows: 14, main: true },
    { id: 'S', O: [0, 40], o: [0, 1], L: 50, rows: 18 },
    { id: 'E', O: [58, 0], o: [1, 0], L: 30, rows: 18 },
    { id: 'W', O: [-58, 0], o: [-1, 0], L: 30, rows: 18 },
  ];
  for (const st of STANDS) { st.a = [-st.o[1], st.o[0]]; st.aisles = st.L === 50 ? [-44, -33, -22, -11, 0, 11, 22, 33, 44] : [-22, -11, 0, 11, 22]; st.yaw = Math.atan2(-st.o[0], -st.o[1]); }
  const SP = (st, u, v) => [st.O[0] + st.a[0] * u + st.o[0] * v, st.O[1] + st.a[1] * u + st.o[1] * v];
  // the map's live state (stadium.js STADIUM): loaded only on this map (it's already in memory by then)
  let SD = null;
  const sdLoad = () => { if (!SD) import('../maps/stadium.js').then(m => { SD = m.STADIUM; screenHook(); }).catch(() => { }); };
  const phase = () => (SD && SD.phase) || (A.G && A.G.phase) || 'calm';
  const crowdOn = () => !!(SD && SD.crowd && !SD.broken && (phase() === 'calm' || phase() === 'news'));
  const pitchBusy = () => !!(SD && SD.match && !SD.broken && (phase() === 'calm' || phase() === 'news') && SD.match.players && SD.match.players.some(u => !u.hidden));
  const female = () => !!(A.P && A.P.body === 'michelle');
  const now = () => (A.G && A.G.t) || performance.now() / 1000;
  const posed = () => (window.ZA_ACT && window.ZA_ACT.posed()) || null;
  const driving = () => !!(window.ZA && window.ZA.DRIVE && window.ZA.DRIVE.active && window.ZA.DRIVE.active());
  const roar = (k = 0.24, t = 2.4) => { if (crowdOn()) { SD.goalT = Math.max(SD.goalT || 0, t); SD.goalBig = Math.max(k, SD.goalT > t ? SD.goalBig || 0 : 0); } };

  // ---------------------------------------------------------------- shared bits: the aim ray, a little HUD line, bone moves
  const RC = new THREE.Raycaster(), NDC = new THREE.Vector2();
  function aimRay() {
    const G = A.G;
    if (A.touch || !G.mouse || G.mouse.x == null || G.scoped) NDC.set(0, 0); else NDC.set(G.mouse.x / innerWidth * 2 - 1, -(G.mouse.y / innerHeight) * 2 + 1);
    RC.setFromCamera(NDC, A.camera); return RC.ray;
  }
  let hudEl = null;
  function hud(html) {
    if (!hudEl) {
      hudEl = document.createElement('div'); hudEl.id = 'sdActHud';
      hudEl.style.cssText = 'position:fixed;left:50%;top:calc(env(safe-area-inset-top) + ' + (innerHeight < 500 ? 78 : 138) + 'px);transform:translateX(-50%);z-index:8;pointer-events:none;font:600 15px Oswald,system-ui,sans-serif;letter-spacing:.04em;color:#f6ecd6;background:rgba(10,10,9,.62);border:1px solid rgba(255,210,122,.45);border-radius:6px;padding:5px 12px;max-width:calc(100vw - 24px);box-sizing:border-box;text-align:center;white-space:normal;display:none';
      document.body.appendChild(hudEl);
    }
    const show = !!html && A.G && (A.G.state === 'play' || A.G.state === 'bag');
    if (!show) { if (hudEl.style.display !== 'none') hudEl.style.display = 'none'; return; }
    if (hudEl._h !== html) { hudEl.innerHTML = html; hudEl._h = html; }
    if (hudEl.style.display !== 'block') hudEl.style.display = 'block';
  }
  // a piecewise curve: [[t, v], ...] with eased segments
  function curve(ks, t) { if (t <= ks[0][0]) return ks[0][1]; for (let i = 1; i < ks.length; i++) if (t <= ks[i][0]) { const [t0, v0] = ks[i - 1], [t1, v1] = ks[i]; return v0 + (v1 - v0) * ease((t - t0) / (t1 - t0)); } return ks[ks.length - 1][1]; }
  const fwV = V(), lfV = V();
  const axes = yaw => { fwV.set(Math.sin(yaw), 0, Math.cos(yaw)); lfV.set(Math.cos(yaw), 0, -Math.sin(yaw)); };
  // the kick on the real rig (no captured kick exists): plant, the right leg back, through the ball, follow through.
  // +angle about the body's left axis swings a leg back / bends a knee / leans the trunk forward.
  const KICK_T = 0.62, KICK_HIT = 0.27;
  function kickPose(S, t, power = 1) {
    const T = t / KICK_T; if (T >= 1 || !S || !S.B || !S.B.RightUpLeg) return;
    axes(S.yaw); const B = S.B;
    addTurn(B.RightUpLeg, lfV, curve([[0, 0], [0.3, 0.55 * power + 0.1], [0.46, -0.95 * power], [0.66, -1.12 * power], [1, 0]], T));
    addTurn(B.RightLeg, lfV, curve([[0, 0], [0.3, 1.25], [0.44, 0.18], [0.66, 0.32], [1, 0]], T));
    addTurn(B.LeftLeg, lfV, curve([[0, 0], [0.3, 0.22], [0.5, 0.28], [1, 0]], T));
    addTurn(B.Spine, lfV, curve([[0, 0], [0.3, 0.08], [0.46, -0.16], [0.7, -0.08], [1, 0]], T));
    if (B.LeftArm) addTurn(B.LeftArm, fwV, curve([[0, 0], [0.3, 0.55], [0.6, 0.75], [1, 0]], T));
    if (B.RightArm) addTurn(B.RightArm, lfV, curve([[0, 0], [0.3, -0.35], [0.55, 0.45], [1, 0]], T));
  }

  // ---------------------------------------------------------------- PA: a real recording through a tannoy (band-limited, echoing off the stands)
  const BUF = new Map();
  function loadBuf(url) {
    if (BUF.has(url)) return BUF.get(url);
    const r = A.SND && A.SND.raw && A.SND.raw(); if (!r) return Promise.resolve(null);
    const pr = fetch(url).then(x => { if (!x.ok) throw new Error(url); return x.arrayBuffer(); }).then(b => new Promise((res, rej) => r.ctx.decodeAudioData(b, res, rej))).catch(() => { BUF.delete(url); return null; });
    BUF.set(url, pr); return pr;
  }
  let PA = null;
  function paBus() {
    const r = A.SND && A.SND.raw && A.SND.raw(); if (!r) return null;
    if (PA && PA.ctx === r.ctx) return PA;
    const ctx = r.ctx, inp = ctx.createGain(), hp = ctx.createBiquadFilter(), pk = ctx.createBiquadFilter(), lp = ctx.createBiquadFilter(), sh = ctx.createWaveShaper();
    hp.type = 'highpass'; hp.frequency.value = 420; pk.type = 'peaking'; pk.frequency.value = 1900; pk.gain.value = 7; pk.Q.value = 1.1; lp.type = 'lowpass'; lp.frequency.value = 3600;
    { const n = 512, c = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; c[i] = Math.tanh(x * 1.8) / Math.tanh(1.8); } sh.curve = c; }   // (a horn driven hard)
    inp.connect(hp).connect(pk).connect(sh).connect(lp); lp.connect(r.out);
    // the stands throw it back: two slaps and a tail
    for (const [d, g] of [[0.19, 0.42], [0.41, 0.3], [0.67, 0.18]]) { const dl = ctx.createDelay(1.2), gg = ctx.createGain(), f = ctx.createBiquadFilter(); dl.delayTime.value = d; gg.gain.value = g; f.type = 'lowpass'; f.frequency.value = 2200; lp.connect(dl).connect(f).connect(gg).connect(r.out); }
    PA = { ctx, inp }; return PA;
  }
  function paPlay(file, delay = 0, gain = 1) {
    const B = paBus(); if (!B) return;
    loadBuf('sounds/' + file + '.mp3').then(buf => { if (!buf) return; const s = B.ctx.createBufferSource(), g = B.ctx.createGain(); s.buffer = buf; g.gain.value = gain; s.connect(g).connect(B.inp); s.start(B.ctx.currentTime + delay + 0.02); });
  }

  // ---------------------------------------------------------------- the objects (built with the map: [act])
  const OBJ = { level: null, ball: null, ballMat: null, spray: [], sprayTex: null, onAir: null, clock: null, aim: null };
  const SHOWERS = [];      // { x, z }  under each shower head (both dressing rooms)
  const PEGS = [];         // { x, z, team }
  const SB = { x: -4.6, z: -58.55 }, PAD = { x: 4.6, z: -58.55 };   // the big-screen console and the PA desk (the press gallery's back wall, over the pitch; you face away from it, -z)
  const LAP = { x: 0, z: 35.7, clockX: -2.6, clockZ: 38.55 };
  const BAGS = [{ s: 1, x: PX + 1.05, z: -6.6 }, { s: -1, x: -PX - 1.05, z: 6.6 }];
  A.onBuild('stadium', (K) => {
    sdLoad();
    const { MAT } = K, L = OBJ.level = K.level;
    const ctex = (w, h, draw) => { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
    const std = o => K.std ? K.std(o) : new THREE.MeshStandardMaterial(o);
    // ---- the practice ball: a classic panelled match ball
    const ballTex = ctex(256, 128, (g, w, h) => {
      g.fillStyle = '#f6f6f2'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(60,60,60,.45)'; g.lineWidth = 1.5;
      for (let i = 0; i < 14; i++) { const x = (i * 71) % w, y = 14 + (i * 41) % (h - 28); g.fillStyle = '#16181c'; g.beginPath(); for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 - Math.PI / 2; g.lineTo(x + Math.cos(a) * 11, y + Math.sin(a) * 11 * 0.9); } g.closePath(); g.fill();
        for (let k = 0; k < 5; k++) { const a = k / 5 * Math.PI * 2 - Math.PI / 2; g.beginPath(); g.moveTo(x + Math.cos(a) * 11, y + Math.sin(a) * 10); g.lineTo(x + Math.cos(a) * 24, y + Math.sin(a) * 21); g.stroke(); } }
      g.fillStyle = '#8a1c2a'; g.font = 'bold 13px Helvetica'; g.fillText('HCFC', 120, 66);
    });
    OBJ.ballMat = std({ map: ballTex, roughness: 0.42, metalness: 0 });
    const ballGeo = new THREE.SphereGeometry(R, 18, 12);
    OBJ.ball = new THREE.Mesh(ballGeo, OBJ.ballMat); OBJ.ball.castShadow = true; OBJ.ball.receiveShadow = true; OBJ.ball.name = 'act:ball';
    L.add(OBJ.ball); BALL.home(); OBJ.ball.position.copy(BALL.p);
    // ---- a mesh bag of balls beside each goal (where the penalty shootout starts)
    const netTex = ctex(64, 64, (g, w, h) => { g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(235,235,225,.95)'; g.lineWidth = 3; for (let i = -64; i < 128; i += 12) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 64, 64); g.stroke(); g.beginPath(); g.moveTo(i + 64, 0); g.lineTo(i, 64); g.stroke(); } });
    netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping; netTex.repeat.set(3, 2);
    const bagMat = std({ map: netTex, color: 0x2a2a30, transparent: true, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.8 });
    const bagGeo = new THREE.CylinderGeometry(0.3, 0.26, 0.62, 12, 1, true);
    for (const b of BAGS) {
      K.xadd(bagGeo, bagMat, K.mat4(b.x, 0.31, b.z, 0), false);
      for (const [dx, dy, dz] of [[-0.12, 0.12, -0.08], [0.12, 0.12, 0.05], [0, 0.12, 0.15], [0.02, 0.32, -0.04], [-0.1, 0.34, 0.1], [0.1, 0.5, -0.02]]) K.xadd(ballGeo, OBJ.ballMat, K.mat4(b.x + dx, dy, b.z + dz, dx * 9), false);
      K.wbeam([b.x - 0.3, 0.62, b.z], [b.x + 0.3, 0.62, b.z], 0.02, 0.02, MAT.black || MAT.darkMetal, false);   // the drawstring rim
      K.solid(b.x, b.z, 0.3, 0.3, 0, 0.62, 'wood', 0, { vault: true, navSkip: true });
    }
    // ---- the lap of the pitch: a white start / finish line across the south run-off, a lap clock behind the boards, cones at the corners
    K.box(LAP.x, 0.006, (34.15 + 37.25) / 2, 0.05, 0.022, (37.25 - 34.15) / 2, 0, f => f === 'top' ? 'white' : null);
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) K.cone(sx * 54.3, sz * 35.6);
    const clockCv = document.createElement('canvas'); clockCv.width = 256; clockCv.height = 96;
    const clockTex = new THREE.CanvasTexture(clockCv); clockTex.colorSpace = THREE.SRGBColorSpace;
    const clockMat = new THREE.MeshStandardMaterial({ map: clockTex, emissive: 0xffffff, emissiveMap: clockTex, emissiveIntensity: 0.9, roughness: 0.4 });
    { const x = LAP.clockX, z = LAP.clockZ;
      K.wbeam([x - 0.45, 0, z], [x - 0.45, 1.55, z], 0.07, 0.07, MAT.darkMetal, true); K.wbeam([x + 0.45, 0, z], [x + 0.45, 1.55, z], 0.07, 0.07, MAT.darkMetal, true);
      K.box(x, 1.5, z, 0.62, 2.12, 0.1, 0, f => f === 'nz' ? null : 'black');
      K.solid(x, z, 0.62, 0.12, 0, 2.12, 'metal', 0, { navSkip: true });
      OBJ.clock = { cv: clockCv, tex: clockTex, last: '' };
      const face = new THREE.Mesh(new THREE.PlaneGeometry(1.16, 0.5), clockMat); face.position.set(x, 1.81, z - 0.105); face.rotation.y = Math.PI; L.add(face);
      drawClock('LAP TIMER', '00:00.0', '#ffb020');
    }
    // ---- the dressing rooms' showers: the tiled wall behind the heads, riser pipes, arms, mixer valves, a tiled floor
    const pipe = MAT.chrome || MAT.alu, valveGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.04, 14).rotateX(Math.PI / 2), leverGeo = new THREE.BoxGeometry(0.12, 0.022, 0.022);
    const sprayTex = OBJ.sprayTex = ctex(64, 256, (g, w, h) => { g.clearRect(0, 0, w, h); for (let i = 0; i < 70; i++) { const x = Math.random() * w, y = Math.random() * h, l = 20 + Math.random() * 60; const gr = g.createLinearGradient(x, y, x, y + l); gr.addColorStop(0, 'rgba(220,235,255,0)'); gr.addColorStop(0.5, 'rgba(225,240,255,.85)'); gr.addColorStop(1, 'rgba(220,235,255,0)'); g.strokeStyle = gr; g.lineWidth = 1 + Math.random() * 1.4; g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + l); g.stroke(); } });
    sprayTex.wrapS = sprayTex.wrapT = THREE.RepeatWrapping; sprayTex.colorSpace = THREE.NoColorSpace;
    const sprayMat = new THREE.MeshBasicMaterial({ map: sprayTex, transparent: true, depthWrite: false, opacity: 0.85, side: THREE.DoubleSide, color: 0xf2f8ff, fog: false });
    const sprayGeo = new THREE.CylinderGeometry(0.05, 0.34, 1.95, 16, 1, true).translate(0, -0.975, 0);
    for (const sideU of [-1, 1]) {
      const x0 = sideU < 0 ? -23.75 : 20.15, x1 = x0 + 3.6, xc = (x0 + x1) / 2, zw = -51.925;
      K.block(xc, 0, zw, 1.8, 2.2, 0.075, 0, f => f === 'top' ? 'sdTile' : 'sdTile', 'concrete');
      K.box(xc, 0.003, -50.7, 1.8, 0.014, 1.15, 0, f => f === 'top' ? 'sdTile' : null);
      for (let k = 0; k < 3; k++) {
        const x = x0 + 0.6 + k * 1.2;
        K.wbeam([x, 0.95, zw + 0.1], [x, 2.27, zw + 0.1], 0.035, 0.035, pipe, false);           // the riser
        K.wbeam([x, 2.27, zw + 0.1], [x, 2.25, -51.42], 0.03, 0.03, pipe, false);               // the arm out to the head
        K.xadd(valveGeo, pipe, K.mat4(x, 1.12, zw + 0.095, 0), false); K.xadd(leverGeo, pipe, K.mat4(x, 1.12, zw + 0.13, 0, 1, 1, 1, 0, 0.5), false);
        K.xadd(new THREE.CylinderGeometry(0.012, 0.012, 0.012, 8), MAT.darkMetal || pipe, K.mat4(x, 0.016, -50.9, 0), false);   // the drain
        const sp = new THREE.Mesh(sprayGeo, sprayMat); sp.position.set(x, 2.19, -51.4); sp.visible = false; sp.renderOrder = 3; L.add(sp);
        OBJ.spray.push(sp); SHOWERS.push({ x, z: -51.4, sp, valve: { x, y: 1.12, z: zw + 0.14 } });
      }
    }
    // the shirts on the pegs (the dressing rooms' own): one spot per room, between two lockers
    PEGS.push({ x: -17.75, z: -48.65, team: 'home' }, { x: 17.75, z: -48.65, team: 'away' });
    // ---- the stadium control room behind the press box: the big-screen console and the PA desk
    const keysTex = ctex(256, 96, (g, w, h) => { g.fillStyle = '#1c1e22'; g.fillRect(0, 0, w, h); for (let r = 0; r < 5; r++) for (let c = 0; c < 15; c++) { if (r === 4 && c > 3 && c < 11) continue; g.fillStyle = '#3a3d44'; g.fillRect(4 + c * 16.6, 4 + r * 18, 14, 15); g.fillStyle = '#c9ccd2'; g.font = '8px Helvetica'; g.fillText('QWERTYUIOPASDFGHJKLZXCVBNM1234567890'[(r * 15 + c) % 36], 8 + c * 16.6, 15 + r * 18); } g.fillStyle = '#3a3d44'; g.fillRect(4 + 4 * 16.6, 4 + 4 * 18, 16.6 * 7 - 2, 15); });
    const keysMat = std({ map: keysTex, roughness: 0.6 });
    const panelTex = ctex(256, 128, (g, w, h) => {
      g.fillStyle = '#2a2d33'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8e2d0'; g.font = 'bold 18px Helvetica'; g.fillText('PUBLIC ADDRESS', 14, 26);
      const lab = ['CHIME', 'ALL ZONES', 'PITCH', 'CONC.', 'TALK', 'MUTE'];
      lab.forEach((s, i) => { const x = 14 + (i % 3) * 80, y = 44 + Math.floor(i / 3) * 40; g.fillStyle = i === 4 ? '#b3262b' : '#4b5058'; g.fillRect(x, y, 66, 30); g.fillStyle = '#f2efe6'; g.font = 'bold 11px Helvetica'; g.fillText(s, x + 6, y + 19); });
    });
    const panelMat = std({ map: panelTex, roughness: 0.5 });
    const signTex = (txt, bg) => ctex(256, 64, (g, w, h) => { g.fillStyle = bg; g.fillRect(0, 0, w, h); g.strokeStyle = 'rgba(255,255,255,.3)'; g.lineWidth = 4; g.strokeRect(4, 4, w - 8, h - 8); g.fillStyle = '#fff'; g.font = 'bold 30px Helvetica'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(txt, w / 2, h / 2 + 1); });
    const plane = new THREE.PlaneGeometry(1, 1);
    for (const [P2, label, bg] of [[SB, 'BIG SCREEN', '#1d3550'], [PAD, 'PUBLIC ADDRESS', '#5a1820']]) {
      const { x, z } = P2, y = L1;
      K.block(x, y, z, 0.65, y + 0.76, 0.3, 0, f => f === 'top' ? 'counter' : 'darkWood', 'wood', true, { vault: true });
      K.WX(plane, std({ map: signTex(label, bg), roughness: 0.6 }), x, y + 1.95, z - 0.325, 0, 0.9, 0.225, 1);   // the sign on the wall over it
    }
    { // the big-screen console: a keyboard, a monitor that shows the screen itself (the same live texture), a joystick panel
      const { x, z } = SB, y = L1 + 0.76;
      K.WX(new THREE.BoxGeometry(0.5, 0.025, 0.18), keysMat, x - 0.05, y + 0.012, z + 0.12, 0);
      K.box(x - 0.05, y, z - 0.16, 0.33, y + 0.45, 0.04, 0, () => 'black');
      K.WX(plane, MAT.sdScreen || MAT.screen, x - 0.05, y + 0.25, z - 0.115, 0, 0.6, 0.225, 1);   // (the big screen's own canvas: whatever it shows, this shows)
      K.WX(new THREE.BoxGeometry(0.16, 0.03, 0.14), MAT.darkMetal, x + 0.42, y + 0.015, z + 0.08, 0);
      K.WX(new THREE.CylinderGeometry(0.012, 0.012, 0.09, 8), MAT.black, x + 0.42, y + 0.07, z + 0.08, 0);
    }
    { // the PA desk: a gooseneck mic on a weighted base, the zone panel, an ON AIR lamp
      const { x, z } = PAD, y = L1 + 0.76;
      K.WX(new THREE.BoxGeometry(0.34, 0.04, 0.17), panelMat, x + 0.2, y + 0.02, z + 0.02, 0);
      K.WX(new THREE.CylinderGeometry(0.07, 0.08, 0.03, 16), MAT.darkMetal, x - 0.3, y + 0.015, z - 0.1, 0);
      K.wbeam([x - 0.3, y + 0.03, z - 0.1], [x - 0.3, y + 0.22, z - 0.08], 0.015, 0.015, MAT.black, false);
      K.wbeam([x - 0.3, y + 0.22, z - 0.08], [x - 0.28, y + 0.33, z + 0.0], 0.015, 0.015, MAT.black, false);
      K.WX(new THREE.CylinderGeometry(0.022, 0.018, 0.08, 12), MAT.black, x - 0.275, y + 0.35, z + 0.035, 0, 1, 1, 1, 1.1, 0);
      const lampMat = new THREE.MeshStandardMaterial({ color: 0x501010, emissive: 0xff2a1a, emissiveIntensity: 0.05, roughness: 0.4 });
      OBJ.onAir = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.1, 0.03), lampMat); OBJ.onAir.position.set(x, L1 + 1.6, z - 0.33); L.add(OBJ.onAir);
      const tx = ctex(128, 48, (g, w, h) => { g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffe0d8'; g.font = 'bold 30px Helvetica'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ON AIR', w / 2, h / 2 + 1); });
      const face = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 0.08), new THREE.MeshBasicMaterial({ map: tx, transparent: true, opacity: 0.85 })); face.position.set(x, L1 + 1.6, z - 0.313); L.add(face);
      OBJ.onAirFace = face;
    }
    // ---- the aim mark for penalties (a sprite on the goal mouth)
    const aimTex = ctex(128, 128, (g) => { g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = 7; g.beginPath(); g.arc(64, 64, 40, 0, Math.PI * 2); g.stroke(); g.strokeStyle = 'rgba(230,40,40,.95)'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 22, 0, Math.PI * 2); g.stroke(); g.fillStyle = 'rgba(230,40,40,.95)'; g.beginPath(); g.arc(64, 64, 6, 0, 7); g.fill(); g.lineWidth = 4; g.strokeStyle = 'rgba(255,255,255,.95)'; for (const [a, b, c, d] of [[64, 4, 64, 20], [64, 108, 64, 124], [4, 64, 20, 64], [108, 64, 124, 64]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); } });
    OBJ.aim = new THREE.Sprite(new THREE.SpriteMaterial({ map: aimTex, depthTest: false, transparent: true, fog: false, toneMapped: false })); OBJ.aim.scale.setScalar(0.55); OBJ.aim.visible = false; OBJ.aim.renderOrder = 998; L.add(OBJ.aim);
    KEEPER.s = null;   // (a new map build: a new keeper when one's needed)
  });
  function drawClock(top, big, col = '#ff3a20') {
    const C = OBJ.clock; if (!C) return; const key = top + '|' + big + '|' + col; if (C.last === key) return; C.last = key;
    const g = C.cv.getContext('2d'), w = 256, h = 96;
    g.fillStyle = '#060606'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#d8d0b8'; g.font = 'bold 16px Helvetica'; g.textAlign = 'center'; g.fillText(top, w / 2, 20);
    g.fillStyle = col; g.shadowColor = col; g.shadowBlur = 10; g.font = 'bold 50px "Courier New", monospace'; g.fillText(big, w / 2, 76); g.shadowBlur = 0;
    g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < h; y += 3) g.fillRect(0, y, w, 1);
    C.tex.needsUpdate = true;
  }

  // ================================================================ 40 · THE BALL: kick it where you point, dribble it, score
  const BALL = {
    p: V(-11, R, -36.4), v: V(), prev: V(), rest: true, inNet: 0, scoredT: -9, postHit: false, crossY: null, goals: 0, touchT: 0, lastKickT: -9,
    home() { this.p.set(-11, R, -36.4); this.v.set(0, 0, 0); this.rest = true; this.inNet = 0; },
  };
  const qT = new THREE.Quaternion(), axT = V();
  // the boards (0.92 m, vaultable) and the stands' front walls (the ball comes back off them)
  const PLANES = [
    { ax: 'z', c: 37.5, ext: 56.15, h: 0.92, th: 0.15 }, { ax: 'z', c: -37.5, ext: 56.15, h: 0.92, th: 0.15 },
    { ax: 'x', c: 56, ext: 37.35, h: 0.92, th: 0.15 }, { ax: 'x', c: -56, ext: 37.35, h: 0.92, th: 0.15 },
    { ax: 'z', c: 39.85, ext: 58, h: 30, th: 0.1 }, { ax: 'z', c: -39.85, ext: 58, h: 30, th: 0.1 },
    { ax: 'x', c: 57.85, ext: 40, h: 30, th: 0.1 }, { ax: 'x', c: -57.85, ext: 40, h: 30, th: 0.1 },
  ];
  const cP = V(), nP = V();
  function bounceOff(cx, cy, cz, rad, k = 0.6) {
    nP.set(BALL.p.x - cx, BALL.p.y - cy, BALL.p.z - cz); const d = nP.length(); if (d >= R + rad || d < 1e-5) return false;
    nP.divideScalar(d); BALL.p.addScaledVector(nP, R + rad - d); const vn = BALL.v.dot(nP); if (vn < 0) BALL.v.addScaledVector(nP, -(1 + k) * vn);
    return true;
  }
  function ballSub(dt) {
    const B = BALL, p = B.p, v = B.v; B.prev.copy(p);
    v.y -= 9.81 * dt; v.multiplyScalar(Math.exp(-0.06 * dt)); p.addScaledVector(v, dt);
    // the ground
    if (p.y < R) { p.y = R; if (v.y < -1.2) { v.y = -v.y * 0.55; v.x *= 0.92; v.z *= 0.92; } else v.y = 0; }
    if (p.y <= R + 0.002 && v.y === 0) {   // rolling: grass drag
      const h = Math.hypot(v.x, v.z); if (h > 0) { const nh = Math.max(0, h * Math.exp(-0.75 * dt) - 0.35 * dt); v.x *= nh / h; v.z *= nh / h; }
    }
    // boards and walls
    for (const W of PLANES) {
      const q = W.ax === 'x' ? p.x : p.z, q0 = W.ax === 'x' ? B.prev.x : B.prev.z, o = W.ax === 'x' ? p.z : p.x;
      if (Math.abs(o) > W.ext || p.y - R > W.h) continue;
      const side = Math.sign(q0 - W.c) || 1;
      if (Math.sign(q - W.c) !== side || Math.abs(q - W.c) < R + W.th) {
        const nq = W.c + side * (R + W.th + 0.001);
        if (W.ax === 'x') { p.x = nq; v.x = -v.x * 0.45; } else { p.z = nq; v.z = -v.z * 0.45; }
        if (Math.abs(W.ax === 'x' ? v.x : v.z) > 2.5) A.sound('act/sd_kick', p.clone(), { gain: 0.35, rate: 0.7, ref: 4 });
      }
    }
    // the goals: posts and bar, the net, the goal line
    for (const s of [1, -1]) {
      const gx = s * PX;
      if (Math.abs(p.x - gx) > 3) continue;
      let hit = false;
      for (const zp of [-GZ, GZ]) hit = bounceOff(gx, clamp(p.y, 0, BAR), zp, 0.06, 0.55) || hit;
      hit = bounceOff(gx, BAR, clamp(p.z, -GZ, GZ), 0.06, 0.55) || hit;
      if (hit) { B.postHit = true; if (now() - (B.clangT || 0) > 0.3) { B.clangT = now(); A.sound('r/metal_hit', p.clone(), { n: 5, gain: 0.45, rate: 1.5, ref: 5 }); } }
      const din = s * (p.x - gx), dprev = s * (B.prev.x - gx), roof = BAR - (BAR - 2.0) * clamp(din / NETD, 0, 1);
      const inside = din > 0 && din < NETD && Math.abs(p.z) < GZ && p.y < roof;
      if (dprev <= 0 && din > 0) {   // over the line: between the posts and under the bar?
        if (Math.abs(p.z) < GZ - R * 0.5 && p.y < BAR - R * 0.5) { if (!B.inNet) { B.inNet = s; goalScored(s); } }
        else if (B.crossY == null) B.crossY = { y: p.y, z: p.z, s };
      }
      if (inside) {   // the net takes it
        if (din > NETD - R) { p.x = gx + s * (NETD - R); v.x *= -0.12; }
        if (Math.abs(p.z) > GZ - R) { p.z = Math.sign(p.z) * (GZ - R); v.z *= -0.12; }
        if (p.y > roof - R) { p.y = roof - R; v.y *= -0.1; }
        v.multiplyScalar(Math.exp(-3.2 * dt));
      } else if (dprev > 0 && dprev < NETD && Math.abs(B.prev.z) < GZ && B.prev.y < roof + 0.05 && !(din > 0 && din < NETD && Math.abs(p.z) < GZ + 0.3)) {
        p.copy(B.prev); v.multiplyScalar(-0.15);   // (can't go out through the net either)
      } else if (!inside && din > -0.05 && din < NETD + R && Math.abs(p.z) < GZ + R && p.y < roof + R && (dprev >= NETD || Math.abs(B.prev.z) >= GZ || B.prev.y >= roof)) {
        p.copy(B.prev); v.multiplyScalar(-0.25);   // the outside of the net: it bounces off
      }
    }
    if (B.inNet && Math.abs(p.x) < PX - 1) B.inNet = 0;
  }
  function ballStep(dt) {
    const B = BALL;
    if (B.carry) {   // the keeper rolls it back to the spot
      B.carry.t += dt; const k = ease(B.carry.t / B.carry.dur);
      const ox = B.p.x, oz = B.p.z; B.p.set(B.carry.x0 + (B.carry.x1 - B.carry.x0) * k, R, B.carry.z0 + (B.carry.z1 - B.carry.z0) * k);
      spin(B.p.x - ox, B.p.z - oz);
      if (B.carry.t >= B.carry.dur) { B.carry = null; B.v.set(0, 0, 0); B.rest = true; }
    } else if (!B.rest) {
      const n = Math.min(8, Math.max(1, Math.ceil(dt * B.v.length() / 0.08)));
      const ox = B.p.x, oz = B.p.z;
      for (let i = 0; i < n; i++) ballSub(dt / n);
      if (B.p.y <= R + 0.002 && Math.hypot(B.v.x, B.v.z) < 0.06 && Math.abs(B.v.y) < 0.05) { B.v.set(0, 0, 0); B.rest = true; }
      spin(B.p.x - ox, B.p.z - oz);
      if (!isFinite(B.p.x + B.p.y + B.p.z) || B.p.y < -2) B.home();
    }
    if (OBJ.ball) OBJ.ball.position.copy(B.p);
  }
  function spin(dx, dz) { const d = Math.hypot(dx, dz); if (d < 1e-5 || !OBJ.ball) return; axT.set(dz, 0, -dx).normalize(); qT.setFromAxisAngle(axT, d / R); OBJ.ball.quaternion.premultiply(qT); }
  function goalScored(s) {
    const B = BALL; B.scoredT = now();
    const pos = B.p.clone();
    A.sound('act/sd_kick', pos, { gain: 0.3, rate: 0.55, ref: 4 });   // (into the net)
    A.noise(pos, crowdOn() ? 6 : 14);
    if (PEN.on && PEN.stage === 'flight') { PEN.goal = true; return; }   // (the shootout does its own shouting)
    B.goals++;
    A.sound('act/sd_hurray', pos, { gain: 0.8, ref: 8 });
    A.toast(`⚽ GOAL! ${B.goals === 1 ? 'Your first.' : B.goals + ' scored.'}`, 'good');
    if (crowdOn()) roar(0.3, 3.5);
    if (KIT.on === 'home' && B.goals === 1) A.think('Okafor who?', 2.5);
  }
  function setBallAt(x, z) { BALL.p.set(x, R, z); BALL.v.set(0, 0, 0); BALL.rest = true; BALL.inNet = 0; BALL.carry = null; if (OBJ.ball) OBJ.ball.position.copy(BALL.p); }
  // where a kick goes: the goal mouth under the cursor, else the spot on the grass you point at, else a long punt
  function kickTarget() {
    const r = aimRay(), o = r.origin, d = r.direction, B = BALL.p;
    for (const s of [1, -1]) {
      const gx = s * PX; if (Math.sign(gx - B.x) !== s || Math.abs(gx - B.x) > 42 || Math.abs(d.x) < 1e-4) continue;
      const t = (gx - o.x) / d.x; if (t <= 0) continue;
      const y = o.y + d.y * t, z = o.z + d.z * t;
      if (Math.abs(z) < GZ + 1.6 && y > -0.5 && y < BAR + 1.4) return { x: gx + s * 0.4, y: clamp(y, R, 3.6), z, goal: true };
    }
    if (d.y < -0.015) { const t = -o.y / d.y; const x = o.x + d.x * t, z = o.z + d.z * t; const dd = Math.hypot(x - B.x, z - B.z); if (dd < 48) return { x, z, y: 0, ground: true, d: dd }; }
    const h = Math.hypot(d.x, d.z) || 1; return { x: B.x + d.x / h * 40, z: B.z + d.z / h * 40, y: 0, loft: true };
  }
  function launch(tg, acc = 0) {
    const B = BALL, dx = tg.x - B.p.x, dz = tg.z - B.p.z, d = Math.hypot(dx, dz) || 1;
    let vh, vy;
    if (tg.goal || tg.y > 0.3) { vh = tg.speed || clamp(15 + d * 0.33, 15, 27); const T = d / vh; vy = (tg.y - B.p.y + 0.5 * 9.81 * T * T) / T; }
    else if (tg.loft) { vh = 18; vy = 12; }
    else if (d < 15) { vh = clamp(2.4 + d * 0.72, 3, 13.5); vy = 0.6; }
    else { vh = clamp(11 + d * 0.22, 12, 22); const T = d / vh; vy = 0.5 * 9.81 * T; }
    vy = Math.min(vy, 16);
    let ux = dx / d, uz = dz / d; if (acc) { const a = (Math.random() - 0.5) * acc; const c = Math.cos(a), s = Math.sin(a); [ux, uz] = [ux * c - uz * s, ux * s + uz * c]; }
    B.v.set(ux * vh, vy, uz * vh); B.rest = false; B.carry = null; B.postHit = false; B.crossY = null; B.inNet = 0; B.lastKickT = now();
    const pw = clamp(Math.hypot(vh, vy) / 25, 0.2, 1.1);
    A.sound('act/sd_kick', B.p.clone(), { gain: 0.45 + pw * 0.55, rate: 1.15 - pw * 0.3, ref: 3 });
    A.noise(B.p.clone(), 4 + pw * 6);
    return pw;
  }
  // E on the ball: step in, the leg back, through it
  let KA = null;   // the kick being played on your body: { t, hit, tg, from, to, power, done }
  function kickBall(c, tg = null) {
    const S = c.S, B = BALL.p; if (KA) return;
    tg = tg || kickTarget();
    let dx = tg.x - B.x, dz = tg.z - B.z, d = Math.hypot(dx, dz) || 1;
    // a ball behind you goes where you face instead (no reverse kicks)
    const px = B.x - S.pos.x, pz = B.z - S.pos.z, pd = Math.hypot(px, pz) || 1;
    if ((dx * px + dz * pz) / (d * pd) < -0.2) { tg = { x: B.x + px / pd * 12, z: B.z + pz / pd * 12, y: 0, ground: true }; dx = px / pd; dz = pz / pd; d = 1; }
    const ux = dx / d, uz = dz / d;
    // stand just behind the ball, a little to its left (the right foot strikes it)
    const to = { x: B.x - ux * 0.52 - uz * 0.13, z: B.z - uz * 0.52 + ux * 0.13 };
    KA = { t: 0, hit: false, tg, from: { x: S.pos.x, z: S.pos.z }, to: Math.hypot(to.x - S.pos.x, to.z - S.pos.z) < 2 ? to : null, yaw: Math.atan2(ux, uz), power: tg.goal ? 1 : tg.ground && (tg.d || 10) < 12 ? 0.6 : 0.9 };
    if (A.G) A.G.stam = Math.max(0, (A.G.stam || 0) - 3);
  }
  function kickTick(dt) {
    if (!KA) return;
    const Pl = A.P; if (!Pl || !Pl.alive) { KA = null; return; }
    const S = Pl.s; KA.t += dt;
    if (KA.to && KA.t < 0.2 && !PEN.posedKick) { const k = ease(KA.t / 0.2); S.pos.x = KA.from.x + (KA.to.x - KA.from.x) * k; S.pos.z = KA.from.z + (KA.to.z - KA.from.z) * k; }
    if (KA.t < 0.3) { S.yaw = S.aimYaw = S.moveA = KA.yaw; S.pivot.rotation.y = KA.yaw; }
    kickPose(S, KA.t, KA.power);
    if (!KA.hit && KA.t >= KICK_HIT) {
      KA.hit = true;
      if (Math.hypot(BALL.p.x - S.pos.x, BALL.p.z - S.pos.z) < 1.6 || PEN.posedKick) { const pw = launch(KA.tg, KA.tg.acc || 0.03); if (KA.onHit) KA.onHit(pw); }
    }
    if (KA.t >= KICK_T) KA = null;
  }
  // walking into it: a touch ahead of you (dribbling)
  const lastPos = V(); let lastPosOk = false;
  function dribble(dt) {
    const Pl = A.P; if (!Pl || !Pl.alive || posed() || KA || BALL.carry) { lastPosOk = false; return; }
    const S = Pl.s; if (!lastPosOk) { lastPos.copy(S.pos); lastPosOk = true; return; }
    const vx = (S.pos.x - lastPos.x) / Math.max(dt, 1e-3), vz = (S.pos.z - lastPos.z) / Math.max(dt, 1e-3); lastPos.copy(S.pos);
    const sp = Math.hypot(vx, vz); if (sp < 0.8 || sp > 14) return;
    const dx = BALL.p.x - S.pos.x, dz = BALL.p.z - S.pos.z, d = Math.hypot(dx, dz);
    if (d > 0.5 || BALL.p.y > 0.5 || Math.abs((S.gy || 0)) > 0.3 || now() - BALL.touchT < 0.22) return;
    const ux = (vx / sp) * 0.7 + (dx / (d || 1)) * 0.3, uz = (vz / sp) * 0.7 + (dz / (d || 1)) * 0.3, un = Math.hypot(ux, uz) || 1, push = sp * 1.35 + 0.6;
    BALL.v.set(ux / un * push, 0.4, uz / un * push); BALL.rest = false; BALL.inNet = 0; BALL.touchT = now();
    A.sound('act/sd_kick', BALL.p.clone(), { gain: 0.18 + Math.min(0.25, sp * 0.03), rate: 1.3, ref: 2 });
    A.noise(BALL.p.clone(), 3);
  }
  A.registerSpot({
    id: 'stadium.ball', map: 'stadium', radius: 1.7, los: false, bias: -0.02,
    where: () => [{ x: BALL.p.x, z: BALL.p.z, y: 0.25, yaw: 0, floorY: 0, obj: OBJ.ball }],
    label: c => PEN.on && PEN.stage === 'ready' && ballOnSpot() ? `Take penalty ${PEN.n + 1} of 5` : 'Kick the ball',
    sub: c => PEN.on && PEN.stage === 'ready' && ballOnSpot() ? 'step up — the keeper\'s waiting' : c.touch ? 'it goes where the camera looks' : 'it goes where you point — the goal, the grass, the sky',
    canUse: (G, P, c) => !KA && !BALL.carry && BALL.p.y < 1.0,
    use(c) {
      if (PEN.on && PEN.stage === 'ready' && ballOnSpot()) { penAim(c); return; }
      kickBall(c);
    },
    reset() { BALL.home(); BALL.goals = 0; if (OBJ.ball) OBJ.ball.position.copy(BALL.p); KA = null; },
  });

  // ---------------------------------------------------------------- 40 · PENALTIES against a real keeper (the game's own rigged body)
  const KEEPER = { s: null, base: V(), yaw: 0, dive: null, walkTo: null, show: false, gone: 0, ready: 0 };
  function keeperMake() {
    if (KEEPER.s) return KEEPER.s;
    const KD = (window.ZA && window.ZA.KINDS) || null, kind = KD && (KD.coach || KD.butler || KD.human); if (!kind || !OBJ.level) return null;
    const s = new Soldier(kind, OBJ.level, { clone: true });
    try { const body = kind === KD.coach ? 'coach' : kind === KD.butler ? 'butler' : 'human'; LOOKS.applyLook(s, { ...LOOKS.lookFor('stadium:act-keeper', body), hat: 'none' }); LOOKS.outfit(s, 0x1f9a4a, 0x101010); } catch (e) { /* plain */ }
    s.update(1 / 60, {}); s.setVisible(false);
    KEEPER.s = s; return s;
  }
  const kcmd = { move: null, speed: 0, aimYaw: null };
  const kq = new THREE.Quaternion(), kq2 = new THREE.Quaternion(), kUp = V(0, 1, 0), kAx = V(), kTmp = V(), kP = V(), kF = V(), kS = V();
  function keeperTick(dt) {
    const K = KEEPER, s = K.s; if (!s || !K.show) return;
    if (K.walkTo) {   // jogging in / walking off
      const dx = K.walkTo.x - s.pos.x, dz = K.walkTo.z - s.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.15) { if (K.walkTo.hide) { s.setVisible(false); K.show = false; } K.walkTo = null; kcmd.move = null; kcmd.speed = 0; }
      else { kcmd.move = Math.atan2(dx, dz); kcmd.speed = Math.min(K.walkTo.sp || 3.2, d * 2 + 0.6); }
      kcmd.aimYaw = null; s.update(dt, kcmd); s.pos.y = 0;
      if (!K.walkTo) { s.yaw = s.aimYaw = s.moveA = K.yaw; s.pivot.rotation.set(0, K.yaw, 0); K.base.copy(s.pos); }
      return;
    }
    kcmd.move = null; kcmd.speed = 0; kcmd.aimYaw = null;
    s.pos.copy(K.base); s.update(dt, kcmd); s.pos.copy(K.base);
    s.yaw = s.aimYaw = s.moveA = K.yaw;
    axes(K.yaw);
    const Dv = K.dive;
    if (!Dv) {   // set: on his toes, knees bent, hands out wide, a little shuffle
      s.pivot.rotation.set(0, K.yaw, 0); s.pivot.position.copy(K.base); s.pivot.position.y = -0.07 * K.ready;
      s.pivot.updateMatrixWorld(true);
      const B = s.B, r = K.ready = Math.min(1, K.ready + dt * 2);
      addTurn(B.LeftUpLeg, lfV, -0.42 * r); addTurn(B.RightUpLeg, lfV, -0.42 * r); addTurn(B.LeftLeg, lfV, 0.75 * r); addTurn(B.RightLeg, lfV, 0.75 * r); addTurn(B.Spine, lfV, 0.24 * r);
      for (const sd of [1, -1]) { s.B.Hips.getWorldPosition(kP); kP.addScaledVector(fwV, 0.32).addScaledVector(lfV, -sd * 0.42); kP.y += 0.28; kF.copy(UPv).addScaledVector(fwV, 0.3).normalize(); kS.copy(lfV).multiplyScalar(-sd); s.reach(sd, { p: kP, f: kF, s: kS, curl: 0.25, blend: true }, r * 0.85); }
      return;
    }
    // the dive: up and across, the body laid out flat, both hands to where he thinks the ball goes; down; up again
    Dv.t += dt;
    const out = Dv.t < 0.42 ? ease(Dv.t / 0.42) : Dv.t < 1.5 ? 1 : 1 - ease((Dv.t - 1.5) / 0.7);
    const air = Dv.t < 0.42 ? Math.sin(Math.PI * Dv.t / 0.42 * 0.9) : 0;
    const side = Dv.side, lat = (side ? 1.25 : 0) * out, roll = side ? 1.35 * out : 0, jump = side ? 0.38 * air : 0.55 * Math.sin(Math.PI * clamp(Dv.t / 0.5, 0, 1));
    kAx.copy(fwV).cross(kUp);   // (turning the body about its forward axis by +θ tips its head this way)
    const sgn = side ? Math.sign(kAx.z * side || 1) : 0;
    kq.setFromAxisAngle(fwV, sgn * roll); kq2.setFromAxisAngle(kUp, K.yaw); s.pivot.quaternion.copy(kq).multiply(kq2);
    s.pivot.position.set(K.base.x, jump + (side ? 0.12 * out : 0), K.base.z + side * lat);
    s.pivot.updateMatrixWorld(true);
    // hands: out past the head toward the side (or up over it)
    kTmp.set(0, 1, 0).applyQuaternion(kq);
    for (const sd of [1, -1]) {
      kP.copy(s.pivot.position).addScaledVector(kTmp, 1.95).addScaledVector(fwV, 0.15).addScaledVector(lfV, -sd * 0.12);
      if (side) kP.z += side * 0.15;
      kF.copy(kTmp).addScaledVector(fwV, 0.2).normalize(); kS.copy(lfV).multiplyScalar(-sd);
      s.reach(sd, { p: kP, f: kF, s: kS, curl: 0.2, blend: true }, Math.min(1, out * 1.4));
    }
    if (Dv.t > 2.2) { K.dive = null; s.pivot.rotation.set(0, K.yaw, 0); s.pivot.position.copy(K.base); s.update(0.001, kcmd); }
  }
  const UPv = V(0, 1, 0);
  function keeperIn(side) {
    const s = keeperMake(); if (!s) return;
    const gx = side * (PX - 0.35);
    KEEPER.yaw = side > 0 ? -Math.PI / 2 : Math.PI / 2; KEEPER.dive = null; KEEPER.ready = 0;
    if (!KEEPER.show) { s.place(gx, side * -5.2, KEEPER.yaw, 0); s.setVisible(true); s.resetActs && s.resetActs(); }
    KEEPER.show = true; KEEPER.walkTo = { x: gx, z: 0, sp: 3.4 }; KEEPER.base.set(gx, 0, 0);
  }
  function keeperOut() { const K = KEEPER; if (!K.s || !K.show) return; K.dive = null; K.s.pivot.rotation.set(0, K.yaw, 0); K.walkTo = { x: K.s.pos.x, z: Math.sign(K.s.pos.x) * -7.5, sp: 1.6, hide: true }; }

  const PEN = { on: false, side: 1, n: 0, goals: 0, res: [], stage: 'off', t: 0, idleT: 0, posedKick: false, goal: false, saved: false, best: null };
  const spotX = s => s * (PX - 11);
  const ballOnSpot = () => Math.hypot(BALL.p.x - spotX(PEN.side), BALL.p.z) < 0.35 && BALL.rest;
  function penHud() {
    if (!PEN.on) return null;
    const dots = [0, 1, 2, 3, 4].map(i => PEN.res[i] == null ? '<span style="opacity:.45">○</span>' : PEN.res[i] ? '<span style="color:#8fe08a">●</span>' : '<span style="color:#ff6a5a">✕</span>').join(' ');
    return `PENALTIES &nbsp;${dots}&nbsp; <b>${PEN.goals}</b>/5`;
  }
  function penStart(c, side) {
    Object.assign(PEN, { on: true, side, n: 0, goals: 0, res: [], stage: 'ready', t: 0, idleT: 0, goal: false, saved: false });
    setBallAt(spotX(side), 0);
    keeperIn(side);
    c.sound('act/sd_whistle', { x: side * (PX - 14), y: 1.5, z: -8 }, { gain: 0.6, ref: 10 });
    c.toast('⚽ Ball\'s on the spot. Five penalties — beat the keeper.', 'good');
  }
  function penEnd(final) {
    if (!PEN.on) return;
    const g = PEN.goals, n = PEN.res.length;
    PEN.on = false; PEN.stage = 'off'; OBJ.aim && (OBJ.aim.visible = false); keeperOut();
    if (final) {
      PEN.best = Math.max(PEN.best || 0, g);
      A.toast(g === 5 ? '⚽ FIVE OUT OF FIVE. Ice cold.' : `⚽ Shootout over: ${g} of 5${g >= 3 ? ' — not bad.' : '.'}`, g >= 3 ? 'good' : 'grey');
      if (g === 5) A.buff('sd_confident', 120, { label: 'Ice cold', icon: '⚽', strength: 1.1, speed: 1.04 });
      if (crowdOn() && g >= 3) roar(0.22, 2.5);
    } else if (n) A.toast(`Shootout called off (${g} of ${n}).`, 'grey');
  }
  // the bag beside each goal: start a shootout at that end
  A.registerSpot({
    id: 'stadium.bag', map: 'stadium', radius: 1.7, los: false,
    where: () => BAGS.map(b => ({ x: b.x, z: b.z, y: 0.5, yaw: 0, floorY: 0, s: b.s })),
    label: c => PEN.on && PEN.side === c.rec.s ? 'Call off the shootout' : 'Penalty shootout',
    sub: c => PEN.on && PEN.side === c.rec.s ? `${PEN.goals} of ${PEN.res.length} so far` : PEN.best != null ? `five kicks against the keeper · best ${PEN.best}/5` : 'take a ball — five kicks against the keeper',
    canUse: (G, P, c) => pitchBusy() ? 'Not now — there\'s a cup final on. The stewards would have you off.' : true,
    use(c) {
      if (PEN.on && PEN.side === c.rec.s) { penEnd(false); return; }
      if (PEN.on) penEnd(false);
      c.face(c.rec.x, c.rec.z);
      c.anim('PickUp_Table', { fade: 0.15 });
      c.sound('r/rummage', c.pos(), { n: 6, gain: 0.4, ref: 1.5 });
      c.later(() => penStart(c, c.rec.s), 0.6);
    },
    reset() { PEN.on = false; PEN.stage = 'off'; PEN.best = null; if (KEEPER.s) { KEEPER.s.setVisible(false); KEEPER.show = false; } },
  });
  // stepping up: posed behind the ball, aim with the cursor (touch: the camera), E shoots
  function penAim(c) {
    const s = PEN.side, yaw = s > 0 ? Math.PI / 2 : -Math.PI / 2, bx = spotX(s);
    PEN.stage = 'aim'; PEN.idleT = 0; PEN.ctx = c;
    c.pose('stand', {
      at: { x: bx, z: 0, y: 0.3, yaw, floorY: 0 }, back: 0.95, enter: 0.45, exit: 0.3,
      stand: { x: bx - s * 1.4, z: 0 },
      prompt: () => PEN.stage === 'aim' ? { label: `Shoot! (${PEN.n + 1} of 5)`, sub: c.touch ? 'turn the camera onto your corner' : 'point at your corner — the red ring', go: () => penShoot(c) } : { label: PEN.stage === 'after' ? (PEN.last || '…') : '…', sub: '', go: () => { } },
      update(dt, h) {
        if (PEN.stage !== 'aim' || h.phase === 'out') { if (OBJ.aim) OBJ.aim.visible = false; return; }
        const t = penTarget(); if (OBJ.aim) { OBJ.aim.visible = true; OBJ.aim.position.set(t.x - s * 0.05, t.y, t.z); }
      },
      onLeave() { if (OBJ.aim) OBJ.aim.visible = false; if (PEN.on && (PEN.stage === 'aim')) PEN.stage = 'ready'; PEN.posedKick = false; },
    });
  }
  function penTarget() {
    const s = PEN.side, gx = s * PX, r = aimRay(), o = r.origin, d = r.direction;
    let y = 1.0, z = 0;
    if (Math.abs(d.x) > 1e-4) { const t = (gx - o.x) / d.x; if (t > 0) { y = o.y + d.y * t; z = o.z + d.z * t; } }
    return { x: gx, y: clamp(y, R, 3.6), z: clamp(z, -5.5, 5.5) };
  }
  function penShoot(c) {
    if (PEN.stage !== 'aim' || KA) return;
    const s = PEN.side, t = penTarget();
    PEN.stage = 'kick'; PEN.goal = false; PEN.saved = false; PEN.posedKick = true; if (OBJ.aim) OBJ.aim.visible = false;
    const tg = { x: t.x + s * 0.5, y: t.y, z: t.z, goal: true, speed: 23, acc: 0.035 };
    // the keeper guesses: right about two times in five; a ball down the middle he often just stands and takes
    const want = Math.abs(t.z) < 0.9 ? 0 : Math.sign(t.z), r = Math.random();
    const side = r < 0.4 ? want : r < 0.7 ? [-1, 1][Math.random() * 2 | 0] : r < 0.85 ? 0 : -want || 1;
    KA = null; kickBall(c, tg);
    KA.onHit = () => {
      PEN.stage = 'flight'; PEN.t = 0; PEN.side2 = side;
      c.later(() => { if (KEEPER.s && KEEPER.show && !KEEPER.walkTo) KEEPER.dive = { t: 0, side }; }, 0.07);
    };
  }
  function penStep(dt) {   // the step in at the kick (posed: the pose holds you on your mark; this moves you off it)
    const want = PEN.on && (PEN.stage === 'kick' || PEN.stage === 'flight' || PEN.stage === 'after') ? 0.42 : 0;
    PEN.off = PEN.off || 0; PEN.off += clamp(want - PEN.off, -dt / 0.9 * 0.42, dt / 0.22 * 0.42);
    if (PEN.off > 0.001 && posed() === 'stand' && PEN.ctx) { const S = PEN.ctx.S; axes(S.yaw); S.pivot.position.addScaledVector(fwV, PEN.off); S.pivot.updateMatrixWorld(true); }
  }
  function penTick(dt) {
    penStep(dt);
    if (!PEN.on) return;
    const Pl = A.P; if (!Pl || !Pl.alive) { penEnd(false); return; }
    const S = Pl.s, s = PEN.side;
    if (PEN.stage === 'ready') {   // waiting for you to step up (walk away and it's called off)
      PEN.idleT += dt; const far = Math.hypot(S.pos.x - spotX(s), S.pos.z) > 30;
      if ((far && PEN.idleT > 8) || PEN.idleT > 120) penEnd(false);
      if (!ballOnSpot() && !BALL.carry && BALL.lastKickT > 0 && now() - BALL.lastKickT < 0.5) { /* (kicked it away themselves) */ }
    }
    if (PEN.stage === 'flight') {
      PEN.t += dt;
      // the save: the ball reaches the line where the keeper's diving
      const gx = s * PX, B = BALL;
      if (!PEN.saved && !PEN.goal && s * (B.p.x - gx) > -0.9 && s * (B.p.x - gx) < 0.2 && KEEPER.show) {
        const Dv = KEEPER.dive, side = PEN.side2, z = B.p.z, y = B.p.y, prog = Dv ? clamp(Dv.t / 0.42, 0, 1) : 0;
        let cover = false;
        if (side === 0) cover = Math.abs(z) < 0.95 && y < 2.15;
        else cover = Math.sign(z) === side && Math.abs(z) > 0.35 && Math.abs(z) < 0.6 + 2.55 * prog && y < 1.25 + 0.85 * prog;
        if (cover && Math.random() < 0.88) {
          PEN.saved = true;
          B.v.set(-s * (3 + Math.random() * 3), 2.2 + Math.random() * 2, (side || (Math.random() < 0.5 ? -1 : 1)) * (2 + Math.random() * 3));
          A.sound('act/sd_kick', B.p.clone(), { gain: 0.5, rate: 0.9, ref: 3 });
        }
      }
      if (PEN.t > 1.6 || (PEN.goal && PEN.t > 0.9)) {
        const scored = PEN.goal, cy = BALL.crossY;
        const msg = scored ? 'GOAL!' : PEN.saved ? 'SAVED!' : BALL.postHit ? 'Off the post!' : cy && cy.y > BAR ? 'Over the bar!' : 'Wide!';
        PEN.res.push(scored); if (scored) PEN.goals++; PEN.n++; PEN.last = msg;
        if (scored) { A.sound('act/sd_hurray', { x: S.pos.x, y: 1.6, z: S.pos.z }, { gain: 0.75 }); A.toast('⚽ ' + msg, 'good'); if (crowdOn()) roar(0.28, 3); }
        else { A.sound('act/sd_ohh', { x: S.pos.x, y: 1.6, z: S.pos.z }, { gain: 0.6 }); A.toast(msg, 'grey'); }
        PEN.stage = 'after'; PEN.t = 0;
      }
    } else if (PEN.stage === 'after') {
      PEN.t += dt;
      if (PEN.t > 2.2) {
        if (PEN.n >= 5) { if (posed() && PEN.ctx) PEN.ctx.leave(); penEnd(true); return; }
        // the keeper rolls it back out to the spot; he gets set again
        const x0 = BALL.p.x, z0 = BALL.p.z; BALL.carry = { t: 0, dur: 1.3, x0, z0, x1: spotX(s), z1: 0 }; BALL.rest = false;
        if (KEEPER.s && KEEPER.show) { KEEPER.dive = null; KEEPER.s.pivot.rotation.set(0, KEEPER.yaw, 0); KEEPER.walkTo = { x: s * (PX - 0.35), z: 0, sp: 2 }; }
        PEN.stage = 'rolling'; PEN.t = 0;
      }
    } else if (PEN.stage === 'rolling') {
      if (!BALL.carry) {
        PEN.posedKick = false;
        A.sound('act/sd_whistle', { x: s * (PX - 14), y: 1.5, z: -8 }, { gain: 0.5, ref: 10 });
        PEN.stage = window.ZA_ACT && window.ZA_ACT.posed() === 'stand' ? 'aim' : 'ready';
      }
    }
  }

  // ================================================================ 42 · SIT IN THE STANDS (and cheer: the ground follows you)
  // One spot that follows you round the stands: the nearest empty seat. On the calm evening only your own ticket's
  // seats (Main Stand, row 12) are free; once the ground's emptied, any seat.
  const SEAT = { x: 1e4, z: 1e4, y: 0.45, yaw: 0, floorY: 0, ok: false, st: null, row: 0 };
  const segsOf = (st, i) => {
    const cut = st.main && rowY(i) - 0.3 < 3.25 ? [[-3.3, 3.3]] : [];
    const g = st.aisles.map(a => [a - 0.6, a + 0.6]).concat(cut).sort((p, q) => p[0] - q[0]); const out = []; let u = -st.L;
    for (const [a, b] of g) { if (a > u) out.push([u, a]); u = Math.max(u, b); } if (u < st.L) out.push([u, st.L]); return out;
  };
  function seatFind(px, pz, gy) {
    let best = null, bd = 1.6;
    for (const st of STANDS) {
      const dx = px - st.O[0], dz = pz - st.O[1], u = dx * st.a[0] + dz * st.a[1], v = dx * st.o[0] + dz * st.o[1];
      if (v < V0 - 1.5 || v > rowV(st.rows) + 0.5 || Math.abs(u) > st.L + 0.5) continue;
      const i0 = clamp(Math.round((gy - Y0) / RISE), 0, st.rows - 1);
      for (const i of [i0, i0 + 1]) {
        if (i < 0 || i >= st.rows) continue;
        const vs = rowV(i) + 0.42;
        for (const [u0, u1] of segsOf(st, i)) {
          if (u < u0 - 1 || u > u1 + 1) continue;
          const k = clamp(Math.round((u - (u0 + 0.3)) / 0.5), 0, Math.floor((u1 - 0.25 - (u0 + 0.3)) / 0.5));
          const us = u0 + 0.3 + k * 0.5, d = Math.hypot(us - u, vs - v) + Math.abs(rowY(i) - gy) * 0.5;
          if (d < bd) { const [x, z] = SP(st, us, vs); if (!seatFree(st, x, z, i)) continue; bd = d; best = { st, x, z, i, u: us }; }
        }
      }
    }
    return best;
  }
  function seatFree(st, x, z, i) {
    if (crowdOn() || phase() === 'calm' || phase() === 'news') {   // the ground's full: only the seats left for you and Ben
      if (!st.main) return false;
      const mine = (i === 11 && Math.abs(x + 20) < 1.1) || (i > 11 && i <= 13 && Math.abs(x + 20) < 1.6);
      if (!mine) return false;
    }
    const C = A.G && window.ZA && window.ZA.C;
    for (const u of (C && C.npcs) || []) { const p = u.s && u.s.pos; if (p && Math.hypot(p.x - x, p.z - z) < 0.4) return false; }
    return true;
  }
  let seatT = 0;
  function seatTick(dt) {
    const I = A.find.spots('stadium.seat')[0]; if (!I) return;
    if ((seatT -= dt) > 0 && !posed()) return; seatT = 0.12;
    const Pl = A.P; let f = null;
    if (Pl && Pl.alive && !posed()) { const S = Pl.s; f = seatFind(S.pos.x, S.pos.z, S.gy || 0); }
    if (posed()) return;   // (sat in it: leave it where it is)
    if (!f) { I.x = I.z = 1e4; SEAT.ok = false; return; }
    axes(f.st.yaw);
    I.x = f.x + fwV.x * 0.02; I.z = f.z + fwV.z * 0.02; I.y = 0.45; I.yaw = f.st.yaw; I.floorY = rowY(f.i); I.rec = { ...f, kind: 'seat' };
    SEAT.ok = true;
  }
  const SEATED = { on: false, score: '', t: 0, cheerT: 0, said: false };
  function cheer(c, big = false) {
    if (now() - SEATED.cheerT < 1.6) return; SEATED.cheerT = now();
    const S = c.S;
    for (const sd of [1, -1]) c.hands(sd, out => { if (!S.B.Head) return false; S.B.Head.getWorldPosition(out); axes(S.yaw); out.addScaledVector(lfV, sd * -0.24).addScaledVector(fwV, 0.12); out.y += 0.42 + Math.sin(performance.now() / 110 + sd) * 0.05; return true; }, { inT: 0.22, hold: big ? 1.6 : 1.0, out: 0.4, curl: 0.95 });
    c.sound('act/sd_hurray', { x: S.pos.x, y: (S.gy || 0) + 1.4, z: S.pos.z }, { gain: 0.55, ref: 3, rate: 0.95 + Math.random() * 0.1 });
    if (crowdOn()) { roar(big ? 0.32 : 0.2, big ? 3.5 : 2.2); if (!big && Math.random() < 0.5) c.later(() => c.toast('The whole stand picks it up: "HAR-BOR CI-TY!"', 'grey'), 0.8); }
    else c.noise(c.pos(), 10);
  }
  A.registerSpot({
    id: 'stadium.seat', map: 'stadium', radius: 1.15,
    where: () => [{ x: 1e4, z: 1e4, y: 0.45, yaw: 0, floorY: 0 }],
    label: c => crowdOn() ? 'Take your seat' : 'Sit down',
    sub: c => crowdOn() ? (SD && SD.minute > 0 ? 'watch the match' : 'kick-off at 19:45 — watch from here') : c.G.phase === 'outbreak' ? 'rest your legs (stamina back faster)' : 'rest a minute',
    use(c) {
      const S = c.S, I = c.spot, st = I.rec && I.rec.st;
      SEATED.on = true; SEATED.score = SD ? SD.score.join('-') : ''; SEATED.t = 0; SEATED.said = false;
      c.pose('sit', {
        at: { x: I.x, z: I.z, y: 0.45, yaw: I.yaw, floorY: I.floorY }, stand: { x: S.pos.x, z: S.pos.z }, slump: 0.05, spread: 0.13,
        sub: c.touch ? 'move the stick to get up' : 'W A S D to get up',
        prompt: h => crowdOn() ? { label: 'Cheer!', sub: c.touch ? 'or move to get up' : 'or W A S D to get up', go: () => cheer(c) } : null,
        update(dt, h) {
          if (h.phase !== 'on') return;
          SEATED.t += dt; c.G.stam = Math.min(100, (c.G.stam || 0) + dt * 6);
          if (SD) {   // a goal while you're sat watching: you're up off the seat with everybody else
            const sc = SD.score.join('-'); if (sc !== SEATED.score) { const home = SD.score[0] > +SEATED.score.split('-')[0]; SEATED.score = sc; if (home) { cheer(c, true); c.later(() => c.think('GET IN! Okafor! I KNEW it!', 3), 0.5); } else c.later(() => c.think('Oh, come ON. Who was marking him?', 3), 0.6); }
            if (!SEATED.said && SEATED.t > 40 && crowdOn() && SD.minute > 0) { SEATED.said = true; c.think(['Best seats we\'ve ever had. Ben\'s going to lose his voice.', 'Come on, Harbor. Come ON.'][Math.random() * 2 | 0], 3); }
          }
        },
        onLeave() { SEATED.on = false; },
      });
      c.later(() => c.sound('act/creak', c.at, { n: 2, gain: 0.35, ref: 1.5, rate: 1.4 }), 0.45);
    },
  });

  // ================================================================ 43 · THE DRESSING ROOMS: showers, and the kit on the pegs
  const SHOWER = { on: null, h: null, t: 0 };
  function sprayOn(sh, on) { if (sh && sh.sp) sh.sp.visible = on; }
  A.registerSpot({
    id: 'stadium.shower', map: 'stadium', radius: 1.2,
    where: () => SHOWERS.map(s => ({ x: s.x, z: s.z, y: 1.55, yaw: Math.PI, floorY: 0, sh: s })),
    label: 'Take a shower',
    sub: c => c.G.phase === 'outbreak' ? 'hot water — and loud. Wash it all off.' : 'the players\' showers',
    canUse: () => !SHOWER.on,
    use(c) {
      const sh = c.rec.sh, S = c.S;
      c.face(sh.valve.x, sh.valve.z);
      c.hands(1, sh.valve, { inT: 0.3, hold: 0.35, out: 0.3, curl: 0.7 });
      c.later(() => { c.SND.mech && c.SND.mech('switch', V(sh.valve.x, sh.valve.y, sh.valve.z)); sprayOn(sh, true); SHOWER.h = c.sound('act/sd_shower', { x: sh.x, y: 1.6, z: sh.z }, { loop: true, gain: 0.7, ref: 2 }); }, 0.35);
      SHOWER.on = sh; SHOWER.t = 0;
      c.later(() => c.pose('stand', {
        at: { x: sh.x, z: sh.z, y: 1.55, yaw: Math.PI, floorY: 0 }, back: 0.22, enter: 0.5,
        leaveLabel: 'Turn it off', sub: c.touch ? 'or move' : 'or walk off',
        update(dt, h) {
          SHOWER.t += dt;
          if (h.phase === 'on' && !SHOWER.wash) {   // hands in the hair, rubbing
            SHOWER.wash = true;
            for (const sd of [1, -1]) c.hands(sd, out => { if (!S.B.Head) return false; S.B.Head.getWorldPosition(out); axes(S.yaw); const t = performance.now() / 1000 * 5 + sd * 1.7; out.addScaledVector(lfV, -sd * (0.09 + Math.sin(t) * 0.03)).addScaledVector(fwV, 0.02 + Math.cos(t) * 0.03); out.y += 0.1 + Math.cos(t * 0.9) * 0.025; return true; }, { inT: 0.4, hold: Infinity, out: 0.4, curl: 0.6 });
          }
          if (SHOWER.t > 4 && !SHOWER.fresh) {
            SHOWER.fresh = true;
            c.buff('sd_fresh', 150, { label: 'Fresh', icon: '🚿', stamina: 3, noWinded: true });
            c.think(c.G.phase === 'outbreak' ? 'Hot water. The blood goes pink, then clear, down the drain.' : 'Same showers the players use. Ben\'ll never believe it.', 3.2);
          }
          if (c.G.phase === 'outbreak' && (SHOWER.nT = (SHOWER.nT || 0) - dt) <= 0) { SHOWER.nT = 3; c.noise(c.at, 6); }
        },
        onLeave() {
          c.hands(0, null); SHOWER.wash = false; SHOWER.fresh = false;
          c.hands(1, sh.valve, { inT: 0.25, hold: 0.2, out: 0.3, curl: 0.7 });
          c.later(() => { if (SHOWER.h) SHOWER.h.stop(0.35); SHOWER.h = null; sprayOn(sh, false); c.SND.mech && c.SND.mech('switch', V(sh.valve.x, sh.valve.y, sh.valve.z)); SHOWER.on = null; }, 0.25);
        },
      }), 0.45);
    },
    reset() { if (SHOWER.h) SHOWER.h.stop(0.1); SHOWER.h = null; for (const s of SHOWERS) sprayOn(s, false); SHOWER.on = null; },
  });
  // the shirts on the pegs: put the team's kit on (your own clothes back on the same way)
  const KIT = { on: null };
  const KITS = { home: { name: 'the Harbor City shirt', top: 0x8a1c2a, bot: 0xf2f2f2 }, away: { name: 'an Ironbridge shirt', top: 0xe8b820, bot: 0x1a1a1a } };
  A.registerSpot({
    id: 'stadium.kit', map: 'stadium', radius: 1.35,
    where: () => PEGS.map(p => ({ x: p.x, z: p.z, y: 1.45, yaw: 0, floorY: 0, team: p.team })),
    label: c => KIT.on === c.rec.team ? 'Put your own clothes back on' : 'Put on ' + KITS[c.rec.team].name,
    sub: c => KIT.on === c.rec.team ? '' : c.rec.team === 'home' ? 'claret and white, number 9 — Okafor' : 'the away kit (Ben would disown you)',
    use(c) {
      const S = c.S, team = c.rec.team, pos = c.pos(0.1);
      c.face(c.rec.x, c.rec.z);
      c.hands(1, pos, { inT: 0.35, hold: 0.25, out: 0.2, curl: 0.9 });
      c.sound('r/rummage', pos, { n: 8, gain: 0.45, ref: 1.5 });
      // over the head: both hands up and down past the face
      c.later(() => { for (const sd of [1, -1]) c.hands(sd, out => { if (!S.B.Head) return false; S.B.Head.getWorldPosition(out); axes(S.yaw); out.addScaledVector(lfV, -sd * 0.17).addScaledVector(fwV, 0.1); out.y += 0.18; return true; }, { inT: 0.3, hold: 0.35, out: 0.35, curl: 0.85 }); }, 0.75);
      c.later(() => {
        try { if (KIT.on === team) { LOOKS.outfit(S); KIT.on = null; } else { LOOKS.outfit(S, KITS[team].top, KITS[team].bot); KIT.on = team; } } catch (e) { console.warn('[act] kit', e); }
        c.sound('r/rummage', pos, { n: 8, gain: 0.35, ref: 1.5 });
        if (KIT.on === 'home') c.think(crowdOn() ? 'Number nine. If Okafor\'s injured, I\'m ready.' : 'Harbor City till I die. Hopefully not tonight.', 3);
        else if (KIT.on === 'away') c.think('If Ben sees me in this he\'ll never speak to me again.', 3);
      }, 1.05);
    },
    reset() { if (KIT.on && A.P && A.P.s) { try { LOOKS.outfit(A.P.s); } catch { } } KIT.on = null; },
  });

  // ================================================================ 41 · THE BIG SCREEN: write your own message on it
  const MSG = { text: null };
  function screenHook() {
    const S = SD; if (!S || S.__actMsg) return;
    let story = S.screenMsg;
    Object.defineProperty(S, 'screenMsg', { configurable: true, enumerable: true, get() { return MSG.text || story; }, set(v) { story = v; } });
    S.__actMsg = true;
  }
  const PRESETS_CALM = ['COME ON HARBOR!', 'OKAFOR 9 ♥', 'HAPPY BIRTHDAY BEN', 'MAKE SOME NOISE!', 'WE LOVE YOU CITY'];
  const PRESETS_OB = ['HELP', 'SURVIVORS — MAIN STAND', 'DON\'T GET BITTEN', 'LIGHTS = HELICOPTER', 'WE ARE STILL HERE'];
  function screenEditor(c) {
    const presets = c.G.phase === 'outbreak' ? PRESETS_OB : PRESETS_CALM;
    let txt = MSG.text || '';
    return c.minigame(host => {
      host.title('Big screen');
      const box = document.createElement('div'); box.style.cssText = 'width:100%;display:flex;flex-direction:column;gap:10px;align-items:stretch';
      const scr = document.createElement('div'); scr.style.cssText = 'background:#05070a;border:3px solid #222;border-radius:4px;min-height:44px;display:flex;align-items:center;justify-content:center;padding:8px;font:700 24px Helvetica,Arial,sans-serif;letter-spacing:.06em;text-align:center;overflow-wrap:anywhere;' + (SD && SD.broken ? 'color:#d01818' : 'color:#ffd040');
      const draw = () => { scr.textContent = (txt || ' ') + (Math.floor(performance.now() / 500) % 2 ? '▏' : ' '); };
      host.onTick(draw); draw();
      const row = (els) => { const r = document.createElement('div'); r.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;justify-content:center'; els.forEach(e => r.appendChild(e)); return r; };
      const pre = presets.map(p => { const b = host.button(p, () => { txt = p; draw(); }); b.style.fontSize = '14px'; b.style.minWidth = '0'; b.style.padding = '6px 10px'; return b; });
      const keys = []; for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ!?♥ ') { const b = host.button(ch === ' ' ? 'SPACE' : ch, () => { if (txt.length < 26) txt += ch; draw(); }); b.style.cssText += ';min-width:' + (ch === ' ' ? '96px' : '40px') + ';min-height:44px;padding:4px 6px;font-size:16px'; keys.push(b); }
      const del = host.button('⌫', () => { txt = txt.slice(0, -1); draw(); }); del.style.cssText += ';min-width:52px;min-height:44px;padding:4px 6px';
      keys.push(del);
      const go = host.button('Show it', () => host.close({ text: txt.trim() }), ''), clr = host.button('Clear the screen', () => host.close({ text: '' }));
      box.appendChild(scr); box.appendChild(row([go, clr])); box.appendChild(row(pre)); box.appendChild(row(keys));   // (the main buttons first: on a phone the letters scroll)
      host.el.appendChild(box);
      host.onKey((code, down, e) => {
        if (!down) return;
        if (code === 'Enter') { host.close({ text: txt.trim() }); return; }
        if (code === 'Backspace') { txt = txt.slice(0, -1); draw(); return; }
        const k = e && e.key; if (k && k.length === 1 && /[a-z0-9 !?'.,\-♥]/i.test(k) && txt.length < 26) { txt += k.toUpperCase(); draw(); }
      });
      host.foot(c.touch ? 'Tap the letters — or pick one.' : 'Type it (Enter shows it) — or pick one.');
    }, { title: 'Big screen' });
  }
  A.registerSpot({
    id: 'stadium.screen', map: 'stadium', radius: 1.4,
    where: () => [{ x: SB.x - 0.05, z: SB.z + 0.05, y: 0.95, yaw: Math.PI, floorY: L1 }],
    label: 'Big screen console',
    sub: c => MSG.text ? `showing "${MSG.text}"` : SD && SD.broken ? 'the screen\'s on its backup battery' : 'put your own message up',
    canUse: (G, P, c) => SD && !SD.power && !SD.broken ? 'Dead. No power to the screen.' : true,
    async use(c) {
      c.pose('lean', { bend: 0.22, back: 0.62, sub: '' });
      c.hands(0, { x: SB.x - 0.05, y: L1 + 0.79, z: SB.z + 0.12 }, { inT: 0.3, hold: Infinity, out: 0.3, curl: 0.45 });
      const r = await screenEditor(c);
      c.hands(0, null);
      if (r && r.text != null) {
        MSG.text = r.text ? r.text.slice(0, 26) : null;
        for (let i = 0; i < Math.min(8, (r.text || '').length + 2); i++) c.later(() => c.sound('act/sd_beep', V(SB.x, L1 + 0.8, SB.z), { gain: 0.12, rate: 2.2, ref: 1, vary: 0.2 }), i * 0.09);
        if (MSG.text) {
          c.toast(`The big screen: "${MSG.text}"`, 'good');
          if (crowdOn() && /HARBOR|CITY|OKAFOR|NOISE|LOVE/.test(MSG.text)) c.later(() => { roar(0.24, 2.5); c.toast('The ground roars at the big screen.', 'grey'); }, 1.4);
          else if (c.G.phase === 'outbreak') c.later(() => c.think(SD && SD.switchedOn ? 'Big red letters over the whole ground. If anybody\'s out there, they\'ll see it.' : 'Red letters through the static. Somebody might see it.', 3), 1.2);
        }
      }
      c.later(() => c.leave(), 0.4);
    },
    reset() { MSG.text = null; },
  });

  // ================================================================ 44 · THE PA: say something to the whole ground
  const ANN = {
    calm: [
      { t: 'Good evening, and welcome to Harbor City Stadium!', v: 'hello', roar: 0.24 },
      { t: 'Let\'s hear you, Harbor City!', v: 'hey', roar: 0.34 },
      { t: 'Would Ben please return to his seat. Row twelve.', v: 'ok', laugh: true },
      { t: 'Please do not enter the field of play.', v: 'no' },
    ],
    ob: [
      { t: 'Hello? Is anybody still in the ground?', v: 'hello' },
      { t: 'HELP! We\'re in the Main Stand, first floor!', v: 'help' },
      { t: 'Hey! HEY! Over here — the pitch!', v: 'hey', lure: true },
      { t: 'Stay calm. Stay inside. The helicopter comes at two.', v: 'ok' },
    ],
  };
  const VOX = { hello: ['v_hello_m', 1, 'v_hello_f', 9], hey: ['v_hey_m', 3, 'v_hey_f', 4], ok: ['v_ok_m', 3, 'v_ok_f', 6], help: ['v_help_m', 3, 'v_help_f', 3], no: ['v_no_m', 2, 'v_no_f', 2] };
  const PAS = { busy: false, t: 0 };
  function paPick(c) {
    const list = c.G.phase === 'outbreak' ? ANN.ob : ANN.calm;
    return c.minigame(host => {
      host.title('PA — all zones');
      const wrap = document.createElement('div'); wrap.style.cssText = 'display:flex;flex-direction:column;gap:8px;width:100%';
      list.forEach((a, i) => { const b = host.button(`<b style="opacity:.6;margin-right:8px">${i + 1}</b>${a.t}`, () => host.close(i)); b.style.textAlign = 'left'; b.style.fontSize = '16px'; b.style.fontWeight = '500'; wrap.appendChild(b); });
      host.el.appendChild(wrap);
      host.onKey((code, down) => { if (!down) return; const n = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3 }[code]; if (n != null && list[n]) host.close(n); });
      host.foot(c.G.phase === 'outbreak' ? 'Every speaker in the ground. Everything out there will hear it.' : 'Every speaker in the ground: 30,000 people.');
    }, { title: 'PA — all zones' });
  }
  function onAir(on) { if (OBJ.onAir) OBJ.onAir.material.emissiveIntensity = on ? 2.6 : 0.05; }
  A.registerSpot({
    id: 'stadium.pa', map: 'stadium', radius: 1.4,
    where: () => [{ x: PAD.x - 0.1, z: PAD.z + 0.05, y: 1.0, yaw: Math.PI, floorY: L1 }],
    label: 'Make a PA announcement',
    sub: c => c.G.phase === 'outbreak' ? 'every speaker in the ground — they\'ll all hear it' : 'the stadium announcer\'s mic',
    canUse: (G, P, c) => PAS.busy ? false : SD && !SD.power ? 'Nothing. The PA\'s on the mains — and the mains are off.' : true,
    async use(c) {
      const S = c.S, mic = { x: PAD.x - 0.275, y: L1 + 1.11, z: PAD.z + 0.035 }, btn = { x: PAD.x + 0.2, y: L1 + 0.8, z: PAD.z + 0.03 };
      c.pose('lean', { bend: 0.2, back: 0.62, sub: '' });
      const i = await paPick(c);
      const list = c.G.phase === 'outbreak' ? ANN.ob : ANN.calm, a = i != null ? list[i] : null;
      if (!a) { c.later(() => c.leave(), 0.2); return; }
      PAS.busy = true;
      c.hands(1, btn, { inT: 0.3, hold: 4.2, out: 0.35, curl: 0.55 });     // the TALK key held down
      c.hands(-1, { x: mic.x + 0.04, y: mic.y - 0.12, z: mic.z + 0.06 }, { inT: 0.35, hold: 4.0, out: 0.35, curl: 0.8 });   // the gooseneck pulled in
      c.later(() => { onAir(true); paPlay('act/sd_chime', 0, 0.9); }, 0.35);
      const vx = VOX[a.v], f = female(), file = f ? vx[2] : vx[0], n = f ? vx[3] : vx[1];
      c.later(() => {
        paPlay('r/' + file + '_' + Math.floor(Math.random() * n), 0, 1.35);
        c.toast(`📢 "${a.t}"`, 'grey');
        const p = V(0, 2, 0);
        if (c.G.phase === 'outbreak') {
          c.noise(p, 120); c.noise(c.at, 12);   // every speaker: the dead in the bowl turn toward the pitch (and somebody's up here)
          c.later(() => c.think(a.lure ? 'Every one of them heard that. They\'re turning toward the pitch.' : 'My voice, everywhere at once. Too loud. Way too loud.', 3), 1.6);
        } else if (crowdOn()) {
          if (a.roar) c.later(() => roar(a.roar, 3), 1.0);
          if (a.laugh) c.later(() => c.toast('Somewhere in the Main Stand, Ben sinks into his seat.', 'grey'), 1.5);
        }
      }, 2.6);
      c.later(() => { onAir(false); PAS.busy = false; }, 4.4);
      c.later(() => c.leave(), 4.6);
    },
    reset() { onAir(false); PAS.busy = false; },
  });

  // ================================================================ 58 · A TIMED LAP OF THE PITCH
  const RUN = { on: false, stage: 'off', t: 0, lapT: 0, cum: 0, lastA: 0, laps: [], best: null, idleT: 0, lastP: V() };
  const fmt = s => { const m = Math.floor(s / 60), r = s - m * 60; return `${String(m).padStart(2, '0')}:${r < 10 ? '0' : ''}${r.toFixed(1)}`; };
  function runStart(c) {
    Object.assign(RUN, { on: true, stage: 'count', t: 0, lapT: 0, cum: 0, laps: [], idleT: 0 });
    const S = c.S; RUN.lastA = Math.atan2(S.pos.z / 36, S.pos.x / 54); RUN.lastP.copy(S.pos);
    const at = { x: LAP.clockX, y: 1.8, z: LAP.clockZ };
    for (let k = 0; k < 3; k++) c.later(() => { c.sound('act/sd_beep', at, { gain: 0.5, ref: 4 }); drawClock('ON YOUR MARKS', String(3 - k), '#ffb020'); }, k * 0.8);
    c.later(() => { c.sound('act/sd_beep_long', at, { gain: 0.55, ref: 4 }); if (RUN.on) { RUN.stage = 'run'; RUN.lapT = 0; RUN.cum = 0; RUN.lastA = Math.atan2(c.S.pos.z / 36, c.S.pos.x / 54); } }, 2.4);
    c.toast('🏃 One lap of the pitch — round the outside of the corner flags.', 'good');
  }
  function runStop(why = '') { if (!RUN.on) return; RUN.on = false; RUN.stage = 'off'; if (why) A.toast(why, 'grey'); drawClock('LAP TIMER', RUN.best != null ? fmt(RUN.best) : '00:00.0', '#ffb020'); }
  function runTick(dt) {
    if (!RUN.on) { hud(penHud()); return; }
    const Pl = A.P; if (!Pl || !Pl.alive) { runStop(); return; }
    const S = Pl.s;
    if (RUN.stage === 'run') {
      RUN.lapT += dt;
      const a = Math.atan2(S.pos.z / 36, S.pos.x / 54); RUN.cum += wrapPi(a - RUN.lastA); RUN.lastA = a;
      const mv = Math.hypot(S.pos.x - RUN.lastP.x, S.pos.z - RUN.lastP.z); RUN.lastP.copy(S.pos);
      RUN.idleT = mv / Math.max(dt, 1e-3) < 0.4 ? RUN.idleT + dt : 0;
      if (Math.abs(S.pos.x) < 50.5 && Math.abs(S.pos.z) < 31.5) { runStop('Straight across the pitch? Lap void. Back to the line.'); return; }
      if (Math.abs(S.pos.x) > 57.5 || Math.abs(S.pos.z) > 39.6 || (S.gy || 0) > 0.6 || driving()) { runStop('Off the track — the clock\'s stopped.'); return; }
      if (RUN.idleT > 5) { runStop(RUN.laps.length ? `Clock stopped. ${RUN.laps.length} lap${RUN.laps.length > 1 ? 's' : ''}, best ${fmt(RUN.best)}.` : 'Clock stopped.'); return; }
      if (Math.abs(RUN.cum) >= Math.PI * 2) {   // round the whole pitch and back over the line
        const t = RUN.lapT; RUN.laps.push(t); RUN.cum -= Math.sign(RUN.cum) * Math.PI * 2; RUN.lapT = 0;
        const pb = RUN.best == null || t < RUN.best; if (pb) RUN.best = t;
        A.sound('act/sd_beep_long', { x: LAP.clockX, y: 1.8, z: LAP.clockZ }, { gain: 0.55, ref: 4 });
        A.toast(`🏃 Lap ${RUN.laps.length}: ${fmt(t)}${pb ? ' — personal best!' : ''}`, pb ? 'good' : 'grey');
        if (pb) A.sound('act/sd_hurray', { x: S.pos.x, y: 1.6, z: S.pos.z }, { gain: 0.45 });
        A.buff('sd_runner', 90, { label: 'Runner\'s high', icon: '🏃', speed: 1.06, stamina: 2 });
        if (crowdOn()) roar(0.2, 2);
        if (t < 60 && pb) A.think('Under a minute. Not bad for somebody in my shoes.', 3);
      }
      drawClock(`LAP ${RUN.laps.length + 1}`, fmt(RUN.lapT));
      hud(`⏱ LAP ${RUN.laps.length + 1} &nbsp;<b>${fmt(RUN.lapT)}</b>${RUN.best != null ? ` &nbsp;· best ${fmt(RUN.best)}` : ''}`);
    } else hud('⏱ ON YOUR MARKS…');
  }
  A.registerSpot({
    id: 'stadium.lap', map: 'stadium', radius: 1.9, los: false,
    where: () => [{ x: LAP.x, z: LAP.z, y: 0.6, yaw: 0, floorY: 0 }],
    label: () => RUN.on ? 'Stop the clock' : 'Run a lap of the pitch',
    sub: c => RUN.on ? '' : RUN.best != null ? `best ${fmt(RUN.best)} — beat it` : 'the lap timer: go round the outside of the corner flags',
    canUse: () => !driving(),
    use(c) { if (RUN.on) { runStop(RUN.laps.length ? `Clock stopped. Best lap ${fmt(RUN.best)}.` : 'Clock stopped.'); return; } runStart(c); },
    reset() { RUN.on = false; RUN.stage = 'off'; RUN.best = null; drawClock('LAP TIMER', '00:00.0', '#ffb020'); },
  });

  try { window.ZA_SD = { BALL, PEN, RUN, KEEPER, MSG, SEATED, SHOWER, KIT, OBJ, setBallAt, penTarget, kickTarget, get SD() { return SD; } }; } catch { }   // (tests)

  // ================================================================ every frame (core's ticks run after the player's step)
  A.tick(dt => {
    if (!ON() || !OBJ.ball) { if (hudEl && hudEl.style.display !== 'none') hud(null); return true; }
    if (!SD) sdLoad(); else if (!SD.__actMsg) screenHook();
    dt = Math.min(dt, 0.1);
    dribble(dt);
    kickTick(dt);
    ballStep(dt);
    // the ball's spot follows the ball
    const I = A.find.spots('stadium.ball')[0]; if (I) { I.x = BALL.p.x; I.z = BALL.p.z; I.y = Math.max(0.2, BALL.p.y); }
    penTick(dt);
    keeperTick(dt);
    seatTick(dt);
    if (OBJ.sprayTex && SHOWER.on) OBJ.sprayTex.offset.y = (OBJ.sprayTex.offset.y + dt * 2.6) % 1;
    runTick(dt);
    return true;
  });
}
