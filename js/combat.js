// human-WAR — what happens when a weapon goes off: the shot (with spread, falloff and headshots), tracers,
// brass, impacts, bullets cracking past heads, grenades bouncing and cooking off, rockets with back-blast,
// explosions that throw people, and soldiers dying and dropping their guns.
import * as THREE from 'three';
import { C, emit } from './state.js';
import { WEAPONS, makeWeaponMesh, makeArrowMesh, SPECIALS } from './weapons.js';   // [content]
import { ITEM_ICON } from './icons.js';   // [content]
import { DEV } from './mobile.js';   // [content]
import { clamp, lerp, wrapPi } from './soldier.js';
import { hurtNPC } from './people.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tA = V(), tB = V(), tC = V(), tD = V(), tE = V();
const UP = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------- where a soldier can be hit
// spheres along the body, refreshed once a frame. Each is [bone, radius, part, child, t]: the centre sits t of the
// way from the bone to its child (so the middle of a forearm or a shin is covered, not just the joints)
const PARTS = [['Head', 0.125, 'head'], ['Neck', 0.075, 'body', 'Head', 0.6], ['Spine2', 0.2, 'body'], ['Spine1', 0.19, 'body'], ['Hips', 0.18, 'body']];
for (const sd of ['Left', 'Right']) PARTS.push(
  [sd + 'UpLeg', 0.12, 'legs', sd + 'Leg', 0.5], [sd + 'Leg', 0.1, 'legs'], [sd + 'Leg', 0.09, 'legs', sd + 'Foot', 0.5], [sd + 'Leg', 0.08, 'legs', sd + 'Foot', 0.82],
  [sd + 'Foot', 0.075, 'legs', sd + 'ToeBase', 0.45],
  [sd + 'Arm', 0.075, 'arms'], [sd + 'Arm', 0.065, 'arms', sd + 'ForeArm', 0.5], [sd + 'ForeArm', 0.07, 'arms'], [sd + 'ForeArm', 0.06, 'arms', sd + 'Hand', 0.5], [sd + 'Hand', 0.055, 'arms', sd + 'HandMiddle1', 0.5],
  // the gaps the first set left: shoulder caps, elbows, fingers, the upper inner thigh, toes and heels
  [sd + 'Shoulder', 0.08, 'body', sd + 'Arm', 0.7], [sd + 'Arm', 0.07, 'arms', sd + 'ForeArm', 0.92], [sd + 'Hand', 0.05, 'arms', sd + 'HandMiddle1', 1.6],
  [sd + 'UpLeg', 0.12, 'legs', sd + 'Leg', 0.15], [sd + 'Foot', 0.07, 'legs', sd + 'ToeBase', 1.0], [sd + 'Foot', 0.06, 'legs', sd + 'ToeBase', -0.35]);
const HEAD_OFF = new THREE.Vector3(0, 0.085, 0.025), tQ = new THREE.Quaternion(), tF = new THREE.Vector3();
export function refreshHitShapes(u) {
  if (!u.sph) u.sph = PARTS.map(() => ({ c: V(), r: 0, part: '' }));
  const B = u.s.B, k = u.sizeK || 1;
  // the whole body's matrices brought up to date once (not a walk up the bone chain for every sphere)
  (u.s.pivot || u.s.root).updateMatrixWorld(true);
  for (let i = 0; i < PARTS.length; i++) {
    const [b, r, part, ch, t] = PARTS[i], S = u.sph[i], bone = B[b];
    S.r = r * k; S.part = part;
    if (!bone) { S.r = 0; continue; }
    S.c.setFromMatrixPosition(bone.matrixWorld);
    if (i === 0) { bone.matrixWorld.decompose(tD, tQ, tF); S.c.add(tE.copy(HEAD_OFF).multiplyScalar(k).applyQuaternion(tQ)); continue; }   // the skull sits above and in front of the head joint, and tilts with it
    if (ch && B[ch]) { tE.setFromMatrixPosition(B[ch].matrixWorld); S.c.lerp(tE, t); }
  }
  u.chest = u.chest || V(); u.chest.copy(u.sph[2].c);
  u.head = u.head || V(); u.head.copy(u.sph[0].c);
  u.bound = u.bound || V(); u.bound.copy(u.sph[3].c);
  u.sphT = C.t;
}
// the point on a hit sphere's surface facing from (where a blade or bat actually meets the body)
export function sphereSurface(S, from, out = V()) { out.subVectors(from, S.c); const l = out.length() || 1; return out.multiplyScalar(Math.min(S.r, l) / l).add(S.c); }
function raySphere(o, d, c, r) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r;
  const h = b * b - cc; if (h < 0) return -1;
  const t = -b - Math.sqrt(h); return t > 0 ? t : -1;
}
export function rayUnits(o, d, maxT, skip = null, filter = null) {
  let best = maxT, hu = null, part = null, hs = null;
  const test = (u) => {
    if (u === skip || !u.sph) return;
    // being drawn doesn't decide whether a zombie is solid (culled behind the camera, it's still there); and a body
    // that has just gone down still stops shots for a few seconds while it falls (blood, no damage)
    if (u.zombie ? !u.active : !u.s.visible) return;
    if (!u.alive) { if (!(u.zombie && C.t - (u.deadAt || 0) < 3)) return; if (u.sphT !== C.t) refreshHitShapes(u); }
    if (filter && !filter(u)) return;
    // quick reject against a 1.2 m sphere round the body
    const bk = u.sizeK > 1.3 ? u.sizeK : 1;   // [boss] (a mini boss, a boss, The Zombie: the round-the-body test grows with it)
    const bt = raySphere(o, d, u.bound, 1.25 * bk);
    if (bt < 0 && tA.copy(o).sub(u.bound).lengthSq() > 1.6 * bk * bk) return;
    for (const S of u.sph) { if (S.r <= 0) continue; const t = raySphere(o, d, S.c, S.r); if (t > 0 && t < best) { best = t; hu = u; part = S.part; hs = S; } }
  };
  for (const u of C.units) test(u);
  // the townspeople and survivors have bodies too: a shot or a thrown bottle stops in them, it doesn't pass through
  if (C.npcs) for (const u of C.npcs) {
    if (u === skip || !u.alive || u.hidden || u.gone || !u.s.visible) continue;
    if (Math.abs(u.s.pos.x - o.x) > maxT + 2 || Math.abs(u.s.pos.z - o.z) > maxT + 2) continue;
    if (u.sphT !== C.t || !u.sph) refreshHitShapes(u);
    test(u);
  }
  return hu ? { t: best, unit: hu, part, sph: hs } : null;
}

