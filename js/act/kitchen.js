// js/act/kitchen.js — [life-kb] KITCHENS: the little real things people do in a kitchen, on the real body.
//   · the BURNER: turn a knob (it really turns), a blue gas ring or a red coil glows and lights the hob. Leave a pan
//     on it and walk off and it smokes, then catches: a grease fire (smother it with the lid).
//   · EGGS: take the carton out of the fridge (you carry it), crack two into a pan on the burner (they whiten, then
//     brown — then burn if you forget them), slide them onto a plate, sit at the table and eat (a hot meal), take the
//     plate to the sink and wash it (it goes on the dish rack).
//   · the TAP: fill your empty bottle at any kitchen sink or basin (a real stream into the bottle).
//   · the TOASTER (Maple): two slices into the slots, push the lever down (it goes down), the slots glow, POP.
//   · the TRASH (Maple): a pedal bin in every kitchen; step on the pedal (the lid lifts), tie off the bag, carry it
//     out to the wheelie bin by the porch (its lid opens) and drop it in.
// Multiplayer: the water, the steam, a lit burner and a fire are seen by everyone (KB.fx → one small 'kb' event;
// bathroom.js adds its own). Everything goes back off on a new run. Sensible state (bags taken out, eggs and bread
// used, the towel over the tub) rides in the run save as G.stats.kb.
// [act] everything here is the activities system (js/act/README.md); no edits to other act files.
import * as MP from '../mp.js';

// ---------------------------------------------------------------- shared with bathroom.js
export const KB = { A: null, fx: new Map(), carry: null, observers: [] };
const ZA = () => window.ZA || {};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const pick = a => a[Math.floor(Math.random() * a.length)];
// a Maple house's local (x, z) → world (the frame world.js builds the interiors in)
export const HP = (H, lx, lz) => { const c = Math.cos(H.yaw), s = Math.sin(H.yaw), a = lx * (H.flip || 1); return [H.x + a * c + lz * s, H.z - a * s + lz * c]; };
export const HY = (H, fx, fz) => { const [ax, az] = HP(H, 0, 0), [bx, bz] = HP(H, fx, fz); return Math.atan2(bx - ax, bz - az); };
export const powerOut = W => W && W.powerOn === 0;
// the run's saved kitchen / bathroom state (G.stats is the run save's open bag: events.js and shop.js keep theirs there)
export function saved() { const G = KB.A && KB.A.G; if (!G) return {}; G.stats ||= {}; const s = G.stats.kb; if (!s || typeof s !== 'object') G.stats.kb = {}; return G.stats.kb; }
// someone else's body-needs / looks systems (optional: only if they exist)
/* [integ] js/carry.js has your hands (a chair, a box, a mug ...) no plate or carton on top */
export const othersHold = () => { try { const C = window.ZA_CARRY; if (C && C.busy && C.busy()) return true; } catch { } return false; };
export function needs(kind, amt) {
  const Z = ZA(), G = KB.A && KB.A.G; if (!G) return;
  /* [integ] body.js (window.BODY): the toilet empties the bladder; a shower (amt >= 1, or a little every frame) / a face wash (0.3) takes that share of the dirt off */
  try { const N = window.BODY || Z.BODY || Z.NEEDS || window.ZA_NEEDS; if (N) {
    if (kind === 'bladder' && typeof N.relieve === 'function') N.relieve(true);
    else if (kind === 'clean' && N.state && typeof N.state.dirt === 'number') { const a = Math.max(0, +amt || 0); if (a >= 1 && typeof N.clean === 'function') N.clean(true); else { N.state.dirt = Math.max(0, N.state.dirt - a * 100); if (N.state.dirt <= 0 && typeof N.clean === 'function') N.clean(true); } }
    else if (typeof N.set === 'function') N.set(kind, 0); } } catch { }
  if (kind === 'bladder' && typeof G.bladder === 'number') G.bladder = 0;
  if (kind === 'clean') { if (typeof G.dirt === 'number') G.dirt = 0; if (typeof G.hygiene === 'number') G.hygiene = 100; try { const L = Z.LOOKS || window.ZA_LOOKS; if (L && typeof L.clean === 'function') L.clean(amt); } catch { } }
}

