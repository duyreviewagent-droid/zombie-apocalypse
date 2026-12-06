// ============================================================================================================
// js/act/base.js — [w9] BASE BUILDING: the use-button side of js/base.js (generators, traps, floodlights, the CB
// radio, solar panels, water filters). Two spots:
//   base.place — while you're placing something: where its see-through copy is ("Set the bear trap here"; red: why not)
//   base.obj   — the few placed things nearest you (they move with the things): start / refuel / carry a generator,
//                reset a sprung trap, pick things up, wind the decoy, tune the CB...
// ============================================================================================================
import * as BASE from '../base.js';

export default function setup(A) {
  BASE.init(A);
  const far = n => Array.from({ length: n }, () => ({ x: 1e5, z: 1e5, y: 0.4, floorY: 0, id: null }));
  A.registerSpot({
    id: 'base.place', map: '*', radius: 4.2, los: false, bias: -0.25,
    where: () => far(1),
    canUse: () => { const P = BASE._test.PL; return P ? (P.ok ? true : P.why || false) : false; },
    label: () => { const P = BASE._test.PL; if (!P) return ''; const D = BASE._test.DEF[P.k]; return D.roof ? 'Put the solar panel up on this roof' : D.trap ? `Set the ${D.name.toLowerCase()} here` : `Put the ${D.name.toLowerCase()} here`; },
    sub: () => (A.touch ? 'or tap ✕ to cancel' : 'turn to aim it · Esc cancels'),
    use: c => { BASE.placeNow(c); },
  });
  A.registerSpot({
    id: 'base.obj', map: '*', radius: 1.6, los: false, bias: 0.04,
    where: () => far(BASE._test.SLOTS),
    canUse: (G, P, c) => BASE.spot.canUse(G, P, c),
    label: c => BASE.spot.label(c), sub: c => BASE.spot.sub(c),
    use: c => BASE.spot.use(c),
  });
  A.tick(dt => {
    BASE.frame(dt);
    try { BASE.spotsFrame(A.find.spots('base.place'), A.find.spots('base.obj')); } catch (e) { console.error('[base] spots', e); }
    return true;
  });
}