// ---------------------------------------------------------------- firing
let shotN = 0;
const jit = (d, s, out) => {
  // a random direction inside a cone of half-angle ~s round d
  const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * s;
  const ax = tC.set(d.z, 0, -d.x); if (ax.lengthSq() < 1e-6) ax.set(1, 0, 0); ax.normalize();
  const ay = tD.crossVectors(d, ax).normalize();
  return out.copy(d).addScaledVector(ax, Math.cos(a) * r).addScaledVector(ay, Math.sin(a) * r).normalize();
};
// the real cone a shot leaves in (radians): main.js's crosshair should use this too, so the gap never lies.
// Moving and hip fire open it, crouching tightens it, fast follow-up shots bloom it (A.heat, weapons.js), and a
// scope only steadies a rifle you're holding still.
export function spreadOf(u) {
  const A = u.arms, W = A.W, moving = Math.min(1, u.s.speed / 3), crouch = u.s.crouchW > 0.5;
  let s;
  if (W.scope && A.aimW > 0.9 && u.isPlayer) s = W.aim * (1 + moving * 25) * (crouch ? 0.6 : 1);
  else s = lerp(W.hip, W.aim, A.aimW) * (1 + moving * (u.isPlayer ? 1.5 : 1)) * (crouch ? 0.7 : 1);
  if (W.auto) s += Math.min(0.025, (A.burst || 0) * 0.0018) * (A.aimW > 0.5 ? 0.6 : 1);
  s += Math.min(W.auto ? 0.025 : 0.02, A.heat || 0);
  return s;
}
// u fires its current weapon at the world point aim
export function fire(u, aim, { spreadMul = 1 } = {}) {
  const A = u.arms, W = A.W;
  const mz = A.muzzle(V());
  // hugging a wall: the muzzle can poke through it, so the shot starts from the chest side of the wall
  const chest = tA.copy(u.chest || u.s.pos).setY((u.chest ? u.chest.y : 1.3));
  const back = tB.subVectors(mz, chest); const bl = back.length();
  if (bl > 0.05) { back.divideScalar(bl); const h = C.world.ray(chest, back, bl); if (h) mz.copy(chest).addScaledVector(back, Math.max(0, h.t - 0.05)); }
  const dir = V().subVectors(aim, mz); if (dir.lengthSq() < 1e-6) dir.set(Math.sin(u.s.aimYaw), 0, Math.cos(u.s.aimYaw)); dir.normalize();
  const spread = spreadOf(u) * spreadMul;
  C.stats && u.isPlayer && C.stats.shots++;
  if (W.arrow || W.flare) { arsenalFire(u, A, W, mz, dir, spread); shotN++; return; }   // [content]
  if (W.rocket) {
    spawnRocket(u, mz, jit(dir, spread, V()));
    const back2 = V().copy(dir).negate();
    C.fx.backblast(V().copy(mz).addScaledVector(dir, -1.1), back2);
    C.fx.muzzle(mz, dir, 2.2);
  } else {
    const n = W.pellets || 1;
    // a shotgun's pellets that hit the same body land as one blow: one thump, one spray, one groan
    const agg = n > 1 ? new Map() : null; worldHits = 0;
    for (let i = 0; i < n; i++) shot(u, mz, jit(dir, spread, V()), W, i === 0, agg);
    if (agg) for (const [v, H] of agg) landHit(u, v, H.dmg, H.part, H.p, H.d, W, H.count);
    C.fx.muzzle(mz, dir, W.id === 'shotgun' ? 1.6 : W.id === 'sniper' ? 1.5 : W.id === 'pistol' ? 0.7 : 1, u.isPlayer || Math.random() < 0.5);
    // brass flies out to the right
    const g = A.gun;
    if (g && g.userData.eject && W.id !== 'shotgun' && W.id !== 'sniper') { const ep = V().copy(g.userData.eject).applyQuaternion(g.quaternion).add(g.position); const rd = V(-1, 0.4, -0.2).applyQuaternion(g.quaternion); C.fx.shell(ep, rd); }
  }
  C.SND.gun(W.snd, u.isPlayer ? null : mz);
  C.noises.push({ x: mz.x, z: mz.z, t: C.t, team: u.team, unit: u, loud: W.loud || 70 });
  shotN++;
}
const segClosest = (o, d, L, p) => { const t = clamp((p.x - o.x) * d.x + (p.y - o.y) * d.y + (p.z - o.z) * d.z, 0, L); return t; };
let worldHits = 0;
const PART_RANK = { head: 3, body: 2, arms: 1, legs: 1 };
function shot(u, o, d, W, first, agg = null) {
  const maxT = W.pellets ? W.range * 1.8 : W.range * 2.5;
  const wh = C.world.ray(o, d, maxT);
  let t = wh ? wh.t : maxT, hit = wh ? { kind: 'world', t, n: wh.n.clone(), mat: wh.mat, box: wh.box } : null;
  const uh = rayUnits(o, d, t, u);
  if (uh) { t = uh.t; hit = { kind: 'unit', t, unit: uh.unit, part: uh.part }; }
  const th = emit('rayTargets', o, d, t);
  if (th) { t = th.t; hit = { kind: 'target', t, target: th.target, local: th.local, n: th.n }; }
  // tracers: every third of yours, every other one of theirs
  const showTr = u.isPlayer ? (W.auto ? shotN % 3 === 0 : false) : Math.random() < 0.55;
  if (showTr && first) C.fx.tracer(V().copy(o).addScaledVector(d, 0.8), d, Math.max(0, t - 0.8), { w: u.isPlayer ? 0.8 : 1.1, len: u.team === 0 ? 3.5 : 4 });
  if (!hit) return;
  const p = V().copy(o).addScaledVector(d, t);
  if (hit.kind === 'world') {
    worldHits++;
    C.fx.impact(p, hit.n, hit.mat || 'dirt', W.id === 'sniper' ? 1.6 : W.pellets ? 0.5 : 1, hit.box ? { nohole: true } : null);   // [realism] (no hole left floating on a box that may break or move)
    if (W.pellets ? worldHits <= 2 : (first || Math.random() < 0.3)) C.SND.impact(p, hit.mat, W.pellets ? 0.6 : 1);
    if (hit.box) emit('hitBox', hit.box, W.dmg, u, p);
  } else if (hit.kind === 'unit') {
    const v = hit.unit;
    if (!v.alive) {   // a body still falling: it takes the round (blood, a wet thud), it doesn't die twice
      C.fx.blood(p, d, W.pellets ? 0.35 : 0.6); if (first || !W.pellets) C.SND.impact(p, hit.part === 'head' ? 'fleshHead' : 'flesh', 0.7);
      return;
    }
    // buckshot spreads and slows: worth little past ~40 m; bullets keep at least 55%
    const fall = W.pellets ? clamp(1 - (t - W.range * 0.4) / (W.range * 0.9), 0.1, 1) : clamp(1 - (t - W.range * 0.5) / (W.range * 1.5), 0.55, 1);
    const mult = hit.part === 'head' ? (W.id === 'sniper' ? 2.5 : 2.2) : hit.part === 'legs' ? 0.75 : hit.part === 'arms' ? 0.7 : 1;
    // the dead only really stop for a shot to the head
    const zm = v.zombie ? (hit.part === 'head' ? 4 : hit.part === 'legs' ? 0.6 : W.id === 'sniper' ? 0.9 : 0.55) : mult;   // [fix100] a rifle round still wrecks a body
    const dmg = W.dmg * zm * fall;
    if (agg) {
      const H = agg.get(v);
      if (!H) agg.set(v, { dmg, part: hit.part, p, d: V().copy(d), count: 1 });
      else { H.dmg += dmg; H.count++; if ((PART_RANK[hit.part] || 0) > (PART_RANK[H.part] || 0)) { H.part = hit.part; H.p = p; } }
    } else landHit(u, v, dmg, hit.part, p, d, W, 1);
  } else if (hit.kind === 'target') {
    emit('hitTarget', hit.target, p, d, W, u, hit.local);
  }
}
// one body takes the shot (or a shotgun's pellets, summed): damage, blood and the sound of it, once
function landHit(u, v, dmg, part, p, d, W, count) {
  const amt = count > 1 ? Math.min(2.2, 0.5 + count * 0.2) : part === 'head' ? 1.6 : 1;
  if (v.npc) {   // one of the townspeople: they feel it, and they let you know
    hurtNPC(v, dmg, u, { shot: true, part, weapon: W.id, dir: d, point: p });   // (people.js: how they react, and who saw it)
    C.fx.blood(p, d, amt * 0.8);
    C.SND.impact(p, part === 'head' ? 'fleshHead' : 'flesh', Math.min(1.6, 0.6 + count * 0.12));
    if (u && u.isPlayer && C.events.hitmarker) emit('hitmarker', v, !v.alive, part === 'head');
    if (u && !u.isPlayer && v.alive && v.say && (!v.ffT || C.t - v.ffT > 3)) { v.ffT = C.t; v.say(FF_LINES[Math.floor(Math.random() * FF_LINES.length)], 2.5); v.st = 'flee'; v.t = 0; v.threat = u; }
    return;
  }
  damage(v, dmg, u, { dir: d, part, weapon: W.id, point: p, knock: count > 1 ? 0.12 * Math.min(3, count) : W.id === 'sniper' ? 0.5 : 0.08 });
  C.fx.blood(p, d, amt);
  C.SND.impact(p, part === 'head' ? 'fleshHead' : 'flesh', count > 1 ? Math.min(1.6, 0.6 + count * 0.12) : 1);
}
const FF_LINES = ["WHOA! It's me! Don't shoot!", 'Hey! HEY! I\'m not one of them!', 'Watch where you\'re shooting!', 'Stop! I\'m alive!'];

