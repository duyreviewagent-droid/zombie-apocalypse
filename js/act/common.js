// js/act/common.js — EVERYWHERE (1–15): sit, sleep, lights, TV & radio, fridge/microwave/stove, sink, flush, showers,
// read, pick up & throw, kick/push, knock / doorbells, climb, vending & arcade, phones.
// The three worked examples of the activity API live here (1 sit, 3 lamps, 7 flush): copy their shape.
// [act] everything in this file is the activities system (js/act/README.md).
import { aimBone, addTurn } from '../soldier.js';

export default function setup(A) {
  const { THREE } = A;
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const UPV = V3(0, 1, 0);
  const rnd = (a, b) => a + Math.random() * (b - a);
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const ZA = () => window.ZA || {};
  // a Maple house's local (x, z) → world (the same frame world.js builds the interiors in; roomOf() in core.js inverts it)
  const HP = (H, lx, lz) => { const c = Math.cos(H.yaw), s = Math.sin(H.yaw), a = lx * (H.flip || 1); return [H.x + a * c + lz * s, H.z - a * s + lz * c]; };
  const HY = (H, fx, fz) => { const [ax, az] = HP(H, 0, 0), [bx, bz] = HP(H, fx, fz); return Math.atan2(bx - ax, bz - az); };
  const furnHouses = () => [...new Set(A.find.furn('sofa').map(r => r.house).filter(Boolean))];
  const outbreak = G => G.phase === 'outbreak';
  const nearZ = (x, z, r) => { const Z = ZA().Z; let n = 0; if (Z && Z.list) for (const u of Z.list) if (u.active && u.alive !== false && !u.dead && Math.hypot(u.s.pos.x - x, u.s.pos.z - z) < r) n++; return n; };
  const ctxOf = I => ({ x: I.x, y: I.floorY + I.y, z: I.z });
  // one run's own state (blood on your hands, what's switched on), cleared when a new run starts
  let RUN = { id: null };
  const run = () => { const G = A.G; if (G && RUN.id !== G.runId) RUN = { id: G.runId, washK: (G.stats && G.stats.kills) || 0, clean: 0 }; return RUN; };
  const bloody = G => ((G.stats && G.stats.kills) || 0) - run().washK >= 1 && run().clean < (G.stats && G.stats.kills || 0);
  const wash = G => { run().washK = (G.stats && G.stats.kills) || 0; run().clean = run().washK; };
  const powerOut = W => W && W.powerOn === 0;
  // onBuild runs before the route map exists (world.walkable would throw): hide it from findFree meanwhile
  const build = (map, fn) => A.onBuild(map, K => { const W = A.world, wk = W.walkable; W.walkable = null; try { fn(K); } finally { W.walkable = wk; } });
  // [all] first of all (once the map's ready): every designed piece the builders recorded (an oven, a sink, a locker...)
  // becomes a usable thing — furniture records for the kinds below (stove, sink, microwave), the rest for section 16
  const ALL = { W: null, raw: [], fridges: [], things: [] };
  A.registerSpot({ id: 'all.prep', map: '*', where: W => { prepAll(W); return []; }, use() { } });

  // ================================================================ 1 · SIT (chairs, the couch, toilets, benches, bleachers)
  // One spot on every seat the world recorded (world.furn: sofa, chair, toilet, bench, stool). E sits you down: the real body
  // turns, lowers its hips onto the seat, thighs out level, hands on the knees. Moving / attacking / E gets you up.
  // (other maps record their seats in their own [act] block: prison bunks, mess benches, bleachers; desert, jungle, stadium)
  const SEAT = { sofa: 'the couch', chair: 'the chair', toilet: 'the toilet', bench: 'the bench', stool: 'the stool', bleacher: 'the bleachers', seat: 'the seat', bunk: 'the bunk' };
  A.registerKind(['sofa', 'chair', 'toilet', 'bench', 'stool', 'bleacher', 'seat'], {
    id: 'sit', radius: 1.3,
    label: c => 'Sit on ' + (c.rec.name || SEAT[c.rec.kind] || 'the seat'),
    sub: c => c.rec.kind === 'toilet' ? 'lid down, just for a minute' : c.G.phase === 'outbreak' ? 'catch your breath (stamina back faster)' : 'take a load off',
    // (containers of these kinds are cupboards under benches: not seats. A townsperson already sat there: not for you)
    canUse: (G, P, c) => !c.c && !(c.C.npcs || []).some(u => u.sitting && Math.hypot(u.sitting.x - c.rec.x, u.sitting.z - c.rec.z) < 0.45),
    // patio chairs (the breakable kind 'chair' on Maple lawns): a seat while they're standing
    where: W => [...(W.breakables || []).filter(b => b.kind === 'chair' && b.mode === 'tip').map(b => ({ x: b.x, z: b.z, y: 0.44, yaw: b.yaw + Math.PI, floorY: b.floor || 0, rec: { kind: 'chair', x: b.x, z: b.z, brk: b, name: 'the garden chair' } })),
      // [all] the dugout benches and the bench seats that are only recorded as "under the bench" cupboards: a seat on top too
      ...W.containers.filter(c2 => c2.kind === 'bench' && /dugout|bench|bleacher/i.test(c2.label) && !(W.furn || []).some(f => (f.kind === 'bench' || f.kind === 'bleacher') && Math.hypot(f.x - c2.x, f.z - c2.z) < 1.2)).map(c2 => ({ x: c2.x, z: c2.z, y: 0.46, yaw: c2.stand ? c2.stand.yaw + Math.PI : (c2.yaw || 0), floorY: c2.floorY ?? 0, rec: { kind: 'bench', x: c2.x, z: c2.z, name: /dugout/i.test(c2.label) ? 'the dugout bench' : 'the bench' } }))],
    use(c) {
      if (c.rec.brk && c.rec.brk.broken) { c.think('It\'s knocked over.', 2); return; }
      const k = c.rec.kind, soft = k === 'sofa';
      c.pose('sit', {
        slump: soft ? 0.14 : 0.05, spread: k === 'toilet' ? 0.15 : 0.12,
        sub: c.touch ? 'move the stick to get up' : 'W A S D to get up',
        update(dt, h) { if (h.phase === 'on') c.G.stam = Math.min(100, (c.G.stam || 0) + dt * (soft ? 9 : 6)); },   // resting
      });
      // the seat takes your weight: a creak of wood, the thump of a cushion, a clank of aluminium
      c.later(() => soft ? c.sound('r/bodyfall_3', c.at, { gain: 0.22, rate: 1.25, ref: 1.5 }) : k === 'bleacher' || k === 'stool' ? c.sound('r/metal_hit', c.at, { n: 5, gain: 0.18, rate: 1.4, ref: 1.5 }) : c.sound('act/creak', c.at, { n: 2, gain: 0.55, ref: 1.5 }), 0.45);
      c.noise(c.at, 1.5);
    },
  });

  // ================================================================ 2 · SLEEP (beds, bunks, cots)
  // Lie down on it (the real body turns its back to the bed and lies back, head on the pillow). Lying there, E sleeps:
  // the screen goes dark, the clock jumps (to the morning at night, a two-hour nap by day), you wake healed and rested,
  // hungrier and thirstier. Never with the dead close by — and the more of them around, the likelier something wakes you.
  // Online the clock can't jump for one player: you rest instead (heal while you lie there).
  const BEDN = { bed: 'the bed', bunk: 'the bunk', cot: 'the cot' };
  function sleepPlan(G) {
    const h = G.hour;
    let hrs = h >= 19 || h < 5 ? ((h >= 19 ? 24 - h : -h) + 6.5) : 2;
    const H = ZA().HELI, nf = H && H.nextFlight && H.nextFlight();
    if (nf) { const dueIn = (nf.day - G.day) * 24 + nf.hour - h - 0.75; if (dueIn > 0.25) hrs = Math.min(hrs, dueIn); else if (dueIn > -0.5) hrs = 0; }   // never sleep through the ride out
    return Math.min(9, Math.max(0, hrs));
  }
  function doSleep(c, h) {
    const G = c.G, P = c.P, W = c.world, fade = document.getElementById('fade');
    if (c.mp) { c.think('Just resting my eyes...', 2.5); c.buff('rest', 40, { label: 'Resting', icon: '💤', heal: 0.5, stamina: 6 }); return; }
    if (G.phase !== 'outbreak') { c.think(G.phase === 'calm' ? 'Too early for a nap. It\'s Saturday — there\'s stuff to do.' : 'Not now — something\'s happening out there.', 3); return; }
    const near = nearZ(c.at.x, c.at.z, 14);
    if (near) { c.think('Sleep? With them that close? No way.', 2.5); return; }
    const hrs = sleepPlan(G);
    if (hrs < 0.5) { c.think('No time. I can\'t miss the ride out.', 2.5); return; }
    const many = nearZ(c.at.x, c.at.z, 28), risk = Math.min(0.4, many * 0.05);   // [act-i] only the ones close by; most nights you sleep through
    const woken = Math.random() < risk, slept = woken ? hrs * rnd(0.25, 0.6) : hrs;
    c.sound('r/v_yawn', null, { n: 3, gain: 0.5 });
    if (fade) fade.classList.add('on');
    const snore = c.later(() => c.sound('act/snore', c.at, { gain: 0.35, ref: 1.5 }), 1.0);
    c.later(() => {
      if (!h.on) { if (fade) fade.classList.remove('on'); return; }
      const h0 = G.hour; G.hour += slept; if (G.hour >= 24) { G.hour -= 24; G.day++; }
      W.setTime && W.setTime(G.hour);
      G.food = Math.max(6, G.food - slept * 2.6); G.water = Math.max(6, G.water - slept * 3.8);
      P.hp = Math.min(P.maxHp || 100, P.hp + Math.min(45, slept * 7)); G.stam = 100; G.winded = false;
      h.hpReset && h.hpReset();
      c.later(() => { if (fade) fade.classList.remove('on'); }, 0.6);
      const hh = Math.floor(G.hour), mm = Math.floor((G.hour - hh) * 60);
      const t = `${hh}:${String(mm).padStart(2, '0')}`;
      if (woken) {
        c.later(() => { c.sound('r/z_growl', c.at.x != null ? { x: c.at.x + rnd(-6, 6), y: c.at.y, z: c.at.z + rnd(-6, 6) } : null, { n: 24, gain: 0.9, ref: 3 }); c.noise(c.at, 12); c.think('What was that?! Something\'s outside.', 3); }, 0.9);
        c.toast(`Woken at ${t} — ${Math.round(slept * 10) / 10} h of sleep`, 'warn', 'moon');
      } else {
        c.toast(h0 >= 19 || h0 < 5 ? `Slept till ${t}. You feel human again.` : `A ${Math.round(slept)}-hour nap. ${t} now.`, 'good', 'moon');
        c.later(() => c.sound('r/v_yawn', null, { n: 3, gain: 0.45 }), 1.0);
      }
      c.buff('rested', 120, { label: 'Well rested', icon: '😌', stamina: 3, noWinded: true });
    }, 1.7);
    void snore;
  }
  // (a bunk or a cot in a solid frame: the spot is on its open edge, where you'd sit down first — rec.edge)
  A.registerKind(['bed'], {
    id: 'bed', radius: 1.7,
    where: () => A.find.furn(['bunk', 'cot']).map(r => { const k = r.edge ? 0 : (r.l || 1.9) / 2 - 0.3; return { x: r.edge ? r.edge[0] : r.x + Math.sin(r.yaw) * k, z: r.edge ? r.edge[1] : r.z + Math.cos(r.yaw) * k, y: r.y + 0.05, yaw: r.yaw, floorY: r.floorY || 0, rec: r }; }),   // (a cot's own 'Search' is at its middle: this is the pillow end)
    label: c => 'Lie down on ' + (c.rec.name || BEDN[c.rec.kind] || 'the bed'),
    sub: c => c.mp ? 'rest a while' : outbreak(c.G) ? (c.G.hour >= 19 || c.G.hour < 5 ? 'sleep till morning' : 'a nap') : 'just for a minute',
    canUse: (G, P, c) => !c.c,
    use(c) {
      const r = c.rec, fy = r.floorY || 0;
      const h = c.pose('lie', {
        at: (() => { const k = Math.max(0, Math.min(r.l || 2, 2.1) / 2 - 0.75); return { x: r.x + Math.sin(r.yaw) * k, z: r.z + Math.cos(r.yaw) * k, y: r.y, yaw: r.yaw, floorY: fy }; })(),   // (your head on the pillow)
        keepOnHit: false,
        prompt: hh => hh.phase !== 'on' ? null : ({ label: c.mp ? 'Rest' : outbreak(c.G) ? (c.G.hour >= 19 || c.G.hour < 5 ? 'Sleep till morning' : 'Take a nap') : 'Close your eyes', sub: (nearZ(r.x, r.z, 14) ? 'not with them this close' : c.touch ? 'move the stick to get up' : 'walk to get up'), go: () => doSleep(c, hh) }),
        update(dt, hh) { if (hh.phase === 'on') { c.G.stam = Math.min(100, (c.G.stam || 0) + dt * 10); } },
      });
      c.later(() => c.sound('r/bodyfall_3', c.at, { gain: 0.25, rate: 1.1, ref: 1.5 }), 0.7);
      c.noise(c.at, 2);
      void h;
    },
  });

  // ================================================================ 3 · LAMPS (the floor lamp by the couch, the bedside lamp)
  // Reach out to the switch; a click; the bulb lights the room (a real point light through world.addLight's pool) and
  // the shade glows. They stay as you left them for the run.
  const switchPoint = r => ({ x: r.shade[0], y: (r.floorY || 0) + r.shadeY - 0.2, z: r.shade[1] });   // (the switch on the stem, just under the shade)
  function lampLight(c, on) {
    const st = c.state, r = c.rec, W = c.world, fy = r.floorY || 0;
    if (!st.L) {
      st.L = new THREE.PointLight(0xffc27a, 0, 7.5, 1.6); st.L.position.set(r.shade[0], fy + r.shadeY - 0.06, r.shade[1]); W.addLight(st.L);
      // the shade lit from inside: the same lathed shade, a hair bigger, glowing
      const K = W.kit, m = K.MAT.lampShade.clone(); m.emissiveIntensity = 1.1; m.emissive = new THREE.Color(0xffc887); m.transparent = true; m.opacity = 0.92;
      st.glow = new THREE.Mesh(K.GEO.shade, m); const sc = (r.kindOf === 'table' ? 1 : 1.3) * 1.012;
      st.glow.scale.setScalar(sc); st.glow.position.set(r.shade[0], fy + r.shadeY, r.shade[1]); st.glow.visible = false; c.scene.add(st.glow);
    }
    st.on = on; st.L.intensity = on ? 4.2 : 0; st.glow.visible = on;
  }
  A.registerKind('lamp', {
    id: 'lamp', radius: 1.5,
    label: c => (c.state.on ? 'Switch off ' : 'Switch on ') + (c.rec.kindOf === 'table' ? 'the bedside lamp' : 'the lamp'),
    sub: c => c.state.on ? 'easier to see — easier to be seen' : '',
    canUse: (G, P, c) => c.world.powerOn === 0 && !c.state.on ? 'Click. Nothing. The power\'s out.' : true,
    use(c) {
      const p = switchPoint(c.rec);
      c.face(p.x, p.z);
      c.hands(1, p, { inT: 0.3, hold: 0.22, out: 0.35, curl: 0.55 });
      c.later(() => { lampLight(c, !c.state.on); c.SND.mech && c.SND.mech('switch', new THREE.Vector3(p.x, p.y, p.z)); if (c.state.on && c.G.phase === 'outbreak' && c.world.daylight < 0.5) c.noise(c.at, 4); }, 0.3);
    },
    reset(I) { if (I.state.L) { I.state.L.intensity = 0; I.state.glow.visible = false; } },
  });
  // the ceiling light in each room of a Maple house: a switch by the door (the room's own light, pooled like the lamps)
  // (other maps: a light switch recorded as furn 'switch' with { lightAt: [x, y, z] })
  A.registerKind('switch', {
    id: 'roomlight', radius: 1.3,
    label: c => (c.state.on ? 'Lights off' : 'Lights on') + (c.rec.name ? ' — ' + c.rec.name : ''),
    sub: c => c.state.on ? 'easier to see — easier to be seen' : 'the light switch',
    canUse: (G, P, c) => powerOut(c.world) && !c.state.on ? 'Click. Nothing. The power\'s out.' : true,
    use(c) {
      const r = c.rec, st = c.state, p = c.at;
      c.face(p.x, p.z); c.hands(1, p, { inT: 0.28, hold: 0.18, out: 0.3, curl: 0.5 });
      c.later(() => {
        if (!st.L) { st.L = new THREE.PointLight(r.col || 0xfff0d8, 0, r.dist || 9, 1.5); st.L.position.set(r.lightAt[0], r.lightAt[1], r.lightAt[2]); c.world.addLight(st.L); }
        st.on = !st.on; st.L.intensity = st.on ? (r.pow || 5) : 0;
        c.SND.mech && c.SND.mech('switch', V3(p.x, p.y, p.z));
        if (st.on && outbreak(c.G) && c.world.daylight < 0.5) c.noise(c.at, 5);
      }, 0.28);
    },
    reset(I) { if (I.state.L) I.state.L.intensity = 0; },
  });

  // ================================================================ 4 · TV & RADIO
  // Every TV in town: reach for the button, it clicks on. E again flips the channel (news, the alert / cartoons, the
  // game, snow) and after the last one it goes off. The screen really shows the channel (a little animated picture,
  // shared by every set), it throws flickering blue light on the room, and the sound comes from the set — real news
  // anchors, a real crowd. Loud enough for the dead to hear if you leave it on.
  const CH = [
    { id: 'news', name: 'WMHX 7 News' },
    { id: 'alert', name: 'Emergency Alert', calm: 'Saturday cartoons' },
    { id: 'sport', name: 'Sports — the Cup' },
    { id: 'snow', name: 'Nothing (snow)' },
  ];
  const TVS = { tex: null, mats: null, t: 0, on: new Set() };
  function tvMats() {
    if (TVS.mats) return TVS.mats;
    TVS.cv = CH.map(() => { const cv = document.createElement('canvas'); cv.width = 128; cv.height = 72; return cv; });
    TVS.tex = TVS.cv.map(cv => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t; });
    TVS.mats = TVS.tex.map(t => new THREE.MeshBasicMaterial({ map: t, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2 }));
    drawTV(0); return TVS.mats;
  }
  function drawTV(t) {
    const G = A.G || {}, calm = G.phase !== 'outbreak';
    TVS.cv.forEach((cv, i) => {
      const g = cv.getContext('2d'), W = 128, H = 72, id = CH[i].id;
      if (id === 'news') {
        const bg = g.createLinearGradient(0, 0, 0, H); bg.addColorStop(0, '#16325c'); bg.addColorStop(1, '#0a1730'); g.fillStyle = bg; g.fillRect(0, 0, W, H);
        g.fillStyle = '#284d86'; for (let k = 0; k < 6; k++) g.fillRect(70 + k * 9, 8, 6, 30);   // the city behind the desk
        g.fillStyle = '#2b2b33'; g.beginPath(); g.ellipse(46, 30, 9, 11, 0, 0, 7); g.fill();     // the anchor's head and suit
        g.fillStyle = '#d9a27c'; g.beginPath(); g.ellipse(46, 31, 7, 9, 0, 0, 7); g.fill();
        g.fillStyle = '#1d2230'; g.fillRect(30, 40, 32, 18); g.fillStyle = '#e9edf2'; g.fillRect(43, 40, 6, 8);
        g.fillStyle = '#5b3a24'; g.fillRect(0, 50, W, 8);
        g.fillStyle = '#c4161c'; g.fillRect(0, 56, 40, 9); g.fillStyle = '#fff'; g.font = 'bold 7px sans-serif'; g.fillText(calm ? 'LIVE' : 'BREAKING', 3, 63);
        g.fillStyle = '#f3f3f3'; g.fillRect(40, 56, W - 40, 9); g.fillStyle = '#111'; g.font = '7px sans-serif';
        const msg = calm ? 'LITTLE LEAGUE FINAL SATURDAY  ·  SUNNY, HIGH OF 74  ·  COUNTY FAIR OPENS  ·  ' : 'STAY INDOORS  ·  DO NOT APPROACH THE SICK  ·  ROADS CLOSED  ·  NATIONAL GUARD DEPLOYED  ·  ';
        const off = (t * 22) % 260; g.save(); g.beginPath(); g.rect(40, 56, W - 40, 9); g.clip(); g.fillText(msg + msg, 42 - off, 63); g.restore();
        g.fillStyle = '#fff'; g.font = 'bold 6px sans-serif'; g.fillText('WMHX 7', 100, 47);
      } else if (id === 'alert') {
        if (calm) {   // a cartoon: a sky, a hill, a bouncing yellow blob
          g.fillStyle = '#7fd0ff'; g.fillRect(0, 0, W, H); g.fillStyle = '#62c255'; g.beginPath(); g.ellipse(64, 80, 90, 34, 0, 0, 7); g.fill();
          const bx = 20 + (t * 30) % 90, by = 40 - Math.abs(Math.sin(t * 4)) * 22; g.fillStyle = '#ffd400'; g.beginPath(); g.arc(bx, by, 8, 0, 7); g.fill();
          g.fillStyle = '#000'; g.beginPath(); g.arc(bx + 3, by - 2, 1.5, 0, 7); g.fill(); g.fillStyle = '#ff5a8a'; g.beginPath(); g.arc(100, 22, 6, 0, 7); g.fill();
        } else {
          const bars = ['#c0c0c0', '#c0c000', '#00c0c0', '#00c000', '#c000c0', '#c00000', '#0000c0'];
          bars.forEach((c2, k) => { g.fillStyle = c2; g.fillRect(k * W / 7, 0, W / 7 + 1, 34); });
          g.fillStyle = Math.floor(t * 2) % 2 ? '#b00000' : '#7a0000'; g.fillRect(0, 34, W, 38);
          g.fillStyle = '#fff'; g.font = 'bold 9px sans-serif'; g.fillText('EMERGENCY ALERT', 18, 48);
          g.font = '7px sans-serif'; const m2 = 'THIS IS NOT A TEST  ·  REMAIN INDOORS  ·  LOCK YOUR DOORS  ·  '; const off = (t * 26) % 240; g.fillText(m2 + m2, 4 - off, 63);
        }
      } else if (id === 'sport') {
        g.fillStyle = '#2f8a35'; g.fillRect(0, 0, W, H); g.fillStyle = '#3a9a40'; for (let k = 0; k < 8; k += 2) g.fillRect(k * 16, 0, 16, H);
        g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1; g.strokeRect(4, 4, W - 8, H - 8); g.beginPath(); g.moveTo(64, 4); g.lineTo(64, H - 4); g.stroke(); g.beginPath(); g.arc(64, 36, 10, 0, 7); g.stroke();
        const ph = t * 0.7; for (let k = 0; k < 10; k++) { const px = 64 + Math.sin(ph + k * 1.7) * 44 + Math.sin(ph * 2.3 + k) * 6, py = 36 + Math.cos(ph * 0.8 + k * 2.1) * 22; g.fillStyle = k < 5 ? '#d22' : '#14c'; g.fillRect(px - 1.5, py - 2, 3, 4); }
        g.fillStyle = '#fff'; g.beginPath(); g.arc(64 + Math.sin(ph * 1.3) * 40, 36 + Math.cos(ph * 1.1) * 18, 1.6, 0, 7); g.fill();
        g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(4, 4, 46, 9); g.fillStyle = '#fff'; g.font = 'bold 6px sans-serif'; g.fillText('HAR 1 - 1 IRB  67\'', 6, 11);
      } else {
        const id2 = g.createImageData(W, H), d = id2.data; for (let k = 0; k < d.length; k += 4) { const v = Math.random() * 255 | 0; d[k] = d[k + 1] = d[k + 2] = v; d[k + 3] = 255; } g.putImageData(id2, 0, 0);
      }
    });
    TVS.tex.forEach(x => x.needsUpdate = true);
  }
  const tvGeo = new THREE.PlaneGeometry(1, 1);
  function tvOn(c, ch) {
    const st = c.state, r = c.rec, W = c.world;
    tvMats();
    if (!st.scr) {
      st.scr = new THREE.Mesh(tvGeo, TVS.mats[0]); st.scr.position.set(r.sx, r.sy, r.sz); st.scr.rotation.y = r.syaw; st.scr.scale.set(r.sw, r.sh, 1); c.scene.add(st.scr);
      st.L = new THREE.PointLight(0x9fc4ff, 0, 6, 1.6); st.L.position.set(r.sx + Math.sin(r.syaw) * 0.6, r.sy, r.sz + Math.cos(r.syaw) * 0.6); W.addLight(st.L);
    }
    st.ch = ch; stopTVSound(st);
    if (ch < 0) { st.scr.visible = false; st.L.intensity = 0; TVS.on.delete(st); return; }
    st.scr.material = TVS.mats[ch]; st.scr.visible = true; TVS.on.add(st); st.pos = { x: r.sx, y: r.sy, z: r.sz };
    tvSoundLoop(c, st);
  }
  function stopTVSound(st) { if (st.snd) { st.snd.stop(0.2); st.snd = null; } st.gen = (st.gen || 0) + 1; }
  function tvSoundLoop(c, st) {
    const gen = st.gen, id = CH[st.ch].id, G = c.G, calm = G.phase !== 'outbreak';
    const next = () => {
      if (st.gen !== gen || st.ch == null || st.ch < 0) return;
      let dur = 4;
      if (id === 'news') { st.snd = c.sound('r/v_news', st.pos, { n: 7, gain: 0.55, ref: 2.5 }); dur = rnd(5, 8); }
      else if (id === 'alert') { if (calm) { st.snd = c.sound(pick(['r/v_laugh_f', 'r/v_laugh_m']), st.pos, { n: 5, gain: 0.35, rate: 1.25, ref: 2 }); dur = rnd(2.5, 4); } else { c.SND.eas && c.SND.eas(6); dur = 7; } }
      else if (id === 'sport') { st.snd = c.sound('r/v_crowd', st.pos, { n: 6, gain: 0.5, ref: 2.5 }); dur = rnd(5, 8); }
      else { c.SND.radioStatic && c.SND.radioStatic(4.2, V3(st.pos.x, st.pos.y, st.pos.z)); dur = 4; }
      if (!calm && Math.random() < 0.5) c.noise(st.pos, 9);   // a TV left on: the dead hear it
      c.later(next, dur);
    };
    next();
  }
  // Maple: every house's TV (on the cabinet, the screen facing the couch)
  function mapleTVs(W) {
    const out = [];
    for (const H of furnHouses()) {
      const [sx, sz] = HP(H, -0.645, 2.6), [ux, uz] = HP(H, -1.35, 2.6);
      const syaw = HY(H, -1, 0);
      out.push({ x: sx, z: sz, y: 1.0, yaw: syaw + Math.PI, floorY: 0, rec: { kind: 'tv', house: H, sx, sy: 1.025, sz, syaw, sw: 1.17, sh: 0.64, btn: HP(H, -0.6, 3.15), stand: { x: ux, z: uz } } });
    }
    return out;
  }
  A.registerSpot({
    id: 'tv', map: '*', radius: 2.2,
    where: W => [...(W.mapId === 'maple' ? mapleTVs(W) : []), ...A.find.furn('tv').map(r => ({ x: r.sx ?? r.x, z: r.sz ?? r.z, y: (r.sy ?? r.y + (r.floorY || 0)) - (r.floorY || 0) - 0.4, yaw: r.yaw, floorY: r.floorY || 0, rec: { ...r, sx: r.sx ?? r.x, sy: r.sy ?? (r.floorY || 0) + r.y, sz: r.sz ?? r.z, syaw: r.syaw ?? r.yaw + Math.PI, sw: r.sw || 0.9, sh: r.sh || 0.5 } }))],
    label: c => c.state.ch == null || c.state.ch < 0 ? 'Turn on the TV' : c.state.ch === CH.length - 1 ? 'Turn off the TV' : 'Change the channel',
    sub: c => { const s = c.state; if (s.ch == null || s.ch < 0) return outbreak(c.G) ? 'it might still get something' : 'see what\'s on'; const n = CH[(s.ch + 1) % CH.length]; return 'on: ' + chName(s.ch, c.G) + (s.ch < CH.length - 1 ? ' · next: ' + chName(s.ch + 1, c.G) : ''); void n; },
    // the story's own TV in the prologue (your living room, "watch TV till lunch") stays the story's
    canUse: (G, P, c) => { if (c.map === 'maple' && G.phase === 'calm' && c.rec.house && G.home && c.rec.house === G.home) return false; if (G.phase === 'news') return false; if (powerOut(c.world) && !(c.state.ch >= 0)) return 'Dead. No power.'; return true; },
    use(c) {
      const r = c.rec, st = c.state, cur = st.ch == null ? -1 : st.ch, nx = cur + 1 >= CH.length ? -1 : cur + 1;
      const b = r.btn ? { x: r.btn[0], y: r.sy - 0.42, z: r.btn[1] } : { x: r.sx, y: r.sy - r.sh / 2 - 0.05, z: r.sz };
      c.face(r.sx, r.sz); c.hands(1, b, { inT: 0.3, hold: 0.2, out: 0.35, curl: 0.6 });
      c.later(() => { c.SND.mech && c.SND.mech('switch', V3(b.x, b.y, b.z)); tvOn(c, nx); if (nx >= 0) c.toast('TV: ' + chName(nx, c.G), 'grey', 'tv'); }, 0.3);
    },
    reset(I) { const st = I.state; stopTVSound(st); if (st.scr) st.scr.visible = false; if (st.L) st.L.intensity = 0; TVS.on.delete(st); },
  });
  function chName(i, G) { const C = CH[i]; return G && G.phase !== 'outbreak' && C.calm ? C.calm : C.name; }
  // the screens: redrawn ten times a second while a TV is on and you're near one; the light flickers with the picture
  A.tick(dt => {
    if (!TVS.on.size || !A.P) return;
    TVS.t += dt; TVS.acc = (TVS.acc || 0) + dt;
    const S = A.P.s; let near = false;
    for (const st of TVS.on) { const d = Math.hypot(st.pos.x - S.pos.x, st.pos.z - S.pos.z); if (d < 25) near = true; if (st.L) st.L.intensity = (st.ch === 3 ? 1.4 : 2.2) * (0.75 + Math.random() * 0.25 + Math.sin(TVS.t * 7) * 0.05); if (d > 40 && st.gen) { /* (the sound keeps going: the dead hear it) */ } }
    if (near && TVS.acc > 0.1) { TVS.acc = 0; drawTV(TVS.t); }
  });

  // the radios (the kitchen radio, the café radio, the airstrip, the warden's): once the story's done with them, tune them
  const ST = [
    { id: 'oldies', name: 'WMHX AM — oldies', files: ['act/d_juke_0', 'act/d_juke_3', 'act/d_juke_2', 'act/d_juke_1'] },
    { id: 'band', name: 'the emergency band' },
    { id: 'static', name: 'static' },
  ];
  function radioPlay(c, st) {
    const gen = st.gen = (st.gen || 0) + 1; if (st.snd) { st.snd.stop(0.2); st.snd = null; }
    if (st.ch == null || st.ch < 0) return;
    const p = c.at, s = ST[st.ch];
    const next = () => {
      if (st.gen !== gen) return;
      let dur = 4;
      if (s.id === 'oldies') { const f = s.files[st.song = ((st.song ?? Math.floor(Math.random() * 4)) + 1) % 4]; st.snd = c.sound(f, p, { gain: 0.45, ref: 2.2, vary: 0 }); dur = 89; }
      else if (s.id === 'band') { st.snd = c.sound('r/v_radio', p, { n: 13, gain: 0.6, ref: 2 }); dur = rnd(4, 7); }
      else { c.SND.radioStatic && c.SND.radioStatic(4, V3(p.x, p.y, p.z)); dur = 4; }
      if (outbreak(c.G) && Math.random() < 0.4) c.noise(p, 8);
      c.later(next, dur);
    };
    next();
  }
  A.registerSpot({
    id: 'radio', map: '*', radius: 1.6,
    where: W => [...W.containers.filter(c => c.kind === 'radio' || c.radio).map(c => ({ x: c.x, z: c.z, y: Math.max(0.6, (c.y || 0.9)) + 0.32, yaw: c.yaw || 0, floorY: c.floorY ?? (c.y > 2.4 ? c.y - 1.2 : 0), c2: c })), ...A.find.furn('radio')],
    label: c => c.state.ch == null || c.state.ch < 0 ? 'Turn on the radio' : c.state.ch === ST.length - 1 ? 'Turn off the radio' : 'Tune the radio',
    sub: c => c.state.ch >= 0 ? 'on: ' + ST[c.state.ch].name : 'turn the dial',
    // the story's broadcast first (main.js offers it on the radio itself): this is for after
    canUse: (G, P, c) => { const rc = c.spot.rec && c.spot.rec.c2; if (G.phase === 'news') return false; if (G.phase === 'outbreak' && rc && rc.kind === 'radio' && G.stage === 0) return false; if (G.phase === 'outbreak' && rc && rc.radio && !G.radioDone) return false; return true; },
    use(c) {
      const st = c.state, p = c.at; c.face(p.x, p.z);
      c.hands(1, { x: p.x, y: p.y - 0.25, z: p.z }, { inT: 0.3, hold: 0.45, out: 0.35, curl: 0.75 });
      c.later(() => { c.SND.mech && c.SND.mech('switch', V3(p.x, p.y, p.z)); st.ch = st.ch == null || st.ch < 0 ? 0 : st.ch + 1 >= ST.length ? -1 : st.ch + 1; radioPlay(c, st); if (st.ch >= 0) c.toast('Radio: ' + ST[st.ch].name, 'grey', 'radio'); }, 0.32);
    },
    reset(I) { I.state.gen = (I.state.gen || 0) + 1; if (I.state.snd) I.state.snd.stop(0.1); },
  });

  // ================================================================ 5 · FRIDGE · MICROWAVE · STOVE
  // The fridge: open the door, grab whatever's still good, eat it right there (once per fridge). The microwave and the
  // stove heat a can of soup or beans from your pack: a real hum and ding, a real sizzle, a blue gas ring on the hob —
  // and a hot meal does you far more good than a cold can (more food, and you heal for a while).
  A.registerSpot({
    id: 'fridge', map: '*', radius: 1.6,
    // (the container itself is "Search the fridge", at its middle: this is the handle, up on the door — aim picks)
    where: W => [...W.containers.filter(c => c.kind === 'fridge' && !/sample/i.test(c.label)).map(c => ({ x: c.x, z: c.z, y: Math.min(1.7, Math.max(0.8, c.y || 1) + 0.42), yaw: c.stand ? c.stand.yaw : c.yaw || 0, floorY: c.floorY ?? (c.y > 2.4 ? c.y - 1.2 : 0), c })), ...(prepAll(W), ALL.fridges)],   // [all] (+ every other fridge in the world)
    label: c => /drink|bar/i.test(fridgeLabel(c)) ? 'Grab a cold drink' : 'Grab a bite from the fridge',
    sub: c => /drink|bar/i.test(fridgeLabel(c)) ? 'something cold' : c.state.ate ? 'nothing left worth eating' : outbreak(c.G) && c.G.day > 1 ? 'if anything\'s still good' : 'leftovers',
    canUse: (G, P, c) => c.state.ate ? 'Nothing left in there I\'d eat.' : (G.food > 92 && G.water > 92 ? 'I\'m not hungry.' : true),
    use(c) {
      const p = c.at, cc = c.c; c.face(p.x, p.z);
      const hp = { x: p.x, y: p.y + 0.15, z: p.z };
      c.hands(1, hp, { inT: 0.35, hold: 0.6, out: 0.35, curl: 0.85 });
      c.later(() => { if (cc && c.world.open(cc)) { c.SND.opening && c.SND.opening('fridge', V3(cc.x, cc.y, cc.z)); } else if (!cc) c.SND.opening && c.SND.opening('fridge', V3(p.x, p.y, p.z)); }, 0.35);   // [all]
      c.later(() => {
        const spoiled = outbreak(c.G) && c.G.day > 2 && Math.random() < 0.4;
        c.state.ate = true;
        if (spoiled) { c.think('Ugh. Everything in here has gone off.', 2.5); c.sound('r/v_cough_m', null, { n: 4, gain: 0.4 }); return; }
        c.anim('Consume', { up: true });
        if (/drink|bar/i.test(fridgeLabel(c))) { /* [all] */ c.later(() => { c.SND.drink && c.SND.drink(); c.G.water = Math.min(100, c.G.water + 30); c.G.stam = Math.min(100, (c.G.stam || 0) + 15); }, 0.8); c.toast(pick(['An ice-cold soda. Still cold!', 'A bottle of water, cold as anything.', 'Orange soda. Warm, but wet.']), 'good', 'water'); return; }
        c.later(() => { c.SND.eat && c.SND.eat(); c.G.food = Math.min(100, c.G.food + 16); c.G.water = Math.min(100, c.G.water + 8); }, 0.8);
        c.toast(pick(['Cold pizza. Still good.', 'Half a sandwich and some milk.', 'Yogurt and a cold chicken leg.', 'Leftover pasta, straight from the box.']), 'good', 'food');
      }, 1.1);
      c.noise(c.at, 2);
    },
  });
  function fridgeLabel(c) { return (c.c && c.c.label) || (c.rec && c.rec.label) || ''; }   // [all]
  const CANS = ['soup', 'beans'];
  const haveCan = G => CANS.find(k => (G.inv[k] || 0) > 0);
  function cookMeal(c, how) {
    const G = c.G, id = haveCan(G), I = { soup: { food: 28, water: 10, name: 'soup' }, beans: { food: 34, water: -2, name: 'beans' } }[id];
    G.inv[id]--;
    c.anim('Consume', { up: true });
    c.later(() => { c.SND.eat && c.SND.eat(); G.food = Math.min(100, G.food + Math.round(I.food * 1.6)); if (I.water) G.water = clamp(G.water + I.water, 0, 100); G.healQ = (G.healQ || 0) + 14; }, 0.8);
    c.buff('hotmeal', 90, { label: 'Hot meal', icon: '🍲', heal: 0.25, stamina: 2 });
    c.toast(how === 'micro' ? `Hot ${I.name}, straight out of the microwave` : `${I.name === 'soup' ? 'Soup' : 'Beans'}, hot from the pan — the best meal in days`, 'good', 'food');
  }
  A.registerKind('microwave', {
    id: 'microwave', radius: 1.5,
    label: c => haveCan(c.G) ? `Heat up the ${haveCan(c.G) === 'soup' ? 'canned soup' : 'beans'}` : 'The microwave',
    sub: c => haveCan(c.G) ? 'a hot meal heals you' : 'nothing to heat up',
    canUse: (G, P, c) => c.state.busy ? 'It\'s already going.' : !haveCan(G) ? 'Nothing to heat up. A can of soup or beans would do.' : powerOut(c.world) ? 'No power. It\'s just a box now.' : true,
    use(c) {
      const p = c.at; c.state.busy = true;
      c.pose('stand', { back: 0.55, leaveLabel: 'Step away', sub: 'wait for the ding', onLeave: () => { if (c.state.snd) c.state.snd.stop(0.2); c.state.busy = false; } });
      c.hands(1, { x: p.x, y: p.y, z: p.z }, { inT: 0.35, hold: 0.3, out: 0.3, curl: 0.6 });
      c.later(() => { c.SND.mech && c.SND.mech('switch', V3(p.x, p.y, p.z)); c.state.snd = c.sound('act/microwave', p, { gain: 0.6, ref: 2, vary: 0 }); c.noise(p, 3); }, 0.4);
      c.later(() => { if (!c.state.busy) return; c.state.busy = false; c.hands(1, { x: p.x, y: p.y, z: p.z }, { inT: 0.3, hold: 0.25, out: 0.3, curl: 0.85 }); c.later(() => { if (c.posed() === 'stand') c.leave(); cookMeal(c, 'micro'); }, 0.5); }, 6.4);
    },
    reset(I) { I.state.busy = false; },
  });
  const panGeo = { pan: new THREE.CylinderGeometry(0.12, 0.1, 0.05, 20, 1, true).translate(0, 0.025, 0), food: new THREE.CylinderGeometry(0.105, 0.105, 0.01, 18), handle: new THREE.BoxGeometry(0.2, 0.015, 0.025) };
  const panMat = { pan: new THREE.MeshStandardMaterial({ color: 0x2a2a2c, metalness: 0.6, roughness: 0.45, side: THREE.DoubleSide }), food: new THREE.MeshStandardMaterial({ color: 0x9a4a22, roughness: 0.6, emissive: 0x200800 }) };
  const flameGeo = new THREE.TorusGeometry(0.07, 0.012, 6, 18).rotateX(Math.PI / 2);
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x4f8dff, transparent: true, opacity: 0.85, toneMapped: false, fog: false, blending: THREE.AdditiveBlending, depthWrite: false });
  A.registerKind('stove', {
    id: 'stove', radius: 1.5,
    label: c => haveCan(c.G) ? `Cook the ${haveCan(c.G) === 'soup' ? 'soup' : 'beans'} on the stove` : 'The stove',
    sub: c => haveCan(c.G) ? 'cooked food does you more good' : 'nothing to cook',
    canUse: (G, P, c) => c.state.busy ? 'It\'s cooking.' : !haveCan(G) ? 'Nothing to cook. Find a can of soup or beans.' : (c.rec.gas === false && powerOut(c.world)) ? 'No power for the hob.' : true,
    use(c) {
      const st = c.state, r = c.rec; st.busy = true;
      const p = { x: c.at.x, y: (r.floorY || 0) + (r.hobY ?? r.y ?? 0.9), z: c.at.z }, fy = p.y + 0.02;   // (rec.hobY: the hob, when the spot sits higher)
      c.pose('stand', { back: 0.55, leaveLabel: 'Step away', sub: 'stir it', onLeave: () => { if (st.snd) st.snd.stop(0.3); if (st.fl) st.fl.visible = false; if (st.L) st.L.intensity = 0; st.busy = false; c.later(() => { if (st.pan && !st.busy) st.pan.visible = false; }, 20); } });
      c.hands(1, { x: p.x + 0.1, y: p.y + 0.05, z: p.z }, { inT: 0.35, hold: 0.35, out: 0.3, curl: 0.7 });
      c.later(() => {
        if (!st.fl) { st.fl = new THREE.Mesh(flameGeo, flameMat); st.fl.position.set(p.x, fy, p.z); c.scene.add(st.fl); st.L = new THREE.PointLight(0x6f9dff, 0, 2.5, 2); st.L.position.set(p.x, fy + 0.1, p.z); c.world.addLight(st.L); }
        if (!st.pan) { st.pan = new THREE.Group(); const pm = new THREE.Mesh(panGeo.pan, panMat.pan), fd = new THREE.Mesh(panGeo.food, panMat.food), hd = new THREE.Mesh(panGeo.handle, panMat.pan); fd.position.y = 0.03; hd.position.set(0.2, 0.035, 0); st.pan.add(pm, fd, hd); st.pan.position.set(p.x, fy + 0.015, p.z); st.pan.rotation.y = c.spot.yaw + Math.PI / 2; c.scene.add(st.pan); }
        st.pan.visible = true; st.fl.visible = true; st.L.intensity = 0.8; c.SND.ignite && c.SND.ignite(V3(p.x, p.y, p.z));
        st.snd = c.sound('act/j_sizzle', p, { gain: 0.55, ref: 2, loop: true, vary: 0 });
      }, 0.5);
      // stir: the right hand circles over the pan
      let t = 0; const stir = c.tick(dt => { t += dt; if (!st.busy) return false; if (t > 1.0 && t < 7.5) c.hands(1, out => (out.set(p.x + Math.cos(t * 5) * 0.06, p.y + 0.12, p.z + Math.sin(t * 5) * 0.06), true), { inT: 0.01, hold: 0.06, out: 0.2, curl: 0.9 }); if (st.fl) st.fl.scale.setScalar(1 + Math.sin(t * 30) * 0.05); return t < 8.2; });
      c.later(() => { if (!st.busy) return; st.busy = false; if (st.snd) st.snd.stop(0.5); if (st.fl) st.fl.visible = false; if (st.L) st.L.intensity = 0; c.noise(p, 4); c.later(() => { if (c.posed() === 'stand') c.leave(); cookMeal(c, 'stove'); }, 0.3); }, 8.0);
      void stir;
    },
    reset(I) { const st = I.state; if (st.fl) st.fl.visible = false; if (st.L) st.L.intensity = 0; st.busy = false; },
  });

  // ================================================================ 6 · SINK (kitchen sink, bathroom basin, a cell's steel sink)
  // Lean in, turn the tap (real running water, a real stream into the bowl), cup your hands and drink; if there's
  // blood on your hands from the last fight, scrub it off first.
  const streamGeo = new THREE.CylinderGeometry(0.011, 0.016, 1, 8, 1, true).translate(0, -0.5, 0);
  const streamMat = new THREE.MeshPhysicalMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.55, roughness: 0.05, metalness: 0, transmission: 0, depthWrite: false });
  function waterStream(c, st, top, len) {
    if (!st.wm) { st.wm = new THREE.Mesh(streamGeo, streamMat); c.scene.add(st.wm); }
    st.wm.position.set(top.x, top.y, top.z); st.wm.scale.set(1, len, 1); st.wm.visible = true;
    return () => { if (st.wm) st.wm.visible = false; };
  }
  A.registerKind(['sink', 'basin'], {
    id: 'sink', radius: 1.4,
    label: c => bloody(c.G) ? 'Wash the blood off your hands' : 'Drink from the tap',
    sub: c => bloody(c.G) ? 'and get a drink' : c.G.water > 90 ? 'not thirsty' : 'cold water',
    canUse: (G, P, c) => c.state.busy ? false : (c.rec.dry ? 'Dry. Nothing comes out.' : true),
    use(c) {
      const r = c.rec, st = c.state, fy = r.floorY || 0, top = fy + (r.y || 0.9);
      // the tap: behind the bowl, a hand-width up
      const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw);
      const mh = A.map === 'maple' && !r.tap ? r.house : null, mt = mh && r.kind === 'sink' ? HP(mh, -0.9, -4.66) : mh && r.kind === 'basin' ? HP(mh, 5.72, -0.55) : null;
      const tap = r.tap ? { x: r.tap[0], y: fy + r.tapY, z: r.tap[1] } : mt ? { x: mt[0], y: fy + (r.kind === 'sink' ? 1.13 : 1.0), z: mt[1] } : { x: r.x + fx * 0.16, y: top + 0.2, z: r.z + fz * 0.16 };
      const bowl = { x: r.x, y: top - 0.05, z: r.z };
      const washing = bloody(c.G);
      st.busy = true;
      const h = c.pose('lean', { bend: 0.36, back: 0.5, leaveLabel: 'Step back', sub: 'or walk away', onLeave: () => { st.busy = false; if (st.snd) st.snd.stop(0.3); if (st.wOff) st.wOff(); } });
      c.hands(1, tap, { inT: 0.35, hold: 0.25, out: 0.3, curl: 0.7 });
      c.later(() => { c.SND.mech && c.SND.mech('switch', V3(tap.x, tap.y, tap.z)); st.snd = c.sound('act/d_pour', tap, { gain: 0.6, ref: 1.6, loop: true, vary: 0 }); st.wOff = waterStream(c, st, { x: tap.x, y: tap.y - 0.03, z: tap.z }, Math.max(0.12, tap.y - 0.03 - (top - 0.12))); }, 0.4);
      const under = { x: tap.x, y: tap.y - 0.14, z: tap.z };
      let t = 0; const mouth = out => { const B = c.S && c.S.B.Head; if (!B) return false; B.getWorldPosition(out); out.y -= 0.08; out.x += fx * 0.1; out.z += fz * 0.1; return true; };
      const T1 = washing ? 4.2 : 1.0;
      c.tick(dt => {
        if (!h.on || !st.busy) return false;
        t += dt;
        if (washing && t > 0.8 && t < T1) { const k = Math.sin(t * 9) * 0.05; c.hands(1, out => (out.set(under.x + k * fz, under.y, under.z - k * fx), true), { inT: 0.05, hold: 0.06, out: 0.2, curl: 0.4 }); c.hands(-1, out => (out.set(under.x - k * fz, under.y - 0.02, under.z + k * fx), true), { inT: 0.05, hold: 0.06, out: 0.2, curl: 0.4 }); }
        // cupped hands under the water, then up to your mouth (three handfuls)
        const d = t - T1; if (d > 0 && d < 4.5) { const ph = (d % 1.5) / 1.5; c.hands(0, ph < 0.45 ? under : mouth, { inT: 0.25, hold: 0.12, out: 0.25, curl: 0.35 }); if (Math.abs(ph - 0.62) < dt / 1.5 + 0.001) c.SND.drink && Math.random() < 0.5 && c.SND.drink(); }
        if (d >= 4.6) { st.busy = false; if (st.snd) st.snd.stop(0.3); if (st.wOff) st.wOff(); c.SND.mech && c.SND.mech('switch', V3(tap.x, tap.y, tap.z)); c.later(() => h.on && c.leave('code'), 0.35); return false; }
        return true;
      });
      c.later(() => { if (!st.busy && !h.on) return; if (washing) { wash(c.G); c.toast('Hands clean. Water runs pink, then clear.', 'grey', 'water'); } }, T1);
      c.later(() => { c.G.water = Math.min(100, c.G.water + 34); }, T1 + 3.0);
      c.later(() => { if (c.G.water > 60) c.toast('Cold, clean water', 'good', 'water'); }, T1 + 3.1);
      c.noise(c.at, 3);
    },
    reset(I) { const st = I.state; st.busy = false; if (st.wm) st.wm.visible = false; },
  });

  // ================================================================ 7 · FLUSH (every toilet)
  // Point at the handle on the tank (the seat is the "sit" spot — aim decides which you get). A real flush, loud
  // enough for the dead in the next room; the tank takes a while to fill again.
  A.registerSpot({
    id: 'flush', map: '*', radius: 1.4,
    where: () => A.find.furn('toilet').filter(r => r.lever).map(r => ({ x: r.lever[0], z: r.lever[1], y: r.leverY, yaw: r.yaw, floorY: r.floorY || 0, rec: r })),
    label: 'Flush the toilet',
    sub: c => (c.state.full ?? 0) > c.G.t ? 'the tank\'s still filling' : (c.G.phase === 'outbreak' ? 'loud — they\'ll hear it' : ''),
    canUse: (G, P, c) => (c.state.full ?? 0) > G.t ? 'Still filling up. Give it a few seconds.' : true,
    use(c) {
      const p = c.at;
      c.face(c.rec.x, c.rec.z);
      c.hands(1, { x: p.x, y: p.y, z: p.z }, { inT: 0.28, hold: 0.3, out: 0.35, curl: 0.7 });
      c.later(() => {
        c.sound('act/flush', p, { n: 2, gain: 0.95, ref: 2.2 });
        c.noise(p, c.G.phase === 'outbreak' ? 8 : 3);
        c.state.full = c.G.t + 10;
        if (c.G.phase === 'outbreak') c.later(() => c.think(['Probably the last flush this town hears for a while.', 'Still works. Water pressure\'s holding — for now.', 'Loud. Too loud.'][Math.floor(Math.random() * 3)], 3), 1.2);
      }, 0.3);
    },
  });

  // ================================================================ 8 · SHOWERS
  // Step in, turn it on: real water from the shower head (a fall of streaks), the hiss of a real shower. A few seconds
  // under it washes off the blood and the fear: you come out fresh (stamina comes back faster for a while). Noisy.
  let rainGeo = null;
  const rainMat = new THREE.LineBasicMaterial({ color: 0xd8ecff, transparent: true, opacity: 0.45, depthWrite: false, fog: false });
  function showerRain(c, st, head, floorY) {
    if (!rainGeo) { const n = 60, pos = new Float32Array(n * 6); rainGeo = new THREE.BufferGeometry(); rainGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); rainGeo.userData.n = n; }
    if (!st.rain) { st.rain = new THREE.LineSegments(rainGeo.clone(), rainMat); st.rain.frustumCulled = false; c.scene.add(st.rain); st.seeds = Array.from({ length: rainGeo.userData.n }, () => [Math.random(), Math.random() * 6.28, Math.random() * 0.16]); }
    st.rain.visible = true;
    const arr = st.rain.geometry.attributes.position.array, H = head.y - floorY;
    return dt => {
      for (let i = 0; i < st.seeds.length; i++) {
        const s = st.seeds[i]; s[0] = (s[0] + dt * 2.4) % 1;
        const y = head.y - s[0] * H, sp = 0.04 + s[0] * 0.25, x = head.x + Math.cos(s[1]) * (s[2] + sp * 0.4), z = head.z + Math.sin(s[1]) * (s[2] + sp * 0.4);
        arr.set([x, y, z, x, y - 0.11, z], i * 6);
      }
      st.rain.geometry.attributes.position.needsUpdate = true;
    };
  }
  A.registerKind('shower', {
    id: 'shower', radius: 1.6,
    label: c => c.state.on ? 'Turn off the shower' : 'Take a shower',
    sub: c => c.state.on ? '' : bloody(c.G) ? 'wash the blood and the dirt off' : 'loud — the pipes bang',
    canUse: (G, P, c) => c.rec.dry ? 'Nothing. The water\'s off.' : true,
    use(c) {
      const r = c.rec, st = c.state, fy = r.floorY || 0;
      const H = A.map === 'maple' && !r.head ? r.house : null, mh = H ? HP(H, 5.2, -4.6) : null, ms = H ? HP(H, 5.22, -4.12) : null, mo = H ? HP(H, 4.15, -3.3) : null;
      const head = mh ? { x: mh[0], y: fy + 1.9, z: mh[1] } : r.head ? { x: r.head[0], y: fy + (r.headY || 2.0), z: r.head[1] } : { x: r.x, y: fy + 2.0, z: r.z };
      const spot = ms ? { x: ms[0], z: ms[1], yaw: HY(H, 0, -1), up: 0.14 } : { x: r.x, z: r.z, yaw: r.yaw, up: r.up || 0 };
      const out = mo || r.out || null;
      if (st.on) { c.leave(); return; }
      st.on = true; let t = 0, rain = null;
      const stop = () => { st.on = false; if (st.snd) st.snd.stop(0.4); if (st.rain) st.rain.visible = false; };
      const h = c.pose('stand', {
        at: { x: spot.x, z: spot.z, y: 1.2, yaw: spot.yaw, floorY: fy }, back: 0,
        pivot: { x: spot.x, z: spot.z }, stand: out ? { x: out[0], z: out[1] } : null, keepOnHit: false,
        prompt: () => ({ label: 'Turn off the shower', sub: t > 5 ? 'all clean' : 'a minute more', go: () => c.leave('use') }),
        onLeave: stop,
        update(dt, hh) {
          t += dt; if (rain) rain(dt);
          { const S = c.S, k = hh.w, e = k * k * (3 - 2 * k); S.pivot.position.set(S.pos.x + (spot.x - S.pos.x) * e, fy + spot.up * e, S.pos.z + (spot.z - S.pos.z) * e); }   // (standing in the tub, over its rim)
          // scrub: hands over the head and face, then the arms
          if (hh.phase === 'on' && t > 1 && Math.floor(t * 2) % 3 === 0) { const B = c.S.B.Head; if (B) c.hands(Math.floor(t) % 2 ? 1 : -1, out => (B.getWorldPosition(out), out.y += 0.06, true), { inT: 0.2, hold: 0.15, out: 0.25, curl: 0.4 }); }
          if (t > 5 && !st.clean) { st.clean = true; wash(c.G); try { window.BODY && window.BODY.clean(true); } catch { }   /* [integ] body.js: the dirt (and the clothes' mud) is gone */ c.buff('fresh', 150, { label: 'Fresh', icon: '🚿', stamina: 4, noWinded: true }); c.toast(bloody(c.G) ? 'Clean' : 'Hot water. You feel like a person again.', 'good', 'water'); }
        },
      });
      void h;
      st.clean = false;
      c.hands(1, { x: head.x, y: head.y - 0.55, z: head.z }, { inT: 0.35, hold: 0.25, out: 0.3, curl: 0.7 });
      c.later(() => { if (!st.on) return; rain = showerRain(c, st, head, fy); st.snd = c.sound('act/sd_shower', head, { gain: 0.6, ref: 2, loop: true, vary: 0 }); c.noise(c.at, outbreak(c.G) ? 9 : 3); }, 0.45);
    },
    reset(I) { const st = I.state; st.on = false; if (st.rain) st.rain.visible = false; },
  });

  // ================================================================ 9 · READ (bookshelves, the magazine on the coffee table, newspapers)
  // Take it down, hold it open in both hands (a real book in them), and read a page (the world waits in single player).
  // Every page is short, and ends in something worth knowing out here.
  const BOOKS = {
    book: [
      ['The Long Road North (a thriller)', 'Marla kept the engine running. "Two minutes," she said, but they both knew the town had been quiet for too long. Quiet was never good.', 'Quiet is never good. If the street goes silent, something scared the birds.'],
      ['Backyard Birds of the Valley', 'The blue jay is a loud and clever bird. It warns the whole yard when a cat or a hawk is near — listen for its harsh "jay! jay!" call.', 'Animals hear trouble first. When everything goes quiet, look around.'],
      ['Scouts\' Field Handbook', 'Water is more important than food. A person can last three weeks without food, but only about three days without water.', 'Drink first, eat second. Taps, fridges and bottles all count.'],
      ['Grandma\'s Kitchen Secrets', 'Soup tastes better when it\'s hot — and a warm meal does more for a tired body than any cold snack from a can.', 'Heat your cans on a stove or a microwave: a hot meal heals you.'],
      ['The Mystery of Hollow Creek', '"Don\'t open the cellar," the old man said. Naturally, the twins opened the cellar.', 'Before you open a door, listen. Knock first if you\'re not sure.'],
      ['Home Repair for Beginners', 'A sturdy door can take a lot of punishment, but nothing holds forever. Always know your second way out.', 'Every room needs two ways out.'],
    ],
    magazine: [
      ['Valley Life — Spring Issue', '10 TIPS FOR A BETTER LAWN · Our readers\' prize-winning tomatoes · The new diner on Main: is the pie worth the wait? (Yes.)', 'A lawnmower or a car alarm can be heard streets away — by everyone.'],
      ['Motor Weekly', 'Pickup trucks: tough, simple and easy to fix. Always keep the tank at least a quarter full — you never know.', 'A vehicle needs fuel AND keys. Check bodies, drawers and cabinets.'],
      ['Teen Scene', 'QUIZ: What kind of friend are you? Mostly A: the one who always has a plan. Mostly B: the one who makes everyone laugh.', 'Sprinting tires you out. Sit down for a minute to get your breath back.'],
    ],
    paper: [
      ['The Valley Gazette — Saturday', 'LITTLE LEAGUE FINAL TODAY! The Hornets face the Badgers at noon. Also: county hospital reports "a few cases of a nasty flu" — doctors say stay home if you feel sick.', 'Infected people get sick fast. Antibiotics slow the fever.'],
      ['The Valley Gazette — Weather & Notices', 'Sunny, high of 74. LOST CAT: grey, answers to "Pickles". Church bake sale moved to Sunday. Power company works on Elm St. next week.', 'At night, a lit window is a beacon. Lights off when you\'re hiding.'],
    ],
  };
  const bookGeo = new THREE.BoxGeometry(0.15, 0.022, 0.21);
  const bookMats = [0x7a2a24, 0x24476e, 0x2f5a33, 0x6b5422].map(c2 => new THREE.MeshStandardMaterial({ color: c2, roughness: 0.75 }));
  const pageMat = new THREE.MeshStandardMaterial({ color: 0xeee6d2, roughness: 0.95 });
  function readIt(c, kind) {
    const G = c.G, S = c.S, st = c.state;
    const list = BOOKS[kind] || BOOKS.book;
    st.page = ((st.page ?? Math.floor(Math.random() * list.length)) + 1) % list.length;
    const [title, text, tip] = list[st.page];
    // the book in your hands, held open in front of your chest
    const held = new THREE.Group(); const cover = new THREE.Mesh(bookGeo, bookMats[st.page % 4]); const pages = new THREE.Mesh(bookGeo, pageMat); pages.scale.set(0.95, 0.6, 0.94); pages.position.y = 0.012; held.add(cover, pages);
    if (kind !== 'book') { cover.material = pageMat; cover.scale.set(1.3, 0.2, 1.2); pages.visible = false; }
    c.scene.add(held);
    const fwd = V3(), tmp = V3();
    const at = out => { const B = S.B.Spine2 || S.B.Spine1; B.getWorldPosition(out); fwd.set(Math.sin(S.yaw), 0, Math.cos(S.yaw)); out.addScaledVector(fwd, 0.32); out.y -= 0.12; return true; };
    let alive = true;
    c.tick(() => { if (!alive) return false; at(tmp); held.position.copy(tmp); held.rotation.set(-0.7, S.yaw, 0, 'YXZ'); return true; });
    const side = sd => out => { at(out); out.x += Math.cos(S.yaw) * 0.09 * sd; out.z -= Math.sin(S.yaw) * 0.09 * sd; return true; };
    c.hands(1, side(-1), { inT: 0.35, hold: Infinity, curl: 0.6 }); c.hands(-1, side(1), { inT: 0.35, hold: Infinity, curl: 0.6 });
    c.sound('act/page', c.at, { n: 3, gain: 0.6, ref: 1.5 });
    const done = () => { alive = false; held.removeFromParent(); c.hands(1, null); c.hands(-1, null); };
    c.later(() => c.minigame(host => {
      host.title(title);
      const p = document.createElement('div'); p.style.cssText = 'max-width:440px;font:16px/1.5 Georgia,serif;color:#f4ead2;background:rgba(255,248,230,.06);border:1px solid rgba(255,230,170,.18);border-radius:6px;padding:12px 14px';
      p.textContent = text; host.el.appendChild(p);
      const tp = document.createElement('div'); tp.style.cssText = 'max-width:440px;font:14px/1.4 Oswald,system-ui,sans-serif;color:#bfe8b0'; tp.textContent = '✎ ' + tip; host.el.appendChild(tp);
      const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap;justify-content:center';
      row.appendChild(host.button(kind === 'paper' ? 'Next story' : 'Turn the page', () => { c.sound('act/page', c.at, { n: 3, gain: 0.6, ref: 1.5 }); st.page = (st.page + 1) % list.length; const [t2, x2, tp2] = list[st.page]; host.title(t2); p.textContent = x2; tp.textContent = '✎ ' + tp2; }));
      row.appendChild(host.button('Put it down', () => host.close(true)));
      host.el.appendChild(row);
      host.foot(c.touch ? '' : 'Esc to stop reading');
      host.onKey((code, down) => { if (down && (code === 'KeyE' || code === 'Space' || code === 'Enter')) host.close(true); });
    }, { title }).then(() => { done(); c.sound('act/page', c.at, { n: 3, gain: 0.4, ref: 1.5, rate: 0.9 }); }), 0.45);
  }
  A.registerSpot({
    id: 'read', map: '*', radius: 1.5,
    where: W => {
      const out = [];
      if (W.mapId === 'maple') for (const H of furnHouses()) {
        { const [x, z] = HP(H, -5.05, 4.5); out.push({ x, z, y: 1.6, yaw: HY(H, 0, 1), floorY: 0, rec: { kind: 'book', name: 'a book' } }); }
        { const [x, z] = HP(H, -3.7, 2.4); out.push({ x, z, y: 0.47, yaw: HY(H, -1, 0), floorY: 0, rec: { kind: 'magazine', name: 'the magazine' } }); }
        { const [x, z] = HP(H, 2.8, 4.44); out.push({ x, z, y: 0.64, yaw: HY(H, 0, 1), floorY: 0, rec: { kind: 'book', name: 'the book on the nightstand' } }); }   // [all]
      }
      for (const r of A.find.furn(['books', 'magazine', 'paper'])) out.push({ x: r.x, z: r.z, y: r.y, yaw: r.yaw, floorY: r.floorY || 0, rec: { kind: r.kind === 'books' ? 'book' : r.kind, name: r.name } });
      for (const n of NEWS) out.push({ x: n.x, z: n.z, y: 0.12, yaw: n.yaw, floorY: n.fy || 0, obj: n.mesh, rec: { kind: 'paper', name: 'the newspaper' } });
      return out;
    },
    label: c => 'Read ' + (c.rec.name || 'a book'),
    sub: c => c.rec.kind === 'book' ? 'take one off the shelf' : c.rec.kind === 'paper' ? 'Saturday\'s edition' : 'flip through it',
    use(c) { const p = c.at; c.face(p.x, p.z); c.hands(1, p, { inT: 0.3, hold: 0.15, out: 0.25, curl: 0.9 }); c.later(() => readIt(c, c.rec.kind), 0.3); },
  });
  // newspapers on the front path of some Maple houses (rolled, in a plastic sleeve: the morning delivery)
  const NEWS = [];
  build('maple', K => {
    NEWS.length = 0;
    const W = A.world; if (!W) return;
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 32; const g = cv.getContext('2d');
    g.fillStyle = '#e9e4d6'; g.fillRect(0, 0, 128, 32); g.fillStyle = '#222'; for (let i = 0; i < 9; i++) g.fillRect(4 + i * 14, 4, 10, 2 + (i % 3)); for (let y = 10; y < 30; y += 3) g.fillRect(2, y, 124, 1);
    g.fillStyle = 'rgba(80,150,255,.28)'; g.fillRect(0, 0, 128, 32);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping;
    const geo = new THREE.CylinderGeometry(0.045, 0.045, 0.3, 12).rotateZ(Math.PI / 2), mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 });
    const hs = W.houses.filter(H => H.front && H.rooms && H.rooms.length > 2);
    const im = new THREE.InstancedMesh(geo, mat, hs.length); let n = 0; const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    hs.forEach((H, i) => {
      if ((i * 7 + 3) % 3 === 0) return;   // two houses in three still got theirs
      const D = H.front, out = V3(D.x, 0, D.z).sub(V3(H.x, 0, H.z)).setY(0).normalize();
      const x = D.x + out.x * 2.6 + out.z * 0.6, z = D.z + out.z * 2.6 - out.x * 0.6;
      const fy = W.groundY ? W.groundY(x, z, 0.5, true) : 0;
      if (!A.spaceFree(x, z, 0.9)) return;
      const yaw = Math.atan2(out.x, out.z) + 0.6 + i;
      q.setFromAxisAngle(UPV, yaw); m4.compose(V3(x, fy + 0.045, z), q, V3(1, 1, 1)); im.setMatrixAt(n++, m4);
      NEWS.push({ x, z, fy, yaw: Math.atan2(D.x - x, D.z - z) + Math.PI, mesh: null });
    });
    im.count = n; im.castShadow = false; im.receiveShadow = true; A.scene.add(im); NEWS.im = im;
  });

  // ================================================================ 10 · PICK UP & THROW · 11 · KICK
  // Loose things in the world — a ball in a backyard, cans and bottles on the sidewalk, anything you take off an open
  // shelf — are real objects with weight: walk into a ball and you kick it; E picks a thing up (it sits in your hand);
  // E again throws it where you're looking (an overhand throw). It flies, bounces, rolls, clatters or smashes — and
  // the noise pulls the dead towards it (throw a can down the street to lead them away).
  const LO = { list: [], world: null, held: null };
  const loGeo = {
    ball: new THREE.SphereGeometry(0.11, 18, 12), soccer: new THREE.IcosahedronGeometry(0.11, 2),
    can: new THREE.CylinderGeometry(0.033, 0.033, 0.12, 14), bottle: new THREE.CylinderGeometry(0.035, 0.035, 0.26, 12),
    toy: new THREE.SphereGeometry(0.11, 16, 12),   // [all] the kids' rubber balls
  };
  { // the bottle: a lathed neck (one geometry for all of them)
    const pts = [[0, -0.13], [0.035, -0.13], [0.037, -0.12], [0.037, 0.04], [0.03, 0.07], [0.014, 0.1], [0.013, 0.13], [0, 0.13]].map(([x, y]) => new THREE.Vector2(x, y));
    loGeo.bottle = new THREE.LatheGeometry(pts, 12);
  }
  function ballTex(kind) {
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const g = cv.getContext('2d');
    if (kind === 'ball') { g.fillStyle = '#d4671f'; g.fillRect(0, 0, 128, 64); for (let i = 0; i < 400; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.12})`; g.fillRect(Math.random() * 128, Math.random() * 64, 1, 1); } g.strokeStyle = '#1b0f08'; g.lineWidth = 2; g.beginPath(); g.moveTo(0, 32); g.lineTo(128, 32); g.moveTo(32, 0); g.lineTo(32, 64); g.moveTo(96, 0); g.lineTo(96, 64); g.stroke(); g.beginPath(); g.ellipse(64, 32, 18, 32, 0, 0, 7); g.stroke(); }
    else if (kind === 'can') { const cs = ['#c8102e', '#1d5fbf', '#1f8a3a', '#e3a21a']; g.fillStyle = pick(cs); g.fillRect(0, 0, 128, 64); g.fillStyle = '#fff'; g.font = 'bold 20px sans-serif'; g.fillText(pick(['COLA', 'FIZZ', 'POP!', 'ZING']), 20, 40); g.fillStyle = '#ccc'; g.fillRect(0, 0, 128, 5); g.fillRect(0, 59, 128, 5); }
    else { g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 64); g.fillStyle = '#111'; for (let i = 0; i < 12; i++) { const x = (i % 4) * 34 + (Math.floor(i / 4) % 2) * 17, y = Math.floor(i / 4) * 24; g.beginPath(); g.arc(x, y + 8, 7, 0, 7); g.fill(); } }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  let loMats = null;
  const loMat = kind => {
    loMats ||= {
      ball: new THREE.MeshStandardMaterial({ map: ballTex('ball'), roughness: 0.7 }),
      soccer: new THREE.MeshStandardMaterial({ map: ballTex('soccer'), roughness: 0.5 }),
      can: [0, 1, 2, 3].map(() => new THREE.MeshStandardMaterial({ map: ballTex('can'), roughness: 0.35, metalness: 0.6 })),
      bottle: [0x3d6b2a, 0x6b3a12, 0x9fb7a8].map(c2 => new THREE.MeshPhysicalMaterial({ color: c2, roughness: 0.15, metalness: 0, transparent: true, opacity: 0.8 })),
      toy: [0xd8342c, 0x2f6fd0, 0xf2c230].map(c2 => new THREE.MeshStandardMaterial({ color: c2, roughness: 0.45 })),   // [all]
    };
    const m = loMats[kind]; return Array.isArray(m) ? pick(m) : m;
  };
  const LOI = { ball: { r: 0.11, bounce: 0.72, name: 'the basketball', noise: 9 }, soccer: { r: 0.11, bounce: 0.6, name: 'the football', noise: 8 }, can: { r: 0.04, bounce: 0.35, name: 'the can', noise: 14 }, bottle: { r: 0.04, bounce: 0.2, name: 'the bottle', noise: 22 }, toy: { r: 0.11, bounce: 0.78, name: 'the rubber ball', noise: 5 } };   // [all]
  const BALLISH = k => k === 'ball' || k === 'soccer' || k === 'toy';
  function spawnLoose(kind, x, z, fy, opt = {}) {
    const mesh = new THREE.Mesh(loGeo[kind], loMat(kind)); mesh.castShadow = true;
    const I = LOI[kind], o = { kind, mesh, pos: V3(x, fy + (kind === 'bottle' || kind === 'can' ? I.r : I.r), z), vel: V3(), fy, rest: true, gone: false, spin: V3(), q: new THREE.Quaternion(), r: I.r, home: [x, z, fy], dyn: !!opt.dyn };
    if (kind === 'can' || kind === 'bottle') { mesh.rotation.set(Math.PI / 2, 0, Math.random() * 6); o.lying = true; o.pos.y = fy + I.r; }
    mesh.position.copy(o.pos); A.scene.add(mesh); LO.list.push(o); return o;
  }
  function resetLoose() {
    for (const o of LO.list) { if (o.dyn) { o.gone = true; o.mesh.visible = false; continue; } o.gone = false; o.mesh.visible = true; o.pos.set(o.home[0], o.home[2] + o.r, o.home[1]); o.vel.set(0, 0, 0); o.rest = true; o.fy = o.home[2]; o.mesh.position.copy(o.pos); }
    LO.held = null;
  }
  // where the loose things start: balls in some backyards and driveways, litter on the sidewalks, the prison yard's
  // basketballs, a football on the desert square and at the jungle camp
  build('*', () => {
    for (const o of LO.list) o.mesh.removeFromParent(); LO.list.length = 0; LO.held = null; LO.world = A.world;
    const W = A.world, m = W.mapId, place = (kind, x, z, r = 0.9) => { const f = A.findFree(x, z, r, 3); if (!f) return; const fy = W.groundY ? W.groundY(f.x, f.z, 0.3, true) : 0; spawnLoose(kind, f.x, f.z, fy); };
    // [all] every ball the builders left lying about (the one under each driveway hoop, the kids' rubber balls on the
    // lawns, in the playground, on the living-room rug) is a real one: kick it, pick it up, throw it, shoot it
    for (const b of W.actBalls || []) { const fy = 0; spawnLoose(b.kind, b.x, b.z, fy); }
    W.actBalls = [];
    if (m === 'maple') {
      const hs = W.houses.filter(H => H.rooms && H.rooms.length > 2);
      hs.forEach((H, i) => { if (i % 3 === 0) { const [x, z] = HP(H, -3 + (i % 5), -8.5); place(i % 2 ? 'soccer' : 'ball', x, z); } if (i % 4 === 1) { const [x, z] = HP(H, 4.5, 9.2); place(i % 8 === 1 ? 'bottle' : 'can', x, z, 0.6); } });
    } else if (m === 'prison') { place('can', 4, 9, 0.6); place('can', 0, 50, 0.6); place('bottle', 10, 48, 0.6); }
    else if (m === 'desert') { const sq = (W.mapInfo && W.mapInfo.spots && W.mapInfo.spots.square) || { x: 0, z: 0 }; place('soccer', sq.x + 4, sq.z + 3); place('can', sq.x - 3, sq.z + 5, 0.6); place('bottle', sq.x + 6, sq.z - 4, 0.6); }
    else if (m === 'jungle') { const c0 = W.containers.find(c => /stove|camp/i.test(c.label)); if (c0) { place('soccer', c0.x + 3, c0.z + 2); place('can', c0.x - 2, c0.z + 2.5, 0.6); } }
    else if (m === 'stadium') { const c0 = W.containers.find(c => /burger van/i.test(c.label)); if (c0) { place('can', c0.x + 3, c0.z + 2, 0.6); place('bottle', c0.x - 3, c0.z + 3, 0.6); place('can', c0.x + 5, c0.z - 2, 0.6); } }
    for (let i = 0; i < 6; i++) { const o = spawnLoose(i % 2 ? 'bottle' : 'can', 0, 0, -50, { dyn: true }); o.gone = true; o.mesh.visible = false; }   // (a pool for things taken off shelves)
  });
  const tmpV = V3(), tmpV2 = V3(), stepV = V3();
  function stepLoose(o, dt) {
    const W = A.world;
    o.vel.y -= 9.8 * dt;
    stepV.copy(o.vel).multiplyScalar(dt);
    const L = stepV.length();
    if (L > 1e-5 && W.ray) {
      const h = W.ray(tmpV.copy(o.pos), tmpV2.copy(stepV).divideScalar(L), L + o.r, true);
      if (h && h.box) { const n = h.n; const vn = o.vel.dot(n); if (vn < 0) { o.vel.addScaledVector(n, -(1 + LOI[o.kind].bounce) * vn); o.vel.multiplyScalar(0.8); landFx(o, Math.abs(vn)); } stepV.copy(o.vel).multiplyScalar(dt); }
    }
    o.pos.add(stepV);
    const g = W.groundY ? W.groundY(o.pos.x, o.pos.z, o.pos.y) : 0;
    if (o.pos.y - o.r < g) {
      o.pos.y = g + o.r; o.fy = g;
      if (o.vel.y < -0.6) { const v = -o.vel.y; landFx(o, v); o.vel.y = v * LOI[o.kind].bounce; if (o.kind === 'bottle' && v > 4) { smash(o); return; } }
      else o.vel.y = 0;
      const fr = BALLISH(o.kind) ? 0.6 : 2.5; /* [all] */ const sp = Math.hypot(o.vel.x, o.vel.z);
      if (sp > 0) { const k = Math.max(0, sp - fr * dt) / sp; o.vel.x *= k; o.vel.z *= k; }
      if (sp < 0.05 && Math.abs(o.vel.y) < 0.3) { o.vel.set(0, 0, 0); o.rest = true; if (o.kind === 'can' || o.kind === 'bottle') { o.mesh.rotation.set(Math.PI / 2, 0, o.mesh.rotation.z); } }
    }
    W.collide && (tmpV.set(o.pos.x, o.fy, o.pos.z), W.collide(tmpV, o.r), (Math.abs(tmpV.x - o.pos.x) + Math.abs(tmpV.z - o.pos.z) > 1e-4 && (o.vel.x *= -0.5, o.vel.z *= -0.5, o.pos.x = tmpV.x, o.pos.z = tmpV.z)));
    // roll / tumble
    const sp = Math.hypot(o.vel.x, o.vel.z);
    if (sp > 0.01) { tmpV.set(o.vel.z, 0, -o.vel.x).normalize(); o.mesh.rotateOnWorldAxis(tmpV, sp * dt / o.r * (BALLISH(o.kind) ? 1 : 0.3)); }   // [all]
    o.mesh.position.copy(o.pos);
  }
  function landFx(o, v) {
    if (v < 0.8) return;
    const p = o.pos, g = Math.min(1, v / 7);
    if (BALLISH(o.kind)) A.sound('r/hit_punch', p, { n: 24, gain: 0.25 * g + 0.08, rate: o.kind === 'ball' ? 0.75 : o.kind === 'toy' ? 1.15 : 0.9, ref: 2 });   // [all]
    else if (o.kind === 'can') A.sound('r/metal_fall', p, { n: 5, gain: 0.25 * g + 0.1, rate: 1.7, ref: 2 });
    else A.sound('r/glass', p, { n: 7, gain: 0.15 * g, rate: 1.6, ref: 2 });
    if (v > 2.5) A.noise(V3(p.x, p.y, p.z), LOI[o.kind].noise * g + 3);
  }
  function smash(o) {
    const p = o.pos.clone(); A.SND && A.SND.glass && A.SND.glass(p, 0.6); A.noise(p, 22);
    o.gone = true; o.mesh.visible = false; if (LO.held === o) LO.held = null;
  }
  // a ball you run into gets kicked
  function autoKick(o, S) {
    const dx = o.pos.x - S.pos.x, dz = o.pos.z - S.pos.z, d = Math.hypot(dx, dz);
    if (d > 0.42 || Math.abs((S.gy || 0) - o.fy) > 0.5) return;
    const sp = Math.hypot(S.vel.x, S.vel.z); if (sp < 0.8) { if (d < 0.32) { o.pos.x = S.pos.x + dx / (d || 1) * 0.33; o.pos.z = S.pos.z + dz / (d || 1) * 0.33; } return; }
    const k = sp * 1.5 + 1.5, nx = dx / (d || 1), nz = dz / (d || 1), mx = S.vel.x / sp, mz = S.vel.z / sp;
    o.vel.set((nx * 0.4 + mx * 0.6) * k, sp > 4 ? 2.2 : 0.9, (nz * 0.4 + mz * 0.6) * k); o.rest = false;
    A.sound('r/hit_punch', o.pos, { n: 24, gain: 0.35, rate: 0.8, ref: 2 });
    if (o.kind === 'can') A.sound('r/metal_fall', o.pos, { n: 5, gain: 0.3, rate: 1.6, ref: 2 });
  }
  // held: in your right hand, out in front; it follows the hand bone
  const handP = V3();
  A.tick(dt => {
    const W = A.world; if (!W || LO.world !== W || !A.P) return;
    const S = A.P.s;
    if (A.G.runId !== LO.run) { LO.run = A.G.runId; resetLoose(); }
    for (const o of LO.list) {
      if (o.gone) continue;
      if (o === LO.held) {
        const B = S.B.RightHand; if (B) { B.getWorldPosition(handP); o.pos.copy(handP); o.pos.y -= 0.02; o.mesh.position.copy(o.pos); }
        continue;
      }
      if (BALLISH(o.kind) || o.kind === 'can') autoKick(o, S);   // [all]
      if (!o.rest) { const sub = Math.ceil(dt / 0.02); for (let i = 0; i < sub && !o.gone; i++) stepLoose(o, dt / sub); }
    }
    if (LO.held && (!A.P.alive || ZA().DRIVE && ZA().DRIVE.active && ZA().DRIVE.active())) dropHeld();
    // the spots follow their things
    for (const I of A.find.spots('loose')) { const o = I.rec.o; if (!o) continue; I.x = o.pos.x; I.z = o.pos.z; I.floorY = o.fy; I.y = o.pos.y - o.fy; }
    for (const I of A.find.spots('throw')) { const cam = A.camera; tmpV.set(0, 0, -1).applyQuaternion(cam.quaternion); tmpV.y = 0; tmpV.normalize(); I.x = S.pos.x + tmpV.x * 2.4; I.z = S.pos.z + tmpV.z * 2.4; I.floorY = S.gy || 0; I.y = 1.25; }
  });
  function dropHeld() { const o = LO.held; if (!o) return; LO.held = null; o.vel.set(0, 0, 0); o.rest = false; ctxHands(null); }
  let ctxHands = () => {};
  A.registerSpot({
    id: 'loose', map: '*', radius: 1.25,
    where: () => LO.list.map(o => ({ x: o.pos.x, z: o.pos.z, y: o.pos.y - o.fy, yaw: 0, floorY: o.fy, obj: o.mesh, rec: { o } })),
    label: c => 'Pick up ' + LOI[c.rec.o.kind].name,
    sub: c => BALLISH(c.rec.o.kind) ? (c.touch ? 'or just run into it' : 'or just run into it to kick it') : 'throw it to make a noise somewhere else',
    canUse: (G, P, c) => { const o = c.rec.o; return !!o && !o.gone && !LO.held && o.vel.lengthSq() < 4; },
    los: true,
    use(c) {
      const o = c.rec.o; if (LO.held) return;
      c.face(o.pos.x, o.pos.z);
      const low = o.pos.y - (c.S.gy || 0) < 0.6;
      if (low) c.anim('PickUp_Table', { fade: 0.15, rate: 1.4 });
      c.hands(1, { x: o.pos.x, y: o.pos.y, z: o.pos.z }, { inT: 0.35, hold: 0.15, out: 0.2, curl: 0.9 });
      c.later(() => {
        if (o.gone) return;
        LO.held = o; o.rest = true; o.vel.set(0, 0, 0);
        c.sound('r/rummage', o.pos, { n: 29, gain: 0.25, ref: 1.5 });
        const S = c.S, at = out => { const B = S.B.RightShoulder || S.B.Spine2; B.getWorldPosition(out); out.x += Math.sin(S.yaw) * 0.3 + Math.cos(S.yaw) * -0.12; out.z += Math.cos(S.yaw) * 0.3 - Math.sin(S.yaw) * -0.12; out.y -= 0.28; return true; };
        ctxHands = t => c.hands(1, t, { inT: 0.25, hold: Infinity, curl: 0.9 });
        ctxHands(at);
        c.toast((c.touch ? 'Tap USE' : 'E') + ' to throw it where you look', 'grey', 'hand');
      }, low ? 0.55 : 0.35);
    },
  });
  A.registerSpot({
    id: 'throw', map: '*', radius: 99, los: false, bias: -1,
    where: () => [{ x: 0, z: 0, y: 1.25, yaw: 0, floorY: 0 }],
    label: () => 'Throw ' + (LO.held ? LOI[LO.held.kind].name : 'it'),
    sub: () => LO.held && (LO.held.kind === 'can' || LO.held.kind === 'bottle') ? 'the noise draws them to where it lands' : 'aim with the camera',
    canUse: () => !!LO.held,
    use(c) {
      const o = LO.held; if (!o) return;
      const cam = c.camera, dir = V3(0, 0, -1).applyQuaternion(cam.quaternion);
      c.face(c.S.pos.x + dir.x, c.S.pos.z + dir.z);
      c.anim('OverhandThrow', { up: true });
      ctxHands(null);
      c.later(() => {
        if (LO.held !== o) return;
        LO.held = null; c.hands(1, null);
        const S = c.S, sp = BALLISH(o.kind) ? 9 : 13;   // [all]
        o.pos.set(S.pos.x + Math.sin(S.yaw) * 0.35, (S.gy || 0) + 1.7, S.pos.z + Math.cos(S.yaw) * 0.35);
        o.vel.set(dir.x * sp, dir.y * sp + 2.6, dir.z * sp); o.rest = false;
        c.SND.throwWhoosh && c.SND.throwWhoosh();
      }, 0.38);
    },
  });
  // take a can / a bottle off an open shelf (the store, the coolers, the stalls): one of the shelf's own things vanishes
  // and a real one is in your hand
  A.registerSpot({
    id: 'shelfgrab', map: '*', radius: 1.5,
    where: W => W.containers.filter(c => ['store', 'cooler'].includes(c.kind) && (c.items || []).some(it => it.kind === 'can' || it.kind === 'bottle')).map(c => ({ x: c.x, z: c.z, y: 1.45, yaw: c.yaw || 0, floorY: c.floorY || 0, c2: c })),
    label: c => 'Take a ' + (shelfItem(c) ? shelfItem(c).kind : 'can') + ' off the shelf',
    sub: 'something to throw',
    canUse: (G, P, c) => !LO.held && !!shelfItem(c) && LO.list.some(o => o.dyn && o.gone),
    use(c) {
      const it = shelfItem(c); if (!it) return;
      const W = c.world, p = W.itemPos(it, V3()); c.face(p.x, p.z);
      c.hands(1, p, { inT: 0.35, hold: 0.1, out: 0.2, curl: 0.9 });
      c.later(() => {
        W.moveItem(it, 'take');
        const o = LO.list.find(q => q.dyn && q.gone && q.kind === (it.kind === 'bottle' ? 'bottle' : 'can')) || LO.list.find(q => q.dyn && q.gone); if (!o) return;
        o.gone = false; o.mesh.visible = true; o.pos.copy(p); o.fy = c.at.y - 1.45; LO.held = o; o.rest = true; o.home = [p.x, p.z, o.fy];
        const S = c.S, at = out => { const B = S.B.RightShoulder || S.B.Spine2; B.getWorldPosition(out); out.x += Math.sin(S.yaw) * 0.3 - Math.cos(S.yaw) * 0.12; out.z += Math.cos(S.yaw) * 0.3 + Math.sin(S.yaw) * 0.12; out.y -= 0.28; return true; };
        ctxHands = t => c.hands(1, t, { inT: 0.25, hold: Infinity, curl: 0.9 }); ctxHands(at);
        c.sound('r/rummage', p, { n: 29, gain: 0.25, ref: 1.5 });
      }, 0.38);
    },
  });
  function shelfItem(c) { const cc = c.spot.rec.c2; return cc && (cc.items || []).find(it => !it.taken && (it.kind === 'can' || it.kind === 'bottle')); }

  // 11 · KICK the trash cans and the traffic cones over (the breakables that tip): a real kick, a crash, a noise
  A.registerPose('kick', {
    enter: 0.16, exit: 0.32,
    apply(S, e, Z) {
      const fw = V3(Math.sin(Z.yaw), 0, Math.cos(Z.yaw)), th = S.B.RightUpLeg, kn = S.B.RightLeg, ft = S.B.RightFoot;
      if (!th || !kn || !ft) return;
      aimBone(th, kn, V3().copy(fw).multiplyScalar(0.85).addScaledVector(UPV, -0.4).normalize(), e, true);
      aimBone(kn, ft, V3().copy(fw).multiplyScalar(0.7).addScaledVector(UPV, -0.6).normalize(), e, true);
      addTurn(S.B.Spine, V3(Math.cos(Z.yaw), 0, -Math.sin(Z.yaw)), -0.12 * e);
    },
  });
  A.registerSpot({
    id: 'kick', map: '*', radius: 1.3, los: false,
    where: W => (W.breakables || []).filter(b => (b.kind === 'bin' || b.kind === 'cone') && b.mode === 'tip').map(b => ({ x: b.x, z: b.z, y: b.kind === 'bin' ? 0.55 : 0.35, yaw: 0, floorY: b.floor || 0, rec: { b } })),
    label: c => 'Kick the ' + (c.rec.b.kind === 'bin' ? 'trash can' : 'cone') + ' over',
    sub: c => c.rec.b.kind === 'bin' ? 'loud — a real crash' : 'why not',
    canUse: (G, P, c) => !c.rec.b.broken,
    use(c) {
      const b = c.rec.b, S = c.S; c.face(b.x, b.z);
      const yaw = Math.atan2(b.x - S.pos.x, b.z - S.pos.z);
      let t = 0;
      c.pose('kick', { at: { x: S.pos.x, z: S.pos.z, y: 0.5, yaw, floorY: S.gy || 0 }, pivot: { x: S.pos.x, z: S.pos.z }, stand: { x: S.pos.x, z: S.pos.z }, update(dt, h) { t += dt; if (t > 0.3 && h.phase !== 'out') h.leave('code'); } });
      c.later(() => {
        const d = V3(Math.sin(yaw), 0, Math.cos(yaw)), p = V3(b.x - d.x * 0.2, (b.floor || 0) + 0.4, b.z - d.z * 0.2);
        const r = c.world.hitBreakable(p, d, 6, 'bat');
        if (b.kind === 'bin') { c.SND.meleeHit ? c.SND.meleeHit('metal', p, false, 1) : c.sound('r/metal_fall', p, { n: 5 }); c.sound('r/metal_fall', p, { n: 5, gain: 0.8, ref: 3 }); c.noise(p, 18); }
        else { c.sound('r/hit_punch', p, { n: 24, gain: 0.4 }); c.noise(p, 6); }
        void r;
      }, 0.16);
    },
  });

  // ================================================================ 12 · KNOCK / RING THE DOORBELL (Maple's front doors)
  // Knuckles on the door (three real knocks) or a thumb on the bell (a real ding-dong inside). Before it all started,
  // a neighbour might come to the door. After... maybe nobody. Maybe somebody who won't open. Maybe something that heard.
  const bellGeo = new THREE.BoxGeometry(0.07, 0.11, 0.025), bellMat = new THREE.MeshStandardMaterial({ color: 0xc9b27a, metalness: 0.7, roughness: 0.35 });
  const BELLS = [];
  build('maple', () => {
    BELLS.length = 0;
    const W = A.world, hs = W.houses.filter(H => H.front && H.rooms && H.rooms.length > 2);
    const im = new THREE.InstancedMesh(bellGeo, bellMat, hs.length), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(); let n = 0;
    for (const H of hs) {
      const D = H.front, out = V3(D.x - H.x, 0, D.z - H.z).normalize();
      const nrm = Math.abs(Math.sin(D.yaw || 0)) > 0.7 ? V3(Math.sign(out.x) || 1, 0, 0) : V3(0, 0, Math.sign(out.z) || 1);   // the door's outward normal
      const side = V3(nrm.z, 0, -nrm.x);
      const hx = D.x + nrm.x * 0.1 + side.x * 0.72, hz = D.z + nrm.z * 0.1 + side.z * 0.72;
      const fy = (D.pivot ? D.pivot.position.y : 0);
      q.setFromAxisAngle(UPV, Math.atan2(nrm.x, nrm.z)); m4.compose(V3(hx, fy + 1.25, hz), q, V3(1, 1, 1)); im.setMatrixAt(n++, m4);
      BELLS.push({ H, D, nrm, bell: [hx, hz], fy, knock: [D.x + nrm.x * 0.08, D.z + nrm.z * 0.08] });
    }
    im.count = n; A.scene.add(im);
  });
  function doorAnswer(c, B, how) {
    const G = c.G, H = B.H, D = B.D, inside = V3(D.x - B.nrm.x * 1.5, B.fy + 1.5, D.z - B.nrm.z * 1.5);
    const Zl = (ZA().Z && ZA().Z.list) || [];
    const zIn = Zl.filter(u => u.active && !u.dead && c.world.houseAt && c.world.houseAt(u.s.pos.x, u.s.pos.z) === H);
    c.noise(V3(D.x, B.fy + 1, D.z), how === 'bell' ? 14 : 10);
    if (zIn.length) { c.later(() => { c.sound('r/z_growl', inside, { n: 24, gain: 0.9, ref: 3 }); c.sound('r/door_bang', V3(D.x, B.fy + 1, D.z), { n: 9, gain: 0.6, delay: 0.8 }); c.think('That\'s not a person in there. Back off!', 3); }, 1.4); return; }
    if (G.phase === 'calm') {
      const fem = Math.random() < 0.5;
      c.later(() => { c.sound(fem ? 'r/v_what_f' : 'r/v_hey_m', inside, { n: fem ? 6 : 3, gain: 0.7, ref: 2 }); }, 1.6);
      if (!D.locked && ZA().useDoor && Math.random() < 0.6) {
        c.later(() => { ZA().useDoor(D, true); c.think(pick(['"Oh — hi! Everything okay? ... Alright, see you at the game!"', '"Not today, thanks! ... Oh, it\'s you. Hi, hon."', '"If this is about the hedge, I\'m trimming it Monday."']), 3.5); }, 2.6);
        c.later(() => { if (D.want > 0.5) ZA().useDoor(D, false); }, 7.5);
      } else c.later(() => c.think(pick(['"Just a minute!" ... Nobody comes.', 'A TV murmurs inside. Nobody answers.', 'Footsteps... then nothing.']), 3), 2.4);
      return;
    }
    const r = Math.random();
    if (r < 0.18) c.later(() => { c.sound(Math.random() < 0.5 ? 'r/v_no_m' : 'r/v_no_f', inside, { n: 2, gain: 0.8, ref: 2 }); c.think('"Go away! We\'re not opening this door!" Someone\'s alive in there.', 3.5); }, 1.8);
    else if (r < 0.3) c.later(() => { c.sound('r/z_moan', inside, { n: 16, gain: 0.7, ref: 2.5 }); c.think('Something moans behind the door.', 2.5); }, 2.0);
    else c.later(() => c.think(pick(['Nothing. Nobody home.', 'Silence. Then — was that a footstep?', 'No answer.']), 2.5), 2.0);
  }
  A.registerSpot({
    id: 'knock', map: 'maple', radius: 1.6,
    where: () => BELLS.map(B => ({ x: B.knock[0], z: B.knock[1], y: 1.55, yaw: Math.atan2(-B.nrm.x, -B.nrm.z), floorY: B.fy, rec: B })),
    label: 'Knock on the door',
    sub: c => outbreak(c.G) ? 'who\'d answer now?' : 'see if they\'re home',
    canUse: (G, P, c) => !(c.rec.D.want > 0.5) && !c.rec.D.broken && (c.state.t ?? -9) < G.t - 3,
    use(c) {
      const B = c.rec, p = c.at; c.state.t = c.G.t;
      c.face(p.x, p.z);
      for (let i = 0; i < 3; i++) c.later(() => c.hands(1, { x: p.x + B.nrm.x * 0.04, y: p.y, z: p.z + B.nrm.z * 0.04 }, { inT: 0.09, hold: 0.03, out: 0.1, curl: 1 }), i * 0.22);
      c.sound('act/knock', p, { gain: 0.8, ref: 2 });
      doorAnswer(c, B, 'knock');
    },
  });
  A.registerSpot({
    id: 'doorbell', map: 'maple', radius: 1.6,
    where: () => BELLS.map(B => ({ x: B.bell[0], z: B.bell[1], y: 1.25, yaw: Math.atan2(-B.nrm.x, -B.nrm.z), floorY: B.fy, rec: B })),
    label: 'Ring the doorbell',
    sub: c => outbreak(c.G) ? 'loud in an empty house' : 'ding-dong',
    canUse: (G, P, c) => !c.rec.D.broken && (c.state.t ?? -9) < G.t - 3 && !(powerOut(c.world)),
    use(c) {
      const B = c.rec, p = c.at; c.state.t = c.G.t;
      c.face(p.x, p.z);
      c.hands(1, { x: p.x + B.nrm.x * 0.03, y: p.y, z: p.z + B.nrm.z * 0.03 }, { inT: 0.3, hold: 0.25, out: 0.3, curl: 0.95 });
      c.later(() => { c.SND.mech && c.SND.mech('switch', V3(p.x, p.y, p.z)); c.sound('act/doorbell', V3(B.D.x - B.nrm.x * 2, B.fy + 2.2, B.D.z - B.nrm.z * 2), { n: 2, gain: 0.7, ref: 3 }); }, 0.3);
      doorAnswer(c, B, 'bell');
    },
  });

  // ================================================================ 13 · CLIMB (ladders against the houses, back fences)
  // Hands on the rails, a foot on the bottom rung — and up you go, rung over rung, onto the roof. Over a back fence:
  // grab the top, haul yourself up and drop down the other side (the captured ClimbUp move).
  A.registerPose('climb', {
    enter: 0.3, exit: 0.3,
    apply(S, e, Z) {
      const k = Z.lift || 0, a = Z.opt.from, b = Z.opt.to;
      S.pivot.position.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k); S.pivot.updateMatrixWorld(true);
      const ph = Z.t * 5.5, fw = V3(Math.sin(Z.yaw), 0, Math.cos(Z.yaw)), lf = V3(Math.cos(Z.yaw), 0, -Math.sin(Z.yaw));
      for (const sd of [1, -1]) {   // hands on the rails, a rung apart, swapping as you go
        const up = 1.45 + 0.18 * Math.sin(ph + (sd > 0 ? 0 : Math.PI));
        const p = V3(S.pivot.position.x + fw.x * 0.34 - lf.x * sd * 0.26, S.pivot.position.y + up, S.pivot.position.z + fw.z * 0.34 - lf.z * sd * 0.26);
        S.reach(sd, { p, f: V3().copy(fw).addScaledVector(UPV, 0.3).normalize(), s: V3().copy(lf).multiplyScalar(-sd), curl: 1, blend: true }, e);
        const N = sd > 0 ? 'Right' : 'Left', th = S.B[N + 'UpLeg'], kn = S.B[N + 'Leg'], ft = S.B[N + 'Foot'];
        if (th && kn && ft) { const lift = 0.5 + 0.5 * Math.sin(ph + (sd > 0 ? Math.PI : 0)); aimBone(th, kn, V3().copy(fw).multiplyScalar(0.25 + lift * 0.5).addScaledVector(UPV, -1).normalize(), e, true); aimBone(kn, ft, V3().copy(fw).multiplyScalar(-0.15).addScaledVector(UPV, -1).normalize(), e, true); }
      }
    },
  });
  function ladderSpots(W) {
    const out = [];
    if (W.mapId !== 'maple') return out;
    for (const H of W.houses) {
      if (!H.rooms || H.rooms.length < 3) continue;
      const [fx, fz] = HP(H, 1.6, -6.25), [tx, tz] = HP(H, 1.6, -5.35), [cx, cz] = HP(H, 1.6, -5.85);
      const has = (W.ramps || []).some(r => Math.hypot(r.x - cx, r.z - cz) < 0.4 && Math.abs(r.yb - 2.74) < 0.05);
      if (!has) continue;
      const [bx, bz] = HP(H, 1.6, -7.0);
      out.push({ x: fx, z: fz, y: 1.1, yaw: Math.atan2(tx - fx, tz - fz), floorY: 0, rec: { foot: { x: bx, z: bz }, top: { x: tx, z: tz, y: 2.74 }, base: { x: fx, z: fz } } });
    }
    for (const r of A.find.furn('ladder')) out.push({ x: r.x, z: r.z, y: 1.1, yaw: r.yaw, floorY: r.floorY || 0, rec: r });
    return out;
  }
  A.registerSpot({
    id: 'ladder', map: '*', radius: 1.4, los: false,
    where: ladderSpots,
    label: 'Climb the ladder',
    sub: c => 'up onto the roof',
    canUse: (G, P, c) => Math.abs((P.s.gy || 0) - c.spot.floorY) < 0.5,
    use(c) {
      const r = c.rec, fy = c.spot.floorY, top = r.top, S = c.S;
      const yaw = c.spot.yaw, from = { x: r.base.x - Math.sin(yaw) * 0.42, y: fy, z: r.base.z - Math.cos(yaw) * 0.42 }, to = { x: top.x - Math.sin(yaw) * 0.25, y: top.y - 0.55, z: top.z - Math.cos(yaw) * 0.25 };
      let t = 0, dur = 2.4, rung = 0;
      const h = c.pose('climb', {
        from, to, at: { x: from.x, z: from.z, y: 1, yaw, floorY: fy }, pivot: from, stand: { x: top.x + Math.sin(yaw) * 0.15, z: top.z + Math.cos(yaw) * 0.15 }, keepOnHit: true,
        prompt: () => ({ label: 'Climbing...', sub: '', go: () => {} }),
        update(dt, hh) {
          if (hh.phase !== 'out') { t += dt; hh.lift = clamp(t / dur, 0, 1); if (Math.floor(t * 2.8) > rung) { rung++; c.sound('r/metal_hit', S.pos, { n: 5, gain: 0.12, rate: 1.8, ref: 1.5 }); } }
          if (t >= dur && hh.phase === 'on') { S.gy = top.y; S.pos.y = top.y; hh.leave('code'); }
        },
        onLeave: why => { if (why !== 'code') return; S.gy = top.y; },
      });
      void h;
      c.noise(c.at, 4);
    },
  });
  // fences: the wooden back-yard fences (the 'privacy' boards and pickets): grab the top and over you go
  A.registerSpot({
    id: 'fence', map: 'maple', radius: 1.05, los: false,
    where: W => (W.breakables || []).filter(b => (b.kind === 'privacy' || b.kind === 'picket') && b.mode === 'swap').map(b => ({ x: b.x, z: b.z, y: b.kind === 'privacy' ? 1.55 : 0.95, yaw: Math.atan2(b.nx, b.nz), floorY: b.floor || 0, rec: { b } })),
    label: c => 'Climb over the fence',
    sub: c => c.rec.b.kind === 'privacy' ? 'up and over' : 'hop over',
    canUse: (G, P, c) => { const b = c.rec.b; if (b.broken) return false; const s = Math.sign((P.s.pos.x - b.x) * b.nx + (P.s.pos.z - b.z) * b.nz) || 1, W = c.world; return !W.walkable || (W.walkable(b.x - b.nx * s * 1.65, b.z - b.nz * s * 1.65) && W.walkable(b.x - b.nx * s * 0.9, b.z - b.nz * s * 0.9)); },
    use(c) {
      const b = c.rec.b, S = c.S, P = c.P;
      const s = Math.sign((S.pos.x - b.x) * b.nx + (S.pos.z - b.z) * b.nz) || 1;
      const yaw = Math.atan2(-b.nx * s, -b.nz * s), high = b.kind === 'privacy';
      // (the far side is 2.1 m from where you start: the game takes a move that big as a deliberate one, not a slip
      // through a wall — so the climb is drawn by hand, then you land there in one step)
      const from = { x: b.x + b.nx * s * 0.45, y: S.gy || 0, z: b.z + b.nz * s * 0.45 }, over = { x: b.x - b.nx * s * 1.65, z: b.z - b.nz * s * 1.65 };
      c.anim('ClimbUp_1m_RM', { fade: 0.15, rate: high ? 1.0 : 1.4 });
      let t = 0; const dur = high ? 1.5 : 0.9, top = from.y + (high ? 1.0 : 0.55);
      c.pose('stand', {
        at: { x: from.x, z: from.z, y: 1, yaw, floorY: from.y }, pivot: from, stand: over, enter: 0.15, exit: 0.03, keepOnHit: true,
        prompt: () => ({ label: 'Climbing...', sub: '', go: () => {} }),
        update(dt, hh) {
          t += dt; const k = clamp(t / dur, 0, 1), e = k * k * (3 - 2 * k);
          S.pivot.position.set(from.x + (over.x - from.x) * e, from.y + Math.sin(Math.min(1, k * 1.15) * Math.PI) * (top - from.y), from.z + (over.z - from.z) * e);
          if (k < 0.55) c.hands(0, V3(b.x, from.y + (high ? 1.8 : 1.05), b.z), { inT: 0.1, hold: 0.2, out: 0.2, curl: 1 });
          if (k >= 1 && hh.phase === 'on') hh.leave('code');
        },
      });
      c.sound('r/wood_break', c.at, { n: 6, gain: 0.12, rate: 1.6, ref: 1.5 }); c.noise(c.at, 3);
      void P;
    },
  });

  // ================================================================ 14 · VENDING MACHINES & ARCADE CABINETS
  // (built by games.js — games.vend on every zLux machine, games.arcade on the DEAD ZONE cabinet — so there is one of
  // each per machine for the chooser, not two)

  // ================================================================ 15 · PHONES (a wall phone in every Maple kitchen, payphones)
  // Lift the receiver to your ear (a real dial tone), dial on the keypad (buttons big enough for a thumb). Before it
  // started, people pick up. After... busy signals, a ringing that never stops, once in a while a voice.
  const phoneGeo = { body: new THREE.BoxGeometry(0.11, 0.2, 0.06), hand: new THREE.BoxGeometry(0.05, 0.2, 0.05) };
  const phoneMat = { beige: new THREE.MeshStandardMaterial({ color: 0xd9cfb4, roughness: 0.45 }), steel: new THREE.MeshStandardMaterial({ color: 0x8d949b, metalness: 0.7, roughness: 0.35 }), black: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.5 }) };
  const PHONES = [];
  build('maple', () => {
    PHONES.length = 0;
    const W = A.world;
    const hs = W.houses.filter(H => H.rooms && H.rooms.length > 2 && H.front);
    const body = new THREE.InstancedMesh(phoneGeo.body, phoneMat.beige, hs.length), hand = new THREE.InstancedMesh(phoneGeo.hand, phoneMat.beige, hs.length);
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(); let n = 0;
    for (const H of hs) {
      // on the kitchen side of the wall between the kitchen and the bathroom (local x 2.5), facing into the kitchen
      const [x, z] = HP(H, 2.42, -3.35), yaw = HY(H, -1, 0);
      q.setFromAxisAngle(UPV, yaw); m4.compose(V3(x, 1.45, z), q, V3(1, 1, 1)); body.setMatrixAt(n, m4);
      const [hx, hz] = HP(H, 2.38, -3.35); m4.compose(V3(hx, 1.46, hz), q, V3(1, 1, 1)); hand.setMatrixAt(n, m4); n++;
      const [sx, sz] = HP(H, 2.32, -3.35);
      PHONES.push({ x: sx, z: sz, fy: 0, yaw: yaw + Math.PI, kind: 'wall', H, ear: [hx, hz] });
    }
    body.count = hand.count = n; A.scene.add(body); A.scene.add(hand);
  });
  // a payphone outside the Quick Stop (placed once the map is gridded: it looks for a wall to hang on)
  function payphones(W) {
    if (W.mapId !== 'maple' || PHONES.pay === W) return; PHONES.pay = W;
    const c0 = W.containers.find(c => c.kind === 'register');
    if (c0) { const f = A.findFree(c0.x + 6, c0.z, 1.4, 6); if (f) { const g = payphone(f.x, f.z, 0, W); if (g) PHONES.push(g); } }
  }
  function payphone(x, z, fy, W) {
    // back to the nearest wall
    let best = null; for (let k = 0; k < 16; k++) { const a = k / 16 * Math.PI * 2; const h = W.ray(V3(x, fy + 1.2, z), V3(Math.sin(a), 0, Math.cos(a)), 3, true); if (h && h.box && (!best || h.t < best.t)) best = { t: h.t, a }; }
    if (!best) return null;
    const a = best.a, px = x + Math.sin(a) * (best.t - 0.12), pz = z + Math.cos(a) * (best.t - 0.12), yaw = a + Math.PI;
    const g = new THREE.Group(); g.position.set(px, fy, pz); g.rotation.y = yaw;
    const add = (geo, mat, ax, ay, az, sx = 1, sy = 1, sz = 1) => { const m = new THREE.Mesh(geo, mat); m.position.set(ax, ay, az); m.scale.set(sx, sy, sz); m.castShadow = true; g.add(m); };
    add(phoneGeo.body, phoneMat.steel, 0, 1.35, 0.03, 2.2, 2.6, 2.2); add(phoneGeo.hand, phoneMat.black, -0.17, 1.4, 0.1, 1, 1.1, 1);
    add(phoneGeo.body, phoneMat.black, 0.05, 1.32, 0.1, 0.9, 0.6, 0.2);   // the keypad
    add(phoneGeo.body, phoneMat.steel, 0, 1.92, 0.12, 4.2, 0.4, 5);       // the hood
    A.scene.add(g);
    return { x: px + Math.sin(yaw) * 0.5, z: pz + Math.cos(yaw) * 0.5, fy, yaw: yaw + Math.PI, kind: 'pay', ear: [px, pz] };
  }
  function phoneCall(c, num) {
    const G = c.G, calm = G.phase !== 'outbreak';
    const say = (t, s = 3) => c.think(t, s);
    const ring = n => { const st = c.SND.ringback ? c.SND.ringback(n) : null; return st; };
    if (num === '911') {
      if (calm) { ring(1); c.later(() => { c.sound('r/v_hello_f', null, { n: 9, gain: 0.6 }); say('"911, what\'s your emergency?" ... "Sorry — wrong number!" I hang up fast.', 3.5); }, 2.6); return 6; }
      ring(2); c.later(() => { c.SND.phoneErr && c.SND.phoneErr(); say('"All circuits are busy." Everyone in the county is calling.', 3.5); }, 4.5); return 7;
    }
    if (num === '555-0142') {   // Mom
      ring(2); c.later(() => { if (calm) { c.sound('r/v_hello_f', null, { n: 9, gain: 0.6 }); say('"Hi sweetie! Be home for dinner, okay? Love you." She sounds happy.', 4); } else { c.sound('r/v_cry_f', null, { n: 6, gain: 0.5 }); say('Mom! ... It\'s her voice — then the line goes dead. She\'s alive. I have to get out of here.', 4.5); c.buff('hope', 120, { label: 'Hope', icon: '❤️', stamina: 3 }); } }, 4.2); return 8;
    }
    if (num === '555-7492') {   // the pizza place
      ring(calm ? 1 : 4); c.later(() => { if (calm) { c.sound('r/v_ok_m', null, { n: 3, gain: 0.6 }); say('"Tony\'s Pizza!" ... "One large pepperoni, coming right up." Hm, I didn\'t actually order.', 4); } else say('It just rings and rings. Nobody\'s making pizza tonight.', 3); }, calm ? 2.5 : 8); return calm ? 6 : 10;
    }
    if (num === '0') { ring(1); c.later(() => { c.sound(calm ? 'r/v_hello_f' : 'r/v_radio', null, { n: calm ? 9 : 13, gain: 0.5 }); say(calm ? '"Operator. How may I direct your call?"' : 'Static, and a voice repeating something about the bridge. Then nothing.', 3.5); }, 2.5); return 7; }
    c.later(() => { c.SND.phoneErr && c.SND.phoneErr(); say(calm ? '"The number you have dialed is not in service."' : 'Fast busy. Nothing\'s getting through.', 3); }, 1.6); return 4;
  }
  function usePhone(c, P0) {
    const S = c.S;
    const ear = out => { const B = S.B.Head; if (!B) return false; B.getWorldPosition(out); out.x += Math.cos(S.yaw) * -0.09; out.z -= Math.sin(S.yaw) * -0.09; return true; };
    c.pose('stand', { back: 0.45, leaveLabel: 'Hang up' });
    c.hands(-1, { x: P0.ear[0], y: (P0.fy || 0) + 1.45, z: P0.ear[1] }, { inT: 0.35, hold: 0.1, out: 0.01, curl: 0.95 });
    c.later(() => c.hands(-1, ear, { inT: 0.35, hold: Infinity, curl: 0.95 }), 0.45);
    let tone = null;
    c.later(() => { c.SND.mech && c.SND.mech('switch', V3(P0.ear[0], (P0.fy || 0) + 1.45, P0.ear[1])); c.sound('r/keys', null, { n: 7, gain: 0.15, rate: 1.6 }); }, 0.5);
    c.later(() => c.minigame(host => {
      let num = '';
      const disp = document.createElement('div'); disp.style.cssText = 'font:bold 26px monospace;letter-spacing:.12em;min-height:34px;color:#cfe8ff;text-align:center';
      const note = document.createElement('div'); note.style.cssText = 'font:14px/1.35 "Comic Sans MS",Oswald,sans-serif;color:#2a2410;background:#ffe97a;padding:6px 10px;border-radius:3px;transform:rotate(-1.5deg);max-width:300px';
      note.innerHTML = 'Mom (work): 555-0142<br>Tony\'s Pizza: 555-7492<br>Emergency: 911';
      const pad = document.createElement('div'); pad.style.cssText = 'display:grid;grid-template-columns:repeat(3,64px);gap:6px;justify-content:center';
      for (const k of ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#']) pad.appendChild(Object.assign(host.button(k, () => { if (num.length < 12) { num += k; if (num.length === 3 && !num.startsWith('9') && num !== '0') num += '-'; disp.textContent = num; if (tone) { tone.stop(0.05); tone = null; } c.SND.phoneTap && c.SND.phoneTap(); } }), { style: 'min-width:0;width:64px;min-height:44px;padding:4px 0' }));
      const row = document.createElement('div'); row.style.cssText = 'display:flex;gap:10px;justify-content:center;flex-wrap:wrap';
      row.appendChild(host.button('📞 Call', () => host.close(num || '')));
      row.appendChild(host.button('⌫', () => { num = num.replace(/-?.$/, ''); disp.textContent = num; }));
      const left = document.createElement('div'); left.style.cssText = 'display:flex;flex-direction:column;gap:8px;align-items:center;justify-content:center;min-width:0';
      left.append(note, disp, row);
      const wrap = document.createElement('div'); wrap.style.cssText = 'display:flex;flex-wrap:wrap;gap:14px;align-items:center;justify-content:center';
      wrap.append(left, pad); host.el.append(wrap);
      host.foot(c.touch ? '' : 'type the number · Enter to call · Esc to hang up');
      host.onKey((code, down) => { if (!down) return; const m = /^(Digit|Numpad)(\d)$/.exec(code); if (m) { pad.children[m[2] === '0' ? 10 : +m[2] - 1].click(); } if (code === 'Enter') host.close(num || ''); if (code === 'Backspace') { num = num.replace(/-?.$/, ''); disp.textContent = num; } });
    }, { title: P0.kind === 'pay' ? 'Payphone' : 'Kitchen phone' }).then(num => {
      if (tone) { tone.stop(0.05); tone = null; }
      if (!num) { c.later(() => c.posed() === 'stand' && c.leave(), 0.2); return; }
      const d = phoneCall(c, num.replace(/[^0-9-]/g, ''));
      c.later(() => { if (c.posed() === 'stand') c.leave(); c.SND.mech && c.SND.mech('switch', c.at); }, d);
    }), 1.0);
  }
  A.registerSpot({
    id: 'phone', map: '*', radius: 1.4,
    where: W => { payphones(W); return [...PHONES.map(p => ({ x: p.x, z: p.z, y: 1.45, yaw: p.yaw, floorY: p.fy, rec: p })), ...A.find.furn('phone').map(r => ({ x: r.x, z: r.z, y: r.y || 1.4, yaw: r.yaw, floorY: r.floorY || 0, rec: { ...r, ear: [r.ex ?? r.x, r.ez ?? r.z], fy: r.floorY || 0, kind: r.pay ? 'pay' : 'wall' } }))]; },
    label: c => c.rec.kind === 'pay' ? 'Use the payphone' : 'Use the phone',
    sub: c => outbreak(c.G) ? 'is anyone still out there?' : 'call someone',
    canUse: (G, P, c) => G.phase === 'news' ? false : true,
    use(c) { usePhone(c, c.rec); },
  });

  // ================================================================ 16 · EVERYTHING ELSE [all]
  // "Everything matches": every instance of a kind works the same, on every map. What the builders recorded as they drew
  // (js/maps/decor.js notes every designed piece: an oven, a sink, a locker, a menu board...; world.js the balls) is
  // turned into usable things here, once, when the map is ready (no per-frame scans). Each one: the real body walks its
  // hand to the handle / the button / the page, a real sound, and something true happens.
  const CFL = c => c.floorY ?? (c.y > 2.4 ? c.y - 1.2 : 0);
  // decor cell → what it is (the kinds the other sections already handle become furniture records: stove, sink, microwave)
  const CELL = {
    hob: 'stove', oven: 'stove', cooker: 'stove', sink: 'sink', microwave: 'microwave', fridge: 'fridge', fridgeOld: 'fridge', drinks: 'fridge',
    cab2: 'cupboard', cabWood2: 'cupboard', steelDoor: 'cupboard', drawers3: 'drawers', locker: 'locker', footlocker: 'chest', chest: 'chest', wardrobe: 'wardrobe',
    toolchest: 'toolchest', medcab: 'medcab', gunCab: 'guncab', filing: 'filing', dishwasher: 'dishwasher', coffee: 'coffee', console: 'console', breaker: 'breaker',
    menu: 'menu', notice: 'notice', map: 'map', tactics: 'tactics', eyechart: 'eyechart', retablo: 'retablo', barBack: 'barback', tools: 'tools', gym: 'gymposter',
    merch: 'merch', labBench: 'labbench', fryer: 'fryer',   // (the stadium's shirts on their pegs are stadium.js's kit)
  };
  function prepAll(W) {
    if (ALL.W === W) return; ALL.W = W; ALL.fridges = []; ALL.things = [];
    const raw = W.actRec || []; W.actRec = [];
    const fl = (x, z, y) => { try { return W.groundY ? W.groundY(x, z, y + 0.3) : 0; } catch { return 0; } };
    const nearF = (ks, x, z, fy, r) => (W.furn || []).some(f => ks.includes(f.kind) && Math.hypot(f.x - x, f.z - z) < r && Math.abs((f.floorY || 0) - fy) < 1.5);
    const nearC = (x, z, fy, r, f = null) => W.containers.some(c => Math.hypot(c.x - x, c.z - z) < r && Math.abs(CFL(c) - fy) < 1.6 && (!f || f(c)));
    const nearT = (k, x, z, fy, r) => ALL.things.some(t => t.rec.kind === k && Math.hypot(t.x - x, t.z - z) < r && Math.abs(t.floorY - fy) < 1.5);
    const hobs = raw.filter(R => R.cell === 'hob');
    for (const R of raw) {
      const k = CELL[R.cell]; if (!k) continue;
      const fx = Math.sin(R.yaw), fz = Math.cos(R.yaw), uy = R.yaw + Math.PI;   // (the front faces R.yaw: you face the other way)
      const fy = fl(R.x, R.z, R.y0), top = R.how === 'top';
      const fxw = R.x + fx * (R.hz + 0.02), fzw = R.z + fz * (R.hz + 0.02);   // the middle of the front face
      if (k === 'stove') {
        if (!top && hobs.some(h => Math.hypot(h.x - R.x, h.z - R.z) < 0.5)) continue;   // (the hob on top of it is the stove)
        if (nearF(['stove'], R.x, R.z, fy, 0.9)) continue;
        const hy = (top ? R.y0 : R.y1) - fy; W.furnRec('stove', R.x, R.z, hy, uy, { floorY: fy, hobY: hy, gas: R.cell !== 'oven', all: 1 });
      } else if (k === 'sink') {
        if (nearF(['sink', 'basin'], R.x, R.z, fy, 0.8)) continue;
        const d = Math.max(0.1, R.hz - 0.07); W.furnRec('sink', R.x, R.z, R.y0 - fy, uy, { floorY: fy, tap: [R.x - fx * d, R.z - fz * d], tapY: R.y0 - fy + 0.24, all: 1 });
      } else if (k === 'microwave') {
        if (nearF(['microwave'], R.x, R.z, fy, 0.6)) continue;
        W.furnRec('microwave', fxw, fzw, R.y0 - fy + 0.15, uy, { floorY: fy, all: 1 });
      } else if (k === 'fridge') {
        if (nearC(R.x, R.z, fy, 1.0, c => c.kind === 'fridge' || c.kind === 'cooler' || c.kind === 'pharmacy')) continue;
        ALL.fridges.push({ x: fxw, z: fzw, y: clamp((R.y1 - fy) * 0.62, 0.8, 1.6), yaw: uy, floorY: fy, rec: { kind: 'fridge', label: R.cell === 'drinks' ? 'Drinks fridge' : 'Fridge' } });
      } else {
        // cupboards, drawers, lockers, chests: the searchable ones already are (E: Search) — these are the ones that weren't
        if (['cupboard', 'drawers', 'locker', 'chest', 'wardrobe', 'toolchest', 'medcab', 'guncab', 'filing', 'labbench'].includes(k) && nearC(R.x, R.z, fy, 1.1)) continue;
        if (R.how === 'boxN' && ['cupboard', 'drawers'].includes(k)) continue;   // (the back of a counter: its doors face the other side)
        const y = clamp((R.how === 'face' ? (R.y0 + R.y1) / 2 : Math.min(R.y1 - 0.15, R.y0 + (R.y1 - R.y0) * 0.6)) - fy, 0.35, 1.75);
        if (nearT(k, fxw, fzw, fy, k === 'shirt' ? 0.5 : 0.75)) continue;   // (a run of the same: one every ~0.8 m)
        const out = ['cupboard', 'drawers', 'dishwasher', 'fryer'].includes(k) ? 0.14 : 0;   // [all-i] under a counter: the point stands proud of the doors (never inside the counter's box, so every copy can be reached)
        ALL.things.push({ x: fxw + fx * out, z: fzw + fz * out, y, yaw: uy, floorY: fy, rec: { kind: k, cell: R.cell, x: fxw, z: fzw, w: R.hx } });
      }
    }
    if (W.mapId === 'maple') mapleHouse(W);
  }

  // ---- what each thing is, says and does ------------------------------------------------------------------------------
  const T = {
    cupboard: { label: 'Open the cupboard', sub: 'see what\'s in there', open: 'door', lines: ['Plates and bowls, stacked neat.', 'Pots and pans. Nothing to eat.', 'Bleach, sponges, rubber gloves.', 'Tupperware. So much Tupperware.', 'Empty. Somebody cleared it out already.', 'Mugs. One says WORLD\'S BEST DAD.'] },
    drawers: { label: 'Open the drawers', sub: 'rummage through them', open: 'slide', lines: ['Knives, forks, spoons. A bottle opener.', 'Takeout menus, rubber bands, dead batteries.', 'Tea towels, folded.', 'Foil, cling film, a roll of tape.', 'Junk. Keys to nothing, a broken watch.', 'Paperwork. Bills nobody will pay now.'] },
    locker: { label: 'Open the locker', sub: 'see whose it was', open: 'door', lines: ['A photo taped inside the door. Somebody\'s kids.', 'A jacket on the hook and a pair of boots.', 'A gym towel and deodorant.', 'A padlock hanging open. Empty.', 'A lunchbox. I don\'t want to know.'] },
    chest: { label: 'Lift the lid', sub: 'look inside', open: 'lid', lines: ['Blankets, folded tight.', 'Old letters tied with string.', 'Spare clothes, smelling of mothballs.', 'Nothing but dust.'] },
    wardrobe: { label: 'Open the wardrobe', sub: 'look inside', open: 'door', lines: ['Shirts on hangers. A wedding dress in a bag.', 'Coats, and a shoebox of photos.', 'Empty hangers swinging.'] },
    toolchest: { label: 'Open the tool chest', sub: 'drawers of tools', open: 'slide', lines: ['Sockets and spanners, all in order.', 'Screwdrivers, a hammer, a tape measure.', 'Greasy rags and a box of nails.'] },
    medcab: { label: 'Open the cabinet', sub: 'look on the shelves', open: 'door', lines: ['Cotton swabs, tongue depressors, gauze.', 'Empty pill bottles. Picked clean.', 'A blood pressure cuff and a box of gloves.'] },
    guncab: { label: 'Try the gun cabinet', sub: 'locked?', open: 'door', lines: ['Chained and padlocked. Empty racks behind the glass.'] },
    filing: { label: 'Open the filing cabinet', sub: 'flip through the files', open: 'slide', lines: ['Files, A to F. Names, dates, nothing useful.', 'Old reports. Someone circled the word OUTBREAK.', 'Invoices. Hundreds of invoices.'] },
    labbench: { label: 'Look over the lab bench', sub: 'sample jars, labels', lines: ['Sample jars in neat rows: soil, leaves, a beetle in alcohol.', 'A microscope, a slide still on it. Something... wriggling.', 'Notes in tidy handwriting: "Day 12 — the bite samples are spreading."'] },
    dishwasher: { label: 'Open the dishwasher', sub: 'pull the door down', open: 'door', lines: ['Clean plates. Somebody ran it that morning.', 'Dirty plates. It never got switched on.'] },
    fryer: { label: 'Look in the fryer', sub: 'cold oil', lines: ['Cold, grey oil with a basket of fries still in it.'] },
    menu: { label: 'Read the menu', sub: 'what\'s on', read: true, lines: ['Burgers, hot dogs, fries. The prices are crazy.', 'Today\'s special: chili. It\'ll be the special forever now.', 'Coffee, empanadas, horchata. Cash only.', 'Meal deal: a pie and a drink. Half time only.'] },
    notice: { label: 'Read the notice', sub: 'pinned up', read: true, lines: ['LOCKDOWN: return to your cell when the siren sounds.', 'Visiting hours cancelled until further notice.', 'Report all injuries to the infirmary at once.', 'No running. No fighting. No exceptions.'] },
    map: { label: 'Look at the map', sub: 'where am I?', read: true, lines: ['A red pin: YOU ARE HERE. The river, the camp, the strip.', 'Somebody drew a route in pencil, out to the landing strip.'] },
    tactics: { label: 'Study the tactics board', sub: 'the gaffer\'s plan', read: true, lines: ['4-4-2. Arrows everywhere. "PRESS HIGH!" underlined twice.', 'Magnets for players. Number 9 knocked onto the floor.'] },
    eyechart: { label: 'Read the eye chart', sub: 'from here', read: true, lines: ['E. F P. T O Z. L P E D... I can still read the bottom line.'] },
    retablo: { label: 'Look at the painting', sub: 'painted on tin', read: true, lines: ['A little saint painted on tin, thanking him for a cure. Somebody prayed here.'] },
    barback: { label: 'Look at the bottles', sub: 'behind the bar', read: true, lines: ['Rows of bottles behind the bar. Not now.', 'A mirror behind the bottles. I look terrible.'] },
    tools: { label: 'Look at the tools', sub: 'on the pegboard', read: true, lines: ['Every tool has its outline drawn on the board. Two are missing.', 'Hammers, saws, a crowbar outline — no crowbar.'] },
    gymposter: { label: 'Read the gym poster', sub: 'how to lift', read: true, lines: ['"LIFT WITH YOUR LEGS. Keep your back straight." Good advice.'] },
    merch: { label: 'Look at the scarves', sub: 'the club shop', read: true, lines: ['Scarves, shirts, keyrings. Half price — forever, now.'] },
    coffee: { label: 'Make a coffee', sub: 'a hot cup: more stamina for a while' },
    console: { label: 'Check the camera monitors', sub: 'see what\'s moving out there' },
    breaker: { label: 'Flip the breaker', sub: 'the fuse board' },
  };
  const LT = (k, c) => typeof T[k].label === 'function' ? T[k].label(c) : T[k].label;
  // look / open: the hand goes to it (down on a knee for the low ones), a real sound, and you see what's there
  function lookIn(c, d) {
    const st = c.state, p = c.at, low = c.spot.y < 0.6;
    c.face(p.x, p.z);
    if (low) c.pose('crouch', { leaveLabel: 'Stand up' });
    c.hands(1, { x: p.x, y: p.y, z: p.z }, { inT: low ? 0.5 : 0.32, hold: d.read ? 0.05 : 0.4, out: 0.35, curl: d.read ? 0.2 : 0.8 });
    if (d.read) { c.hands(1, null); c.anim('Interact', { up: true }); }
    c.later(() => {
      if (d.open) { if (d.open === 'slide' || d.open === 'lid' || d.open === 'door') c.SND.opening && c.SND.opening(d.open, V3(p.x, p.y, p.z)); c.sound('r/rummage', p, { n: 29, gain: 0.3, ref: 1.5 }); c.noise(p, 3); }
      else if (d.read) c.sound('act/page', p, { n: 3, gain: 0.25, ref: 1.5, rate: 1.1 });
      st.i = ((st.i ?? Math.floor(Math.random() * d.lines.length)) + 1) % d.lines.length;
      c.think(d.lines[st.i], 3);
      st.seen = true;
    }, low ? 0.55 : 0.35);
    if (low) c.later(() => c.posed() === 'crouch' && c.leave('code'), 2.2);
  }
  // a coffee machine: the button, the grind and the pour, a hot cup in your hands
  function coffee(c) {
    const st = c.state, p = c.at;
    st.busy = true; c.face(p.x, p.z);
    c.pose('stand', { back: 0.5, leaveLabel: 'Step away', sub: 'wait for it', onLeave: () => { st.busy = false; if (st.snd) st.snd.stop(0.2); } });
    c.hands(1, { x: p.x, y: p.y + 0.12, z: p.z }, { inT: 0.35, hold: 0.25, out: 0.3, curl: 0.5 });
    c.later(() => { c.SND.mech && c.SND.mech('switch', V3(p.x, p.y, p.z)); st.snd = c.sound('act/m_hiss', p, { n: 3, gain: 0.35, ref: 1.5, rate: 0.7 }); c.noise(p, 3); }, 0.35);
    c.later(() => { if (!st.busy) return; st.snd = c.sound('act/d_pour', p, { gain: 0.3, rate: 1.8, ref: 1.2, vary: 0 }); c.later(() => st.snd && st.snd.stop(0.3), 2.2); }, 1.6);
    c.later(() => {
      if (!st.busy) return; st.busy = false; st.t = c.G.t;
      c.hands(1, { x: p.x, y: p.y - 0.12, z: p.z }, { inT: 0.3, hold: 0.2, out: 0.3, curl: 0.95 });
      c.later(() => { if (c.posed() === 'stand') c.leave('code'); c.anim('Consume', { up: true }); c.later(() => c.SND.drink && c.SND.drink(), 0.8); c.G.water = Math.min(100, c.G.water + 8);
        c.buff('coffee', 150, { label: 'Coffee', icon: '☕', stamina: 3.5, speed: 1.04 }); c.toast(pick(['Hot coffee. Bitter, perfect.', 'Black coffee. Wide awake now.', 'Coffee — the best thing that\'s happened all day.']), 'good', 'water'); }, 0.5);
    }, 4.4);
  }
  // the security monitors: how many of them each camera can see
  function cameras(c) {
    const p = c.at; c.face(p.x, p.z);
    c.pose('lean', { bend: 0.18, back: 0.5, leaveLabel: 'Step back' });
    c.hands(0, { x: p.x, y: p.y, z: p.z }, { inT: 0.35, hold: 1.6, out: 0.35, curl: 0.3 });
    c.later(() => c.sound('act/sd_beep', p, { gain: 0.25, ref: 1.5 }), 0.4);
    c.later(() => {
      const n1 = nearZ(p.x, p.z, 25), n2 = nearZ(p.x, p.z, 70) - n1;
      c.think(n1 + n2 === 0 ? 'Camera after camera: empty corridors, empty yards. Too quiet.' : `Cam 1: ${n1 ? n1 + ' of them close — too close' : 'clear'}. Cam 2–6: ${n2 > 0 ? n2 + ' more, shuffling about' : 'nothing moving'}.`, 4);
      c.later(() => c.posed() === 'lean' && c.leave('code'), 1.2);
    }, 1.4);
  }
  function breaker(c) {
    const p = c.at; c.face(p.x, p.z);
    c.hands(1, { x: p.x, y: p.y + 0.1, z: p.z }, { inT: 0.3, hold: 0.2, out: 0.3, curl: 0.5 });
    c.later(() => { c.SND.mech && c.SND.mech('switch', V3(p.x, p.y, p.z)); c.state.up = !c.state.up; c.think(c.state.up ? 'Clunk. Breaker UP. Nothing on this circuit hums.' : 'Breaker down again.', 2.5); }, 0.3);
  }
  // every one of the generic things (one spot per kind, so the counts show per kind)
  for (const k of Object.keys(T)) {
    A.registerSpot({
      id: 'all.' + k, map: '*', radius: k === 'barback' ? 1.9 : 1.4, bias: k === 'barback' ? -0.05 : 0,   // [all-i] the bottles up on the bar back win when you aim up at them (both bars the same)
      where: W => (prepAll(W), ALL.things.filter(t => t.rec.kind === k)),
      label: c => LT(k, c), sub: c => c.state.seen && T[k].lines ? 'have another look' : T[k].sub,
      canUse: (G, P, c) => { if (c.state.busy) return false; if (dupe(c.spot)) return false; if (k === 'coffee') { if (powerOut(c.world)) return 'No power. No coffee.'; if (c.state.t != null && G.t - c.state.t < 40) return 'Still too hot to make another.'; } return true; },
      use(c) { if (k === 'coffee') coffee(c); else if (k === 'console') cameras(c); else if (k === 'breaker') breaker(c); else lookIn(c, T[k]); },
      reset(I) { I.state.busy = false; },
    });
  }
  // (another builder's own activity already right there — a laundry machine, the kit bag — wins: no double prompt)
  const DUPE_SYN = { console: ['cctv', 'cells', 'screen', 'camera', 'console', 'pa'], notice: ['notice', 'pa', 'count', 'board'], tools: ['tools', 'peg', 'vise', 'lathe'], breaker: ['breaker', 'panel'], merch: ['merch', 'scarf', 'shop'],
    dishwasher: ['dishwasher', 'machine'], fryer: ['fryer', 'machine'], retablo: ['altar', 'retablo'], barback: ['barback', 'bottles'], labbench: ['lab'], laundry: ['laundry', 'fold'], map: ['map'], eyechart: ['eyechart'] };
  function dupe(I) {
    if (I.dupe != null) return I.dupe;
    // [all-i] only when it is the SAME thing (a pie warmer under the menu board, or a fryer by the cupboard, never hides it)
    const k = I.def.id.slice(4), syn = DUPE_SYN[k] || [k];
    I.dupe = A.find.spots().some(o => o !== I && !o.def.id.startsWith('all.') && o.def.id.includes('.') && !/^(more\.(window|winopen|lookout|curtain|hide|barricade)|items\.|sit$|kick$|loose$|throw$)/.test(o.def.id) && syn.includes(o.def.id.split('.').pop()) && Math.hypot(o.x - I.x, o.z - I.z) < 1.0 && Math.abs(o.floorY + o.y - I.floorY - I.y) < 0.8);
    return I.dupe;
  }

  // ---- 16b · MAPLE HOUSES: the little things in every house (all 25 of them, the same in each) --------------------------
  // the coffee maker, the TV remote, the clock, the
  // calendar, the photos, the mail on the mat, the knife block, the cereal, a toothbrush, the mirror, the bathroom scale
  const MH = [];   // { kind, H, x, z, y, yaw, ... }
  function mapleHouse(W) {
    MH.length = 0;
    for (const H of furnHouses()) {
      // (the light switches by the doorways are more.js's: it records one per room, and 'roomlight' above works them)
      const add = (kind, lx, lz, y, fx, fz, o = {}) => { const [x, z] = HP(H, lx, lz); MH.push({ kind, H, x, z, y, yaw: HY(H, fx, fz), floorY: 0, ...o }); };
      add('coffee', 0.5, -4.6, 1.1, 0, -1);                 // the coffee maker on the back counter
      add('remote', -3.55, 2.95, 0.47, -1, 0);               // the remote on the coffee table
      add('clock', -4.4, 0.24, 1.95, 0, 1);                  // the kitchen clock (on the kitchen side of the wall)
      add('calendar', -3.4, 0.25, 1.42, 0, 1);               // the calendar by it
      add('photo', -5.35, 4.62, 1.95, 0, 1, { name: 'the photo on the bookshelf' });
      add('photo', 1.42, 4.3, 1.25, -1, 0, { name: 'the photo on the dresser' });
      add('picture', -4.6, 0.56, 1.6, 0, -1); add('picture', 0.84, 4.05, 1.55, 1, 0); add('picture', 1.16, 3.85, 1.75, -1, 0);
      add('drawing', 1.3, -4.5, 1.3, 1, 0);                  // the kid's drawing on the side of the fridge
      add('mail', -2.95, 4.55, 0.08, 0, 1);                  // the mail on the mat
      add('coats', -1.75, 4.7, 1.55, 0, 1);                  // the coats on the hooks by the door
      add('knife', -1.85, -4.68, 1.05, 0, -1);               // the knife block
      add('cereal', -5.7, -4.04, 1.06, -1, 0);               // the cereal on the side counter
      add('brush', 5.7, -0.22, 1.0, 1, 0);                   // the toothbrushes on the vanity
      add('scale', 4.95, -0.85, 0.06, 0, -1);                // the bathroom scale
      add('laundry', 3.0, 0.95, 0.45, 0, -1);                // the laundry basket
      // the mirror on the medicine cabinet (stand back from the vanity and look up)
      const mc = W.containers.find(c => c.kind === 'medicine' && c.house === H); if (mc) MH.push({ kind: 'mirror', H, x: mc.x, z: mc.z, y: 1.62, yaw: mc.stand ? mc.stand.yaw : mc.yaw, floorY: 0 });
    }
  }
  const MT = {
    coffee: { label: 'Make a coffee', sub: 'a hot cup: more stamina for a while' },
    remote: { label: c => tvOf(c) && tvOf(c).state.ch >= 0 ? 'Change the channel (remote)' : 'Turn on the TV (remote)', sub: 'point the remote at it' },
    clock: { label: 'Check the time', sub: 'the kitchen clock' },
    calendar: { label: 'Look at the calendar', sub: 'this month', lines: ['Saturday\'s circled: "Em — soccer, 2 pm." Nobody\'s going.', '"Dentist Tues." "Bins Thurs." "Mom\'s birthday" with a heart.', 'Every day this week crossed off. Up to today.'] },
    photo: { label: c => 'Look at ' + (c.rec.name || 'the photo'), sub: 'in its frame', lines: ['A family at the lake, squinting into the sun. All smiling.', 'Two kids in Halloween costumes — a dinosaur and a ghost.', 'A wedding. They look so young.', 'A dog in a party hat. Good boy.'] },
    picture: { label: 'Look at the picture', sub: 'on the wall', lines: ['Mountains at sunset. Somewhere far from here.', 'A sailboat on a calm sea.', 'A bowl of fruit. Somebody liked it.', 'Flowers in a jug, all yellows.'] },
    drawing: { label: 'Look at the drawing', sub: 'stuck to the fridge', lines: ['A crayon house, a sun with sunglasses, "MY FAMLY". Four stick people and a dog.', 'A rainbow and "I LOVE YOU DADDY" in five colours.'] },
    mail: { label: 'Pick up the mail', sub: 'on the mat', lines: ['Bills. A pizza menu. "FINAL NOTICE" in red.', 'A postcard from Florida: "Wish you were here!"', 'A birthday card, still sealed. Nobody to open it.', 'Coupons. A catalog. Junk.'] },
    coats: { label: 'Check the coat pockets', sub: 'on the hooks', lines: ['A bus ticket and a lint ball.', 'Gloves. A half-eaten mint.', 'Car keys — to a car I\'ll never find.', 'A crumpled receipt: milk, bread, batteries.'] },
    knife: { label: 'Take a kitchen knife', sub: 'from the block — better than nothing' },
    cereal: { label: 'Eat some cereal', sub: 'dry, straight from the box' },
    brush: { label: 'Brush your teeth', sub: 'why not — it feels normal' },
    scale: { label: 'Step on the scale', sub: 'the bathroom scale' },
    laundry: { label: 'Look through the laundry', sub: 'the basket', lines: ['Socks, a T-shirt, somebody\'s pyjamas.', 'Towels. Still a bit damp.', 'A kid\'s football shirt, grass stains on the knees.'] },
    mirror: { label: 'Look in the mirror', sub: 'over the sink' },
  };
  function tvOf(c) { const s = c.state; if (s.tv === undefined) s.tv = A.find.spots('tv').find(I => I.rec && I.rec.house === c.rec.H) || null; return s.tv; }
  for (const k of Object.keys(MT)) {
    A.registerSpot({
      id: 'all.h.' + k, map: 'maple', radius: k === 'remote' ? 1.3 : 1.35,
      where: W => (prepAll(W), MH.filter(m => m.kind === k).map(m => ({ ...m, rec: m }))),
      label: c => typeof MT[k].label === 'function' ? MT[k].label(c) : MT[k].label,
      sub: c => k === 'knife' && c.state.took ? 'the block\'s empty now' : k === 'cereal' && c.state.ate ? 'the box is empty' : MT[k].sub,
      canUse: (G, P, c) => {
        if (k === 'knife' && c.state.took) return 'Already took the good one.';
        if (k === 'cereal' && c.state.ate) return 'Empty. I finished it.';
        if (k === 'remote') { const t = tvOf(c); if (!t) return false; if (G.phase === 'news' || (G.phase === 'calm' && G.home && c.rec.H === G.home)) return false; if (powerOut(c.world) && !(t.state.ch >= 0)) return 'Click. Nothing. No power.'; }
        if (k === 'coffee') { if (powerOut(c.world)) return 'No power. No coffee.'; if (c.state.busy) return false; if (c.state.t != null && G.t - c.state.t < 40) return 'Still too hot to make another.'; }
        return true;
      },
      use(c) { mapleUse(k, c); },
      reset(I) { I.state.busy = false; },
    });
  }
  function mapleUse(k, c) {
    const p = c.at, st = c.state, d = MT[k];
    if (k === 'coffee') return coffee(c);
    if (k === 'remote') {
      const t = tvOf(c); if (!t) return;
      c.face(p.x, p.z);
      c.anim('PickUp_Table', { fade: 0.15, rate: 1.5 });
      c.hands(1, { x: p.x, y: p.y, z: p.z }, { inT: 0.35, hold: 0.1, out: 0.2, curl: 0.9 });
      c.later(() => {   // aim it at the set, thumb the button
        const r = t.rec; c.face(r.sx, r.sz);
        c.hands(1, out => { const S = c.S, B = S.B.RightShoulder || S.B.Spine2; B.getWorldPosition(out); const dx = r.sx - out.x, dz = r.sz - out.z, L = Math.hypot(dx, dz) || 1; out.x += dx / L * 0.5; out.z += dz / L * 0.5; out.y -= 0.05; return true; }, { inT: 0.3, hold: 0.5, out: 0.4, curl: 0.95 });
        c.later(() => {
          const cur = t.state.ch == null ? -1 : t.state.ch, nx = cur + 1 >= CH.length ? -1 : cur + 1;
          c.SND.mech && c.SND.mech('switch', V3(p.x, p.y + 0.6, p.z));
          tvOn({ ...c, state: t.state, rec: t.rec, spot: t }, nx);
          if (nx >= 0) c.toast('TV: ' + chName(nx, c.G), 'grey', 'tv');
        }, 0.45);
      }, 0.5);
      return;
    }
    if (k === 'clock') {
      c.face(p.x, p.z); c.anim('Interact', { up: true });
      const h = c.G.hour || 0, hh = Math.floor(h), mm = Math.floor((h - hh) * 60), h12 = ((hh + 11) % 12) + 1;
      c.later(() => c.think(`${h12}:${String(mm).padStart(2, '0')} ${hh < 12 ? 'in the morning' : hh < 18 ? 'in the afternoon' : 'at night'}. ${c.G.phase === 'outbreak' ? 'Tick, tick. Still ticking, at least.' : 'Still Saturday.'}`, 3), 0.3);
      return;
    }
    if (k === 'knife') {
      c.face(p.x, p.z); c.hands(1, { x: p.x, y: p.y + 0.12, z: p.z }, { inT: 0.35, hold: 0.15, out: 0.3, curl: 0.95 });
      c.later(() => { st.took = true; c.sound('r/keys', p, { n: 7, gain: 0.25, rate: 1.6, ref: 1.2 }); const r = c.addItem('knife', 1); c.toast(r === 'repair' ? 'A sharper kitchen knife' : 'Kitchen knife — better than my fists', 'gold', 'knife'); }, 0.4);
      return;
    }
    if (k === 'cereal') {
      c.face(p.x, p.z); c.hands(1, { x: p.x, y: p.y, z: p.z }, { inT: 0.35, hold: 0.15, out: 0.3, curl: 0.9 });
      c.later(() => { c.sound('r/rummage', p, { n: 29, gain: 0.35, rate: 1.3, ref: 1.2 }); c.anim('Consume', { up: true }); }, 0.45);
      c.later(() => { st.ate = true; c.SND.eat && c.SND.eat(); c.G.food = Math.min(100, c.G.food + 9); c.toast('Dry cereal, by the handful. Crunchy.', 'good', 'food'); }, 1.3);
      return;
    }
    if (k === 'brush') {
      const fx = Math.sin(c.spot.yaw), fz = Math.cos(c.spot.yaw);
      c.face(p.x, p.z);
      const h = c.pose('lean', { bend: 0.08, back: 0.6, leaveLabel: 'Done' });   // [all-i] stand up straight at the mirror (the camera stays back: you see the brushing hand)
      c.hands(1, { x: p.x, y: p.y + 0.05, z: p.z }, { inT: 0.3, hold: 0.1, out: 0.2, curl: 0.95 });
      c.later(() => c.sound('act/mp_tap', p, { gain: 0.35, ref: 1.2 }), 0.4);
      let t = 0; c.tick(dt => {   // the brush at your mouth, scrubbing side to side
        t += dt; if (!h.on) return false;
        if (t > 0.6 && t < 3.6) c.hands(1, out => { const B = c.S.B.Head; if (!B) return false; B.getWorldPosition(out); out.y -= 0.07; out.x += fx * 0.1 + Math.cos(c.S.yaw) * Math.sin(t * 16) * 0.025; out.z += fz * 0.1 - Math.sin(c.S.yaw) * Math.sin(t * 16) * 0.025; return true; }, { inT: 0.05, hold: 0.06, out: 0.2, curl: 0.95 });
        if (t > 3.8) { c.think('Minty. For a second it all feels normal.', 2.5); c.later(() => h.on && c.leave('code'), 0.3); return false; }
        return true;
      });
      return;
    }
    if (k === 'scale') {
      const H = c.pose('stand', { at: { x: p.x, z: p.z, y: 1.0, yaw: c.spot.yaw + Math.PI, floorY: 0 }, pivot: { x: p.x, z: p.z }, back: 0, leaveLabel: 'Step off' });
      c.later(() => { if (!H.on) return; const kg = 52 + ((c.G.inv && Object.values(c.G.inv).reduce((a, b) => a + (+b || 0), 0)) || 0) * 0.15; c.sound('r/metal_hit', p, { n: 5, gain: 0.12, rate: 1.8, ref: 1 }); c.think(`${kg.toFixed(1)} kg. ${kg > 60 ? 'That\'s the pack, not me.' : 'Skipping meals shows.'}`, 3); }, 0.9);
      c.later(() => H.on && c.leave('code'), 3.2);
      return;
    }
    if (k === 'mirror') {
      c.face(p.x, p.z); c.anim('Interact', { up: true });
      const hp = c.P.hp / (c.P.maxHp || 100), b = bloody(c.G);
      c.later(() => c.think(b ? 'Blood on my face. Not mine... I think.' : hp < 0.4 ? 'I look like one of them. Pale, cut up. Keep it together.' : hp < 0.75 ? 'Scratched up, dark rings under my eyes. Still me.' : c.G.phase === 'outbreak' ? 'Still me. Tired, scared — still me.' : 'Same old face. Hair\'s a mess.', 3), 0.4);
      return;
    }
    // the rest: look at it / pick it up
    if (k === 'mail') c.anim('PickUp_Table', { fade: 0.15, rate: 1.3 });
    lookIn(c, { ...d, read: !['coats', 'laundry', 'mail'].includes(k), open: k === 'coats' || k === 'laundry' ? 'rummage' : null });
  }

  // ---- 16c · (each single thing on a shelf / in a drawer is js/act/items.js's)

  // ---- 16d · TRASH: anything in your hand goes in the bin (every trash can, barrel and dumpster) ------------------------
  A.registerSpot({
    id: 'all.trash', map: '*', radius: 1.4,
    where: W => [...W.containers.filter(c2 => c2.kind === 'bin' && /trash|dumpster|barrel|bin/i.test(c2.label)).map(c2 => ({ x: c2.x, z: c2.z, y: 1.0, yaw: c2.yaw || 0, floorY: CFL(c2), c2 })),
      ...(W.breakables || []).filter(b => b.kind === 'bin').map(b => ({ x: b.x, z: b.z, y: 0.95, yaw: 0, floorY: b.floor || 0, rec: { b } }))],
    label: () => 'Drop ' + (LO.held ? LOI[LO.held.kind].name : 'it') + ' in the trash',
    sub: 'tidy, even now',
    bias: -0.05,
    canUse: (G, P, c) => !!LO.held && !(c.rec.b && c.rec.b.broken),
    use(c) {
      const o = LO.held; if (!o) return; const p = c.at; c.face(p.x, p.z);
      ctxHands(null); c.hands(1, { x: p.x, y: p.y + 0.05, z: p.z }, { inT: 0.3, hold: 0.1, out: 0.3, curl: 0.4 });
      c.later(() => { if (LO.held !== o) return; LO.held = null; o.gone = true; o.mesh.visible = false; c.sound(o.kind === 'bottle' ? 'r/glass' : 'r/metal_fall', p, { n: o.kind === 'bottle' ? 7 : 5, gain: 0.3, rate: 1.4, ref: 1.5 }); c.noise(p, 4); }, 0.32);
    },
  });

  // [push] is this car really standing there? Seen (its group and every parent shown: an outbreak wreck is revealed by
  // its chaos group, not by its own flag) and solid. 'hidden' alone isn't the answer: a town car parked by traffic.js
  // (or left in the street in multiplayer) keeps hidden=true so drive.js won't hand you its keys, but it's a real car
  // at the kerb — its boxes are on. A traffic car on the move (boxes off) or put away (group hidden) isn't.
  const carThere = car => { if (!car || !car.g) return false; for (let o = car.g, k = 0; o && k < 12; o = o.parent, k++) if (!o.visible) return false;   // [push]
    if (car.box && car.box.off) return false;   // [push] driving past, or a chaos car whose layer is off
    return !car.hidden || !!car.traffic; };   // [push]
  // ---- 16e · CARS: bang on the hood (every car on every map). An alarm, if it has one — the dead come running ---------------
  A.registerSpot({
    id: 'all.hood', map: '*', radius: 1.5, los: false,
    where: W => (W.cars || []).filter(car => car.g && car.g.userData).map(car => { const L = (car.g.userData.L || 4.4) / 2; const x = car.x + Math.sin(car.yaw) * (L - 0.55), z = car.z + Math.cos(car.yaw) * (L - 0.55); return { x, z, y: 0.95, yaw: car.yaw + Math.PI, floorY: 0, rec: { car } }; }),
    label: c => c.rec.car.alarm && !c.rec.car.alarmDone ? 'Bang on the hood' : 'Bang on the hood',
    sub: c => c.rec.car.alarm && !c.rec.car.alarmDone ? 'there\'s a red light blinking on the dash...' : 'loud',
    canUse: (G, P, c) => carThere(c.rec.car) && !(ZA().DRIVE && ZA().DRIVE.active && ZA().DRIVE.active()),   // [all-i] (really there: not a hidden outbreak wreck) [push] carThere: what you see is what works
    use(c) {
      const car = c.rec.car, p = c.at; c.face(p.x, p.z);
      c.anim('Push', { up: true });
      c.hands(0, { x: p.x, y: p.y + 0.02, z: p.z }, { inT: 0.25, hold: 0.12, out: 0.3, curl: 0.95 });
      c.later(() => {
        c.sound('r/metal_hit', p, { n: 5, gain: 0.6, rate: 0.8, ref: 2.5 }); c.noise(p, 14);
        if (car.alarm && !car.alarmDone) { car.alarmDone = true; const q = V3(car.x, 1, car.z); c.SND.carAlarm && c.SND.carAlarm(q, 14); for (let i = 0; i < 7; i++) c.later(() => c.noise(q, 60), i * 2); c.think('Car alarm! Bad idea — move!', 3); }
      }, 0.27);
    },
  });

  // [all-i] a car that's been driven off takes its hood with it (the spot follows the car, twice a second)
  let hoodT = 0;
  A.tick(dt => {
    if ((hoodT -= dt) > 0) return true; hoodT = 0.5;
    for (const I of A.find.spots('all.hood')) { const car = I.rec && I.rec.car; if (!car || !car.g) continue;
      const L = (car.g.userData.L || 4.4) / 2, yaw = car.yaw || 0; I.x = car.x + Math.sin(yaw) * (L - 0.55); I.z = car.z + Math.cos(yaw) * (L - 0.55); I.yaw = yaw + Math.PI; }
    return true;
  });
  // the newspaper NEWS list must exist before 'read' builds its spots (it does: onBuild runs first)
}