export default function setup(A) {
  KB.A = A;
  const { THREE } = A;
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const UP = V3(0, 1, 0);
  const tv = V3(), tv2 = V3();
  const mobile = () => !!(ZA().C && ZA().C.mobile) || !!(ZA().DEV && ZA().DEV.mobile);
  const fw = yaw => [Math.sin(yaw), Math.cos(yaw)];
  const isMapleRec = r => A.map === 'maple' && r && r.house && !r.all && r.house.rooms;

  // ================================================================ materials & shapes (shared, made once)
  const M = {
    ceramic: new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.25, metalness: 0 }),
    pan: new THREE.MeshStandardMaterial({ color: 0x2a2a2c, metalness: 0.65, roughness: 0.42, side: THREE.DoubleSide }),
    lid: new THREE.MeshStandardMaterial({ color: 0xb8bcc2, metalness: 0.85, roughness: 0.25, side: THREE.DoubleSide }),
    handle: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.6 }),
    pulp: new THREE.MeshStandardMaterial({ color: 0xbfb4a2, roughness: 0.95 }),
    shell: new THREE.MeshStandardMaterial({ color: 0xe9d9bd, roughness: 0.7 }),
    yolk: new THREE.MeshStandardMaterial({ color: 0xffa21a, roughness: 0.3, emissive: 0x301500 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xc9cdd2, metalness: 0.85, roughness: 0.32 }),
    black: new THREE.MeshStandardMaterial({ color: 0x18181a, roughness: 0.5, metalness: 0.2 }),
    bag: new THREE.MeshStandardMaterial({ color: 0x0e0e10, roughness: 0.3, metalness: 0.1 }),
    bread: new THREE.MeshStandardMaterial({ color: 0xe8d2a0, roughness: 0.9 }),
    crust: new THREE.MeshStandardMaterial({ color: 0xa8743c, roughness: 0.85 }),
    smear: new THREE.MeshStandardMaterial({ color: 0xd9b452, roughness: 0.4, transparent: true, opacity: 0.55, depthWrite: false }),
    knob: new THREE.MeshStandardMaterial({ color: 0x1c1c1e, roughness: 0.35, metalness: 0.3 }),
    knobMark: new THREE.MeshBasicMaterial({ color: 0xeeeeee }),
    flame: new THREE.MeshBasicMaterial({ color: 0x4f8dff, transparent: true, opacity: 0.85, toneMapped: false, fog: false, blending: THREE.AdditiveBlending, depthWrite: false }),
    flameTip: new THREE.MeshBasicMaterial({ color: 0x9fc4ff, transparent: true, opacity: 0.5, toneMapped: false, fog: false, blending: THREE.AdditiveBlending, depthWrite: false }),
    coil: new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6, emissive: 0xff3a10, emissiveIntensity: 0 }),
    slot: new THREE.MeshBasicMaterial({ color: 0xff7a22, transparent: true, opacity: 0, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false }),
    water: new THREE.MeshPhysicalMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0, depthWrite: false }),
    bottle: new THREE.MeshPhysicalMaterial({ color: 0xbfe3f2, transparent: true, opacity: 0.45, roughness: 0.1, depthWrite: false, side: THREE.DoubleSide }),
    cap: new THREE.MeshStandardMaterial({ color: 0x2a62c8, roughness: 0.4 }),
  };
  const lathe = (pts, seg = 24) => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
  const GEO = {
    plate: lathe([[0, 0], [0.07, 0], [0.078, 0.004], [0.09, 0.008], [0.118, 0.016], [0.126, 0.02], [0.124, 0.022], [0.088, 0.012], [0.0, 0.01]], 28),
    pan: lathe([[0, 0], [0.1, 0], [0.112, 0.006], [0.125, 0.045], [0.13, 0.05], [0.126, 0.05], [0.12, 0.012], [0.1, 0.006], [0, 0.006]], 24),
    lid: lathe([[0.0, 0.05], [0.04, 0.047], [0.1, 0.03], [0.132, 0.008], [0.134, 0.0]], 24),
    lidKnob: new THREE.SphereGeometry(0.014, 10, 6),
    panHandle: new THREE.CylinderGeometry(0.011, 0.013, 0.17, 8).rotateZ(Math.PI / 2).translate(0.21, 0.04, 0),
    white: new THREE.CircleGeometry(0.048, 18).rotateX(-Math.PI / 2),
    yolkG: new THREE.SphereGeometry(0.019, 12, 8).scale(1, 0.55, 1),
    carton: new THREE.BoxGeometry(0.3, 0.06, 0.11).translate(0, 0.03, 0),
    cartonLid: new THREE.BoxGeometry(0.3, 0.012, 0.11).translate(0, 0.066, 0),
    eggTop: new THREE.SphereGeometry(0.02, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.25, 1),
    knob: new THREE.CylinderGeometry(0.026, 0.028, 0.024, 16).translate(0, 0.012, 0),
    knobMark: new THREE.BoxGeometry(0.004, 0.002, 0.022).translate(0, 0.0245, 0.006),
    flame: new THREE.TorusGeometry(0.07, 0.011, 6, 22).rotateX(Math.PI / 2),
    flameTip: new THREE.TorusGeometry(0.075, 0.02, 6, 22).rotateX(Math.PI / 2).scale(1, 0.6, 1).translate(0, 0.012, 0),
    coil: (() => { const pts = []; for (let i = 0; i <= 90; i++) { const a = i / 90 * Math.PI * 6, r = 0.03 + i / 90 * 0.055; pts.push(V3(Math.cos(a) * r, 0, Math.sin(a) * r)); } return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.0045, 5, false); })(),
    stream: new THREE.CylinderGeometry(0.009, 0.014, 1, 8, 1, true).translate(0, -0.5, 0),
    bin: lathe([[0, 0], [0.14, 0], [0.145, 0.01], [0.158, 0.43], [0.162, 0.44], [0.0, 0.44]], 22),
    binLid: lathe([[0, 0.035], [0.06, 0.033], [0.14, 0.018], [0.166, 0.004], [0.166, 0], [0, 0]], 22).translate(0, 0, 0.162),
    pedal: new THREE.BoxGeometry(0.1, 0.018, 0.06),
    liner: new THREE.TorusGeometry(0.158, 0.008, 5, 22).rotateX(Math.PI / 2),
    heap: new THREE.SphereGeometry(0.15, 10, 7).scale(1, 0.45, 1),
    bag: (() => { const g = lathe([[0, 0], [0.12, 0.01], [0.17, 0.09], [0.18, 0.2], [0.15, 0.3], [0.07, 0.36], [0.025, 0.39], [0.02, 0.43], [0.04, 0.46], [0.0, 0.47]], 14); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i), a = Math.atan2(p.getZ(i), p.getX(i)); const k = 1 + Math.sin(a * 5 + y * 20) * 0.06 * (y < 0.4 ? 1 : 0); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } g.computeVertexNormals(); return g.translate(0, -0.47, 0); })(),
    slice: (() => { const s = new THREE.Shape(); s.moveTo(-0.05, 0); s.lineTo(0.05, 0); s.lineTo(0.05, 0.085); s.bezierCurveTo(0.065, 0.1, 0.06, 0.125, 0.03, 0.125); s.bezierCurveTo(0.012, 0.13, -0.012, 0.13, -0.03, 0.125); s.bezierCurveTo(-0.06, 0.125, -0.065, 0.1, -0.05, 0.085); s.closePath(); return new THREE.ExtrudeGeometry(s, { depth: 0.011, bevelEnabled: true, bevelThickness: 0.002, bevelSize: 0.003, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, -0.0055); })(),
    lever: new THREE.BoxGeometry(0.032, 0.026, 0.05),
    slotGlow: new THREE.PlaneGeometry(0.025, 0.24).rotateX(-Math.PI / 2),
    bottle: lathe([[0, 0], [0.032, 0], [0.034, 0.01], [0.034, 0.15], [0.026, 0.18], [0.013, 0.2], [0.013, 0.215]], 14),
    bottleCap: new THREE.CylinderGeometry(0.014, 0.014, 0.014, 10).translate(0, 0.222, 0),
  };
  KB.M = M; KB.GEO = GEO;

  // ================================================================ water streams (shared with bathroom.js)
  // a real stream of water from a tap: a thin clear column that runs from the spout to what's under it
  KB.stream = (st, top, len) => {
    if (!st.wm) { st.wm = new THREE.Mesh(GEO.stream, M.water); st.wm.frustumCulled = false; A.scene.add(st.wm); }
    st.wm.position.set(top.x, top.y, top.z); st.wm.scale.set(1, Math.max(0.05, len), 1); st.wm.visible = true;
    return () => { if (st.wm) st.wm.visible = false; };
  };
  // the tap of a sink / basin record: { x, y, z } (Maple: the real gooseneck / basin tap; other maps: rec.tap)
  KB.tapOf = r => {
    const fy = r.floorY || 0, top = fy + (r.y || 0.9);
    if (r.tap) return { x: r.tap[0], y: fy + (r.tapY ?? (r.y || 0.9) + 0.22), z: r.tap[1] };
    if (A.map === 'maple' && r.house && r.house.rooms) { const t = r.kind === 'sink' ? HP(r.house, -0.9, -4.66) : HP(r.house, 5.72, -0.55); return { x: t[0], y: fy + (r.kind === 'sink' ? 1.13 : 1.0), z: t[1] }; }
    const [fx, fz] = fw(r.yaw); return { x: r.x + fx * 0.16, y: top + 0.2, z: r.z + fz * 0.16 };
  };
  // the bowl's bottom under a tap
  KB.bowlY = r => (r.floorY || 0) + (r.y || 0.9) - 0.12;

  // ================================================================ carrying a thing in your hand (plate, carton, bag)
  // It lives in the right hand: the hand holds it out in front (a plate, the carton) or down by your side (the bag),
  // with soldier IK, and the thing follows the hand bone every frame. Driving, dying or a new run puts it away.
  const handP = V3();
  KB.hold = (c, kind, mesh, data = {}) => {
    KB.drop(true);
    const S = c.S, low = kind === 'bag';
    KB.carry = { kind, mesh, data, low };
    if (!mesh.parent) A.scene.add(mesh);
    mesh.visible = true;
    const at = out => { const B = S.B.RightShoulder || S.B.Spine2; if (!B) return false; B.getWorldPosition(out); const [fx, fz] = fw(S.yaw), lx = Math.cos(S.yaw), lz = -Math.sin(S.yaw);
      if (low) { out.x += fx * 0.06 - lx * 0.17; out.z += fz * 0.06 - lz * 0.17; out.y -= 0.62; } else { out.x += fx * 0.32 - lx * 0.1; out.z += fz * 0.32 - lz * 0.1; out.y -= 0.36; } return true; };
    KB.carry.at = at; KB.carry.c = c; KB.carry.pz = c.posed();
    c.hands(1, at, { inT: 0.3, hold: Infinity, curl: low ? 1 : 0.6 });
    return KB.carry;
  };
  KB.drop = (keep = false) => {
    const K = KB.carry; if (!K) return null;
    KB.carry = null;
    try { if (K.c) K.c.hands(1, null); } catch { }
    if (!keep && K.mesh) K.mesh.visible = false;
    return K;
  };
  KB.has = kind => !!KB.carry && (!kind || KB.carry.kind === kind || (Array.isArray(kind) && kind.includes(KB.carry.kind)));
  const carryTick = () => {
    const K = KB.carry, P = A.P; if (!K || !P) return;
    const S = P.s, B = S.B && S.B.RightHand; if (!B) return;
    if (!P.alive || (ZA().DRIVE && ZA().DRIVE.active && ZA().DRIVE.active())) { if (K.mesh) K.mesh.visible = false; return; }
    K.mesh.visible = true;
    { const pz = K.c ? K.c.posed() : null; if (K.pz && !pz && K.c) K.c.hands(1, K.at, { inT: 0.3, hold: Infinity, curl: K.low ? 1 : 0.6 }); K.pz = pz; }   /* (a pose's end lets go of every hand: take hold again) */
    B.getWorldPosition(handP);
    const [fx, fz] = fw(S.yaw);
    if (K.low) { K.mesh.position.set(handP.x, handP.y + 0.02, handP.z); K.mesh.rotation.set(0, S.yaw, 0); }
    else if (K.kind === 'carton') { K.mesh.position.set(handP.x + fx * 0.05, handP.y - 0.04, handP.z + fz * 0.05); K.mesh.rotation.set(0, S.yaw + Math.PI / 2, 0); }
    else { K.mesh.position.set(handP.x + fx * 0.09, handP.y - 0.02, handP.z + fz * 0.09); K.mesh.rotation.set(0, S.yaw, 0); }
  };

  // ================================================================ props
  function makePan() {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(GEO.pan, M.pan), new THREE.Mesh(GEO.panHandle, M.handle));
    const eggs = [];
    for (const [ox, oz] of [[-0.035, 0.02], [0.04, -0.015]]) {
      const e = new THREE.Group(), wm = new THREE.MeshStandardMaterial({ color: 0xf2efe4, roughness: 0.35, transparent: true, opacity: 0.35, depthWrite: false });
      const w = new THREE.Mesh(GEO.white, wm); w.position.y = 0.008; const y = new THREE.Mesh(GEO.yolkG, M.yolk); y.position.set(0.004, 0.012, -0.003);
      e.add(w, y); e.position.set(ox, 0, oz); e.rotation.y = Math.random() * 6; e.scale.setScalar(0.001); e.visible = false; e.userData.wm = wm; e.userData.y = y; g.add(e); eggs.push(e);
    }
    const lid = new THREE.Group(); lid.add(new THREE.Mesh(GEO.lid, M.lid)); const lk = new THREE.Mesh(GEO.lidKnob, M.handle); lk.position.y = 0.055; lid.add(lk); lid.position.y = 0.05; lid.visible = false; g.add(lid);
    g.userData = { eggs, lid };
    return g;
  }
  function makePlate(food) {
    const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.plate, M.ceramic));
    const sm = new THREE.Mesh(GEO.white, M.smear); sm.position.y = 0.0125; sm.scale.setScalar(1.3); sm.visible = false; g.add(sm);
    const eggs = [];
    if (food === 'eggs') for (const [ox, oz] of [[-0.03, 0.015], [0.035, -0.012]]) { const e = new THREE.Group(); const w = new THREE.Mesh(GEO.white, new THREE.MeshStandardMaterial({ color: 0xf4f0e2, roughness: 0.5 })); w.position.y = 0.014; const y = new THREE.Mesh(GEO.yolkG, M.yolk); y.position.set(0.004, 0.018, -0.003); e.add(w, y); e.position.set(ox, 0, oz); g.add(e); eggs.push(e); }
    g.userData = { eggs, smear: sm };
    return g;
  }
  function makeCarton(n = 6) {
    const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.carton, M.pulp));
    const lid = new THREE.Mesh(GEO.cartonLid, M.pulp); g.add(lid);
    const eggs = [];
    for (let i = 0; i < 6; i++) { const e = new THREE.Mesh(GEO.eggTop, M.shell); e.position.set(-0.1 + (i % 3) * 0.1, 0.055, i < 3 ? -0.026 : 0.026); e.visible = i < n; g.add(e); eggs.push(e); }
    g.userData = { eggs, lid };
    return g;
  }
  function makeBottle() { const g = new THREE.Group(); g.add(new THREE.Mesh(GEO.bottle, M.bottle), new THREE.Mesh(GEO.bottleCap, M.cap)); const w = new THREE.Mesh(new THREE.CylinderGeometry(0.031, 0.031, 1, 12).translate(0, 0.5, 0), M.water); w.position.y = 0.004; w.scale.y = 0.001; g.add(w); g.userData.w = w; return g; }
  KB.makePlate = makePlate;

  // ================================================================ multiplayer: everyone sees the water, steam, a lit burner, a fire
  // KB.fx: key → { k: 'w' water | 's' steam | 'r' shower rain | 'b' burner | 'f' fire, p: [x, y, z], l (stream length), g (gas) }
  // Twice a second the list (plus what the other act files have running: common.js's sinks, showers and stove, the
  // stadium's showers — read from their spot state, never changed) goes out as one small 'kb' event when it changes.
  const R1 = v => Math.round(v * 100) / 100;
  KB.fxKey = (k, p) => k + ':' + Math.round(p.x * 10) + ',' + Math.round(p.z * 10) + ',' + Math.round(p.y * 10);
  KB.fxOn = (k, p, extra = {}) => { const key = KB.fxKey(k, p); KB.fx.set(key, { k, p: [R1(p.x), R1(p.y), R1(p.z)], ...extra }); return key; };
  KB.fxOff = key => { if (key) KB.fx.delete(key); };
  const mpOn = () => { try { return MP.on(); } catch { return false; } };
  let syncT = 0, lastSig = '', lastSend = 0;
  function gather() {
    const out = [...KB.fx.values()];
    for (const f of KB.observers) { try { f(out); } catch (e) { console.error('[kb] observer', e); } }
    return out;
  }
  function syncTick(dt) {
    if ((syncT -= dt) > 0) return; syncT = 0.5;
    if (!mpOn()) { lastSig = ''; return; }
    const list = gather(), sig = JSON.stringify(list), now = performance.now();
    if (sig === lastSig && (!list.length || now - lastSend < 6000)) return;
    lastSig = sig; lastSend = now;
    try { MP.NETMOD.event('kb', { fx: list.slice(0, 16), map: A.map }); } catch { }
  }
  // the other players' running water / steam / burners / fires, drawn here
  const REM = new Map();   // from → { t, items: Map(key → obj) }
  const remLights = [];
  function remLight() { let L = remLights.find(l => !l.userData.busy); if (!L && remLights.length < 3) { L = new THREE.PointLight(0xff9a40, 0, 3, 2); A.world.addLight(L); remLights.push(L); } if (L) L.userData.busy = true; return L || null; }
  function remMake(d) {
    const o = { d, t: 0 }, p = d.p;
    if (d.k === 'w') { o.m = new THREE.Mesh(GEO.stream, M.water); o.m.position.set(p[0], p[1], p[2]); o.m.scale.set(1, Math.max(0.05, d.l || 0.25), 1); A.scene.add(o.m); o.snd = A.sound('act/d_pour', { x: p[0], y: p[1], z: p[2] }, { gain: 0.4, ref: 1.6, loop: true, vary: 0 }); }
    else if (d.k === 'b') { o.m = new THREE.Mesh(d.g === 0 ? GEO.coil : GEO.flame, d.g === 0 ? M.coil : M.flame); o.m.position.set(p[0], p[1], p[2]); A.scene.add(o.m); o.L = remLight(); if (o.L) { o.L.color.set(d.g === 0 ? 0xff5a20 : 0x6f9dff); o.L.position.set(p[0], p[1] + 0.12, p[2]); o.L.intensity = 0.7; o.L.distance = 2.5; } }
    else if (d.k === 'f') { o.L = remLight(); if (o.L) { o.L.color.set(0xff8a30); o.L.position.set(p[0], p[1] + 0.3, p[2]); o.L.distance = 5; } }
    else if (d.k === 'r') { o.snd = A.sound('act/sd_shower', { x: p[0], y: p[1], z: p[2] }, { gain: 0.45, ref: 2, loop: true, vary: 0 }); o.rain = KB.rain ? KB.rain(p, d.l || 1.9) : null; }
    return o;
  }
  function remKill(o) { if (o.m) { o.m.removeFromParent(); } if (o.snd) o.snd.stop(0.3); if (o.L) { o.L.intensity = 0; o.L.userData.busy = false; } if (o.rain) o.rain.off(); }
  function remTick(dt) {
    if (!REM.size) return;
    const P = A.P, fx = ZA().fx, now = performance.now();
    for (const [from, R] of REM) {
      if (now - R.t > 14000 || (R.map && R.map !== A.map)) { for (const o of R.items.values()) remKill(o); REM.delete(from); continue; }
      for (const o of R.items.values()) {
        const p = o.d.p, far = !P || Math.hypot(P.s.pos.x - p[0], P.s.pos.z - p[2]) > 45; o.t += dt;
        if (o.m) o.m.visible = !far;
        if (far) continue;
        if (o.d.k === 'b' && o.m) o.m.scale.setScalar(1 + Math.sin(o.t * 30) * 0.04);
        if (o.d.k === 'f' && fx) { if (fx.flames && (!mobile() || Math.random() < 0.5)) fx.flames(tv.set(p[0], p[1], p[2]), 0.2, 1); if (o.L) o.L.intensity = 2.2 + Math.random() * 0.8; if ((o.sT = (o.sT || 0) - dt) <= 0) { o.sT = 0.5; A.SND && A.SND.fireLoop && A.SND.fireLoop(tv.set(p[0], p[1], p[2]), 0.45); } }
        if (o.d.k === 's' && fx && fx.smokePuff && (o.pT = (o.pT || 0) - dt) <= 0) { o.pT = mobile() ? 0.6 : 0.3; fx.smokePuff(tv.set(p[0], p[1], p[2]), 1, 0.3, 0.86); }
        if (o.rain) o.rain.step(dt);
      }
    }
  }
  try {
    MP.hooks.kb = e => {
      if (!e || !Array.isArray(e.fx) || e.from == null) return;
      let R = REM.get(e.from); if (!R) REM.set(e.from, R = { t: 0, items: new Map(), map: e.map });
      R.t = performance.now(); R.map = e.map;
      const want = new Map(); for (const d of e.fx.slice(0, 16)) if (d && Array.isArray(d.p) && d.p.length === 3 && d.p.every(Number.isFinite) && typeof d.k === 'string') want.set(d.k + ':' + d.p.join(','), d);
      for (const [k, o] of R.items) if (!want.has(k)) { remKill(o); R.items.delete(k); }
      if (e.map && e.map !== A.map) return;
      for (const [k, d] of want) if (!R.items.has(k)) R.items.set(k, remMake(d));
    };
  } catch { }
  KB.remoteCount = () => { let n = 0; for (const R of REM.values()) n += R.items.size; return n; };
  // what the other files already have running (read only): common.js's sinks / showers / stove, the stadium's showers
  KB.observers.push(out => {
    for (const I of A.find.spots('sink')) { const w = I.state.wm; if (w && w.visible) out.push({ k: 'w', p: [R1(w.position.x), R1(w.position.y), R1(w.position.z)], l: R1(w.scale.y) }); }
    for (const I of A.find.spots('stove')) { const f = I.state.fl; if (f && f.visible) out.push({ k: 'b', p: [R1(f.position.x), R1(f.position.y), R1(f.position.z)], g: 1 }); }
  });

  // ================================================================ patches: one prompt per thing (no doubles)
  // The common stove's "The stove — nothing to cook" hides when you have no can (the burner knob below is the stove
  // then); the plain "sit" on a toilet hides (bathroom.js "Use the toilet" sits you on it). Only those two lines.
  function patch(id, fn) { let t = 0; A.tick(dt => { if ((t -= dt) > 0) return true; t = 1; const I = A.find.spots(id)[0]; if (!I) return true; if (!I.def._kb) { I.def._kb = 1; try { fn(I.def); } catch (e) { console.error('[kb] patch', e); } } return false; }); }
  patch('stove', d => { const cu = d.canUse; d.canUse = (G, P, c) => { const r = cu ? cu(G, P, c) : true; return typeof r === 'string' && /nothing to cook/i.test(r) ? false : r; }; });
  patch('microwave', d => { const cu = d.canUse; d.canUse = (G, P, c) => { const r = cu ? cu(G, P, c) : true; return typeof r === 'string' && /nothing to heat/i.test(r) && KB.has() ? false : r; }; });
  KB.patch = patch;

  // ================================================================ 1 · THE BURNER (every stove: Maple, the desert houses, the prison kitchen ...)
  // The knob turns under your fingers; a gas hob lights with a click and a blue ring (an electric one glows up red),
  // a real light on the pan. Left on with a pan on it while you're away: smoke, then a grease fire.
  const stoveOf = r => {
    const fy = r.floorY || 0, hob = fy + (r.hobY ?? r.y ?? 0.9), [fx, fz] = fw(r.yaw), lx = Math.cos(r.yaw), lz = -Math.sin(r.yaw);
    if (isMapleRec(r)) {   // the real burners and knobs: front-right burner, its knob on the backguard
      const H = r.house, b = HP(H, -5.45, -0.4), k = HP(H, -5.835, -0.41), kd = HP(H, -5.6, -0.41);
      return { burner: { x: b[0], y: fy + 0.912, z: b[1] }, knob: { x: k[0], y: fy + 0.975, z: k[1] }, kdir: [kd[0] - k[0], kd[1] - k[1]], gas: true, hob: fy + 0.9, H };
    }
    // anywhere else: the front-right burner, a knob on the front edge under it
    const b = { x: r.x - fx * 0.1 - lx * 0.15, y: hob + 0.012, z: r.z - fz * 0.1 - lz * 0.15 };
    return { burner: b, knob: { x: r.x - fx * 0.31 - lx * 0.15, y: hob - 0.07, z: r.z - fz * 0.31 - lz * 0.15 }, kdir: [-fx, -fz], gas: r.gas !== false, hob, H: r.house || null };
  };
  const STOVES = new Set();   // stove states with something going (burner on, a fire)
  const SS = new Map();       // stove record → its state (kept by record: the spot list can be rebuilt any time)
  const S_ = rec => { let st = SS.get(rec); if (!st) SS.set(rec, st = { rec, s: stoveOf(rec) }); return st; };
  function burnerOn(st, on) {
    const s = st.s, b = s.burner;
    if (on === !!st.on) return;
    st.on = on;
    if (!st.ring) {
      if (s.gas) { st.ring = new THREE.Group(); st.ring.add(new THREE.Mesh(GEO.flame, M.flame), new THREE.Mesh(GEO.flameTip, M.flameTip)); }
      else { st.coilM = M.coil.clone(); st.ring = new THREE.Mesh(GEO.coil, st.coilM); }
      st.ring.position.set(b.x, b.y, b.z); st.ring.visible = false; A.scene.add(st.ring);
      st.L = new THREE.PointLight(s.gas ? 0x6f9dff : 0xff5a20, 0, 2.6, 2); st.L.position.set(b.x, b.y + 0.14, b.z); A.world.addLight(st.L);
    }
    if (on) {
      st.ring.visible = true; st.heat = 0; STOVES.add(st);
      if (s.gas) { A.SND && A.SND.ignite && A.SND.ignite(V3(b.x, b.y, b.z)); st.hiss = A.sound('act/m_hiss_0', b, { gain: 0.07, ref: 1.2, loop: true, rate: 0.6, vary: 0 }); }
      st.fxKey = KB.fxOn('b', b, { g: s.gas ? 1 : 0 });
      st.onT = A.G.t; st.away = 0; st.warned = false;
    } else {
      st.ring.visible = false; st.L.intensity = 0; if (st.hiss) { st.hiss.stop(0.2); st.hiss = null; }
      KB.fxOff(st.fxKey); st.fxKey = null;
      if (st.sizzle) { st.sizzle.stop(0.6); st.sizzle = null; }
    }
  }
  function knobMesh(st) {
    const s = st.s;
    if (st.knob) return st.knob;
    const g = new THREE.Group(), inner = new THREE.Group(); inner.add(new THREE.Mesh(GEO.knob, M.knob), new THREE.Mesh(GEO.knobMark, M.knobMark)); g.add(inner);
    const d = tv.set(s.kdir[0], 0, s.kdir[1]).normalize();
    g.quaternion.setFromUnitVectors(UP, d); g.position.set(s.knob.x - d.x * 0.006, s.knob.y, s.knob.z - d.z * 0.006);
    A.scene.add(g); st.knob = g; st.knobIn = inner; return g;
  }
  function turnKnob(c, st, on, then) {
    const s = st.s, k = s.knob;
    knobMesh(st);
    c.face(k.x, k.z);
    c.hands(1, { x: k.x + s.kdir[0] * 0.03, y: k.y, z: k.z + s.kdir[1] * 0.03 }, { inT: 0.32, hold: 0.45, out: 0.3, curl: 0.55 });
    const a0 = st.knobIn.rotation.y, a1 = on ? -Math.PI * 0.75 : 0; let t = 0;
    c.later(() => { A.SND && A.SND.mech && A.SND.mech('switch', V3(k.x, k.y, k.z)); c.tick(dt => { t += dt; const e = Math.min(1, t / 0.35); st.knobIn.rotation.y = a0 + (a1 - a0) * e * e * (3 - 2 * e); return e < 1; }); }, 0.3);
    c.later(() => { burnerOn(st, on); if (then) then(); }, 0.55);
  }
  // one spot on every stove record, its point ON the knob (the record's point is the hob's middle)
  const onStoves = fn => W => A.find.furn('stove').map(f => { const r = f.rec || f, s = S_(r).s, p = fn(s); return { x: p.x, z: p.z, y: p.y - (r.floorY || 0), yaw: r.yaw, floorY: r.floorY || 0, rec: r }; });
  A.registerSpot({
    id: 'kitchen.burner', map: '*', radius: 1.5,
    where: onStoves(s => s.knob),
    label: c => S_(c.rec).on ? 'Turn the burner off' : 'Turn a burner on',
    sub: c => { const st = S_(c.rec); return st.fire ? 'it\'s on fire!' : st.on ? (st.pan && st.pan.visible ? 'don\'t walk off and leave it' : (st.s.gas ? 'a blue flame — it\'s on' : 'the ring\'s glowing red')) : 'the knob on the stove'; },
    canUse: (G, P, c) => { const st = S_(c.rec); if (st.busy) return false; if (!st.on && !st.s.gas && powerOut(c.world)) return 'No power for the hob.'; return true; },
    use(c) { const st = S_(c.rec); turnKnob(c, st, !st.on); },
  });
  function stoveReset(st) {
    st.on = false; st.busy = false; st.food = null; st.cook = 0; st.burnt = false; st.fire = 0; st.charred = false; st.doneSaid = false;
    if (st.ring) st.ring.visible = false; if (st.L) st.L.intensity = 0; if (st.hiss) st.hiss.stop(0.1); if (st.sizzle) st.sizzle.stop(0.1); st.hiss = st.sizzle = null;
    if (st.pan) { st.pan.removeFromParent(); st.pan = null; } if (st.knobIn) st.knobIn.rotation.y = 0; if (st.carton) { st.carton.removeFromParent(); st.carton = null; } if (st.fireL) st.fireL.intensity = 0; if (st.fireSnd) st.fireSnd.stop(0.1);
    KB.fxOff(st.fxKey); KB.fxOff(st.fireKey); KB.fxOff(st.smokeKey); st.fxKey = st.fireKey = st.smokeKey = null; STOVES.delete(st);
  }
  const burnerI = I => S_(I.rec);

  // ================================================================ 2 · EGGS: the carton from the fridge, the pan, the plate, the table, the sink
  const EGGS_PER_HOUSE = 6;
  const fridgeHouse = c => c.house || (A.world.houseAt ? A.world.houseAt(c.x, c.z, (c.floorY || 0) + 0.5) : null);
  const eggsLeft = H => EGGS_PER_HOUSE - ((saved().eggs || {})[H ? H.id : 'x'] || 0);
  const useEggs = (H, n) => { const s = saved(); s.eggs ||= {}; const k = H ? H.id : 'x'; s.eggs[k] = (s.eggs[k] || 0) + n; if (s.fresh && s.fresh[k]) s.fresh[k] = Math.max(0, s.fresh[k] - n); };   /* [w9] fresh: the coop's (pets.js) */
  const stale = G => G.phase === 'outbreak' && G.day > 3;   /* [w9] integration: the shop eggs are off by day 4 — the coop's fresh ones still fry */
  const eggsOk = (G, H) => stale(G) ? Math.min(eggsLeft(H), ((saved().fresh || {})[H ? H.id : 'x'] || 0)) : eggsLeft(H);
  A.registerSpot({
    id: 'kitchen.eggs', map: '*', radius: 1.5,
    where: W => W.containers.filter(c => c.kind === 'fridge' && !/sample|drink|bar/i.test(c.label || '')).map(c => ({ x: c.x, z: c.z, y: 0.95, yaw: c.stand ? c.stand.yaw : c.yaw || 0, floorY: c.floorY ?? (c.y > 2.4 ? c.y - 1.2 : 0), c, rec: { kind: 'fridge', H: fridgeHouse(c) } })),
    label: 'Take out the eggs', sub: c => `${eggsOk(c.G, c.rec.H)} ${stale(c.G) ? 'fresh ' : ''}left in the carton — fry them on the stove`,
    bias: 0.03,
    canUse: (G, P, c) => { if (KB.carry || othersHold()) return false; if (eggsOk(G, c.rec.H) < 2) return false;   /* [w9] (past day 3: only the coop's fresh eggs) */ const W = c.world; return (W.furn || []).some(r => r.kind === 'stove' && Math.hypot(r.x - c.spot.x, r.z - c.spot.z) < 12) ? true : false; },
    use(c) {
      const p = c.at, cc = c.c; c.face(p.x, p.z);
      c.hands(1, { x: p.x, y: p.y + 0.3, z: p.z }, { inT: 0.32, hold: 0.25, out: 0.3, curl: 0.9 });
      c.later(() => { if (cc && c.world.open(cc)) c.SND.opening && c.SND.opening('fridge', V3(cc.x, cc.y, cc.z)); }, 0.3);
      c.later(() => {
        c.hands(1, { x: p.x, y: p.y, z: p.z }, { inT: 0.3, hold: 0.1, out: 0.1, curl: 0.8 });
        c.later(() => { const n = eggsOk(c.G, c.rec.H); const m = makeCarton(n); KB.hold(c, 'carton', m, { H: c.rec.H, n }); c.sound('r/rummage', p, { n: 29, gain: 0.2, ref: 1.2 }); c.toast(`A carton of eggs — ${n} left. To the stove.`, 'grey', 'food'); }, 0.32);
      }, 0.75);
    },
  });
  // the hob: the pan and what's in it (its spot sits on the burner)
  A.registerSpot({
    id: 'kitchen.stove', map: '*', radius: 1.5,
    where: onStoves(s => ({ x: s.burner.x, y: s.burner.y + 0.05, z: s.burner.z })),
    label: c => { const st = burnerI(c.spot); if (st.fire) return 'Smother the fire with the lid!'; if (KB.has('carton')) return 'Fry the eggs'; if (st.food === 'eggs' && st.burnt) return 'Scrape out the burnt eggs'; if (st.food === 'eggs') return st.cook >= 12 ? 'Plate the eggs' : 'The eggs are frying…'; return 'The pan'; },
    sub: c => { const st = burnerI(c.spot); if (st.fire) return 'a grease fire — put it out before it spreads'; if (KB.has('carton')) return 'two eggs in a hot pan'; if (st.food === 'eggs' && st.burnt) return 'black. Ruined.'; if (st.food === 'eggs') return st.cook >= 12 ? (KB.has() ? 'put down what you\'re holding first' : 'onto a plate, then sit and eat') : 'not yet — the whites are still clear'; return ''; },
    bias: -0.02,
    canUse: (G, P, c) => {
      const st = burnerI(c.spot);
      if (st.busy) return false;
      if (st.fire) return true;
      if (KB.has('carton')) { if (!st.s || (!st.s.gas && powerOut(c.world))) return 'No power for the hob.'; if (st.food) return 'There\'s already something in the pan.'; return true; }
      if (st.food === 'eggs') { if (st.burnt) return true; if (st.cook < 12) return 'Not done yet.'; return KB.has() || othersHold() ? 'My hands are full.' : true; }
      return false;
    },
    use(c) {
      const st = burnerI(c.spot);
      if (st.fire) return smother(c, st);
      if (KB.has('carton')) return fry(c, st);
      if (st.food === 'eggs' && st.burnt) return scrape(c, st);
      if (st.food === 'eggs') return plateUp(c, st);
    },
  });
  function panOn(st) {
    const s = st.s;
    if (!st.pan) { st.pan = makePan(); st.pan.position.set(s.burner.x, s.burner.y + 0.012, s.burner.z); st.pan.rotation.y = st.rec.yaw + Math.PI / 2; }
    if (!st.pan.parent) A.scene.add(st.pan);
    st.pan.visible = true; return st.pan;
  }
  function fry(c, st) {
    const s = st.s, b = s.burner, K = KB.carry;
    st.busy = true;
    const h = c.pose('stand', { back: 0.5, leaveLabel: 'Step away', sub: 'let them fry', onLeave: () => { st.busy = false; } });
    const seq = () => {
      // the pan comes off the rail onto the burner in the left hand
      const pan = panOn(st), pk = V3(b.x, b.y + 0.35, b.z); pan.position.y = b.y + 0.35; pan.visible = true;
      const [hx, hz] = fw(st.rec.yaw); c.hands(-1, out => (out.set(pan.position.x - hx * 0.25, pan.position.y + 0.05, pan.position.z - hz * 0.25), true), { inT: 0.3, hold: 0.9, out: 0.3, curl: 0.95 });
      let t = 0; c.tick(dt => { t += dt; const e = Math.min(1, t / 0.6); pan.position.y = pk.y + (b.y + 0.012 - pk.y) * e * e * (3 - 2 * e); return e < 1; });
      c.later(() => c.sound('r/metal_hit', b, { n: 5, gain: 0.12, rate: 1.7, ref: 1.2 }), 0.62);
      // the carton down on the counter beside the stove
      c.later(() => {
        const [fx, fz] = fw(st.rec.yaw), lx = Math.cos(st.rec.yaw), lz = -Math.sin(st.rec.yaw);
        const cp = isMapleRec(st.rec) ? HP(st.rec.house, -5.65, -1.15) : [b.x - lx * 0.32 + fx * 0.05, b.z - lz * 0.32 + fz * 0.05];
        const cy = isMapleRec(st.rec) ? (st.rec.floorY || 0) + 0.9 : s.hob;
        c.hands(1, { x: cp[0], y: cy + 0.08, z: cp[1] }, { inT: 0.3, hold: 0.15, out: 0.25, curl: 0.8 });
        c.later(() => { const ca = KB.drop(true); if (!ca) return; if (st.carton && st.carton !== ca.mesh) st.carton.removeFromParent(); st.carton = ca.mesh; st.cartonH = ca.data.H; ca.mesh.position.set(cp[0], cy, cp[1]); ca.mesh.rotation.set(0, st.rec.yaw + Math.PI / 2, 0); ca.mesh.userData.lid.rotation.x = 0; ca.mesh.userData.lid.position.set(0, 0.05, -0.06); ca.mesh.userData.lid.rotation.x = -1.2; }, 0.3);
      }, 0.7);
      // the burner on (if it isn't)
      c.later(() => { if (!st.on) turnKnob(c, st, true); }, 1.3);
      // crack two eggs on the rim: both hands meet over the pan, pull apart, the egg drops in
      const eggs = st.pan.userData.eggs;
      for (let i = 0; i < 2; i++) {
        const t0 = 2.1 + i * 1.3;
        c.later(() => { if (!h.on) return; c.hands(0, { x: b.x, y: b.y + 0.16, z: b.z }, { inT: 0.25, hold: 0.35, out: 0.3, curl: 0.7 }); }, t0);
        c.later(() => { c.sound('r/crunch', b, { n: 7, gain: 0.1, rate: 2.2, ref: 1 }); const cm = st.carton; if (cm) { const vis = cm.userData.eggs.filter(e => e.visible); if (vis.length) vis[vis.length - 1].visible = false; } }, t0 + 0.3);
        c.later(() => { const e = eggs[i]; e.visible = true; let k = 0; c.tick(dt => { k += dt * 4; e.scale.setScalar(Math.min(1, 0.2 + k)); return k < 0.8; }); c.sound('act/mp_fry', b, { gain: 0.25, ref: 1.4 }); }, t0 + 0.55);
      }
      c.later(() => {
        useEggs(K && K.data.H, 2);
        st.food = 'eggs'; st.cook = 0; st.burnt = false; st.cleanT = 0;
        if (!st.sizzle && st.on) st.sizzle = c.sound('act/mp_sizzle', b, { gain: 0.3, ref: 1.6, loop: true, vary: 0 });
        c.think('Two eggs, sunny side up. Don\'t walk off.', 2.4);
        c.later(() => { st.busy = false; if (h.on) c.leave('code'); }, 0.8);
      }, 4.8);
    };
    seq(); void K;
  }
  function plateUp(c, st) {
    const b = st.s.burner;
    st.busy = true; c.face(b.x, b.z);
    const plate = makePlate('eggs'); A.scene.add(plate);
    const [fx, fz] = fw(c.S.yaw);
    plate.position.set(b.x - fx * 0.28, b.y + 0.05, b.z - fz * 0.28); plate.visible = true;
    c.hands(-1, out => (out.copy(plate.position), out.y += 0.02, true), { inT: 0.3, hold: 1.6, out: 0.3, curl: 0.8 });
    c.hands(1, { x: b.x, y: b.y + 0.08, z: b.z }, { inT: 0.35, hold: 0.9, out: 0.3, curl: 0.95 });
    for (const e of st.pan.userData.eggs) e.visible = false;
    c.later(() => { c.sound('r/metal_hit', b, { n: 5, gain: 0.08, rate: 2.0, ref: 1 }); for (const e of plate.userData.eggs) e.visible = true; }, 0.9);
    c.later(() => { st.food = null; st.cook = 0; if (st.sizzle) { st.sizzle.stop(0.5); st.sizzle = null; } KB.hold(c, 'plate', plate, { food: 'eggs', hot: A.G.t }); st.busy = false; c.toast('Fried eggs. Sit down at the table and eat.', 'good', 'food'); if (st.on) c.later(() => c.think('...and turn the burner off.', 2), 1.2); }, 1.6);
  }
  function scrape(c, st) {
    const b = st.s.burner;
    c.face(b.x, b.z); c.hands(1, { x: b.x, y: b.y + 0.06, z: b.z }, { inT: 0.3, hold: 0.8, out: 0.3, curl: 0.9 });
    c.later(() => { c.sound('act/m_scrape', b, { n: 6, gain: 0.2, rate: 1.6, ref: 1.2 }); for (const e of st.pan.userData.eggs) e.visible = false; st.food = null; st.burnt = false; st.cook = 0; KB.fxOff(st.smokeKey); st.smokeKey = null; c.think('Into the bin. What a waste.', 2); }, 0.5);
  }
  // a grease fire: the lid on the pan (both hands), the knob off; smoke rolls off it
  function smother(c, st) {
    const b = st.s.burner;
    st.busy = true; c.face(b.x, b.z);
    const lid = st.pan.userData.lid; lid.visible = true; lid.position.set(0, 0.45, 0);
    c.hands(0, out => (out.set(st.pan.position.x, st.pan.position.y + lid.position.y + 0.06, st.pan.position.z), true), { inT: 0.25, hold: 0.7, out: 0.3, curl: 0.8 });
    let t = 0; c.tick(dt => { t += dt; const e = Math.min(1, t / 0.5); lid.position.y = 0.45 + (0.05 - 0.45) * e; return e < 1; });
    c.later(() => {
      c.sound('r/metal_hit', b, { n: 5, gain: 0.3, rate: 1.4, ref: 1.6 }); c.sound('act/m_hiss', b, { n: 3, gain: 0.4, rate: 0.8, ref: 2 });
      fireOut(st, true);
      const fx = ZA().fx; if (fx && fx.smokePuff) fx.smokePuff(V3(b.x, b.y + 0.15, b.z), 6, 0.6, 0.25);
      c.toast('Fire\'s out. That was close.', 'good', 'fire');
    }, 0.5);
    c.later(() => { st.busy = false; if (st.on) turnKnob(c, st, false); }, 0.95);
  }
  function fireOut(st, smothered) { st.fire = 0; if (st.fireL) st.fireL.intensity = 0; KB.fxOff(st.fireKey); st.fireKey = null; if (st.fireSnd) { st.fireSnd.stop(0.6); st.fireSnd = null; }
    if (st.pan) { for (const e of st.pan.userData.eggs) { e.userData.wm.color.set(0x15110e); e.userData.y.visible = false; } }
    st.charred = true; if (!smothered) st.food = null;
  }
  // every frame: the burners that are on — cook the eggs, count how long it's been left, smoke, fire
  const SAFE_AWAY = 6;
  function stoveTick(dt) {
    if (!STOVES.size) return;
    const P = A.P, G = A.G, fx = ZA().fx;
    for (const st of [...STOVES]) {
      const s = st.s;
      if (!st.on && !st.fire) { STOVES.delete(st); continue; }
      const b = s.burner;
      // the ring: a little flicker (gas) or the coil glowing up (electric); the light follows it
      st.heat = Math.min(1, (st.heat || 0) + dt / (s.gas ? 0.25 : 4));
      if (st.on && st.ring) { if (s.gas) st.ring.scale.setScalar(1 + Math.sin(G.t * 31) * 0.04); else st.coilM.emissiveIntensity = st.heat * 1.6; st.L.intensity = (s.gas ? 0.8 : 0.9 * st.heat) * (0.92 + Math.random() * 0.08); }
      // are you here to watch it? (the same house, within a few metres)
      const away = !P || !P.alive || Math.hypot(P.s.pos.x - b.x, P.s.pos.z - b.z) > SAFE_AWAY || Math.abs((P.s.gy || 0) - (st.rec.floorY || 0)) > 1.5;
      st.away = away ? (st.away || 0) + dt : 0;
      if (away && st.on && !st.warned && P && Math.hypot(P.s.pos.x - b.x, P.s.pos.z - b.z) > 14) { st.warned = true; A.think('Wait — did I leave the stove on?', 2.6); }
      // the eggs: whites set (12 s), then brown, then burn (smoke), then the fat catches
      if (st.on && st.food === 'eggs' && st.pan) {
        st.cook += dt;
        const k = clamp(st.cook / 12, 0, 1), over = clamp((st.cook - 40) / 20, 0, 1);
        for (const e of st.pan.userData.eggs) { if (!e.visible) continue; const wm = e.userData.wm; wm.opacity = 0.35 + k * 0.65; wm.transparent = wm.opacity < 0.99; wm.depthWrite = !wm.transparent; wm.color.setRGB(0.95 - over * 0.8, 0.94 - over * 0.84, 0.89 - over * 0.85); }
        if (st.cook > 12 && !st.doneSaid && !away) { st.doneSaid = true; A.think('Eggs are done.', 1.6); }
        if (st.cook > 55 && !st.burnt) { st.burnt = true; st.smokeKey = KB.fxOn('s', { x: b.x, y: b.y + 0.2, z: b.z }); if (!away) A.think('They\'re burning!', 1.8); }
      }
      if (st.burnt && st.on && fx && fx.smokePuff && (st.puffT = (st.puffT || 0) - dt) <= 0) { st.puffT = mobile() ? 0.7 : 0.35; fx.smokePuff(tv.set(b.x, b.y + 0.12, b.z), 1, 0.35, 0.22); }
      // FIRE: burnt eggs left on the heat, or a pan left on a lit burner a long while with nobody there
      if (st.on && !st.fire && !st.charred && st.pan && st.pan.visible && ((st.burnt && st.cook > 80) || st.away > 150)) igniteStove(st);   /* (a pan that's burned once is done: no second fire) */
      if (st.fire) {
        st.fire += dt;
        const p = tv.set(b.x, b.y + 0.06, b.z);
        if (fx && fx.flames && (!mobile() || Math.random() < 0.5)) fx.flames(p, 0.18, 1);
        if (fx && fx.smokePuff && (st.puffT = (st.puffT || 0) - dt) <= 0) { st.puffT = mobile() ? 0.6 : 0.3; fx.smokePuff(tv2.set(b.x, b.y + 0.5, b.z), 1, 0.5, 0.12); }
        if (st.fireL) st.fireL.intensity = 2.6 * (0.8 + Math.random() * 0.4);
        if ((st.fsT = (st.fsT || 0) - dt) <= 0) { st.fsT = 0.5; A.SND && A.SND.fireLoop && A.SND.fireLoop(V3(b.x, b.y + 0.2, b.z), 0.5); }
        if ((st.fnT = (st.fnT || 0) - dt) <= 0) { st.fnT = 4; A.noise(V3(b.x, b.y, b.z), 12); }
        // too close: it burns
        if (P && P.alive && Math.hypot(P.s.pos.x - b.x, P.s.pos.z - b.z) < 0.55 && (st.hurtT = (st.hurtT || 0) - dt) <= 0) { st.hurtT = 1; try { ZA().damage(P, 3, null, { fire: true, part: 'body' }); } catch { } }
        if (st.fire > 60) { fireOut(st, false); burnerOn(st, false); A.think('The fire\'s burned itself out. The pan\'s ruined.', 2.4); }
      }
    }
  }
  function igniteStove(st) {
    const b = st.s.burner;
    st.fire = 0.001; st.charred = true;
    if (!st.fireL) { st.fireL = new THREE.PointLight(0xff8a30, 0, 5, 2); st.fireL.position.set(b.x, b.y + 0.35, b.z); A.world.addLight(st.fireL); }
    st.fireKey = KB.fxOn('f', b);
    A.SND && A.SND.ignite && A.SND.ignite(V3(b.x, b.y, b.z));
    A.noise(V3(b.x, b.y, b.z), 16);
    const P = A.P; if (P && Math.hypot(P.s.pos.x - b.x, P.s.pos.z - b.z) < 25) A.toast('Fire on the stove! Get the lid on it!', 'bad', 'fire');
  }

  // ---- the table: sit down and eat (a plate in your hand), then take the plate to the sink -------------------------
  const PLATES = [];   // { mesh, x, y, z, floorY, dirty, table }
  const chairFor = r => { const P = A.P; let best = null, bd = 1e9; for (const ch of A.find.furn('chair')) { if (Math.abs((ch.floorY || 0) - (r.floorY || 0)) > 0.5 || Math.hypot(ch.x - r.x, ch.z - r.z) > 1.7) continue; const d = P ? Math.hypot(ch.x - P.s.pos.x, ch.z - P.s.pos.z) : 0; if (d < bd) { bd = d; best = ch; } } return best; };   /* (the chair on your side of the table) */
  A.registerSpot({
    id: 'kitchen.table', map: '*', radius: 1.9,
    /* (the point a hand above the top: the top itself is solid, the line of sight would stop on it) */
    where: () => A.find.furn('table').map(f => { const r = f.rec || f; return { x: r.x, z: r.z, y: (r.y || 0.77) + 0.2, yaw: r.yaw, floorY: r.floorY || 0, rec: r }; }),
    bias: () => KB.has('plate') || (!KB.carry && PLATES.length) ? -0.2 : 0,   /* (a plate in your hand: the table wins over the things on it) */
    label: c => KB.has('plate') ? (chairFor(c.rec) ? 'Sit down and eat' : 'Eat at the table') : 'Clear your plate',
    sub: c => KB.has('plate') ? 'a hot meal: more food, and you heal for a while' : 'take it to the sink',
    canUse: (G, P, c) => { if (c.state.busy) return false; if (KB.has('plate')) return true; return !KB.carry && !othersHold() && PLATES.some(q => q.table === c.rec && q.dirty) ? true : false; },
    use(c) { if (KB.has('plate')) return eatAt(c); clearPlate(c); },
    reset(I) { I.state.busy = false; },
  });
  function eatAt(c) {
    const r = c.rec, st = c.state, ch = chairFor(r), fy = r.floorY || 0, ty = fy + (r.y || 0.77);
    const K = KB.carry; if (!K) return;
    st.busy = true;
    const seat = ch ? { x: ch.x, z: ch.z } : { x: c.S.pos.x, z: c.S.pos.z };
    const yaw = ch ? ch.yaw : Math.atan2(r.x - c.S.pos.x, r.z - c.S.pos.z);
    const [fx, fz] = fw(yaw);
    // the plate's place: on the table in front of you (clamped onto the top)
    const dTable = Math.hypot(r.x - seat.x, r.z - seat.z);
    const k = Math.min(ch ? 0.46 : 0.42, dTable * 0.85), px = seat.x + fx * k, pz = seat.z + fz * k;
    const pl = K.mesh;
    const stand = ch ? { x: ch.x - fx * 0.55, z: ch.z - fz * 0.55 } : null;
    let t = 0, bites = 0, done = false;
    const mouth = out => { const B = c.S.B.Head; if (!B) return false; B.getWorldPosition(out); out.y -= 0.09; out.x += fx * 0.09; out.z += fz * 0.09; return true; };
    const finish = () => {
      if (done) return; done = true; st.busy = false;
      if (KB.carry && KB.carry.mesh === pl) return;   /* (got up before it was down: still in your hand) */
      const ate = bites >= 4;
      PLATES.push({ mesh: pl, x: px, z: pz, y: ty, table: r, dirty: true });
      if (ate) { pl.userData.smear.visible = true; for (const e of pl.userData.eggs) e.visible = false; }
    };
    const h = c.pose(ch ? 'sit' : 'lean', {
      at: ch ? { x: ch.x, z: ch.z, y: ch.y, yaw: ch.yaw, floorY: ch.floorY || 0 } : { x: r.x, z: r.z, y: r.y || 0.77, yaw, floorY: fy }, back: 0.5, bend: 0.2,
      stand, hands: 'free', leaveLabel: 'Get up', sub: 'eat first — it\'s hot',
      onLeave: finish,
      update(dt) {
        t += dt;
        if (t > 0.8 && t < 1.0 && KB.carry && KB.carry.mesh === pl) {   // set the plate down
          KB.drop(true); pl.position.set(px, ty + 0.002, pz); pl.rotation.set(0, yaw, 0);
          c.hands(1, { x: px, y: ty + 0.04, z: pz }, { inT: 0.01, hold: 0.15, out: 0.3, curl: 0.6 });
          c.sound('r/glass', { x: px, y: ty, z: pz }, { n: 7, gain: 0.05, rate: 1.8, ref: 1 });
        }
        // four forkfuls: down to the plate, up to the mouth, chew
        const d = t - 1.5;
        if (d > 0 && bites < 4) {
          const ph = d - bites * 2.0;
          if (ph >= 0 && ph < 0.05) c.hands(1, { x: px, y: ty + 0.05, z: pz }, { inT: 0.35, hold: 0.1, out: 0.01, curl: 0.95 });
          if (ph >= 0.5 && ph < 0.55) { c.hands(1, mouth, { inT: 0.35, hold: 0.4, out: 0.35, curl: 0.95 }); const e = pl.userData.eggs[Math.floor(bites / 2)]; if (e) e.scale.setScalar(bites % 2 ? 0.01 : 0.55); }
          if (ph >= 0.9 && ph < 0.95) { c.SND.eat && c.SND.eat(); }
          if (ph >= 1.9) { bites++; if (bites === 4) meal(c, K.data); }
        }
        if (bites >= 4 && t > 1.5 + 8.6 && h && h.on) { finish(); c.leave('code'); }
      },
    });
  }
  function meal(c, d) {
    const G = c.G, hot = d && d.hot != null && G.t - d.hot < 240;
    G.food = Math.min(100, G.food + (hot ? 34 : 22)); G.water = Math.min(100, G.water + 2);
    if (hot) { G.healQ = (G.healQ || 0) + 10; c.buff('hotmeal', 90, { label: 'Hot meal', icon: '🍳', heal: 0.22, stamina: 2 }); }
    c.toast(hot ? pick(['Hot eggs at a real table. Like a normal Saturday.', 'Fried eggs, still hot. The best thing all week.']) : 'Cold eggs. Still food.', 'good', 'food');
  }
  function clearPlate(c) {
    const q = PLATES.find(q2 => q2.table === c.rec && q2.dirty); if (!q) return;
    c.face(q.x, q.z);
    c.hands(1, { x: q.x, y: q.y + 0.03, z: q.z }, { inT: 0.35, hold: 0.15, out: 0.1, curl: 0.8 });
    c.later(() => { PLATES.splice(PLATES.indexOf(q), 1); KB.hold(c, 'dirty', q.mesh, {}); c.sound('r/glass', q, { n: 7, gain: 0.05, rate: 1.9, ref: 1 }); }, 0.4);
  }

  // ---- the sink: wash the plate / fill your bottle --------------------------------------------------------------
  const RACK = [];   // washed plates stood in the rack (Maple) or by the sink
  const TSM = new Map(), TS = rec => { let st = TSM.get(rec); if (!st) TSM.set(rec, st = {}); return st; };
  A.registerSpot({
    id: 'kitchen.tap', map: '*', radius: 1.45,
    /* (on the tap itself: a hand-width off the bowl's middle, where the common "drink" spot is) */
    where: () => A.find.furn(['sink', 'basin']).map(f => { const r = f.rec || f, t = KB.tapOf(r); return { x: t.x, z: t.z, y: t.y - (r.floorY || 0), yaw: r.yaw, floorY: r.floorY || 0, rec: r }; }),
    label: c => KB.has('dirty') ? 'Wash the plate' : 'Fill your bottle at the tap',
    sub: c => KB.has('dirty') ? 'and stand it in the rack' : 'clean water to take with you',
    bias: () => KB.has('dirty') ? -0.2 : -0.08,
    canUse: (G, P, c) => { if (TS(c.rec).busy) return false; if (c.rec.dry) return false; if (KB.has('dirty')) return c.rec.kind === 'sink' ? true : false; return !KB.carry && !othersHold() && (G.inv.bottle || 0) > 0 ? true : false; },
    use(c) { if (KB.has('dirty')) washPlate(c); else fillBottle(c); },
  });
  function tapReset() { for (const st of TSM.values()) { st.busy = false; if (st.wm) st.wm.visible = false; if (st.snd) st.snd.stop(0.1); st.snd = null; KB.fxOff(st.wKey); st.wKey = null; if (st.bot) st.bot.visible = false; } }
  function tapRun(c, on) {
    const st = TS(c.rec), r = c.rec, tap = KB.tapOf(r);
    if (on) { c.SND.mech && c.SND.mech('switch', V3(tap.x, tap.y, tap.z)); st.snd = c.sound('act/d_pour', tap, { gain: 0.55, ref: 1.6, loop: true, vary: 0 }); const len = Math.max(0.1, tap.y - 0.03 - KB.bowlY(r)); KB.stream(st, { x: tap.x, y: tap.y - 0.03, z: tap.z }, len); st.wKey = KB.fxOn('w', { x: tap.x, y: tap.y - 0.03, z: tap.z }, { l: R1(len) }); }
    else { if (st.snd) { st.snd.stop(0.3); st.snd = null; } if (st.wm) st.wm.visible = false; KB.fxOff(st.wKey); st.wKey = null; c.SND.mech && c.SND.mech('switch', V3(tap.x, tap.y, tap.z)); }
  }
  function washPlate(c) {
    const st = TS(c.rec), r = c.rec, tap = KB.tapOf(r), K = KB.carry; if (!K) return;
    st.busy = true; c.face(tap.x, tap.z);
    const pl = K.mesh, under = { x: tap.x, y: tap.y - 0.17, z: tap.z };
    let t = 0, on = false;
    const h = c.pose('lean', { bend: 0.3, back: 0.5, leaveLabel: 'Step back', onLeave: () => { if (on) tapRun(c, false); on = false; st.busy = false; } });
    c.hands(1, tap, { inT: 0.35, hold: 0.2, out: 0.3, curl: 0.7 });
    c.later(() => { if (!h.on) return; tapRun(c, true); on = true; KB.drop(true); }, 0.45);
    c.tick(dt => {
      if (!h.on) { if (!KB.carry && !st.racked) { pl.rotation.set(0, 0, 0); KB.hold(c, 'dirty', pl, {}); } return false; }
      t += dt;
      if (t > 0.5 && t < 5) {   // the plate under the water in the left hand, the right hand scrubbing round it
        pl.position.set(under.x, under.y - 0.02, under.z); pl.rotation.set(-0.5, c.S.yaw, 0);
        c.hands(-1, out => (out.set(under.x + Math.cos(c.S.yaw) * 0.1, under.y - 0.02, under.z - Math.sin(c.S.yaw) * 0.1), true), { inT: 0.05, hold: 0.06, out: 0.2, curl: 0.6 });
        c.hands(1, out => (out.set(under.x + Math.cos(t * 8) * 0.05, under.y + 0.01, under.z + Math.sin(t * 8) * 0.05), true), { inT: 0.05, hold: 0.06, out: 0.2, curl: 0.5 });
        if (t > 2.5) pl.userData.smear.visible = false;
      }
      if (t >= 5 && on) { tapRun(c, false); on = false; }
      if (t >= 5.3) {   // into the rack
        const rp = A.map === 'maple' && r.house && r.house.rooms && r.kind === 'sink' ? HP(r.house, -0.24 + (RACK.length % 3) * 0.05, -4.62) : null;
        const fy = r.floorY || 0, ry = rp ? fy + 1.03 : fy + (r.y || 0.9) + 0.13;
        const p = rp || (() => { const lx = Math.cos(r.yaw), lz = -Math.sin(r.yaw); return [r.x + lx * 0.45, r.z + lz * 0.45]; })();
        c.hands(1, { x: p[0], y: ry, z: p[1] }, { inT: 0.3, hold: 0.15, out: 0.3, curl: 0.8 });
        c.later(() => { pl.position.set(p[0], rp ? ry : ry - 0.11, p[1]); pl.rotation.set(Math.PI / 2 - 0.12, r.yaw + Math.PI / 2, 0, 'YXZ'); pl.userData.smear.visible = false; for (const e of pl.userData.eggs) e.visible = false; RACK.push(pl); st.racked = true; c.sound('r/glass', { x: p[0], y: ry, z: p[1] }, { n: 7, gain: 0.06, rate: 1.7, ref: 1 }); st.busy = false; c.think('Clean. Somebody raised me right.', 2); c.later(() => h.on && c.leave('code'), 0.3); }, 0.35);
        return false;
      }
      return true;
    });
    st.racked = false;
  }
  function fillBottle(c) {
    const st = TS(c.rec), r = c.rec, tap = KB.tapOf(r);
    st.busy = true; c.face(tap.x, tap.z);
    if (!st.bot) st.bot = makeBottle(); const bot = st.bot; A.scene.add(bot); bot.visible = false; bot.userData.w.scale.y = 0.001;
    const h = c.pose('lean', { bend: 0.28, back: 0.5, leaveLabel: 'Step back', onLeave: () => { if (st.wm && st.wm.visible) tapRun(c, false); st.busy = false; bot.visible = false; } });
    const under = { x: tap.x, y: tap.y - 0.29, z: tap.z };
    // the bottle out of the pack into the left hand, under the spout; the right hand on the tap
    c.later(() => { if (!h.on) return; bot.visible = true; c.sound('r/rummage', under, { n: 29, gain: 0.15, ref: 1 }); }, 0.3);
    c.hands(-1, out => (out.set(under.x, under.y + 0.06, under.z), true), { inT: 0.4, hold: 3.6, out: 0.3, curl: 0.95 });
    let t = 0; c.tick(dt => {
      if (!h.on) return false; t += dt;
      const B = c.S.B.LeftHand; if (B && bot.visible) { B.getWorldPosition(handP); bot.position.set(handP.x, handP.y - 0.07, handP.z); bot.rotation.set(0, c.S.yaw, 0); }
      if (t > 0.9 && t < 3.6) bot.userData.w.scale.y = clamp((t - 0.9) / 2.6, 0.001, 1) * 0.15;
      return t < 4.4;
    });
    c.later(() => { if (!h.on) return; c.hands(1, tap, { inT: 0.3, hold: 0.2, out: 0.3, curl: 0.7 }); }, 0.3);
    c.later(() => { if (!h.on) return; tapRun(c, true); if (st.wm) st.wm.scale.y = Math.max(0.05, tap.y - 0.03 - (under.y + 0.21)); }, 0.75);
    c.later(() => { if (!h.on) return; c.hands(1, tap, { inT: 0.3, hold: 0.2, out: 0.3, curl: 0.7 }); }, 3.4);
    c.later(() => { if (!h.on) return; tapRun(c, false); }, 3.7);
    c.later(() => {
      if (!h.on) return; st.busy = false;
      if ((c.G.inv.bottle || 0) > 0) { c.G.inv.bottle--; c.addItem('water', 1); c.sound('act/j_plop', under, { n: 2, gain: 0.1, rate: 1.6, ref: 1 }); c.toast('Filled a bottle of water', 'good', 'water'); }
      bot.visible = false; c.leave('code');
    }, 4.3);
  }

  // ================================================================ 3 · THE TOASTER (Maple: on the side counter)
  // Two slices from the bread bag into the slots, the lever down (it goes down), the slots glow orange, then POP.
  const BREAD_PER_HOUSE = 3;
  const T = { set: null, H: null, on: false, t: 0, ready: false, snd: null };
  const toasterAt = H => { const [x, z] = HP(H, -5.7, -3.6), [lx, lz] = HP(H, -5.7, -3.6 + 0.185); return { x, z, y: 1.181, lever: { x: lx, y: 1.1, z: lz }, yaw: HY(H, 0, 1), face: HY(H, -1, 0) }; };
  function toasterSet(H) {
    const ta = toasterAt(H);
    if (!T.set) {
      const g = new THREE.Group(), lever = new THREE.Mesh(GEO.lever, M.black), slices = [], glows = [];
      g.add(lever);
      for (const o of [-0.045, 0.045]) {
        const s = new THREE.Group(), body = new THREE.Mesh(GEO.slice, new THREE.MeshStandardMaterial({ color: 0xe8d2a0, roughness: 0.9 })); s.add(body); s.userData.m = body.material; s.visible = false; g.add(s); slices.push(s); s.userData.o = o;
        const gl = new THREE.Mesh(GEO.slotGlow, M.slot.clone()); gl.position.set(o, -0.003, 0); g.add(gl); glows.push(gl);
      }
      T.set = { g, lever, slices, glows }; A.scene.add(g);
    }
    if (T.H !== H) {   // move the set onto this house's toaster
      T.H = H; T.on = false; T.ready = false; T.t = 0;
      const S = T.set; S.g.position.set(ta.x, ta.y, ta.z); S.g.rotation.set(0, ta.yaw, 0);
      S.lever.position.set(0, 1.1 - ta.y, 0.185 * 1.0); for (const s of S.slices) { s.visible = false; s.position.set(s.userData.o, 0.02, 0); s.rotation.set(0, Math.PI / 2, 0); s.userData.m.color.set(0xe8d2a0); } for (const gl of S.glows) gl.material.opacity = 0;
    }
    return T.set;
  }
  const breadLeft = H => BREAD_PER_HOUSE - ((saved().bread || {})[H.id] || 0);
  A.registerSpot({
    id: 'kitchen.toast', map: 'maple', radius: 1.4,
    where: W => A.find.furn('stove').filter(r => r.house && r.house.rooms && !r.all).map(r => { const ta = toasterAt(r.house); return { x: ta.x, z: ta.z, y: ta.y - 0.06, yaw: ta.face, floorY: 0, rec: { kind: 'toaster', H: r.house } }; }),
    label: c => T.H === c.rec.H && T.ready ? 'Take the toast' : T.H === c.rec.H && T.on ? 'Toasting…' : 'Make some toast',
    sub: c => T.H === c.rec.H && T.ready ? 'golden brown' : T.H === c.rec.H && T.on ? 'wait for the pop' : `${breadLeft(c.rec.H)} slices' worth left in the bag`,
    canUse: (G, P, c) => {
      if (c.state.busy) return false;
      if (T.H === c.rec.H && T.ready) return KB.carry || othersHold() ? 'My hands are full.' : true;
      if (T.H === c.rec.H && T.on) return 'Wait for it to pop.';
      if (breadLeft(c.rec.H) <= 0) return false;
      if (KB.carry) return false;
      if (powerOut(c.world)) return 'No power. No toast.';
      if (G.phase === 'outbreak' && G.day > 4) return 'The bread\'s gone green.';
      return true;
    },
    use(c) { if (T.H === c.rec.H && T.ready) takeToast(c); else makeToast(c); },
    reset() { if (T.set) { T.H = null; T.on = false; T.ready = false; for (const s of T.set.slices) s.visible = false; for (const gl of T.set.glows) gl.material.opacity = 0; } if (T.snd) T.snd.stop(0.1); },
  });
  function makeToast(c) {
    const H = c.rec.H, S = toasterSet(H), ta = toasterAt(H), st = c.state;
    st.busy = true; c.face(ta.x, ta.z);
    const h = c.pose('stand', { back: 0.5, leaveLabel: 'Step away', sub: 'it\'ll pop by itself', onLeave: () => { st.busy = false; } });
    // the slices: picked up from the bag, held up over the slots, dropped in
    const top = V3(ta.x, ta.y + 0.2, ta.z);
    c.hands(0, top, { inT: 0.4, hold: 0.5, out: 0.3, curl: 0.8 });
    c.later(() => { for (const s of S.slices) { s.visible = true; s.position.y = 0.17; s.userData.m.color.set(0xe8d2a0); } c.sound('act/mp_paper', top, { gain: 0.12, rate: 1.4, ref: 1 }); }, 0.35);
    c.later(() => { let t = 0; c.tick(dt => { t += dt; const e = Math.min(1, t / 0.3); for (const s of S.slices) s.position.y = 0.17 + (-0.115 - 0.17) * e * e; return e < 1; }); }, 0.85);
    // the lever: thumb on it, pushed down (it really goes down) with a click; the slots glow
    const lv = ta.lever, ly0 = 1.1 - ta.y;
    c.later(() => c.hands(1, out => { S.lever.getWorldPosition(out); out.y += 0.02; return true; }, { inT: 0.3, hold: 0.5, out: 0.3, curl: 0.4 }), 1.2);
    c.later(() => { let t = 0; c.tick(dt => { t += dt; const e = Math.min(1, t / 0.25); S.lever.position.y = ly0 - 0.07 * e; return e < 1; }); c.SND.mech && c.SND.mech('switch', V3(lv.x, lv.y, lv.z)); c.sound('r/metal_hit', lv, { n: 5, gain: 0.06, rate: 2.4, ref: 1 }); }, 1.5);
    c.later(() => {
      const s2 = saved(); s2.bread ||= {}; s2.bread[H.id] = (s2.bread[H.id] || 0) + 1;
      T.on = true; T.t = 0; T.ready = false; st.busy = false; T.snd = c.sound('act/microwave', ta, { gain: 0.05, rate: 1.6, ref: 1, loop: true, vary: 0 });
      c.later(() => h.on && c.leave('code'), 0.5);
    }, 1.8);
  }
  function toastTick(dt) {
    if (!T.on || !T.set) return;
    T.t += dt; const S = T.set, k = Math.min(1, T.t / 9);
    for (const gl of S.glows) gl.material.opacity = Math.min(0.9, T.t / 2) * (0.85 + Math.random() * 0.15);
    for (const s of S.slices) s.userData.m.color.setRGB(0.91 - k * 0.27, 0.82 - k * 0.36, 0.63 - k * 0.42);
    if (T.t >= 9) {   // POP
      T.on = false; T.ready = true; if (T.snd) { T.snd.stop(0.1); T.snd = null; }
      for (const gl of S.glows) gl.material.opacity = 0;
      const ta = toasterAt(T.H); A.SND && A.SND.popClack && A.SND.popClack(V3(ta.x, ta.y, ta.z), true); A.sound('r/metal_hit', ta, { n: 5, gain: 0.1, rate: 2.2, ref: 1.2 });
      let t = 0; const ly0 = 1.1 - ta.y; A.tick(d2 => { t += d2; const e = Math.min(1, t / 0.35); const y = e < 0.5 ? -0.115 + 0.195 * (e / 0.5) : 0.08 - 0.125 * ((e - 0.5) / 0.5); for (const s of S.slices) s.position.y = y; S.lever.position.y = ly0 - 0.07 + 0.07 * Math.min(1, e * 3); return e < 1; });
    }
  }
  function takeToast(c) {
    const S = T.set, ta = toasterAt(T.H);
    c.face(ta.x, ta.z);
    c.hands(0, { x: ta.x, y: ta.y + 0.08, z: ta.z }, { inT: 0.3, hold: 0.2, out: 0.3, curl: 0.85 });
    c.later(() => {
      T.ready = false;
      const s = S.slices[0]; S.slices[1].visible = false;
      // one slice in your hand to your mouth (the other one's for later — it's in your hand too, then gone)
      let t = 0; c.anim('Consume', { up: true });
      c.tick(dt => { t += dt; const B = c.S.B.RightHand; if (B && s.visible) { B.getWorldPosition(handP); s.parent.worldToLocal(tv.copy(handP)); s.position.copy(tv); } if (t > 1.9) { s.visible = false; return false; } return true; });
      c.later(() => { c.sound('r/crunch', null, { n: 7, gain: 0.35, rate: 1.1 }); }, 0.8);
      c.later(() => { c.sound('r/crunch', null, { n: 7, gain: 0.3, rate: 1.2 }); c.G.food = Math.min(100, c.G.food + 12); c.G.water = Math.max(0, c.G.water - 2); c.toast(pick(['Hot buttered toast. Well — hot toast.', 'Toast. Crunchy, warm, perfect.']), 'good', 'food'); }, 1.4);
    }, 0.35);
  }

  // ================================================================ 4 · THE TRASH (Maple: a pedal bin in every kitchen → the wheelie bin by the porch)
  // Three instanced meshes for all the houses (bins, lids, the full bags inside): three draw calls in all.
  const BINS = { list: [], W: null, body: null, lid: null, heap: null, liner: null, pedal: null };
  const binLocal = [-5.66, -4.66];
  A.onBuild('maple', K => {
    const W = A.world; BINS.list = []; BINS.W = W;
    for (const r of (W.furn || []).filter(f => f.kind === 'stove' && f.house && f.house.rooms && !f.all)) {
      const H = r.house, [x, z] = HP(H, binLocal[0], binLocal[1]), yaw = HY(H, 1, 0.35);
      BINS.list.push({ H, x, z, yaw, open: 0, target: 0, full: true });
      try { K.solid(x, z, 0.17, 0.17, yaw, 0.48, 'metal'); } catch (e) { console.error('[kb] bin solid', e); }
    }
  });
  function binsBuild() {
    const W = A.world; if (!W || BINS.body && BINS.W === W && BINS.built) return;
    if (BINS.W !== W) return;
    for (const k of ['body', 'lid', 'heap', 'liner', 'pedal']) if (BINS[k]) { BINS[k].removeFromParent(); BINS[k] = null; }
    const n = BINS.list.length; BINS.built = true; if (!n) return;
    BINS.body = new THREE.InstancedMesh(GEO.bin, M.steel, n); BINS.lid = new THREE.InstancedMesh(GEO.binLid, M.steel, n); BINS.heap = new THREE.InstancedMesh(GEO.heap, M.bag, n); BINS.liner = new THREE.InstancedMesh(GEO.liner, M.bag, n); BINS.pedal = new THREE.InstancedMesh(GEO.pedal, M.black, n);
    for (const k of ['body', 'lid', 'heap', 'liner', 'pedal']) { BINS[k].castShadow = k === 'body'; BINS[k].receiveShadow = true; A.scene.add(BINS[k]); }
    const tr = saved().trash || {};
    BINS.list.forEach((b, i) => { b.full = !tr[b.H.id]; binMatrices(b, i); });
  }
  const mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), qA = new THREE.Quaternion(), qB = new THREE.Quaternion(), vA = V3(), sOne = V3(1, 1, 1), XAX = V3(1, 0, 0);
  function binMatrices(b, i) {
    qA.setFromAxisAngle(UP, b.yaw);
    BINS.body.setMatrixAt(i, mA.compose(vA.set(b.x, 0, b.z), qA, sOne));
    BINS.liner.setMatrixAt(i, mA.compose(vA.set(b.x, 0.435, b.z), qA, sOne));
    BINS.heap.setMatrixAt(i, mA.compose(vA.set(b.x, 0.38, b.z), qA, b.full ? sOne : tv.set(0.001, 0.001, 0.001)));
    const [fx, fz] = fw(b.yaw);
    BINS.pedal.setMatrixAt(i, mA.compose(vA.set(b.x + fx * 0.17, 0.035 + (b.open > 0 ? -0.015 : 0), b.z + fz * 0.17), qA, sOne));
    // the lid hinges at the back: hinge point, then the lid's own frame (its geometry sits forward of the hinge)
    qB.setFromAxisAngle(XAX, -b.open * 1.5); qB.premultiply(qA);
    mA.compose(vA.set(b.x - fx * 0.162, 0.44, b.z - fz * 0.162), qB, sOne);
    BINS.lid.setMatrixAt(i, mA);
    for (const k of ['body', 'lid', 'heap', 'liner', 'pedal']) BINS[k].instanceMatrix.needsUpdate = true;
  }
  function binTick(dt) {
    if (!BINS.list.length || BINS.W !== A.world) return;
    if (!BINS.built) binsBuild();
    if ((BINS.chk = (BINS.chk || 0) - dt) <= 0 && BINS.body) { BINS.chk = 1; const tr = saved().trash || {}; BINS.list.forEach((b, i) => { const f = !tr[b.H.id]; if (f !== b.full && !(KB.has('bag') && KB.carry.data.H === b.H)) { b.full = f; binMatrices(b, i); } }); }
    BINS.list.forEach((b, i) => { if (b.open !== b.target) { b.open = b.target > b.open ? Math.min(b.target, b.open + dt * 4) : Math.max(b.target, b.open - dt * 2.5); binMatrices(b, i); } });
  }
  const binOf = I => BINS.list.find(b => b.H === I.rec.H) || null;
  A.registerSpot({
    id: 'kitchen.trash', map: 'maple', radius: 1.4,
    where: () => BINS.list.map(b => ({ x: b.x, z: b.z, y: 0.45, yaw: b.yaw + Math.PI, floorY: 0, rec: { kind: 'kbin', H: b.H } })),
    label: c => KB.has(['dirty', 'plate']) ? 'Scrape the plate into the bin' : 'Take out the trash', sub: c => KB.has(['dirty', 'plate']) ? 'then wash it' : 'tie the bag off, out to the bin by the porch',
    canUse: (G, P, c) => { const b = binOf(c.spot); if (!b || c.state.busy) return false; if (KB.has(['dirty', 'plate'])) return true; if (KB.carry || othersHold()) return false; return b.full ? true : false; },
    use(c) {
      const b = binOf(c.spot), st = c.state; if (!b) return;
      const [fx, fz] = fw(b.yaw);
      st.busy = true; c.face(b.x, b.z);
      // a foot on the pedal: the lid swings up
      c.later(() => { b.target = 1; c.sound('r/metal_hit', { x: b.x, y: 0.4, z: b.z }, { n: 5, gain: 0.08, rate: 1.9, ref: 1 }); }, 0.15);
      if (KB.has(['dirty', 'plate'])) {   // scrape what's left on the plate into the bin
        const K = KB.carry;
        c.hands(1, { x: b.x + fx * 0.05, y: 0.62, z: b.z + fz * 0.05 }, { inT: 0.35, hold: 0.5, out: 0.3, curl: 0.7 });
        c.later(() => { c.sound('act/m_scrape', { x: b.x, y: 0.5, z: b.z }, { n: 6, gain: 0.12, rate: 1.8, ref: 1 }); if (K.mesh.userData.eggs) for (const e of K.mesh.userData.eggs) e.visible = false; if (K.kind === 'plate') { K.kind = 'dirty'; K.mesh.userData.smear.visible = true; } }, 0.6);
        c.later(() => { b.target = 0; st.busy = false; }, 1.3);
        return;
      }
      // down on a knee: both hands in, tie it off, lift the bag out (it's in your hand)
      const h = c.pose('crouch', { leaveLabel: 'Stand up', onLeave: () => { st.busy = false; } });
      c.hands(0, { x: b.x, y: 0.52, z: b.z }, { inT: 0.45, hold: 0.9, out: 0.3, curl: 0.9 });
      c.later(() => c.sound('r/rummage', { x: b.x, y: 0.5, z: b.z }, { n: 29, gain: 0.3, ref: 1.2 }), 0.6);
      c.later(() => {
        b.full = false; binMatrices(b, BINS.list.indexOf(b));
        const bag = new THREE.Mesh(GEO.bag, M.bag); bag.castShadow = true;
        KB.hold(c, 'bag', bag, { H: b.H });
        const s2 = saved(); s2.trash ||= {}; s2.trash[b.H.id] = 1;
        c.later(() => { b.target = 0; c.sound('r/metal_hit', { x: b.x, y: 0.45, z: b.z }, { n: 5, gain: 0.1, rate: 1.6, ref: 1 }); }, 0.4);
        c.later(() => { if (h.on) c.leave('code'); st.busy = false; c.toast('Trash bag — out to the bin by the porch', 'grey', 'hand'); }, 0.6);
      }, 1.4);
    },
    reset(I) { I.state.busy = false; },
  });
  // the outside bins: every trash can / wheelie bin there is (the porch one first)
  A.registerSpot({
    id: 'kitchen.binout', map: '*', radius: 1.6, bias: -0.06,
    where: W => W.containers.filter(c2 => c2.kind === 'bin').map(c2 => ({ x: c2.x, z: c2.z, y: 1.3 /* (just over the lid: where the bag goes — clear of the "Search" point) */, yaw: c2.stand && c2.stand.yaw != null ? c2.stand.yaw : c2.yaw || 0, floorY: c2.floorY ?? 0, c: c2 })),
    label: 'Throw the trash bag in the bin', sub: 'job done',
    canUse: () => KB.has('bag'),
    use(c) {
      const K = KB.carry, cc = c.c, p = c.at; if (!K) return;
      c.face(p.x, p.z);
      c.hands(1, { x: p.x, y: p.y - 0.05, z: p.z }, { inT: 0.25, hold: 0.25, out: 0.35, curl: 1 });
      c.later(() => { if (cc && c.world.open(cc)) c.SND.opening && c.SND.opening('lid', V3(p.x, p.y, p.z)); }, 0.1);
      c.later(() => {
        KB.drop(true); const bag = K.mesh, from = bag.position.clone(), to = V3(p.x, p.y - 0.4, p.z); let t = 0;
        c.tick(dt => { t += dt; const e = Math.min(1, t / 0.45); bag.position.lerpVectors(from, to, e); bag.position.y += Math.sin(e * Math.PI) * 0.25; if (e >= 1) { bag.removeFromParent(); c.sound('r/bodyfall', p, { n: 5, gain: 0.12, rate: 1.6, ref: 1.5 }); return false; } return true; });
        c.later(() => c.think(pick(['Trash day. Even now.', 'Done. The house smells better already.']), 2.2), 0.6);
        c.noise(p, 3);
      }, 0.45);
    },
  });

  // ================================================================ every frame
  let runSeen = null;
  A.tick(dt => {
    const G = A.G; if (!G) return true;
    if (G.runId !== runSeen) { runSeen = G.runId; resetAll(); }
    carryTick(); stoveTick(dt); toastTick(dt); binTick(dt); remTick(dt); syncTick(dt);
    return true;
  });
  function resetAll() {
    if (KB.carry) { const K = KB.drop(); if (K && K.mesh) K.mesh.removeFromParent(); }
    for (const q of PLATES) q.mesh.removeFromParent(); PLATES.length = 0;
    for (const p of RACK) p.removeFromParent(); RACK.length = 0;
    for (const st of SS.values()) stoveReset(st); STOVES.clear(); tapReset();
    KB.fx.clear();
    if (T.set) { T.H = null; T.on = false; T.ready = false; for (const s of T.set.slices) s.visible = false; for (const gl of T.set.glows) gl.material.opacity = 0; } if (T.snd) { T.snd.stop(0.1); T.snd = null; }
    BINS.built = false; for (const b of BINS.list) { b.open = 0; b.target = 0; }
    if (KB.onReset) for (const f of KB.onReset) { try { f(); } catch (e) { console.error(e); } }
  }
  KB.onReset = [];
  // (tests) window.ZA_KB
  try { window.ZA_KB = KB; KB.T = T; KB.BINS = BINS; KB.PLATES = PLATES; KB.STOVES = STOVES; KB.igniteStove = igniteStove; } catch { }
}
