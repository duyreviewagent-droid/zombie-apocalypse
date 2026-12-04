// js/act/desert.js — ARROYO SECO (24–27, 55, 59): the chapel bell, the old well and the grove's hand pump, haggling at
// the market stalls, hammocks, the jukebox in Café Oasis, and a stone irrigation tank in the palm grove you can swim in.
// Everything here is [act]: built in A.onBuild('desert') (merged with the town, or K.mesh where it has to move), used
// through the one-button chooser (A.registerSpot), on the real rigged body, with real recordings (sounds/act/*).
import { addTurn, clamp, lerp } from '../soldier.js';

export default function setup(A) {
  const { THREE } = A;
  const PI = Math.PI;
  const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
  const UP = V(0, 1, 0), fw = V(), lf = V(), v1 = V(), v2 = V(), v3 = V(), v4 = V(), q1 = new THREE.Quaternion(), q2 = new THREE.Quaternion(), eT = new THREE.Euler();
  const axes = yaw => { fw.set(Math.sin(yaw), 0, Math.cos(yaw)); lf.set(Math.cos(yaw), 0, -Math.sin(yaw)); };
  const ease = k => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  const D = () => (A.world && A.world.actDesert) || null;   // this build's things (meshes, sims), set in onBuild
  const say = (kind, pos, female) => { const S = A.SND; return S && S.voice ? S.voice(kind, pos, { female, gain: 0.9, pri: 1 }) : 0; };
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const outbreak = G => G.phase === 'outbreak';

  // ================================================================================================ THE BUILD
  A.onBuild('desert', (K, A2) => {
    const W = K.W, M = K.MAT, d = W.actDesert = { bell: null, well: null, pump: null, pool: null, hammocks: [], juke: null };
    const box = (geo, mat, x, y, z, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0, sh = true) => K.xadd(geo, mat, K.mat4(x, y, z, ry, sx, sy, sz, rx, rz), sh);
    const UB = new THREE.BoxGeometry(1, 1, 1);   // centred unit box for my own pieces
    // a point-in-oriented-box test against everything solid built so far (to keep new things clear of the town)
    const solidAt = (x, z, r = 0.2, yTop = 1.8) => (W.boxes || []).some(b => {
      if ((b.y0 ?? 0) > yTop || (b.y1 ?? 3) < 0.05) return false;
      const c = Math.cos(b.yaw || 0), s = Math.sin(b.yaw || 0), dx = x - b.x, dz = z - b.z, lx = dx * c - dz * s, lz = dx * s + dz * c;
      return Math.abs(lx) < b.hx + r && Math.abs(lz) < b.hz + r;
    });

    // ---------------------------------------------------------------- 24 · THE CHAPEL BELL (a real swinging bell)
    // The tower's bell used to be merged into the town; now it hangs from a wooden headstock on an iron axle under the
    // belfry beam and swings. A lever arm on the axle's west end carries the bell rope down to the belfry floor.
    {
      const tx = 5, tz = -31, TOPY = 16, ax = tx - 0.2, ay = TOPY + 2.92, az = tz;
      const piv = new THREE.Group(); piv.position.set(ax, ay, az); K.level.add(piv);
      const bellG = new THREE.LatheGeometry([[0, 0.95], [0.18, 0.92], [0.3, 0.75], [0.36, 0.4], [0.5, 0.06], [0.54, 0], [0.48, 0.02], [0.3, 0.38], [0.24, 0.75], [0, 0.82]].map(p => new THREE.Vector2(p[0], p[1])), 28);
      const bell = new THREE.Mesh(bellG, M.d_brass); bell.position.y = -1.1; bell.castShadow = true; piv.add(bell);
      const add = (geo, mat, x, y, z, sx, sy, sz, rx = 0, rz = 0) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.rotation.set(rx, 0, rz); m.castShadow = true; piv.add(m); return m; };
      add(UB, M.d_beam, 0, -0.07, 0, 0.95, 0.17, 0.26);                                       // the headstock (yoke)
      for (const sx of [-0.16, 0.16]) add(UB, M.d_darkMetal, sx, -0.17, 0, 0.05, 0.1, 0.3);      // iron straps over the crown
      add(new THREE.CylinderGeometry(0.035, 0.035, 1, 10), M.d_darkMetal, -0.06, 0, 0, 1, 1.5, 1, 0, PI / 2);   // the axle
      add(UB, M.d_beam, -0.78, 0, 0.5, 0.08, 0.1, 1.05);                                      // the lever arm (→ +z)
      add(UB, M.d_darkMetal, -0.78, 0, 0.98, 0.1, 0.12, 0.06);                                // its iron tip
      // the clapper: a rod and a ball, hung inside from the crown; swings on its own
      const clap = new THREE.Group(); clap.position.y = -0.27; piv.add(clap);
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 8).translate(0, -0.28, 0), M.d_darkMetal); clap.add(rod);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 8), M.d_darkMetal); ball.position.y = -0.6; clap.add(ball);
      // the bearings: two iron hangers from the beam down to the axle ends
      for (const sx of [-0.68, 0.62]) box(UB, M.d_darkMetal, ax + sx, ay + 0.04, az, 0, 0.06, 0.16, 0.1);
      // the rope (moves with the lever: a cylinder hung from its tip, re-placed every frame)
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 1, 6).translate(0, -0.5, 0), M.d_fabricC); rope.castShadow = false; K.level.add(rope);
      const tuft = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.012, 0.16, 8).translate(0, -0.08, 0), M.d_fabricC); rope.add(tuft);   // (positioned in local, scaled back below)
      d.bell = { piv, clap, rope, tuft, ax, ay, az, floorY: TOPY, len: 2.3, th: 0, w: 0, ph: 0, pw: 0, push: 0, queued: 0, hits: 0, lastHit: -9, rang: false };
    }

    // ---------------------------------------------------------------- 25a · THE OLD WELL: a bucket on the rope
    {
      const wx = -4, wz = -4;
      const g = new THREE.Group(); g.position.set(wx, 1.2, wz); K.level.add(g);
      const pail = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.12, 0.26, 16, 1, true).translate(0, -0.13 - 0.1, 0), M.d_rust); pail.material.side = THREE.DoubleSide; g.add(pail);
      const bot = new THREE.Mesh(new THREE.CircleGeometry(0.12, 16).rotateX(-PI / 2).translate(0, -0.36, 0), M.d_rust); g.add(bot);
      const bail = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.008, 4, 16, PI), M.d_darkMetal); bail.position.y = -0.1; g.add(bail);
      const wat = new THREE.Mesh(new THREE.CircleGeometry(0.135, 16).rotateX(-PI / 2).translate(0, -0.15, 0), M.d_waterGlow); wat.visible = false; g.add(wat);
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 1, 6).translate(0, -0.5, 0), M.d_greyWood); rope.position.set(wx, 2.5, wz); K.level.add(rope);
      d.well = { g, wat, rope, x: wx, z: wz, y: 1.2 };
    }

    // ---------------------------------------------------------------- 59 · THE IRRIGATION TANK (birka) in the palm grove + 25b · its hand pump
    // A raised stone tank, 7 × 5.2 m, lime-plastered inside, 1.05 m walls you can hop (or climb) over; clean water from
    // the deep borehole, pumped by a cast-iron pitcher pump that pours into a little trough and on into the tank.
    {
      let cx = 13, cz = 73.5;
      for (const [x, z] of [[13, 73.5], [13, 80.5], [20, 74]]) { let ok = true; for (let i = -4; i <= 4 && ok; i++) for (let j = -3; j <= 3 && ok; j++) if (solidAt(x + i * 0.95, z + j * 0.95, 0.1)) ok = false; if (ok) { cx = x; cz = z; break; } }
      const hx = 3.5, hz = 2.6, t = 0.35, H = 1.05, WY = 0.82;
      // the walls: sandstone outside, a plastered inside with a green waterline, a coping on top (vaultable from both sides)
      const wallM = f => f === 'top' ? 'd_sandstone' : f === 'bot' ? null : 'd_sandstone';
      for (const [x, z, bx, bz] of [[cx, cz - hz + t / 2, hx, t / 2], [cx, cz + hz - t / 2, hx, t / 2], [cx - hx + t / 2, cz, t / 2, hz - t], [cx + hx - t / 2, cz, t / 2, hz - t]]) {
        K.box(x, 0, z, bx, H, bz, 0, wallM);
        K.solid(x, z, bx, bz, 0, H, 'concrete', 0, { vault: true });
        K.box(x, H, z, bx + 0.04, H + 0.06, bz + 0.04, 0, f => f === 'bot' ? null : 'd_sandstone');   // the coping
      }
      // inside: plaster and a waterline of algae, the floor
      const ihx = hx - t, ihz = hz - t;
      if (!M.za_tankIn) {
        M.za_tankIn = K.std({ map: K.ctex(256, 256, (g, w, h) => {
          const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#d9d1bb'); gr.addColorStop(0.18, '#cfc6ad'); gr.addColorStop(0.22, '#6f7a3e'); gr.addColorStop(0.3, '#4f6a3a'); gr.addColorStop(1, '#3a5640');
          g.fillStyle = gr; g.fillRect(0, 0, w, h);
          for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '40,60,30' : '230,225,200'},${Math.random() * 0.12})`; g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 5, 1 + Math.random() * 3); }
        }, [1, 1]), roughness: 0.85 });
        K.TILE.za_tankIn = 1.1;
      }
      // inner faces: a thin plaster skin just inside each wall (so the waterline reads), the tank floor
      for (const [x, z, bx, bz] of [[cx, cz - ihz - 0.005, ihx, 0.01], [cx, cz + ihz + 0.005, ihx, 0.01], [cx - ihx - 0.005, cz, 0.01, ihz], [cx + ihx + 0.005, cz, 0.01, ihz]]) K.box(x, 0.01, z, bx, H - 0.01, bz, 0, f => f === 'top' || f === 'bot' ? null : 'za_tankIn');
      K.box(cx, 0, cz, ihx, 0.03, ihz, 0, f => f === 'top' ? 'za_tankIn' : null);
      // the water: one mesh, a gently moving normal map
      const nTex = K.ctex(256, 256, (g, w, h) => {
        const im = g.createImageData(w, h), D2 = im.data;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
          const a = Math.sin(x / w * PI * 6 + Math.sin(y / h * PI * 4) * 1.3) * 0.5 + Math.sin((x + y) / w * PI * 10) * 0.25 + Math.sin(y / h * PI * 8 - x / w * PI * 2) * 0.25;
          const b = Math.cos(y / h * PI * 6 + Math.sin(x / w * PI * 4) * 1.2) * 0.5 + Math.cos((x - y) / w * PI * 8) * 0.3;
          const i = (y * w + x) * 4; D2[i] = 128 + a * 50; D2[i + 1] = 128 + b * 50; D2[i + 2] = 255; D2[i + 3] = 255;
        }
        g.putImageData(im, 0, 0);
      }, [2, 1.5]);
      nTex.colorSpace = THREE.NoColorSpace;
      const wMat = new THREE.MeshStandardMaterial({ color: 0x2c6a6c, roughness: 0.06, metalness: 0.15, transparent: true, opacity: 0.8, normalMap: nTex, normalScale: new THREE.Vector2(0.35, 0.35), depthWrite: false });
      const water = new THREE.Mesh(new THREE.PlaneGeometry(ihx * 2, ihz * 2).rotateX(-PI / 2), wMat); water.position.set(cx, WY, cz); water.renderOrder = 2; water.receiveShadow = true; K.level.add(water);
      W.regions && W.regions.push({ x0: cx - ihx, z0: cz - ihz, x1: cx + ihx, z1: cz + ihz, kind: 'water', step: 'water' });
      // a ripple ring that follows you while you swim
      const rTex = K.ctex(128, 128, (g, w, h) => { g.strokeStyle = 'rgba(235,250,255,0.75)'; g.lineWidth = 5; g.beginPath(); g.arc(64, 64, 52, 0, PI * 2); g.stroke(); g.strokeStyle = 'rgba(235,250,255,0.3)'; g.lineWidth = 3; g.beginPath(); g.arc(64, 64, 38, 0, PI * 2); g.stroke(); });
      const ripple = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: rTex, transparent: true, depthWrite: false, opacity: 0 })); ripple.position.set(cx, WY + 0.01, cz); ripple.renderOrder = 3; ripple.visible = false; K.level.add(ripple);
      // the overflow channel out to the garden plots (west), a few stone steps up the outside of the south wall
      K.box(cx - hx - 0.7, 0, cz - 1.2, 0.7, 0.12, 0.18, 0, f => f === 'bot' ? null : 'd_sandstone');
      // ---- the hand pump: on a stone plinth by the west wall, its spout over a little trough that spills into the tank
      const px = cx - hx - 1.05, pz = cz + 0.9;
      K.box(px + 0.62, 0, pz, 0.32, 0.45, 0.28, 0, f => f === 'bot' ? null : f === 'top' ? 'za_tankIn' : 'd_sandstone');   // the trough
      K.solid(px + 0.62, pz, 0.32, 0.28, 0, 0.45, 'concrete', 0, { vault: true });
      box(new THREE.PlaneGeometry(0.54, 0.46).rotateX(-PI / 2), wMat, px + 0.62, 0.4, pz, 0, 1, 1, 1, 0, 0, false);   // clean water in the trough
      K.box(px, 0, pz, 0.24, 0.32, 0.24, 0, f => f === 'bot' ? null : 'd_sandstone');   // the plinth
      K.solid(px, pz, 0.24, 0.24, 0, 1.25, 'metal', 0);
      if (!M.za_iron) M.za_iron = K.std({ color: 0x23312c, roughness: 0.55, metalness: 0.6 });   // old green-black cast iron
      box(new THREE.CylinderGeometry(0.1, 0.12, 0.62, 16), M.za_iron, px, 0.32 + 0.31, pz);                   // the barrel
      box(new THREE.CylinderGeometry(0.135, 0.135, 0.06, 16), M.za_iron, px, 0.95, pz);                         // its cap
      box(new THREE.CylinderGeometry(0.04, 0.05, 0.36, 10), M.za_iron, px + 0.2, 0.85, pz, 0, 1, 1, 1, 0, -PI / 2 + 0.25);   // the spout (→ +x)
      box(new THREE.CylinderGeometry(0.05, 0.07, 0.12, 12), M.za_iron, px, 0.29, pz);                           // the foot flange
      box(UB, M.za_iron, px - 0.02, 1.07, pz + 0.09, 0, 0.04, 0.18, 0.04);                                      // the fulcrum post
      const handle = new THREE.Group(); handle.position.set(px - 0.02, 1.15, pz + 0.09); K.level.add(handle);
      const hm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.68, 8).rotateX(PI / 2).translate(0, 0, 0.32), M.za_iron); handle.add(hm);   // the lever (→ +z, toward you)
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.14, 8).rotateX(PI / 2).translate(0, 0, 0.6), M.d_beam); handle.add(grip);
      // the stream of water out of the spout (only while it runs)
      const sMat = new THREE.MeshStandardMaterial({ color: 0xbfe6ee, roughness: 0.05, metalness: 0.1, transparent: true, opacity: 0.55, depthWrite: false });
      const stream = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 1, 8, 1, true).translate(0, -0.5, 0), sMat); stream.position.set(px + 0.37, 0.8, pz); stream.scale.y = 0.4; stream.visible = false; K.level.add(stream);
      d.pump = { handle, stream, x: px, z: pz, spout: { x: px + 0.37, y: 0.8, z: pz }, a: 0, flow: 0 };
      d.pool = { cx, cz, ihx, ihz, hx, hz, H, WY, water, nTex, ripple };
    }

    // ---------------------------------------------------------------- 27 · HAMMOCKS (your courtyard, and the palm grove)
    if (!M.za_hammock) {
      M.za_hammock = K.std({ map: K.ctex(256, 128, (g, w, h) => {
        const cols = ['#c8322a', '#e8a020', '#f1e3c0', '#2a7a8a', '#7a2a6a', '#f1e3c0', '#3a8a3a', '#e8a020'];
        let y = 0, i = 0; while (y < h) { const bh = 6 + (i % 3) * 5; g.fillStyle = cols[i % cols.length]; g.fillRect(0, y, w, bh); y += bh; i++; }
        for (let x = 0; x < w; x += 2) { g.fillStyle = 'rgba(0,0,0,0.08)'; g.fillRect(x, 0, 1, h); }   // the weave
        for (let k = 0; k < 600; k++) { g.fillStyle = `rgba(255,255,255,${Math.random() * 0.07})`; g.fillRect(Math.random() * w, Math.random() * h, 1, 2); }
      }, [1, 1]), roughness: 0.95, side: THREE.DoubleSide });
    }
    const hammock = (x, z, yaw, span = 3.6) => {
      // posts at both ends, a sagging striped canvas between them, fans of cord to an iron ring at each post
      const c = Math.cos(yaw), s = Math.sin(yaw), P = (l, w2 = 0) => [x + l * s + w2 * c, z + l * c - w2 * s];   // l along yaw, w2 across
      const half = span / 2, hook = 1.72;
      for (const e of [-1, 1]) { const [qx, qz] = P(e * half); K.box(qx, 0, qz, 0.07, 1.95, 0.07, yaw, 'd_beam'); K.solid(qx, qz, 0.08, 0.08, yaw, 1.95, 'wood'); box(new THREE.TorusGeometry(0.04, 0.008, 4, 10), M.d_darkMetal, ...[qx, hook, qz], yaw, 1, 1, 1, PI / 2); }
      const g = new THREE.Group(); g.position.set(x, hook, z); g.rotation.y = yaw; K.level.add(g);   // (the whole hammock swings about the line between the hooks)
      const L = span - 1.0, Wd = 0.95, sag = 0.75, geo = new THREE.PlaneGeometry(Wd, L, 8, 24);   // local: x across, z along (plane in xz)
      geo.rotateX(-PI / 2);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) { const ax2 = p.getX(i), al = p.getZ(i), u = al / (L / 2); const cross = (2 * ax2 / Wd) ** 2; const u4 = u * u * u * u; p.setY(i, -0.45 - sag * (1 - u4) * (1 - 0.2 * cross) + 0.16 * cross * (1 - u4)); p.setX(i, ax2 * (0.5 + 0.5 * (1 - u4))); }
      geo.computeVertexNormals();
      const cloth = new THREE.Mesh(geo, M.za_hammock); cloth.castShadow = true; g.add(cloth);
      for (const e of [-1, 1]) for (let k = 0; k < 5; k++) {   // the cords: from the ring to the end of the canvas
        const a = V(0, 0, e * half), b = V((k / 4 - 0.5) * Wd * 0.55, -0.45, e * L / 2), m = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 1, 4), M.d_fabricC);
        m.position.copy(a).add(b).multiplyScalar(0.5); m.scale.y = a.distanceTo(b); m.quaternion.setFromUnitVectors(UP, v1.copy(b).sub(a).normalize()); g.add(m);
      }
      const H = { g, x, z, yaw, hook, y: hook - 0.45 - sag + 0.02, sway: 0, sv: 0 };
      d.hammocks.push(H); return H;
    };
    {
      // your courtyard: find which side the gate path runs (the house's front door, local z = +4), hang it across the open side
      const home = (W.houses || []).find(h => h.name === 'your house');
      if (home) {
        const c = Math.cos(home.yaw), s = Math.sin(home.yaw), L = (lx, lz) => [home.x + lx * c + lz * s, home.z - lx * s + lz * c];
        const front = (W.doors || []).map(D2 => ({ D2, l: (() => { const dx = D2.x - home.x, dz = D2.z - home.z; return [dx * c - dz * s, dx * s + dz * c]; })() })).filter(o => Math.abs(o.l[1] - 4.2) < 0.9 && Math.abs(o.l[0]) < 4);
        const dlx = front.length ? front[0].l[0] + 0.55 * Math.sign(front[0].l[0] || 1) * 0 : -2.2;
        const ss = dlx > 0 ? -1 : 1;   // the stair is on the other side from the door
        for (const off of [1.2, 1.0, 1.4, 0.8]) {
          const lx = ss * off, [x, z] = L(lx, 7.4);
          const [a0, a1] = L(lx - 1.8, 7.4), [b0, b1] = L(lx + 1.8, 7.4);
          if (!solidAt(a0, a1, 0.15) && !solidAt(b0, b1, 0.15) && !solidAt(x, z, 0.5)) { hammock(x, z, Math.atan2(b0 - a0, b1 - a1)); break; }
        }
      }
      // the palm grove: between the pump house and the tank, in the shade
      const pool = d.pool, gx = pool.cx - 1.0, gz = pool.cz + pool.hz + 3.2;
      if (!solidAt(gx, gz, 1.0) && !solidAt(gx - 1.8, gz, 0.2) && !solidAt(gx + 1.8, gz, 0.2)) hammock(gx, gz, PI / 2);
    }

    // ---------------------------------------------------------------- 55 · THE JUKEBOX in Café Oasis (north wall, by the tables)
    {
      const jx = 18.4, jz = -15.98, jy = 0;
      const front = K.ctex(256, 512, (g, w, h) => {
        // a 1940s-style cabinet: walnut, a glass arch over the record changer, the selection strip, a chrome grille
        const wd = g.createLinearGradient(0, 0, w, 0); wd.addColorStop(0, '#4a2412'); wd.addColorStop(0.5, '#7a4022'); wd.addColorStop(1, '#4a2412'); g.fillStyle = wd; g.fillRect(0, 0, w, h);
        for (let i = 0; i < 140; i++) { g.strokeStyle = `rgba(30,12,4,${0.1 + Math.random() * 0.15})`; g.beginPath(); const x0 = Math.random() * w; g.moveTo(x0, 0); g.bezierCurveTo(x0 + 8, h / 3, x0 - 8, h * 2 / 3, x0 + 4, h); g.stroke(); }
        // the arch window: dark glass, the stack of records, the tone arm
        g.fillStyle = '#141018'; g.beginPath(); g.moveTo(40, 190); g.lineTo(40, 110); g.arc(128, 110, 88, PI, 0); g.lineTo(216, 190); g.closePath(); g.fill();
        g.fillStyle = '#0a0a0a'; for (let i = 0; i < 6; i++) { g.beginPath(); g.ellipse(128, 160 - i * 6, 62, 10, 0, 0, PI * 2); g.fill(); g.strokeStyle = '#2a2a2a'; g.stroke(); }
        g.fillStyle = '#c8302a'; g.beginPath(); g.ellipse(128, 130, 16, 3, 0, 0, PI * 2); g.fill();
        g.strokeStyle = '#d8d8d0'; g.lineWidth = 3; g.beginPath(); g.moveTo(196, 100); g.lineTo(158, 128); g.stroke();
        const gl = g.createLinearGradient(40, 40, 200, 190); gl.addColorStop(0, 'rgba(255,255,255,0.22)'); gl.addColorStop(0.4, 'rgba(255,255,255,0.02)'); gl.addColorStop(1, 'rgba(255,255,255,0.08)'); g.fillStyle = gl; g.beginPath(); g.moveTo(40, 190); g.lineTo(40, 110); g.arc(128, 110, 88, PI, 0); g.lineTo(216, 190); g.closePath(); g.fill();
        g.strokeStyle = '#d8c090'; g.lineWidth = 6; g.beginPath(); g.moveTo(40, 192); g.lineTo(40, 110); g.arc(128, 110, 88, PI, 0); g.lineTo(216, 192); g.stroke();
        // the selection strip: two rows of title cards, the push buttons, the coin slot
        g.fillStyle = '#e8dcc0'; g.fillRect(34, 204, 188, 64); g.strokeStyle = '#a08050'; g.lineWidth = 3; g.strokeRect(34, 204, 188, 64);
        g.fillStyle = '#3a2a1a'; g.font = 'bold 9px Georgia';
        const titles = ['A1 PANAMA', 'A2 LA PALOMA', 'B1 CIELITO LINDO', 'B2 MARGIE', 'C1 LA GOLONDRINA', 'C2 VALENCIA', 'D1 DILL PICKLES', 'D2 YUMURI'];
        titles.forEach((t2, i) => { const cx2 = 40 + (i % 2) * 92, cy2 = 212 + Math.floor(i / 2) * 14; g.fillStyle = i % 3 ? '#f4ecd8' : '#f0d8b0'; g.fillRect(cx2, cy2, 86, 11); g.fillStyle = '#3a2a1a'; g.fillText(t2, cx2 + 3, cy2 + 9); });
        for (let i = 0; i < 8; i++) { g.fillStyle = '#e8e4d8'; g.beginPath(); g.arc(46 + i * 23, 284, 7, 0, PI * 2); g.fill(); g.strokeStyle = '#806040'; g.lineWidth = 1.5; g.stroke(); g.fillStyle = '#806040'; g.font = 'bold 8px sans-serif'; g.fillText(String.fromCharCode(65 + (i >> 1)) + (i % 2 + 1), 40 + i * 23, 287); }
        g.fillStyle = '#c0b8a0'; g.fillRect(196, 300, 24, 30); g.fillStyle = '#111'; g.fillRect(206, 304, 4, 20); g.fillStyle = '#806040'; g.font = '8px sans-serif'; g.fillText('5¢', 201, 340);
        // the grille: chrome bars over gold cloth
        g.fillStyle = '#b08a3a'; g.fillRect(44, 352, 168, 140);
        for (let x = 44; x < 212; x += 3) { g.fillStyle = 'rgba(80,50,10,0.25)'; g.fillRect(x, 352, 1, 140); }
        for (let i = 0; i < 9; i++) { const gx2 = 52 + i * 19; const gg = g.createLinearGradient(gx2, 0, gx2 + 9, 0); gg.addColorStop(0, '#8a8a8a'); gg.addColorStop(0.5, '#f4f4f0'); gg.addColorStop(1, '#6a6a6a'); g.fillStyle = gg; g.fillRect(gx2, 352, 9, 140); }
        g.strokeStyle = '#d8c090'; g.lineWidth = 5; g.strokeRect(44, 352, 168, 140);
      }, [1, 1]);
      front.colorSpace = THREE.SRGBColorSpace;
      M.za_jukeFront = K.std({ map: front, roughness: 0.45, metalness: 0.05 }); K.TILE.za_jukeFront = 1;
      M.za_jukeLight = new THREE.MeshStandardMaterial({ color: 0xffb060, emissive: 0xff8a20, emissiveIntensity: 0.6, roughness: 0.2, transparent: true, opacity: 0.9 });
      const g = new THREE.Group(); g.position.set(jx, jy, jz); K.level.add(g);
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.3, 0.6).translate(0, 0.65, 0), [M.d_redWood, M.d_redWood, M.d_redWood, M.d_redWood, M.za_jukeFront, M.d_redWood]); body.castShadow = true; g.add(body);
      // (the front face texture covers the arch too: an arched top piece with the same map, and the glowing tubes round it)
      const top = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.6, 24, 1, false, -PI / 2, PI).rotateZ(PI / 2).rotateY(PI / 2).translate(0, 1.3, 0), M.d_redWood); top.castShadow = true; g.add(top);
      const tube = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.035, 8, 28, PI), M.za_jukeLight); tube.position.set(0, 1.3, 0.31); g.add(tube);
      for (const sx of [-1, 1]) { const p2 = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.18, 0.05), M.za_jukeLight); p2.position.set(sx * 0.41, 0.66, 0.3); g.add(p2); }
      const disc = new THREE.Mesh(new THREE.CircleGeometry(0.43, 24, 0, PI), M.za_jukeFront); disc.position.set(0, 1.3, 0.301); g.add(disc);
      // (the disc uses the top of the front map: squash its UVs onto the arch window part)
      { const uv = disc.geometry.attributes.uv, pos = disc.geometry.attributes.position; for (let i = 0; i < uv.count; i++) { const x = pos.getX(i), y = pos.getY(i); uv.setXY(i, 0.5 + x / 0.9, 1 - (0.43 - y) / 0.43 * (190 / 512) - 0.0); } }
      K.solid(jx, jz, 0.46, 0.31, 0, 1.75, 'wood');
      const L = new THREE.PointLight(0xffa040, 0, 3.2, 1.8); L.position.set(jx, 1.3, jz + 0.6); W.addLight && W.addLight(L);
      d.juke = { g, x: jx, z: jz, L, playing: null, until: 0, song: -1 };
    }
  });

  // ================================================================================================ SIMULATIONS (every frame)
  // (one tick for the whole map: the bell's swing, the pump, the hammocks, the water, the jukebox lights, swimming)
  let tickOn = null;
  function ensureTick() {
    const d = D(); if (!d || tickOn === d) return;
    tickOn = d;
    A.tick(dt => { const dd = D(); if (dd !== d) { if (tickOn === d) tickOn = null; return false; } try { stepAll(d, dt); } catch (e) { console.error('[act] desert tick', e); } return true; });
  }

  // ---- the bell: a compound pendulum on its axle; the clapper a second pendulum that strikes the lip ----
  const BELL_L = 0.9, CLAP_L = 0.55, LIP = 0.3;
  function bellTip(b, out) { const th = b.th; return out.set(b.ax - 0.78, b.ay - Math.sin(th) * 1.0, b.az + Math.cos(th) * 1.0); }
  function stepBell(b, dt) {
    const n = Math.max(1, Math.ceil(dt / (1 / 120))), h = dt / n;
    for (let i = 0; i < n; i++) {
      if (b.queued > 0 && b.w >= -0.15) { b.push = 0.5; b.queued = 0; }
      const f = b.push > 0 ? 3.4 : 0; if (b.push > 0) b.push -= h;
      b.w += (-(9.81 / BELL_L) * Math.sin(b.th) - 0.16 * b.w + f) * h; b.th += b.w * h;
      if (Math.abs(b.th) > 1.15) { b.th = Math.sign(b.th) * 1.15; b.w *= -0.2; }
      b.pw += (-(9.81 / CLAP_L) * Math.sin(b.ph) - 0.6 * (b.pw - b.w)) * h; b.ph += b.pw * h;
      const rel = b.ph - b.th;
      if (Math.abs(rel) > LIP) {
        const imp = Math.abs(b.pw - b.w); b.ph = b.th + Math.sign(rel) * LIP; b.pw = b.w - (b.pw - b.w) * 0.3;
        if (imp > 0.55 && b.t - b.lastHit > 0.3) { b.lastHit = b.t; strike(b, imp); }
      }
    }
    b.t = (b.t || 0) + dt;
    b.piv.rotation.x = b.th; b.clap.rotation.x = b.ph - b.th;
    bellTip(b, v1); b.rope.position.copy(v1); b.rope.scale.y = b.len; b.tuft.scale.y = 1 / b.len; b.tuft.position.y = -1;
  }
  function strike(b, imp) {
    const p = V(b.ax, b.ay - 0.7, b.az), g = clamp(imp / 3.2, 0.35, 1);
    A.sound('act/d_bell', p, { n: 3, gain: g, ref: 18, vary: 0.02 });
    b.hits++;
    // everything that can walk hears it (the whole valley), and comes to the square under the tower
    if (A.G && A.G.phase !== 'calm') { A.noise(p, 90); A.noise(V(-4, 0, 2), 260); }
    else A.noise(p, 40);
    if (!b.rang) {
      b.rang = true; A.toast('The bell rings out over the valley', 'warn', 'bell');
      A.G && (A.G.stats.bell = (A.G.stats.bell || 0) + 1);
      setTimeout(() => { const G = A.G; if (!G || G.state !== 'play') return; A.think(outbreak(G) ? 'Ring it and run the other way, the priest wrote. Everything that can walk is coming.' : G.phase === 'calm' ? 'Father Tomás rings it at noon. Nobody said I couldn\'t ring it early.' : 'Now the whole valley knows exactly where I am.', 4); }, 1400);
    }
  }

  // ---- the hand pump's handle and stream, the well bucket, the water's ripples, the hammocks' swing ----
  function stepAll(d, dt) {
    const G = A.G; if (!G) return;
    if (d.bell) stepBell(d.bell, dt);
    if (d.pump) { const P2 = d.pump; P2.handle.rotation.x = -P2.a; P2.flow = Math.max(0, P2.flow - dt); P2.stream.visible = P2.flow > 0; if (P2.stream.visible) { P2.stream.scale.y = 0.45 + Math.sin(G.t * 31) * 0.02; P2.stream.scale.x = P2.stream.scale.z = 0.8 + Math.min(1, P2.flow) * 0.4; } }
    if (d.pool) { const t = (G.t || 0); d.pool.nTex.offset.set(t * 0.012, t * 0.007); }
    for (const H of d.hammocks) {
      H.sv += (-9.81 / 1.0 * Math.sin(H.sway) - 0.35 * H.sv) * dt; H.sway += H.sv * dt; H.g.rotation.z = H.sway;
      if (H.on && Math.sign(H.sv) !== Math.sign(H.lastSv || 0) && Math.abs(H.sway) > 0.05) A.sound('act/creak', V(H.x, H.hook, H.z), { n: 2, gain: 0.18, rate: 0.7, ref: 1.5 });
      H.lastSv = H.sv;
    }
    if (d.juke) stepJuke(d.juke, dt);
    stepSwim(d, dt);
  }

  // ================================================================================================ 24 · RING THE BELL
  // Take hold of the rope (both hands), pull — the lever drops, the bell swings, the clapper strikes the lip. E again on
  // the up-swing to keep it going. The whole valley hears it: in the outbreak, every dead thing heads for the square.
  A.registerPose('za_rope', {
    enter: 0.35, exit: 0.35,
    apply(S, e, Z) {
      axes(Z.yaw); const k = Z.opt.pullK ? Z.opt.pullK() : 0;
      addTurn(S.B.Spine, lf, (0.06 + 0.22 * k) * e); addTurn(S.B.Spine1, lf, 0.08 * k * e); addTurn(S.B.Neck, lf, -0.2 * k * e);
      for (const N of ['Left', 'Right']) { addTurn(S.B[N + 'UpLeg'], lf, -0.18 * k * e); addTurn(S.B[N + 'Leg'], lf, 0.3 * k * e); }
    },
  });
  A.registerSpot({
    id: 'desert.bell', map: 'desert', radius: 1.6,
    where: W => { ensureTick(); const b = W.actDesert && W.actDesert.bell; if (!b) return []; return [{ x: b.ax - 0.78, z: b.az + 1.0, y: 1.6, yaw: PI, floorY: b.floorY, obj: b.rope }]; },
    label: c => c.posed() ? 'Pull the bell rope' : 'Ring the chapel bell',
    sub: c => outbreak(c.G) ? 'LOUD — every one of them will hear it' : 'the whole valley will hear it',
    use(c) {
      const b = D().bell; if (!b) return;
      let pullT = 0;
      const ropeAt = (s, out) => { bellTip(b, out); out.y = Math.min(out.y - s, b.floorY + 1.95); return true; };
      const pull = () => {
        pullT = 0.55;
        if (b.w >= -0.15) b.push = 0.5; else b.queued = 1;
        c.SND.struggle && Math.random() < 0.3 && c.SND.struggle();
        c.sound('act/creak', c.at, { n: 2, gain: 0.35, rate: 0.55, ref: 2 });
      };
      const h = c.pose('za_rope', {
        at: { x: b.ax - 0.78, z: b.az + 1.0, y: 1.6, yaw: PI, floorY: b.floorY }, back: 0.42,
        pullK: () => clamp(pullT / 0.3, 0, 1) * clamp((b.floorY + 1.95 - (bellTip(b, v4).y - 1.0)) / 0.8, 0.2, 1),
        update(dt2, hh) { pullT = Math.max(0, pullT - dt2); },
        prompt: hh => ({ label: 'Pull the rope again', sub: (c.touch ? 'USE' : 'E') + ' on the up-swing keeps it ringing · move to let go', go: pull }),
        onLeave() { c.hands(0, null); },
      });
      if (!h) return;
      c.later(() => { c.hands(1, out => ropeAt(1.0, out), { inT: 0.25, hold: Infinity, curl: 1 }); c.hands(-1, out => ropeAt(1.25, out), { inT: 0.3, hold: Infinity, curl: 1 }); }, 0.15);
      c.later(pull, 0.45);
    },
  });

  // ================================================================================================ 25a · THE OLD WELL
  // Lower the bucket, haul it up hand over hand. Then — drink it? It's what made the whole village sick.
  A.registerSpot({
    id: 'desert.well', map: 'desert', radius: 1.9,
    where: W => { ensureTick(); const w = W.actDesert && W.actDesert.well; return w ? [{ x: w.x, z: w.z, y: 1.0, yaw: 0, floorY: 0, obj: w.g }] : []; },
    label: c => c.state.full ? 'Drink from the bucket' : 'Draw a bucket from the old well',
    sub: c => c.G.phase === 'calm' ? 'Omar says the fizz is the earth breathing' : 'the bad water — the radio said never the well',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const w = D().well, st = c.state; if (!w || st.busy) return;
      const S = c.S; axes(Math.atan2(w.x - S.pos.x, w.z - S.pos.z));
      const yaw = Math.atan2(w.x - S.pos.x, w.z - S.pos.z), R = 1.55, sx = w.x - fw.x * R, sz = w.z - fw.z * R;
      st.busy = true;
      const ropeY = { v: 1.45 };
      let phase = 'down', t = 0, swap = 0, splash = false;
      const drink = () => {
        if (phase !== 'top') return;
        phase = 'drink';
        c.hands(0, out => (out.set(w.x - fw.x * 0.25, w.g.position.y - 0.12, w.z - fw.z * 0.25), true), { inT: 0.35, hold: 0.6, out: 0.3, curl: 0.4 });
        c.later(() => { c.anim('Consume', { up: true }); c.SND.drink && c.SND.drink(); }, 0.8);
        c.later(() => {
          const G = c.G; G.water = Math.min(100, G.water + 35); G.infection = Math.min(100, (G.infection || 0) + (G.phase === 'calm' ? 6 : 14));
          w.wat.visible = false; st.full = false;
          c.toast('You drank the well water — it fizzes, and tastes of pennies', 'bad', 'water');
          c.think(pick(['Cold. Metallic. Like licking a battery.', 'That was stupid. My teeth ache already.', 'Thirst wins. I hope I don\'t regret it.']), 3.5);
          c.leave();
        }, 2.1);
      };
      c.pose('lean', {
        at: { x: w.x, z: w.z, y: 1.0, yaw, floorY: 0 }, pivot: { x: sx, z: sz }, bend: 0.2,
        update(dt2) {
          t += dt2; const g = w.g;
          if (phase === 'down') { g.position.y = Math.max(0.42, 1.2 - t * 0.9); if (g.position.y <= 0.43 && !splash) { splash = true; c.sound('act/j_splash', V(w.x, 0.3, w.z), { n: 2, gain: 0.5, rate: 1.3, ref: 2 }); w.wat.visible = true; } if (t > 1.3) { phase = 'up'; t = 0; } }
          else if (phase === 'up') {
            g.position.y = Math.min(1.2, 0.42 + t * 0.26);
            swap -= dt2; if (swap <= 0) { swap = 0.55; const side = Math.floor(t / 0.55) % 2 ? 1 : -1; ropeY.v = 1.55; c.hands(side, out => (out.set(w.x - fw.x * 0.06, ropeY.v, w.z - fw.z * 0.06), true), { inT: 0.18, hold: 0.25, out: 0.12, curl: 1 }); c.sound('r/rummage', V(w.x, 1.3, w.z), { n: 4, gain: 0.12, rate: 1.6, ref: 1.5 }); }
            ropeY.v = Math.max(1.05, ropeY.v - dt2 * 0.9);
            if (g.position.y >= 1.2) { phase = 'top'; st.full = true; c.hands(0, out => (out.set(w.x - fw.x * 0.1, 1.25, w.z - fw.z * 0.1), true), { inT: 0.3, hold: Infinity, curl: 0.9 }); c.later(() => { if (st.full && phase === 'top') c.think(c.G.phase === 'calm' ? 'Cold, clear… and it fizzes. Omar drinks it every morning.' : 'Clear water. The water that turned them.', 3); }, 0.4); }
          }
          w.rope.position.set(w.x, 2.5, w.z); w.rope.scale.y = Math.max(0.05, 2.5 - (g.position.y + 0.02));
        },
        prompt: () => phase === 'top' ? { label: 'Drink the well water', sub: 'it fizzes and tastes of pennies — it made them sick', go: drink } : phase === 'drink' ? { label: 'Drinking…', sub: '', go: () => { } } : { label: 'Let go', sub: 'drawing the bucket…', go: () => c.leave() },
        onLeave() { c.hands(0, null); st.busy = false; if (st.full) { c.later(() => { w.wat.visible = false; st.full = false; c.sound('act/d_pour', V(w.x, 0.9, w.z), { gain: 0.35, ref: 2 }); }, 0.3); } w.g.position.y = 1.2; w.rope.scale.y = 1.28; },
      });
    },
  });

  // ================================================================================================ 25b · THE HAND PUMP (clean water)
  // Both hands on the lever: a few strokes and it coughs, then gushes. Cup your hands under the spout and drink your
  // fill; every empty bottle you carry comes out full.
  A.registerPose('za_pump', {
    enter: 0.4, exit: 0.4,
    apply(S, e, Z) { axes(Z.yaw); const k = Z.opt.bendK ? Z.opt.bendK() : 0; addTurn(S.B.Spine, lf, (0.12 + 0.3 * k) * e); addTurn(S.B.Spine1, lf, 0.12 * k * e); addTurn(S.B.Neck, lf, -0.15 * k * e); for (const N of ['Left', 'Right']) { addTurn(S.B[N + 'UpLeg'], lf, -0.15 * k * e); addTurn(S.B[N + 'Leg'], lf, 0.28 * k * e); } },
  });
  A.registerSpot({
    id: 'desert.pump', map: 'desert', radius: 1.5,
    where: W => { const p = W.actDesert && W.actDesert.pump; return p ? [{ x: p.x, z: p.z + 0.35, y: 1.1, yaw: PI, floorY: 0, obj: p.handle }] : []; },
    label: c => (c.G.inv.bottle || 0) > 0 ? `Pump water — fill ${c.G.inv.bottle} bottle${c.G.inv.bottle > 1 ? 's' : ''}` : 'Pump water and drink',
    sub: 'the deep borehole — cold and clean',
    canUse: (G, P, c) => c.state.busy ? false : true,
    use(c) {
      const p = D().pump, st = c.state; if (!p) return;
      st.busy = true;
      let t = 0, strokes = 0, phase = 'pump', bend = 0, sub = 0, filled = 0, drank = false, loop = null;
      const tipAt = out => { const a = p.a; return out.set(p.x - 0.02, 1.15 + Math.sin(-a) * -0.6 * 0 - Math.sin(a) * 0.6, p.z + 0.09 + Math.cos(a) * 0.6); };
      const h = c.pose('za_pump', {
        at: { x: p.x, z: p.z + 0.35, y: 1.1, yaw: PI, floorY: 0 }, pivot: { x: p.x - 0.05, z: p.z + 1.12 },
        bendK: () => bend,
        update(dt2) {
          t += dt2; const G = c.G;
          if (phase === 'pump') {
            // one stroke = 0.75 s: up, then down (the water comes on the down-stroke)
            const u = (t % 0.75) / 0.75; p.a = -0.35 + 0.75 * (u < 0.45 ? 1 - u / 0.45 : (u - 0.45) / 0.55) * 1; bend = u < 0.45 ? 0.2 : 0.2 + 0.8 * Math.sin((u - 0.45) / 0.55 * PI);
            if (Math.floor(t / 0.75) > strokes) { strokes++; c.sound('act/d_pump', V(p.x, 1.1, p.z), { n: 3, gain: 0.7, ref: 2 }); if (strokes >= 2) { p.flow = 2.2; if (!loop) loop = c.sound('act/d_pour', V(p.x + 0.4, 0.6, p.z), { gain: 0.6, ref: 2, loop: true }); } }
            if (strokes >= 4) { phase = 'cup'; t = 0; c.hands(0, null); }
          } else if (phase === 'cup' || phase === 'fill') {
            p.flow = Math.max(p.flow, 0.6); bend = Math.min(1, bend + dt2 * 3);
            // the pump keeps running from the head of water for a few seconds; stroke again now and then
            if (t > 0 && Math.floor(t / 2.4) > sub) { sub++; p.a = 0.2; c.sound('act/d_pump', V(p.x, 1.1, p.z), { n: 3, gain: 0.5, ref: 2 }); }
            p.a = Math.max(-0.35, p.a - dt2 * 0.8);
            const bottles = G.inv.bottle || 0;
            if (phase === 'cup') {
              if (t < 0.1) c.hands(0, out => (out.set(p.spout.x + 0.02, 0.58, p.spout.z), true), { inT: 0.35, hold: 1.0, out: 0.3, curl: 0.35 });
              if (t > 1.25 && t < 1.3 + dt2) { c.anim('Consume', { up: true }); c.SND.drink && c.SND.drink(); }
              if (t > 2.3) { G.water = Math.min(100, G.water + 30); drank = true; t = 0; if (G.water >= 99.5) phase = bottles > 0 ? 'fill' : 'done'; }
            } else {
              if (t < 0.1) c.hands(-1, out => (out.set(p.spout.x + 0.03, 0.5, p.spout.z), true), { inT: 0.3, hold: 0.9, out: 0.3, curl: 1 });
              if (t > 1.3) { G.inv.bottle = Math.max(0, (G.inv.bottle || 0) - 1); c.addItem('water', 1); filled++; c.SND.pickup && c.SND.pickup(); t = 0; if (!(G.inv.bottle > 0)) phase = 'done'; }
            }
          } else if (phase === 'done') { phase = 'over'; c.later(() => c.leave(), 0.3); }
        },
        prompt: () => ({ label: phase === 'pump' ? 'Pumping…' : phase === 'fill' ? 'Filling bottles…' : 'Drinking…', sub: 'move to stop', go: () => c.leave() }),
        onLeave() {
          st.busy = false; c.hands(0, null); if (loop) loop.stop(0.6); p.flow = Math.min(p.flow, 0.8); p.a = -0.35;
          if (filled) c.toast(`Filled ${filled} bottle${filled > 1 ? 's' : ''} with clean water`, 'good', 'water');
          if (drank) c.think(pick(['Cold. Clean. The best thing I\'ve ever tasted.', 'Real water. From deep down, where the mine never got to.', 'Oh, that\'s good. That\'s so good.']), 3);
        },
      });
      if (!h) { st.busy = false; return; }
      c.later(() => c.hands(0, out => tipAt(out), { inT: 0.3, hold: Infinity, curl: 1 }), 0.1);
      c.noise(c.at, 5);
    },
  });

  // ================================================================================================ 26 · HAGGLING AT THE MARKET
  // The stall keepers are out in the morning (before it all goes wrong). Make an offer; they counter; walk away and they
  // might call you back. Real voices (no, ok, laughs) from the stall. Pay in zLux, carry it home.
  const STALL = {
    'Fruit stall': { item: 'apple', n: 3, what: 'Apples, three', base: 6, who: 'the fruit seller', fem: false, lines: ['"Sweet as honey. Picked this morning."', '"From my cousin\'s trees by the wadi."'] },
    'Melon cart': { item: 'juice', n: 2, what: 'Melon juice, two cups', base: 7, who: 'the melon man', fem: false, lines: ['"Cold melon juice! In this heat? A bargain."'] },
    'Spice stall': { item: 'bread', n: 2, what: 'Spiced flatbread, two', base: 8, who: 'Amira', fem: true, lines: ['"Za\'atar on the bread. Still warm."', '"Third week of no rain. Buy something, habibi."'] },
    'Date seller\'s baskets': { item: 'dates', n: 2, what: 'Dates, two bags', base: 9, who: 'the date seller', fem: true, lines: ['"Medjool. The best in the valley."'] },
    'Potter\'s stall': { item: 'bottle', n: 2, what: 'Two stoneware water jugs', base: 7, who: 'the potter', fem: false, lines: ['"Keeps water cold all day. Clay breathes."'] },
    'Cloth merchant\'s chest': { item: 'bandage', n: 2, what: 'Clean cotton, two rolls', base: 10, who: 'the cloth merchant', fem: true, lines: ['"Egyptian cotton. Well — nearly."'] },
    'Water seller\'s crates': { item: 'water', n: 2, what: 'Bottled water, two', base: 14, who: 'the water seller', fem: false, lines: ['"Bottled. From the city. Not from the well."', '"Price went up. Everybody wants bottled now."'] },
  };
  A.registerSpot({
    id: 'desert.haggle', map: 'desert', radius: 2.1,
    where: W => (W.containers || []).filter(c => STALL[c.label] && Math.abs(c.x + 4) < 26 && Math.abs(c.z + 5) < 14).map(c => {
      axes(c.yaw || 0); const x = c.x + lf.x * -1.2 + fw.x * -0.05, z = c.z + lf.z * -1.2 + fw.z * -0.05;   // the left end of the counter
      return { x, z, y: 0.95, yaw: (c.yaw || 0) + PI, floorY: 0, c: null, rec: { stall: c, def: STALL[c.label] } };
    }),
    label: c => 'Haggle with ' + c.rec.def.who,
    sub: c => (c.state.sold || 0) >= 2 ? 'sold out for today' : c.rec.def.what + ' · ' + (c.G.inv.zlux || 0) + ' zLux on you',
    canUse: (G, P, c) => G.phase !== 'calm' ? false : (c.state.sold || 0) >= 2 ? '"Sold out! Come back tomorrow."' : (c.state.angry || 0) > G.t ? '"No. I said no. Go away."' : true,
    use(c) { haggle(c); },
  });
  function haggle(c) {
    const st = c.state, def = c.rec.def, stall = c.rec.stall, G = c.G;
    const seller = V(stall.x - Math.sin(stall.yaw || 0) * 0.9, 1.5, stall.z - Math.cos(stall.yaw || 0) * 0.9);   // behind the counter
    const ask0 = Math.round(def.base * (1.5 + Math.random() * 0.5)), floor = Math.max(1, Math.round(def.base * (0.7 + Math.random() * 0.2)));
    let ask = ask0, offer = Math.max(1, Math.round(ask0 * 0.5)), patience = 3, lastOffer = 0, called = false, said = pick(def.lines);
    c.face(stall.x, stall.z);
    c.pose('stand', { at: { x: c.spot.x, z: c.spot.z, y: 0.95, yaw: Math.atan2(stall.x - c.S.pos.x, stall.z - c.S.pos.z), floorY: 0 }, pivot: { x: c.S.pos.x, z: c.S.pos.z } });
    say('hello', seller, def.fem);
    c.minigame(host => {
      host.title('Haggle — ' + def.who.replace(/^the /, '').replace(/^./, s => s.toUpperCase()));
      host.el.innerHTML = `<div class="zaHag"><div class="zhItem"><b>${def.what}</b><span class="zhSay"></span></div>
        <div class="zhNums"><div><small>THEY ASK</small><b class="zhAsk"></b></div><div><small>YOUR OFFER</small><b class="zhOff"></b></div><div><small>YOU HAVE</small><b class="zhHave"></b></div></div>
        <div class="zhPat"><small>PATIENCE</small><span class="zhBar"><i></i></span></div><div class="zhRows"><div class="zhRow zhR1"></div><div class="zhRow zhR2"></div></div></div>`;
      const $ = s => host.el.querySelector(s), r1 = $('.zhR1'), r2 = $('.zhR2');
      const zl = n => `<b class="z">Z</b> ${n}`;
      const draw = () => {
        $('.zhAsk').innerHTML = zl(ask); $('.zhOff').innerHTML = zl(offer); $('.zhHave').innerHTML = zl(G.inv.zlux || 0);
        $('.zhSay').textContent = said; $('.zhPat i').style.width = (patience / 3 * 100) + '%'; $('.zhPat i').style.background = patience > 1 ? '#8fe08a' : '#e0a040';
        bPay.innerHTML = 'Pay ' + zl(ask); bPay.disabled = (G.inv.zlux || 0) < ask; bOffer.disabled = offer >= ask;
      };
      const deal = price => {
        if ((G.inv.zlux || 0) < price) { said = '"You don\'t have it. Come back with money."'; draw(); return; }
        G.inv.zlux -= price; c.addItem(def.item, def.n); st.sold = (st.sold || 0) + 1;
        say(Math.random() < 0.5 ? 'thanks' : 'ok', seller, def.fem);
        host.close({ price, saved: ask0 - price });
      };
      const make = () => {
        lastOffer = offer;
        if (offer >= ask) return deal(ask);
        if (offer >= floor) {
          if (offer >= (ask + floor) / 2 || patience <= 1 || Math.random() < 0.45) { said = pick(['"Fine, fine. You\'re robbing me."', '"Okay. For you, okay."', '"Deal. Don\'t tell my wife."']); draw(); return setTimeout(() => deal(offer), 650); }
          ask = Math.max(offer + 1, Math.round((ask + offer) / 2)); said = `"${ask}. Meet me in the middle."`; say('no', seller, def.fem);
        } else {
          const insult = offer < floor * 0.6; patience -= insult ? 2 : 1;
          if (patience <= 0) { said = '"Enough! Go buy from somebody else."'; say('no', seller, def.fem); st.angry = G.t + 60; draw(); return setTimeout(() => host.close(null), 1200); }
          ask = Math.max(floor + 1, Math.round(ask - (ask - offer) * 0.2)); said = insult ? pick([`"${offer}?! Ha! ${ask}, and that's a gift."`, `"You want me to starve? ${ask}."`]) : `"No, no. ${ask}. Final."`;
          say(insult ? 'laugh' : 'no', seller, def.fem);
        }
        offer = Math.min(offer, ask - 1); draw();
      };
      const walk = () => {
        if (!called && lastOffer >= floor * 0.75 && patience > 0 && Math.random() < 0.7) { called = true; ask = Math.max(floor, Math.round((ask + lastOffer) / 2)); offer = Math.min(offer, ask); said = `"Hey! Hey — wait. ${ask}. My last price."`; say('hey', seller, def.fem); draw(); return; }
        host.close(null);
      };
      const bm = host.button('−', () => { offer = Math.max(1, offer - 1); draw(); }), bp = host.button('+', () => { offer = Math.min(ask, offer + 1); draw(); });
      const bOffer = host.button('Offer', make), bPay = host.button('Pay', () => deal(ask)), bWalk = host.button('Walk away', walk);
      r1.append(bm, bOffer, bp); r2.append(bPay, bWalk);
      host.foot(c.touch ? 'Tap − / + to change your offer' : '← → change your offer · Enter offers · P pays · Esc leaves');
      host.onKey((code, down) => { if (!down) return; if (code === 'ArrowLeft' || code === 'KeyA') { offer = Math.max(1, offer - 1); draw(); } else if (code === 'ArrowRight' || code === 'KeyD') { offer = Math.min(ask, offer + 1); draw(); } else if (code === 'Enter' || code === 'Space') make(); else if (code === 'KeyP') deal(ask); });
      draw();
    }, { title: 'Haggle' }).then(r => {
      if (r) {
        c.hands(1, { x: stall.x, y: 0.95, z: stall.z }, { inT: 0.35, hold: 0.3, out: 0.4, curl: 0.8 });
        c.later(() => { c.SND.pickup && c.SND.pickup(); c.toast(`Bought ${def.what.toLowerCase()} for ${r.price} zLux` + (r.saved > 0 ? ` (saved ${r.saved})` : ''), 'good', 'coin'); if (r.saved >= Math.ceil(ask0 * 0.4)) c.later(() => c.think('Ha. Grandpa would be proud of that one.', 2.5), 0.8); c.leave(); }, 0.6);
      } else c.later(() => c.leave(), 0.2);
    });
  }

  // ================================================================================================ 27 · HAMMOCKS
  A.registerPose('za_hammock', {
    enter: 1.2, exit: 0.8,
    pivot(Z) { return { x: Z.at.x, z: Z.at.z }; },
    start(Z) { const S = Z.S; S.B.Hips.getWorldPosition(v1); Z.hip0 = { x: v1.x - S.pos.x, y: v1.y - (S.gy || 0), z: v1.z - S.pos.z }; },
    apply(S, e, Z) {
      const h = Z.at.yaw; axes(h);
      const H = Z.opt.ham, sw = H ? H.sway : 0, arm = H ? H.hook - (Z.at.floorY + Z.at.y) : 1;
      const tilt = -PI / 2 * ease(e * 1.15) * 0.92, bodyYaw = Z.yaw0 + wrap(h + PI - Z.yaw0) * ease(Math.min(1, e * 2));
      const hy0 = H ? H.yaw : h; v3.set(Math.sin(hy0), 0, Math.cos(hy0)); v4.set(Math.cos(hy0), 0, -Math.sin(hy0));   // the hammock's own axis, and its side
      q1.setFromEuler(eT.set(tilt, bodyYaw, 0, 'YXZ')); q2.setFromAxisAngle(v3, sw * e); S.pivot.quaternion.copy(q2.multiply(q1));
      // the hips into the deepest part of the sag, swung out with the hammock (a pendulum from the hooks)
      const sx = -v4.x * Math.sin(sw) * arm, sz = -v4.z * Math.sin(sw) * arm, sy = (1 - Math.cos(sw)) * arm;
      const hx = lerp(Z.sx + Z.hip0.x, Z.at.x + fw.x * 0.1 - sx, e), hz = lerp(Z.sz + Z.hip0.z, Z.at.z + fw.z * 0.1 - sz, e), hy = lerp(Z.at.floorY + Z.hip0.y, Z.at.floorY + Z.at.y + 0.25 + sy, e);
      v1.set(0, Z.hip0.y, 0).applyQuaternion(S.pivot.quaternion);
      S.pivot.position.set(hx - v1.x, hy - v1.y, hz - v1.z); S.pivot.updateMatrixWorld(true);
      // a banana curve: head and knees up
      v2.set(Math.cos(bodyYaw), 0, -Math.sin(bodyYaw)); addTurn(S.B.Neck, v2, 0.35 * e); addTurn(S.B.Spine, v2, 0.12 * e);
      for (const N of ['Left', 'Right']) { addTurn(S.B[N + 'UpLeg'], v2, -0.4 * e); addTurn(S.B[N + 'Leg'], v2, 0.6 * e); }
    },
  });
  A.registerSpot({
    id: 'desert.hammock', map: 'desert', radius: 1.6,
    where: W => (W.actDesert ? W.actDesert.hammocks : []).map(H => ({ x: H.x, z: H.z, y: H.y - 0.05, yaw: H.yaw, floorY: 0, obj: H.g, rec: { H } })),
    label: c => 'Lie in the hammock',
    sub: c => outbreak(c.G) ? 'rest your legs — keep an ear open' : 'swing in the shade',
    use(c) {
      const H = c.rec.H, S = c.S; let t = 0, given = false;
      // lie with your head toward the end you're nearer to the middle of… the end away from you
      const along = (S.pos.x - H.x) * Math.sin(H.yaw) + (S.pos.z - H.z) * Math.cos(H.yaw), head = along > 0 ? H.yaw + PI : H.yaw;
      H.on = true; H.sv += 0.25;
      c.sound('r/bodyfall_3', c.at, { gain: 0.15, rate: 1.4, ref: 1.5, delay: 0.7 });
      c.pose('za_hammock', {
        ham: H, at: { x: H.x, z: H.z, y: H.y - 0.02, yaw: head, floorY: 0 }, stand: { x: S.pos.x, z: S.pos.z },
        update(dt2, hh) {
          t += dt2; const G = c.G;
          if (hh.phase === 'on') { G.stam = Math.min(100, (G.stam || 0) + dt2 * 14); const P2 = c.P; if (P2 && P2.alive && G.bleed <= 0) P2.hp = Math.min(P2.maxHp || 100, P2.hp + dt2 * 0.25); }
          if (t > 10 && !given) { given = true; c.buff('rested', 120, { label: 'Rested', icon: '🌴', stamina: 3, noWinded: true }); c.toast('Rested — stamina comes back faster for a while', 'good'); }
          if (Math.abs(H.sway) < 0.03 && Math.abs(H.sv) < 0.05 && t > 3 && Math.random() < dt2 * 0.25) H.sv += 0.12;   // a lazy foot on the ground now and then
        },
        prompt: () => ({ label: 'Swing the hammock', sub: c.touch ? 'or move the stick to get up' : 'or W A S D to get up', go: () => { H.sv += Math.sign(H.sv || 1) * 0.55; c.sound('act/creak', V(H.x, H.hook, H.z), { n: 2, gain: 0.3, rate: 0.75, ref: 1.5 }); } }),
        onLeave() { H.on = false; c.sound('act/creak', V(H.x, H.hook, H.z), { n: 2, gain: 0.25, rate: 0.8, ref: 1.5 }); },
      });
      c.noise(c.at, 1.5);
    },
  });

  // ================================================================================================ 55 · THE JUKEBOX (Café Oasis)
  const SONGS = [
    { f: 'act/d_juke_0', t: 'Panama', a: 'New Orleans Rhythm Kings · 1922' },
    { f: 'act/d_juke_1', t: 'Cielito lindo', a: 'Trío González · 1919' },
    { f: 'act/d_juke_2', t: 'La golondrina', a: 'Prince\'s Dance Orchestra · 1922' },
    { f: 'act/d_juke_3', t: 'Dill Pickles Rag', a: 'Guido Deiro, accordion · 1911' },
  ];
  const SONG_LEN = [90, 90, 90, 90];   // (trimmed to ~1½ minutes each, faded)
  function stepJuke(J, dt) {
    const G = A.G, on = J.playing && G.t < J.until;
    if (J.playing && !on) { J.playing = null; J.song = -1; }
    const m = A.world && A.world.kit && A.world.kit.MAT.za_jukeLight; if (!m) return;
    const t = G.t || 0;
    if (on) { const hue = (t * 0.08) % 1; m.emissive.setHSL(hue, 0.9, 0.5); m.emissiveIntensity = 1.4 + Math.sin(t * 6) * 0.3; J.L.color.setHSL(hue, 0.8, 0.6); J.L.intensity = 2.2;
      if ((J.noiseT = (J.noiseT || 0) - dt) <= 0) { J.noiseT = 3; A.noise(V(J.x, 1, J.z), outbreak(G) ? 16 : 8); } }
    else { m.emissive.setRGB(1, 0.55, 0.15); m.emissiveIntensity = 0.5 + (A.world.powerOn === 0 ? -0.45 : 0); J.L.intensity = 0; }
  }
  function playSong(c, J, k) {
    if (J.playing) J.playing.stop(0.5);
    J.song = k; J.until = c.G.t + SONG_LEN[k];
    J.playing = c.sound(SONGS[k].f, V(J.x, 1.1, J.z + 0.3), { gain: 0.75, ref: 3.5, vary: 0 });
    if (outbreak(c.G)) c.later(() => c.think('Music. They\'ll come to it — and I\'ll be somewhere else.', 3), 1.5);
  }
  A.registerSpot({
    id: 'desert.jukebox', map: 'desert', radius: 1.5,
    where: W => { const J = W.actDesert && W.actDesert.juke; return J ? [{ x: J.x, z: J.z + 0.42, y: 1.15, yaw: PI, floorY: 0, obj: J.g }] : []; },
    label: c => { const J = D().juke; return J.playing ? 'The jukebox — ' + SONGS[J.song].t : 'Play the jukebox'; },
    sub: c => outbreak(c.G) ? 'loud music draws them in — a distraction?' : '1 zLux a song',
    canUse: (G, P, c) => c.world.powerOn === 0 ? 'Dead. No power.' : true,
    use(c) {
      const J = D().juke; if (!J) return;
      c.face(J.x, J.z);
      c.pose('stand', { at: { x: J.x, z: J.z + 0.42, y: 1.15, yaw: PI, floorY: 0 }, pivot: { x: J.x, z: J.z + 0.92 } });
      c.minigame(host => {
        host.title('Café Oasis jukebox');
        const broke = (c.G.inv.zlux || 0) < 1;
        host.el.innerHTML = `<div class="zaJuke"><div class="zjHd">${broke ? 'No coins. The old trick, then?' : 'Pick a record · 1 zLux'}</div><div class="zjList"></div><div class="zjRow"></div></div>`;
        const list = host.el.querySelector('.zjList'), row = host.el.querySelector('.zjRow');
        SONGS.forEach((s, k) => { const b = host.button(`<span class="zjK">${String.fromCharCode(65 + k)}1</span><span class="zjT">${s.t}<em>${s.a}</em></span>`, () => host.close({ k })); b.classList.add('zjSong'); if (broke) b.disabled = true; if (J.song === k) b.classList.add('on'); list.append(b); });
        if (broke) row.append(host.button('Thump it', () => host.close({ thump: true })));
        if (J.playing) row.append(host.button('Stop the music', () => host.close({ stop: true })));
        host.foot(c.touch ? 'Tap a record' : 'Press A–D to choose · Esc to leave');
        host.onKey((code, down) => { if (!down || broke) return; const k = { KeyA: 0, KeyB: 1, KeyC: 2, KeyD: 3, Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3 }[code]; if (k != null) host.close({ k }); });
      }, { title: 'Jukebox' }).then(r => {
        if (!r) { c.later(() => c.leave(), 0.15); return; }
        const slot = { x: J.x + 0.28, y: 0.95, z: J.z + 0.31 }, btn = { x: J.x - 0.1, y: 0.86, z: J.z + 0.31 };
        if (r.stop) { c.hands(1, btn, { inT: 0.3, hold: 0.2, out: 0.3, curl: 0.4 }); c.later(() => { if (J.playing) J.playing.stop(0.4); J.playing = null; J.song = -1; c.SND.mech && c.SND.mech('switch', V(btn.x, btn.y, btn.z)); c.leave(); }, 0.35); return; }
        if (r.thump) {
          c.anim('Punch_Jab', { up: true });
          c.later(() => { c.sound('r/hit_heavy', V(J.x, 1, J.z), { n: 10, gain: 0.5, ref: 2 }); c.noise(V(J.x, 1, J.z), 6); if (Math.random() < 0.55) { playSong(c, J, Math.floor(Math.random() * SONGS.length)); c.toast('Thump! It clunks, whirrs… and plays', 'good'); } else c.think('Nothing. Maybe the other side.', 2); c.later(() => c.leave(), 0.6); }, 0.3);
          return;
        }
        c.G.inv.zlux = Math.max(0, (c.G.inv.zlux || 0) - 1);
        c.hands(1, slot, { inT: 0.3, hold: 0.25, out: 0.3, curl: 0.5 });
        c.later(() => { c.SND.mech && c.SND.mech('spoon', V(slot.x, slot.y, slot.z)); c.hands(1, btn, { inT: 0.25, hold: 0.2, out: 0.35, curl: 0.4 }); }, 0.45);
        c.later(() => { c.SND.mech && c.SND.mech('switch', V(btn.x, btn.y, btn.z)); playSong(c, J, r.k); c.toast(`♪ ${SONGS[r.k].t} — ${SONGS[r.k].a}`, 'grey'); }, 0.9);
        c.later(() => c.leave(), 1.4);
      });
    },
    reset(I) { const J = D() && D().juke; if (J && J.playing) { J.playing.stop(0.3); J.playing = null; J.song = -1; } },
  });

  // ================================================================================================ 59 · SWIMMING (the grove's tank)
  // Hop the wall (Space) or climb in. In the water your real body goes prone and swims a front crawl — arms over and
  // under, a flutter kick — or treads water with sculling hands when you stop. Slower than running, and quiet-ish.
  let SW = { w: 0, mv: 0, ph: 0, strokeN: 0, idleT: 0, in: false };
  const isIn = (d, x, z, gy) => { const p = d.pool; return p && Math.abs(x - p.cx) < p.ihx - 0.05 && Math.abs(z - p.cz) < p.ihz - 0.05 && (gy || 0) < 0.6; };
  function stepSwim(d, dt) {
    const G = A.G, P2 = A.P; if (!P2 || !d.pool) return;
    const S = P2.s, pool = d.pool, inside = P2.alive && isIn(d, S.pos.x, S.pos.z, S.gy) && !G.vault && G.state !== 'title';
    if (inside && !SW.in) { SW.in = true; A.sound('act/j_splash', V(S.pos.x, pool.WY, S.pos.z), { n: 2, gain: 0.75, ref: 3 }); A.noise(V(S.pos.x, 0, S.pos.z), 8); if (!G.swamOnce) { G.swamOnce = true; setTimeout(() => A.think && A.think(outbreak(G) ? 'Cold! Oh, that\'s good. Keep an eye on the walls.' : 'Cold! Best thing in this whole village.', 3), 600); } }
    if (!inside && SW.in) { SW.in = false; }
    SW.w = clamp(SW.w + (inside ? dt / 0.45 : -dt / 0.3), 0, 1);
    pool.ripple.visible = SW.w > 0.02;
    if (SW.w <= 0) return;
    if (inside) A.buff('swim', 0.4, { label: 'Swimming', icon: '🏊', speed: 0.62 });
    const moving = inside && (S.speed || 0) > 0.35;
    SW.mv = clamp(SW.mv + (moving ? dt / 0.4 : -dt / 0.5), 0, 1);
    const w = ease(SW.w), mv = ease(SW.mv);
    SW.ph = (SW.ph + dt * (moving ? 0.75 : 0.45)) % 1;
    // ripples
    pool.ripple.position.set(S.pos.x, pool.WY + 0.012, S.pos.z); const rs = 0.9 + mv * 0.6 + Math.sin(G.t * 3) * 0.08; pool.ripple.scale.set(rs * (1 + mv * 0.5), 1, rs);
    pool.ripple.rotation.y = S.yaw; pool.ripple.material.opacity = 0.45 * w;
    // stroke sounds: a splash per arm when swimming, a soft lap now and then when treading water
    const sN = Math.floor(SW.ph * 2);
    if (moving && sN !== SW.strokeN) { SW.strokeN = sN; A.sound('act/j_stroke', V(S.pos.x, pool.WY, S.pos.z), { n: 3, gain: 0.45, ref: 2.5 }); A.noise(V(S.pos.x, 0, S.pos.z), 5); }
    if (!moving && (SW.idleT -= dt) <= 0) { SW.idleT = 2 + Math.random() * 2; A.sound('act/j_stroke', V(S.pos.x, pool.WY, S.pos.z), { n: 3, gain: 0.15, rate: 0.85, ref: 2 }); }
    // ---- the body ----
    const B = S.B, Hp = B.Hips; if (!Hp) return;
    S.pivot.updateMatrixWorld(true);
    axes(S.yaw);
    const tilt = lerp(0.32, 1.38, mv) * w;
    addTurn(Hp, lf, tilt);
    const hipY = lerp(0.3, 0.6, mv), back = lerp(0.05, 0.25, mv);
    Hp.getWorldPosition(v1); v2.set(S.pos.x - fw.x * back, pool.WY - 0.82 + hipY + (S.gy || 0) * 0, S.pos.z - fw.z * back);
    v2.y = hipY + Math.sin(G.t * 2.2) * 0.02; v3.lerpVectors(v1, v2, w);
    Hp.parent.updateWorldMatrix(true, false); Hp.parent.worldToLocal(v3); Hp.position.copy(v3);
    S.pivot.updateMatrixWorld(true);
    addTurn(B.Neck, lf, -0.75 * mv * w); addTurn(B.Head, lf, -0.25 * mv * w);
    // the legs: a flutter kick (swimming) or a slow bicycle (treading water)
    for (const sd of [1, -1]) { const N = sd > 0 ? 'Right' : 'Left', ph = G.t * (moving ? 9 : 3.2) + (sd > 0 ? 0 : PI); addTurn(B[N + 'UpLeg'], lf, (moving ? 0.22 : 0.35) * Math.sin(ph) * w); addTurn(B[N + 'Leg'], lf, -(moving ? 0.15 : 0.4) * (0.5 + 0.5 * Math.sin(ph + 0.8)) * w); }
    // the arms: front crawl (pull under, recover over) / sculling at the surface
    Hp.getWorldPosition(v4);
    for (const sd of [1, -1]) {
      const u = (SW.ph + (sd > 0 ? 0 : 0.5)) % 1;
      let along, y, lat;
      if (u < 0.55) { const k = u / 0.55; along = lerp(1.15, -0.05, k); y = v4.y + 0.1 - 0.3 * Math.sin(PI * k); lat = 0.16; }
      else { const k = (u - 0.55) / 0.45; along = lerp(-0.05, 1.15, k); y = v4.y + 0.32 + 0.2 * Math.sin(PI * k); lat = 0.3; }
      const ang = G.t * 4 + (sd > 0 ? 0 : PI), sAl = 0.35 + Math.cos(ang) * 0.1, sY = pool.WY - 0.08, sLat = 0.38 + Math.sin(ang) * 0.09;
      along = lerp(sAl, along, mv); y = lerp(sY, y, mv); lat = lerp(sLat, lat, mv);
      v2.copy(v4).addScaledVector(fw, along).addScaledVector(lf, -sd * lat); v2.y = y;
      v3.copy(fw).addScaledVector(UP, u < 0.55 ? -0.6 * mv : 0).normalize();
      S.reach(sd, { p: v2, f: v3, s: v1.copy(lf).multiplyScalar(-sd), curl: 0.15, blend: true }, w * 0.95);
    }
  }
  // climbing in and out over the wall (the same hop as Space, aimed for you)
  function hopOver(c, x1, z1, top) {
    const G = c.G, S = c.S, J = S.jump; if (G.vault) return;
    const hT = clamp(top - (S.gy || 0) + 0.25, 0.45, 0.95);
    J.st = 'air'; J.t = 0; J.y = Math.max(0, J.y || 0); J.vy0 = J.vy = Math.sqrt(2 * 9.81 * hT); J.runAt = 0.6; J.fall = false; J.clipL = 0;
    const dur = 2 * J.vy0 / 9.81 * 0.95, hx = lerp(S.pos.x, x1, 0.42), hz = lerp(S.pos.z, z1, 0.42);
    S.yaw = S.aimYaw = S.moveA = Math.atan2(x1 - S.pos.x, z1 - S.pos.z);
    G.vault = { x0: S.pos.x, z0: S.pos.z, x1, z1, t: 0, dur };
    c.hands(0, { x: hx, y: top + 0.03, z: hz }, { inT: 0.12, hold: dur * 0.3, out: 0.25, curl: 1 });
    G.stam = Math.max(0, G.stam - 6); c.SND.land && c.SND.land(1.5, true);
  }
  const wallSpots = (W, inside) => {
    const p = W.actDesert && W.actDesert.pool; if (!p) return [];
    const L = [[p.cx + 1.4, p.cz - p.hz, 0, -1], [p.cx + 1.4, p.cz + p.hz, 0, 1], [p.cx + p.hx, p.cz - 0.9, 1, 0]];
    return L.map(([x, z, nx, nz]) => { const o = inside ? -0.55 : 0.55; return { x: x + nx * o, z: z + nz * o, y: 0.95, yaw: Math.atan2(-nx * (inside ? -1 : 1), -nz * (inside ? -1 : 1)), floorY: 0, rec: { nx, nz, wx: x, wz: z } }; });
  };
  A.registerSpot({
    id: 'desert.swimIn', map: 'desert', radius: 1.3, los: false,
    where: W => { ensureTick(); return wallSpots(W, false); },
    label: 'Climb into the water', sub: 'a stone irrigation tank, cool and deep',
    canUse: (G, P) => !isIn(D(), P.s.pos.x, P.s.pos.z, P.s.gy) && !G.vault && (P.s.gy || 0) < 0.5,
    use(c) { const r = c.rec; hopOver(c, r.wx - r.nx * 0.85, r.wz - r.nz * 0.85, D().pool.H + 0.06); },
  });
  A.registerSpot({
    id: 'desert.swimOut', map: 'desert', radius: 1.4, los: false,
    where: W => wallSpots(W, true),
    label: 'Climb out', sub: 'up over the wall',
    canUse: (G, P) => isIn(D(), P.s.pos.x, P.s.pos.z, P.s.gy) && !G.vault,
    use(c) { const r = c.rec; hopOver(c, r.wx + r.nx * 0.85, r.wz + r.nz * 0.85, D().pool.H + 0.06); },
  });

  // ================================================================================================ [all] EVERYTHING ELSE IN ARROYO SECO
  // The rule: if you'd expect to use it, you can — and every one of a kind works the same. Every teapot, lantern,
  // courtyard water jar, bread oven (tannur), kitchen jar shelf, rooftop tank, satellite dish and washing line in all the
  // adobe houses; every stall's goods, sacks and hanging rugs; the gas pumps, the garage's tyres
  // and drums; the airstrip's windsock, fuel drums and the old crop-duster; the water tower's
  // tank; the road signs; the chapel's pews and altar; the clinic beds; the grove's crops and the date palms.
  // Found ONCE per build (one pass over the instanced props + the houses' own records), never scanned per frame.
  // Things that are instanced glow through an invisible twin that only shows while the chooser lights it (no circles).

  // ---- [all] the seats and beds the village never recorded (the generic sit / sleep / microwave in common.js use them)
  A.onBuild('desert', K => {
    const W = K.W; if (!W.furnRec) return;
    const HS = W.houses || [], hN = n => HS.find(h => h.name === n) || null;
    const rec = (kind, x, z, y, yaw, o = {}) => { if (!(W.furn || []).some(r => r.kind === kind && Math.hypot(r.x - x, r.z - z) < 0.4)) W.furnRec(kind, x, z, y, yaw, o); };
    const chapel = hN('the chapel'), cafe = hN('Café Oasis'), clinic = hN('the clinic'), kiosk = hN('gas station kiosk');
    // the chapel pews: two places on each, facing the altar (north); the backs are on their south side
    for (let r2 = 0; r2 < 5; r2++) for (const sx of [-1, 1]) for (const o of [-0.95, 0.95]) rec('bench', -6 + sx * 2.9 + o, -30 + 2.8 - r2 * 1.25, 0.47, PI, { house: chapel, name: 'the pew' });
    // the four stone benches round the square (they face into it)
    for (const [x, z] of [[-8, 6.5], [0, 6.5], [-8, -16.2], [0, -16.2]]) for (const o of [-0.45, 0.45]) rec('bench', x + o, z, 0.45, z > 0 ? PI : 0, { name: 'the stone bench' });
    // the café terrace stools, either side of the three brass tables
    for (const z of [-14.5, -11, -8.5]) for (const s of [-1, 1]) rec('stool', 12.5 + s * 0.7, z, 0.45, s < 0 ? PI / 2 : -PI / 2, { house: cafe, name: 'the café stool' });
    // the two clinic beds (the pillow at the east end)
    for (const sx of [-1, 1]) rec('bed', -73 + sx * 3, 13.6, 0.66, PI / 2, { house: clinic, w: 0.9, l: 2.0, name: 'the clinic bed' });
    // the gas station kiosk's microwave on the counter (hot snacks for the drivers)
    rec('microwave', 55.0, 13.5, 1.1, PI, { house: kiosk });
    // Father Tomás's cushion up in the belfry
    rec('seat', 3.4, -32.6, 0.14, 0.3, { floorY: 16, name: 'Father Tomás\'s cushion' });
    // a group for the glow twins
    const d = W.actDesert; if (d) { d.allG = new THREE.Group(); d.allG.name = 'desertAll'; K.level.add(d.allG); }
  });

  // ---- [all] the one-time scan: instanced props by material, the adobe houses' frames
  const ZM = new THREE.Matrix4().makeScale(0, 0, 0), m4 = new THREE.Matrix4(), pq = new THREE.Quaternion(), ps = V(), pp = V();
  const WANT = /^d_(brass|copper|clay|clayDark|lanternOn|jerry[RWB]|whiteMetal|beam|fruit3)$/;
  function scanOf(W) {
    const d = W && W.actDesert; if (!d) return null; if (d.scan) return d.scan;
    const names = new Map(); for (const [k, m] of Object.entries(W.kit ? W.kit.MAT : {})) names.set(m, k);
    const by = {}, root = (W.kit && W.kit.level) || A.scene;
    const visit = o => {
      if (!o.isInstancedMesh) return;
      const n = names.get(o.material); if (!n || !WANT.test(n)) return;
      if (n === 'd_lanternOn' && o.geometry.type === 'BoxGeometry') return;   // (the road posts' reflectors)
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m4); m4.decompose(pp, pq, ps); if (ps.x < 1e-4) continue;
        if (n === 'd_beam' && (Math.abs(ps.y - 1.65) > 0.02 || pp.y < 2)) continue;   // (only the washing-line poles on the roofs)
        if (n === 'd_fruit3' && o.geometry.type !== 'SphereGeometry') continue;
        (by[n] ||= []).push({ im: o, i, x: pp.x, y: pp.y, z: pp.z, sx: ps.x, sy: ps.y, m: m4.clone(), geo: o.geometry.type, gid: o.geometry.uuid, hidden: false });
      }
    };
    (A.scene || root).traverse(visit);
    // the adobe houses: their frame (P: local → world), the stair side ss, sizes, from the bed the village recorded
    const houses = [];
    for (const r of (W.furn || [])) {
      const H = r.house; if (r.kind !== 'bed' || !H || !H.desert || houses.some(h => h.H === H)) continue;
      const c = Math.cos(H.yaw), s = Math.sin(H.yaw), P = (lx, lz) => [H.x + lx * c + lz * s, H.z - lx * s + lz * c];
      const L = (x, z) => { const dx = x - H.x, dz = z - H.z; return [dx * c - dz * s, dx * s + dz * c]; };
      const w = H.hw * 2, dd = H.hd * 2, ss = L(r.x, r.z)[0] > 0 ? -1 : 1, yd = H.court ? 2 * (L(H.court[0], H.court[1])[1] - dd / 2) : 0;
      houses.push({ H, P, L, w, d: dd, ss, yd, yaw: H.yaw });
    }
    d.scan = { by, houses, all: (...ns) => ns.flatMap(n => by[n] || []) };
    return d.scan;
  }
  const hideInst = r => { if (!r || r.hidden) return; r.hidden = true; r.im.setMatrixAt(r.i, ZM); r.im.instanceMatrix.needsUpdate = true; };
  const showInst = r => { if (!r || !r.hidden) return; r.hidden = false; r.im.setMatrixAt(r.i, r.m); r.im.instanceMatrix.needsUpdate = true; };
  // the glow twin: invisible until the chooser swaps its material for its own glowing copy (then it shows, a hair bigger)
  const HULL = new THREE.MeshStandardMaterial({ color: 0xffe6b0, emissive: 0x2a1a00, roughness: 0.6, transparent: true, opacity: 0.2, depthWrite: false });
  const HULLG = { box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 16) };
  function twin(d, geo, mat, matrix, grow = 1.04) {
    if (!d || !d.allG) return null;
    const o = new THREE.Mesh(geo, mat); matrix.decompose(o.position, o.quaternion, o.scale); o.scale.multiplyScalar(grow);
    let cur = mat; Object.defineProperty(o, 'material', { get: () => cur, set: v => { cur = v; o.visible = v !== mat; }, configurable: true });
    o.visible = false; o.castShadow = false; o.receiveShadow = false; o.renderOrder = 3; d.allG.add(o); return o;
  }
  const twinOf = (d, r) => twin(d, r.im.geometry, r.im.material, r.m, 1.05);
  const hull = (d, kind, x, y, z, sx, sy, sz, ry = 0) => twin(d, HULLG[kind], HULL, new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(UP, ry), V(sx, sy, sz)), 1);
  // groups of instances within r of each other (a row of jars on a shelf, a fruit pile) → one record each
  function clusters(list, r = 0.8) {
    const out = [];
    for (const it of list) { const g = out.find(g => Math.hypot(g.x - it.x, g.z - it.z) < r && Math.abs(g.y - it.y) < 0.6); if (g) { g.items.push(it); const n = g.items.length; g.x += (it.x - g.x) / n; g.z += (it.z - g.z) / n; g.y += (it.y - g.y) / n; } else out.push({ x: it.x, y: it.y, z: it.z, items: [it] }); }
    return out;
  }
  const gY = (W, x, z) => (W.groundY ? W.groundY(x, z) : 0) || 0;

  // ---- [all] doing it: step up to the thing, facing it; a held copy of an instanced prop that the hand really carries
  function stepUp(c, name = 'stand', o = {}) {
    const S = c.S, x = c.spot.x, z = c.spot.z, yaw = Math.atan2(x - S.pos.x, z - S.pos.z);
    return c.pose(name, { at: { x, z, y: c.spot.y, yaw, floorY: c.spot.floorY }, back: o.back ?? 0.6, stand: { x: S.pos.x, z: S.pos.z }, ...o });
  }
  const bye = (c, s) => c.later(() => { if (c.posed()) c.leave(); }, s);
  // carry(c, r, path(k, out) → world position of the prop at 0..1 (and out.tilt), dur, side): hides the instance, shows a
  // real mesh copy that follows the path, the hand on it; back in place (or gone: keep) at the end
  function carry(c, r, path, dur, o = {}) {
    const side = o.side ?? 1, m = new THREE.Mesh(r.im.geometry, r.im.material); r.m.decompose(m.position, m.quaternion, m.scale);
    const q0 = m.quaternion.clone(), p0 = m.position.clone(); m.castShadow = true; c.scene.add(m); hideInst(r);
    const out = V(); let t = 0; out.tilt = 0;
    c.hands(side, o2 => (o2.set(m.position.x, m.position.y + (o.grip ?? 0.1), m.position.z), true), { inT: 0.3, hold: Infinity, curl: o.curl ?? 0.9 });
    c.tick(dt => {
      t += dt; const k = clamp(t / dur, 0, 1); out.copy(p0); out.tilt = 0; path(k, out, p0);
      m.position.copy(out); m.quaternion.copy(q0); if (out.tilt) { axes(o.yaw ?? c.S.yaw); m.quaternion.premultiply(q2.setFromAxisAngle(lf, out.tilt)); }
      if (k >= 1 || !c.posed()) { c.scene.remove(m); c.hands(side, null); if (!o.keep) showInst(r); return false; }
      return true;
    });
    return m;
  }
  const phase = (k, a, b) => ease((k - a) / (b - a));   // 0..1 between a and b
  const calm = G => G.phase === 'calm';
  const VV = (x, y, z) => V(x, y, z);

  function S0(W) { return scanOf(W); }
  // ================================================================================================ [all] TEA (every teapot)
  // Lift the pot high and pour a long thin stream into the glass, the way it's done — sweet mint tea, twice a pot.
  A.registerSpot({
    id: 'desert.tea', map: 'desert', radius: 1.35, bias: -0.04,   // [all-i] the pot you aim at beats the jar or can beside it (that one wins only when aimed right at)
    where: W => { const sc = S0(W); if (!sc) return []; const d = W.actDesert;
      return clusters(sc.all('d_brass', 'd_copper'), 0.9).map(g => { const r = g.items[Math.floor(g.items.length / 2)], low = r.y < 0.5;
        return { x: r.x, z: r.z, y: r.y + 0.12, yaw: 0, floorY: 0, obj: twinOf(d, r), rec: { r, low, kitchen: r.im.material === W.kit.MAT.d_copper, cafe: r.x > 11 && r.x < 23 && r.z < -7 && r.z > -16 } }; }); },
    label: c => c.rec.kitchen ? 'Pour a glass from the copper teapot' : 'Pour a glass of mint tea',
    sub: c => (c.state.n || 0) >= 2 ? 'the pot is empty' : calm(c.G) ? 'sweet, strong, a long thin pour' : 'cold now, but sweet — it\'ll keep you going',
    canUse: (G, P, c) => c.state.busy ? false : (c.state.n || 0) >= 2 ? 'Empty. Just mint leaves at the bottom.' : true,
    use(c) {
      const r = c.rec.r, st = c.state; st.busy = true;
      const low = c.rec.low, h = stepUp(c, low ? 'crouch' : 'lean', { back: low ? 0.55 : 0.6, bend: 0.15, onLeave() { st.busy = false; c.hands(0, null); } });
      if (!h) { st.busy = false; return; }
      const yaw = Math.atan2(r.x - c.S.pos.x, r.z - c.S.pos.z); axes(yaw);
      const gx = r.x - fw.x * 0.18 - lf.x * 0.22, gz = r.z - fw.z * 0.18 - lf.z * 0.22, gy = r.y + 0.02;   // the glass, in the other hand by the pot
      c.later(() => {
        c.hands(-1, { x: gx, y: gy + 0.05, z: gz }, { inT: 0.4, hold: 2.6, out: 0.4, curl: 0.7 });
        carry(c, r, (k, o, p0) => { const up = phase(k, 0.05, 0.3) - phase(k, 0.78, 0.97); o.x = lerp(p0.x, gx + lf.x * 0.06, up * 0.7); o.z = lerp(p0.z, gz + lf.z * 0.06, up * 0.7); o.y = p0.y + up * (low ? 0.55 : 0.45); o.tilt = -0.9 * (phase(k, 0.32, 0.42) - phase(k, 0.68, 0.76)); }, 3.4, { yaw });
        c.later(() => c.sound('act/d_pour', VV(gx, gy + 0.2, gz), { gain: 0.45, rate: 1.5, ref: 1.5 }), 1.15);
      }, low ? 0.45 : 0.3);
      c.later(() => { c.anim('Consume', { up: true }); c.later(() => c.SND.drink && c.SND.drink(), 0.4); }, low ? 4.2 : 4.0);
      c.later(() => {
        st.n = (st.n || 0) + 1; const G = c.G; G.water = Math.min(100, G.water + 10);
        c.buff('tea', 90, { label: 'Mint tea', icon: '🍵', stamina: 2.5 });
        c.toast(calm(G) ? 'Mint tea — sweet enough to stand a spoon in' : 'Cold mint tea. Still sugar. Still something.', 'good', 'water');
        if (calm(G) && Math.random() < 0.5) c.later(() => c.think(pick(['Grandma pours it from way up high. Bubbles on top mean it\'s good.', 'Three glasses, she says. The first is bitter like life…']), 3), 0.6);
        c.leave();
      }, low ? 5.4 : 5.2);
      c.noise(c.at, 1.5);
    },
    reset(I) { if (I.rec && I.rec.r) showInst(I.rec.r); },
  });

  // ================================================================================================ [all] LANTERNS (every one)
  // Turn the wick down and the flame dies; strike a match to light it again. The lantern's own light (if it throws one
  // on the lane) goes with it.
  const DARKGLASS = new THREE.MeshStandardMaterial({ color: 0x3a3226, roughness: 0.35, metalness: 0.2, transparent: true, opacity: 0.85 });
  A.registerSpot({
    id: 'desert.lantern', map: 'desert', radius: 1.5, bias: -0.04,   // [all-i] (the same: not the clock or energy bar by it)
    where: W => { const sc = S0(W); if (!sc) return []; const d = W.actDesert;
      return (sc.by.d_lanternOn || []).map(r => {
        // standing on the belfry floor, a rooftop or the ground: whichever is just below it
        const floorY = r.y > 15 ? 16 : 0, L = (W.lamps || []).find(l => Math.hypot(l.x - r.x, l.z - r.z) < 0.9 && Math.abs(l.y - r.y) < 0.8);
        return { x: r.x, z: r.z, y: r.y - floorY, yaw: 0, floorY, obj: twinOf(d, r), rec: { r, L } };
      }).filter(p => p.y < 2.5); },
    label: c => c.state.off ? 'Light the lantern' : 'Turn down the lantern',
    sub: c => c.state.off ? 'strike a match' : outbreak(c.G) && c.world.daylight < 0.5 ? 'darker — harder to see you' : 'turn the wick right down',
    canUse: (G, P, c) => !c.state.busy,
    use(c) {
      const r = c.rec.r, st = c.state, hi = c.spot.y > 1.7; st.busy = true;
      stepUp(c, hi ? 'stand' : 'lean', { back: 0.5, bend: 0.25, onLeave() { st.busy = false; } });
      c.later(() => c.hands(1, { x: r.x, y: r.y + (hi ? -0.05 : 0.02), z: r.z }, { inT: 0.35, hold: 0.7, out: 0.35, curl: 0.55 }), 0.25);
      if (st.off) { c.later(() => c.hands(-1, { x: r.x, y: r.y - 0.05, z: r.z }, { inT: 0.3, hold: 0.6, out: 0.3, curl: 0.8 }), 0.35); c.later(() => c.sound('act/j_match', VV(r.x, r.y, r.z), { n: 2, gain: 0.5, ref: 1.5 }), 0.6); }
      c.later(() => {
        if (st.off) lanternOn(c, r, true); else { lanternOn(c, r, false); c.SND.mech && c.SND.mech('switch', VV(r.x, r.y, r.z)); }
        st.off = !st.off; st.busy = false; c.noise(c.at, 1);
      }, st.off ? 1.0 : 0.6);
      bye(c, st.off ? 1.4 : 1.0);
    },
    reset(I) { if (I.state.off) lanternOn(null, I.rec.r, true, I); },
  });
  function lanternOn(c, r, on, I) {
    const rec = c ? c.rec : I.rec;
    if (!rec.dark) { rec.dark = new THREE.Mesh(r.im.geometry, DARKGLASS); r.m.decompose(rec.dark.position, rec.dark.quaternion, rec.dark.scale); rec.dark.visible = false; const d = D(); (d && d.allG || A.scene).add(rec.dark); }
    if (on) { showInst(r); rec.dark.visible = false; } else { hideInst(r); rec.dark.visible = true; }
    if (rec.L) rec.L.power = on ? 1 : 0;
  }

  // ================================================================================================ [all] THE COURTYARD WATER JARS
  // Every courtyard keeps a big clay jar of water by the door — the clay sweats and keeps it cool. Dip the cup, drink;
  // and any empty bottle you carry comes out full. Three cups a jar.
  A.registerSpot({
    id: 'desert.jar', map: 'desert', radius: 1.5,
    where: W => { const sc = S0(W); if (!sc) return []; const d = W.actDesert;
      return sc.all('d_clay', 'd_clayDark').filter(r => r.sx > 1.2 && r.y < 0.2).map(r => ({ x: r.x, z: r.z, y: 1.15, yaw: 0, floorY: 0, obj: twinOf(d, r), rec: { r } })); },
    label: c => (c.G.inv.bottle || 0) > 0 ? 'Fill a bottle at the water jar' : 'Drink from the water jar',
    sub: c => (c.state.n || 0) >= 3 ? 'dry' : 'cool water, kept in clay',
    canUse: (G, P, c) => c.state.busy ? false : (c.state.n || 0) >= 3 ? 'Empty. Just a wet ring at the bottom.' : true,
    use(c) {
      const st = c.state, r = c.rec.r; st.busy = true;
      stepUp(c, 'lean', { back: 0.6, bend: 0.4, onLeave() { st.busy = false; } });
      c.later(() => { c.hands(1, { x: r.x, y: 0.82, z: r.z }, { inT: 0.4, hold: 0.7, out: 0.4, curl: 0.4 }); c.sound('act/j_slosh', VV(r.x, 0.8, r.z), { gain: 0.35, ref: 1.5 }); }, 0.3);
      const fill = (c.G.inv.bottle || 0) > 0;
      if (fill) {
        c.later(() => { c.hands(-1, { x: r.x, y: 0.86, z: r.z }, { inT: 0.3, hold: 0.9, out: 0.3, curl: 1 }); c.sound('act/j_plop', VV(r.x, 0.8, r.z), { n: 2, gain: 0.4, ref: 1.5 }); }, 0.6);
        c.later(() => { c.G.inv.bottle--; c.addItem('water', 1); st.n = (st.n || 0) + 1; c.SND.pickup && c.SND.pickup(); c.toast('Filled a bottle from the water jar', 'good', 'water'); st.busy = false; c.leave(); }, 2.0);
      } else {
        c.later(() => { c.anim('Consume', { up: true }); c.later(() => c.SND.drink && c.SND.drink(), 0.4); }, 1.3);
        c.later(() => { const G = c.G; G.water = Math.min(100, G.water + 18); st.n = (st.n || 0) + 1; c.toast('Cool water from the jar', 'good', 'water'); if ((st.n || 0) === 1) c.think(pick(['Rainwater. Not the well. Grandma never let anyone near the well.', 'Cold! The clay keeps it cold. Magic.']), 3); st.busy = false; c.leave(); }, 2.6);
      }
    },
  });

  // ================================================================================================ [all] THE BREAD OVENS (tannur, every courtyard)
  // The clay oven in the courtyard corner. In the morning the embers are still hot from the dawn bake: slap a round of
  // dough onto the inside wall, it sizzles, peel it off — flatbread. Once a day an oven. Later, only warm ashes.
  const EMBER = new THREE.MeshBasicMaterial({ color: 0xff7a2a, transparent: true, opacity: 0.0, toneMapped: false, blending: THREE.AdditiveBlending, depthWrite: false });
  const DOUGH = new THREE.MeshStandardMaterial({ color: 0xe8d2a0, roughness: 0.9 }), BREAD = new THREE.MeshStandardMaterial({ color: 0xc08a48, roughness: 0.85 });
  const breadGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.015, 18);
  A.registerSpot({
    id: 'desert.tannur', map: 'desert', radius: 1.6,
    where: W => { const sc = S0(W); if (!sc) return []; const d = W.actDesert;
      return sc.houses.filter(h => h.yd > 0).map(h => { const cw = h.w / 2 + 0.2, zf = h.d / 2 + h.yd, [x, z] = h.P(h.ss * (cw - 0.8), zf - 0.7);
        return { x, z, y: 0.9, yaw: 0, floorY: 0, obj: hull(d, 'cyl', x, 0.42, z, 0.92, 0.86, 0.92), rec: { h } }; }); },
    label: c => c.state.baked ? 'Warm your hands at the oven' : calm(c.G) ? 'Bake flatbread in the tannur' : 'Bake on the last embers',
    sub: c => c.state.baked ? 'the clay is still warm' : 'slap the dough on the hot clay wall',
    canUse: (G, P, c) => !c.state.busy,
    use(c) {
      const st = c.state, x = c.spot.x, z = c.spot.z; st.busy = true;
      stepUp(c, 'crouch', { back: 0.7, onLeave() { st.busy = false; c.hands(0, null); if (st.L) st.L.intensity = 0; EMBER.opacity = 0; if (st.fire) st.fire.stop(0.5); } });
      if (!st.glow) { st.glow = new THREE.Mesh(new THREE.CircleGeometry(0.26, 18).rotateX(-PI / 2), EMBER); st.glow.position.set(x, 0.8, z); const d = D(); (d && d.allG || c.scene).add(st.glow); }
      if (!st.L) { st.L = new THREE.PointLight(0xff8a3a, 0, 3.5, 1.8); st.L.position.set(x, 1.0, z); c.world.addLight ? c.world.addLight(st.L) : c.scene.add(st.L); }
      let t = 0; const hot = !st.baked;
      c.tick(dt => { t += dt; if (!c.posed()) return false; const k = clamp(t / 0.6, 0, 1) * (hot ? 1 : 0.35); EMBER.opacity = k * (0.55 + Math.sin(t * 9) * 0.08); st.L.intensity = k * (1.6 + Math.sin(t * 13) * 0.3); return t < 9; });
      st.fire = c.sound('act/j_fire', VV(x, 0.6, z), { gain: hot ? 0.35 : 0.15, ref: 1.5, loop: true });
      if (!hot) { c.later(() => c.hands(0, { x, y: 0.95, z }, { inT: 0.4, hold: 2.2, out: 0.4, curl: 0.2 }), 0.4); c.later(() => { c.think(pick(['Warm. Somebody baked here this morning.', 'Still warm. Like the house is still alive.']), 2.5); c.buff('warm', 30, { label: 'Warm hands', icon: '🔥', stamina: 1 }); }, 1.5); bye(c, 3.2); return; }
      // the round of dough: from your hand onto the inside wall of the oven, then off again, baked
      const dough = new THREE.Mesh(breadGeo, DOUGH); dough.visible = false; c.scene.add(dough);
      axes(Math.atan2(x - c.S.pos.x, z - c.S.pos.z));
      c.later(() => { dough.visible = true; dough.position.set(x - fw.x * 0.35, 0.75, z - fw.z * 0.35); c.hands(1, o => (o.copy(dough.position), true), { inT: 0.3, hold: Infinity, curl: 0.2 }); }, 0.5);
      c.later(() => { dough.position.set(x + fw.x * 0.12, 0.62, z + fw.z * 0.12); dough.rotation.set(PI / 2.4, Math.atan2(fw.x, fw.z), 0); c.sound('act/j_sizzle', VV(x, 0.6, z), { gain: 0.5, ref: 1.5 }); c.hands(1, { x: x - fw.x * 0.25, y: 0.95, z: z - fw.z * 0.25 }, { inT: 0.25, hold: 2.4, out: 0.3, curl: 0.3 }); }, 1.3);
      c.later(() => { dough.material = BREAD; c.hands(1, o => (o.copy(dough.position), true), { inT: 0.35, hold: Infinity, curl: 0.9 }); }, 4.0);
      c.later(() => { dough.rotation.set(0, 0, 0); dough.position.set(x - fw.x * 0.4, 1.0, z - fw.z * 0.4); }, 4.5);
      c.later(() => {
        c.scene.remove(dough); c.hands(0, null); st.baked = true; c.addItem('bread', 1); c.SND.pickup && c.SND.pickup();
        c.toast('Hot flatbread, straight off the oven wall', 'good', 'food'); c.later(() => c.think(pick(['Ow, ow, hot! Worth it.', 'Smells like Saturday morning.']), 2.5), 0.5); c.leave();
      }, 5.3);
      c.noise(c.at, 3);
    },
    reset(I) { I.state.baked = false; },
  });

  // ================================================================================================ [all] THE KITCHEN JAR SHELF (and the store's sweet jars)
  // A row of lidded clay jars up on the kitchen shelf: lift a lid and look. Olives, dates, lentils, salt… once a house.
  const JARS = [['dates', 'A jar of dates — sticky and sweet', 'dates'], [null, 'Lentils. Dry. Not without a pot and a fire.'], [null, 'Salt. A whole jar of it.'], ['dates', 'Dried figs! Grandma hides these.', 'dates'], [null, 'Cumin seeds. Achoo.'], ['bread', 'Somebody\'s hidden flatbread in here, wrapped in a cloth', 'bread'], [null, 'Rice. Raw rice. No.']];
  A.registerSpot({
    id: 'desert.jars', map: 'desert', radius: 1.5,
    where: W => { const sc = S0(W); if (!sc) return []; const d = W.actDesert;
      return clusters(sc.all('d_clay', 'd_clayDark').filter(r => r.sx < 0.5 && r.y > 0.9 && r.y < 2), 1.3).map(g => { const r = g.items[Math.floor(g.items.length / 2)];
        return { x: r.x, z: r.z, y: r.y + 0.1, yaw: 0, floorY: 0, obj: twinOf(d, r), rec: { r, store: r.y < 1.3 } }; }); },
    label: c => c.rec.store ? 'Look in the sweet jars' : 'Look in the jars on the shelf',
    sub: c => c.state.looked ? 'you\'ve been through them' : 'lift a lid',
    canUse: (G, P, c) => c.state.busy ? false : c.state.looked ? 'Nothing else in them you want.' : true,
    use(c) {
      const r = c.rec.r, st = c.state; st.busy = true;
      stepUp(c, 'stand', { back: 0.55, onLeave() { st.busy = false; } });
      c.later(() => { c.hands(1, { x: r.x, y: r.y + 0.2, z: r.z }, { inT: 0.35, hold: 0.5, out: 0.3, curl: 0.7 }); c.hands(-1, { x: r.x, y: r.y + 0.08, z: r.z }, { inT: 0.4, hold: 1.2, out: 0.4, curl: 0.8 }); }, 0.2);
      c.later(() => c.sound('act/mp_lid', VV(r.x, r.y, r.z), { n: 2, gain: 0.4, rate: 1.3, ref: 1.5 }), 0.55);
      c.later(() => {
        st.looked = true; st.busy = false;
        if (c.rec.store) { if (calm(c.G)) c.think('Boiled sweets. Mr Haddad counts them. Better not.', 3); else { c.addItem('dates', 1); c.toast('A bag of sugared dates from the sweet jar', 'good', 'food'); } }
        else { const j = pick(JARS); if (j[0]) { c.addItem(j[0], 1); c.SND.pickup && c.SND.pickup(); c.toast(j[1], 'good', 'food'); } else c.think(j[1], 2.8); }
        c.sound('act/mp_lid', VV(r.x, r.y, r.z), { n: 2, gain: 0.35, ref: 1.5 }); c.leave();
      }, 1.5);
    },
    reset(I) { I.state.looked = false; },
  });

  // ================================================================================================ [all] ROOFTOPS: the water tank, the dish, the washing line
  A.registerSpot({
    id: 'desert.roofTank', map: 'desert', radius: 1.6,
    where: W => { const sc = S0(W); if (!sc) return []; const d = W.actDesert;
      return (sc.by.d_whiteMetal || []).filter(r => r.geo === 'CylinderGeometry' && r.y > 2.5 && r.y < 4).map(r => ({ x: r.x, z: r.z, y: 1.3, yaw: 0, floorY: r.y, obj: twinOf(d, r), rec: { r } })); },
    label: c => (c.G.inv.bottle || 0) > 0 ? 'Fill a bottle at the roof tank' : 'Wash your face at the roof tank',
    sub: 'sun-warm water from the rooftop tank',
    canUse: (G, P, c) => !c.state.busy,
    use(c) {
      const r = c.rec.r, st = c.state; st.busy = true; const tap = { x: r.x, y: r.y + 0.35, z: r.z };
      stepUp(c, 'lean', { back: 0.85, bend: 0.35, onLeave() { st.busy = false; if (st.s) st.s.stop(0.3); } });
      axes(Math.atan2(r.x - c.S.pos.x, r.z - c.S.pos.z)); tap.x -= fw.x * 0.5; tap.z -= fw.z * 0.5;
      c.later(() => { c.hands(1, tap, { inT: 0.35, hold: 0.25, out: 0.3, curl: 0.6 }); c.SND.mech && c.SND.mech('switch', VV(tap.x, tap.y, tap.z)); }, 0.3);
      c.later(() => st.s = c.sound('act/mp_tap', VV(tap.x, tap.y, tap.z), { gain: 0.45, ref: 1.5, loop: true }), 0.6);
      if ((c.G.inv.bottle || 0) > 0) { c.later(() => c.hands(-1, { x: tap.x, y: tap.y - 0.15, z: tap.z }, { inT: 0.3, hold: 1.3, out: 0.3, curl: 1 }), 0.7); c.later(() => { c.G.inv.bottle--; c.addItem('water', 1); c.toast('Filled a bottle from the roof tank', 'good', 'water'); }, 2.1); }
      else {
        c.later(() => c.hands(0, { x: tap.x, y: tap.y - 0.12, z: tap.z }, { inT: 0.3, hold: 0.5, out: 0.3, curl: 0.3 }), 0.8);
        c.later(() => c.hands(0, o => { c.S.B.Head.getWorldPosition(o); o.addScaledVector(fw, 0.12); return true; }, { inT: 0.3, hold: 0.5, out: 0.4, curl: 0.2 }), 1.6);
        c.later(() => { c.sound('act/j_splash', VV(tap.x, tap.y, tap.z), { n: 2, gain: 0.25, rate: 1.5, ref: 1.5 }); c.G.water = Math.min(100, c.G.water + 6); c.buff('fresh', 45, { label: 'Fresh', icon: '💦', stamina: 2 }); c.think(pick(['Warm as a bath, but it\'s wet.', 'Ahh. Dust off, at least.']), 2.5); }, 1.9);
      }
      c.later(() => { if (st.s) st.s.stop(0.3); st.busy = false; c.leave(); }, 2.7);
    },
  });
  A.registerSpot({
    id: 'desert.dish', map: 'desert', radius: 1.6,
    where: W => { const sc = S0(W); if (!sc) return []; const d = W.actDesert;
      return (sc.by.d_whiteMetal || []).filter(r => r.geo === 'SphereGeometry' && r.y > 3.5 && r.y < 5).map(r => ({ x: r.x, z: r.z, y: 1.35, yaw: 0, floorY: r.y - 0.9, obj: twinOf(d, r), rec: { r } })); },
    label: 'Turn the satellite dish', sub: c => calm(c.G) ? 'the football\'s on tonight' : 'maybe someone\'s still broadcasting',
    canUse: (G, P, c) => !c.state.busy,
    use(c) {
      const r = c.rec.r, st = c.state; st.busy = true;
      stepUp(c, 'stand', { back: 0.6, onLeave() { st.busy = false; } });
      c.later(() => { c.hands(0, { x: r.x, y: r.y + 0.05, z: r.z }, { inT: 0.35, hold: 1.4, out: 0.4, curl: 0.9 }); }, 0.2);
      // the dish really turns (a few degrees round its post) and squeals
      const q0 = r.m.clone(); let t = 0;
      c.later(() => { c.sound('act/creak', VV(r.x, r.y, r.z), { n: 2, gain: 0.4, rate: 1.6, ref: 1.5 }); c.tick(dt => { t += dt; const a = Math.sin(clamp(t / 1.0, 0, 1) * PI / 2) * 0.35; r.m.copy(q0).premultiply(m4.makeTranslation(-r.x, 0, -r.z)).premultiply(new THREE.Matrix4().makeRotationY(a)).premultiply(new THREE.Matrix4().makeTranslation(r.x, 0, r.z)); if (!r.hidden) { r.im.setMatrixAt(r.i, r.m); r.im.instanceMatrix.needsUpdate = true; } return t < 1.0; }); }, 0.5);
      c.later(() => { st.busy = false; c.think(calm(c.G) ? pick(['There. Dad will say it was him.', 'Better. Probably.']) : pick(['Nothing on any channel. Just snow.', 'If anyone\'s out there, they\'re not on TV.']), 2.8); c.leave(); }, 1.9);
    },
  });
  A.registerSpot({
    id: 'desert.laundry', map: 'desert', radius: 1.7,
    where: W => { const sc = S0(W); if (!sc) return []; const d = W.actDesert, posts = (sc.by.d_beam || []).slice(), out = [];
      while (posts.length) { const a = posts.shift(); let bi = -1, bd = 7; posts.forEach((b, i) => { const dd = Math.hypot(a.x - b.x, a.z - b.z); if (Math.abs(a.y - b.y) < 0.1 && dd < bd) { bd = dd; bi = i; } }); if (bi < 0) continue; const b = posts.splice(bi, 1)[0];
        const t = 0.37, x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t; let roof = true; try { roof = !W.groundY || Math.abs(W.groundY(x, z, a.y + 0.3) - a.y) < 0.6; } catch { } if (!roof) { posts.push(b); continue; }   /* [all-i] posts of two houses: no line over the gap */ out.push({ x, z, y: 1.15, yaw: 0, floorY: a.y, obj: hull(d, 'box', x, a.y + 1.3, z, 0.3, 0.6, 0.3, Math.atan2(b.x - a.x, b.z - a.z)), rec: { a, b } }); }
      return out; },
    label: c => c.state.torn ? 'Feel the washing' : outbreak(c.G) ? 'Tear a shirt into bandages' : 'Feel the washing',
    sub: c => c.state.torn ? 'stiff with dust' : outbreak(c.G) ? 'clean cotton, sun-dried' : 'bone dry already',
    canUse: (G, P, c) => !c.state.busy,
    use(c) {
      const st = c.state; st.busy = true; const p = { x: c.spot.x, y: c.spot.floorY + 1.15, z: c.spot.z };
      stepUp(c, 'stand', { back: 0.5, onLeave() { st.busy = false; } });
      c.later(() => { c.hands(1, p, { inT: 0.35, hold: 0.9, out: 0.35, curl: 0.9 }); c.hands(-1, { x: p.x, y: p.y + 0.05, z: p.z }, { inT: 0.4, hold: 0.8, out: 0.35, curl: 0.9 }); c.sound('r/rummage', VV(p.x, p.y, p.z), { n: 29, gain: 0.25, ref: 1.5 }); }, 0.2);
      c.later(() => {
        st.busy = false;
        if (outbreak(c.G) && !st.torn) { st.torn = true; c.anim('Interact', { up: true }); c.sound('r/rummage', VV(p.x, p.y, p.z), { n: 29, gain: 0.4, rate: 1.4, ref: 1.5 }); c.addItem('bandage', 2); c.toast('Two strips of clean cotton — bandages', 'good', 'bandage'); }
        else c.think(pick(['Dry as paper. The sun here does it in an hour.', 'Somebody\'s school shirt. Still pegged out.', 'It smells of soap and sun.']), 2.6);
        c.leave();
      }, 1.4);
    },
    reset(I) { I.state.torn = false; },
  });

  // ================================================================================================ [all] THE MARKET: every stall's goods, sacks and rugs
  // (haggling over them in the morning is 26 · above; these are the hands-on things: pick, knock, smell, feel, lift)
  const GOODS = {
    'Fruit stall': { kind: 'fruit', calm: 'Pick out an apple', out: 'Take an apple', item: 'apple', price: 1 },
    'Melon cart': { kind: 'melon', calm: 'Knock on a melon', out: 'Split a melon open' },
    'Spice stall': { kind: 'spice', calm: 'Smell the spices', out: 'Smell the spices' },
    'Date seller\'s baskets': { kind: 'dates', calm: 'Taste a date', out: 'Take a bag of dates', item: 'dates' },
    'Potter\'s stall': { kind: 'pots', calm: 'Tap the clay pots', out: 'Take a clay water jug', item: 'bottle' },
    'Cloth merchant\'s chest': { kind: 'cloth', calm: 'Feel the cloth', out: 'Tear the cotton into bandages', item: 'bandage' },
    'Water seller\'s crates': { kind: 'water', calm: 'Lift a jerrycan', out: 'Take a bottle of water', item: 'water' },
  };
  const stallsOf = W => (W.containers || []).filter(c => GOODS[c.label] && Math.abs(c.x + 4) < 26 && Math.abs(c.z + 5) < 14);
  const stallP = (s, lx, lz) => { const c = Math.cos(s.yaw || 0), sn = Math.sin(s.yaw || 0), ox = s.x - sn * 0.55, oz = s.z - c * 0.55; return [ox + lx * c + lz * sn, oz - lx * sn + lz * c]; };   // (the stall's own frame: counter at local z 0.55)
  A.registerSpot({
    id: 'desert.goods', map: 'desert', radius: 2.0,
    where: W => { const d = W.actDesert; return stallsOf(W).map(s => { const [x, z] = stallP(s, 0.75, 0.6); return { x, z, y: 0.98, yaw: 0, floorY: 0, obj: hull(d, 'box', x, 1.0, z, 1.2, 0.22, 0.5, s.yaw || 0), rec: { s, g: GOODS[s.label] } }; }); },
    label: c => calm(c.G) ? c.rec.g.calm : c.rec.g.out,
    sub: c => { const g = c.rec.g; if ((c.state.n || 0) >= 2) return 'nothing left worth taking'; if (calm(c.G)) return g.price ? g.price + ' zLux, the sign says' : g.kind === 'dates' ? 'the date seller lets you try one' : ''; return outbreak(c.G) ? 'nobody\'s minding the stall now' : ''; },
    canUse: (G, P, c) => c.state.busy ? false : (c.state.n || 0) >= 2 && !calm(G) ? 'Picked clean.' : true,
    use(c) { goods(c); },
    reset(I) { I.state = {}; },
  });
  function goods(c) {
    const st = c.state, g = c.rec.g, s = c.rec.s, G = c.G, on = calm(G), p = { x: c.spot.x, y: 0.95, z: c.spot.z };
    const seller = V(...(() => { const [x, z] = stallP(s, 0, -0.9); return [x, 1.5, z]; })());
    st.busy = true;
    stepUp(c, 'lean', { back: 0.75, bend: g.kind === 'spice' ? 0.45 : 0.3, onLeave() { st.busy = false; } });
    const reach = (t = 0.25, side = 1, dy = 0) => c.later(() => c.hands(side, { x: p.x, y: p.y + dy, z: p.z }, { inT: 0.35, hold: 0.6, out: 0.35, curl: 0.8 }), t);
    const take = (item, n, msg) => { c.addItem(item, n); c.SND.pickup && c.SND.pickup(); st.n = (st.n || 0) + 1; c.toast(msg, 'good', 'food'); };
    let end = 1.6;
    if (g.kind === 'fruit') {
      reach();
      if (on) c.later(() => { if ((G.inv.zlux || 0) >= 1) { G.inv.zlux -= 1; take('apple', 1, 'An apple — 1 zLux in the seller\'s tin'); say('thanks', seller, false); } else { say('hey', seller, false); c.think('"Hey! Money first!" …I put it back.', 2.5); } }, 1.0);
      else c.later(() => take('apple', 1, 'A bruised apple from the stall'), 1.0);
    } else if (g.kind === 'melon') {
      if (on) { for (let k = 0; k < 3; k++) c.later(() => { c.hands(1, { x: p.x, y: p.y + 0.12, z: p.z }, { inT: 0.12, hold: 0.06, out: 0.12, curl: 1 }); c.later(() => c.sound('act/knock', VV(p.x, p.y, p.z), { gain: 0.35, rate: 0.55, ref: 1.5 }), 0.12); }, 0.3 + k * 0.35); c.later(() => c.think(pick(['Hollow. That one\'s ripe — Dad taught me that.', 'Thunk. Not ready yet.']), 2.5), 1.5); end = 2.0; }
      else { reach(0.25, 0); c.later(() => { c.anim('Punch_Jab', { up: true }); c.sound('r/squish', VV(p.x, p.y, p.z), { n: 6, gain: 0.5, ref: 1.5 }); }, 0.8); c.later(() => { c.anim('Consume', { up: true }); }, 1.5); c.later(() => { G.water = Math.min(100, G.water + 22); G.food = Math.min(100, G.food + 6); st.n = (st.n || 0) + 1; c.toast('Warm melon. Sticky. Wet. Amazing.', 'good', 'water'); }, 2.4); end = 2.8; }
    } else if (g.kind === 'spice') {
      reach(0.25, 1, 0.05); c.later(() => c.hands(1, o => { c.S.B.Head.getWorldPosition(o); axes(c.S.yaw); o.addScaledVector(fw, 0.12); o.y -= 0.06; return true; }, { inT: 0.35, hold: 0.6, out: 0.4, curl: 0.6 }), 0.9);
      c.later(() => { if (Math.random() < 0.55) { c.sound('r/v_cough_m', null, { n: 4, gain: 0.5 }); c.noise(c.at, 6); c.think('Achoo! Chilli. Definitely chilli.', 2.5); } else c.think(pick(['Cumin. Cinnamon. Something that smells like Grandma\'s kitchen.', 'Saffron — that little pile costs more than my bike.']), 3); }, 1.7);
      end = 2.4;
    } else if (g.kind === 'dates') {
      reach(); c.later(() => { if (on) { c.anim('Consume', { up: true }); c.SND.eat && c.SND.eat(); G.food = Math.min(100, G.food + 3); say('ok', seller, true); c.think('Medjool. Like caramel.', 2.2); } else take('dates', 1, 'A bag of dates'); }, 1.0);
    } else if (g.kind === 'pots') {
      if (on) { for (let k = 0; k < 3; k++) c.later(() => { c.hands(1, { x: p.x + (k - 1) * 0.3, y: p.y + 0.12, z: p.z }, { inT: 0.12, hold: 0.05, out: 0.1, curl: 1 }); c.later(() => c.SND.mech && c.SND.mech('spoon', VV(p.x, p.y, p.z)), 0.1); }, 0.3 + k * 0.3); c.later(() => c.think('Good ones ring. That one clunks — cracked.', 2.5), 1.4); }
      else { reach(); c.later(() => take('bottle', 1, 'A stoneware water jug (fill it at a pump or a jar)'), 1.0); }
    } else if (g.kind === 'cloth') {
      reach(0.25, 1); reach(0.35, -1);
      c.later(() => { c.sound('r/rummage', VV(p.x, p.y, p.z), { n: 29, gain: 0.3, ref: 1.5 }); if (on) c.think(pick(['Soft. Egyptian cotton, she says. Nearly.', 'This one has gold thread in it.']), 2.5); else { c.anim('Interact', { up: true }); take('bandage', 2, 'Clean cotton torn into bandages'); } }, 1.0);
    } else if (g.kind === 'water') {
      if (on) { c.later(() => c.hands(0, { x: p.x, y: 1.25, z: p.z }, { inT: 0.35, hold: 0.9, out: 0.4, curl: 1 }), 0.25); c.later(() => { c.SND.struggle && c.SND.struggle(); c.think('Twenty litres. Heavy! Amira carries two.', 2.5); }, 0.9); }
      else { reach(); c.later(() => take('water', 1, 'A bottle of water from the crates'), 1.0); }
    }
    c.later(() => { st.busy = false; c.leave(); }, end);
    c.noise(c.at, 1.5);
  }
  // the open sacks along the stall fronts (and the general store's): run your hand through the grain
  const SACKS = ['Lentils, cool and dry. Running my hand through them is the best feeling.', 'Dried chickpeas. Rattle rattle.', 'Rice. Long grain. It gets everywhere.', 'Red chilli flakes — my fingers are burning!', 'Bulgur wheat. Smells like bread.'];
  A.registerSpot({
    id: 'desert.sacks', map: 'desert', radius: 1.6,
    where: W => { const d = W.actDesert, out = stallsOf(W).filter(s => /Spice|Potter|Cloth/.test(s.label)).map(s => { const [x, z] = stallP(s, 0, 1.25); return { x, z, y: 0.45, yaw: 0, floorY: 0, obj: hull(d, 'cyl', x, 0.3, z, 0.55, 0.6, 0.55), rec: { k: s.label.length } }; });
      out.push({ x: 15.6, z: 4.1, y: 0.85, yaw: 0,   /* [all-i] the top of the sack: seen over its own box */ floorY: 0, obj: hull(d, 'box', 15.6, 0.35, 4.1, 0.75, 0.7, 2.4), rec: { k: 3, store: true } }); return out; },
    label: c => 'Run your hand through the sack', sub: c => c.rec.store ? 'the general store\'s sacks' : 'grain, beans, spice',
    canUse: (G, P, c) => !c.state.busy,
    use(c) {
      const st = c.state, p = { x: c.spot.x, y: c.spot.y + 0.1, z: c.spot.z }; st.busy = true;
      stepUp(c, 'crouch', { back: 0.6, onLeave() { st.busy = false; } });
      for (let k = 0; k < 3; k++) c.later(() => { c.hands(1, { x: p.x + (k % 2 ? 0.05 : -0.05), y: p.y - k * 0.04, z: p.z }, { inT: 0.25, hold: 0.15, out: 0.2, curl: 0.3 + k * 0.2 }); c.sound('r/rummage', VV(p.x, p.y, p.z), { n: 29, gain: 0.2, rate: 1.2, ref: 1.5 }); }, 0.5 + k * 0.45);
      c.later(() => { c.think(SACKS[(c.rec.k + (st.n = (st.n || 0) + 1)) % SACKS.length], 2.8); st.busy = false; c.leave(); }, 2.0);
    },
  });
  A.registerSpot({
    id: 'desert.rug', map: 'desert', radius: 2.0,
    where: W => { const d = W.actDesert; return stallsOf(W).filter(s => /Spice|Potter|Cloth/.test(s.label)).map(s => { const [x, z] = stallP(s, 0, -1.6); const [rx, rz] = stallP(s, 0, -0.95); return { x, z, y: 1.3, yaw: 0, floorY: 0, obj: hull(d, 'box', rx, 1.35, rz, 2.42, 1.6, 0.05, s.yaw || 0), rec: { rx, rz, s } }; }); },
    label: 'Beat the dust out of the rug', sub: c => calm(c.G) ? 'the cloth seller won\'t mind… probably' : 'whack',
    canUse: (G, P, c) => !c.state.busy,
    use(c) {
      const st = c.state, r = c.rec; st.busy = true;
      c.pose('stand', { at: { x: r.rx, z: r.rz, y: 1.3, yaw: Math.atan2(r.rx - c.S.pos.x, r.rz - c.S.pos.z), floorY: 0 }, pivot: { x: c.spot.x, z: c.spot.z }, stand: { x: c.S.pos.x, z: c.S.pos.z }, onLeave() { st.busy = false; } });
      for (let k = 0; k < 4; k++) c.later(() => { c.anim('Punch_Jab', { up: true }); c.later(() => { c.sound('r/hit_punch', VV(r.rx, 1.3, r.rz), { n: 24, gain: 0.35, rate: 0.7, ref: 2 }); }, 0.18); }, 0.4 + k * 0.5);
      c.later(() => { c.think(pick(['Pff — a cloud of sand. How?', 'That\'s a lot of desert in one rug.']), 2.3); st.busy = false; c.leave(); }, 2.6);
      c.noise(c.at, 5);
    },
  });
  // the jerrycans queued at the well (empty: take one to carry water in)
  A.registerSpot({
    id: 'desert.jerry', map: 'desert', radius: 1.3,
    where: W => { const sc = S0(W); if (!sc) return []; const d = W.actDesert; return sc.all('d_jerryR', 'd_jerryW', 'd_jerryB').filter(r => r.y < 0.3).map(r => ({ x: r.x, z: r.z, y: 0.55, yaw: 0, floorY: 0, obj: twinOf(d, r), rec: { r } })); },
    label: 'Take an empty jerrycan', sub: c => calm(c.G) ? 'somebody\'s place in the queue…' : 'something to carry water in',
    canUse: (G, P, c) => c.rec.r.hidden ? false : calm(G) ? '"Hey! That\'s my place in the line!" — better not.' : true,
    use(c) {
      const r = c.rec.r; stepUp(c, 'crouch', { back: 0.55 });
      c.later(() => carry(c, r, (k, o, p0) => { o.y = p0.y + phase(k, 0.1, 0.9) * 0.6; }, 1.2, { keep: true, grip: 0.38 }), 0.45);
      c.later(() => { c.addItem('bottle', 1); c.SND.pickup && c.SND.pickup(); c.toast('An empty jerrycan — fill it at the pump', 'good', 'water'); c.leave(); }, 1.8);
    },
    reset(I) { showInst(I.rec.r); },
  });

  // ================================================================================================ [all] THE GAS STATION AND RAFI'S GARAGE
  // (the café's coffee machine and chalk menu, Rafi's tool wall and the retablos are common.js's: every one on every map works alike)
  A.registerSpot({
    id: 'desert.gasPump', map: 'desert', radius: 1.4,
    where: W => [-1.3, 1.3].flatMap(dz => [-1, 1].map(sx => ({ x: 65 + sx * 0.6, z: 11 + dz, y: 1.0, yaw: 0, floorY: 0, obj: hull(W.actDesert, 'box', 65, 1.0, 11 + dz, 0.7, 1.6, 0.52), rec: { sx, dz } }))),
    label: 'Lift the pump nozzle', sub: 'GASOLINA — CLOSED',
    canUse: (G, P, c) => !c.state.busy,
    use(c) {
      const st = c.state, r = c.rec, hx = 65 + r.sx * 0.34, hz = 11 + r.dz + 0.1; st.busy = true;
      stepUp(c, 'stand', { back: 0.4, onLeave() { st.busy = false; } });
      c.later(() => c.hands(1, { x: hx, y: 0.9, z: hz }, { inT: 0.35, hold: 0.3, out: 0.2, curl: 1 }), 0.2);
      c.later(() => { c.sound('r/metal_hit', VV(hx, 0.9, hz), { n: 5, gain: 0.25, rate: 1.5, ref: 1.5 }); c.hands(1, { x: hx + r.sx * 0.35, y: 1.0, z: hz + 0.3 }, { inT: 0.3, hold: 1.2, out: 0.4, curl: 1 }); }, 0.6);
      c.later(() => { c.SND.mech && c.SND.mech('dry', VV(hx, 1, hz)); c.later(() => c.SND.mech && c.SND.mech('dry', VV(hx, 1, hz)), 0.25); }, 1.2);
      c.later(() => { c.think(pick(['Click. Click. Dry — they pumped the tanks out last week.', 'Nothing. The tanks are empty, the sign wasn\'t kidding.']), 2.8); c.sound('r/metal_hit', VV(hx, 0.9, hz), { n: 5, gain: 0.25, rate: 1.4, ref: 1.5 }); }, 1.9);
      bye(c, 2.6);
    },
  });
  // tyres: kick them (the garage's stack, the crop-duster's wheels)
  const PL = { x: 103, z: 70, yaw: 0.3 }, plP = (lx, lz) => { const c = Math.cos(PL.yaw), s = Math.sin(PL.yaw); return [PL.x + lx * c + lz * s, PL.z - lx * s + lz * c]; };
  A.registerSpot({
    id: 'desert.tyre', map: 'desert', radius: 1.3,
    where: W => [[51.9, 23.2, 1.15], [...plP(1.1, 1.8), 0.4], [...plP(-2.2, 3.6), 0.15]].map(([x, z, y]) => ({ x, z, y, yaw: 0, floorY: 0, obj: hull(W.actDesert, 'cyl', x, y < 0.5 ? 0.25 : 0.55, z, 0.85, y < 0.5 ? 0.5 : 1.1, 0.85), rec: {} })),
    label: 'Kick the tyre', sub: 'the oldest test there is',
    use(c) {
      c.face(); c.anim('Push', { up: true });
      c.later(() => { c.sound('r/hit_punch', c.at, { n: 24, gain: 0.4, rate: 0.6, ref: 1.5 }); c.noise(c.at, 3); c.think(pick(['Thump. Flat. All of them are flat.', 'Bald as an egg.', 'Ow. That was harder than it looked.']), 2.3); }, 0.35);
    },
  });
  // oil drums: rock them and listen (the airstrip's still have fuel: fill a bottle → a firebomb, with a strip of rag)
  A.registerSpot({
    id: 'desert.drum', map: 'desert', radius: 1.6,
    where: W => [[58.6, 18.7, 'garage', 0.32, 1.0], [101.45, -73.7, 'fuel', 1.0, 0.65], [6.4, 73.2, 'grove', 0.3, 0.3]].map(([x, z, k, hx, hz]) => ({ x, z, y: 0.98, yaw: 0, floorY: 0, obj: hull(W.actDesert, 'box', x, 0.45, z, hx * 2 + 0.1, 0.95, hz * 2 + 0.1), rec: { k } })),
    label: c => c.rec.k === 'fuel' && (c.G.inv.bottle || 0) > 0 ? 'Fill a bottle with fuel' : 'Rock the drum',
    sub: c => c.rec.k === 'fuel' ? ((c.G.inv.bottle || 0) > 0 ? 'with a rag in the neck, it\'s a firebomb' : 'is there anything in it?') : 'full or empty?',
    canUse: (G, P, c) => !c.state.busy,
    use(c) {
      const st = c.state, p = c.at, fuel = c.rec.k === 'fuel'; st.busy = true;
      stepUp(c, 'lean', { back: 0.7, bend: 0.3, onLeave() { st.busy = false; } });
      c.later(() => c.hands(0, { x: p.x, y: 0.88, z: p.z }, { inT: 0.35, hold: 1.0, out: 0.35, curl: 0.8 }), 0.2);
      c.later(() => c.sound(fuel ? 'act/j_slosh' : 'r/metal_hit', VV(p.x, 0.6, p.z), fuel ? { gain: 0.5, rate: 0.8, ref: 1.5 } : { n: 5, gain: 0.35, rate: 0.6, ref: 1.5 }), 0.7);
      if (fuel && (c.G.inv.bottle || 0) > 0) {
        c.later(() => { c.sound('act/d_pour', VV(p.x, 0.6, p.z), { gain: 0.3, rate: 0.8, ref: 1.5 }); c.hands(-1, { x: p.x, y: 0.7, z: p.z }, { inT: 0.3, hold: 1.0, out: 0.3, curl: 1 }); }, 1.2);
        c.later(() => { c.G.inv.bottle--; c.addItem('molotov', 1); c.toast('A bottle of avgas with a rag in it — a molotov', 'good', 'flame'); st.busy = false; c.leave(); }, 2.6);
      } else c.later(() => { c.think(fuel ? 'Slosh. There\'s fuel in these. Avgas, for the mail plane.' : pick(['Clang. Empty.', 'Hollow. Somebody already drained it.']), 2.6); st.busy = false; c.leave(); }, 1.6);
    },
  });

  // ================================================================================================ [all] THE AIRSTRIP: windsock, crop-duster
  A.registerSpot({
    id: 'desert.windsock', map: 'desert', radius: 2.2,
    where: W => [{ x: 101.3, z: -65.8, y: 1.4, yaw: 0, floorY: 0, obj: hull(W.actDesert, 'cyl', 101, 3, -66, 0.22, 6, 0.22), rec: {} }],
    label: 'Check the wind', sub: 'the windsock on its pole',
    use(c) {
      c.face(101.8, -65.6); c.anim('Interact', { up: true });
      c.later(() => c.think(pick(['Wind from the west. A plane would land into it… from the east end.', 'It\'s barely moving. Hot, still air.', 'Stiff breeze. Sand in my teeth.']), 3), 0.6);
    },
  });
  A.registerSpot({
    id: 'desert.cockpit', map: 'desert', radius: 1.7,
    where: W => { const [x, z] = plP(0, 0.6), [ox, oz] = plP(-0.95, 0.6); return [{ x: ox, z: oz, y: 1.2, yaw: 0, floorY: 0, obj: hull(W.actDesert, 'box', x, 1.35, z, 0.75, 0.35, 1.05, PL.yaw), rec: { x, z } }]; },
    label: 'Climb into the cockpit', sub: 'the old crop-duster — will it start?',
    canUse: (G, P, c) => !G.vault,
    use(c) {
      const r = c.rec, y0 = 0.55 - 0.6 * Math.sin(0.12) + 0.62;   // (the seat, low in the tub)
      let tries = 0;
      c.pose('sit', {
        at: { x: r.x, z: r.z, y: y0 + 0.2, yaw: PL.yaw, floorY: 0 }, stand: { x: c.spot.x, z: c.spot.z }, hands: 'free',
        prompt: hh => hh.phase !== 'on' ? null : ({ label: tries ? 'Try the starter again' : 'Try the starter', sub: (c.touch ? 'move the stick' : 'W A S D') + ' to climb out', go: () => {
          tries++; axes(PL.yaw);
          c.hands(1, { x: r.x + fw.x * 0.45 + lf.x * 0.15, y: y0 + 0.75, z: r.z + fw.z * 0.45 + lf.z * 0.15 }, { inT: 0.25, hold: 0.4, out: 0.3, curl: 0.6 });
          c.later(() => { c.SND.mech && c.SND.mech('switch', c.pos(0.4)); c.sound('r/metal_hit', c.pos(0), { n: 5, gain: 0.3, rate: 0.5, ref: 2 }); }, 0.3);
          c.later(() => c.think(tries < 3 ? pick(['Click… whirr… nothing.', 'A cough of black smoke. Then nothing.']) : 'The prop\'s bent double and a wing\'s in the sand. It\'s never flying again.', 2.6), 1.0);
          c.noise(c.at, 5);
        } }),
        update(dt, hh) { if (hh.phase === 'on' && !hh.held) { hh.held = true; axes(PL.yaw); c.hands(-1, { x: r.x + fw.x * 0.35, y: y0 + 0.55, z: r.z + fw.z * 0.35 }, { inT: 0.4, hold: Infinity, curl: 1 }); } },
        onLeave() { c.hands(0, null); },
      });
      c.sound('act/creak', c.at, { n: 2, gain: 0.4, rate: 0.7, ref: 1.5, delay: 0.5 });
    },
  });
  A.registerSpot({
    id: 'desert.prop', map: 'desert', radius: 1.6,
    where: W => { const [x, z] = plP(0, 3.6), [sx, sz] = plP(0.3, 4.4); return [{ x: sx, z: sz, y: 1.0, yaw: 0, floorY: 0, obj: hull(W.actDesert, 'box', x, 1.1, z, 0.25, 1.75, 0.12, PL.yaw), rec: { x, z } }]; },
    label: 'Swing the propeller', sub: 'the old way to start an engine',
    use(c) {
      const r = c.rec; c.pose('stand', { at: { x: r.x, z: r.z, y: 1.3, yaw: Math.atan2(r.x - c.S.pos.x, r.z - c.S.pos.z), floorY: 0 }, pivot: { x: c.spot.x, z: c.spot.z }, stand: { x: c.S.pos.x, z: c.S.pos.z } });
      c.later(() => c.hands(0, { x: r.x, y: 1.2, z: r.z }, { inT: 0.35, hold: 0.25, out: 0.3, curl: 1 }), 0.25);
      c.later(() => { c.anim('Push', { up: true }); c.sound('r/metal_hit', VV(r.x, 1.2, r.z), { n: 5, gain: 0.45, rate: 0.45, ref: 2 }); c.noise(c.at, 6); }, 0.75);
      c.later(() => { c.think('Clunk. It won\'t even turn — the blade\'s bent into the sand.', 2.8); c.leave(); }, 1.6);
    },
  });

  // ================================================================================================ [all] THE WATER TOWER: bang on the tank
  A.registerSpot({
    id: 'desert.towerTank', map: 'desert', radius: 1.6,
    where: W => [[0, 2.65], [2.65, 0], [-2.65, 0], [0, -2.65]].map(([dx, dz]) => ({ x: 44 + dx, z: -48 + dz, y: 1.2, yaw: 0, floorY: 12, obj: hull(W.actDesert, 'cyl', 44, 14.1, -48, 4.7, 4.2, 4.7), rec: { dx, dz } })),
    label: 'Bang on the tank', sub: c => outbreak(c.G) ? 'LOUD — the whole village will hear' : 'how full is it?',
    use(c) {
      c.face(44, -48);
      for (let k = 0; k < 2; k++) c.later(() => { c.anim('Punch_Jab', { up: true }); c.later(() => { c.sound('r/metal_hit', c.pos(0), { n: 5, gain: 1, rate: 0.35, ref: 6 }); c.noise(c.at, outbreak(c.G) ? 45 : 20); }, 0.18); }, k * 0.6);
      c.later(() => c.think(outbreak(c.G) ? 'BOOOM. Every one of them heard that. Time to go.' : 'Booom. Hollow up top. The village is running low.', 3), 1.4);
    },
  });

  // ================================================================================================ [all] SIGNS (read them)
  const SIGNS = [
    [HWY_() - 6, -24, 2.25, 'ARROYO SECO — pop. 212'], [HWY_() + 6, 30, 2.25, 'LAS PIEDRAS 40 · MESA ROJA 12'], [HWY_() + 6, -46, 2.25, 'AIRSTRIP →'],
    [14.75, -14.2, 2.55, 'CAFÉ OASIS'], [14.3, 4.2, 2.7, 'TIENDA HADDAD — GENERAL STORE'], [-73, 6.78, 2.7, 'CLÍNICA +'], [57.9, 23, 3.0, 'TALLER RAFI — MECÁNICO'], [65, 15.02, 4.67, 'GASOLINA — CLOSED'], [-6, -24.6, 3.55, 'CAPILLA DE SAN ISIDRO'],
  ];
  function HWY_() { return 76; }
  A.registerSpot({
    id: 'desert.sign', map: 'desert', radius: 3.2,
    where: W => SIGNS.map(([x, z, y, t]) => ({ x, z, y, yaw: 0, floorY: 0, rec: { t } })),
    label: 'Read the sign', sub: c => c.rec.t,
    use(c) { c.face(); c.toast(c.rec.t, 'grey', 'note'); if (/pop\. 212/.test(c.rec.t) && outbreak(c.G)) c.later(() => c.think('Two hundred and twelve. How many now?', 2.8), 0.8); },
  });

  // ================================================================================================ [all] THE CHAPEL: kneel at the altar
  A.registerSpot({
    id: 'desert.altar', map: 'desert', radius: 1.8,
    where: W => [{ x: -6, z: -30 - 5 + 1.1 + 0.95, y: 1.0, yaw: 0, floorY: 0, obj: hull(W.actDesert, 'box', -6, 2.7, -34.73, 1.6, 2.1, 0.08), rec: {} }],
    label: 'Kneel at the altar', sub: c => outbreak(c.G) ? 'a minute of quiet' : 'under the painted retablo of San Isidro',
    canUse: (G, P, c) => !c.state.busy,
    use(c) {
      const st = c.state; st.busy = true; let t = 0, given = false;
      c.pose('crouch', { at: { x: -6, z: -33.9, y: 1.0, yaw: PI, floorY: 0 }, pivot: { x: -6, z: -32.9 }, stand: { x: c.S.pos.x, z: c.S.pos.z },
        update(dt, hh) { t += dt; if (hh.phase === 'on' && t > 4 && !given) { given = true; c.buff('calm', 90, { label: 'Calm', icon: '🕯️', heal: 0.15, stamina: 1.5 }); c.think(outbreak(c.G) ? pick(['Please let Mum and Dad be okay.', 'San Isidro, patron of farmers. Farm us out of this.']) : 'Father Tomás says San Isidro brings the rain. Bring the rain.', 3.5); } },
        prompt: () => ({ label: 'Stand up', sub: given ? '' : 'stay a moment…', go: () => c.leave() }), onLeave() { st.busy = false; } });
      c.later(() => c.sound('r/v_sigh', null, { n: 4, gain: 0.35 }), 1.5);
    },
  });

  // ================================================================================================ [all] THE CLINIC: the drip stands
  A.registerSpot({
    id: 'desert.drip', map: 'desert', radius: 1.3,
    where: W => [-1, 1].map(sx => ({ x: -73 + sx * 3 + 0.5, z: 14.25, y: 1.55, yaw: 0, floorY: 0, obj: hull(W.actDesert, 'box', -73 + sx * 3 + 0.5, 1.6, 14.25, 0.14, 0.4, 0.06), rec: {} })),
    label: 'Check the drip bag', sub: 'saline, hanging on its stand',
    canUse: (G, P, c) => !c.state.took,
    use(c) {
      c.face(); c.hands(1, c.at, { inT: 0.35, hold: 0.5, out: 0.35, curl: 0.6 });
      c.later(() => { c.sound('act/j_slosh', c.pos(0), { gain: 0.2, rate: 1.6, ref: 1.5 }); if (outbreak(c.G) && !c.state.took) { c.state.took = true; c.addItem('water', 1); c.toast('A bag of sterile saline — it\'s water, basically', 'good', 'water'); } else c.think('Half empty. Somebody was on this when it started.', 2.6); }, 0.6);
    },
    reset(I) { I.state.took = false; },
  });

  // ================================================================================================ [all] THE WELL TROUGH, the grove's crops, the date palms
  A.registerSpot({
    id: 'desert.trough', map: 'desert', radius: 1.6,
    where: W => [{ x: -1.6, z: -5.4, y: 0.58, yaw: 0, floorY: 0, obj: hull(W.actDesert, 'box', -1.6, 0.25, -5.4, 2.3, 0.55, 0.8, 0.3), rec: {} }],
    label: 'Splash your face at the trough', sub: c => 'the animals\' trough — don\'t drink it',
    canUse: (G, P, c) => !c.state.busy,
    use(c) {
      const st = c.state, p = c.at; st.busy = true;
      stepUp(c, 'lean', { back: 0.75, bend: 0.5, onLeave() { st.busy = false; } });
      c.later(() => { c.hands(0, { x: p.x, y: 0.45, z: p.z }, { inT: 0.35, hold: 0.4, out: 0.3, curl: 0.3 }); c.sound('act/j_slosh', VV(p.x, 0.4, p.z), { gain: 0.35, ref: 1.5 }); }, 0.3);
      c.later(() => c.hands(0, o => { c.S.B.Head.getWorldPosition(o); axes(c.S.yaw); o.addScaledVector(fw, 0.12); return true; }, { inT: 0.3, hold: 0.4, out: 0.4, curl: 0.2 }), 1.1);
      c.later(() => { c.sound('act/j_splash', VV(p.x, 1.4, p.z), { n: 2, gain: 0.2, rate: 1.6, ref: 1.5 }); c.buff('fresh', 45, { label: 'Fresh', icon: '💦', stamina: 2 }); c.think('Cold! Didn\'t swallow any. Probably.', 2.4); st.busy = false; c.leave(); }, 1.6);
    },
  });
  A.registerSpot({
    id: 'desert.crop', map: 'desert', radius: 2.4,
    where: W => { const out = []; for (let gx = -96; gx <= -14; gx += 16) for (let gz = 66; gz <= 84; gz += 15) out.push({ x: gx + 7, z: gz + 6 - 0.75, y: 0.3, yaw: 0, floorY: 0, rec: {} }); return out; },
    label: 'Pull up a handful of alfalfa', sub: 'green fodder for the donkeys',
    canUse: (G, P, c) => !c.state.busy,
    use(c) {
      const st = c.state, S = c.S; st.busy = true; axes(S.yaw); const p = { x: S.pos.x + fw.x * 0.5, y: 0.15, z: S.pos.z + fw.z * 0.5 };
      c.pose('crouch', { at: { ...p, yaw: S.yaw, floorY: 0 }, pivot: { x: S.pos.x, z: S.pos.z }, onLeave() { st.busy = false; } });
      c.later(() => { c.hands(1, p, { inT: 0.35, hold: 0.4, out: 0.4, curl: 1 }); c.sound('r/rummage', VV(p.x, 0.2, p.z), { n: 29, gain: 0.3, rate: 0.8, ref: 1.5 }); }, 0.45);
      c.later(() => { c.think(pick(['Sweet-smelling. The donkeys go crazy for it.', 'Roots and all. Grandpa would be cross.', 'Still green. The channel must still run at night.']), 2.6); st.busy = false; c.leave(); }, 1.5);
    },
  });
  // date palms (only the ones with fruit): throw a stone up into the crown, a bunch drops, pick them up
  const DATEG = new THREE.SphereGeometry(0.035, 6, 5), DATEM = new THREE.MeshStandardMaterial({ color: 0x6a3418, roughness: 0.6 });
  A.registerSpot({
    id: 'desert.datePalm', map: 'desert', radius: 2.2,
    where: W => { const sc = S0(W); if (!sc) return []; const list = (sc.by.d_fruit3 || []).filter(r => r.y > 3 && r.sx < 0.5);
      return clusters(list, 1.4).filter(g => g.items.length >= 5).map(g => { const y0 = gY(W, g.x, g.z); return { x: g.x, z: g.z, y: 1.2, yaw: 0, floorY: y0, rec: { g, top: g.y } }; }); },
    label: c => c.state.done ? 'The dates are out of reach now' : 'Knock down some dates', sub: c => c.state.done ? '' : 'a stone up into the crown',
    canUse: (G, P, c) => c.state.busy ? false : c.state.done ? 'Only the high ones left. Out of reach.' : true,
    use(c) {
      const st = c.state, r = c.rec, G0 = c.spot.floorY; st.busy = true;
      c.face(); c.anim('OverhandThrow', { up: true });
      c.later(() => c.sound('r/hit_punch', VV(c.spot.x, r.top, c.spot.z), { n: 24, gain: 0.35, rate: 1.3, ref: 4 }), 0.6);
      // one strand drops: its dates hidden in the crown, real ones fall and bounce
      const strand = r.g.items.slice(0, 7), falls = [];
      c.later(() => {
        for (const it of strand) { hideInst(it); const m = new THREE.Mesh(DATEG, DATEM); m.position.set(it.x, it.y, it.z); m.castShadow = true; c.scene.add(m); falls.push({ m, v: V((Math.random() - 0.5) * 1.2, 0, (Math.random() - 0.5) * 1.2), rest: false }); }
        c.tick(dt => { let all = true; for (const f of falls) { if (f.rest) continue; all = false; f.v.y -= 9.81 * dt; f.m.position.addScaledVector(f.v, dt); if (f.m.position.y < G0 + 0.035) { f.m.position.y = G0 + 0.035; if (Math.abs(f.v.y) > 1.5) { f.v.y *= -0.3; f.v.x *= 0.5; f.v.z *= 0.5; } else f.rest = true; } } return !all; });
        c.later(() => c.sound('r/bodyfall', VV(c.spot.x, G0, c.spot.z), { n: 12, gain: 0.12, rate: 1.8, ref: 2 }), 0.9);
      }, 0.75);
      c.later(() => {
        const f0 = falls[0] ? falls[0].m.position : c.S.pos; const p = { x: f0.x, y: G0 + 0.05, z: f0.z };
        c.pose('crouch', { at: { ...p, yaw: Math.atan2(p.x - c.S.pos.x, p.z - c.S.pos.z), floorY: G0, y: 0.05 }, pivot: { x: c.S.pos.x, z: c.S.pos.z }, onLeave() { st.busy = false; } });
        c.later(() => c.hands(1, p, { inT: 0.35, hold: 0.4, out: 0.4, curl: 1 }), 0.4);
        c.later(() => { for (const f of falls) c.scene.remove(f.m); st.done = true; st.busy = false; c.addItem('dates', 1); c.SND.pickup && c.SND.pickup(); c.toast('A handful of fresh dates', 'good', 'food'); c.leave(); }, 1.2);
      }, 2.4);
      c.noise(c.at, 4);
      st.strand = strand;
    },
    reset(I) { I.state.done = false; if (I.state.strand) for (const it of I.state.strand) showInst(it); },
  });

  // ================================================================================================ [details] THE CAMELS (the caravan camp north of the village)
  // Pet one (it turns its head to you and rumbles), or hold out a handful of hay (it lowers its head to your hand and
  // chews). The camels are built and animated by maps/desert.js (W.camels: neck/head/jaw groups, pet/feed timers).
  const camelSay = (c, cm) => { const g = cm.kind === 'goat' ? 'goat' : 'camel'; c.sound('act/' + g + '_' + ((Math.random() * 3) | 0), VV(cm.muzzle.x, cm.muzzle.y, cm.muzzle.z), { gain: 0.55, rate: 0.95 + Math.random() * 0.1, ref: 3 }); };   /* [wave3] real camel/goat clips */
  /* [wave3] seen from where you stand: the spot's own point sits inside the animal's collider (the chooser's line of
     sight test hit the camel's own body, so Pet never came up); test to a point just outside it, on your side */
  const seenFrom = (c, p, out = 0.6) => { const W = c.world, S = c.S; if (!W || !W.los || !S) return true; const dx = S.pos.x - p.x, dz = S.pos.z - p.z, d = Math.hypot(dx, dz) || 1, k = Math.min(out, d * 0.8);
    return W.los(VV(S.pos.x, (S.gy || 0) + 1.15, S.pos.z), VV(p.x + dx / d * k, Math.max(p.y, (S.gy || 0) + 0.45), p.z + dz / d * k)); };
  A.registerSpot({
    id: 'desert.camelPet', map: 'desert', radius: 1.9, los: false,
    where: W => (W.camels || []).map(cm => ({ x: cm.shoulder.x, z: cm.shoulder.z, y: cm.shoulder.y - cm.y0, yaw: 0, floorY: cm.y0, obj: hull(W.actDesert, 'box', cm.shoulder.x, cm.shoulder.y - 0.35, cm.shoulder.z, 0.8, 0.9, 1.5, cm.yaw), rec: { cm } })),
    label: c => 'Pet ' + c.rec.cm.name, sub: c => outbreak(c.G) ? 'it\'s trembling' : 'coarse, warm wool',
    canUse: (G, P, c) => !c.state.busy && seenFrom(c, c.rec.cm.shoulder, 0.65),
    use(c) {
      const st = c.state, cm = c.rec.cm, S = c.S; st.busy = true; cm.pet = 4.5;
      c.face(cm.shoulder.x, cm.shoulder.z);
      // the hand goes to the camel's flank on the player's side, then strokes along it
      const dx = S.pos.x - cm.shoulder.x, dz = S.pos.z - cm.shoulder.z, d = Math.hypot(dx, dz) || 1, k = Math.min(0.42, d - 0.25);
      const p = { x: cm.shoulder.x + dx / d * k, y: cm.shoulder.y - (cm.kush ? 0.05 : 0.15), z: cm.shoulder.z + dz / d * k };
      c.hands(1, p, { inT: 0.4, hold: 1.6, out: 0.4, curl: 0.15 });
      c.later(() => c.sound('act/j_stroke', VV(p.x, p.y, p.z), { n: 3, gain: 0.18, rate: 0.7, ref: 1.5 }), 0.6);
      c.later(() => c.sound('act/j_stroke', VV(p.x, p.y, p.z), { n: 3, gain: 0.15, rate: 0.75, ref: 1.5 }), 1.3);
      c.later(() => camelSay(c, cm), 0.9);
      c.later(() => { st.busy = false; c.think(outbreak(c.G) ? pick(['It\'s shaking. Camels can smell the dead.', 'Easy, girl. Easy. They won\'t get in here.']) : pick(['Warm and dusty, like a doormat in the sun.', 'It rumbled at me. I think that\'s a thank-you.', 'Its eyelashes are longer than mine.']), 2.6); c.buff('calm', 40, { label: 'Calm', icon: '🐪', stamina: 1 }); }, 2.2);
    },
    reset(I) { I.state.busy = false; },
  });
  A.registerSpot({
    id: 'desert.camelFeed', map: 'desert', radius: 1.7, bias: -0.02, los: false,
    where: W => (W.camels || []).map(cm => ({ x: cm.muzzle.x, z: cm.muzzle.z, y: cm.muzzle.y - cm.y0, yaw: 0, floorY: cm.y0, obj: hull(W.actDesert, 'box', cm.muzzle.x, cm.muzzle.y - 0.2, cm.muzzle.z, 0.35, 0.4, 0.6, cm.yaw), rec: { cm } })),
    label: c => 'Feed ' + c.rec.cm.name, sub: 'a handful of hay',
    canUse: (G, P, c) => c.state.busy || !seenFrom(c, c.rec.cm.muzzle, 0.3) ? false : c.rec.cm.feed > 0 ? 'Still chewing the last lot.' : true,
    use(c) {
      const st = c.state, cm = c.rec.cm, S = c.S; st.busy = true; cm.feed = 6;
      c.face(cm.muzzle.x, cm.muzzle.z);
      // hold the hay out at chest height between you and the muzzle; it bends down to it
      const dx = cm.muzzle.x - S.pos.x, dz = cm.muzzle.z - S.pos.z, d = Math.hypot(dx, dz) || 1, k = Math.min(0.55, d * 0.5);
      const p = { x: S.pos.x + dx / d * k, y: cm.y0 + 1.15, z: S.pos.z + dz / d * k };
      c.hands(1, p, { inT: 0.45, hold: 2.2, out: 0.4, curl: 0.7 });
      c.sound('r/rummage', VV(p.x, p.y, p.z), { n: 29, gain: 0.2, rate: 1.3, ref: 1.5 });
      c.later(() => c.sound('r/crunch', VV(p.x, p.y, p.z), { n: 7, gain: 0.22, rate: 0.7, ref: 1.5 }), 1.2);
      c.later(() => c.sound('r/crunch', VV(p.x, p.y, p.z), { n: 7, gain: 0.2, rate: 0.75, ref: 1.5 }), 1.9);
      c.later(() => camelSay(c, cm, 0.5), 2.6);
      c.later(() => { st.busy = false; c.think(pick(['Lips like a rubber glove. It got all of it.', 'It chews sideways. Like a cow doing a dance.', 'Now it wants more. Everybody wants more.']), 2.6); }, 3.0);
      c.noise(c.at, 3);
    },
    reset(I) { I.state.busy = false; },
  });

  // ================================================================================================ [wave3] THE VILLAGE ANIMALS
  // Pet a stray dog (it wags and leans into your hand), a goat or the donkey; give the goats or the donkey a handful
  // of alfalfa. Built and animated by maps/desert.js (W.critters: head/neck/tail groups, pet/feed timers).
  const petLines = {
    dog: ['Good dog. Who\'s a good dog? You are.', 'Its ribs stick out. Nobody\'s fed it in days.', 'It licked my hand. Salty.', 'Fleas, probably. Worth it.'],
    goat: ['It tried to eat my sleeve.', 'Wiry hair, and it smells like a goat. Obviously.', 'Those eyes — the pupils are sideways rectangles.'],
    donkey: ['Soft nose, like velvet.', 'He leaned his whole head on me. Heavy.', 'Big ears. He can hear everything.'],
  };
  /* [wave3] feed only from in front of the head: from the flank (where you pet it) the muzzle spot is just as near, and on
     touch (no aim point) Feed / "Still chewing." always won, so a goat could never be petted from its side */
  const inFront = (c, cm) => { const S = c.S; if (!S) return true; const fx = Math.sin(cm.yaw), fz = Math.cos(cm.yaw), m = (cm.muzzle.x - cm.x) * fx + (cm.muzzle.z - cm.z) * fz;
    return (S.pos.x - cm.x) * fx + (S.pos.z - cm.z) * fz > m - 0.3; };
  A.registerSpot({
    id: 'desert.animalPet', map: 'desert', radius: 1.6, los: false,
    where: W => (W.critters || []).filter(cm => !cm.high).map(cm => ({ x: cm.shoulder.x, z: cm.shoulder.z, y: cm.shoulder.y - cm.y0, yaw: 0, floorY: cm.y0,
      obj: hull(W.actDesert, 'box', cm.shoulder.x, cm.shoulder.y - (cm.kind === 'donkey' ? 0.3 : 0.15), cm.shoulder.z, cm.kind === 'donkey' ? 0.6 : 0.4, cm.kind === 'donkey' ? 0.7 : 0.4, cm.kind === 'donkey' ? 1.3 : 0.8, cm.yaw), rec: { cm } })),
    label: c => 'Pet ' + c.rec.cm.name, sub: c => outbreak(c.G) ? 'it\'s scared' : c.rec.cm.kind === 'dog' ? 'it\'s wagging' : 'it doesn\'t mind',
    canUse: (G, P, c) => !c.state.busy && seenFrom(c, c.rec.cm.shoulder, c.rec.cm.kind === 'donkey' ? 0.55 : 0.35),
    use(c) {
      const st = c.state, cm = c.rec.cm, S = c.S; st.busy = true; cm.pet = 4;
      c.face(cm.shoulder.x, cm.shoulder.z);
      const dx = S.pos.x - cm.shoulder.x, dz = S.pos.z - cm.shoulder.z, d = Math.hypot(dx, dz) || 1, k = Math.min(cm.kind === 'donkey' ? 0.36 : 0.2, d - 0.2);
      const p = { x: cm.shoulder.x + dx / d * k, y: cm.shoulder.y + (cm.kind === 'dog' ? 0.06 : 0), z: cm.shoulder.z + dz / d * k };
      c.hands(1, p, { inT: 0.4, hold: 1.5, out: 0.4, curl: 0.15 });
      c.later(() => c.sound('act/j_stroke', VV(p.x, p.y, p.z), { n: 3, gain: 0.16, rate: 0.8, ref: 1.5 }), 0.6);
      c.later(() => c.sound('act/j_stroke', VV(p.x, p.y, p.z), { n: 3, gain: 0.14, rate: 0.85, ref: 1.5 }), 1.2);
      if (cm.kind === 'dog') c.later(() => c.sound('r/v_pant', VV(cm.muzzle.x, cm.muzzle.y, cm.muzzle.z), { n: 11, gain: 0.25, rate: 1.7, ref: 2 }), 0.5);
      else c.later(() => camelSay(c, cm, cm.kind === 'goat' ? 1.1 : 0.7), 0.9);
      c.later(() => { st.busy = false; c.think(outbreak(c.G) && cm.kind === 'dog' ? 'It\'s shaking. It knows something\'s wrong.' : pick(petLines[cm.kind] || petLines.dog), 2.6); c.buff('calm', 40, { label: 'Calm', icon: cm.kind === 'dog' ? '🐕' : cm.kind === 'goat' ? '🐐' : '🫏', stamina: 1 }); }, 2.0);
    },
    reset(I) { I.state.busy = false; },
  });
  A.registerSpot({
    id: 'desert.animalFeed', map: 'desert', radius: 1.5, bias: -0.02, los: false,
    where: W => (W.critters || []).filter(cm => cm.feedable).map(cm => ({ x: cm.muzzle.x, z: cm.muzzle.z, y: cm.muzzle.y - cm.y0, yaw: 0, floorY: cm.y0,
      obj: hull(W.actDesert, 'box', cm.muzzle.x, cm.muzzle.y - 0.1, cm.muzzle.z, 0.3, 0.35, 0.45, cm.yaw), rec: { cm } })),
    label: c => 'Feed ' + c.rec.cm.name, sub: 'a handful of alfalfa',
    canUse: (G, P, c) => c.state.busy || !inFront(c, c.rec.cm) || !seenFrom(c, c.rec.cm.muzzle, 0.25) ? false : c.rec.cm.feed > 0 ? 'Still chewing.' : true,
    use(c) {
      const st = c.state, cm = c.rec.cm, S = c.S; st.busy = true; cm.feed = 5;
      c.face(cm.muzzle.x, cm.muzzle.z);
      const dx = cm.muzzle.x - S.pos.x, dz = cm.muzzle.z - S.pos.z, d = Math.hypot(dx, dz) || 1, k = Math.min(0.5, d * 0.5);
      const p = { x: S.pos.x + dx / d * k, y: cm.y0 + (cm.kind === 'donkey' ? 0.95 : 0.7), z: S.pos.z + dz / d * k };
      c.hands(1, p, { inT: 0.45, hold: 2.0, out: 0.4, curl: 0.7 });
      c.sound('r/rummage', VV(p.x, p.y, p.z), { n: 29, gain: 0.2, rate: 1.3, ref: 1.5 });
      c.later(() => c.sound('r/crunch', VV(p.x, p.y, p.z), { n: 7, gain: 0.2, rate: 0.9, ref: 1.5 }), 1.1);
      c.later(() => c.sound('r/crunch', VV(p.x, p.y, p.z), { n: 7, gain: 0.18, rate: 0.95, ref: 1.5 }), 1.7);
      c.later(() => { st.busy = false; c.think(cm.kind === 'goat' ? pick(['Gone in two bites. Now it wants my shoelace.', 'It ate the alfalfa and then the paper it was in.']) : pick(['Big yellow teeth. Gentle, though.', 'He chews like he\'s thinking about it.']), 2.6); }, 2.8);
      c.noise(c.at, 3);
    },
    reset(I) { I.state.busy = false; },
  });

  // ================================================================================================ styles (the haggle and jukebox panels)
  if (typeof document !== 'undefined' && !document.getElementById('zaDesertCss')) {
    const st = document.createElement('style'); st.id = 'zaDesertCss';
    st.textContent = `
.zaHag { width: 100%; display: flex; flex-direction: column; gap: 10px; }
.zaHag .zhItem { display: flex; flex-direction: column; gap: 4px; text-align: center; } .zaHag .zhItem b { font-size: 20px; color: #ffe3a6; } .zaHag .zhSay { font-style: italic; opacity: .9; min-height: 2.6em; }
.zaHag .zhNums { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; } .zaHag .zhNums > div { background: rgba(255,255,255,.06); border-radius: 6px; padding: 6px 4px; text-align: center; display: flex; flex-direction: column; }
.zaHag small { font-size: 11px; letter-spacing: .08em; opacity: .7; } .zaHag .zhNums b { font-size: 22px; } .zaHag b.z, .zaHag .mgb b.z { color: #ffd27a; font-size: .8em; }
.zaHag .zhPat { display: flex; align-items: center; gap: 8px; } .zaHag .zhBar { flex: 1; height: 8px; background: rgba(255,255,255,.1); border-radius: 4px; overflow: hidden; } .zaHag .zhPat i { display: block; height: 100%; transition: width .3s; }
.zaHag .zhRows { display: flex; flex-direction: column; gap: 8px; } .zaHag .zhRow { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; } .zaHag .zhRow .mgb { flex: 1 1 0; min-width: 72px; } .zaHag .zhR1 .mgb:first-child, .zaHag .zhR1 .mgb:last-child { flex: 0 0 64px; min-width: 56px; font-size: 26px; }
.zaHag .mgb:disabled, .zaJuke .mgb:disabled { opacity: .4; cursor: default; }
.zaJuke { width: 100%; display: flex; flex-direction: column; gap: 8px; } .zaJuke .zjHd { text-align: center; opacity: .85; } .zaJuke .zjList { display: flex; flex-direction: column; gap: 6px; }
.zaJuke .zjSong { display: flex; align-items: center; gap: 12px; text-align: left; } .zaJuke .zjK { flex: none; width: 34px; height: 34px; display: grid; place-items: center; border-radius: 50%; background: #c8302a; color: #fff; font-size: 14px; }
.zaJuke .zjT { display: flex; flex-direction: column; min-width: 0; } .zaJuke .zjT em { font-style: normal; font-size: 12px; opacity: .7; font-weight: 400; } .zaJuke .zjSong.on { border-color: #8fe08a; }
.zaJuke .zjRow { display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
@media (max-height: 460px) {
  .zaHag { gap: 5px; } .zaHag .zhItem b { font-size: 16px; } .zaHag .zhSay { min-height: 0; font-size: 13px; } .zaHag .zhNums > div { padding: 2px 4px; } .zaHag .zhNums b { font-size: 17px; }
  .zaHag .zhRow .mgb { min-height: 44px; padding: 4px 10px; font-size: 16px; } .zaHag .zhRows { flex-direction: row; gap: 6px; } .zaHag .zhRows > .zhRow { flex: 1 1 0; flex-wrap: nowrap; gap: 6px; } .zaHag .zhR1 .mgb:first-child, .zaHag .zhR1 .mgb:last-child { flex: 0 0 48px; min-width: 44px; }
  .zaJuke { gap: 4px; } .zaJuke .zjList { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; } .zaJuke .zjSong { min-height: 48px; padding: 4px 8px; font-size: 15px; } .zaJuke .zjK { width: 28px; height: 28px; }
}
`;
    document.head.appendChild(st);
  }
}
