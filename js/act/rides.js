// ============================================================================================================
// js/act/rides.js — [w9] the one-button spots for js/rides.js: get on a skateboard, a kick scooter, a horse, the
// armored truck (and up to its turret), the ride-on mower; push a shopping cart (and let go of it); online, climb into
// a friend's cart or onto their truck's gun. The spots follow the rides as they move (rides.js spotsTick).
// Also builds Maple's little skate spot on the open lot north-west of home: a round grind rail and a low ledge.
// ============================================================================================================
import * as RIDES from '../rides.js';

export default function setup(A) {
  RIDES.setAct(A);
  const off = c => RIDES.offer(c.rec.R, c.rec.seat || 0, c.P) || {};
  A.registerSpot({
    id: 'rides.ride', map: '*', radius: 3.6, los: false,
    where: () => {
      const out = [];
      for (const R of RIDES.rides) {
        const p = RIDES.spotPoint(R, 0); out.push({ x: p.x, z: p.z, y: p.y, yaw: R.yaw, floorY: 0, R, seat: 0 });
        if (R.rk === 'armored') { const q = RIDES.spotPoint(R, 1); out.push({ x: q.x, z: q.z, y: q.y, yaw: R.yaw, floorY: 0, R, seat: 1 }); }
      }
      return out;
    },
    label: c => off(c).label || 'Ride it',
    sub: c => off(c).sub || '',
    canUse: (G, P, c) => !!RIDES.offer(c.rec.R, c.rec.seat || 0, P),
    bias: c => off(c).bias || 0,
    use: c => { RIDES.use(c.rec.R, c.rec.seat || 0, c.P); },
  });
  // ---- Maple's skate spot: on the open concrete of the lot north-west of home (a round grind rail and a low ledge;
  //      solid and vaultable — walk round them or hop them)
  A.onBuild('maple', K => {
    const { THREE } = K, M = K.MAT;
    // the rail: a round steel tube on two posts with base plates, 0.36 m up, 4 m long
    const rz = 43.6, ra = -70.2, rb = -66.2, ry = 0.36;
    K.xadd(new THREE.CylinderGeometry(0.03, 0.03, rb - ra, 14).rotateZ(Math.PI / 2), M.metal, K.mat4((ra + rb) / 2, ry - 0.03, rz));
    for (const px of [ra + 0.35, rb - 0.35]) { K.xadd(new THREE.CylinderGeometry(0.035, 0.035, ry - 0.03, 10), M.darkMetal, K.mat4(px, (ry - 0.03) / 2, rz)); K.xadd(new THREE.BoxGeometry(0.22, 0.02, 0.22), M.darkMetal, K.mat4(px, 0.01, rz)); }
    K.solid((ra + rb) / 2, rz, (rb - ra) / 2, 0.04, 0, ry, 'metal', 0, { vault: true });
    // the ledge: a long low concrete block with steel angle on its top edges (coping)
    const lx = -61.8, lz = 42.2, lhx = 1.6, lhz = 0.3, lh = 0.42;
    K.box(lx, 0, lz, lhx, lh, lhz, 0, 'concrete');
    for (const sz of [-1, 1]) K.xadd(new THREE.BoxGeometry(lhx * 2, 0.025, 0.025), M.metal, K.mat4(lx, lh - 0.012, lz + sz * (lhz - 0.012)));
    K.solid(lx, lz, lhx, lhz, 0, lh, 'concrete', 0, { vault: true });
  });
}
