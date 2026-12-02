// js/act/stadium.js — HARBOR CITY STADIUM [act] (40–44, 58): a football to kick about, goals that count, a penalty
// shootout against a real keeper, the big screen's message, sitting in the stands to watch (and cheer: the whole
// ground follows you), the dressing rooms' showers and the kit on the pegs, the PA, and a timed lap of the pitch.
// [all] ...and EVERYTHING ELSE in the ground (see "EVERYTHING ELSE IN THE GROUND" below): every seat, bench, table,
// monitor, drawer, sink, urinal, dryer, mirror, kiosk counter, turnstile lane, corner flag, crossbar, net, TV camera,
// horn, flagpole, light switch... and a little gym in the kit room.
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
    // [all] every peg with a shirt on it (the map hangs one every 0.9 m along both rooms' lockers): each one's usable
    PEGS.length = 0;
    for (const [team, u0, u1] of [['home', -23.75, -2.85], ['away', 2.85, 23.75]]) for (let u = u0 + 0.6; u < u1 - 0.4; u += 0.9) PEGS.push({ x: u, z: -48.65, team });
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
    const aimTex = ctex(128, 128, (g) => { g.lineCap = 'round'; for (const [w, col] of [[11, 'rgba(0,0,0,.55)'], [6, 'rgba(255,255,255,.95)']]) { g.lineWidth = w; g.strokeStyle = col; for (const [a, b, c, d] of [[64, 14, 64, 46], [64, 82, 64, 114], [14, 64, 46, 64], [82, 64, 114, 64]]) { g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); } } g.fillStyle = 'rgba(230,40,40,.95)'; g.fillRect(58, 58, 12, 12); });   // [all] a cross-hair, no rings (no floating circles)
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
      prompt: () => PEN.stage === 'aim' ? { label: `Shoot! (${PEN.n + 1} of 5)`, sub: c.touch ? 'turn the camera onto your corner' : 'point at your corner — the cross-hair', go: () => penShoot(c) } : { label: PEN.stage === 'after' ? (PEN.last || '…') : '…', sub: '', go: () => { } },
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

  // ================================================================ [all] EVERYTHING ELSE IN THE GROUND
  // "Everything" means everything: every seat in the boxes, the press box, the lounge and the dugouts, every bench in the
  // dressing rooms, every massage / treatment table, every monitor, every desk drawer, every kiosk sink, coffee machine,
  // pie warmer and counter, every urinal, hand dryer and mirror, every turnstile lane, every corner flag, both crossbars
  // and nets, the TV cameras, the dugouts, the tunnel sign, the statue, the flagpoles, the burger van, the coaches' and
  // trucks' horns, the fuel drums, the pylons' ladders, the breakers, the kitchen, a light switch in every room, and a
  // little gym in the kit room. The shared kinds (chair / seat / bench / bed / sink / stove / microwave / tv / radio /
  // switch / containers) are RECORDED here (world.furnRec, K.container) so js/act/common.js handles them exactly like
  // every other map's; the stadium's own things are spots below. All worked out once, at build (no per-frame scans).
  const CONC = 8.2, backOf = st => st.main ? 30 : rowV(st.rows) + 2;
  const STN = { N: STANDS[0], S: STANDS[1], E: STANDS[2], W: STANDS[3] };
  const LST = {};
  const recs = id => (LST[id] ||= []);
  const KIOSKN = ['PIES', 'BURGERS', 'BAR', 'HOT DRINKS', 'HALF-TIME'];
  const SCARF = { on: false };
  const GYM = { bag: null, bagP: null, ax: 0, az: 0, vx: 0, vz: 0, bells: [] };
  const calmNow = () => phase() === 'calm' || phase() === 'news';
  const powered = () => !SD || SD.power !== false;
  const feed = (c, food = 0, water = 0, stam = 0) => { const G = c.G; if (food) G.food = clamp((G.food ?? 60) + food, 0, 100); if (water) G.water = clamp((G.water ?? 60) + water, 0, 100); if (stam) G.stam = clamp((G.stam || 0) + stam, 0, 100); };
  const mouthOf = S => out => { const B = S.B && S.B.Head; if (!B) return false; B.getWorldPosition(out); axes(S.yaw); out.addScaledVector(fwV, 0.1); out.y -= 0.07; return true; };
  const hipsOf = (S, sd, f = 0.24, dy = 0) => out => { const B = S.B && S.B.Hips; if (!B) return false; B.getWorldPosition(out); axes(S.yaw); out.addScaledVector(fwV, f).addScaledVector(lfV, -sd * 0.07); out.y += dy; return true; };
  const pick = a => a[Math.random() * a.length | 0];
  const here = c => ({ x: c.S.pos.x, z: c.S.pos.z });
  const P3 = (x, y, z) => V(x, y, z);

  A.onBuild('stadium', K => { try { buildAll(K); } catch (e) { console.error('[act] stadium.all', e); } });
  function buildAll(K) {
    for (const k in LST) LST[k].length = 0;
    const W = A.world, N = STN.N, PI = Math.PI;
    const FR = (kind, x, z, y, yaw, o = {}) => (W && W.furnRec ? W.furnRec(kind, x, z, y, yaw, o) : null);
    const CT = (kind, x, z, y, label, yaw = 0, fy = 0) => K.container(kind, x, z, y, label, yaw, null, fy ? { floorY: fy } : {});
    const NZ = v => -40 - v;   // the Main Stand's v → z (x = u)

    // ---- the executive boxes (first floor): three chairs at each table, eight balcony seats, a bottle of wine
    for (let u = -45; u <= 45; u += 10) {
      if (Math.abs(u) < 6) continue;
      for (const dx of [-0.6, 0, 0.6]) FR('chair', u + dx, NZ(17.3) - 0.8, 0.47, 0, { floorY: L1 });
      for (let k = 0; k < 8; k++) FR('seat', u - 4.3 + k * 0.62, NZ(14.3), 0.45, 0, { floorY: L1, name: 'the balcony seat' });
      recs('wine').push({ x: u + 0.7, z: NZ(17.3) - 0.2, y: 0.95, yaw: 0, fy: L1, bottle: P3(u + 0.7, L1 + 0.95, NZ(17.3) + 0.1), glass: P3(u + 0.5, L1 + 0.86, NZ(17.3) - 0.3) });
    }
    // ---- the press box: a chair, a monitor, a headset and a drawer unit at every desk
    for (const uD of [-6.75, -4.35, -0.85, 1.75, 4.35]) {
      const z = NZ(15.6);
      FR('chair', uD, z - 0.9, 0.47, PI, { floorY: L1 });
      FR('tv', uD, z - 0.125, 0.62, 0, { floorY: L1, sx: uD, sy: L1 + 1.02, sz: z - 0.125, syaw: PI, sw: 0.5, sh: 0.31 });
      recs('commentary').push({ x: uD + 0.75, z: z - 0.15, y: 0.85, yaw: 0, fy: L1, hs: P3(uD + 0.75, L1 + 0.8, z - 0.15) });
      if (Math.abs(uD) > 1.2) CT('cabinet', uD + 0.3, z, 0.5, 'Desk drawers', 0, L1);
    }
    // ---- the hospitality lounge: 24 chairs round six tables, six beer pumps, three drinks cabinets behind the bar
    for (let k = 0; k < 6; k++) { const tx = -46 + k * 6, tz = NZ(24.5); for (const a of [0, 1.57, 3.14, 4.71]) FR('chair', tx + Math.sin(a) * 0.95, tz + Math.cos(a) * 0.95, 0.47, a + PI, { floorY: L1 }); }
    for (let q = 0; q < 6; q++) { const x = -38 + q * 2.6; recs('pump').push({ x, z: NZ(29.2) + 0.45, y: 1.3, yaw: PI, fy: L1, h: P3(x, L1 + 1.5, NZ(29.2)) }); }
    for (let q = 0; q < 3; q++) CT('cooler', -39 + q * 8, NZ(29.77), 0.5, 'Drinks cabinet', 0, L1);
    // ---- the police control room: two monitors, a radio and a drawer unit on each of the five desks
    for (let k = 0; k < 5; k++) {
      const x = -10 + k * 3.4, z = NZ(29.3);
      for (const dx of [-0.4, 0.4]) recs('cctv').push({ x: x + dx, z: z + 0.45, y: 1.02, yaw: PI, fy: L1, s: P3(x + dx, L1 + 1.02, z + 0.025), cam: k * 2 + (dx > 0 ? 1 : 0) });
      FR('radio', x - 0.7, z + 0.1, 1.05, PI, { floorY: L1, name: 'the police radio' });
      CT('cabinet', x + 0.25, z + 0.05, 0.45, 'Desk drawers', 0, L1);
    }
    // ---- the catering kitchen (first floor): two hobs, two sinks, the microwave, the dishwasher, drawers, cupboards, a fridge
    { const z = NZ(29.62);
      for (const x of [19.4 - 3.55, 19.4 - 2.65]) FR('stove', x, z, 0.9, PI, { floorY: L1, hobY: 0.9, name: 'the hob' });
      for (const x of [19.4 - 0.4, 19.4 + 3.4]) FR('sink', x, z, 0.9, PI, { floorY: L1, actBias: 0.08 /* [mob] */, tap: [x - 0.198, z - 0.26], tapY: 1.12 });
      FR('microwave', 21.6, z, 1.05, PI, { floorY: L1 });
      recs('dish').push({ x: 19.9, z: z + 0.5, y: 0.6, yaw: PI, fy: L1, p: P3(19.9, L1 + 0.8, z + 0.3) });
      CT('kitchen2', 20.6, z, 0.5, 'Kitchen drawers', 0, L1); CT('pantry', 14.8, z, 0.5, 'Kitchen cupboard', 0, L1);
      CT('fridge', 30.9, z + 0.1, 1.0, 'Fridge', 0, L1); }
    // ---- the switch room's breaker cabinets (the floodlight panel is the story's)
    for (let k = 0; k < 4; k++) recs('breaker').push({ x: 39 + k * 2.6, z: NZ(29.4) + 0.45, y: 1.3, yaw: PI, fy: L1, k, p: P3(39 + k * 2.6, L1 + 1.3, NZ(29.4) + 0.2) });
    // ---- the pitch side: dugout seats, the fourth official's monitor, the managers' technical areas
    for (const s of [-1, 1]) { const xc = s * 11;
      for (let k = 0; k < 13; k++) FR('seat', xc - 3.5 + k * 0.58, -39.3, 0.55, 0, { name: 'the dugout seat' });   // (the bench's top: 0.55)
      recs('shout').push({ x: xc - 1.5, z: -37.3, y: 1.5, yaw: 0, team: s < 0 ? 'home' : 'away' }); }
    recs('cctv').push({ x: 4.6, z: -38.75, y: 1.02, yaw: PI, fy: 0, s: P3(4.6, 1.02, -39.225), cam: 10, fourth: true });
    // ---- the lobby's benches (main reception)
    for (const s of [-1, 1]) for (const dz of [-0.45, 0.45]) FR('bench', s * 3.5, NZ(27) + dz, 0.47, -PI / 2, { name: 'the bench' });
    // ---- the dressing rooms: the long benches, the massage tables (and the water bottles on them), the tactics boards, the kit hampers
    for (const [id, a0, a1] of [['home', -23.75, -2.85], ['away', 2.85, 23.75]]) {
      const ush = id === 'home' ? a0 : a1 - 3.6, mx = (a0 + a1) / 2;
      for (let u = a0 + 0.9; u <= a1 - 0.6; u += 1.8) { if (u > ush - 0.4 && u < ush + 4.0) continue; FR('bench', u, NZ(CONC + 0.6), 0.45, PI, { name: 'the bench' }); }
      FR('bed', mx, NZ(11.6), 0.8, PI / 2, { l: 1.9, w: 0.7, name: 'the massage table' });
      recs('bottles').push({ x: mx + 0.2, z: NZ(11.6), y: 1.0, yaw: 0, p: P3(mx + 0.2, 0.95, NZ(11.6)) });
      const tx = mx + (id === 'home' ? 4 : -4); recs('tactics').push({ x: tx, z: NZ(14.86) + 0.4, y: 1.5, yaw: PI, b: { x: tx, z: NZ(14.86) + 0.03 } });
      for (let k = 0; k < 2; k++) CT('dresser', mx + (id === 'home' ? -2 : 2) + k * 1.1, NZ(13.9), 0.5, 'Kit hamper');
    }
    // ---- physio (a treatment table, the ice bath), first aid (a bed), the referee's whistle, the groundsman's mower and seed
    FR('bed', -28, NZ(11.6), 0.8, PI, { l: 1.9, w: 0.7, name: 'the treatment table' });
    recs('ice').push({ x: -26, z: NZ(9.5), y: 0.75, yaw: PI / 2 });
    FR('bed', -47.5, NZ(27), 0.7, PI, { l: 2.0, w: 0.8, name: 'the first-aid bed' });
    recs('whistle').push({ x: 28.35, z: NZ(14.3) + 0.55, y: 0.95, yaw: PI, p: P3(28.35, 0.8, NZ(14.3)) });
    recs('mower').push({ x: -45, z: NZ(11) - 0.15, y: 1.0, yaw: 0 });
    recs('sack').push({ x: -46.6, z: NZ(14.3) + 0.6, y: 0.4, yaw: PI, p: P3(-46.6, 0.45, NZ(14.3)) });
    // ---- a little gym in the kit room: a dumbbell rack against the pitch-side wall, a heavy bag on a chain, a rubber mat
    { const MAT = K.MAT || {}, dark = MAT.darkMetal || MAT.metal, steel = MAT.chrome || MAT.alu || dark, rub = MAT.rubber || MAT.black || dark;
      const rx = 46.5, rz = NZ(CONC) - 0.45;
      K.block(rx, 0, rz, 0.9, 0.72, 0.22, 0, () => 'darkMetal', 'metal', true, { vault: true });
      const bar = new THREE.CylinderGeometry(0.016, 0.016, 0.3, 8).rotateZ(PI / 2), plate = new THREE.CylinderGeometry(0.06, 0.06, 0.05, 14).rotateZ(PI / 2);
      for (let k = 0; k < 5; k++) { const x = rx - 0.7 + k * 0.35, s2 = 0.8 + k * 0.12; K.WX(bar, steel, x, 0.76, rz, 0); for (const d of [-0.11, 0.11]) K.WX(plate, rub, x + d, 0.76, rz, 0, s2, s2, s2); }
      GYM.bells = [];
      for (const sd of [1, -1]) { const g = new THREE.Group(); g.add(new THREE.Mesh(bar, steel)); for (const d of [-0.11, 0.11]) { const m = new THREE.Mesh(plate, rub); m.position.x = d; g.add(m); } g.visible = false; K.level.add(g); GYM.bells.push(g); }
      recs('curls').push({ x: rx, z: rz - 0.75, y: 0.8, yaw: 0, p: P3(rx, 0.76, rz) });
      K.box(38.5, 0.004, NZ(11.6), 2.2, 0.016, 1.4, 0, f => f === 'top' ? 'rubber' : null);
      const bx = 36, bz = NZ(11.6), top = 3.15;
      K.wbeam([bx, top, bz], [bx, 2.05, bz], 0.012, 0.012, steel, false);
      const bag = new THREE.Group(); bag.position.set(bx, 2.05, bz);
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 1.05, 18).translate(0, -0.6, 0), new THREE.MeshStandardMaterial({ color: 0x7a1c22, roughness: 0.55, metalness: 0.05 }));
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.175, 0.175, 0.08, 18).translate(0, -0.04, 0), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.6 }));
      body.castShadow = true; bag.add(body, cap); K.level.add(bag);
      GYM.bag = bag; GYM.bagP = { x: bx, z: bz }; GYM.ax = GYM.az = GYM.vx = GYM.vz = 0;
      K.solid(bx, bz, 0.17, 0.17, 0, 2.1, 'wood', 0.95, { navSkip: true });
      recs('heavybag').push({ x: bx, z: bz, y: 1.35, yaw: 0, p: P3(bx, 1.35, bz) });
    }
    // ---- the food kiosks (in build order: the South Stand, the East and West Ends, then the Main Stand)
    let kn = 0;
    const kiosk = (st, u0, v0) => {
      const k1 = KIOSKN[kn++ % 5], vc = v0 + 3.2, uc = u0 + 2.1, yaw = st.yaw, Q = (u, v) => SP(st, u, v);
      { const [x, z] = Q(uc - 0.1, v0 + 0.55), [tx, tz] = Q(uc - 0.1 + 0.16, v0 + 0.32); FR('sink', x, z, 0.9, yaw, { tap: [tx, tz], tapY: 1.12, actBias: 0.08 /* [mob] the mirror over it / the urinal beside it wins unless you point right at the tap */ }); }
      if (k1 === 'HOT DRINKS' || k1 === 'BURGERS') { const [x, z] = Q(u0 + 3.7, v0 + 0.55); recs('coffee').push({ x, z, y: 1.15, yaw, m: P3(x, 1.12, z) }); }
      { const [x, z] = Q(u0 + 1.2, v0 + 0.5); recs('pie').push({ x, z, y: 1.3, yaw, p: P3(x, 1.2, z) }); }
      { const [x, z] = Q(u0 + 1.5, vc - 0.3); recs('cup').push({ x, z, y: 1.12, yaw, p: P3(x, 1.12, z), bar: k1 === 'BAR' || k1 === 'HALF-TIME' }); }
      { const [x, z] = Q(u0 + 3.2, v0 + 0.55); CT('cooler', x, z, 0.5, 'Under-counter fridge', yaw); }
    };
    for (const st of [STN.S, STN.E, STN.W]) for (const u of st.L === 50 ? [-44, -26, -8, 10, 36] : [-26, 14]) kiosk(st, u, CONC);
    for (const u of [-34, -20, 14, 26]) kiosk(N, u, 18.25);
    // ---- the toilet blocks: five urinals, a hand dryer and the mirror in each
    for (const [st, uc] of [[STN.S, -14], [STN.E, -12], [STN.W, -12], [N, -11.5]]) {
      const b = backOf(st);
      for (let k = 0; k < 5; k++) { const [x, z] = SP(st, uc - 3.6 + k * 0.9, b - 0.95); recs('urinal').push({ x, z, y: 1.0, yaw: st.yaw + PI }); }
      { const [x, z] = SP(st, uc - 0.575, b - 5.15), [dx, dz] = SP(st, uc - 0.575, b - 5.42); recs('dryer').push({ x, z, y: 1.2, yaw: st.yaw, p: P3(dx, 1.05, dz) }); }
      { const [x, z] = SP(st, uc - 2.65, b - 5.45); recs('mirror').push({ x, z, y: 1.75, yaw: st.yaw }); }
    }
    // ---- the turnstiles: a usable lane beside every unit (four per block of five)
    for (const [st, gs] of [[STN.S, [[-28, -22], [-3, 3], [22, 28]]], [STN.E, [[-3, 3]]], [STN.W, [[-3, 3]]], [N, [[-31, -25], [25, 31]]]]) {
      const b = backOf(st);
      for (const [u0, u1] of gs) {
        const gate = SP(st, (u0 + u1) / 2, b + 0.58);
        for (let k = 0; k < 4; k++) {
          const ul = u0 + 0.95 + k * 1.2, [x, z] = SP(st, ul, b + 0.2), [ax, az] = SP(st, ul - 0.4, b + 0.2), [ix, iz] = SP(st, ul, b - 1.0), [ox, oz] = SP(st, ul, b + 1.35);
          recs('turn').push({ x, z, y: 1.0, yaw: 0, arm: P3(ax, 1.0, az), inn: { x: ix, z: iz }, out: { x: ox, z: oz }, gate });
        }
      }
    }
    // ---- round the pitch: the corner flags, the crossbars, the nets, the TV cameras, the tunnel sign, the ball bags
    for (const s of [1, -1]) {
      for (const sz of [1, -1]) recs('corner').push({ x: s * PX, z: sz * PZ, y: 0.9, s, sz });
      recs('bar').push({ x: s * (PX - 0.25), z: 0, y: 2.2, s });
      recs('net').push({ x: s * (PX + 2.35), z: 0, y: 1.1, yaw: s > 0 ? -PI / 2 : PI / 2, s });
    }
    for (const b of BAGS) recs('takeball').push({ x: b.x, z: b.z + (b.z > 0 ? -0.35 : 0.35), y: 0.3, s: b.s });
    [[-26, -36.6, 0], [-55.5, -14, PI / 2], [55.5, 14, -PI / 2], [30, 36.8, PI]].forEach(([x, z, ry], i) => recs('tvcam').push({ x, z, y: 1.5, yaw: ry, i, back: Math.abs(x) > 50 ? 0.38 : 0.45 }));
    recs('tunnel').push({ x: 0, z: -39.7, y: 2.2, yaw: PI, p: P3(0.25, 2.18, -40.15) });
    // ---- outside: the statue, the flagpoles, the burger van's hatch, the horns, the fuel drums, the pylons' ladders
    recs('statue').push({ x: 0.5, z: -89.95, y: 1.0, yaw: PI, p: P3(0.5, 0.95, -90.35) });
    for (const x of [-9, -6, -3, 3, 6, 9]) recs('flag').push({ x, z: -98.55, y: 1.3, yaw: PI, p: { x, z: -99 } });
    recs('burger').push({ x: -16.3, z: -86.05, y: 1.15, yaw: PI, p: P3(-16.8, 1.0, -86.45) });
    for (const [x, z, yaw, name] of [[40, -86, PI / 2, 'the Harbor City coach'], [62, -86, PI / 2, 'the Ironbridge coach'], [-70, 96, 0, 'the supporters\' coach'], [-62, 96, 0, 'the supporters\' coach']]) {
      const cx = x + Math.cos(yaw) * 1.4, cz = z - Math.sin(yaw) * 1.4, fx = -Math.sin(yaw), fz = -Math.cos(yaw), nx = Math.cos(yaw), nz = -Math.sin(yaw);
      recs('horn').push({ x: cx + fx * 4.3 + nx * 0.25, z: cz + fz * 4.3 + nz * 0.25, y: 1.6, yaw: Math.atan2(-nx, -nz), name, w: P3(cx + fx * 4.6 - nx * 0.9, 1.6, cz + fz * 4.6 - nz * 0.9), burn: x === -62 && z === 96 });
    }
    for (const z of [-20, 6]) recs('horn').push({ x: -89.35, z: z - 8.3, y: 1.6, yaw: -PI / 2, name: 'the TV truck', w: P3(-90.4, 1.75, z - 8.8) });
    recs('horn').push({ x: -11.9, z: -86.45, y: 1.6, yaw: PI, name: 'the burger van', w: P3(-12.3, 1.7, -87.4) });
    recs('drum').push({ x: 84.7, z: -2.7, y: 0.9, yaw: PI, p: P3(84.7, 0.95, -3.3) });
    for (const [px, pz] of [[66, -56], [-66, -56], [66, 46], [-66, 46]]) recs('pylon').push({ x: px - 2.85, z: pz, y: 1.5, yaw: PI / 2, p: P3(px - 2.35, 1.6, pz) });
    for (const x of [41, 44, 47]) recs('scarf').push({ x, z: -65.45, y: 1.55, yaw: PI });   // (the club shop's shelves)
    // ---- a light switch inside every room's door (the room's own light: common.js 'switch'), ground floor and first floor
    { const seen = new Set();
      for (const D of W.doors || []) {
        const H = D.house; if (!H || !H.name || seen.has(H) || /concourse|Main Stand|tunnel/.test(H.name)) continue; seen.add(H);
        const alongX = Math.abs(Math.sin(D.yaw || 0)) < 0.5, inX = alongX ? 0 : Math.sign(H.x - D.x) || 1, inZ = alongX ? Math.sign(H.z - D.z) || 1 : 0;
        const ax = alongX ? (Math.sign(H.x - D.x) || 1) : 0, az = alongX ? 0 : (Math.sign(H.z - D.z) || 1), w = (D.w || 1) / 2 + 0.3;
        const yTop = typeof H.yTop === 'function' ? H.yTop() : 3;
        FR('switch', D.x + ax * w + inX * 0.14, D.z + az * w + inZ * 0.14, 1.3, Math.atan2(-inX, -inZ), { lightAt: [H.x, yTop - 0.35, H.z], name: H.name.toLowerCase().replace('toilets', 'the toilets'), dist: Math.max(8, Math.hypot(H.hw || 4, H.hd || 4) * 1.6), pow: 6 });
      }
      for (const D of W.doors || []) {
        if (D.house || Math.abs((D.y || 0) - L1) > 0.5 || D.z < -69.5) continue;
        const inZ = D.z > -60 ? 1 : -1, name = D.z > -60 ? (Math.abs(D.x) < 1 ? 'the press box' : 'the box') : D.x < 5 ? 'the control room' : D.x < 30 ? 'the kitchen' : 'the switch room';
        const cx = D.z > -60 ? (Math.abs(D.x) < 1 ? 0 : D.x - 3) : D.x < 5 ? -2 : D.x < 30 ? 20 : 44, cz = D.z > -60 ? -57 : -65.5;
        FR('switch', D.x + 0.8, D.z + inZ * 0.14, 1.3, inZ > 0 ? PI : 0, { floorY: L1, lightAt: [cx, L1 + 2.75, cz], name, dist: 9, pow: 5 });
      }
      FR('switch', -29.9, NZ(21) - 0.14, 1.3, 0, { floorY: L1, lightAt: [-31, L1 + 2.75, -65.5], name: 'the lounge', dist: 14, pow: 7 });
    }
  }
  // a spot on every record of one list (built at map build; static after that)
  function SPT(id, def) { const list = recs(id); A.registerSpot({ map: 'stadium', radius: 1.3, ...def, id: 'stadium.' + id, where: () => list.map(r => ({ x: r.x, z: r.z, y: r.y, yaw: r.yaw || 0, floorY: r.fy || 0, rec: r })) }); }
  // stand at it (the pose holds you there, facing it), get up where you were
  const standAt = (c, opt = {}) => { const r = c.rec; return c.pose('stand', { at: { x: r.x, z: r.z, y: r.y, yaw: r.yaw || 0, floorY: r.fy || 0 }, back: r.back ?? 0.45, stand: here(c), ...opt }); };

  // ---------------------------------------------------------------- the toilets: urinals, hand dryers, mirrors
  SPT('urinal', {
    radius: 1.1, bias: -0.1 /* [mob] */, label: 'Use the urinal', sub: c => c.G.phase === 'outbreak' ? 'quick — and keep an eye on the door' : 'while the queue\'s at the kiosks',
    canUse: (G, P, c) => c.state.busy ? false : female() ? 'Not designed for me. The stalls are over there.' : true,
    use(c) {
      const S = c.S, st = c.state; st.busy = true; let t = 0;
      standAt(c, { back: 0.36, leaveLabel: 'Done', sub: '', update(dt, h) { if (h.phase === 'on' && (t += dt) > 4.2) c.leave(); }, onLeave() {
        st.busy = false; c.hands(0, null);
        c.later(() => { c.hands(1, { x: c.rec.x, y: 1.35, z: c.rec.z }, { inT: 0.25, hold: 0.15, out: 0.25, curl: 0.6 }); }, 0.25);
        c.later(() => { c.sound('act/flush', c.at, { n: 2, gain: 0.3, rate: 1.3, ref: 2 }); c.noise(c.at, 6); }, 0.45);
      } });
      for (const sd of [1, -1]) c.hands(sd, hipsOf(S, sd, 0.22, -0.02), { inT: 0.4, hold: Infinity, curl: 0.6 });
      if (c.G.phase === 'outbreak' && Math.random() < 0.5) c.later(() => c.think(pick(['The end of the world, and I still had to go.', 'Hurry up. Hurry UP.']), 2.4), 1.2);
    },
  });
  SPT('dryer', {
    radius: 1.2, label: 'Dry your hands', sub: c => powered() ? 'the hand dryer' : 'no power — wipe them on your trousers',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const r = c.rec, st = c.state, S = c.S;
      if (!powered()) { for (const sd of [1, -1]) c.hands(sd, hipsOf(S, sd, 0.05, 0.05), { inT: 0.3, hold: 0.8, out: 0.3, curl: 0.2 }); c.later(() => c.think('Trousers it is.', 2), 0.6); return; }
      st.busy = true; let t = 0;
      standAt(c, { back: 0.5, leaveLabel: 'Step away', sub: '', update(dt, h) { if (h.phase === 'on' && (t += dt) > 3.4) c.leave(); },
        onLeave() { st.busy = false; c.hands(0, null); if (st.snd) st.snd.stop(0.25); st.snd = null; } });
      for (const sd of [1, -1]) c.hands(sd, out => { const k = performance.now() / 1000 * 9 + sd; out.set(r.p.x, r.p.y - 0.16 + Math.sin(k) * 0.02, r.p.z); axes(r.yaw); out.addScaledVector(fwV, -0.05).addScaledVector(lfV, sd * (0.05 + Math.cos(k) * 0.025)); return true; }, { inT: 0.35, hold: Infinity, curl: 0.3 });
      c.later(() => { if (st.busy) st.snd = c.sound('act/sd_shower', r.p, { gain: 0.32, rate: 0.62, ref: 2, loop: true }); c.noise(r.p, 6); }, 0.35);
    },
  });
  // [mob] the wash basins under the mirrors (decor sinks, not ours): their tap only wins when you point right at it
  let sinksMarked = null;
  function markSinks() {
    const W = A.world; if (!W || sinksMarked === W) return; sinksMarked = W;
    const M = recs('mirror'); for (const f of W.furn || []) if ((f.kind === 'sink' || f.kind === 'basin') && M.some(m => Math.hypot(m.x - f.x, m.z - f.z) < 1.8)) f.actBias = Math.max(f.actBias || 0, 0.1);
  }
  SPT('mirror', {
    radius: 1.2, bias: () => { markSinks(); return -0.09; } /* [mob] */, label: 'Look in the mirror', sub: '',
    use(c) {
      const P = c.P, G = c.G, hp = P.hp / (P.maxHp || 100);
      standAt(c, { back: 0.55, leaveLabel: 'Step away' });
      c.later(() => c.hands(1, mouthOf(c.S), { inT: 0.4, hold: 0.9, out: 0.4, curl: 0.4 }), 0.3);
      const t = KIT.on === 'home' ? 'Number nine. Looks good on me, honestly.' : KIT.on === 'away' ? 'Yellow. I look like a traffic cone.'
        : hp < 0.4 ? 'I look like one of THEM. Pale, blood everywhere. Keep going.' : G.phase === 'outbreak' ? 'Still me. Tired, scared, filthy — still me.' : pick(['Hair: fine. Face: fine. Cup final face: ready.', 'Looking good. Ben said I\'d never get a ticket.']);
      c.later(() => c.think(t, 3), 0.6);
      c.later(() => { if (c.posed() === 'stand') c.leave(); }, 3.4);
    },
  });

  // ---------------------------------------------------------------- the kiosks: coffee, pies, the drinks on the counter
  SPT('coffee', {
    radius: 1.3, bias: -0.04 /* [mob] */, label: 'Make a coffee', sub: c => powered() ? 'from the machine — strong and hot' : 'no power',
    canUse: (G, P, c) => c.state.busy ? false : powered() ? true : 'Dead. No power to the machine.',
    use(c) {
      const r = c.rec, st = c.state; st.busy = true;
      c.pose('lean', { at: { x: r.x, z: r.z, y: r.y, yaw: r.yaw, floorY: 0 }, back: 0.6, bend: 0.18, stand: here(c), leaveLabel: 'Step back', onLeave() { st.busy = false; } });
      c.hands(1, { x: r.m.x, y: r.m.y + 0.3, z: r.m.z }, { inT: 0.35, hold: 0.25, out: 0.3, curl: 0.6 });
      c.later(() => { c.SND.mech && c.SND.mech('switch', r.m); c.sound('act/m_hiss', r.m, { n: 3, gain: 0.35, rate: 0.8, ref: 1.5 }); }, 0.4);
      c.later(() => c.sound('act/d_pour', r.m, { gain: 0.3, rate: 1.6, ref: 1.2 }), 1.2);
      c.later(() => c.hands(-1, { x: r.m.x, y: r.m.y + 0.05, z: r.m.z }, { inT: 0.3, hold: 0.3, out: 0.01, curl: 0.95 }), 2.4);
      c.later(() => c.hands(-1, mouthOf(c.S), { inT: 0.4, hold: 1.2, out: 0.4, curl: 0.95 }), 2.95);
      c.later(() => { if (c.SND.drink) c.SND.drink(); feed(c, 0, 10, 25); c.buff('sd_coffee', 90, { label: 'Coffee', icon: '☕', stamina: 2 }); c.think(pick(['Stadium coffee. Tastes like the cup.', 'Hot. Bitter. Exactly what I needed.']), 2.6); }, 3.5);
      c.later(() => { if (c.posed() === 'lean') c.leave(); st.busy = false; }, 4.6);
    },
  });
  SPT('pie', {
    radius: 1.3, bias: -0.08 /* [mob] (beats the menu board over it) */, label: c => (c.state.n || 0) >= 2 ? 'The pie warmer' : powered() ? 'Take a hot pie' : 'Take a pie from the warmer', sub: c => (c.state.n || 0) >= 2 ? 'empty' : powered() ? 'steak and ale, molten in the middle' : 'stone cold now — still food',
    canUse: (G, P, c) => (c.state.n || 0) >= 2 ? 'Empty. Just crumbs and a grease stain.' : true,
    use(c) {
      const r = c.rec, st = c.state; st.n = (st.n || 0) + 1;
      c.face(r.x, r.z); c.hands(1, r.p, { inT: 0.35, hold: 0.2, out: 0.01, curl: 0.95 });
      c.later(() => c.sound('act/mp_lid', r.p, { n: 2, gain: 0.25, rate: 1.3, ref: 1.2 }), 0.3);
      c.later(() => { c.anim('Consume', { up: true }); c.hands(1, null); }, 0.65);
      c.later(() => { if (c.SND.eat) c.SND.eat(); feed(c, 20, -3); c.think(powered() ? 'Ow. OW. Hot. Worth it.' : 'Cold pie. Gravy like glue. Food is food.', 2.6); }, 1.2);
    },
  });
  SPT('cup', {
    radius: 1.3, label: c => c.state.done ? 'Paper cups' : c.rec.bar ? 'Drink a poured pint' : 'Drink a cup of cola', sub: c => c.state.done ? 'all empty' : calmNow() ? 'poured for the half-time rush' : 'flat — and nobody\'s coming back for it',
    canUse: (G, P, c) => c.state.done ? 'Empty. Every one.' : true,
    use(c) {
      const r = c.rec, st = c.state; st.done = true;
      c.face(r.x, r.z); c.hands(1, r.p, { inT: 0.35, hold: 0.15, out: 0.01, curl: 0.9 });
      c.later(() => c.hands(1, mouthOf(c.S), { inT: 0.4, hold: 1.0, out: 0.4, curl: 0.9 }), 0.5);
      c.later(() => { if (c.SND.drink) c.SND.drink(); feed(c, 2, 14); if (r.bar) c.buff('sd_pint', 60, { label: 'Half a pint', icon: '🍺', strength: 1.03 }); c.think(r.bar ? 'Lukewarm lager. The taste of every away day ever.' : 'Flat cola. Sweet. Good.', 2.4); }, 1.1);
    },
  });
  // the lounge's beer pumps: lean over, pull the handle down, a proper pint
  SPT('pump', {
    radius: 1.3, label: 'Pull a pint', sub: c => calmNow() ? 'nobody\'s behind the bar — it\'s the cup final' : 'the hospitality lounge\'s finest',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const r = c.rec, st = c.state, S = c.S; st.busy = true; let t = 0;
      c.pose('lean', { at: { x: r.x, z: r.z, y: r.y, yaw: r.yaw, floorY: r.fy }, back: 0.45, bend: 0.22, stand: here(c), leaveLabel: 'Step back', onLeave() { st.busy = false; c.hands(0, null); },
        update(dt, h) { if (h.phase === 'on') t += dt; } });
      c.hands(1, out => { const k = clamp((t - 0.2) / 1.4, 0, 1), d = Math.sin(k * Math.PI); out.set(r.h.x, r.h.y - 0.05 - d * 0.12, r.h.z); axes(r.yaw); out.addScaledVector(fwV, -0.04 - d * 0.16); return true; }, { inT: 0.35, hold: 1.8, out: 0.3, curl: 0.85 });
      c.hands(-1, { x: r.h.x + 0.1, y: L1 + 1.12, z: r.h.z + 0.25 }, { inT: 0.4, hold: 1.8, out: 0.01, curl: 0.9 });
      c.later(() => c.sound('act/d_pour', r.h, { gain: 0.38, rate: 1.25, ref: 1.5 }), 0.5);
      c.later(() => c.hands(-1, mouthOf(S), { inT: 0.45, hold: 1.4, out: 0.45, curl: 0.9 }), 2.3);
      c.later(() => { if (c.SND.drink) c.SND.drink(); feed(c, 3, 16); c.buff('sd_pint', 90, { label: 'A pint inside you', icon: '🍺', strength: 1.05 }); c.think(pick(['Perfect head on it. Wasted on a night like this.', 'Cheers, Harbor City.']), 2.6); }, 2.9);
      c.later(() => { if (c.posed() === 'lean') c.leave(); st.busy = false; }, 4.2);
    },
  });
  // the executive boxes' wine (three glasses a bottle)
  SPT('wine', {
    radius: 1.3, label: c => (c.state.n || 0) >= 3 ? 'The wine bottle' : 'Pour a glass of wine', sub: c => (c.state.n || 0) >= 3 ? 'empty' : 'the directors\' red',
    canUse: (G, P, c) => (c.state.n || 0) >= 3 ? 'Empty.' : c.state.busy ? false : true,
    use(c) {
      const r = c.rec, st = c.state; st.busy = true; st.n = (st.n || 0) + 1;
      c.face(r.bottle.x, r.bottle.z);
      c.hands(1, r.bottle, { inT: 0.35, hold: 0.3, out: 0.01, curl: 0.9 });
      c.later(() => c.hands(1, { x: r.glass.x + 0.05, y: r.glass.y + 0.18, z: r.glass.z }, { inT: 0.35, hold: 0.9, out: 0.35, curl: 0.9 }), 0.55);
      c.later(() => c.sound('act/d_pour', r.glass, { gain: 0.22, rate: 1.5, ref: 1 }), 1.0);
      c.later(() => c.hands(-1, r.glass, { inT: 0.3, hold: 0.2, out: 0.01, curl: 0.9 }), 1.9);
      c.later(() => c.hands(-1, mouthOf(c.S), { inT: 0.4, hold: 1.0, out: 0.4, curl: 0.9 }), 2.35);
      c.later(() => { if (c.SND.drink) c.SND.drink(); feed(c, 1, 8); c.buff('sd_wine', 60, { label: 'A glass of red', icon: '🍷', strength: 1.03 }); c.think(pick(['Fancy. The directors\' box gets the good stuff.', 'Tastes like a cup final win. Or vinegar.']), 2.6); st.busy = false; }, 2.9);
    },
  });

  // ---------------------------------------------------------------- the press box, the dressing rooms, physio, the officials, the grounds store
  const COMM = {
    calm: s => [`And it's ${s} here at Harbor City — what a night for it!`, 'Okafor, on the half-turn... and the whole stand\'s on its feet!', 'You can feel it up here: this crowd wants the cup.'],
    ob: () => ['Is this thing on? If anyone\'s listening: the Main Stand. Survivors.', 'Live from Harbor City: the pitch is empty, the lights are out, and the dead are in the stands.', 'This is not a drill. Stay away from the stadium.'],
  };
  SPT('commentary', {
    radius: 1.2, label: 'Put on the headset and commentate', sub: c => calmNow() ? 'live on HCTV Sport' : 'is anyone still on the other end?',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const S = c.S, r = c.rec, st = c.state; st.busy = true;
      standAt(c, { back: 0.4, leaveLabel: 'Take it off', onLeave() { st.busy = false; c.hands(0, null); } });
      c.hands(1, r.hs, { inT: 0.35, hold: 0.15, out: 0.01, curl: 0.9 });
      c.later(() => { for (const sd of [1, -1]) c.hands(sd, out => { if (!S.B.Head) return false; S.B.Head.getWorldPosition(out); axes(S.yaw); out.addScaledVector(lfV, sd * -0.11); out.y += 0.03; return true; }, { inT: 0.35, hold: 2.6, out: 0.4, curl: 0.6 }); }, 0.5);
      c.later(() => { c.SND.mech && c.SND.mech('switch', r.hs); const score = SD && SD.score ? SD.score.join('–') : '0–0'; c.toast('🎙 "' + pick(calmNow() ? COMM.calm(score) : COMM.ob()) + '"', 'grey'); if (crowdOn()) roar(0.18, 2); else c.noise(c.at, 6); }, 1.0);
      c.later(() => { if (c.posed() === 'stand') c.leave(); st.busy = false; }, 3.6);
    },
  });
  SPT('tactics', {
    radius: 1.3, label: 'Draw on the tactics board', sub: c => c.rec.x < 0 ? 'the gaffer\'s plan for tonight' : 'Ironbridge\'s plan — improve it',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const r = c.rec, st = c.state; st.busy = true; let t = 0;
      standAt(c, { back: 0.5, leaveLabel: 'Step back', update(dt, h) { if (h.phase === 'on') { t += dt; if ((st.sq = (st.sq || 0) - dt) <= 0) { st.sq = 0.35 + Math.random() * 0.3; c.sound('act/m_scrape', P3(r.b.x, 1.5, r.b.z), { n: 6, gain: 0.08, rate: 2.4, ref: 1 }); } if (t > 3.6) c.leave(); } },
        onLeave() { st.busy = false; c.hands(1, null); } });
      c.hands(1, out => { const k = t * 1.0; out.set(r.b.x - 0.5 + (k * 0.35) % 1.0, 1.5 + Math.sin(k * 6.3) * 0.12 + Math.cos(k * 2.1) * 0.1, r.b.z); axes(r.yaw); out.addScaledVector(fwV, -0.02); return true; }, { inT: 0.4, hold: Infinity, curl: 0.85 });
      c.later(() => c.think(r.x < 0 ? pick(['Arrows everywhere. Get it to Okafor, basically.', 'I\'ve drawn a big arrow: RUN AWAY. Best tactic tonight.']) : 'A little moustache on their centre-forward. Much better.', 3), 1.6);
    },
  });
  SPT('bottles', {
    radius: 1.2, bias: -0.04 /* [mob] */, label: c => (c.state.n || 0) >= 2 ? 'Water bottles' : 'Take a water bottle', sub: c => (c.state.n || 0) >= 2 ? 'the rest are empty' : 'the players\' — they won\'t mind',
    canUse: (G, P, c) => (c.state.n || 0) >= 2 ? 'The rest are empty.' : true,
    use(c) { const r = c.rec; c.state.n = (c.state.n || 0) + 1; c.face(r.x, r.z); c.hands(1, r.p, { inT: 0.35, hold: 0.2, out: 0.3, curl: 0.95 }); c.later(() => { c.sound('r/rummage', r.p, { n: 8, gain: 0.25, ref: 1.2 }); c.addItem('water', 1); }, 0.45); },
  });
  SPT('ice', {
    radius: 1.0, bias: 0.06 /* [mob] was 1.4: it out-ranked everything in the physio room */, los: false, label: 'Get in the ice bath', sub: c => c.G.phase === 'outbreak' ? 'the ice has melted. It\'s still freezing.' : 'what the players do after the match',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const r = c.rec, st = c.state; st.busy = true;
      c.pose('sit', { at: { x: r.x, z: r.z, y: 0.42, yaw: r.yaw, floorY: 0 }, stand: here(c), slump: 0.16, spread: 0.1,
        sub: c.touch ? 'move the stick to get out' : 'W A S D to get out',
        update(dt, h) { if (h.phase === 'on') { c.G.stam = Math.min(100, (c.G.stam || 0) + dt * 8); if (!st.said) { st.said = true; c.think(pick(['COLD. COLD COLD COLD.', 'Every muscle says no. Every muscle feels better.']), 2.6); c.buff('sd_ice', 90, { label: 'Ice bath', icon: '🧊', heal: 0.25, stamina: 2 }); } } },
        onLeave() { st.busy = false; st.said = false; c.sound('act/j_slosh', c.at, { gain: 0.45, ref: 1.5 }); } });
      c.later(() => { c.sound('act/j_splash', c.at, { n: 2, gain: 0.35, rate: 1.3, ref: 1.5 }); c.sound(female() ? 'r/v_gasp_f' : 'r/v_hurt_m', null, { n: female() ? 6 : 51, gain: 0.35 }); c.noise(c.at, 5); }, 0.55);
    },
  });
  SPT('whistle', {
    radius: 1.3, bias: -0.04 /* [mob] */, label: 'Blow the referee\'s whistle', sub: c => crowdOn() ? 'the spare one on his desk' : 'loud. Very loud.',
    use(c) {
      const r = c.rec, S = c.S;
      c.face(r.p.x, r.p.z); c.hands(1, r.p, { inT: 0.35, hold: 0.15, out: 0.01, curl: 0.95 });
      c.later(() => c.hands(1, mouthOf(S), { inT: 0.3, hold: 1.4, out: 0.35, curl: 0.95 }), 0.5);
      c.later(() => { c.sound('act/sd_whistle', c.pos(0.6), { gain: 0.8, ref: 6 }); c.noise(c.at, crowdOn() ? 10 : 35); c.think(crowdOn() ? 'FOUL, ref! Oh — that\'s me. I\'m the ref.' : 'Every one of them heard that.', 2.6); }, 0.85);
    },
  });
  SPT('mower', {
    radius: 1.5, label: c => c.state.on ? 'Switch off the mower' : 'Start the ride-on mower', sub: c => c.state.on ? '' : c.G.phase === 'outbreak' ? 'loud — every dead thing for miles will hear it' : 'the groundsman\'s pride and joy',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const r = c.rec, st = c.state, S = c.S; st.busy = true;
      c.pose('sit', { at: { x: r.x, z: r.z, y: 0.98, yaw: r.yaw, floorY: 0 }, stand: here(c), slump: 0.05, spread: 0.16, hands: 'free', leaveLabel: 'Switch off and get off',
        update(dt, h) { if (h.phase === 'on' && st.on && (st.nT = (st.nT || 0) - dt) <= 0) { st.nT = 2.5; c.noise(c.at, 26); } },
        onLeave() { st.busy = false; st.on = false; c.hands(0, null); if (st.snd) st.snd.stop(0.6); st.snd = null; } });
      for (const sd of [1, -1]) c.hands(sd, out => { axes(r.yaw); out.set(r.x, 1.4, r.z).addScaledVector(fwV, 0.38).addScaledVector(lfV, -sd * 0.16); return true; }, { inT: 0.6, hold: Infinity, curl: 0.9 });
      c.later(() => { if (!st.busy) return; st.on = true; c.sound('r/keys', c.at, { n: 7, gain: 0.3 }); st.snd = c.sound('act/mp_mower', c.at, { loop: true, gain: 0.55, ref: 4 }); c.think(c.G.phase === 'outbreak' ? 'That\'s LOUD. Brilliant. Terrible. Brilliant.' : 'Vroom. I\'m not even allowed near the pitch in this.', 2.6); }, 1.0);
    },
  });
  SPT('sack', {
    radius: 1.3, label: 'Heave a sack of grass seed', sub: '25 kilos of it',
    use(c) {
      c.face(c.rec.p.x, c.rec.p.z); c.anim('PickUp_Table', { fade: 0.15 });
      c.later(() => c.sound('r/rummage', c.rec.p, { n: 12, gain: 0.35, ref: 1.5 }), 0.5);
      c.later(() => { c.sound('r/bodyfall', c.rec.p, { n: 12, gain: 0.22, rate: 0.85, ref: 1.5 }); feed(c, 0, 0, -6); c.think('Heavy. What did they need this much grass for?', 2.4); }, 1.4);
    },
  });
  const BRK = ['CONCOURSE LIGHTING', 'CAR PARK', 'PA AMPLIFIERS', 'BIG SCREEN — BACKUP'];
  SPT('breaker', {
    radius: 1.2, label: c => 'Flip the breaker — ' + BRK[c.rec.k].toLowerCase(), sub: c => c.state.off ? 'it\'s off' : 'it\'s on',
    use(c) {
      const r = c.rec, st = c.state;
      c.face(r.p.x, r.p.z); c.hands(1, r.p, { inT: 0.3, hold: 0.25, out: 0.3, curl: 0.7 });
      c.later(() => { c.SND.mech && c.SND.mech('switch', r.p); c.sound('r/metal_hit', r.p, { n: 5, gain: 0.1, rate: 1.8, ref: 1 }); st.off = !st.off; c.think(!powered() ? 'Clunk. Nothing changes — there\'s no mains to switch.' : st.off ? 'Click. Somewhere, something just went off.' : 'Back on.', 2.2); }, 0.3);
    },
    reset(I) { I.state.off = false; },
  });
  SPT('dish', {
    radius: 1.3, label: c => c.state.on ? 'Stop the dishwasher' : 'Run the dishwasher', sub: c => c.state.on ? '' : 'the catering kitchen\'s',
    canUse: (G, P, c) => !powered() && !c.state.on ? 'No power.' : true,
    use(c) {
      const r = c.rec, st = c.state;
      c.face(r.p.x, r.p.z); c.hands(1, r.p, { inT: 0.3, hold: 0.25, out: 0.3, curl: 0.6 });
      c.later(() => {
        c.SND.mech && c.SND.mech('switch', r.p);
        if (st.on) { st.on = false; if (st.snd) st.snd.stop(0.5); st.snd = null; return; }
        st.on = true; st.snd = c.sound('act/p_washer', r.p, { gain: 0.55, rate: 1.15, ref: 2.5 }); c.noise(r.p, 10);
        c.later(() => { st.on = false; st.snd = null; }, 18);
      }, 0.3);
    },
    reset(I) { if (I.state.snd) I.state.snd.stop(0.1); I.state.on = false; },
  });

  // ---------------------------------------------------------------- the control room's CCTV monitors and the fourth official's screen
  // (their own spot: the monitors stand on deep desks, and a screen you switch on shows the ground's cameras — one shared
  // canvas, redrawn four times a second only while one's on and you're near it)
  const CC = { cv: null, tex: null, mat: null, on: new Set(), t: 0, acc: 0 };
  const CAMS = ['GATE A', 'GATE C', 'SOUTH CONC.', 'EAST END', 'WEST END', 'TUNNEL', 'PLAZA', 'CAR PARK', 'PITCH N', 'PITCH S', 'REPLAY'];
  function ccDraw() {
    if (!CC.cv) { CC.cv = document.createElement('canvas'); CC.cv.width = 128; CC.cv.height = 80; CC.tex = new THREE.CanvasTexture(CC.cv); CC.tex.colorSpace = THREE.SRGBColorSpace; CC.mat = new THREE.MeshBasicMaterial({ map: CC.tex, toneMapped: false }); }
    const g = CC.cv.getContext('2d'), w = 128, h = 80, t = CC.t, cam = Math.floor(t / 4) % CAMS.length;
    g.fillStyle = '#1c2220'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 6; i++) { const y = 30 + i * 8; g.fillStyle = `rgba(150,170,160,${0.08 + i * 0.03})`; g.fillRect(0, y, w, 4); }
    g.fillStyle = 'rgba(200,220,210,.35)'; for (let i = 0; i < 5; i++) g.fillRect((i * 29 + t * (cam % 3) * 3) % w, 34 + (i * 7) % 30, 3, 8);   // figures moving through
    for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2, 1); }
    g.fillStyle = 'rgba(0,0,0,.25)'; for (let y = 0; y < h; y += 2) g.fillRect(0, y, w, 1);
    g.fillStyle = '#e8f0e0'; g.font = 'bold 9px monospace'; g.fillText('CAM ' + String(cam + 1).padStart(2, '0') + ' ' + CAMS[cam], 4, 10);
    const hh = A.G ? A.G.hour || 0 : 0; g.fillText(`${String(Math.floor(hh)).padStart(2, '0')}:${String(Math.floor((hh % 1) * 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`, 4, h - 4);
    if (Math.floor(t * 2) % 2) { g.fillStyle = '#e02020'; g.beginPath(); g.arc(w - 8, 7, 3, 0, 7); g.fill(); }
    CC.tex.needsUpdate = true;
  }
  SPT('cctv', {
    radius: 1.5, los: false, label: c => c.state.on ? 'Switch off the monitor' : c.rec.fourth ? 'Switch on the fourth official\'s monitor' : 'Switch on the CCTV monitor', sub: c => c.state.on ? 'cycling through the ground\'s cameras' : powered() ? 'the ground\'s cameras' : 'no power',
    canUse: (G, P, c) => !powered() && !c.state.on ? 'Dead. No power.' : true,
    use(c) {
      const r = c.rec, st = c.state; c.face(r.s.x, r.s.z);
      const btn = { x: r.s.x + 0.2, y: r.s.y - 0.17, z: r.s.z + 0.02 };
      c.hands(1, btn, { inT: 0.3, hold: 0.2, out: 0.3, curl: 0.6 });
      c.later(() => {
        c.SND.mech && c.SND.mech('switch', btn);
        if (!CC.cv) ccDraw();
        if (!st.scr) { st.scr = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.31), CC.mat); st.scr.position.copy(r.s); c.scene.add(st.scr); }
        st.on = !st.on; st.scr.visible = st.on; if (st.on) CC.on.add(st); else CC.on.delete(st); st.pos = r.s;
        if (st.on && !CC.said) { CC.said = true; c.think(calmNow() ? 'Every gate, every concourse. Nobody\'s looking at these.' : 'Shapes in every concourse. They\'re everywhere.', 2.8); }
      }, 0.3);
    },
    reset(I) { if (I.state.scr) I.state.scr.visible = false; I.state.on = false; CC.on.delete(I.state); },
  });
  A.tick(dt => {
    if (!CC.on.size || !A.P || !ON()) return true;
    CC.t += dt; CC.acc += dt;
    if (CC.acc < 0.25) return true; CC.acc = 0;
    const S = A.P.s; for (const st of CC.on) if (Math.hypot(st.pos.x - S.pos.x, st.pos.z - S.pos.z) < 14) { ccDraw(); break; }
    return true;
  });

  // ---------------------------------------------------------------- the gym in the kit room: curls, the heavy bag
  SPT('curls', {
    radius: 1.3, label: 'Do some dumbbell curls', sub: c => (c.state.reps || 0) ? `${c.state.reps} reps so far` : 'tap E for each rep',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const r = c.rec, st = c.state, S = c.S; st.busy = true; st.rep = 0; st.repT = 0; st.n = 0;
      const h = standAt(c, { back: 0.15, leaveLabel: 'Rack them',
        prompt: hh => hh.phase !== 'on' ? null : ({ label: 'Curl!', sub: `${st.n} rep${st.n === 1 ? '' : 's'} · ${c.touch ? 'move' : 'WASD'} to rack them`, go: () => { if (st.repT <= 0) { st.repT = 0.75; st.n++; st.reps = (st.reps || 0) + 1; if (st.n === 10) { c.buff('sd_pump', 150, { label: 'Pumped', icon: '💪', strength: 1.1 }); c.think('Ten. Arms like jelly. Strong jelly.', 2.4); } if (st.n % 4 === 0) c.sound(female() ? 'r/v_hurt_f' : 'r/v_pant', c.pos(), { n: female() ? 7 : 11, gain: 0.25, ref: 2 }); } } }),
        update(dt, hh) {
          st.repT = Math.max(0, st.repT - dt);
          const k = st.repT > 0 ? Math.sin((1 - st.repT / 0.75) * Math.PI) : 0, on = hh.phase === 'on';
          GYM.bells.forEach((g, i) => { const B = S.B[i ? 'LeftHand' : 'RightHand']; if (!B || !on) { g.visible = false; return; } B.getWorldPosition(g.position); g.rotation.set(0, S.yaw, 0); g.visible = true; });
          st.k = k;
        },
        onLeave() { st.busy = false; c.hands(0, null); GYM.bells.forEach(g => (g.visible = false)); c.sound('r/metal_hit', r.p, { n: 5, gain: 0.22, rate: 1.3, ref: 1.5 }); } });
      if (!h) { st.busy = false; return; }
      c.anim('PickUp_Table', { fade: 0.15 });
      c.later(() => c.sound('r/metal_hit', r.p, { n: 5, gain: 0.2, rate: 1.4, ref: 1.5 }), 0.5);
      for (const sd of [1, -1]) c.later(() => c.hands(sd, out => { const B = S.B.Hips; if (!B) return false; B.getWorldPosition(out); axes(S.yaw); const k = st.k || 0; out.addScaledVector(fwV, 0.12 + k * 0.2).addScaledVector(lfV, -sd * 0.2); out.y += 0.02 + k * 0.42; return true; }, { inT: 0.4, hold: Infinity, curl: 1 }), 0.9);
    },
  });
  SPT('heavybag', {
    radius: 1.5, label: 'Hit the heavy bag', sub: 'jab, cross — tap E for each punch',
    use(c) {
      const r = c.rec, S = c.S, st = c.state; let side = 0;
      const yaw = Math.atan2(r.x - S.pos.x, r.z - S.pos.z);
      c.pose('stand', { at: { x: r.x, z: r.z, y: 1.35, yaw, floorY: 0 }, back: 0.62, stand: here(c), leaveLabel: 'Done', enter: 0.3,
        prompt: hh => hh.phase !== 'on' ? null : ({ label: side ? 'Cross!' : 'Jab!', sub: c.touch ? 'or move to stop' : 'or WASD to stop', go: () => {
          if (now() - (st.t || 0) < 0.38) return; st.t = now();
          c.anim(side ? 'Punch_Cross' : 'Punch_Jab', { up: true }); side ^= 1;
          c.later(() => { const p = P3(r.x, 1.35, r.z); c.sound('r/hit_punch', p, { n: 24, gain: 0.4, rate: 0.85, ref: 2 }); c.noise(p, 5); axes(yaw); GYM.vx += fwV.x * 0.7; GYM.vz += fwV.z * 0.7; st.hits = (st.hits || 0) + 1; if (st.hits === 12) { c.buff('sd_box', 120, { label: 'Warmed up', icon: '🥊', strength: 1.08 }); c.think('Twelve clean ones. Come on then, dead lot.', 2.4); } }, 0.2);
        } }) });
    },
  });

  // ---------------------------------------------------------------- the turnstiles: push the arm round, click-clack, through
  const gateShut = r => { const W = A.world; for (const it of (W && W.chaos) || []) if (Math.abs(it.x - r.gate[0]) < 0.6 && Math.abs(it.z - r.gate[1]) < 0.6) return !!it.shown; return false; };
  SPT('turn', {
    radius: 1.6, los: false, label: 'Go through the turnstile', sub: c => calmNow() ? 'push the arm round' : 'push the arm round — it still turns',
    canUse: (G, P, c) => c.state.busy ? false : gateShut(c.rec) ? 'The steel shutter\'s down over the turnstiles. Police orders.' : true,
    use(c) {
      const r = c.rec, st = c.state, S = c.S;
      const dIn = Math.hypot(S.pos.x - r.inn.x, S.pos.z - r.inn.z), dOut = Math.hypot(S.pos.x - r.out.x, S.pos.z - r.out.z);
      const from = dIn < dOut ? r.inn : r.out, to = dIn < dOut ? r.out : r.inn;
      st.busy = true; c.face(to.x, to.z);
      c.hands(1, r.arm, { inT: 0.3, hold: 0.7, out: 0.35, curl: 0.5 });
      c.anim('Push', { up: true });
      c.later(() => { c.SND.mech && c.SND.mech('bolt', r.arm); c.sound('r/metal_hit', r.arm, { n: 5, gain: 0.16, rate: 1.9, ref: 1.5 }); }, 0.3);
      let t = 0; const x0 = S.pos.x, z0 = S.pos.z;
      c.tick(dt => { t += dt; const k = ease(clamp((t - 0.25) / 1.0, 0, 1)); const Pl = A.P; if (!Pl || !Pl.alive) { st.busy = false; return false; }
        const wx = from.x + (to.x - from.x) * k, wz = from.z + (to.z - from.z) * k, e = clamp(t / 0.25, 0, 1);
        Pl.s.pos.x = x0 + (wx - x0) * e; Pl.s.pos.z = z0 + (wz - z0) * e; Pl.s.vel && Pl.s.vel.set(0, Pl.s.vel.y || 0, 0);
        if (t >= 1.3) { st.busy = false; c.sound('r/metal_hit', r.arm, { n: 5, gain: 0.1, rate: 2.2, ref: 1.2 }); return false; } return true; });
    },
    reset(I) { I.state.busy = false; },
  });

  // ---------------------------------------------------------------- the pitch: corners, crossbars, nets, TV cameras, the dugouts, the tunnel sign
  SPT('corner', {
    radius: 1.6, los: false, label: 'Take a corner', sub: c => c.touch ? 'aim with the camera: the box, the far post' : 'point where you want it — the box, the far post',
    canUse: (G, P, c) => KA || BALL.carry || PEN.on ? false : pitchBusy() ? 'Not now — there\'s a cup final on.' : true,
    use(c) {
      const r = c.rec, bx = r.s * (PX - 0.55), bz = r.sz * (PZ - 0.55);
      c.hands(-1, { x: r.x, y: 1.3, z: r.z }, { inT: 0.3, hold: 0.25, out: 0.3, curl: 0.8 });   // (a hand on the flag)
      c.sound('r/rummage', c.at, { n: 6, gain: 0.15, rate: 1.6, ref: 1.2 });
      setBallAt(bx, bz);
      c.later(() => { if (!KA && !BALL.carry) kickBall(c); }, 0.45);
    },
  });
  SPT('bar', {
    radius: 3.7, los: false, label: 'Hang from the crossbar', sub: c => c.touch ? 'then tap USE to pull up' : 'then tap E to pull up',
    canUse: (G, P, c) => PEN.on && PEN.side === c.rec.s ? 'Not with the keeper there.' : pitchBusy() ? 'Not now — there\'s a cup final on.' : c.state.busy ? false : Math.abs(c.S.pos.z) > 3.4 || c.rec.s * (c.S.pos.x - c.rec.s * PX) > 0.3 ? false : true,
    use(c) {
      const r = c.rec, S = c.S, st = c.state; st.busy = true; st.lift = 0;
      const yaw = r.s > 0 ? Math.PI / 2 : -Math.PI / 2, zc = clamp(S.pos.z, -3.0, 3.0), gx = r.s * PX; axes(yaw);
      const bar = [V(gx, BAR, zc).addScaledVector(lfV, 0.28), V(gx, BAR, zc).addScaledVector(lfV, -0.28)];
      const h = c.pose('hang', { at: { x: gx - r.s * 0.05, z: zc, y: BAR, yaw, floorY: 0 }, pivot: { x: gx - r.s * 0.2, z: zc }, stand: here(c), bar, liftH: 0.5, hangY: 0.25, enter: 0.5,
        prompt: hh => hh.phase !== 'on' ? null : ({ label: 'Pull up!', sub: c.touch ? 'tap USE · move to drop' : 'tap E · WASD to drop', go: () => { st.lift = Math.min(1, st.lift + 0.4); if (st.lift >= 1 && !st.up) { st.up = true; c.think('Chin over the bar! Okafor does this when he scores.', 2.4); } } }),
        update(dt, hh) { st.lift = Math.max(0, st.lift - dt * 0.55); hh.lift = ease(st.lift); },
        onLeave() { st.busy = false; st.up = false; c.sound('r/bodyfall', c.pos(-2), { n: 12, gain: 0.15, rate: 1.4, ref: 1.5 }); } });
      if (!h) { st.busy = false; return; }
      { const B = S.B, a = V(), b2 = V(), c2 = V(); if (B.RightArm && B.RightForeArm && B.RightHand) { B.RightArm.getWorldPosition(a); B.RightForeArm.getWorldPosition(b2); B.RightHand.getWorldPosition(c2); const armL = a.distanceTo(b2) + b2.distanceTo(c2) + 0.06, sh = a.y - (S.gy || 0); h.opt.hangY = clamp(BAR - 0.02 - sh - armL, 0.05, 0.7); } }
      c.later(() => c.sound('r/metal_hit', bar[0], { n: 5, gain: 0.25, rate: 1.3, ref: 2 }), 0.4);
    },
    reset(I) { I.state.busy = false; },
  });
  SPT('net', {
    radius: 2.6, los: false, label: 'Shake the net', sub: 'grab it and rattle it, like after a winner',
    use(c) {
      const r = c.rec, S = c.S, zc = clamp(S.pos.z, -3, 3), x = r.s * (PX + 2.0);
      c.face(x, zc);
      for (const sd of [1, -1]) c.hands(sd, out => { axes(S.yaw); out.set(x, 1.55 + Math.sin(performance.now() / 70 + sd) * 0.05, zc).addScaledVector(lfV, -sd * 0.3); return true; }, { inT: 0.3, hold: 1.4, out: 0.4, curl: 1 });
      for (let i = 0; i < 4; i++) c.later(() => c.sound('act/mp_chain', P3(x, 1.5, zc), { n: 4, gain: 0.18, rate: 1.3, ref: 2 }), 0.35 + i * 0.3);
      c.later(() => { if (crowdOn()) roar(0.14, 1.8); c.think(pick(['GET IN!', 'Back of the net. Well, the front of it.']), 2); }, 0.8);
    },
  });
  SPT('tvcam', {
    radius: 1.4, label: 'Work the TV camera', sub: c => powered() ? 'you\'re on the big screen' : 'no power — just a heavy lens',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const r = c.rec, st = c.state, S = c.S; st.busy = true; const was = MSG.text;
      const h = standAt(c, { back: 0.62, leaveLabel: 'Step away', onLeave() { st.busy = false; c.hands(0, null); if (MSG.text === 'LIVE: CAM ' + (r.i + 1)) MSG.text = was || null; } });
      if (!h) { st.busy = false; return; }
      axes(r.yaw);
      for (const sd of [1, -1]) c.hands(sd, out => { axes(r.yaw); out.set(r.x, 1.48, r.z).addScaledVector(fwV, -0.28).addScaledVector(lfV, -sd * (0.28 + Math.sin(performance.now() / 900) * 0.02)); return true; }, { inT: 0.4, hold: Infinity, curl: 0.9 });
      c.later(() => { if (!st.busy) return; c.SND.mech && c.SND.mech('switch', c.at); if (powered()) { MSG.text = 'LIVE: CAM ' + (r.i + 1); c.think(crowdOn() ? 'I\'m on the big screen! Hi Ben!' : 'The big screen\'s showing whatever this sees. Nobody\'s watching. I hope.', 2.6); } }, 0.6);
    },
  });
  const SHOUT = { home: ['REF! Are you BLIND?!', 'Push UP! Push up!', 'Okafor! OKAFOR! Square it!'], away: ['Wake UP, Ironbridge!', 'That\'s a dive! Book him!'] };
  SPT('shout', {
    radius: 1.7, label: 'Shout from the technical area', sub: c => c.rec.team === 'home' ? 'like the Harbor City manager' : 'like the Ironbridge manager',
    use(c) {
      const S = c.S;
      for (const sd of [1, -1]) c.hands(sd, out => { if (!S.B.Head) return false; S.B.Head.getWorldPosition(out); axes(S.yaw); out.addScaledVector(fwV, 0.12).addScaledVector(lfV, sd * -0.06); out.y -= 0.06; return true; }, { inT: 0.3, hold: 1.0, out: 0.4, curl: 0.4 });
      c.later(() => { c.sound(female() ? 'r/v_hey_f' : 'r/v_hey_m', c.pos(0.1), { n: female() ? 4 : 3, gain: 0.8, ref: 4 }); c.noise(c.at, crowdOn() ? 8 : 30); c.toast('📣 "' + pick(crowdOn() || c.rec.team === 'home' ? SHOUT[c.rec.team] : ['Is ANYONE out there?']) + '"', 'grey'); if (crowdOn()) roar(0.12, 1.5); }, 0.35);
    },
  });
  SPT('tunnel', {
    radius: 1.6, los: false, label: 'Slap the THIS IS HARBOR CITY sign', sub: 'every player touches it on the way out',
    use(c) {
      const r = c.rec;
      c.face(r.p.x, r.p.z); c.hands(1, r.p, { inT: 0.3, hold: 0.15, out: 0.35, curl: 0.1 });
      c.later(() => { c.sound('act/mp_board', r.p, { n: 2, gain: 0.3, rate: 1.2, ref: 2 }); c.buff('sd_fired', 90, { label: 'Fired up', icon: '🔥', strength: 1.05, speed: 1.03 }); c.think('THIS. IS. HARBOR CITY.', 2.2); if (crowdOn()) roar(0.12, 1.5); }, 0.3);
    },
  });
  SPT('takeball', {
    radius: 1.6, los: false, label: 'Take a ball out of the bag', sub: 'the ball boys\' balls',
    canUse: (G, P, c) => KA || PEN.on || BALL.carry ? false : true,
    use(c) {
      const r = c.rec, S = c.S;
      c.face(r.x, r.z); c.anim('PickUp_Table', { fade: 0.15 });
      c.sound('r/rummage', c.at, { n: 6, gain: 0.3, ref: 1.5 });
      c.later(() => { axes(S.yaw); setBallAt(S.pos.x + fwV.x * 0.7, S.pos.z + fwV.z * 0.7); A.sound('act/sd_kick', BALL.p.clone(), { gain: 0.15, rate: 1.4, ref: 2 }); }, 0.8);
    },
  });

  // ---------------------------------------------------------------- outside: the statue, flagpoles, the burger van, horns, drums, pylons
  SPT('statue', {
    radius: 1.6, label: 'Touch Jimmy Reid\'s plinth for luck', sub: '512 games. Every fan touches it on the way in.',
    use(c) {
      const r = c.rec; c.face(r.p.x, r.p.z); c.hands(1, r.p, { inT: 0.35, hold: 0.7, out: 0.4, curl: 0.2 });
      c.later(() => { c.sound('r/metal_hit', r.p, { n: 5, gain: 0.08, rate: 0.6, ref: 1.5 }); c.buff('sd_luck', 300, { label: 'Lucky', icon: '🍀', heal: 0.05 }); c.think(calmNow() ? 'For luck. Come on, Harbor.' : 'For luck. We\'re going to need all of it.', 2.4); }, 0.4);
    },
  });
  SPT('flag', {
    radius: 1.3, label: 'Haul on the flag\'s rope', sub: 'the halyard clanks on the pole',
    use(c) {
      const r = c.rec, S = c.S, t0 = performance.now();
      c.face(r.p.x, r.p.z);
      for (const sd of [1, -1]) c.hands(sd, out => { const k = ((performance.now() - t0) / 650 + (sd > 0 ? 0 : 0.5)) % 1; out.set(r.p.x + 0.04 * sd, 1.85 - k * 0.6, r.p.z + 0.12); return true; }, { inT: 0.3, hold: 1.8, out: 0.35, curl: 1 });
      for (let i = 0; i < 4; i++) c.later(() => c.sound('act/mp_chain', P3(r.p.x, 3, r.p.z), { n: 4, gain: 0.2, rate: 0.9, ref: 3 }), 0.3 + i * 0.4);
      c.later(() => c.think(calmNow() ? 'Cup final colours. They snap in the wind.' : 'If the helicopter sees anything, it\'ll see the flags.', 2.4), 1.2);
      void S;
    },
  });
  SPT('burger', {
    radius: 1.4, label: c => calmNow() ? 'Order a Big Anchor burger' : c.state.taken ? 'The burger van' : 'Take a burger off the griddle',
    sub: c => calmNow() ? '$6 — the van everyone\'s queuing at' : c.state.taken ? 'nothing left' : 'nobody\'s serving any more',
    canUse: (G, P, c) => !calmNow() && c.state.taken ? 'Nothing left on the griddle.' : true,
    use(c) {
      const r = c.rec, st = c.state; st.taken = true;
      c.face(r.p.x, r.p.z); c.hands(1, r.p, { inT: 0.35, hold: 0.2, out: 0.01, curl: 0.95 });
      c.sound('act/mp_sizzle', P3(-17.8, 1.4, -87.3), { gain: 0.3, ref: 2 });
      c.later(() => { c.anim('Consume', { up: true }); c.hands(1, null); }, 0.7);
      c.later(() => { if (c.SND.eat) c.SND.eat(); feed(c, 28, -4); c.think(calmNow() ? 'Tastes... a bit metallic? Probably fine.' : 'Cold. Greasy. That van is where all this started. I eat it anyway.', 3); }, 1.3);
    },
  });
  SPT('horn', {
    radius: 1.4, label: c => 'Sound ' + c.rec.name + '\'s horn', sub: c => c.G.phase === 'outbreak' ? 'the dead hear it a long way off' : 'reach in through the window',
    canUse: (G, P, c) => c.rec.burn && !calmNow() ? 'It\'s on fire.' : true,
    use(c) {
      const r = c.rec, st = c.state, quick = now() - (st.t || -9) < 1.4; st.t = now();
      c.face(r.w.x, r.w.z); c.hands(1, r.w, { inT: quick ? 0.15 : 0.35, hold: 0.6, out: 0.35, curl: 0.4 });
      c.later(() => { c.sound('act/sd_horn_' + (quick ? 1 : 0), r.w, { gain: 0.9, ref: 8 }); c.noise(r.w, 55); if (!quick && c.G.phase === 'outbreak' && Math.random() < 0.5) c.later(() => c.think('Everything with ears heard that.', 2), 0.6); }, quick ? 0.15 : 0.35);
    },
  });
  SPT('drum', {
    radius: 1.5, label: 'Knock on the fuel drums', sub: 'full or empty?',
    use(c) {
      const r = c.rec; c.face(r.p.x, r.p.z);
      for (let i = 0; i < 3; i++) { c.later(() => c.hands(1, { x: r.p.x + (i - 1) * 0.35, y: r.p.y, z: r.p.z }, { inT: 0.14, hold: 0.05, out: 0.12, curl: 1 }), i * 0.32); c.later(() => { c.sound('r/metal_hit', r.p, { n: 5, gain: 0.25, rate: 0.5 + i * 0.05, ref: 2 }); c.noise(r.p, 8); }, 0.14 + i * 0.32); }
      c.later(() => c.think('Two hollow, one full. Diesel, by the smell.', 2.4), 1.1);
    },
  });
  SPT('pylon', {
    radius: 1.5, label: 'Climb the floodlight pylon', sub: 'a caged ladder, forty metres up',
    use(c) {
      const r = c.rec; c.face(r.p.x, r.p.z);
      for (const sd of [1, -1]) c.hands(sd, { x: r.p.x, y: r.p.y + (sd > 0 ? 0.25 : 0.05), z: r.p.z - sd * 0.22 }, { inT: 0.3, hold: 0.9, out: 0.35, curl: 1 });
      for (let i = 0; i < 3; i++) c.later(() => c.sound('act/mp_chain', r.p, { n: 4, gain: 0.3, rate: 1.0, ref: 2 }), 0.35 + i * 0.25);
      c.later(() => c.think('Padlocked cage. And it\'s forty metres up. The switch room is the way.', 2.8), 0.9);
    },
  });
  // the club shop: wrap a scarf round your neck (once a run — every shelf has them)
  SPT('scarf', {
    radius: 1.2, bias: -0.04, label: c => SCARF.on ? 'The scarves' : 'Wrap a Harbor City scarf round your neck', sub: c => SCARF.on ? 'you\'ve got one on' : 'claret and white, knitted',
    canUse: () => SCARF.on ? 'Already wearing one.' : true,
    use(c) {
      const S = c.S, r = c.rec; c.face(r.x, r.z - 1);
      c.hands(1, { x: r.x, y: 1.3, z: r.z - 0.4 }, { inT: 0.35, hold: 0.25, out: 0.01, curl: 0.95 });
      c.sound('r/rummage', c.at, { n: 8, gain: 0.3, ref: 1.5 });
      c.later(() => { for (const sd of [1, -1]) c.hands(sd, out => { if (!S.B.Neck) return false; S.B.Neck.getWorldPosition(out); axes(S.yaw); out.addScaledVector(fwV, 0.1).addScaledVector(lfV, sd * -0.1); return true; }, { inT: 0.3, hold: 0.6, out: 0.35, curl: 0.9 }); }, 0.6);
      c.later(() => { SCARF.on = true; c.buff('sd_scarf', 1800, { label: 'Club scarf', icon: '🧣', stamina: 0.3 }); c.think(calmNow() ? 'Now I look the part.' : 'Warm. And if I die, I die in claret and white.', 2.6); }, 1.3);
    },
    reset() { SCARF.on = false; },
  });

  // the heavy bag swings (only while it's moving: a pendulum, damped)
  A.tick(dt => {
    if (!ON() || !GYM.bag) return true;
    if (Math.abs(GYM.ax) + Math.abs(GYM.az) + Math.abs(GYM.vx) + Math.abs(GYM.vz) < 1e-4) return true;
    dt = Math.min(dt, 0.05);
    for (const k of ['x', 'z']) { const a = 'a' + k, v = 'v' + k; GYM[v] += (-9.81 / 1.1 * GYM[a] - 1.4 * GYM[v]) * dt; GYM[a] += GYM[v] * dt; if (Math.abs(GYM[a]) < 2e-4 && Math.abs(GYM[v]) < 2e-3) GYM[a] = GYM[v] = 0; }
    GYM.bag.rotation.set(-GYM.az, 0, GYM.ax);
    return true;
  });

  try { window.ZA_SD = { BALL, PEN, RUN, KEEPER, MSG, SEATED, SHOWER, KIT, OBJ, LST, GYM, SCARF, setBallAt, penTarget, kickTarget, get SD() { return SD; } }; } catch { }   // (tests)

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