// a melee swing that meets no body: does the blade or bat meet a wall, a fence, a car door? (main.js meleeLand calls
// this on a whiff) — material-correct thud, chips or sparks, a jolt up your arms. Returns the hit, or null.
export function meleeWorld(from, yaw, reach, W) {
  const d = tC.set(Math.sin(yaw), -0.15, Math.cos(yaw)).normalize();
  const h = C.world.ray(from, d, reach + 0.2); if (!h) return null;
  const p = V().copy(from).addScaledVector(d, h.t), mat = h.mat || 'concrete';
  C.fx.impact(p, h.n, mat, W.heavy ? 0.9 : 0.6, { nohole: true });
  if (W.blade && (mat === 'metal' || mat === 'barrel' || mat === 'concrete' || mat === 'brick' || mat === 'rock')) C.fx.sparks(p, W.heavy ? 14 : 8);
  C.SND.impact(p, mat, W.heavy ? 1.2 : 0.8);
  C.shake = Math.max(C.shake, 0.08);
  return { p, n: h.n, mat, box: h.box };
}

// ---------------------------------------------------------------- damage and death
export function damage(v, dmg, by, info = {}) {
  if (!v.alive || dmg <= 0) return;
  if (v.isPlayer && C.godMode) return;
  if (by && by.team === v.team && by !== v && !info.blast && !info.fire) return;
  if (v.dmgMod) { dmg = v.dmgMod(dmg, by, info); if (!(dmg > 0)) return; }   /* [content] a riot zombie's gear (zombies.js riotMod) */
  v.hp -= dmg; v.hurtT = 0; v.lastHitBy = by; v.lastHitT = C.t;
  if (by && by.isPlayer && v !== by && !info.fire) { C.stats.hits++; emit('hitmarker', v, v.hp <= 0, info.part === 'head'); }   // [fix100] burning isn't a hit you landed
  if (v.isPlayer) emit('playerHurt', dmg, info, by);
  if (v.hp <= 0) { kill(v, by, info); return; }
  emit('hurt', v, dmg, by, info);
}
export function kill(v, by, info = {}) {
  if (!v.alive) return;
  v.alive = false; v.hp = 0; v.s.dead = true; v.deadT = 0; v.deaths++; v.deadAt = C.t; v.s.fallYaw = null;
  const S = v.s, DD = S.acts.Death_D, DDd = DD ? DD.dur : 3;
  // already on the ground (or still getting up): finish it where it lies — never pop it back up to fall again
  const down = S.act === 'Death_D' || S.act === 'Hit_Knockback' || !!(v.z && v.z.down > 0);
  const rising = S.act === 'LayToIdle' && S.acts.LayToIdle && S.actTime() < S.acts.LayToIdle.dur * 0.6;
  if (S.up && S.ups[S.up]) { S.ups[S.up].target = 0; S.up = null; }
  v.diedDown = down || rising;   // (already on the floor when it died: no fall, no thud)
  S.deathRate = 1;
  if (down) { if (S.act !== 'Death_D') S.play('Death_D', { hold: true, from: DDd - 0.05, fade: 0.3 }); else if (DD && DD.t > DDd * 0.6) S.vel.set(0, 0, 0); }   // [corpse] (already flat on the floor: it doesn't slide off along it)
  else if (rising) S.play('Death_D', { hold: true, from: DDd * 0.7, fade: 0.35 });
  else {
    const head = info.part === 'head' && !info.blast;
    S.resetActs();
    // a head shot drops them like a switch was turned off (fast, with a nerve twitch); a body shot staggers them over
    const rate = head ? lerp(1.35, 1.55, Math.random()) : lerp(0.95, 1.2, Math.random());
    S.play('Death_D', { hold: true, fade: head ? 0.06 : 0.1, rate }); S.deathRate = rate;
    if (head && v.zombie) S.spasm = 0.6;
    if (info.dir) {   // pushed the way the shot was going; the body turns toward falling away from it over the fall (no snap)
      const d = info.dir;
      S.vel.set(d.x * (info.blast ? 0 : 1.2), 0, d.z * (info.blast ? 0 : 1.2));
      const want = Math.atan2(-d.x, -d.z) + (Math.random() - 0.5) * 0.6;
      S.fallYaw = clearFall(S, S.yaw + clamp(wrapPi(want - S.yaw), -0.7, 0.7));   // soldier.js eases yaw toward it while dead
    }
  }
  if (info.fling) v.s.fly = info.fling;
  if (v.arms) { v.arms.throwT = -1; v.arms.reloadT = -1; v.arms.hideAll(); }
  if (by && by !== v) by.kills++;
  emit('kill', v, by, info);
}
// the body falls back (away from where it faces): if a wall, a table or a car is where it would land, try turning a
// little either way, then further, so it doesn't lie folded through the furniture
const FALL_TRY = [0, 0.5, -0.5, 1.0, -1.0, 1.6, -1.6, Math.PI];
function clearFall(S, yaw) {
  const Wd = C.world; if (!Wd || !Wd.ray) return yaw;
  const p = S.pos;
  for (const a of FALL_TRY) {
    const y = yaw + a; tD.set(-Math.sin(y), 0, -Math.cos(y));
    let ok = true;
    for (const h of [0.35, 0.8]) { tE.set(p.x, (p.gy ?? p.y ?? 0) + h, p.z); if (Wd.ray(tE, tD, 1.65)) { ok = false; break; } }
    if (ok) return y;
  }
  return yaw;
}
function dropGun(v) {
  const g = v.arms.drop(); if (!g) return;
  C.droppedGuns.push({ g, v: V().set((Math.random() - 0.5) * 1.5, 1 + Math.random(), (Math.random() - 0.5) * 1.5), w: V().set((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6), t: 0, owner: v });
}
export function updateDropped(dt) {
  for (let i = C.droppedGuns.length - 1; i >= 0; i--) {
    const D = C.droppedGuns[i]; D.t += dt;
    if (!D.rest) {
      D.v.y -= 9.8 * dt; D.g.position.addScaledVector(D.v, dt);
      D.g.rotation.x += D.w.x * dt; D.g.rotation.y += D.w.y * dt; D.g.rotation.z += D.w.z * dt;
      if (D.g.position.y < 0.05) { D.g.position.y = 0.05; D.v.y *= -0.3; D.v.x *= 0.5; D.v.z *= 0.5; D.w.multiplyScalar(0.4); if (D.t > 0.25 && Math.abs(D.v.y) < 0.6) { D.rest = true; D.g.rotation.set(0, D.g.rotation.y, Math.PI / 2 * (Math.random() < 0.5 ? 1 : -1)); D.g.position.y = 0.04; C.SND.mech('bounce', D.g.position); } }
    }
    if (!D.owner.arms.dropped) { C.droppedGuns.splice(i, 1); }   // picked back up on respawn
  }
}

// ---------------------------------------------------------------- explosions
export function explode(pos, power, owner, { weapon = 'grenade', silent = false } = {}) {
  const R = 7.5 * power;
  C.fx.explosion(pos, power, { mat: C.world.groundKind(pos.x, pos.z) });
  if (!silent) C.SND.explosion(pos, power);
  C.world.crater(pos.x, pos.z, 1.4 + power * 1.4);
  const from = V().copy(pos); from.y = Math.max(0.3, pos.y + 0.3);
  for (const u of C.units) {
    if (!u.alive) continue;
    const c = u.chest || u.s.pos;
    const d = c.distanceTo(pos);
    if (d > R) continue;
    if (d > 1.5 && !C.world.los(from, c)) continue;
    if (owner && u.team === owner.team && u !== owner && u.team !== 2) continue;   // your own side's blasts don't hurt your squad
    const k = Math.pow(1 - d / R, 1.25);
    const dir = V().subVectors(c, pos).setY(0).normalize();
    const sp = 3 + k * 8;
    damage(u, (WEAPONS[weapon]?.dmg || 160) * power * k, owner, { blast: true, dir, weapon, fling: { vx: dir.x * sp, vy: 2.5 + k * 5, vz: dir.z * sp }, point: c });
    if (u.alive && k > 0.2) u.s.playUp('Hit_Chest', { rate: 1.3, fade: 0.05, fadeAt: 0.5 });
  }
  // dead bodies near the blast get thrown too
  for (const u of C.units) {
    if (u.alive || u.s.fly) continue;
    const d = u.s.pos.distanceTo(pos); if (d > R * 0.6 || u.deadT > 8) continue;
    const k = 1 - d / (R * 0.6), dir = V().subVectors(u.s.pos, pos).setY(0).normalize();
    u.s.fly = { vx: dir.x * (2 + k * 6), vy: 1.5 + k * 4, vz: dir.z * (2 + k * 6) };
  }
  emit('explosion', pos, power, owner, R);
  // the camera feels it
  const P = C.player;
  if (P) { const d = (P.chest || P.s.pos).distanceTo(pos); C.shake = Math.max(C.shake, clamp(1.4 * power * (1 - d / 45), 0, 1.6)); C.flash = Math.max(C.flash, clamp(0.5 * (1 - d / 20), 0, 0.5)); }
  C.noises.push({ x: pos.x, z: pos.z, t: C.t, team: owner ? owner.team : -1, unit: owner, loud: 90 });
}

// ---------------------------------------------------------------- grenades
const gMeshes = [];
function grenadeMesh() {
  let m = gMeshes.find(x => !x.userData.busy);
  if (!m) { m = makeWeaponMesh('grenade'); C.scene.add(m); gMeshes.push(m); }
  m.userData.busy = true; m.visible = true; m.userData.ring.visible = false;
  return m;
}
export function throwGrenade(u, from, vel, fuse = 3.2) {
  const m = grenadeMesh();
  m.position.copy(from);
  C.grenades.push({ m, p: m.position, v: vel.clone(), fuse, owner: u, bounced: 0, w: V().set(Math.random() * 10, Math.random() * 10, Math.random() * 10) });
  C.SND.mech('spoon', from);
  emit('grenadeThrown', u, from, vel);
}
// velocity to land a grenade at target (lob), limited throw speed
export function lobVelocity(from, target, maxV = 17) {
  const dx = target.x - from.x, dz = target.z - from.z, dy = target.y - from.y, h = Math.hypot(dx, dz);
  const g = 9.8;
  // try a 35–50° arc that reaches; fall back to max range at 42°
  for (const ang of [0.6, 0.72, 0.85]) {
    const c = Math.cos(ang), s = Math.sin(ang);
    const denom = 2 * c * c * (h * Math.tan(ang) - dy);
    if (denom <= 0) continue;
    const v = Math.sqrt(g * h * h / denom);
    if (v <= maxV) return V().set(dx / h * c * v, s * v, dz / h * c * v);
  }
  const ang = 0.73; return V().set(dx / (h || 1) * Math.cos(ang) * maxV, Math.sin(ang) * maxV, dz / (h || 1) * Math.cos(ang) * maxV);
}
export function updateGrenades(dt) {
  for (let i = C.grenades.length - 1; i >= 0; i--) {
    const G = C.grenades[i];
    G.fuse -= dt;
    const sub = 3;
    for (let s = 0; s < sub; s++) {
      const h = dt / sub;
      G.v.y -= 9.8 * h; G.p.addScaledVector(G.v, h);
      if (G.p.y < 0.04) { G.p.y = 0.04; if (G.v.y < -1.5) bounce(G); G.v.y *= -0.32; G.v.x *= 0.62; G.v.z *= 0.62; }
      // walls
      for (const b of C.world.boxes) {
        if (b.pass || G.p.y > b.y1 || G.p.y < b.y0) continue;
        const dx = G.p.x - b.x, dz = G.p.z - b.z; if (dx * dx + dz * dz > (b.r + 0.3) ** 2) continue;
        const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
        const px = b.hx + 0.04 - Math.abs(lx), pz = b.hz + 0.04 - Math.abs(lz), py = b.y1 + 0.04 - G.p.y;
        if (px <= 0 || pz <= 0) continue;
        const vlx = G.v.x * b.c - G.v.z * b.s, vlz = G.v.x * b.s + G.v.z * b.c;
        let nlx = vlx, nlz = vlz, nx = lx, nz = lz;
        if (py < px && py < pz && G.v.y < 0) { G.p.y = b.y1 + 0.04; G.v.y *= -0.3; G.v.x *= 0.6; G.v.z *= 0.6; bounce(G); continue; }
        if (px < pz) { nx = Math.sign(lx) * (b.hx + 0.04); nlx = -vlx * 0.35; } else { nz = Math.sign(lz) * (b.hz + 0.04); nlz = -vlz * 0.35; }
        G.p.x = b.x + nx * b.c + nz * b.s; G.p.z = b.z - nx * b.s + nz * b.c;
        G.v.x = nlx * b.c + nlz * b.s; G.v.z = -nlx * b.s + nlz * b.c;
        bounce(G);
      }
    }
    const sp = G.v.length();
    G.m.rotation.x += G.w.x * dt * Math.min(1, sp / 3); G.m.rotation.z += G.w.z * dt * Math.min(1, sp / 3);
    if (G.fuse <= 0) {
      C.grenades.splice(i, 1); G.m.visible = false; G.m.userData.busy = false;
      explode(V().copy(G.p).setY(Math.max(0.1, G.p.y)), 1, G.owner, { weapon: 'grenade' });
    }
  }
}
function bounce(G) { if (G.v.length() > 1.2) C.SND.mech('bounce', G.p); G.bounced++; }

// ---------------------------------------------------------------- rockets
let rMeshes = [];
const rD = new THREE.Vector3();
export function spawnRocket(u, from, dir) {
  let m = rMeshes.find(x => !x.userData.busy);
  if (!m) {
    m = new THREE.Group();
    const src = makeWeaponMesh('rpg').userData.rocketMesh;
    const rk = src.clone(true); rk.position.set(0, 0, 0); m.add(rk);
    C.scene.add(m); rMeshes.push(m);
  }
  m.userData.busy = true; m.visible = true; m.position.copy(from);
  C.rockets.push({ m, p: m.position, v: V().copy(dir).multiplyScalar(62), owner: u, life: 6, sndT: 0 });
}
export function updateRockets(dt) {
  for (let i = C.rockets.length - 1; i >= 0; i--) {
    const R = C.rockets[i];
    R.life -= dt;
    R.v.y -= 1.2 * dt;
    const step = R.v.length() * dt, d = rD.copy(R.v).normalize();
    let hitT = step, boom = false;
    const wh = C.world.ray(R.p, d, step); if (wh) { hitT = wh.t; boom = true; }
    const uh = rayUnits(R.p, d, hitT, R.owner); if (uh) { hitT = uh.t; boom = true; }
    const th = emit('rayTargets', R.p, d, hitT); if (th) { hitT = th.t; boom = true; }
    R.p.addScaledVector(d, hitT);
    R.m.lookAt(tB.copy(R.p).add(d));
    C.fx.rocketTrail(R.p, d);
    R.sndT -= dt; if (R.sndT <= 0) { R.sndT = 0.2; C.SND.rocketFly(R.p); }
    if (boom || R.life <= 0) {
      C.rockets.splice(i, 1); R.m.visible = false; R.m.userData.busy = false;
      if (uh) damage(uh.unit, 120, R.owner, { weapon: 'rpg', dir: d.clone(), part: 'body' });
      explode(V().copy(R.p).addScaledVector(d, -0.2), 1.25, R.owner, { weapon: 'rpg' });
    }
  }
}

// ================================================================ [content] the new arsenal in the world: bolts and
// arrows that fly on a real arc, stick in what they hit and can be pulled back out; red flares that light the street and
// draw the dead; firecrackers that pop for a few seconds where they land. main.js calls arsenalInit once at load,
// arsenalTick every frame, arsenalKey / arsenalUse / arsenalSlot for keys, the pack and the HUD. Online: each shot is
// sent as an 'ars' event so the others see it fly (their copies do no damage and make no noise: the host's dead
// already heard the real one through MP.noise).
let AE = null, lastRun = null;
const ARW = [], FLR = [], FCK = [], FL_LIGHTS = [];
const MAX_ARW = DEV.mobile ? 14 : 28;
const ZF = new THREE.Vector3(0, 0, 1), qT = new THREE.Quaternion();
const BONES = ['Head', 'Neck', 'Spine2', 'Spine1', 'Hips', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm'];
const HARD = new Set(['metal', 'barrel', 'concrete', 'brick', 'rock', 'glass', 'road', 'asphalt', 'tile', 'stone', 'car']);
const SOFTG = new Set(['grass', 'dirt', 'mud', 'sand', 'leaves', 'mulch', 'soil', 'gravel', 'field', 'clay']);
const AMMO_NAME = { bolts: ['bolt', 'bolts'], arrows: ['arrow', 'arrows'] };
const r2 = x => Math.round(x * 100) / 100;
const clip = (n, p, o) => { try { const A = AE && AE.ACT && (AE.ACT.default || AE.ACT).A; return A ? A.sound(n, p, o) : null; } catch (e) { return null; } };
const online = () => { try { return !!(AE && AE.MP && AE.MP.on && AE.MP.on()); } catch (e) { return false; } };
function send(data) { if (!online()) return; try { AE.MP.NETMOD.event('ars', data); } catch (e) { } }
const gyAt = (x, z, y = 50) => (C.world && C.world.groundY ? C.world.groundY(x, z, y) : 0) || 0;
function rm(o) { if (o && o.parent) o.parent.remove(o); }

export function arsenalInit(E) {
  const again = !!AE; AE = E;
  if (again) return;   // (a second load: everything below is already set up)
  C.ars = { sfx, throwIt: throwCracker };
  for (let i = 0; i < (DEV.mobile ? 2 : 3); i++) { const L = new THREE.PointLight(0xff2c14, 0, 30, 1.5); L.position.set(0, -50, 0); E.world.addLight(L); FL_LIGHTS.push({ l: L, busy: null }); }   // pooled (world.js)
  try { const NET = E.MP && E.MP.NETMOD; if (NET && NET.on) NET.on('event', m => { const d = m && m.d; if (d && d.type === 'ars' && d.data && m.from !== NET.localId) remoteArs(d.data); }); } catch (e) { }
  if (E.ACT && E.setupCrates) { try { E.setupCrates(E.ACT, E); } catch (e) { console.error('[content] crates', e); } }
}
// the bow's and the crossbow's own sounds (weapons.js Arms routes its events here first: true = handled)
function sfx(type, arms, d) {
  if (!AE) return false;
  const mine = C.player && arms === C.player.arms, pos = mine ? null : arms.sol.pos;
  if (!mine && (!arms.sol.visible || (C.player && arms.sol.pos.distanceTo(C.player.s.pos) > 25))) return type === 'draw' || type === 'letdown' || type === 'nock' || type === 'flareOpen' || type === 'flareShut';
  if (type === 'draw') { clip('act/creak', pos, { n: 2, gain: 0.32, rate: 1.7, ref: 1.5 }); return true; }
  if (type === 'letdown') { clip('act/creak', pos, { n: 2, gain: 0.2, rate: 1.2, ref: 1.5 }); return true; }
  if (type === 'nock') { C.SND.mech('shell', pos); return true; }
  if (type === 'flareOpen') { C.SND.mech('magOut', pos); return true; }
  if (type === 'flareShut') { C.SND.mech('magIn', pos); return true; }
  if (type === 'charge' && arms.W && arms.W.id === 'crossbow') { clip('act/m_scrape', pos, { n: 6, gain: 0.3, rate: 1.5, ref: 1.5 }); C.SND.mech('charge', pos); return true; }
  return false;
}
// fire(): a bolt, an arrow or a flare leaves the weapon
function arsenalFire(u, A, W, mz, dir, spread) {
  const mine = !!u.isPlayer, pos = mine ? null : mz;
  if (W.arrow) {
    const pw = W.draw ? clamp(A.drawPower || 1, 0.3, 1) : 1;
    const d = jit(dir, spread * (W.draw ? lerp(3, 1, pw) : 1), V());
    const v = d.multiplyScalar(W.speed * lerp(0.5, 1, pw));
    spawnArrow({ kind: W.arrow, ammo: W.ammo, wid: W.id, p: mz, v, dmg: W.dmg * lerp(0.4, 1, pw), owner: u });
    if (W.id === 'crossbow') { C.SND.impact(mz, 'wood', 1.2, true); C.SND.mech('dry', pos); C.SND.swing(0.45, pos); }
    else { C.SND.impact(mz, 'cloth', 0.9, true); C.SND.swing(0.3 * pw, pos); }
    if (mine) send({ k: 'a', w: W.arrow, p: [r2(mz.x), r2(mz.y), r2(mz.z)], v: [r2(v.x), r2(v.y), r2(v.z)] });
  } else {
    const d = jit(dir, spread, V()), v = d.multiplyScalar(W.speed || 46);
    spawnFlare({ p: mz, v, owner: u });
    C.fx.muzzle(mz, dir, 0.75, true); C.SND.gun('pistol', pos);
    if (mine) send({ k: 'f', p: [r2(mz.x), r2(mz.y), r2(mz.z)], v: [r2(v.x), r2(v.y), r2(v.z)] });
  }
  C.noises.push({ x: mz.x, z: mz.z, t: C.t, team: u.team, unit: u, loud: W.loud || 5 });
}
function remoteArs(D) {
  const p = V(...(D.p || [0, 0, 0])), v = V(...(D.v || [0, 0, 0]));
  if (D.k === 'a') { spawnArrow({ kind: D.w === 'bolt' ? 'bolt' : 'arrow', p, v, dmg: 0, ghost: true }); C.SND.swing(0.3, p); }
  else if (D.k === 'f') { spawnFlare({ p, v, ghost: true }); C.fx.muzzle(p, v.clone().normalize(), 0.75, true); }
  else if (D.k === 'c') spawnCracker({ p, v, ghost: true });
}

// ---------------------------------------------------------------- bolts and arrows
function spawnArrow(o) {
  while (ARW.length >= MAX_ARW) { const i = ARW.findIndex(a => a.st !== 'fly'); const a = ARW.splice(i < 0 ? 0 : i, 1)[0]; rm(a.m); }
  const m = makeArrowMesh(o.kind); C.scene.add(m);
  const A = { ...o, m, p: o.p.clone(), v: o.v.clone(), t: 0, st: 'fly', L: m.userData.len, d: o.v.clone().normalize() };
  place(A); ARW.push(A);
}
function place(A) { A.m.quaternion.setFromUnitVectors(ZF, A.d); A.m.position.copy(A.p).addScaledVector(A.d, -A.L); }
const nearestBone = (u, p) => { const B = u.s.B; let best = null, bd = 1e9; for (const n of BONES) { const b = B[n]; if (!b) continue; b.getWorldPosition(tE); const dd = tE.distanceToSquared(p); if (dd < bd) { bd = dd; best = b; } } return best; };
function arrowHitUnit(A, uh, d) {
  const v = uh.unit, part = uh.part, p = V().copy(A.p).addScaledVector(d, uh.t);
  if (!A.ghost && A.owner) {
    if (v.npc) hurtNPC(v, A.dmg * (part === 'head' ? 1.6 : 0.7), A.owner, { shot: true, part, weapon: A.wid, dir: d, point: p });
    else if (v.alive) { const zm = v.zombie ? (part === 'head' ? 4 : part === 'legs' ? 0.5 : 0.65) : part === 'head' ? 2 : part === 'legs' ? 0.75 : 1; damage(v, A.dmg * zm, A.owner, { dir: d, part, weapon: A.wid, point: p, knock: 0.25 }); }
  }
  C.fx.blood(p, d, part === 'head' ? 0.9 : 0.6); C.SND.impact(p, part === 'head' ? 'fleshHead' : 'flesh', 0.9);
  if (Math.random() < 0.12 || v.npc) { rmArrow(A); return; }   // snapped in the body (and never left in a living neighbour)
  A.p.copy(p).addScaledVector(d, 0.12); place(A);
  const bone = nearestBone(v, p);
  if (bone) { bone.attach(A.m); A.st = 'body'; A.unit = v; A.t = 0; } else { A.st = 'drop'; A.v.set(0, 0, 0); }
}
function arrowHitWorld(A, wh, d) {
  const p = V().copy(A.p).addScaledVector(d, wh.t), mat = wh.mat || 'wood';
  C.fx.impact(p, wh.n, mat, 0.35, { nohole: true }); C.SND.impact(p, mat, 0.8);
  if (!A.ghost && wh.box) emit('hitBox', wh.box, A.dmg * 0.4, A.owner, p);
  if (HARD.has(mat) || wh.box) {
    if (Math.random() < 0.3) { C.fx.sparks(p, 6); rmArrow(A); return; }   // shattered on the hard stuff
    A.st = 'drop'; A.p.copy(p).addScaledVector(wh.n, 0.05); const vn = A.v.dot(wh.n); A.v.addScaledVector(wh.n, -2 * vn).multiplyScalar(0.18); A.t = 0; return;
  }
  A.p.copy(p).addScaledVector(d, 0.08); place(A); A.st = 'stuck'; A.t = 0;   // it went in: quivering
}
function rmArrow(A) { const i = ARW.indexOf(A); if (i >= 0) ARW.splice(i, 1); rm(A.m); }
function lieFlat(A) { const gy = gyAt(A.p.x, A.p.z, A.p.y + 0.5); const yaw = Math.atan2(A.d.x, A.d.z); A.d.set(Math.sin(yaw), 0, Math.cos(yaw)); A.p.y = gy + 0.012; place(A); A.m.rotateZ(Math.random() * 6.28); A.st = 'ground'; }
function updateArrows(dt) {
  const P = C.player;
  for (let i = ARW.length - 1; i >= 0; i--) {
    const A = ARW[i]; A.t += dt;
    if (A.st === 'fly') {
      const sp = A.v.length(), step = sp * dt; A.d.copy(A.v).divideScalar(sp || 1);
      const wh = C.world.ray(A.p, A.d, step);
      const gy = gyAt(A.p.x, A.p.z, A.p.y + 0.5), ny = A.p.y + A.v.y * dt;
      const gT = ny <= gy + 0.01 && A.v.y < 0 ? clamp((A.p.y - gy) / Math.max(1e-4, -A.v.y * dt), 0, 1) * step : null;
      const lim = Math.min(wh ? wh.t : step, gT ?? step);
      const uh = rayUnits(A.p, A.d, lim + 0.01, A.owner || C.player || null);
      if (uh) arrowHitUnit(A, uh, A.d.clone());
      else if (wh && (gT == null || wh.t <= gT)) arrowHitWorld(A, wh, A.d.clone());
      else if (gT != null) {
        A.p.addScaledVector(A.d, gT); const mat = C.world.groundKind ? C.world.groundKind(A.p.x, A.p.z, A.p.y) : 'dirt';
        C.SND.impact(A.p, mat, 0.5); C.fx.dust && C.fx.dust(A.p, 3);
        if (SOFTG.has(mat) || !HARD.has(mat) && Math.random() < 0.6) { A.p.addScaledVector(A.d, 0.1); place(A); A.st = 'stuck'; A.t = 0; }
        else lieFlat(A);
      } else {
        A.p.addScaledVector(A.v, dt); A.v.y -= 9.8 * dt; A.v.multiplyScalar(1 - 0.02 * dt);
        A.d.copy(A.v).normalize(); place(A);
        if (A.t > 6) { rmArrow(A); continue; }
      }
    } else if (A.st === 'drop') {
      A.v.y -= 9.8 * dt; A.p.addScaledVector(A.v, dt); A.m.position.addScaledVector(A.v, dt); A.m.rotateX(dt * 6);
      if (A.p.y <= gyAt(A.p.x, A.p.z, A.p.y + 0.5) + 0.02 || A.t > 3) { if (A.t > 0.05) C.SND.shellLand(A.p, true); lieFlat(A); }
    } else if (A.st === 'stuck') {
      if (A.t < 0.45) { const w = Math.sin(A.t * 70) * 0.03 * (1 - A.t / 0.45); A.m.quaternion.setFromUnitVectors(ZF, A.d); A.m.rotateX(w); A.m.rotateY(w * 0.6); }
    } else if (A.st === 'body') {
      const u = A.unit; if (u && !u.alive) A.sawDead = true;
      const gone = !u || (u.zombie ? !u.active : (u.gone || !u.s.visible)) || A.t > 90 || (A.sawDead && u.alive);   /* (a pooled zombie woken again: the bolt falls out of the old body, it doesn't ride the new one) */
      if (gone || (u.s.fly && !u.alive && A.t > 0.5)) { C.scene.attach(A.m); A.m.getWorldPosition(A.p); A.d.set(0, 0, 1).applyQuaternion(A.m.getWorldQuaternion(qT)); A.p.addScaledVector(A.d, A.L); A.v.set(0, 0, 0); A.st = 'drop'; A.t = 0; A.unit = null; }
    }
    // walk over it (or stand by the body) to pull it out: back in your quiver
    if (!A.ghost && A.ammo && P && P.alive && A.st !== 'fly' && A.st !== 'drop' && !(A.st === 'body' && A.unit && A.unit.alive) && (A.st !== 'stuck' || A.t > 0.4)) {
      A.m.getWorldPosition(tD); tD.addScaledVector(A.st === 'body' ? tE.set(0, 0, 0) : A.d, A.L * 0.5);
      const S = P.s, dy = tD.y - (S.gy ?? S.pos.y ?? 0);
      if (Math.abs(tD.x - S.pos.x) < 1.3 && Math.abs(tD.z - S.pos.z) < 1.3 && Math.hypot(tD.x - S.pos.x, tD.z - S.pos.z) < 1.25 && dy > -0.6 && dy < 2.1) {
        const G = AE.G; G.inv[A.ammo] = (G.inv[A.ammo] || 0) + 1; rmArrow(A);
        PICK.n++; PICK.id = A.ammo; PICK.t = 0.35; C.SND.pickup('ammo');
      }
    }
  }
}
const PICK = { n: 0, id: null, t: 0 };

// ---------------------------------------------------------------- flares
let flareTex = null;
function flareGlowTex() {
  if (flareTex) return flareTex;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,240,220,1)'); gr.addColorStop(0.18, 'rgba(255,120,80,0.95)'); gr.addColorStop(0.45, 'rgba(255,40,20,0.35)'); gr.addColorStop(1, 'rgba(255,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64); flareTex = new THREE.CanvasTexture(c); flareTex.colorSpace = THREE.SRGBColorSpace; return flareTex;
}
let flareCase = null;
function flareMesh() {
  const g = new THREE.Group();
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareGlowTex(), color: 0xffffff, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false }));
  sp.scale.set(0.9, 0.9, 1); g.add(sp); g.userData.sp = sp;
  if (!flareCase) flareCase = { geo: new THREE.CylinderGeometry(0.012, 0.012, 0.07, 10), mat: new THREE.MeshStandardMaterial({ color: 0x9a1a10, roughness: 0.7, emissive: 0x401000, emissiveIntensity: 0.5 }) };
  const cs = new THREE.Mesh(flareCase.geo, flareCase.mat); cs.rotation.z = Math.PI / 2; cs.visible = false; g.add(cs); g.userData.cs = cs;
  C.scene.add(g); return g;
}
function spawnFlare(o) {
  if (FLR.length >= 4) killFlare(FLR[0]);
  const L = FL_LIGHTS.find(x => !x.busy) || FL_LIGHTS.reduce((a, b) => ((a.busy && a.busy.t) || 0) > ((b.busy && b.busy.t) || 0) ? a : b);
  const F = { ...o, p: o.p.clone(), v: o.v.clone(), t: 0, life: 24, st: 'fly', m: flareMesh(), L, sndT: 0, noiseT: 0.3, smokeT: 0 };
  if (L.busy) L.busy.L = null; L.busy = F;
  F.m.position.copy(F.p); FLR.push(F);
}
function killFlare(F) { const i = FLR.indexOf(F); if (i >= 0) FLR.splice(i, 1); rm(F.m); F.m.traverse(o => { if (o.isSprite) o.material.dispose(); }); if (F.L && F.L.busy === F) { F.L.busy = null; F.L.l.intensity = 0; } if (F.loop) F.loop.stop(0.4); }
function updateFlares(dt) {
  for (let i = FLR.length - 1; i >= 0; i--) {
    const F = FLR[i]; F.t += dt;
    const fade = clamp((F.life - F.t) / 3, 0, 1), fl = 0.75 + Math.random() * 0.35;
    if (F.st === 'fly') {
      const sp = F.v.length(), step = sp * dt, d = V().copy(F.v).divideScalar(sp || 1);
      const wh = C.world.ray(F.p, d, step);
      const uh = !F.ghost && F.owner ? rayUnits(F.p, d, wh ? wh.t : step, F.owner) : null;
      if (uh && uh.unit.alive) {
        const v = uh.unit;
        if (v.npc) hurtNPC(v, 25, F.owner, { shot: true, part: uh.part, weapon: 'flaregun', dir: d.clone(), point: F.p.clone() });
        else { damage(v, 30, F.owner, { dir: d.clone(), part: uh.part, weapon: 'flaregun', point: F.p.clone(), knock: 0.4 }); if (v.alive && v.zombie) { v.burn = 4; v.burnD = v.deaths; v.burnAcc = 0; } }
        C.SND.impact(F.p, 'flesh', 0.8); F.v.multiplyScalar(-0.1);
      } else if (wh) { F.p.addScaledVector(d, Math.max(0, wh.t - 0.05)); const vn = F.v.dot(wh.n); F.v.addScaledVector(wh.n, -1.6 * vn).multiplyScalar(0.3); C.SND.impact(F.p, wh.mat || 'concrete', 0.6); C.fx.sparks(F.p, 8); if (wh.n.y > 0.6 && F.v.length() < 3) { F.st = 'burn'; F.m.userData.cs.visible = true; F.loop = clip('act/j_sizzle.mp3', F.p.clone(), { loop: true, gain: 0.55, ref: 3 }); } }   // (a roof, a car)
      else { F.p.addScaledVector(F.v, dt); F.v.y -= 9.8 * 0.8 * dt; F.v.multiplyScalar(1 - 0.12 * dt); }
      const gy = gyAt(F.p.x, F.p.z, F.p.y + 0.5);
      if (F.p.y <= gy + 0.04) { F.p.y = gy + 0.04; if (Math.abs(F.v.y) > 2) { F.v.y *= -0.25; F.v.x *= 0.5; F.v.z *= 0.5; } else { F.st = 'burn'; F.m.userData.cs.visible = true; F.m.userData.cs.rotation.y = Math.random() * 6; F.loop = clip('act/j_sizzle.mp3', F.p.clone(), { loop: true, gain: 0.55, ref: 3 }); } }
      if (Math.random() < (DEV.mobile ? 0.5 : 0.9)) C.fx.sparks(F.p, 2);
    } else {
      F.smokeT -= dt; if (C.fx.flare && Math.random() < (DEV.mobile ? 0.5 : 1)) C.fx.flare(F.p, 1);   /* [design] the red jet and its pink-lit plume */
      if (F.smokeT <= 0) { F.smokeT = DEV.mobile ? 0.45 : 0.22; C.fx.smokePuff(V(F.p.x, F.p.y + 0.15, F.p.z), 1, 0.5, 0.55); if (Math.random() < 0.6) C.fx.sparks(F.p, 3); }
      F.sndT -= dt; if (F.sndT <= 0) { F.sndT = 0.5; if (!F.loop) C.SND.fireLoop(F.p, 0.4 * fade); }
    }
    F.m.position.copy(F.p);
    const s = (F.st === 'fly' ? 1.1 : 0.85) * fl * (0.3 + 0.7 * fade); F.m.userData.sp.scale.set(s, s, 1); F.m.userData.sp.position.y = F.st === 'fly' ? 0 : 0.08;
    if (F.L && F.L.busy === F) { const l = F.L.l; l.position.set(F.p.x, F.p.y + 0.5, F.p.z); l.intensity = (F.st === 'fly' ? 16 : 13) * fl * fade; l.distance = 30; }
    // the dead come to look at the light
    if (!F.ghost && F.owner) { F.noiseT -= dt; if (F.noiseT <= 0) { F.noiseT = 1.2; if (AE.noise) AE.noise(F.p, F.st === 'fly' ? 20 : 28); } }
    if (F.t >= F.life) killFlare(F);
  }
}

