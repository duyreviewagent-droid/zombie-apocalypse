// human-WAR — every soldier on the field: you, your squad, the enemy and the crash-test dummies.
// The body is HUMAN's: captured idle / walk / run (and crouch) blended by speed on one shared stride phase so
// the feet stay planted. On top of that:
//  - the legs and the upper body turn separately: the legs follow where you walk, the spine twists to where
//    you aim (walking backwards plays the stride in reverse, so nobody moonwalks);
//  - the arms are solved with two-bone IK onto the weapon's grips, hands turned to wrap the grip, fingers curled;
//  - captured one-off moves: falling dead, getting up, flinching when hit, rolling, throwing a grenade
//    (the throw and the flinches only drive the upper body, so you can throw while walking).
import * as THREE from 'three';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import { retarget, analyse, boneMap } from './rig.js';
import { C } from './state.js';
import { tier } from './tex.js';

export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const wrapPi = a => { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; };
export const dampAngle = (a, b, k, dt) => a + wrapPi(b - a) * (1 - Math.exp(-k * dt));
const UP = new THREE.Vector3(0, 1, 0);
const tq = new THREE.Quaternion(), tq2 = new THREE.Quaternion(), va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3();
const ID = new THREE.Quaternion(), tq3 = new THREE.Quaternion();

export function addTurn(bone, axis, a) {
  if (!bone || Math.abs(a) < 1e-4) return;
  bone.parent.updateWorldMatrix(true, false);
  bone.getWorldQuaternion(tq);
  tq2.setFromAxisAngle(axis, a); tq.premultiply(tq2);
  bone.parent.getWorldQuaternion(tq2).invert();
  bone.quaternion.copy(tq2.multiply(tq));
}
// swing a bone so the line to its child points along dir (world space), by weight w
export function aimBone(bone, child, dir, w = 1, blend = false) {
  if (!bone || !child || w < 0.002) return;
  bone.getWorldPosition(va); child.getWorldPosition(vb);
  vb.sub(va); if (vb.lengthSq() < 1e-10) return; vb.normalize();
  tq2.setFromUnitVectors(vb, vc.copy(dir).normalize());
  if (w < 1) { if (blend) tq2.slerpQuaternions(ID, tq3.copy(tq2), w); else tq2.slerpQuaternions(ID, tq2, w); }   // (without blend this is the old behaviour: any w < 1 comes out as no turn at all)
  bone.getWorldQuaternion(tq).premultiply(tq2);
  bone.parent.getWorldQuaternion(tq2).invert();
  bone.quaternion.copy(tq2.multiply(tq));
}
// turn a bone so two of its directions (f: along it, s: to one side) match two wanted ones
const mA = new THREE.Matrix4(), mB = new THREE.Matrix4(), x1 = new THREE.Vector3(), y1 = new THREE.Vector3(), z1 = new THREE.Vector3(), qr = new THREE.Quaternion();
function frame(m, f, s) {
  z1.copy(f).normalize(); x1.copy(s).addScaledVector(z1, -s.dot(z1)).normalize(); y1.crossVectors(z1, x1);
  m.makeBasis(x1, y1, z1);
}
function orientBone(bone, fCur, sCur, fTgt, sTgt, w, blend = false) {
  frame(mA, fCur, sCur); frame(mB, fTgt, sTgt);
  qr.setFromRotationMatrix(mB.multiply(mA.transpose()));
  if (w < 1) { if (blend) qr.slerpQuaternions(ID, tq3.copy(qr), w); else qr.slerpQuaternions(ID, qr, w); }
  bone.getWorldQuaternion(tq).premultiply(qr);
  bone.parent.getWorldQuaternion(tq2).invert();
  bone.quaternion.copy(tq2.multiply(tq));
}

// ---------------------------------------------------------------- per-model preparation (slow, done once)
const ACTS = ['Idle_A', 'Jump_Start', 'Jump_air', 'Jump_Land', 'Crouch_Idle', 'Crouch_Walk', 'Death_D', 'Hit_Chest', 'Hit_Head',
  'Hit_Knockback', 'OverhandThrow', 'LayToIdle', 'Roll', 'Idle_ShakeOff', 'Interact', 'Zombie_Idle', 'Zombie_Walk', 'Zombie_Scratch',
  'Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_C', 'Sword_Attack', 'Punch_Jab', 'Punch_Cross', 'Push', 'PickUp_Table', 'Chest_Open', 'Consume', 'Fixing_Kneeling', 'ClimbUp_1m_RM', 'Dance_Simple', 'Hit_Knockback_RM'];   // [extra] (Hit_Knockback_RM: a second captured way to die, see Death_K)   // (Dance_Simple: the loading screen's dancing zombie)
const UPPER_ACTS = ['OverhandThrow', 'Hit_Chest', 'Hit_Head', 'Interact', 'Zombie_Scratch', 'Sword_Regular_A', 'Sword_Regular_B', 'Sword_Regular_C', 'Sword_Attack', 'Punch_Jab', 'Punch_Cross', 'Push', 'Consume'];
const UPPER = /Spine|Neck|Head|Shoulder|Arm|Hand/;
// every body prepared (in load order: human, butler, coach, michelle) — looks.js borrows hair, beards and hats between them
export const KIND_ROOTS = [];
export function prepareKind(gltf, motion, moves) {
  const root = gltf.scene; KIND_ROOTS.push(root);
  const rest = []; root.traverse(o => rest.push([o, o.position.clone(), o.quaternion.clone(), o.scale.clone()]));
  root.updateMatrixWorld(true);
  const B = boneMap(root);
  const restFootY = B.LeftFoot.getWorldPosition(new THREE.Vector3()).y;
  const clips = retarget(motion.scene, motion.animations.filter(a => ['idle', 'walk', 'run', 'sneak_pose'].includes(a.name)), root);
  const info = {};
  const inPlace = (clip, floorErr) => {
    const tr = clip.tracks.find(t => t.name.endsWith('.position'));
    for (let i = 1; i < tr.values.length; i += 3) tr.values[i] -= floorErr;
    const x0 = tr.values[0], z0 = tr.values[2];
    for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] = x0; tr.values[i + 2] = z0; }
  };
  for (const n of ['idle', 'walk', 'run']) { info[n] = analyse(root, clips[n], restFootY); inPlace(clips[n], info[n].floorErr); }
  // the second library's moves come from another skeleton: line their hips up with the walk clips'
  const ac = retarget(moves.scene, moves.animations.filter(a => ACTS.includes(a.name)), root);
  {
    const ref = clips.idle.tracks.find(t => t.name.endsWith('.position')).values;
    const ja = analyse(root, ac.Idle_A, restFootY);
    const iv = ac.Idle_A.tracks.find(t => t.name.endsWith('.position')).values;
    const dx = ref[0] - iv[0], dy = -ja.floorErr, dz = ref[2] - iv[2];
    for (const c of Object.values(ac)) {
      const tr = c.tracks.find(t => t.name.endsWith('.position'));
      for (let i = 0; i < tr.values.length; i += 3) { tr.values[i] += dx; tr.values[i + 1] += dy; tr.values[i + 2] += dz; }
    }
  }
  info.crouch = analyse(root, ac.Crouch_Walk, restFootY);
  info.zwalk = analyse(root, ac.Zombie_Walk, restFootY); inPlace(ac.Zombie_Walk, info.zwalk.floorErr);
  info.zidle = analyse(root, ac.Zombie_Idle, restFootY);
  { const tr = ac.Zombie_Idle.tracks.find(t => t.name.endsWith('.position')); for (let i = 1; i < tr.values.length; i += 3) tr.values[i] -= info.zidle.floorErr; }
  inPlace(ac.Crouch_Walk, info.crouch.floorErr);
  { const ci = analyse(root, ac.Crouch_Idle, restFootY); const tr = ac.Crouch_Idle.tracks.find(t => t.name.endsWith('.position')); for (let i = 1; i < tr.values.length; i += 3) tr.values[i] -= ci.floorErr; }
  // climbing onto a ledge: the captured climb is already in place (its 1 m rise is on the root bone, which the retarget
  // drops, and it rises at a steady rate); mantle() moves the body up and over along the same steady line
  // upper-body-only copies (legs keep walking underneath)
  const upper = {};
  for (const n of UPPER_ACTS) {
    const c = ac[n];
    upper[n] = new THREE.AnimationClip(n + '_U', c.duration, c.tracks.filter(t => !t.name.endsWith('.position') && UPPER.test(t.name.split('.')[0])));
  }
  // when does the hand let go of a grenade? the moment it moves forward fastest
  let release = 0.5;
  {
    const mixer = new THREE.AnimationMixer(root), act = mixer.clipAction(ac.OverhandThrow); act.play();
    const N = 60, d = ac.OverhandThrow.duration; let prev = null, best = -1e9;
    for (let i = 0; i <= N; i++) {
      mixer.setTime(Math.min(i / N * d, d - 1e-4)); root.updateMatrixWorld(true);
      const p = B.RightHand.getWorldPosition(new THREE.Vector3());
      if (prev) { const v = (p.z - prev.z) + Math.max(0, p.y - prev.y) * 0.3; if (v > best && i / N > 0.2) { best = v; release = i / N * d; } }
      prev = p;
    }
    act.stop(); mixer.uncacheRoot(root);
  }
  // where the hips lie at the end of the fall, and where they start getting up (so the body doesn't slide across the floor)
  {
    const mixer = new THREE.AnimationMixer(root), at = (clip, t) => {
      const a = mixer.clipAction(clip); a.play(); mixer.setTime(t); root.updateMatrixWorld(true);
      const p = root.worldToLocal(B.Hips.getWorldPosition(new THREE.Vector3())); a.stop(); return p;
    };
    info.ddEnd = at(ac.Death_D, ac.Death_D.duration - 0.05); info.layStart = at(ac.LayToIdle, 0);
    // [push] ankle / ball-of-foot heights standing in the idle (foot planting: how high each sits when it's down)
    if (B.LeftToeBase) { const a = mixer.clipAction(clips.idle); a.play(); mixer.setTime(0); root.updateMatrixWorld(true); const y = o => o.getWorldPosition(new THREE.Vector3()).y / (root.scale.y || 1); info.footRest = { a: Math.min(y(B.LeftFoot), y(B.RightFoot)), t: Math.min(y(B.LeftToeBase), y(B.RightToeBase)) }; a.stop(); }
    // [extra] a second captured death: blown flat on the back (the knock-back cut at the moment the hips hit the floor;
    // its slide across the room was on the root bone, which the retarget drops, so it goes down on the spot)
    const kb = ac.Hit_Knockback_RM;
    if (kb) {
      let low = 0, ly = 1e9;
      for (let i = 0; i <= 40; i++) { const t = i / 40 * kb.duration * 0.999; const p = at(kb, t); if (p.y < ly - 0.005) { ly = p.y; low = t; } }
      if (low > 0.12) { ac.Death_K = kb.clone(); ac.Death_K.name = 'Death_K'; ac.Death_K.trim(0, low); info.dkLow = low; }
    }
    mixer.uncacheRoot(root);
  }
  for (const [o, p, q, sc] of rest) { o.position.copy(p); o.quaternion.copy(q); o.scale.copy(sc); }   // back to the bind pose for fitting kit
  root.updateMatrixWorld(true);
  const hipY = B.Hips.getWorldPosition(new THREE.Vector3()).y;
  return {
    root, clips: { ...clips, ...ac }, upper, info, hipY, release, footRest: info.footRest,   // [push] footRest
    vw: info.walk.speed, vr: info.run.speed, vc: info.crouch.speed,
    offW: info.walk.strike / info.walk.duration, offR: info.run.strike / info.run.duration, offC: info.crouch.strike / info.crouch.duration,
  };
}

