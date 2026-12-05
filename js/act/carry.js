// ============================================================================================================
// js/act/carry.js — [content] CARRYING: the use-button side of js/carry.js (see the API at the top of that file).
//   aim at a plate, a mug, a chair, a box ... → E / USE "Pick up the chair" (you kneel for low things, both arms
//   for heavy ones); while you carry it → E / USE "Put down here" on the ghost of it where you aim; G / THROW throws it.
// Only the few carryable things nearest you get a spot (they move with the things), so there's no prompt every metre.
// ============================================================================================================
import * as CARRY from '../carry.js';

export default function setup(A) {
  CARRY._init(A);
  const S = CARRY._spots, far = () => Array.from({ length: CARRY._test.SLOTS }, () => ({ x: 1e5, z: 1e5, y: 0.5, floorY: 0 }));
  A.registerSpot({ id: 'carry.pick', map: '*', radius: 1.7, where: far, label: S.pickLabel, sub: S.pickSub, canUse: (G, P, c) => S.pickCan(c), use: S.pickUse, bias: 0.02 });
  A.registerSpot({ id: 'carry.put', map: '*', radius: 2.8, los: false, where: () => [{ x: 1e5, z: 1e5, y: 0.5, floorY: 0 }], label: S.putLabel, sub: S.putSub, canUse: () => S.putCan(), use: S.putUse, bias: -0.12 });
  A.tick(dt => CARRY._frame(dt));
}
