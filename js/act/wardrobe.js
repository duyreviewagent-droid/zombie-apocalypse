// js/act/wardrobe.js — [life] shoes off at the door, shoes back on, carrying them about (the system: js/wardrobe.js).
//   ward.door       every family house: the shoe rack by the front door — "Take off your shoes" (or boots)
//   ward.shoes      your pair, where you left it — put them on, or pick them up (into your hand)
//   ward.self       at your feet while the pair's in your hand — put them on / into the pack / set them down
//                   (the pack's "Put them on" comes through here too, so the hands and the pose work the same)
import * as WARD from '../wardrobe.js';

/* [integ] both hands busy with something else (js/carry.js, the kitchen's plate / carton / bag, the wheelie bin) */
const handsFull = () => { try { const C = window.ZA_CARRY, K = window.ZA_KB, B = window.ZA_ACT && window.ZA_ACT.buffs; return !!((C && C.busy && C.busy()) || (K && K.carry) || (B && B.has && B.has('bin'))); } catch { return false; } };
export default function setup(A) {
  WARD.attach(A);
  A.registerSpot({
    id: 'ward.door', map: '*', radius: 1.6,
    where: W => (W.houses || []).map(H => { const d = WARD.doorSpot(W, H); return d && { x: d.x, z: d.z, y: d.y, yaw: d.yaw, floorY: d.floorY, rack: d, house: H }; }).filter(Boolean),
    label: () => WARD.feet() === 'boots' ? 'Take off your boots' : 'Take off your shoes',
    sub: () => 'leave them on the rack · quiet in socks',
    canUse: () => !WARD.isBusy() && WARD.feet() !== 'socks' && !(WARD.state().hand) && !handsFull(),
    use: c => { const d = c.rec.rack; WARD.takeOff(c, { x: c.spot.x, z: c.spot.z, fy: d.fy, yaw: d.yaw, rack: true }); },
  });
  A.registerSpot({
    id: 'ward.shoes', map: '*', radius: 1.4, where: [{ x: 1e5, z: 1e5, y: 0.3 }],
    label: () => `Your ${WARD.state().kind === 'boots' ? 'boots' : 'shoes'}`, sub: 'put them on · pick them up',
    canUse: () => WARD.canShoes() && (handsFull() ? 'My hands are full.' : true),
    use: c => WARD.pairMenu(c),
  });
  A.registerSpot({
    id: 'ward.self', map: '*', radius: 1.4, los: false, bias: 0.08, where: [{ x: 1e5, z: 1e5, y: 0.2 }],
    label: () => `Your ${WARD.state().kind === 'boots' ? 'boots' : 'shoes'} (in your hand)`, sub: c => c.touch ? 'put on · pack · set down' : 'put them on · pack them · set them down',
    canUse: () => WARD.canHand() && !handsFull(),
    use: c => { const it = WARD.takeIntent(); if (it && it.do === 'fromPack') WARD.fromPack(c, it.kind); else if (WARD.canHand()) WARD.handMenu(c); },
  });
}