// ---------------------------------------------------------------- a soldier
let NEXT_ID = 1;
const FULL = ['Death_D', 'Hit_Knockback', 'LayToIdle', 'Roll', 'Idle_ShakeOff', 'Interact', 'PickUp_Table', 'Chest_Open', 'Fixing_Kneeling', 'Zombie_Scratch', 'Push', 'ClimbUp_1m_RM'];
// a zombie body: the same person, but shambling (captured zombie walk and idle in place of the human ones)
export function zombieKind(k) {
  if (k.zk) return k.zk;
  const info = { ...k.info, walk: k.info.zwalk, idle: k.info.zidle };
  k.zk = { ...k, clips: { ...k.clips, walk: k.clips.Zombie_Walk, idle: k.clips.Zombie_Idle }, info, vw: k.info.zwalk.speed, offW: k.info.zwalk.strike / k.info.zwalk.duration, zombie: true };
  return k.zk;
}
// animation LOD (desktop: far = 32 m, posed every 3rd frame; off-screen every 6th). Phones / tablets: sooner, rarer.
let LOD_FAR2 = 32 * 32, LOD_FARN = 3, LOD_OFF = 6, lodSet = false;
function setLod() { lodSet = true; const t = tier(); if (t) { const f = t > 1 ? 26 : 30; LOD_FAR2 = f * f; LOD_FARN = 2; LOD_OFF = t > 1 ? 8 : 6; } }   // [steady] phones/tablets: people in view stay smooth out to 26–30 m, then every 2nd frame (every 4th looked like stop-motion)
const BODY_R = [['Hips', 0.12], ['Spine1', 0.12], ['Spine2', 0.125], ['Neck', 0.07], ['Head', 0.1], ['LeftArm', 0.06], ['RightArm', 0.06], ['LeftForeArm', 0.045], ['RightForeArm', 0.045], ['LeftHand', 0.03], ['RightHand', 0.03], ['LeftUpLeg', 0.085], ['RightUpLeg', 0.085], ['LeftLeg', 0.055], ['RightLeg', 0.055], ['LeftFoot', 0.045], ['RightFoot', 0.045]];
const vLift = new THREE.Vector3();
// [corpse] the bones code turns on top of the captured pose (see update: kept from piling up on a held pose)
const HELD_BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot'];   // [fix100] (+feet: the foot IK sets them)
const STEP_H = [[0.02, -1], [0.52, 1]], STEP_Z = [[0.99, -1], [0.64, 1]];
// what the camera can see (worked out once a frame, shared by everybody)
const FR = new THREE.Frustum(), PM = new THREE.Matrix4(), SPH = new THREE.Sphere();
let frT = -1, frCam = null;
function inView(p) {
  const cam = C.camera; if (!cam) return true;
  if (frT !== C.t || frCam !== cam) { frT = C.t; frCam = cam; cam.updateMatrixWorld(); PM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); FR.setFromProjectionMatrix(PM); }
  SPH.center.set(p.x, p.y + 0.9, p.z); SPH.radius = 1.6;
  return FR.intersectsSphere(SPH);
}
export class Soldier {
  constructor(kind, scene, { clone = true, onStep = null } = {}) {
    this.id = NEXT_ID++;
    this.kind = kind;
    const root = this.root = clone ? skClone(kind.root) : kind.root;
    root.position.set(0, 0, 0); root.rotation.set(0, 0, 0);
    this.morphs = [];
    root.traverse(o => {
      if (!o.isMesh) return;
      o.castShadow = true; o.receiveShadow = true;
      // eyes, teeth, glasses and hair shells are tiny or inside the head: their shadows only cost (and speckle the face)
      if (/Eye|Teeth|Glasses|HairShell/.test(o.name)) { o.castShadow = false; o.userData.noShadow = true; }
      if (o.morphTargetDictionary) this.morphs.push(o);
    });
    // skinned bodies are culled with one generous sphere round the whole person (standing, lying or thrown about),
    // so the ones off-screen cost nothing to draw — and nothing in the shadow pass either
    root.updateMatrixWorld(true);
    root.traverse(o => {
      if (!o.isSkinnedMesh) return;
      const inv = o.matrixWorld.clone().invert(), sc = o.matrixWorld.getMaxScaleOnAxis() || 1;
      o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0).applyMatrix4(inv), 2.3 / sc);
      o.frustumCulled = true;
    });
    this.B = boneMap(root);
    this.pivot = new THREE.Group(); this.pivot.add(root); scene.add(this.pivot);
    this.onStep = onStep;
    const mixer = this.mixer = new THREE.AnimationMixer(root); mixer.timeScale = 0;   // times are driven by hand
    const A = this.A = {};
    for (const n of ['idle', 'walk', 'run']) { A[n] = mixer.clipAction(kind.clips[n]); A[n].play(); A[n].setEffectiveWeight(n === 'idle' ? 1 : 0); }
    for (const [n, c] of [['jStart', 'Jump_Start'], ['jAir', 'Jump_air'], ['jLand', 'Jump_Land'], ['cIdle', 'Crouch_Idle'], ['cWalk', 'Crouch_Walk']]) { A[n] = mixer.clipAction(kind.clips[c]); A[n].play(); A[n].setEffectiveWeight(0); }
    this.acts = {};
    for (const n of FULL) { const a = mixer.clipAction(kind.clips[n]); a.play(); a.setEffectiveWeight(0); this.acts[n] = { a, w: 0, target: 0, t: 0, dur: kind.clips[n].duration, opt: {} }; }
    // [extra] the second captured fall rides on the Death_D slot (everything else only ever asks for Death_D)
    if (kind.clips.Death_K) { const a = mixer.clipAction(kind.clips.Death_K); a.play(); a.setEffectiveWeight(0); this.dk = { a, low: kind.info.dkLow || kind.clips.Death_K.duration }; }
    this.dkOn = false;
    this.ups = {};
    for (const n in kind.upper) { const a = mixer.clipAction(kind.upper[n]); a.play(); a.setEffectiveWeight(0); this.ups[n] = { a, w: 0, target: 0, t: 0, dur: kind.upper[n].duration, opt: {} }; }
    this.vw = kind.vw; this.vr = kind.vr; this.vc = kind.vc;
    // state
    this.yaw = 0; this.vel = new THREE.Vector3(); this.speed = 0; this.moveA = 0; this.turnRate = 0; this.lean = 0; this.pitchLean = 0;
    this.phase = Math.random(); this.prevPhase = this.phase; this.dir = 1;
    this.idleT = Math.random() * 5; this.crouchW = 0; this.exertion = 0; this.look = 0; this.lookP = 0;
    this.aimYaw = 0; this.aimPitch = 0; this.combatW = 0; this.twist = 0; this.pitchNow = 0;
    this.blink = 0; this.blinkT = Math.random() * 3; this.mouth = 0; this.talkT = 0;
    this.jump = { st: 'ground', t: 0, y: 0, vy: 0, vy0: 3, impact: 0, w: 0, wS: 0, wA: 0, wL: 0, clipS: 0, clipL: 0, runAt: 0 };
    this.act = null; this.up = null;
    this.lookAt = null;
    this.left = new THREE.Vector3(); this.fwd = new THREE.Vector3();
    this.visible = true;
    this.fly = null;          // thrown by a blast: { vx, vy, vz }
    this.animLod = false;     // far from the camera, pose only every 3rd frame (zombies turn this on)
    this.lodN = 0; this.frozen = false;
    this.deadPose = null;     // how this one body lies once it's down (head turned, arms flung — never two the same)
    this.talkK = 1;           // how wide the mouth opens when it talks (screams open it wide)
  }
  get pos() { return this.pivot.position; }
  setVisible(v) { if (this.visible !== v) { this.visible = v; this.pivot.visible = v; } }
  // y: the floor it's put on (0 the ground; 4 to start up on a tower platform)
  place(x, z, yaw = 0, y = 0) {
    this.pos.set(x, y, z); this.yaw = yaw; this.aimYaw = yaw; this.moveA = yaw; this.vel.set(0, 0, 0); this.speed = 0; this.turnRate = 0; this.fly = null;
    this.jump.st = 'ground'; this.jump.y = 0; this.jump.w = 0; this.jump.fall = false; this.fallYaw = null;
    this.gy = null; this.gyT = y; this.pos.gy = y; this.mant = null;
    this.pivot.rotation.set(0, yaw, 0);
    this.fl = null;   // [push] (a teleport: the planted feet let go)
    this.sB = 0; this.turnS = 0;   /* [wave3] */
  }
  // put the feet on a floor at height y right now (no fall, no smoothing)
  setGround(y) { this.gy = this.gyT = y; this.pos.gy = y; this.jump.y = 0; this.jump.fall = false; if (this.jump.st === 'air') this.jump.st = 'ground'; }
  // climb up onto a ledge (L from world.ledgeAhead: { x, z, y }): the body rises first, then goes over the edge
  // onto the top. Takes dur seconds (about a second); the caller plays whatever climbing move it likes meanwhile.
  mantle(L, dur = 0) {
    const y0 = this.gy ?? this.gyT ?? 0, dh = L.y - y0;
    this.mant = { x0: this.pos.x, z0: this.pos.z, y0, x1: L.x, z1: L.z, y1: L.y, t: 0, dur: dur || clamp(0.55 + dh * 0.35, 0.7, 1.2) };
    this.vel.set(0, 0, 0); this.speed = 0; this.jump.st = 'ground'; this.jump.y = 0; this.jump.fall = false; this.jump.w = 0;
    this.yaw = this.moveA = this.aimYaw = Math.atan2(L.x - this.pos.x, L.z - this.pos.z);
    const cc = this.kind.clips.ClimbUp_1m_RM;
    if (cc && this.acts.ClimbUp_1m_RM && !this.dead) { this.play('ClimbUp_1m_RM', { rate: cc.duration / this.mant.dur, fade: 0.1, fadeOut: 0.25 }); if (this.up) { this.ups[this.up].target = 0; this.up = null; } }
  }
  get climbing() { return !!this.mant; }
  resetActs() {
    this.act = null; this.up = null;
    for (const k in this.acts) { this.acts[k].w = 0; this.acts[k].target = 0; }
    for (const k in this.ups) { this.ups[k].w = 0; this.ups[k].target = 0; }
  }
  // full-body captured move. loop · hold (freeze on the last frame) · from/to · rate · reverse
  play(name, opt = {}) {
    const c = this.acts[name]; if (!c) return;
    // the move going out fades exactly as fast as the new one comes in, so the two always add up to a whole body
    // (otherwise the standing pose leaks into the gap: a body getting up would spring half-upright first)
    if (name === 'LayToIdle' && (this.act === 'Death_D' || this.act === 'Hit_Knockback') && this.kind.info.ddEnd && this.acts[this.act].w > 0.9) {
      // getting up starts with the hips where the fall left them: move the pivot under them and switch over at once
      const I = this.kind.info, sc = this.root.scale.x, dx = (I.ddEnd.x - I.layStart.x) * sc, dz = (I.ddEnd.z - I.layStart.z) * sc, cy = Math.cos(this.yaw), sy = Math.sin(this.yaw);
      if (this.act === 'Death_D' && Math.hypot(dx, dz) < 1.5) {
        this.pos.x += dx * cy + dz * sy; this.pos.z += -dx * sy + dz * cy;
        if (C.world && C.world.collide) C.world.collide(this.pos, 0.3);
        opt = { ...opt, snap: true };
      }
    }
    if (this.act && this.act !== name) { const o = this.acts[this.act]; o.target = 0; o.fade = opt.fade || 0.22; }
    c.opt = opt; c.t = opt.from || 0; c.target = 1; c.fade = opt.fade || 0.22;
    if (opt.snap) { for (const k in this.acts) this.acts[k].w = 0; c.w = 1; }
    this.act = name;
  }
  stopAct(fade = 0.3) { if (this.act) { const c = this.acts[this.act]; c.target = 0; c.fade = fade; } this.act = null; }
  actTime(name = this.act) { const c = name && this.acts[name]; return c ? c.t : 0; }
  actDone(name = this.act) { const c = name && this.acts[name]; return !!c && !c.opt.loop && c.t >= (c.opt.to ?? c.dur) - 1e-3; }
  // upper-body move (throw, flinch)
  playUp(name, opt = {}) {
    const c = this.ups[name]; if (!c) return;
    if (this.act === 'ClimbUp_1m_RM' && name === 'Push') return;   // the climb's own arms do the pulling
    if (this.up && this.up !== name) this.ups[this.up].target = 0;
    c.opt = opt; c.t = opt.from || 0; c.target = 1; c.fade = opt.fade || 0.12;
    this.up = name;
  }
  upTime() { return this.up ? this.ups[this.up].t : 0; }

  // cmd: { move: heading or null, speed, aimYaw, aimPitch, combat 0..1, crouch, jump, face }
  update(dt, cmd = {}) {
    const k = this.kind, J = this.jump;
    const locked = !!this.act || this.dead;
    const crouch = !!cmd.crouch && !locked;
    this.crouchW = damp(this.crouchW, crouch ? 1 : 0, 7, dt);
    if (cmd.aimYaw != null) { this.aimYaw = cmd.aimYaw; this.aimPitch = cmd.aimPitch || 0; }
    this.combatW = damp(this.combatW, locked ? 0 : (cmd.combat || 0), 9, dt);

    // ---- jumping (captured take-off, flight, landing) ----
    const runNow = smooth(k.vw, k.vr, this.speed), TAKE = 0.23;
    if (cmd.jump && !locked && !this.mant && this.crouchW < 0.3 && (J.st === 'ground' || (J.st === 'land' && J.clipL > 0.45))) {
      J.st = 'prep'; J.t = 0; J.runAt = runNow; J.dip = lerp(0.07, 0.03, runNow); J.from = lerp(0.04, 0.09, runNow);   // a short crouch, then off (~120 ms)
    }
    const airborne = J.st === 'air' || !!this.fly;
    let jw = 0;
    if (J.st === 'prep') {
      J.t += dt;
      if (J.t < J.dip) { J.clipS = J.from; jw = smooth(0, J.dip, J.t); }
      else { J.clipS = Math.min(TAKE, J.from + (J.t - J.dip) * (2.4 + J.runAt * 0.8)); jw = 1; }
      J.wS = jw; J.wA = 0; J.wL = 0;
      if (J.clipS >= TAKE) { J.st = 'air'; J.t = 0; J.vy0 = J.vy = 3.0 + 0.35 * J.runAt; this.onStep && this.onStep(this, { jump: true, run: J.runAt }); }
    } else if (J.st === 'air') {
      J.t += dt; J.vy -= 9.81 * dt; J.y += J.vy * dt;
      const flight = 2 * J.vy0 / 9.81;
      J.clipS = TAKE + clamp(J.t / flight, 0, 1) * (1.3 - TAKE);
      const tg = (J.vy + Math.sqrt(Math.max(0, J.vy * J.vy + 2 * 9.81 * Math.max(0, J.y)))) / 9.81;
      J.wL = 1 - smooth(0, 0.1, tg);
      jw = lerp(lerp(0.75, 0.6, J.runAt), 1, J.wL);
      J.wS = (jw - J.wL) * lerp(0.6, 0.45, J.runAt); J.wA = jw - J.wL - J.wS; J.clipL = 0;
      if (J.fall) { J.wS = 0; J.wA = jw - J.wL; }   // stepped off an edge: falling, not pushing off
      if (J.y <= 0 && J.vy < 0) {
        J.impact = -J.vy; J.y = 0; J.vy = 0; J.st = 'land'; J.t = 0; J.clipL = 0.03; J.fall = false;
        J.landW = clamp(0.15 + J.impact * 0.14, 0.35, 0.95) * (1 - 0.4 * J.runAt);
        this.vel.multiplyScalar(lerp(0.55, 0.85, J.runAt));
        this.onStep && this.onStep(this, { land: J.impact, run: J.runAt });
      }
    } else if (J.st === 'land') {
      J.clipL += dt * lerp(1, 1.5, J.runAt) * (cmd.move != null ? 1.25 : 1);
      const fade = 1 - smooth(0.4, 0.95, J.clipL);
      jw = lerp(1, J.landW, smooth(0, 0.12, J.clipL)) * fade;
      J.wS = J.wA = 0; J.wL = jw;
      if (fade <= 0.001) { J.st = 'ground'; jw = 0; }
    }
    if (this.dead) { jw = 0; J.st = 'ground'; }
    J.w = jw;

    // ---- moving: velocity in the world, legs turned separately ----
    const prevSpeed = this.speed;
    const want = cmd.move != null && !locked ? cmd.speed : 0;
    if (!airborne && J.st !== 'air') {
      const dvx = Math.sin(cmd.move ?? 0) * want - this.vel.x, dvz = Math.cos(cmd.move ?? 0) * want - this.vel.z;
      const dl = Math.hypot(dvx, dvz), acc = (want > this.speed ? (this.speed > k.vw ? 5 : 8) : 11) * (cmd.accel || 1) * dt;
      if (dl > acc) { this.vel.x += dvx / dl * acc; this.vel.z += dvz / dl * acc; } else { this.vel.x += dvx; this.vel.z += dvz; }
    }
    if (this.fly) {   // thrown through the air by a blast
      const F = this.fly; F.vy -= 9.81 * dt;
      this.pos.x += F.vx * dt; this.pos.z += F.vz * dt; J.y = Math.max(0, J.y + F.vy * dt);
      F.vx *= Math.exp(-0.4 * dt); F.vz *= Math.exp(-0.4 * dt);
      if (J.y <= 0 && F.vy < 0) { if (F.vy < -2.5 && this.onStep) this.onStep(this, { body: -F.vy }); F.vy = -F.vy * 0.18; F.vx *= 0.45; F.vz *= 0.45; if (Math.abs(F.vy) < 0.6) { this.fly = null; J.y = 0; } }
      this.vel.set(0, 0, 0);
    } else if (this.dead) this.vel.multiplyScalar(Math.exp(-6 * dt));
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    this.speed = Math.hypot(this.vel.x, this.vel.z);
    if (this.speed > 0.08) this.moveA = Math.atan2(this.vel.x, this.vel.z);
    const fwdAcc = (this.speed - prevSpeed) / Math.max(dt, 1e-3);

    let legT = null;
    const aiming = this.combatW > 0.45;
    if (!locked) {
      if (this.speed > 0.3) {
        if (aiming) {
          const d = wrapPi(this.moveA - this.aimYaw);
          if (this.dir > 0 ? Math.abs(d) > 1.9 : Math.abs(d) > 1.55) this.dir = -1; else this.dir = 1;
          const dd = this.dir > 0 ? d : wrapPi(d + Math.PI);
          legT = this.aimYaw + clamp(dd, -1.6, 1.6);   // hips face the way you go; the spine twists back to the aim
        } else if (cmd.move == null && Math.abs(wrapPi(this.moveA - this.yaw)) > 0.6) {   // [extra] shoved (a knock-back, a stagger, a flinch) with no will of its own to go anywhere: it keeps facing where it faced and stumbles back (the stride runs backwards) — no spinning round to walk off the way it was pushed, no moonwalk
          this.dir = Math.cos(wrapPi(this.moveA - this.yaw)) < -0.2 ? -1 : 1; legT = null;
        } else { this.dir = 1; legT = this.moveA; }
      } else {
        this.dir = 1;
        if (aiming && Math.abs(wrapPi(this.aimYaw - this.yaw)) > 0.75) legT = this.aimYaw;
        else if (cmd.face != null) legT = cmd.face;
      }
    }
    /* [wave3] body turn: a near-critically damped follow (gain 6, rate lag 16: no swinging past the heading and back,
       which read as a twitch on every ~0.6 rad change of direction), integrated in <=1/60 s slices so a long frame on a
       phone (dt up to 0.1 s) turns along the same smooth curve instead of one big lurch */
    const maxRate = legT == null ? 0 : this.speed < 0.3 ? 5 : lerp(7, 4, smooth(0, k.vr, this.speed));
    const nT = Math.min(6, Math.ceil(dt * 60 - 1e-6)) || 1, hT = dt / nT, yaw0 = this.yaw;
    for (let q = 0; q < nT; q++) {
      let turn = legT != null ? clamp(wrapPi(legT - this.yaw) * 6, -maxRate, maxRate) : 0;
      if (airborne) turn *= 0.2;
      this.turnRate = damp(this.turnRate, turn, 16, hT);
      this.yaw = wrapPi(this.yaw + this.turnRate * hT);
    }
    { const dY = wrapPi(this.yaw - yaw0); if (Math.abs(dY) > 0.25) this.yaw = wrapPi(yaw0 + Math.sign(dY) * 0.25); }   /* (a hitch frame swings the body at most 0.25 rad; the rest follows next frame) */
    if (this.dead || this.act) this.turnRate = 0;
    // dying: the body turns (gently, over the fall) to land the way combat.js picked — clear of walls and furniture
    if (this.dead && this.fallYaw != null) {   // [extra] only while it's still going over: a body already on the floor never sweeps round across it
      const FD = this.acts.Death_D;
      if (this.act === 'Death_D' && FD && FD.t / FD.dur < 0.5) { this.yaw = dampAngle(this.yaw, this.fallYaw, 3, dt); if (Math.abs(wrapPi(this.yaw - this.fallYaw)) < 0.01) this.fallYaw = null; }
      else this.fallYaw = null;
    }

    const gk = this.strideK || 1;   // [boss] a body scaled up takes longer strides: its legs move at speed / strideK (1 for everyone else)
    const running = smooth(k.vw, k.vr, this.speed / gk);
    this.exertion = damp(this.exertion, Math.max(running, cmd.tired || 0), running > 0.5 ? 0.5 : 0.18, dt);
    this.lean = damp(this.lean, clamp(-this.turnRate * this.speed * 0.03, -0.14, 0.14), 6, dt);
    this.pitchLean = damp(this.pitchLean, (clamp(airborne ? 0 : fwdAcc * 0.012, -0.04, 0.06) + running * 0.04 * (1 - this.combatW)) * (1 - J.w), 8, dt);

    // ---- locomotion blend: idle -> walk -> run (or crouch idle -> crouch walk) on one stride phase ----
    this.turnS = damp(this.turnS || 0, airborne || locked ? 0 : Math.min(Math.abs(this.turnRate) * 0.12, 0.35), 7, dt);   /* [wave3] stepping round on the spot eases in/out (it snapped the knees from idle to walk in 2 frames) */
    const s = Math.max(this.speed / gk, this.turnS), vw = k.vw, vr = k.vr;
    const Lw = vw * k.info.walk.duration, Lr = vr * k.info.run.duration, Lc = k.vc * k.info.crouch.duration;
    let wi, ww, wr, cyc;
    /* [wave3] pulling up: the stride gives way to the standing pose over ~0.25 s, not in the last 4 frames (the feet were
       dragged 12-15 cm a frame into the idle stance) */
    const sB = this.sB = s >= (this.sB ?? 0) || dt > 0.5 ? s : damp(Math.min(this.sB, vw * 0.6), s, 9, dt);
    if (s <= vw) { const a = smooth(0, vw * 0.6, sB); wi = 1 - a; ww = a; wr = 0; cyc = Lw; }
    else { const b = clamp((s - vw) / (vr - vw), 0, 1); wi = 0; ww = 1 - b; wr = b; cyc = lerp(Lw, Lr, b); }
    const ca = smooth(0, k.vc * 0.6, sB);
    cyc = lerp(cyc, Lc, this.crouchW);
    const rate = airborne ? 0 : (wi < 0.98 || ca > 0.02 ? Math.max(s, 0.4 * smooth(0, 0.4, s)) : s) / cyc * this.dir;
    this.prevPhase = this.phase;
    /* [wave3] standing dead still, the stride waits at a passing point (one foot under the body, the other beside it — the
       closest the walk comes to standing), so the first step out of idle lifts a foot instead of sliding both across the floor */
    if (sB < 1e-3 && !k.zombie && !airborne) { const pk = 0.27; this.phase = Math.abs(wrapPi((this.phase - pk) * 2 * Math.PI)) < Math.PI / 2 ? pk : (pk + 0.5) % 1; }
    this.phase = ((this.phase + rate * dt) % 1 + 1) % 1;
    const A = this.A;
    A.walk.time = ((this.phase + k.offW) % 1) * k.info.walk.duration;
    A.run.time = ((this.phase + k.offR) % 1) * k.info.run.duration;
    A.cWalk.time = ((this.phase + k.offC) % 1) * k.info.crouch.duration;
    this.idleT += dt * (1 + this.exertion * 0.6);
    A.idle.time = this.idleT % k.info.idle.duration;
    A.cIdle.time = this.idleT % A.cIdle.getClip().duration;

    // ---- full-body acts ----
    let actSum = 0;
    for (const n in this.acts) actSum += this.stepAct(this.acts[n], n, dt, true);
    const actK = actSum > 1 ? 1 / actSum : 1, actTotal = Math.min(1, actSum);
    for (const n in this.acts) { const c = this.acts[n]; if (c.w > 0) c.a.setEffectiveWeight(c.e * actK); }   // [fix100] eased weight
    if (this.dk) {   // [extra] blown flat: Death_D's stagger first, then the captured knock-down takes over, its hips meeting the floor on Death_D's beat (1.2 s in, where the thud is timed)
      const DK = this.dk, D0 = this.acts.Death_D;
      if (this.dkOn && D0.w > 0 && this.dead) {
        const vt = DK.low + (D0.t - 1.2) / (this.deathRate || 1), b = smooth(0.02, 0.14, vt);
        DK.a.time = clamp(vt, 0, DK.low - 0.001);
        D0.a.setEffectiveWeight(D0.e * actK * (1 - b)); DK.a.setEffectiveWeight(D0.e * actK * b);
      } else if (DK.a.weight !== 0) DK.a.setEffectiveWeight(0);
    }
    const lw = (1 - J.w) * (1 - actTotal);   // all weights must add to 1 or the bind pose leaks in
    const st = 1 - this.crouchW;
    A.idle.setEffectiveWeight(wi * lw * st); A.walk.setEffectiveWeight(ww * lw * st); A.run.setEffectiveWeight(wr * lw * st);
    A.cIdle.setEffectiveWeight((1 - ca) * lw * this.crouchW); A.cWalk.setEffectiveWeight(ca * lw * this.crouchW);
    A.jStart.time = Math.min(J.clipS, A.jStart.getClip().duration - 0.001); A.jStart.setEffectiveWeight(J.wS * (1 - actTotal));
    A.jAir.time = (J.t * 0.8) % A.jAir.getClip().duration; A.jAir.setEffectiveWeight(J.wA * (1 - actTotal));
    A.jLand.time = Math.min(J.clipL, A.jLand.getClip().duration - 0.001); A.jLand.setEffectiveWeight(J.wL * (1 - actTotal));
    // ---- upper-body acts sit on top (their share of the upper bones is u) ----
    let upMax = 0;
    for (const n in this.ups) {
      const c = this.ups[n], u = this.stepAct(c, n, dt, false);
      upMax = Math.max(upMax, u);
      if (c.w > 0) c.a.setEffectiveWeight(Math.min(1000, u / Math.max(0.001, 1 - u)));
    }
    this.upW = upMax * (1 - actTotal);
    // far away the pose is only worked out every 3rd frame (nobody can see the difference at that distance)
    const cam = C.camera; if (!lodSet) setLod();
    // (phones and tablets: 'far' starts sooner, and far / off-screen ones are posed even less often)
    this.camD2 = cam ? (this.pivot.position.x - cam.position.x) ** 2 + (this.pivot.position.z - cam.position.z) ** 2 : 0;   // [fix100]
    const far = this._far = !!(this.animLod && !this.fly && cam && this.camD2 > LOD_FAR2 * (this._far ? 0.81 : 1));   /* [wave3] 10% of slack each way: one walking along the line didn't flick between smooth/stepped (and its shadow on/off) */
    // off-screen ones still move (and their shadows), just every 6th frame
    const off = this.animLod && !this.fly && !this.noLod && cam && !inView(this.pivot.position);
    this.lodN = off ? (this.lodN + 1) % LOD_OFF : far ? (this.lodN + 1) % LOD_FARN : 0;
    // far ones cast no shadow: their skinned vertices aren't processed a second time for a shadow too small to see
    const cs = !far; if (this._cs !== cs) { this._cs = cs; this.pivot.traverse(o => { if (o.isMesh && !o.userData.noShadow) o.castShadow = cs; }); }
    this.frozen = this.lodN !== 0;
    if (!this.frozen) {
      // [corpse] three.js's mixer only writes a bone when the clip's value for it CHANGED since the last frame: on a held
      // pose (a body lying still at the end of its fall, a crawler on its back) it writes nothing, and every turn laid on
      // top (the dead pose's flung arms, the turned head, a crawler's neck) piled up frame after frame — the arms, legs
      // and head of the dead wound round and round on the floor. A bone the mixer left alone goes back to the clip's pose.
      const HB = this._hb ||= HELD_BONES.map(n => this.B[n]).filter(Boolean).map(b => ({ b, clip: b.quaternion.clone(), post: new THREE.Quaternion() }));
      for (const h of HB) h.post.copy(h.b.quaternion);
      this.mixer.update(0);
      for (const h of HB) { if (h.b.quaternion.equals(h.post)) h.b.quaternion.copy(h.clip); else h.clip.copy(h.b.quaternion); }
    }
    // a woman's walk: the hips roll more, the shoulders swing less (on top of the shared captured stride)
    if (!this.frozen && (this.root.userData.female || this.kind.root.userData.female) && this.B.Hips) {
      const wk = (ww + wr * 0.6) * lw * st, ph2 = (this.phase + k.offW) * Math.PI * 2;
      if (wk > 0.01) {
        this.fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
        const hr = Math.sin(ph2) * 0.07 * wk;
        addTurn(this.B.Hips, this.fwd, hr);
        if (this.B.LeftUpLeg) addTurn(this.B.LeftUpLeg, this.fwd, -hr); if (this.B.RightUpLeg) addTurn(this.B.RightUpLeg, this.fwd, -hr);   // [extra] the thighs undo the roll: the feet stay under her, not swinging out sideways
        if (this.B.Spine2) addTurn(this.B.Spine2, this.fwd, -Math.sin(ph2) * 0.045 * wk);
      }
    }
    if (!this.frozen && this.hair && this.hair.userData.sim && Soldier.updateHair) Soldier.updateHair(this, dt);
    if (!this.frozen && Soldier.bodyHook) Soldier.bodyHook(this, dt);   // [life:body] breathing hard, shivering, a limp, the tight loo walk (js/body.js)

    // stand on the real ground (sidewalks and porches are a step up, the tower stairs and platforms higher); walk off
    // an edge higher than half a metre and you drop (gravity, then the landing); a body on the floor rests on it, never in it
    const zomb = !!this.kind.zombie; this.pos.noClimb = zomb;   // zombies can't climb stairs or crates (world.collide reads this)
    let gy;
    if (this.mant) {   // climbing onto a ledge: up first, then over the edge
      const M = this.mant; M.t += dt; const u = Math.min(1, M.t / M.dur), kx = smooth(0.5, 1, u);
      // with the captured climb the body goes up at the clip's own steady rate; without it, up first then over
      const ky = this.act === 'ClimbUp_1m_RM' ? smooth(0, 0.25, u) * 0.25 + clamp((u - 0.0) / 0.93, 0, 1) * 0.75 : smooth(0.1, 0.6, u);
      this.pos.x = lerp(M.x0, M.x1, kx); this.pos.z = lerp(M.z0, M.z1, kx); this.vel.set(0, 0, 0); this.speed = 0;
      gy = this.gy = lerp(M.y0, M.y1, ky);
      if (u >= 1) { this.mant = null; gy = this.gy = M.y1; }
    } else {
      const feet = (this.gyT ?? 0) + (J.st === 'air' ? Math.max(0, J.y) : 0);
      gy = Soldier.groundY ? Soldier.groundY(this.pos.x, this.pos.z, feet + 0.02, zomb) : 0;
      if (this.gy == null || dt > 0.5) this.gy = gy;
      else if (gy < this.gy - 0.5 && !this.fly && !this.dead && J.st !== 'prep') {   // off a ledge: fall from where you are
        J.y = Math.max(0, J.y) + this.gy - gy; this.gy = gy; J.fall = true;
        if (J.st !== 'air') { J.st = 'air'; J.t = 0; J.vy = 0; J.vy0 = Math.sqrt(2 * 9.81 * Math.max(0.3, J.y)); J.runAt = runNow; J.clipL = 0; }
      } else if (J.st === 'air' && gy > this.gy) {   // the floor came up under you in mid-air (a stair, a crate top)
        J.y = Math.max(0, J.y - (gy - this.gy)); this.gy = gy;
      } else this.gy = damp(this.gy, gy, 16, dt);
    }
    this.gyT = gy;
    this.pos.gy = gy + (J.fall ? Math.max(0, J.y) : 0);   // where the feet are, for collisions
    const lying = this.dead || this.act === 'Death_D' || this.act === 'Hit_Knockback' || this.act === 'LayToIdle' || this.act === 'Fixing_Kneeling';
    this.liftK = damp(this.liftK || 0, lying ? this.liftNeed || 0 : 0, lying ? 9 : 4, dt);
    this.pivot.position.y = J.y + this.gy + this.liftK;
    this.pivot.rotation.set(this.pitchLean * (1 - actTotal), this.yaw, this.lean * (1 - actTotal), 'YXZ');
    this.pivot.updateMatrixWorld(true);
    // [corpse] a body on the floor: how far it must be lifted is measured on its finished pose (after its own way of
    // lying, below) — measured here on the bare clip it came out different every time the far/off-screen pose skipping
    // (frozen frames) changed, and the body bobbed up and down on the floor
    if (!lying) this.liftNeed = 0;

    // ---- footsteps: heels land at phase 0.02 and 0.52 ----
    const loco = Math.max(1 - wi, ca * this.crouchW) * (1 - actTotal);
    const pp = this.prevPhase, ph = this.phase;
    const crossed = p => this.dir > 0 ? ((pp < p && ph >= p) || (pp > ph && (pp < p || ph >= p))) : ((pp > p && ph <= p) || (pp < ph && (ph <= p || pp > p)));
    // the shamble drags its right foot: that heel lands late in the cycle
    const SP = this.kind.zombie && running < 0.5 ? STEP_Z : STEP_H;
    if (this.onStep && loco > 0.25 && J.w < 0.5 && !this.fly) for (const [p, side] of SP) if (crossed(p)) this.onStep(this, { speed: s, run: running, crouch: this.crouchW, side });

    if (this.frozen) return { s, running, wi, actTotal };
    // ---- a body on the floor: its own way of lying there ----
    const DD = this.act === 'Hit_Knockback' ? this.acts.Hit_Knockback : this.acts.Death_D;
    if (lying && (this.dead || this.act === 'Death_D' || this.act === 'Hit_Knockback') && DD.w > 0.01) {
      const P = this.deadPose ||= { head: (Math.random() - 0.5) * 1.2, spine: (Math.random() - 0.5) * 0.4, armL: (Math.random() - 0.5) * 1.1, armR: (Math.random() - 0.5) * 1.1, foreL: Math.random() * 0.9, foreR: Math.random() * 0.9, legL: (Math.random() - 0.3) * 0.45, legR: (Math.random() - 0.3) * 0.45 };
      const kk = DD.w * smooth(0.25, 0.9, DD.t / DD.dur), B = this.B;
      const ax = (a, b) => { a.getWorldPosition(va); b.getWorldPosition(vb); return vc.copy(vb).sub(va).normalize(); };
      // [fix100] three ways to go down, picked by where the hit came from: straight back (shot from the front), a twisting
      // side fall (hit from the side or behind), or the knees giving way first (no push: a head shot, a fever, a bite)
      if (this.dead && this.act === 'Death_D') {
        if (this.deathVar == null) {
          const hv = Math.hypot(this.vel.x, this.vel.z);
          if (DD.t > DD.dur * 0.3) this.deathVar = 0;
          else if (hv < 0.3) this.deathVar = this.spasm > 0 || Math.random() < 0.5 ? 3 : 0;
          else { const rel = wrapPi(Math.atan2(this.vel.x, this.vel.z) - this.yaw); this.deathVar = Math.abs(rel) > 2.3 ? 0 : rel > 0 ? 1 : 2; }
          // [extra] shot from the front, about half go down the captured knock-down way instead (Death_D stays the fallback)
          this.dkOn = !!this.dk && this.deathVar === 0 && DD.t < DD.dur * 0.3 && hv >= 0.3 && Math.random() < 0.5;
        }
        const dv = this.deathVar, f = DD.t / DD.dur, dw = DD.w;
        if (dv && dw > 0.01) {
          const yl = this.yaw; vF1.set(Math.cos(yl), 0, -Math.sin(yl)); vF2.set(Math.sin(yl), 0, Math.cos(yl));
          if (dv === 3) {   // the knees go first, then the body folds back onto the floor
            const bl = Math.sin(Math.PI * clamp(f / 0.6, 0, 1)) * dw;
            addTurn(B.LeftUpLeg, vF1, -0.7 * bl); addTurn(B.RightUpLeg, vF1, -0.6 * bl);
            if (B.LeftLeg) addTurn(B.LeftLeg, vF1, 1.2 * bl); if (B.RightLeg) addTurn(B.RightLeg, vF1, 1.1 * bl);
            if (B.Spine1) addTurn(B.Spine1, vF1, 0.3 * bl);
          } else {          // spun round by the hit, the body twists as it drops and lands half on its side
            const sg = dv === 1 ? 1 : -1, bl = Math.sin(Math.PI * clamp(f / 0.7, 0, 1)) * dw;
            addTurn(B.Hips, UP, sg * 0.75 * smooth(0.05, 0.6, f) * dw);
            if (B.Spine2) addTurn(B.Spine2, vF2, -sg * 0.35 * bl);
            const kn = dv === 1 ? 'Right' : 'Left';
            addTurn(B[kn + 'UpLeg'], vF1, -0.45 * bl); if (B[kn + 'Leg']) addTurn(B[kn + 'Leg'], vF1, 0.8 * bl);
          }
        }
      }
      if (kk > 0.001) {
        if (B.Spine && B.Spine2) addTurn(B.Spine2, ax(B.Spine, B.Spine2), P.spine * kk);
        if (B.Neck && B.Head) addTurn(B.Head, ax(B.Neck, B.Head), P.head * kk);
        // arms and legs swing along the floor (round the up axis) and the elbows bend a little
        addTurn(B.LeftArm, UP, P.armL * kk); addTurn(B.RightArm, UP, P.armR * kk);
        if (B.LeftForeArm) addTurn(B.LeftForeArm, UP, P.foreL * kk); if (B.RightForeArm) addTurn(B.RightForeArm, UP, -P.foreR * kk);
        addTurn(B.LeftUpLeg, UP, P.legL * kk); addTurn(B.RightUpLeg, UP, -P.legR * kk);
      }
      // a twitch (a body that's about to get back up as one of them)
      if (this.spasm > 0 && B.Spine2) {
        this.spasm = Math.max(0, this.spasm - dt * 2.2);
        const j = Math.sin(this.spasm * 38) * this.spasm;
        addTurn(B.Spine2, ax(B.Spine, B.Spine2).cross(UP).normalize(), j * 0.22);
        if (B.Head) addTurn(B.Head, UP, j * 0.3);
      }
    } else if (!lying && !this.dead) { this.deadPose = null; this.deathVar = null; this.dkOn = false; }   // [fix100] [extra]
    // [fix100] feet on uneven ground (a kerb, a stair, a ramp): standing near the camera, each foot finds the floor under
    // it — the hips drop for the lower one and the higher one's knee bends (two-bone leg IK, the foot kept level)
    {
      const I = this.ik ||= { l: 0, r: 0, gl: 0, gr: 0, n: (Math.random() * 4) | 0 }, FB = this.B;
      const on = !lying && !this.dead && J.st === 'ground' && J.w < 0.05 && !this.mant && !this.fly && actTotal < 0.05 && this.speed < 0.6 && (this.camD2 ?? 0) < 225 && !!Soldier.groundY && !!FB.LeftFoot && !!FB.RightFoot;
      if (on && (I.n = (I.n + 1) & 3) === 0) {
        FB.LeftFoot.getWorldPosition(pa); I.gl = Soldier.groundY(pa.x, pa.z, this.gy + 0.3, zomb) - this.gy;
        FB.RightFoot.getWorldPosition(pa); I.gr = Soldier.groundY(pa.x, pa.z, this.gy + 0.3, zomb) - this.gy;
      }
      I.l = damp(I.l, on ? clamp(I.gl, -0.25, 0.25) : 0, 10, dt); I.r = damp(I.r, on ? clamp(I.gr, -0.25, 0.25) : 0, 10, dt);
      if (Math.abs(I.l) > 0.004 || Math.abs(I.r) > 0.004) {
        const drop = Math.min(0, I.l, I.r);
        this.root.position.y = drop; this.pivot.updateMatrixWorld(true);
        this.legIK('Left', I.l - drop); this.legIK('Right', I.r - drop);
      } else if (this.root.position.y !== 0) this.root.position.y = 0;
    }
    this.plantFeet(dt, lying, actTotal, J);   // [push]
    if (lying) {   // how far would the lowest part of the body be under the floor?  [corpse] (on the finished pose; used next frame)
      const k = this.root.scale.y; let need = 0;
      for (const [n, r] of BODY_R) { const bn = this.B[n]; if (!bn) continue; bn.getWorldPosition(vLift); need = Math.max(need, r * k - (vLift.y - this.pivot.position.y + J.y)); }
      this.liftNeed = Math.min(0.35, need);
    }
    // ---- upper body: twist and bend to the aim ----
    const cw = this.combatW * (1 - actTotal);
    this.twist = clamp(wrapPi(this.aimYaw - this.yaw), -1.6, 1.6) * cw;
    this.pitchNow = clamp(this.aimPitch, -1.1, 1.1) * cw;
    const B = this.B;
    if (cw > 0.001) {
      const tw = this.twist * (1 - this.upW * 0.6);
      addTurn(B.Spine, UP, tw * 0.25); addTurn(B.Spine1, UP, tw * 0.3); addTurn(B.Spine2, UP, tw * 0.3);
      this.left.set(Math.cos(this.aimYaw), 0, -Math.sin(this.aimYaw));
      const p = this.pitchNow * (1 - this.upW);
      addTurn(B.Spine1, this.left, -p * 0.3 + 0.06 * cw); addTurn(B.Spine2, this.left, -p * 0.35 + 0.05 * cw);
    }
    // ---- breathing: the chest rises and falls (faster and deeper after a run), the shoulders ride on it and the neck
    // takes it back out so the head stays steady  [chars]
    const alive = !this.dead && !lying && !this.kind.zombie;
    if (alive && B.Spine2 && B.Neck) {
      const ex = this.exertion, bw = 1 - actTotal * 0.7;
      this.brT = (this.brT ?? Math.random() * 6) + dt * lerp(1.45, 3.8, ex);   // ~0.23 Hz calm .. ~0.6 Hz out of breath
      const br = Math.sin(this.brT), inh = br > 0 ? br : br * 0.7, amp = lerp(0.016, 0.045, ex) * bw;
      this.left.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw)); this.fwd.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
      addTurn(B.Spine2, this.left, -inh * amp); addTurn(B.Neck, this.left, inh * amp * 0.85);
      const sh = inh * amp * 0.9;
      if (B.LeftShoulder) addTurn(B.LeftShoulder, this.fwd, sh); if (B.RightShoulder) addTurn(B.RightShoulder, this.fwd, -sh);
    }
    // ---- head ----
    let lookT = 0, lookP = 0;
    if (cw > 0.3) { lookT = clamp(wrapPi(this.aimYaw - this.yaw) - this.twist * 0.85, -0.6, 0.6); lookP = this.pitchNow * 0.45; }
    else if (this.lookAt) {
      const dx = this.lookAt.x - this.pos.x, dz = this.lookAt.z - this.pos.z;
      lookT = clamp(wrapPi(Math.atan2(dx, dz) - this.yaw), -1.1, 1.1);
      const eyeY = this.pos.y + 1.6 * this.root.scale.x;   // [extra] from its own eyes (on a porch, a stair, a child's height)
      lookP = clamp(Math.atan2((this.lookAt.y ?? eyeY) - eyeY, Math.max(0.5, Math.hypot(dx, dz))), -0.45, 0.4);
    } else if (this.speed > 0.3) lookT = clamp(wrapPi(this.moveA - this.yaw) * 0.5, -0.6, 0.6) * (this.dir > 0 ? 1 : 0);
    else if (alive) {   // standing about: the head never holds dead still — slow small glances and nods  [chars]
      this.idleHT = (this.idleHT ?? Math.random() * 50) + dt;
      const t = this.idleHT;
      lookT = (Math.sin(t * 0.31) * 0.6 + Math.sin(t * 0.73 + 1.3) * 0.4) * 0.13;
      lookP = (Math.sin(t * 0.47 + 2.1) * 0.6 + Math.sin(t * 1.1) * 0.4) * 0.045;
    }
    const headFree = 1 - actTotal * 0.8;
    this.look = damp(this.look, lookT * headFree, 6, dt);
    this.lookP = damp(this.lookP, lookP * headFree, 6, dt);
    addTurn(B.Neck, UP, this.look * 0.4); addTurn(B.Head, UP, this.look * 0.6);
    this.left.set(Math.cos(this.yaw + this.twist + this.look), 0, -Math.sin(this.yaw + this.twist + this.look));
    addTurn(B.Head, this.left, ((ww * 0.05 + wr * 0.08)) * lw * (1 - cw) - this.lookP);

    // ---- face: blinking, mouth while talking or hurt ----
    this.blinkT -= dt;
    if (this.blinkT <= 0) { this.blink = 0.0001; this.blinkT = 1.8 + Math.random() * 4.5; }
    if (this.blink > 0) { this.blink += dt; if (this.blink > 0.16) this.blink = 0; }
    const bv = this.dead ? 0.7 : this.blink > 0 ? Math.sin(this.blink / 0.16 * Math.PI) : 0;
    this.setMorph(['eyeBlinkLeft', 'eyeBlinkRight', 'eyesClosed'], bv);
    // eyes: no blink shapes on this face (eyes as separate pieces on their own bones) — the eyeballs close up
    // for the blink instead; and the eyes dart about a little, toward what the head is turned to
    if (this.hasBlink === undefined) this.hasBlink = this.morphs.some(m => m.morphTargetDictionary.eyeBlinkLeft !== undefined || m.morphTargetDictionary.eyesClosed !== undefined);
    if (B.LeftEye && B.RightEye && !this.frozen) {
      this.sacT = (this.sacT ?? 0) - dt;
      if (this.sacT <= 0) { this.sacT = 0.4 + Math.random() * 2.2; this.sacY = (Math.random() - 0.5) * 0.5; this.sacP = (Math.random() - 0.5) * 0.16; }
      this.eyeY = damp(this.eyeY || 0, this.dead ? 0 : clamp(this.sacY + this.look * 0.5, -0.26, 0.26), 30, dt);
      this.eyeP = damp(this.eyeP || 0, this.dead ? 0 : this.sacP, 30, dt);
      for (const e of [B.LeftEye, B.RightEye]) {
        if (!e.userData.q0) e.userData.q0 = e.quaternion.clone(); else e.quaternion.copy(e.userData.q0);   // (no track drives the eyes: never let the turn pile up)
        addTurn(e, UP, this.eyeY); addTurn(e, this.left, -this.eyeP);
        if (!this.hasBlink) e.scale.y = this.dead ? 0.15 : 1 - 0.9 * bv; else if (e.scale.y !== 1) e.scale.y = 1;
      }
    }
    if (this.talkT > 0) { this.talkT -= dt; const t = this.talkT; this.mouth = damp(this.mouth, Math.max(0, Math.sin(t * 13) * 0.6 + Math.sin(t * 7.3) * 0.4) * 0.5 * this.talkK, 22, dt); }
    else this.mouth = damp(this.mouth, 0, 10, dt);
    this.setMorph(['jawOpen', 'mouthOpen'], this.mouth);
    return { s, running, wi, actTotal };
  }
  stepAct(c, n, dt, full) {
    if (c.w <= 0 && c.target <= 0) { if (c.a.weight !== 0) c.a.setEffectiveWeight(0); return 0; }
    const o = c.opt, end = o.to ?? c.dur;
    if (c.target > 0) {
      c.t += dt * (o.rate || 1);
      if (o.loop) { const st = o.from || 0; if (c.t >= end) c.t = st + (c.t - st) % Math.max(0.01, end - st); }
      else if (c.t >= end) {
        c.t = end;
        if (!o.hold) {
          if (full && this.act === n) { this.act = null; c.target = 0; c.fade = o.fadeOut || 0.3; }
          if (!full && this.up === n) { this.up = null; c.target = 0; c.fade = o.fadeOut || 0.2; }
        }
      }
      if (o.fadeAt != null && c.t >= o.fadeAt) { c.target = 0; c.fade = o.fadeOut || 0.25; if (full && this.act === n) this.act = null; if (!full && this.up === n) this.up = null; }
    }
    c.w = clamp(c.w + (c.target > 0 ? dt : -dt) / Math.max(0.01, c.fade), 0, 1);
    // [fix100] eased cross-fade (smoothstep: an outgoing and an incoming fade of the same length still add up to 1)
    c.e = c.w * c.w * (3 - 2 * c.w);
    const tt = o.reverse ? (end - c.t + (o.from || 0)) : c.t;
    c.a.time = clamp(tt, 0, c.dur - 0.001);
    return c.e;
  }
  setMorph(names, v) {
    for (const m of this.morphs) for (const n of names) { const i = m.morphTargetDictionary[n]; if (i !== undefined) m.morphTargetInfluences[i] = v; }
  }

  // ---- hands on a weapon: two-bone IK for each arm, then the hand turned to wrap the grip ----
  // targets: { R: {p, f, s}, L: {p, f, s} } in world space (p: palm point, f: finger direction, s: index-side direction)
  // T.blend: a weight under 1 really blends (part-way to the target); without it the old behaviour stays
  reach(side, T, w) {
    if (!T || w < 0.01) return;
    const B = this.B, P = side > 0 ? 'Right' : 'Left';
    const up = B[P + 'Arm'], lo = B[P + 'ForeArm'], hand = B[P + 'Hand'], mid = B[P + 'HandMiddle1'];
    // the wrist goes a little behind the palm point, against the finger direction
    const tgt = vIK.copy(T.p).addScaledVector(T.f, -0.075);
    up.getWorldPosition(pa); lo.getWorldPosition(pb); hand.getWorldPosition(pc);
    const l1 = pa.distanceTo(pb), l2 = pb.distanceTo(pc);
    const dvec = pd.copy(tgt).sub(pa); let dist = dvec.length();
    if (dist < 1e-4) return;
    const dn = dvec.divideScalar(dist); dist = clamp(dist, Math.abs(l1 - l2) + 0.01, (l1 + l2) * 0.999);
    const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    // elbows down and out
    const pole = pe.set(0, -1, 0).addScaledVector(this.left.set(Math.cos(this.yaw + this.twist), 0, -Math.sin(this.yaw + this.twist)), side > 0 ? -0.55 : 0.55).addScaledVector(T.f, -0.3);
    pole.addScaledVector(dn, -pole.dot(dn)); if (pole.lengthSq() < 1e-6) pole.set(0, -1, 0); pole.normalize();
    const elbow = pf.copy(pa).addScaledVector(dn, l1 * cosA).addScaledVector(pole, l1 * sinA);
    aimBone(up, lo, pg.copy(elbow).sub(pa), w, !!T.blend);
    lo.getWorldPosition(pb);
    aimBone(lo, hand, pg.copy(tgt).sub(pb), w, !!T.blend);
    // turn the hand
    hand.getWorldPosition(pc); mid.getWorldPosition(pb);
    const fCur = pb.sub(pc);
    const idx = B[P + 'HandIndex1'], pin = B[P + 'HandPinky1'];
    if (idx && pin) {
      idx.getWorldPosition(pa); pin.getWorldPosition(pd);
      const sCur = pa.sub(pd);
      orientBone(hand, fCur, sCur, T.f, T.s, w, !!T.blend);
    }
    this.curlFingers(side, T.curl ?? 1, w, T.trigger);
  }
  // fingers curl into a fist / round a handle (without moving the arm)
  // [fix100] worked in the hand's own space (no world matrices: the curl axes are fixed in the hand, cached once), and
  // skipped beyond 25 m, where nobody can see a finger
  curlFingers(side, curl = 1, w = 1, trigger = false) {
    if (curl <= 0 || w <= 0 || (this.camD2 ?? 0) > 625) return;
    const B = this.B, P = side > 0 ? 'Right' : 'Left', hand = B[P + 'Hand'];
    const FA = this._fax ||= {};
    if (FA[P] === undefined) {
      const mid = B[P + 'HandMiddle1'], idx = B[P + 'HandIndex1'], pin = B[P + 'HandPinky1'];
      const a = hand && mid && idx && pin && toHand(idx, hand, new THREE.Vector3()), b = a && toHand(pin, hand, new THREE.Vector3()), m = b && toHand(mid, hand, new THREE.Vector3());
      const sg = side > 0 ? 1 : -1;
      FA[P] = m ? { s: a.sub(b).normalize().multiplyScalar(sg), f: m.normalize().multiplyScalar(sg) } : null;
    }
    const X = FA[P]; if (!X) return;
    for (const f of ['Index', 'Middle', 'Ring', 'Pinky']) {
      const trig = side > 0 && f === 'Index' && trigger;
      for (let j = 1; j <= 3; j++) {
        const b = B[P + 'Hand' + f + j];
        if (b) turnInHand(b, hand, X.s, (trig ? (j === 1 ? 0.35 : 0.5) : j === 1 ? 0.95 : 0.9) * curl * w);
      }
    }
    const th = B[P + 'HandThumb2'];
    if (th) turnInHand(th, hand, X.f, 0.3 * curl * w);
  }
  // [push] foot planting: a foot on the floor stays where it was put. The captured stride, played faster or slower than it
  // was captured, blended walk -> run, started, stopped or turned on the spot, moves a planted foot a little across the
  // ground (skating). Each frame the part of the foot carrying the weight (heel or ball) is checked: whatever it moved
  // while down is taken back out (leg IK); once it lifts, the correction melts away over the swing. Also keeps toes out of
  // the floor (crouching, landing). Only for people near the camera (14 m; phones / tablets 10 m), alive and on their feet.
  plantFeet(dt, lying, actTotal, J) {
    const B = this.B, R = this.kind.footRest;
    const near = R && !this.kind.zombie && !lying && !this.dead && !this.mant && !this.fly && (this.camD2 ?? 0) < (tier() ? 100 : 196) && B.LeftToeBase && B.RightToeBase;
    const on = near && J.st !== 'air' && J.st !== 'prep';
    if (!on && this.fl) { this.fl.ok = false; for (const F of this.fl.f) { F.ox = damp(F.ox, 0, 12, dt); F.oz = damp(F.oz, 0, 12, dt); F.ca = F.ct = 0; } }
    const L = this.fl ||= { ok: false, f: [0, 1].map(() => ({ a: new THREE.Vector3(), t: new THREE.Vector3(), ox: 0, oz: 0, w: 0 })) };
    const sc = this.root.scale.y, ra = R ? R.a * sc : 0, rt = R ? R.t * sc : 0, I = this.ik;
    const gain = on ? (1 - actTotal) * (1 - J.w * 0.5) : 0;
    /* [wave3] stood still with a foot left out of place by the stop (held there by the planting), it takes a small step back
       under the body after a moment — lifted and set down over ~0.4 s, one foot then the other — instead of standing in a
       stretched stance until the next walk (or sliding back in) */
    const still = on && this.speed < 0.05 && (this.turnS || 0) < 0.02 && actTotal < 0.05 && J.w < 0.05;
    L.stillT = still ? (L.stillT || 0) + dt : 0;
    for (let k = 0; k < 2; k++) {
      const F = L.f[k], P = k ? 'Right' : 'Left', O = L.f[1 - k];
      if (!still) { F.st = null; F.stE = -1; }
      if (F.st == null && still && near && L.stillT > 0.3 && O.st == null && (O.stE ?? -1) < L.stillT - 0.12 && Math.hypot(F.ox, F.oz) > 0.045 * sc) { F.st = 0; F.sx = F.ox; F.sz = F.oz; }
      let lift = 0;
      if (F.st != null) {
        F.st += dt; const u = Math.min(1, F.st / 0.4), e = 1 - smooth(0, 1, u);
        F.ox = F.sx * e; F.oz = F.sz * e; lift = 0.045 * sc * Math.sin(Math.PI * Math.min(1, u * 1.1));
        if (u >= 1) { F.st = null; F.stE = L.stillT; }
        F.lf = lift;
      } else if (F.lf) { lift = F.lf *= Math.exp(-12 * dt); if (lift < 1e-3) F.lf = 0; }   /* [wave3] a step cut short (walking off mid-step) sets the foot down over ~0.1 s; it used to drop 3-4 cm in one frame and kick the knee ~8 cm */
      if (near) {
        const ft = B[P + 'Foot'], toe = B[P + 'ToeBase'];
        ft.getWorldPosition(pa); toe.getWorldPosition(pb);
        const floor = (this.gy ?? 0) + this.liftK + (I ? (k ? I.r : I.l) : 0);
        const ha = pa.y - floor - ra, ht = pb.y - floor - rt;
        const ca0 = 1 - smooth(0.018, 0.045, ha), ct0 = 1 - smooth(0.018, 0.045, ht);
        const ca = Math.min(ca0, F.ca ?? 0), ct = Math.min(ct0, F.ct ?? 0), c = Math.max(ca, ct) * gain;   // down this frame AND the last (a foot still coming down isn't skating)
        F.ca = ca0; F.ct = ct0;
        if (on && L.ok && c > 0.01 && F.st == null) {
          // how far the weight-bearing point moved since last frame (heel and ball weighted by how firmly each is down)
          const sx = ((pa.x - F.a.x) * ca + (pb.x - F.t.x) * ct) / (ca + ct), sz = ((pa.z - F.a.z) * ca + (pb.z - F.t.z) * ct) / (ca + ct);
          if (sx * sx + sz * sz < 0.09) { F.ox -= sx * c; F.oz -= sz * c; }
        }
        const rel = on ? 1 - Math.max(ca0, ct0) * gain : 0;   // lifting: let the correction go (fully gone by mid-swing)
        if (rel > 0.01 && F.st == null) { const e = Math.exp(-14 * rel * dt); F.ox *= e; F.oz *= e; }
        const m = Math.hypot(F.ox, F.oz), mx = 0.22 * sc; if (m > mx) { F.ox *= mx / m; F.oz *= mx / m; }   /* [wave3] (the hard stop is further out: what shows is eased past 8 cm, below) */
        F.a.copy(pa); F.t.copy(pb);
        // toes / heel never sink into the floor
        F.up = Math.max(lift, Math.max(0, -ht - 0.004, -ha - 0.004) * (1 - actTotal));
      } else F.up = 0;
    }
    /* [wave3] what the feet are actually moved by: eased past 8 cm toward a 0.15 m limit (a foot held back too far used to hit a hard
       stop and lurch); and never so far inward that it crosses the other one (a strafe or a sharp turn slid the planted
       foot across the body and the legs scissored) */
    const lx = Math.cos(this.yaw), lz = -Math.sin(this.yaw), k0 = 0.08 * sc, kS = 0.07 * sc;
    for (const F of L.f) { const m = Math.hypot(F.ox, F.oz), e = m > k0 ? (k0 + kS * Math.tanh((m - k0) / kS)) / m : 1; F.dx = F.ox * e; F.dz = F.oz * e; }
    if (near) {
      const FL = L.f[0], FR = L.f[1], gap = 0.1 * sc;
      const sep = (FL.a.x + FL.dx - FR.a.x - FR.dx) * lx + (FL.a.z + FL.dz - FR.a.z - FR.dz) * lz;
      if (sep < gap) {
        const inL = Math.max(0, -(FL.dx * lx + FL.dz * lz)), inR = Math.max(0, FR.dx * lx + FR.dz * lz), tot = inL + inR;
        if (tot > 1e-5) {
          const f = Math.min(1, (gap - sep) / tot);
          FL.dx += lx * inL * f; FL.dz += lz * inL * f; FR.dx -= lx * inR * f; FR.dz -= lz * inR * f;
          // the held-back amount that would cross is given up for good (the foot slides out, it doesn't spring back in)
          for (const F of L.f) { const m = Math.hypot(F.dx, F.dz), u = m > k0 ? (k0 + kS * Math.atanh(Math.min(0.999, (m - k0) / kS))) / m : 1; F.ox = F.dx * u; F.oz = F.dz * u; }
        }
      }
    }
    for (let k = 0; k < 2; k++) { const F = L.f[k]; if (Math.abs(F.dx) > 0.002 || Math.abs(F.dz) > 0.002 || F.up > 0.002) this.legIK(k ? 'Right' : 'Left', F.up, F.dx, F.dz); }
    L.ok = !!on;
  }
  // [fix100] two-bone leg IK: lift this foot by r metres (world up), knee keeps its own bend direction, foot stays level
  // [push] (dx, dz: also move it across the floor — the planted-foot correction)
  legIK(P, r, dx = 0, dz = 0) {
    if (r < 0.003 && Math.abs(dx) < 0.002 && Math.abs(dz) < 0.002) return;
    const B = this.B, up = B[P + 'UpLeg'], lo = B[P + 'Leg'], ft = B[P + 'Foot'];
    if (!up || !lo || !ft) return;
    ft.getWorldQuaternion(qF1);
    up.getWorldPosition(pa); lo.getWorldPosition(pb); ft.getWorldPosition(pc);
    const l1 = pa.distanceTo(pb), l2 = pb.distanceTo(pc);
    const tgt = pf.copy(pc); tgt.y += Math.max(0, r); tgt.x += dx; tgt.z += dz;   // [push]
    const dn = pd.copy(tgt).sub(pa); let dist = dn.length(); if (dist < 1e-4) return;
    dn.divideScalar(dist);
    /* [wave3] soft reach: past 97% of the leg's length the foot only creeps further out, so the knee eases straight instead of
       locking with a snap (and the foot falls a touch short of the target rather than the leg popping) */
    const lmax = l1 + l2, lhi = lmax * 0.998, ls = Math.min(lhi, Math.max(lmax * 0.97, pa.distanceTo(pc)));   /* (from the clip's own reach: a leg the clip already holds straight isn't pulled short) */
    if (dist > ls) dist = lhi - ls > 1e-5 ? ls + (lhi - ls) * (1 - Math.exp(-(dist - ls) / (lhi - ls))) : ls;
    dist = Math.max(dist, Math.abs(l1 - l2) + 0.01);
    if (dist < pa.distanceTo(tgt) - 1e-4) tgt.copy(pa).addScaledVector(dn, dist);
    const cosA = clamp((l1 * l1 + dist * dist - l2 * l2) / (2 * l1 * dist), -1, 1), sinA = Math.sqrt(1 - cosA * cosA);
    /* [wave3] which way the knee bends: from the shin's own hinge (its local -X on every body here), not from the captured
       knee's offset off the hip-foot line: on a nearly straight leg that offset is a few mm of noise and flips side, and the
       knee jumped by a hand's width in one frame */
    lo.getWorldQuaternion(qF2); vIK.set(-1, 0, 0).applyQuaternion(qF2);
    const pole = pe.crossVectors(dn, vIK);
    if (pole.lengthSq() < 1e-4) { pole.copy(pb).sub(pa); pole.addScaledVector(dn, -pole.dot(dn)); }
    if (pole.lengthSq() < 1e-6) pole.set(Math.sin(this.yaw), 0, Math.cos(this.yaw)); pole.normalize();
    const knee = pg.copy(pa).addScaledVector(dn, l1 * cosA).addScaledVector(pole, l1 * sinA);
    aimBone(up, lo, vIK.copy(knee).sub(pa));
    lo.getWorldPosition(pb);
    aimBone(lo, ft, vIK.copy(tgt).sub(pb));
    ft.parent.getWorldQuaternion(qF2).invert(); ft.quaternion.copy(qF2.multiply(qF1));
  }
}
// [fix100] a point / a turn of a bone, in its hand's space (walking the local transforms: no world matrices)
const qF1 = new THREE.Quaternion(), qF2 = new THREE.Quaternion(), vF1 = new THREE.Vector3(), vF2 = new THREE.Vector3(), vF3 = new THREE.Vector3();
function toHand(bone, hand, out) {
  out.set(0, 0, 0);
  for (let o = bone; o !== hand; o = o.parent) { if (!o) return null; out.multiply(o.scale).applyQuaternion(o.quaternion).add(o.position); }
  return out;
}
function turnInHand(b, hand, axisH, a) {
  if (Math.abs(a) < 1e-4) return;
  qF2.identity();
  for (let o = b.parent; o !== hand; o = o.parent) { if (!o) return; qF2.premultiply(o.quaternion); }
  vF3.copy(axisH).applyQuaternion(qF2.invert());
  b.quaternion.premultiply(qF2.setFromAxisAngle(vF3, a));
}
const vIK = new THREE.Vector3(), pa = new THREE.Vector3(), pb = new THREE.Vector3(), pc = new THREE.Vector3(), pd = new THREE.Vector3(), pe = new THREE.Vector3(), pf = new THREE.Vector3(), pg = new THREE.Vector3();
