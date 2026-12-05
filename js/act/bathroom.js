// js/act/bathroom.js — [life-kb] BATHROOMS: the everyday things, on the real body (hands on the taps, the lever, the towel).
//   · WASH YOUR FACE at a basin: the tap turns on (a real stream), cupped hands under it, splashed up on your face.
//   · USE THE TOILET: sit down on it for real (the plain "sit" on a toilet becomes this), then flush and get up.
//     Tells a body-needs system you went, if one exists.
//   · SHOWERS (Maple tubs, the stadium's dressing rooms): steam rolls off the water and fogs the mirror on the
//     medicine cabinet (the fog swings with its door); everyone online sees the water and the steam. Afterwards:
//   · DRY OFF with the bath towel (rubbing your hair, your arms), and leave it hung over the side of the tub.
//   · DRY YOUR HAIR with the hair dryer from the vanity (its motor whine, your hand ruffling your hair).
// Off again on a new run; the towel over the tub is remembered in the run save (G.stats.kb.towel).
// [act] everything here is the activities system (js/act/README.md); no edits to other act files.
import { KB, HP, HY, saved, needs } from './kitchen.js';

export default function setup(A) {
  const { THREE } = A;
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const ZA = () => window.ZA || {};
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const fw = yaw => [Math.sin(yaw), Math.cos(yaw)];
  const mobile = () => !!(ZA().C && ZA().C.mobile) || !!(ZA().DEV && ZA().DEV.mobile);
  const mapleH = r => A.map === 'maple' && r && r.house && r.house.rooms && !r.all ? r.house : null;
  const tv = V3(), handP = V3();
  const B = { wetT: -1e9, fog: new Map(), towel: new Map(), dryer: null, rain: [] };
  const wet = G => G && G.t - B.wetT < 300;
  const mouthOf = (S, out, fwd = 0.1) => { const H = S.B.Head; if (!H) return false; H.getWorldPosition(out); out.y -= 0.06; out.x += Math.sin(S.yaw) * fwd; out.z += Math.cos(S.yaw) * fwd; return true; };

  // ================================================================ 1 · WASH YOUR FACE (every basin; the washroom sinks at the prison and the stadium)
  const faceSinks = () => A.find.furn(['basin', 'sink']).map(f => f.rec || f).filter(r => r.kind === 'basin' || (A.map === 'prison' || A.map === 'stadium'));
  A.registerSpot({
    id: 'bath.face', map: '*', radius: 1.4,
    // (aim a little high at the basin — the mirror's height; low on the bowl is "drink from the tap")
    where: () => faceSinks().map(r => ({ x: r.x, z: r.z, y: (r.y || 0.85) + 0.5, yaw: r.yaw, floorY: r.floorY || 0, rec: r })),
    label: 'Wash your face', sub: c => c.G.phase === 'outbreak' ? 'cold water — wake up' : 'cold water',
    canUse: (G, P, c) => c.state.busy || c.rec.dry ? false : true,
    use(c) {
      const r = c.rec, st = c.state, tap = KB.tapOf(r), under = { x: tap.x, y: tap.y - 0.15, z: tap.z };
      st.busy = true; c.face(r.x, r.z);
      let on = false, t = 0;
      const off = () => { if (!on) return; on = false; if (st.snd) st.snd.stop(0.3); if (st.wm) st.wm.visible = false; KB.fxOff(st.wKey); st.wKey = null; c.SND.mech && c.SND.mech('switch', V3(tap.x, tap.y, tap.z)); };
      const h = c.pose('lean', { bend: 0.42, back: 0.5, leaveLabel: 'Step back', onLeave: () => { off(); st.busy = false; } });
      c.hands(1, tap, { inT: 0.35, hold: 0.25, out: 0.3, curl: 0.7 });
      c.later(() => { if (!h.on) return; on = true; c.SND.mech && c.SND.mech('switch', V3(tap.x, tap.y, tap.z)); st.snd = c.sound('act/d_pour', tap, { gain: 0.55, ref: 1.6, loop: true, vary: 0 }); const len = Math.max(0.1, tap.y - 0.03 - KB.bowlY(r)); KB.stream(st, { x: tap.x, y: tap.y - 0.03, z: tap.z }, len); st.wKey = KB.fxOn('w', { x: tap.x, y: tap.y - 0.03, z: tap.z }, { l: Math.round(len * 100) / 100 }); }, 0.45);
      const face = out => mouthOf(c.S, out, 0.07);
      c.tick(dt => {
        if (!h.on) return false; t += dt;
        // three splashes: cupped hands fill under the tap, up to the face, rub
        const d = t - 0.8;
        if (d > 0 && d < 4.5) {
          const ph = (d % 1.5) / 1.5;
          c.hands(0, ph < 0.4 ? under : face, { inT: 0.22, hold: 0.1, out: 0.25, curl: 0.3 });
          if (Math.abs(ph - 0.55) < dt / 1.5 + 0.002) c.sound('act/j_plop', under, { n: 2, gain: 0.12, rate: 1.4, ref: 1 });
        }
        if (d >= 4.5 && on) off();
        if (d >= 4.9) {
          st.busy = false; needs('clean', 0.3);
          c.buff('fresh', 60, { label: 'Fresh', icon: '💦', stamina: 1.5 });
          c.think(pick(c.G.phase === 'outbreak' ? ['Cold water. Wake up. Keep going.', 'Better. I look half human again.'] : ['Ahh. Awake now.', 'Cold. Good.']), 2.4);
          c.later(() => h.on && c.leave('code'), 0.3); return false;
        }
        return true;
      });
      c.noise(c.at, 2);
    },
    reset(I) { const st = I.state; st.busy = false; if (st.wm) st.wm.visible = false; if (st.snd) st.snd.stop(0.1); KB.fxOff(st.wKey); },
  });

  // ================================================================ 2 · USE THE TOILET (every toilet: the plain "sit" on one hides)
  KB.patch('sit', d => { const cu = d.canUse; d.canUse = (G, P, c) => (c.rec && c.rec.kind === 'toilet') ? false : (cu ? cu(G, P, c) : true); });
  A.registerKind('toilet', {
    id: 'bath.toilet', radius: 1.3,
    label: 'Use the toilet', sub: c => c.G.phase === 'outbreak' ? 'quick — and keep the door shut' : '',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const r = c.rec, st = c.state, fy = r.floorY || 0;
      st.busy = true;
      let t = 0, said = false, flushing = false;
      const lever = r.lever ? { x: r.lever[0], y: fy + (r.leverY || 0.75), z: r.lever[1] } : null;
      const flush = () => {
        if (flushing) return; flushing = true;
        if (lever) {
          c.hands(1, lever, { inT: 0.35, hold: 0.3, out: 0.3, curl: 0.7 });
          c.later(() => { c.sound('act/flush', lever, { n: 2, gain: 0.9, ref: 2.2 }); c.noise(lever, c.G.phase === 'outbreak' ? 8 : 3); const F = A.find.spots('flush').find(I => I.rec === r); if (F) F.state.full = c.G.t + 10; }, 0.35);
          c.later(() => h.on && c.leave('code'), 0.9);
        } else c.leave('code');
      };
      const h = c.pose('sit', {
        hands: 'free', slump: 0.12, spread: 0.15,
        prompt: () => ({ label: lever ? 'Flush and get up' : 'Get up', sub: t < 3 ? 'in a moment' : '', go: flush }),
        onLeave: () => { st.busy = false; },
        update(dt, hh) {
          t += dt;
          // elbows on the knees, then the roll
          if (hh.phase === 'on' && t > 0.9 && t < 1.0) for (const sd of [1, -1]) c.hands(sd, out => { const K = c.S.B[sd > 0 ? 'RightLeg' : 'LeftLeg']; if (!K) return false; K.getWorldPosition(out); out.y += 0.12; const [fx, fz] = fw(c.S.yaw); out.x += fx * 0.12; out.z += fz * 0.12; return true; }, { inT: 0.4, hold: 2.2, out: 0.4, curl: 0.5 });
          if (t > 3.2 && !said) {
            said = true; needs('bladder', 1);
            const roll = mapleH(r) ? HP(r.house, 2.85, -4.84) : null;
            if (roll) { c.hands(1, { x: roll[0], y: fy + 0.72, z: roll[1] }, { inT: 0.35, hold: 0.35, out: 0.35, curl: 0.8 }); c.later(() => c.sound('act/mp_paper', { x: roll[0], y: fy + 0.75, z: roll[1] }, { gain: 0.15, rate: 1.5, ref: 1 }), 0.4); }
            c.later(() => c.think(pick(c.G.phase === 'outbreak' ? ['The end of the world, and I still have to go.', 'Even now. Some things don\'t change.'] : ['Much better.', 'Ahh. Better.']), 2.2), 0.9);
          }
        },
      });
    },
    reset(I) { I.state.busy = false; },
  });

  // ================================================================ 3 · SHOWERS: steam, the fogged mirror, the water seen online
  // Reads the shower spots' own state (common.js's tubs, the stadium's dressing rooms) — never changes it.
  const showers = () => {
    const out = [];
    for (const I of A.find.spots('shower')) if (I.state.on) { const r = I.rec, H = mapleH(r), hp = H ? HP(H, 5.2, -4.6) : null; out.push({ x: hp ? hp[0] : r.head ? r.head[0] : r.x, z: hp ? hp[1] : r.head ? r.head[1] : r.z, y: (r.floorY || 0) + (hp ? 1.9 : r.headY || 2.0), floorY: r.floorY || 0, H, mine: true }); }
    for (const I of A.find.spots('stadium.shower')) { const sh = I.rec && I.rec.sh; if (sh && sh.sp && sh.sp.visible) out.push({ x: sh.x, z: sh.z, y: 2.1, floorY: 0, H: null, mine: true }); }
    return out;
  };
  KB.observers.push(list => { for (const s of showers()) { list.push({ k: 'r', p: [r2(s.x), r2(s.y), r2(s.z)], l: r2(s.y - s.floorY) }); list.push({ k: 's', p: [r2(s.x), r2(s.y - 0.6), r2(s.z)] }); } });
  const r2 = v => Math.round(v * 100) / 100;
  // the other players' showers: a fall of streaks (bathroom draws them for kitchen.js's remote list)
  const rainMat = new THREE.LineBasicMaterial({ color: 0xd8ecff, transparent: true, opacity: 0.45, depthWrite: false, fog: false });
  KB.rain = (p, H) => {
    const n = mobile() ? 30 : 50, pos = new Float32Array(n * 6), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const m = new THREE.LineSegments(g, rainMat); m.frustumCulled = false; A.scene.add(m);
    const seeds = Array.from({ length: n }, () => [Math.random(), Math.random() * 6.28, Math.random() * 0.16]);
    return { step(dt) { for (let i = 0; i < n; i++) { const s = seeds[i]; s[0] = (s[0] + dt * 2.4) % 1; const y = p[1] - s[0] * H, sp = 0.04 + s[0] * 0.25, x = p[0] + Math.cos(s[1]) * (s[2] + sp * 0.4), z = p[2] + Math.sin(s[1]) * (s[2] + sp * 0.4); pos[i * 6] = x; pos[i * 6 + 1] = y; pos[i * 6 + 2] = z; pos[i * 6 + 3] = x; pos[i * 6 + 4] = y - 0.11; pos[i * 6 + 5] = z; } g.attributes.position.needsUpdate = true; }, off() { m.removeFromParent(); g.dispose(); } };
  };
  // the mirror on the medicine cabinet fogs up (a pale film ON the mirror door: it swings open with it)
  const fogMat = new THREE.MeshBasicMaterial({ color: 0xeef2f4, transparent: true, opacity: 0, depthWrite: false, fog: false });
  function fogOf(H) {
    if (B.fog.has(H)) return B.fog.get(H);
    const W = A.world, cab = W.containers.find(c => c.kind === 'medicine' && c.house === H), leaf = cab && cab.parts && cab.parts[0] && cab.parts[0].o;
    let F = null;
    if (leaf) {
      leaf.updateWorldMatrix(true, true);
      const bb = new THREE.Box3().setFromObject(leaf), ctr = bb.getCenter(V3()), size = bb.getSize(V3());
      const st = cab.stand || { x: cab.x, z: cab.z }; const n = V3(st.x - cab.x, 0, st.z - cab.z); if (n.lengthSq() < 1e-6) n.set(Math.sin(cab.yaw || 0), 0, Math.cos(cab.yaw || 0)); n.normalize();
      const along = Math.abs(n.x) > Math.abs(n.z) ? size.z : size.x, thick = Math.abs(n.x) > Math.abs(n.z) ? size.x : size.z;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(Math.max(0.2, along * 0.94), Math.max(0.2, size.y * 0.92)), fogMat.clone());
      m.position.copy(ctr).addScaledVector(n, thick / 2 + 0.003); m.lookAt(tv.copy(m.position).add(n)); m.renderOrder = 2;
      A.scene.add(m); leaf.attach(m);
      F = { m, k: 0 };
    }
    B.fog.set(H, F); return F;
  }
  let steamT = 0;
  function showerTick(dt) {
    const G = A.G, fx = ZA().fx, list = showers();
    if (list.length) B.wetT = G.t;
    const hot = new Set();
    for (const s of list) {
      if (s.mine) needs('clean', dt * 0.2);
      if (s.H) hot.add(s.H);
      if (fx && fx.smokePuff && (steamT -= dt) <= 0) { steamT = mobile() ? 0.55 : 0.28; fx.smokePuff(tv.set(s.x + (Math.random() - 0.5) * 0.3, s.y - 0.9, s.z + (Math.random() - 0.5) * 0.3), 1, 0.32, 0.88); }
    }
    for (const H of hot) { const F = fogOf(H); if (F) F.k = Math.min(1, F.k + dt / 14); }
    for (const [H, F] of B.fog) { if (!F) continue; if (!hot.has(H)) F.k = Math.max(0, F.k - dt / 90); F.m.material.opacity = F.k * 0.62; F.m.visible = F.k > 0.01; }
  }

  // ================================================================ 4 · THE BATH TOWEL (Maple: on the rail by the door)
  // After a shower: take it, rub your hair, your face, your arms, then hang it over the side of the tub (it stays).
  const towelMat = new THREE.MeshStandardMaterial({ color: 0x86aed6, roughness: 1, side: THREE.DoubleSide });
  const bunchGeo = (() => { const g = new THREE.SphereGeometry(0.11, 10, 8); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + Math.sin(x * 40 + y * 31) * 0.08 + Math.cos(z * 37) * 0.06; p.setXYZ(i, x * k * 1.3, y * k * 0.7, z * k); } g.computeVertexNormals(); return g; })();
  const drapeGeo = (() => {   // a towel folded over a rim: hangs 0.34 outside, over the top, 0.3 inside (width along z)
    const g = new THREE.PlaneGeometry(0.5, 1, 1, 16), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const zz = p.getX(i), s = (p.getY(i) + 0.5) * 0.74; let x, y; if (s < 0.34) { x = -0.06; y = -(0.34 - s); } else if (s < 0.44) { const a = (s - 0.34) / 0.1 * Math.PI; x = -0.06 * Math.cos(a); y = Math.sin(a) * 0.025; } else { x = 0.06; y = -(s - 0.44); } p.setXYZ(i, x, y, zz); }
    g.computeVertexNormals(); return g;
  })();
  const railOf = H => { const [x, z] = HP(H, 2.64, -3.1), [sx, sz] = HP(H, 3.25, -3.1); return { x, z, y: 1.12, stand: { x: sx, z: sz }, yaw: HY(H, -1, 0) }; };
  const tubOf = H => { const [x, z] = HP(H, 4.64, -2.5); return { x, z, y: 0.6, yaw: HY(H, 0, 1) }; };
  function towelOnTub(H, on) {
    let m = B.towel.get(H);
    if (on && !m) { const t = tubOf(H); m = new THREE.Mesh(drapeGeo, towelMat); m.position.set(t.x, t.y, t.z); m.rotation.y = t.yaw; m.castShadow = true; A.scene.add(m); B.towel.set(H, m); }
    if (m) m.visible = !!on;
  }
  A.registerSpot({
    id: 'bath.towel', map: 'maple', radius: 1.5,
    where: () => [...new Set(A.find.furn('shower').map(f => mapleH(f.rec || f)).filter(Boolean))].map(H => { const r = railOf(H); return { x: r.x, z: r.z, y: r.y, yaw: r.yaw, floorY: 0, rec: { kind: 'towel', H } }; }),
    label: 'Dry off with the towel', sub: 'then hang it over the tub',
    canUse: (G, P, c) => c.state.busy || KB.carry ? false : wet(G) ? true : false,
    use(c) {
      const H = c.rec.H, st = c.state, rail = railOf(H), S = c.S;
      st.busy = true;
      const tw = new THREE.Mesh(bunchGeo, towelMat); tw.castShadow = true; A.scene.add(tw); tw.visible = false;
      const onTub = (saved().towel || {})[H.id];
      const from = onTub ? tubOf(H) : rail;
      if (onTub) { c.face(from.x, from.z); c.hands(1, { x: from.x, y: from.y + 0.02, z: from.z }, { inT: 0.35, hold: 0.15, out: 0.2, curl: 0.95 }); }
      else c.hands(1, { x: rail.x, y: rail.y - 0.1, z: rail.z }, { inT: 0.35, hold: 0.15, out: 0.2, curl: 0.95 });
      c.later(() => { tw.visible = true; if (onTub) towelOnTub(H, false); c.sound('r/rummage', from, { n: 29, gain: 0.15, rate: 0.8, ref: 1 }); }, 0.4);
      let t = 0;
      const h = c.pose('stand', { back: 0.6, leaveLabel: 'Done', onLeave: () => { st.busy = false; if (!st.hung) { tw.removeFromParent(); towelOnTub(H, true); const s = saved(); s.towel ||= {}; s.towel[H.id] = 1; } } });
      st.hung = false;
      c.tick(dt => {
        if (!h.on) return false; t += dt;
        const Bh = S.B.RightHand; if (Bh && tw.visible) { Bh.getWorldPosition(handP); tw.position.copy(handP); tw.rotation.set(0.3, S.yaw, 0); }
        // the hair (both hands rubbing), then down each arm
        if (t > 0.6 && t < 3.4) for (const sd of [1, -1]) c.hands(sd, out => { const Hd = S.B.Head; if (!Hd) return false; Hd.getWorldPosition(out); const lx = Math.cos(S.yaw), lz = -Math.sin(S.yaw), w = Math.sin(t * 9 + sd) * 0.04; out.x += lx * sd * (0.08 + w) + Math.sin(S.yaw) * 0.02; out.z += lz * sd * (0.08 + w) + Math.cos(S.yaw) * 0.02; out.y += 0.06; return true; }, { inT: 0.05, hold: 0.06, out: 0.25, curl: 0.6 });
        if (t > 3.4 && t < 5.0) c.hands(1, out => { const Ar = S.B.LeftForeArm; if (!Ar) return false; Ar.getWorldPosition(out); out.y += Math.sin(t * 8) * 0.06; return true; }, { inT: 0.08, hold: 0.06, out: 0.25, curl: 0.6 });
        if (t > 5.0 && !st.going) {   // over the side of the tub
          st.going = true; const tb = tubOf(H);
          c.face(tb.x, tb.z); c.hands(1, { x: tb.x, y: tb.y + 0.08, z: tb.z }, { inT: 0.4, hold: 0.15, out: 0.3, curl: 0.8 });
          c.later(() => { tw.removeFromParent(); towelOnTub(H, true); const s = saved(); s.towel ||= {}; s.towel[H.id] = 1; st.hung = true; st.going = false; B.wetT = -1e9; c.think(pick(['Dry. Clean. Almost human.', 'Fresh towel. Small luxuries.']), 2.2); c.later(() => h.on && c.leave('code'), 0.3); }, 0.45);
          return false;
        }
        return true;
      });
    },
    reset(I) { I.state.busy = false; I.state.going = false; },
  });

  // ================================================================ 5 · THE HAIR DRYER (Maple: in the vanity)
  const dryerMat = new THREE.MeshStandardMaterial({ color: 0x2c2c34, roughness: 0.35, metalness: 0.2 }), nozMat = new THREE.MeshStandardMaterial({ color: 0x111114, roughness: 0.5 });
  function makeDryer() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.05, 0.17, 16).rotateX(Math.PI / 2), dryerMat); body.position.set(0, 0.11, 0.02);
    const noz = new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.04, 0.07, 14).rotateX(Math.PI / 2), nozMat); noz.position.set(0, 0.11, 0.135);
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.012, 16).rotateX(Math.PI / 2), nozMat); back.position.set(0, 0.11, -0.068);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.022, 0.12, 10), dryerMat); handle.position.set(0, 0.045, 0); handle.rotation.x = -0.25;
    g.add(body, noz, back, handle); return g;
  }
  const vanityOf = H => { const [x, z] = HP(H, 5.5, -1.0); return { x, z, y: 1.12 }; };
  A.registerSpot({
    id: 'bath.hair', map: 'maple', radius: 1.4, bias: 0.02,
    where: () => A.find.furn('basin').map(f => f.rec || f).filter(r => mapleH(r)).map(r => { const v = vanityOf(r.house); return { x: v.x, z: v.z, y: v.y, yaw: r.yaw, floorY: 0, rec: { kind: 'dryer', H: r.house, basin: r } }; }),
    label: 'Dry your hair', sub: c => require220(c) ? 'no power' : 'the hair dryer in the vanity',
    canUse: (G, P, c) => { if (c.state.busy || KB.carry || !wet(G)) return false; if (require220(c)) return 'No power. Towel it is.'; return true; },
    use(c) {
      const st = c.state, S = c.S, v = vanityOf(c.rec.H);
      st.busy = true; c.face(v.x, v.z);
      if (!B.dryer) B.dryer = makeDryer();
      const dr = B.dryer; A.scene.add(dr); dr.visible = false;
      let t = 0, snd = null, snd2 = null;
      const stop = () => { if (snd) { snd.stop(0.25); snd = null; } if (snd2) { snd2.stop(0.2); snd2 = null; } };
      const h = c.pose('stand', { back: 0.45, leaveLabel: 'Done', onLeave: () => { stop(); dr.visible = false; st.busy = false; } });
      c.hands(1, { x: v.x, y: v.y - 0.25, z: v.z }, { inT: 0.35, hold: 0.15, out: 0.2, curl: 0.9 });
      c.later(() => { if (!h.on) return; dr.visible = true; c.SND.opening && c.SND.opening('slide', V3(v.x, v.y - 0.2, v.z)); }, 0.4);
      // the dryer up at the side of your head, pointed at it; the other hand in your hair
      const aim = (sd, k) => out => { const Hd = S.B.Head; if (!Hd) return false; Hd.getWorldPosition(out); const lx = Math.cos(S.yaw), lz = -Math.sin(S.yaw); out.x += -lx * sd * (0.22 + k) + Math.sin(S.yaw) * 0.08; out.z += -lz * sd * (0.22 + k) + Math.cos(S.yaw) * 0.08; out.y += 0.02; return true; };
      c.later(() => {
        if (!h.on) return; c.SND.mech && c.SND.mech('switch', V3(v.x, v.y + 0.5, v.z));
        snd = c.sound('act/j_gen', null, { gain: 0.16, rate: 2.7, loop: true, vary: 0 }); snd2 = c.sound('act/m_hiss_1', null, { gain: 0.05, rate: 0.7, loop: true, vary: 0 }); c.noise(c.at, 5);
      }, 0.9);
      c.tick(dt => {
        if (!h.on) return false; t += dt;
        const Bh = S.B.RightHand;
        if (Bh && dr.visible) { Bh.getWorldPosition(handP); dr.position.copy(handP); dr.position.y -= 0.05; const Hd = S.B.Head; if (Hd) { Hd.getWorldPosition(tv); dr.lookAt(tv.x, dr.position.y + 0.11, tv.z); } }
        if (t > 0.7 && t < 5.4) { const w = Math.sin(t * 2.2) * 0.05; c.hands(1, aim(1, w), { inT: 0.2, hold: 0.08, out: 0.3, curl: 0.95 }); c.hands(-1, out => { const Hd = S.B.Head; if (!Hd) return false; Hd.getWorldPosition(out); out.y += 0.1; const lx = Math.cos(S.yaw), lz = -Math.sin(S.yaw), k = Math.sin(t * 11) * 0.035; out.x += lx * (0.05 + k); out.z += lz * (0.05 + k); return true; }, { inT: 0.15, hold: 0.08, out: 0.3, curl: 0.4 }); }
        if (t > 5.4 && !st.done2) { st.done2 = true; stop(); c.SND.mech && c.SND.mech('switch', V3(v.x, v.y + 0.5, v.z)); c.hands(1, { x: v.x, y: v.y - 0.25, z: v.z }, { inT: 0.4, hold: 0.15, out: 0.3, curl: 0.9 }); c.later(() => { dr.visible = false; B.wetT = -1e9; c.think(pick(['Dry. My hair looks ridiculous.', 'Warm and dry. Ready.']), 2); }, 0.45); c.later(() => { st.done2 = false; h.on && c.leave('code'); }, 0.75); return false; }
        return true;
      });
    },
    reset(I) { I.state.busy = false; I.state.done2 = false; },
  });
  function require220(c) { return c.world && c.world.powerOn === 0; }

  // ================================================================ every frame, and a new run
  let runSeen = null;
  A.tick(dt => {
    const G = A.G; if (!G) return true;
    if (G.runId !== runSeen) { runSeen = G.runId; reset(); }
    showerTick(dt);
    return true;
  });
  function reset() {
    B.wetT = -1e9;
    for (const F of B.fog.values()) if (F) { F.k = 0; F.m.material.opacity = 0; F.m.visible = false; }
    for (const m of B.towel.values()) m.visible = false;
    if (B.dryer) B.dryer.visible = false;
    // the towel left over a tub (a continued run)
    let n = 0; const re = () => { const tw = saved().towel || {}; if (A.map === 'maple' && A.world) for (const H of A.world.houses) if (tw[H.id] && H.rooms) towelOnTub(H, true); return ++n < 6; };
    let tt = 0; A.tick(dt => { if ((tt -= dt) > 0) return true; tt = 1; return re(); });
  }
  try { window.ZA_BATH = B; } catch { }
}