// ---------------------------------------------------------------- firecrackers
function throwCracker(arms, id, hand) {
  const G = AE && AE.G; if (!G || !(G.inv[id] > 0)) return;
  G.inv[id]--;
  const tgt = (G.aimPoint || V().copy(hand).add(V(Math.sin(arms.sol.yaw) * 10, 0, Math.cos(arms.sol.yaw) * 10))).clone();
  const dd = Math.hypot(tgt.x - hand.x, tgt.z - hand.z); if (dd > 24) tgt.lerpVectors(hand, tgt, 24 / dd);
  const v = lobVelocity(hand, tgt, 14);
  spawnCracker({ p: hand.clone(), v, owner: arms.sol === (C.player && C.player.s) ? C.player : null });
  C.SND.throwWhoosh && C.SND.throwWhoosh();
  send({ k: 'c', p: [r2(hand.x), r2(hand.y), r2(hand.z)], v: [r2(v.x), r2(v.y), r2(v.z)] });
}
function spawnCracker(o) {
  if (FCK.length >= 4) { const c = FCK.shift(); rm(c.m); if (c.hiss) c.hiss.stop(0.1); }
  const m = makeWeaponMesh('firecracker'); C.scene.add(m); m.position.copy(o.p);
  const K = { ...o, m, p: m.position, v: o.v.clone(), t: 0, fuse: 1.5, pops: 0, max: 14 + Math.floor(Math.random() * 6), popT: 0, w: V(Math.random() * 9, Math.random() * 9, Math.random() * 9), rest: false };
  K.hiss = clip('act/mp_sizzle.mp3', o.p.clone(), { loop: true, gain: 0.35, rate: 1.4, ref: 2 });
  FCK.push(K);
}
function updateCrackers(dt) {
  for (let i = FCK.length - 1; i >= 0; i--) {
    const K = FCK[i]; K.t += dt;
    if (!K.rest) {
      const sp = K.v.length(), step = sp * dt, d = tA.copy(K.v).divideScalar(sp || 1);
      const wh = sp > 0.05 ? C.world.ray(K.p, d, step + 0.03) : null;
      if (wh) { K.p.addScaledVector(d, Math.max(0, wh.t - 0.04)); const vn = K.v.dot(wh.n); K.v.addScaledVector(wh.n, -1.4 * vn).multiplyScalar(0.45); C.SND.mech('bounce', K.p); if (wh.n.y > 0.6 && K.v.length() < 1.2) { K.rest = true; K.v.set(0, 0, 0); } }
      else K.p.addScaledVector(K.v, dt);
      K.v.y -= 9.8 * dt;
      const gy = gyAt(K.p.x, K.p.z, K.p.y + 0.5);
      if (K.p.y < gy + 0.03) { K.p.y = gy + 0.03; if (K.v.y < -1.2) C.SND.mech('bounce', K.p); K.v.y *= -0.3; K.v.x *= 0.55; K.v.z *= 0.55; if (Math.abs(K.v.y) < 0.5 && Math.hypot(K.v.x, K.v.z) < 0.4) { K.rest = true; K.m.rotation.set(0, Math.random() * 6, Math.PI / 2); } }
      if (!K.rest) { K.m.rotation.x += K.w.x * dt; K.m.rotation.z += K.w.z * dt; }
    }
    if (K.t < K.fuse) { if (Math.random() < (DEV.mobile ? 0.4 : 0.8)) { K.m.updateMatrixWorld(true); const f = K.m.userData.fuse; C.fx.sparks(f ? f.getWorldPosition(tB) : K.p, 2); } continue; }
    if (K.hiss) { K.hiss.stop(0.05); K.hiss = null; }
    K.popT -= dt;
    if (K.popT <= 0 && K.pops < K.max) {
      K.pops++; K.popT = 0.07 + Math.random() * (Math.random() < 0.3 ? 0.55 : 0.22);
      const p = tC.copy(K.p); p.x += (Math.random() - 0.5) * 0.25; p.z += (Math.random() - 0.5) * 0.25; p.y += 0.05;
      C.fx.sparks(p, DEV.mobile ? 6 : 12); if (K.pops % 2 === 0 || !DEV.mobile) C.fx.muzzle(p, UP, 0.32, K.pops % 3 === 0);
      if (K.pops % 3 === 0) C.fx.smokePuff(p, 1, 0.4, 0.55);
      C.SND.impact(p, 'concrete', 2.0); C.SND.popClack(p, K.pops % 2 === 0);
      if (!K.rest) K.v.y += 0.6; else if (Math.random() < 0.3) { K.rest = false; K.v.set((Math.random() - 0.5) * 1.5, 1.4, (Math.random() - 0.5) * 1.5); }   // it hops about
      if (!K.ghost && AE.noise) AE.noise(K.p, 45);
    }
    if (K.pops >= K.max && K.popT <= -1.5) { C.fx.smokePuff(K.p, 2, 0.5, 0.5); FCK.splice(i, 1); rm(K.m); }
  }
}

// ---------------------------------------------------------------- the hooks main.js calls
export function arsenalTick(dt) {
  if (!AE || !C.world) return;
  const G = AE.G;
  if (G && lastRun !== G.runId) { lastRun = G.runId; for (const A of ARW.splice(0)) rm(A.m); for (const F of [...FLR]) killFlare(F); for (const K of FCK.splice(0)) { rm(K.m); if (K.hiss) K.hiss.stop(0.05); } }
  if (ARW.length) updateArrows(dt);
  if (FLR.length) updateFlares(dt);
  if (FCK.length) updateCrackers(dt);
  if (PICK.n && (PICK.t -= dt) <= 0) { const nm = AMMO_NAME[PICK.id] || [PICK.id, PICK.id]; AE.toast && AE.toast(`Pulled out ${PICK.n} ${PICK.n === 1 ? nm[0] : nm[1]} — ${G.inv[PICK.id] || 0} in the quiver`, 'grey', ITEM_ICON[PICK.id]); PICK.n = 0; }
}
// slot 6: the crossbow, the bow and the flare gun, in turn; J throws a firecracker. Returns true when it used the key
export function arsenalKey(code) {
  if (!AE) return false;
  const G = AE.G, P = AE.P();
  if (code === 'Digit6') {
    if (G.state !== 'play' || G.grabbedBy || G.search || !P || !P.alive) return true;
    const own = SPECIALS.filter(id => P.arms.guns[id]);
    if (!own.length) { AE.toast('No crossbow, bow or flare gun yet — try sheds, garages, attics, police cars, the store', 'grey', 'crossbow'); return true; }
    const i = own.indexOf(G.weapon); AE.equipGun(own[(i + 1) % own.length]); return true;
  }
  if (code === 'KeyJ') {
    if (G.state !== 'play' || !P || !P.alive) return true;
    if (!(G.inv.firecracker > 0)) { AE.toast('No firecrackers — corner stores, garages, the attic', 'grey', 'firecracker'); return true; }
    AE.startThrow('firecracker'); return true;
  }
  return false;
}
// the pack's Use button for the new things (true = handled)
export function arsenalUse(id) {
  if (!AE) return false;
  const G = AE.G, P = AE.P();
  if (id === 'firecracker') { AE.closeBag && AE.closeBag(); AE.later(() => AE.startThrow('firecracker'), 0.7); AE.toast(DEV.touch ? 'Throwing the firecrackers' : 'Throwing the firecrackers (J next time)', 'grey', 'firecracker'); return true; }
  if (id === 'bolts' || id === 'arrows' || id === 'flares') {
    const g = SPECIALS.find(w => WEAPONS[w].ammo === id && P.arms.guns[w]);
    if (!g) { AE.toast(`No ${id === 'bolts' ? 'crossbow' : id === 'arrows' ? 'bow' : 'flare gun'} for these yet`, 'grey', ITEM_ICON[id]); return true; }
    AE.closeBag && AE.closeBag(); AE.equipGun(g); AE.later(() => { if (P.arms.cur === g && P.arms.startReload) P.arms.startReload(); }, P.arms.cur === g ? 0.4 : 1.1);
    return true;
  }
  return false;
}
// the HUD's sixth slot: [id, 6, label]
export function arsenalSlot(G, A) {
  const own = SPECIALS.filter(id => A.guns[id]), id = SPECIALS.includes(G.weapon) ? G.weapon : own[0] || 'crossbow';
  return [id, 6, { crossbow: 'X-BOW', bow: 'BOW', flaregun: 'FLARE' }[id]];
}
export const _ars = { ARW, FLR, FCK, FL_LIGHTS };   // (tests)
