// Zombie_Apocalypse — the dead. Every zombie is one of the real bodies, re-skinned by a shader: grey-green skin with
// dark veins and bruises, milky eyes, yellow teeth, blood round the mouth and down the shirt, filthy clothes.
// They shamble on the captured zombie walk, arms reaching once they've got you. Their minds:
//  - they SEE you in front of them (much less at night — unless your flashlight is on), never through walls;
//  - they HEAR you: running, gunshots (very far), breaking glass, doors, a thrown bottle smashing;
//  - they follow the route map round walls and fences, and beat on closed doors until they break;
//  - close up they claw at you, or grab hold and try to bite (break free!);
//  - hits make them flinch and stagger; heavy blows knock them down and they get back up — only the head kills
//    for sure. Runners (more of them at night) sprint.
import * as THREE from 'three';
import { C, emit } from './state.js';
import { tier } from './tex.js';
import { Soldier, zombieKind, clamp, lerp, wrapPi, damp, dampAngle, aimBone, addTurn } from './soldier.js';
import { applyLook, lookFor, lkOf, kindName, outfit, chFinish, chKey, faceLod } from './looks.js';   // [mob] faceLod   // [gfx] chFinish: the character finish   // [fix100] outfit: Dale's dyed work clothes
import { hairDead } from './hair.js';   // [content] (after looks.js: hair.js -> looks.js -> hair.js first broke looks.js's top level: STYLES before initialization)
import { refreshHitShapes } from './combat.js';   // [content] (after looks.js: combat -> people -> drive -> net -> hair.js reached hair.js before looks.js)

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rnd = (a, b) => a + Math.random() * (b - a);
const tv = V(), tv2 = V(), eye = V(), tgt = V();

// ---------------------------------------------------------------- the look
// 12 looks per body: each one its own cloth colours (hue turned), filth, amount of blood (fresh and wet, or old
// and dried brown) and skin pallor, on top of a random seed for where the veins, bruises and splashes fall
const ZMATS = new Map();
const vr = (v, k) => { const x = Math.sin(v * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); };
export const ZLOOKS = 12;
const SLOTN = { skin: 0, cloth: 1, eye: 2, teeth: 3, hair: 4, mixed: 5 };
// amt: a {value} uniform 0..1 for a body still turning (the colour drains out of them as they lie there)
function zombify(src, slot, variant, mouthY = 1.57, amt = null) {
  // [zReal] variant 100+: a boss's look (more rotten: more wounds, more blood, filthier) — the same look underneath
  const sp = Math.floor(variant / 100), boss = sp === 1; variant %= 100;   // [content] 2+: a special's look (SPEC_TYPES[..].look)
  if (tier() > 1) variant %= 4;   // phones: 4 looks per body, not 12 (a third of the materials to keep and switch between)
  const key = src.uuid + ':' + (sp ? 's' + sp : '') + variant + ':' + slot;   // [content]
  if (!amt && ZMATS.has(key)) return ZMATS.get(key);
  const m = src.clone();
  const LK = lkOf(src);   // a look's dye (looks.js): the dead wear the same clothes and skin, dyed the same way first
  m.metalness = 0; m.metalnessMap = null;
  const v = variant;
  m.roughness = slot === 'skin' ? 0.74 : slot === 'eye' ? 0.15 : slot === 'mixed' ? 0.8 : 0.95;
  const U = {
    zSlot: { value: SLOTN[slot] }, zSeed: { value: v * 7.31 + 1.7 },
    zTint: { value: new THREE.Color([0x92a08c, 0x9ea094, 0x889a94, 0xa4a69a][v % 4]) },   // [extra] cooler grey-green
    zHue: { value: (vr(v, 1) - 0.5) * 0.7 }, zDirt: { value: boss ? 1 : 0.3 + vr(v, 2) * 0.7 }, zBlood: { value: boss ? 1.15 : 0.3 + vr(v, 3) * 0.8 },
    zPale: { value: 0.85 + vr(v, 4) * 0.3 }, zDry: { value: vr(v, 5) < 0.5 ? 1 : 0 }, zMouthY: { value: mouthY }, zAmt: amt || { value: 1 },
    zBoss: { value: boss ? 1 : 0 },   // [zReal]
  };
  // [content] the specials' own look: a fresh RUNNER (colour still in the skin, blood wet), a yellow-green swollen
  // BLOATER, a bloodless blue-white SCREAMER, a CRAWLER torn half apart (wound + rip pattern of a boss)
  if (sp === 2) { U.zAmt = amt || { value: 0.62 }; U.zBlood.value = 1.15; U.zDry.value = 0; U.zDirt.value = 0.25; }
  else if (sp === 3) { U.zTint.value.set(0xb2b06e); U.zPale.value = 0.95; U.zBlood.value = 0.45; U.zDirt.value = 0.95; U.zDry.value = 1; }
  else if (sp === 4) { U.zTint.value.set(0xb6bcc8); U.zPale.value = 1.18; U.zBlood.value = 0.9; U.zDirt.value = 0.35; }
  else if (sp === 6) { U.zBoss.value = 1; U.zBlood.value = 1.2; U.zDirt.value = 1; }
  // [zReal] desktop: real relief (wounds sunk in, swollen rims, raised veins, pores, cloth creases) through the
  // lighting normal; phones keep the flat (cheaper) version
  if (tier() <= 1 && !C.mobile) m.defines = Object.assign({}, m.defines, { ZHI: 1 });
  m.userData.zU = U;
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, U); if (LK) Object.assign(sh.uniforms, LK.U);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBind;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBind = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
${LK ? LK.decl : ''}
        uniform float zSlot, zSeed, zHue, zDirt, zBlood, zPale, zDry, zMouthY, zAmt, zBoss; uniform vec3 zTint; varying vec3 vBind;
        float zh(vec3 p){ return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float zn(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(mix(zh(i), zh(i + vec3(1,0,0)), f.x), mix(zh(i + vec3(0,1,0)), zh(i + vec3(1,1,0)), f.x), f.y),
                     mix(mix(zh(i + vec3(0,0,1)), zh(i + vec3(1,0,1)), f.x), mix(zh(i + vec3(0,1,1)), zh(i + vec3(1,1,1)), f.x), f.y), f.z); }
        float zf(vec3 p){ return zn(p) * 0.55 + zn(p * 2.3 + 3.1) * 0.3 + zn(p * 5.1 + 7.7) * 0.15; }
        vec3 zhue(vec3 c, float h){   // turn the colour round the colour wheel (YIQ), keeping its brightness
          float Y = dot(c, vec3(0.299, 0.587, 0.114)), I = dot(c, vec3(0.596, -0.274, -0.322)), Q = dot(c, vec3(0.211, -0.523, 0.312));
          float cs = cos(h), sn = sin(h); float I2 = I * cs - Q * sn, Q2 = I * sn + Q * cs;
          return max(vec3(Y + 0.956 * I2 + 0.621 * Q2, Y - 0.272 * I2 - 0.647 * Q2, Y - 1.106 * I2 + 1.703 * Q2), 0.0); }`)
      .replace('#include <map_fragment>', `
        #ifdef USE_MAP
          vec4 texel = texture2D(map, vMapUv);
          vec3 c = ${LK ? 'lkDye(texel.rgb, vMapUv)' : 'texel.rgb'};
        #else
          vec3 c = diffuseColor.rgb;
          vec4 texel = vec4(1.0);
        #endif
        vec3 c0 = c;
        vec3 P = vBind * 9.0 + zSeed;
        float L = dot(c, vec3(0.3, 0.59, 0.11));
        float blood = 0.0, hairW = 0.0;
        // blood from the mouth down the chin, neck and front of the shirt
        float front = smoothstep(0.0, 0.08, vBind.z);
        float mouth = smoothstep(0.05, 0.0, abs(vBind.y - zMouthY + 0.01)) * smoothstep(0.045, 0.0, abs(vBind.x)) * front;   // [design] round the lips and down the chin, not a red blush over both cheeks
        float drip = smoothstep(zMouthY + 0.05, zMouthY - 0.47, vBind.y) * smoothstep(zMouthY - 0.62, zMouthY - 0.37, vBind.y + zf(vec3(vBind.x * 30.0, 0.0, zSeed)) * 0.4) * smoothstep(0.16, 0.0, abs(vBind.x + (zf(vec3(vBind.y * 6.0, zSeed, 1.0)) - 0.5) * 0.25)) * front;
        // splashes run downward (stretched tall), never round polka dots
        float splat = smoothstep(0.66, 0.72, zf(vec3(P.x * 0.7, P.y * 0.25, P.z * 0.7) + 11.0)) * zBlood;
        // --- dead skin: corpse-grey (dark skin lifted toward the same grey), veins, bruising
        vec3 dead = mix(vec3(L), vec3(0.45), 0.35) * zTint * min(zPale, 1.0);   // [extra] no 1.25 boost: grey, not glowing
        vec3 cs = mix(c, dead, 0.82);
        float zbn = zf(P * 0.5 + 5.0);   // [design] one blotch noise: the bruises, and where the veins show (in patches, not a net of glossy worms all over)
        float vein = (1.0 - smoothstep(0.0, 0.022, abs(zf(P * 1.6) - 0.5))) * smoothstep(0.4, 0.62, zbn);
        cs = mix(cs, vec3(0.2, 0.17, 0.24), vein * 0.32);
        float bruise = smoothstep(0.55, 0.75, zbn);
        cs = mix(cs, vec3(0.35, 0.28, 0.3), bruise * 0.45);
        cs *= 0.85 + zf(P * 3.0) * 0.25;
        cs *= 1.0 - pow(1.0 - abs(zn(P * 22.0) * 2.0 - 1.0), 8.0) * 0.06 * smoothstep(1.3, 1.5, vBind.y);   // [extra-i] fine short wrinkles on the face/neck only (the old contour-line creases looked like worms)
        // [zReal] lividity: the blood has settled low in the body — legs and hands mottled purple-grey
        cs = mix(cs, cs * vec3(0.8, 0.62, 0.74), smoothstep(0.9, 0.15, vBind.y) * 0.45 * (0.55 + 0.45 * zf(P * 0.7 + 13.0)));
        // [zReal] open wounds: ragged gashes (torn along the body, not round), wet dark meat inside, a raw red edge
        // with yellow fat showing, and a swollen bruise round them. Bosses are far more torn up.
        float wn = zf(vec3(P.x * 0.9, P.y * 0.42, P.z * 0.9) + 31.0) + (zn(P * 6.0) - 0.5) * 0.06;
        float wT = 0.715 - zBoss * 0.05 - zBlood * 0.015;
        float wound = smoothstep(wT, wT + 0.025, wn) * (1.0 - mouth);
        float wRim = smoothstep(wT - 0.08, wT, wn) * (1.0 - wound);
        cs = mix(cs, vec3(0.3, 0.17, 0.22), wRim * 0.65);
        vec3 meat = mix(vec3(0.36, 0.05, 0.035), vec3(0.07, 0.008, 0.006), smoothstep(wT + 0.02, wT + 0.09, wn));
        meat = mix(meat, vec3(0.62, 0.48, 0.3), smoothstep(wT + 0.01, wT + 0.025, wn) * (1.0 - smoothstep(wT + 0.025, wT + 0.045, wn)) * 0.55);
        cs = mix(cs, meat, wound);
        float zRS = (-wound * smoothstep(wT, wT + 0.1, wn) * 0.006 + wRim * 0.0018 + vein * 0.0003) * (1.0 - mouth);
        float bs = max(mouth * 1.2, max(drip * 0.8 * zBlood, splat * 0.6));
        // --- clothes: another colour, filthy, torn, whites gone yellow-grey, soaked down the front, mud on the shoes
        vec3 cc = zhue(c, zHue);
        cc = mix(cc, cc * vec3(0.78, 0.74, 0.62), smoothstep(0.6, 0.9, L));
        cc = mix(cc, cc * vec3(0.7, 0.62, 0.46), smoothstep(0.35, 0.8, L) * (0.5 + 0.5 * zf(P * 1.2 + 50.0)));   // [zReal] whites gone sweat-yellow and grimy
        cc = mix(cc, vec3(dot(cc, vec3(0.3, 0.59, 0.11))), 0.4) * 0.8;
        float dirt = smoothstep(0.45, 0.8, zf(P * 0.9 + 2.0)) * zDirt;
        cc = mix(cc, vec3(0.28, 0.22, 0.15), dirt * 0.6);
        // [zReal] torn clothes: long ragged rips with a frayed dark edge, the grey, scratched-up skin showing through
        float tn = zf(vec3(P.x * 1.3, P.y * 0.5, P.z * 1.3) + 9.0) + (zn(P * 7.0) - 0.5) * 0.1;
        float tK = (0.55 + zDirt * 0.45) * step(0.2, vBind.y);
        float tear = smoothstep(0.73, 0.745, tn - zBoss * 0.04) * tK;
        float tearE = smoothstep(0.67, 0.73, tn - zBoss * 0.04) * tK - tear;
        cc *= 1.0 - tearE * 0.5;
        vec3 thru = mix(vec3(L), vec3(0.45), 0.6) * zTint * 0.95 * zPale * (0.8 + zf(P * 3.0) * 0.3);
        thru = mix(thru, vec3(0.32, 0.05, 0.04), smoothstep(0.55, 0.8, zf(vec3(P.x * 2.0, P.y * 6.0, P.z * 2.0) + 17.0)) * 0.7);
        cc = mix(cc, thru, tear);
        // [zReal] mud and road filth splashed up the trouser legs from the feet
        cc = mix(cc, vec3(0.17, 0.13, 0.09), smoothstep(0.6, 0.05, vBind.y + (zf(P * 1.5 + 40.0) - 0.5) * 0.4) * 0.6 * zDirt);
        cc = mix(cc, vec3(0.12, 0.09, 0.06), smoothstep(0.12, 0.0, vBind.y) * 0.55);
        float zRC = (zf(vec3(P.x * 2.5, P.y * 0.9, P.z * 2.5)) - 0.5) * 0.004 + tearE * 0.0015 - tear * 0.0025;
        float bc = max(drip * zBlood, smoothstep(0.6, 0.68, zf(vec3(P.x * 0.55, P.y * 0.45, P.z * 0.55) + 21.0) + (zn(P * 12.0) - 0.5) * 0.08) * 0.85 * zBlood * smoothstep(0.35, 0.55, vBind.y));   // [extra] ragged, shorter, fades below the knee
        // --- hair: matted, greyed, dull
        vec3 ch = mix(c, vec3(L) * 0.7, 0.6);
        float zRel = 0.0, zWet = 0.0;   // [zReal] relief height (m) and wet flesh
        float clothW = 0.0;   // [extra] blood soaks INTO cloth (multiply): white goes maroon, never pink
        if (zSlot < 0.5) { c = cs; blood = bs; zRel = zRS; zWet = wound; }
        else if (zSlot < 1.5) { c = cc; blood = bc; zRel = zRC; clothW = 1.0; }
        else if (zSlot < 2.5) { c = mix(c, vec3(0.7, 0.69, 0.6), 0.74); }      // eyes: milky, clouded over ([design] a ghost of the iris left: not blank white ovals)
        else if (zSlot < 3.5) { c = c * vec3(0.8, 0.68, 0.45); blood = 0.5; }     // teeth: yellow-brown, bloody
        else if (zSlot < 4.5) { c = ch; hairW = 1.0; }
        else {   // one mesh for everything (skin, clothes, hair): sort the texels by colour
          vec3 cg = sqrt(c);   // judged in display (sRGB-ish) values: the texture arrives linear
          float sat = max(cg.r, max(cg.g, cg.b)) - min(cg.r, min(cg.g, cg.b));
          float skinM = step(cg.b, cg.g + 0.01) * step(cg.g, cg.r + 0.01) * smoothstep(0.05, 0.12, sat) * (1.0 - smoothstep(0.45, 0.6, sat));
          float hairM = step(zMouthY - 0.08, vBind.y) * (1.0 - skinM) * step(dot(cg, vec3(0.3, 0.59, 0.11)), 0.3);
          float clothM = max(0.0, 1.0 - skinM - hairM);
          c = cs * skinM + cc * clothM + ch * hairM;
          blood = bs * skinM + bc * clothM;
          hairW = hairM; clothW = clothM;   // [extra]
          zRel = zRS * skinM + zRC * clothM; zWet = wound * skinM;
        }
        // old blood is near black-red; dried brown on some of them (never round the mouth: that's fresh)
        vec3 bcol = mix(vec3(0.2, 0.012, 0.008), vec3(0.36, 0.024, 0.014), zf(P * 4.0));   // [blood] red, not black
        bcol = mix(bcol, vec3(0.2, 0.045, 0.025), zDry * (0.6 + 0.4 * zf(P * 2.0)) * (1.0 - mouth));
        blood = clamp(blood, 0.0, 1.0);
        // [zReal] a stain dries from the edge in: a brown crust round the rim, still wet and dark in the middle
        bcol = mix(bcol, vec3(0.22, 0.05, 0.028), (1.0 - smoothstep(0.3, 0.85, blood)) * 0.55 * (1.0 - mouth));
        zWet = max(zWet, smoothstep(0.5, 0.95, blood) * (1.0 - zDry * 0.7));
        c = mix(c, mix(bcol, c * bcol * 2.6, clothW), blood * 0.9);   // [extra] cloth: multiplied
        c = mix(c0, c, zAmt);
        diffuseColor.rgb *= c;
        diffuseColor.a *= texel.a;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.4, blood * 0.8 * (1.0 - zDry * 0.7) * zAmt);   // fresh blood is wet
        roughnessFactor = mix(roughnessFactor, 0.36, zWet * zAmt);   // [zReal] wet blood and open flesh glisten ([design] a sheen, not a mirror: 0.22 flared in full sun)
        roughnessFactor = mix(roughnessFactor, 0.9, hairW * zAmt);`)
      // [zReal] relief: the height above (metres) tilts the lighting normal (screen-space bump, scale-independent)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifdef ZHI
        {
          float zh0 = (zRel + (zn(P * 14.0) - 0.5) * 0.0006 * (1.0 - hairW) * step(zSlot, 0.5)) * zAmt * (1.0 - smoothstep(4.0, 12.0, length(vViewPosition)));
          vec3 zdx = dFdx(-vViewPosition), zdy = dFdy(-vViewPosition);
          vec3 zr1 = cross(zdy, normal), zr2 = cross(normal, zdx);
          float zdet = dot(zdx, zr1);
          vec3 zgr = sign(zdet) * (dFdx(zh0) * zr1 + dFdy(zh0) * zr2);
          normal = normalize(abs(zdet) * normal - zgr * 1.4);
        }
        #endif`);
    // [gfx] the finish: a cold rim on dead skin, fuzz on the rags, the hair's highlight dulled; eyes and teeth left out
    chFinish(sh, { skin: '(step(zSlot, 0.5) + step(4.5, zSlot) * max(0.0, 1.0 - clothW - hairW)) * (1.0 - min(1.0, zWet * 1.5))', cloth: 'clothW', hair: 'hairW * 0.05', tint: 'mix(vec3(1.0), vec3(0.8, 1.0, 0.9), zAmt)' });   // [gfx-i] dead hair stays matte (no satin strand sheen in sun)
    // [gfx] wet flesh and fresh blood: a sharp, bright glint off the wound
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `outgoingLight *= 1.0 - zWet * zAmt * 0.18 * (1.0 - saturate(dot(normalize(normal), normalize(vViewPosition))));
      #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'zombie-v4' + (LK ? LK.key : '') + chKey();   // [gfx]
  m.needsUpdate = true;
  if (!amt) ZMATS.set(key, m);
  return m;
}
export function slotOf(o) {
  const n = (o.name + ' ' + (o.material && o.material.name)).toLowerCase();
  if (n.includes('ch03')) return 'mixed';
  if (n.includes('eye')) return 'eye';
  if (n.includes('teeth')) return 'teeth';
  if (n.includes('hair') || n.includes('beard')) return 'hair';
  if (/headwear|hat|cap\b|helmet/.test(n)) return 'cloth';   // [zReal] ("headwear" has "head" in it: hats were getting skin, veins and wounds)
  if (n.includes('skin') || n.includes('body') || n.includes('head')) return 'skin';
  return 'cloth';
}
// where the mouth is on this body (in its bind pose): just under the head bone
function mouthOf(o) {
  if (/ch03/i.test(o.name + (o.material && o.material.name))) return 1.385;   // her lips (1.5 was her forehead: the old sunglasses hid the smear)
  const sk = o.skeleton; if (!sk) return 1.57;
  const i = sk.bones.findIndex(b => /Head$/.test(b.name)); if (i < 0) return 1.57;
  return tv.setFromMatrixPosition(tm.copy(sk.boneInverses[i]).invert()).y - 0.068;
}
const tm = new THREE.Matrix4();
// amt: see zombify — a body that's still turning gets its own materials so the change can creep over it
export function dressZombie(s, variant, amt = null) {
  s.root.traverse(o => {
    if (!o.isMesh || !o.material || o.userData.zDressed === variant && !amt || o.userData.lkKeep) return;
    // her hair (hair.js): its own dead version — matted, dull, filthy — never zombify()'s (that would lose the strands)
    if (o.userData.hair) { if (amt) o.material = hairDead(o, amt); else if (o.userData.zDressed !== -1) o.material = hairDead(o); o.userData.zDressed = variant; return; }
    const slot = o.userData.lkSlot || slotOf(o), nm = (o.name + o.material.name).toLowerCase();
    // every one of them different: caps on some, the beard or hair gone on others (a look from looks.js already is)
    if (!s.keepLook && !s.lookL && o.userData.zDressed == null) {   // ([zReal] only the first time: a boss re-dress keeps its cap)
      if (nm.includes('headwear')) o.visible = Math.random() < 0.3;
      else if (nm.includes('beard')) o.visible = Math.random() < 0.7;
      else if (nm.includes('hair')) o.visible = Math.random() < 0.9;
    }
    const src = o.userData.zSrc || o.material;
    o.userData.zSrc = src;
    o.material = zombify(src, slot, variant, mouthOf(o), amt);
    o.userData.zDressed = variant;
  });
}
// a person going grey where they lie (people.js: startTurning when they go down, turnAmount(k) as k goes 0 -> 1)
export function startTurning(s, variant) {
  if (s.zTurn) return s.zTurn;
  s.zTurn = { value: 0 }; s.keepLook = true;
  dressZombie(s, variant, s.zTurn);
  s.zVariant = variant;
  return s.zTurn;
}
export function turnAmount(s, k) {
  if (!s.zTurn) return;
  const prev = s.zTurn.value; s.zTurn.value = clamp(k, 0, 1);
  // a couple of twitches as it takes them
  for (const at of [0.6, 0.85]) if (prev < at && k >= at) s.spasm = 1;
}
// the man with the truck keys: [fix100] his own clothes re-dyed (looks.js) as a hi-vis orange work shirt over dark
// work trousers — folds, seams and creases kept, no cylinder strapped round him. (The old vest mesh is only for a
// body that has no look to dye.)
const DALE_TOP = 0xf2741c, DALE_BOT = 0x2b3140;
function vest(s) {
  if (s.lookL && s.lookU) { outfit(s, DALE_TOP, DALE_BOT); s.daleDye = true; return; }   // [fix100]
  const B = s.B, g = new THREE.Group();
  const m = new THREE.MeshStandardMaterial({ color: 0xff6a10, roughness: 0.7, emissive: 0x401800, emissiveIntensity: 0.3 });
  const strip = new THREE.MeshStandardMaterial({ color: 0xd8d8d0, roughness: 0.3, metalness: 0.4 });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.17, 0.42, 14, 1, true), m); body.material.side = THREE.DoubleSide; body.scale.set(1.08, 1, 0.78);
  g.add(body);
  for (const y of [-0.08, 0.06]) { const b = new THREE.Mesh(new THREE.CylinderGeometry(0.193, 0.185, 0.035, 14, 1, true), strip); b.position.y = y; b.scale.set(1.08, 1, 0.78); g.add(b); }
  B.Spine1.updateWorldMatrix(true, false);
  const p = B.Spine1.getWorldPosition(V()); p.y += 0.06;
  g.position.copy(p); g.updateMatrix();
  g.matrix.premultiply(B.Spine1.matrixWorld.clone().invert());
  g.matrix.decompose(g.position, g.quaternion, g.scale);
  B.Spine1.add(g);
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
}

// ---------------------------------------------------------------- the horde
export const Z = { list: [], pool: [], swings: null, target: 14, hordeT: 0 };
// the current difficulty (main.js sets it): count, speed (walkers), run (runners), dmg, big (chance), bigMul, allRun
const HPK = { EASY: 0.75, MEDIUM: 1, HARD: 1.1, EXTREME: 1.2, APOCALYPSE: 1.35, ZombieX: 1.5 };   // tougher on the harder settings (headshots still kill)
export const DIFF = { cur: { count: 1, speed: 1, run: 1, dmg: 1, big: 0.05, bigMul: 1, allRun: false } };
let NEXT = 1, MADE = 0;
// ---------------------------------------------------------------- [boss] the special ones (bosses.js does the rest)
// Every multiplier is against that difficulty's ordinary zombie. size: how tall (the whole body scaled); speed, dmg,
// hp: x the normal one; kd: how often a knockdown just doesn't take; vp: voice pitch (deeper); mass: how hard the
// crowd shoves it (separate() in main.js); atkRate: the swing's playback (slower, heavier); atkR: claw reach (m).
export const BOSS_TYPES = {
  mini: { name: 'MINI BOSS', size: 2, speed: 2, dmg: 2, hp: 2, kd: 0.5, vp: 0.72, mass: 0.25, atkRate: 0.85, room: 0.6 },
  boss: { name: 'BOSS', size: 2.6, speed: 0.9, dmg: 5, hp: 10, kd: 0.8, vp: 0.58, mass: 0.12, atkRate: 0.62, room: 0.9, heavy: true },
  giant: { name: 'THE ZOMBIE', size: 10, speed: 0.6, dmg: 8, hp: 60, kd: 1, vp: 0.42, mass: 0.01, atkRate: 0.5, room: 3, heavy: true },
};
// filled in by bosses.js: allow() (may one roll here?), rolled(u) (a mini boss / boss just rolled), think(u, dt, P, G)
// (The Zombie's own mind), heavyHit(u, victim) (a boss's blow lands), step(u, e) (a boss's foot comes down)
export const BOSSH = {};
const PLAIN = { size: 1, speed: 1, dmg: 1, hp: 1, kd: 0, vp: 1, mass: 1, atkRate: 1 };
// ---------------------------------------------------------------- [content] the special dead (bosses.js does the rest)
// Mixed in by difficulty (SPEC_RATE: the share of new ones that are special). All rolled on the host / single player;
// a client gets the type with the host's zombie state (net.js [13]) and dresses its copy the same way.
//  RUNNER   fresh: colour still in the skin, wet blood, sprints flat out
//  CRAWLER  both legs gone below the knee: drags itself along the ground on its back, low and quiet, hard to spot
//  BLOATER  swollen with gas: slow and tough; it bursts when it dies and the cloud burns your lungs (keep back)
//  SCREAMER starved, blue-white: when it sees you it rears back and shrieks, and every one of the dead near it comes
//  RIOT     riot police: helmet, vest, pads and shin guards — hits from the front glance off; go for the head or back
export const SPEC_TYPES = {
  runner: { name: 'RUNNER', many: 'RUNNERS', look: 2, hp: 0.85, vp: 1.07 },
  crawler: { name: 'CRAWLER', many: 'CRAWLERS', look: 6, hp: 0.7, vp: 0.95 },
  bloater: { name: 'BLOATER', many: 'BLOATERS', look: 3, hp: 1.5, vp: 0.76 },
  screamer: { name: 'SCREAMER', many: 'SCREAMERS', look: 4, hp: 0.75, vp: 1.12 },
  riot: { name: 'RIOT', many: 'RIOT', look: 0, hp: 1.25, vp: 0.92 },
};
const SPEC_RATE = { EASY: 0.1, MEDIUM: 0.18, HARD: 0.24, EXTREME: 0.3, APOCALYPSE: 0.34, ZombieX: 0.38 };
const SPEC_CAP = { runner: 8, crawler: 6, bloater: 4, screamer: 2, riot: 5 };
// filled in by bosses.js: allow() (may one roll?), scream(u) (a screamer's shriek), armor(u, info) (a hit glanced off)
export const SPECH = {};
function rollSpec() {
  const D = DIFF.cur; if (Math.random() >= (SPEC_RATE[D.name] ?? 0.18) * (SPECH.rateK ?? 1)) return null;
  const W = { runner: D.runners === 0 ? 0 : 30, crawler: 22, bloater: 18, screamer: D.name === 'EASY' ? 6 : 12, riot: D.name === 'EASY' ? 6 : 18 };
  const have = {}; for (const q of Z.list) if (q.alive && q.specT) have[q.specT] = (have[q.specT] || 0) + 1;
  let tot = 0; for (const k in W) { if ((have[k] || 0) >= SPEC_CAP[k] * (C.mobile && k === 'riot' ? 0.6 : 1)) W[k] = 0; tot += W[k]; }
  let r = Math.random() * tot; for (const k in W) { if ((r -= W[k]) < 0 && W[k] > 0) return k; }
  return null;
}
function roomFor(x, z, r) {
  const W = C.world; if (!W || !W.walkable) return true;
  for (let a = 0; a < 8; a++) if (!W.walkable(x + Math.cos(a * 0.785) * r, z + Math.sin(a * 0.785) * r)) return false;
  return W.walkable(x, z);
}
// [fix100] The Zombie's stride multiplier: how much longer its legs are than an ordinary one's (hip to knee to ankle,
// a length that doesn't change with the pose), held where the captured walk still plays at full swing (no idle blend)
function giantStride(u) {
  const S = u.s, B = S.B || {}, a = V(), b = V(), c = V();
  let leg = 0;
  if (B.LeftUpLeg && B.LeftLeg && B.LeftFoot) { S.root.updateMatrixWorld(true); B.LeftUpLeg.getWorldPosition(a); B.LeftLeg.getWorldPosition(b); B.LeftFoot.getWorldPosition(c); leg = a.distanceTo(b) + b.distanceTo(c); }
  if (!(leg > 0.5)) leg = 0.85 * S.root.scale.x;
  const vw = (S.kind && S.kind.vw) || 0.5;
  return clamp(Math.min(leg / 0.85, u.walkSpeed / (0.6 * vw)), 1, 14);
}
// put the type's size, speed, strength and voice on a zombie that wake() has just set up (or take them off again)
function applyBoss(u, type) {
  const T = BOSS_TYPES[type] || PLAIN, S = u.s;
  u.bossT = BOSS_TYPES[type] ? type : null; u.giant = type === 'giant';
  u.dmgK = T.dmg; u.vpK = T.vp; u.massK = T.mass; u.kdK = T.kd; u.atkRate = T.atkRate; u.heavy = !!T.heavy;
  u.atkR = type === 'giant' ? 5.5 : null; u.bossDone = false; u.bossKid = false;
  if (S._onStep0 !== undefined) { S.onStep = S._onStep0; delete S._onStep0; }
  // [zReal] a boss wears the rotten version of its look (more wounds, blood and rips); put back when the body's reused
  if (!u.turned && !S.zTurn && u.variant != null) { const lk = u.bossT ? 1 : u.specT ? SPEC_TYPES[u.specT].look : 0, want = lk * 100 + u.variant; if (u.zLookV !== want && (lk || u.zLookV != null)) { dressZombie(S, want); u.zLookV = want; } }   // [content] a special's look too
  if (!u.bossT) { S.strideK = 1; S.big = !!u.big; return; }
  if (u.z && type === 'boss') u.z.gait = 1;   // [push] a boss's whole weight rolls over onto each foot as it comes
  u.big = false; u.bigK = 1; u.base = { walk: u.walkSpeed, run: u.runSpeed, runner: u.runner };   // (tests: what an ordinary one would have been)
  const sc = rnd(0.97, 1.03) * T.size;
  S.root.scale.setScalar(sc); u.sizeK = sc * 1.05;
  bulk(S, true);
  u.maxHp = u.hp = rnd(85, 100) * (DIFF.cur.hpK ?? HPK[DIFF.cur.name] ?? 1) * T.hp;
  if (type === 'giant') {   // it never runs: 0.6x what the one it replaced would have done, on long slow strides
    u.walkSpeed = rnd(2.2, 2.8); u.runner = false; u.runSpeed = u.walkSpeed;   // [fix100] a steady 2.2-2.8 m/s: slow-looking, but those legs are huge
    S.strideK = giantStride(u);   // [fix100] the stride from its own leg length (hip to ankle), not a fixed shuffle
  } else {
    u.walkSpeed *= T.speed; u.runSpeed = Math.min(13, u.runSpeed * T.speed);
    S.strideK = sc;   // twice the size and twice the speed: the same stride rate as a normal one, twice as long
  }
  S.big = true;   // heavy footsteps (main.js onStep)
  S._onStep0 = S.onStep;
  S.onStep = (s, e) => { if (S._onStep0) S._onStep0(s, e); if (BOSSH.step) BOSSH.step(u, e); };
}
export function makeZombie(kind, scene, variant, onStep) {
  const s = new Soldier(zombieKind(kind), scene, { clone: true, onStep });
  s.animLod = true;
  s.update(1 / 60, {}); s.pivot.updateMatrixWorld(true);
  // the 4 bodies x 12 looks: made in order, every body/look pair comes up once before any repeats
  void variant; variant = (MADE + Math.floor(MADE / 4)) % ZLOOKS; MADE++;
  // a woman: her own skin tone, clothes and hair (hair.js) — then made dead like the rest (only once the lead has
  // taken Michelle's buns/headphones/glasses off with cleanFemale, else she'd get hair on top of the buns)
  // everyone their own look (looks.js), the same rules as the living: nobody's twin (then made dead below)
  applyLook(s, lookFor('z' + MADE, kindName(kind.root)), { zombie: true });
  dressZombie(s, variant);
  // anything only the player's own body should have (tagged userData.playerOnly) doesn't come along in the clone
  const po = []; s.root.traverse(o => { if (o.userData && o.userData.playerOnly) po.push(o); }); for (const o of po) o.removeFromParent();
  // phones and tablets: only the skinned body throws a shadow (hair, hats, vests and the like cost a draw each for a speck)
  if (C.mobile) s.pivot.traverse(o => { if (o.isMesh && !o.isSkinnedMesh) { o.castShadow = false; o.userData.noShadow = true; } });
  faceLod(s);   // [mob] no eyes / teeth drawn past 15 m (phones) / 28 m
  const u = { s, team: 1, hp: 100, maxHp: 100, alive: false, active: false, zombie: true, name: 'ZOMBIE', id: NEXT++, kills: 0, deaths: 0, hurtT: 99, deadT: 0, variant };
  s.setVisible(false);
  // [mob] phones / tablets: a woken body only comes into view when the frame has room for it (see mayShow)
  if (C.mobile) { const sv = s.setVisible.bind(s); s.setVisible = v => { if (v && u.held) { if (!mayShow(u)) return; u.held = false; } sv(v); }; }
  Z.pool.push(u); C.units.push(u);
  return u;
}
export function giveVest(u) { if (u.specT) { u.specT = null; applySpec(u, null, {}); applyBoss(u, null); }   // [content] Dale is never a special
  if (u.bossT) { applyBoss(u, null); u.s.root.scale.setScalar(1); u.sizeK = 1; bulk(u.s, false); u.maxHp = u.hp = 100; }   // [boss] Dale is just Dale
  vest(u.s); u.dale = true; u.name = 'DALE'; }
export function vestOn(s) { vest(s); }
// a person who's just died and is getting back up: their own body becomes one of the dead
// Their own clothes, hair and size stay: only the colour drains out of them (gradually if people.js started it
// with startTurning while they lay there, otherwise over the last moments before they rise).
export function adoptZombie(s, variant) {
  const zk = zombieKind(s.kind);
  for (const n of ['idle', 'walk']) { const w = s.A[n].getEffectiveWeight(); s.A[n].stop(); s.A[n] = s.mixer.clipAction(zk.clips[n]); s.A[n].play(); s.A[n].setEffectiveWeight(w); }
  s.kind = zk; s.vw = zk.vw; s.animLod = true;
  if (!s.zTurn) startTurning(s, variant + 4 * Math.floor(Math.random() * 3));
  const u = { s, team: 1, hp: 100, maxHp: 100, alive: false, active: false, zombie: true, name: 'ZOMBIE', id: NEXT++, kills: 0, deaths: 0, hurtT: 99, deadT: 0, variant, turned: true };
  Z.pool.push(u); C.units.push(u);
  return u;
}

// [mob] Phones compile a body's shaders the first time it's drawn (no warm-up there), and an outbreak wakes a crowd
// at once. So: at most 2 bodies come into view per frame, and a body kind not seen yet at most once every 300 ms —
// whatever compiling is left is spread over frames instead of one long freeze. (They think and walk meanwhile.)
const REV = { t: -1, n: 0, kinds: new Set(), at: -1e9 };   // [mob]
function mayShow(u) {   // [mob]
  if (REV.t !== C.t) { REV.t = C.t; REV.n = 0; }
  if (REV.n >= 2) return false;
  const k = (u.s.kind && u.s.kind.root && u.s.kind.root.uuid) || 'x', now = performance.now();
  if (!REV.kinds.has(k)) { if (now - REV.at < 300) return false; REV.kinds.add(k); REV.at = now; }
  REV.n++; return true;
}
// put a zombie into the world
export function wake(u, x, z, opts = {}) {
  const runner = opts.runner ?? false;
  u.active = true; u.alive = true; u.deadT = 0; u.s.dead = false; u.hurtT = 99; u.searched = false; u.corpse = null;
  u.maxHp = u.hp = opts.hp || rnd(75, 110) * (DIFF.cur.hpK ?? HPK[DIFF.cur.name] ?? 1);
  if (C.mobile && !u.s.visible && !opts.now && (typeof window === 'undefined' || !window.__warm || /done|bg/.test(window.__warm))) u.held = true;   // [mob] (mayShow; never during main.js's warm-up, which must see them)
  u.s.resetActs(); u.s.place(x, z, opts.yaw ?? rnd(-Math.PI, Math.PI)); u.s.setVisible(true);
  u.safe = null;
  const D = DIFF.cur;
  // a big one: a head taller, twice as broad, much harder to stop
  u.big = !!opts.big; u.bigK = u.big ? D.bigMul : 1;
  // sizes vary (a turned neighbour keeps their own); a big one is about 2 m and gets its bulk from its bones —
  // a thick chest, heavy arms and thighs — never by stretching the whole body (that shears the limbs)
  const sc = rnd(0.9, 1.08);
  if (u.big) { u.s.root.scale.setScalar(sc * 1.14); u.sizeK = sc * 1.14 * 1.05; }   // (bulk: a broader chest and limbs)
  else { if (!(opts.keepScale || u.turned)) u.s.root.scale.setScalar(u.s.lookL ? u.s.lookL.zs : sc); u.sizeK = u.s.root.scale.x; }
  bulk(u.s, u.big);   // ([boss] applyBoss bulks the special ones up afterwards)
  if (u.big) { u.maxHp = u.hp = (opts.hp || rnd(240, 300)) * u.bigK; }
  if (D.allRun) opts.runner = true;
  u.runner = opts.runner ?? runner;
  u.walkSpeed = Math.min(7, u.s.vw * rnd(0.85, 1.2) * D.speed * (u.big ? 0.85 : 1));   // (bigK is for HP and damage: a brute is not faster)
  u.runSpeed = Math.min(10.5, u.runner ? rnd(3.3, 4.1) * D.run * (u.big ? 0.85 : 1) : u.walkSpeed * rnd(1.25, 1.5));
  u.z = { state: opts.state || 'idle', t: rnd(1, 6), goal: null, seen: 0, lastSeen: V(), heard: null, atkT: rnd(0, 1), groanT: rnd(2, 12), losT: 0, lostT: 0, wander: rnd(-3, 3), stuckT: 0, lastP: V(x, 0, z), grab: null, tgt: null, feedOn: null, down: 0, doorT: 0, tilt: rnd(-0.25, 0.25), lean: rnd(0, 0.18), sway: rnd(0, 6), indoor: !!opts.indoor, path: null, pathI: 0, pathAt: -9, pathGoal: null, doorHit: null, biteT: 0, bites: 0, dipT: -1, flinchF: 0 };
  u.legDmg = 0; u.limp = false; u.crawl = false;
  // [zReal] its own way of moving: 0 a plain shamble, 1 a lurch (rolling side to side), 2 dragging a bad leg,
  // 3 hunched over with its head craned out; one arm may hang dead or stay half raised; the odd twitch of the head
  { const Zb = u.z, r = Math.random(); Zb.gait = r < 0.3 ? 0 : r < 0.55 ? 1 : r < 0.8 ? 2 : 3; Zb.gSide = Math.random() < 0.5 ? 1 : -1;
    Zb.arm = Math.random() < 0.35 ? (Math.random() < 0.5 ? 1 : 2) : 0; Zb.twT = rnd(1, 6); Zb.tw = 0; Zb.twA = 0; Zb.twB = 0; Zb.headJ = 0; Zb.gP = Math.random() * 6;
    /* [wave3] how often it lunges in with its swing, when it next stumbles, which way a bad leg goes; doorway / feeler state */
    Zb.lungeK = Math.random(); Zb.tripT = rnd(5, 18); Zb.trip = 0; Zb.limpV = (Math.random() * 3) | 0; Zb.sideT = 0; Zb.dway = null; Zb.feelT = 0; Zb.feelA = null; }
  if (u.s.zTurn && u.s.zTurn.value < 1) u.z.turnFrom = u.s.zTurn.value;
  if (opts.lying) { u.s.play('Death_D', { hold: true, snap: true, from: 3 }); u.z.down = 999; u.z.lying = true; }
  // [boss] 8% of them a mini boss, 3% a boss — outdoors, after the outbreak, never a turned neighbour, Dale, one
  // lying in the road, or a client's copy of the host's zombie (net.js passes hp). opts.boss forces a type (or none).
  let bt = opts.boss, rolled = false;
  if (bt === undefined && !opts.indoor && !opts.lying && !u.turned && !u.dale && !C.calm && !('hp' in opts) && BOSSH.allow && BOSSH.allow(u)) {
    const r = Math.random(); bt = r < 0.03 ? 'boss' : r < 0.11 ? 'mini' : null; rolled = !!bt;
  }
  if (bt && bt !== 'giant' && !opts.force && !roomFor(x, z, BOSS_TYPES[bt].room)) bt = null;   // no room to stand up in
  // [content] a special: the host's type on a client (net.js sends it where the boss type goes), forced (opts.spec),
  // or rolled — never a boss, a turned neighbour, Dale, one lying in the road, or before the outbreak
  let sp = null;
  if (typeof bt === 'string' && SPEC_TYPES[bt]) { sp = bt; bt = null; }
  else if (!bt && opts.spec !== undefined) sp = SPEC_TYPES[opts.spec] ? opts.spec : null;
  else if (!bt && !opts.lying && !u.turned && !u.dale && !C.calm && !('hp' in opts) && SPECH.allow && SPECH.allow(u)) sp = rollSpec();
  u.specT = sp;
  applyBoss(u, bt);
  applySpec(u, sp, opts);   // [content]
  bossLook(u);   // [design] each boss its own silhouette and mutations (after the spec, which resets the shape)
  if (!Z.list.includes(u)) Z.list.push(u);
  if (u.bossT && BOSSH.rolled) BOSSH.rolled(u, rolled);
  return u;
}
// a big one's bulk, put on through the bones (and taken off again: the pool reuses bodies)
// [content] shape(): the same, for any build — a big one's, a BLOATER's swollen gut, a SCREAMER's starved frame, a
// CRAWLER's legs gone below the knee. Every scale is on the bone's own axes; what the chest gains, the neck and
// shoulders take back (so the head and arms stay their size).
const BULK = ['Spine', 'Spine1', 'Spine2', 'Neck', 'LeftShoulder', 'RightShoulder', 'LeftArm', 'RightArm', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg'];
const bq = new THREE.Matrix3(), bm4 = new THREE.Matrix4();
const BIG = { s1: [1.12, 1, 1.1], s2: [1.08, 1.02, 1.06], neck: [1.08, 1, 1.08], arm: [1.1, 1.1, 1.1], upLeg: [1.14, 1, 1.14], leg: [1.06 / 1.14, 1, 1.06 / 1.14] };
export const SHAPES = {   // [content]
  bloater: { sp: [1.42, 1.02, 1.62], s1: [1.26, 1, 1.36], s2: [1.08, 1.01, 1.1], neck: [1.1, 1, 1.1], arm: [1.14, 1.02, 1.14], upLeg: [1.18, 1, 1.18], leg: [1.08 / 1.18, 1, 1.08 / 1.18] },
  screamer: { s1: [0.9, 1.03, 0.86], s2: [0.94, 1.02, 0.92], neck: [0.92, 1.12, 0.92], arm: [0.86, 1.02, 0.86], upLeg: [0.88, 1.02, 0.88], leg: [0.94 / 0.88, 1, 0.94 / 0.88] },
  crawler: { leg: [0.05, 0.05, 0.05] },
};
function bulk(s, on) { shape(s, on ? BIG : null); }
export function shape(s, F) {
  const B = s.B, B0 = s.bulkBase ||= Object.fromEntries(BULK.filter(n => B[n]).map(n => [n, B[n].scale.clone()]));
  if (!B0.Spine && B.Spine) B0.Spine = B.Spine.scale.clone();   // (a body first bulked before Spine was on the list)
  for (const n in B0) B[n].scale.copy(B0[n]);
  if (!F) return;
  const mul = (n, x, y, z) => B0[n] && B[n].scale.set(B0[n].x * x, B0[n].y * y, B0[n].z * z);
  const sp = F.sp || [1, 1, 1], s1 = F.s1 || [1, 1, 1], s2 = F.s2 || [1, 1, 1], nk = F.neck || [1, 1, 1];
  if (F.sp) mul('Spine', ...sp);
  if (F.s1) mul('Spine1', ...s1);
  if (F.s2) mul('Spine2', ...s2);
  const cx = sp[0] * s1[0] * s2[0], cy = sp[1] * s1[1] * s2[1], cz = sp[2] * s1[2] * s2[2];
  if (F.s1 || F.s2 || F.sp || F.neck) mul('Neck', nk[0] / cx, nk[1] / cy, nk[2] / cz);   // a thick neck, but the head stays its own size
  // the shoulders take back the chest's widening (turned into their own axes), then the arms get heavy
  for (const side of ['Left', 'Right']) {
    const sh = B[side + 'Shoulder'];
    if (sh && (F.s1 || F.s2 || F.sp)) {
      bq.setFromMatrix4(bm4.makeRotationFromQuaternion(sh.quaternion));
      const e = bq.elements, inv = [1 / cx, 1 / cy, 1 / cz], d = [0, 0, 0];
      for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) d[i] += e[i * 3 + k] * e[i * 3 + k] * inv[k];   // diag of R^T S^-1 R
      mul(side + 'Shoulder', d[0], d[1], d[2]);
    }
    if (F.arm) mul(side + 'Arm', ...F.arm);
    if (F.upLeg) mul(side + 'UpLeg', ...F.upLeg);
    if (F.leg) mul(side + 'Leg', ...F.leg);
  }
}
// ---------------------------------------------------------------- [content] a special's body, gear and ways
function applySpec(u, sp, opts) {
  const S = u.s;
  if (u.specM) { for (const m of u.specM) m.removeFromParent(); u.specM = null; }
  u.dmgMod = null; u.zTag = null; u.tagT = -9; u.specDone = false; u.horde = false; u.gas = 0;
  if (u.z) { u.z.scream = null; u.z.scrCD = null; }
  if (!sp) { if (u.specShaped) { u.specShaped = false; bulk(S, u.big); } u.specT = null; return; }
  const T = SPEC_TYPES[sp], D = DIFF.cur, client = 'hp' in opts;
  u.specT = sp; u.big = false; u.bigK = 1;
  if (!u.turned) S.root.scale.setScalar((S.lookL ? S.lookL.zs : rnd(0.93, 1.05)) * (sp === 'screamer' ? 1.04 : sp === 'bloater' ? 1.02 : 1));
  u.sizeK = S.root.scale.x;
  shape(S, SHAPES[sp] || null); u.specShaped = true; S.big = false;
  if (!client) u.maxHp = u.hp = rnd(75, 110) * (DIFF.cur.hpK ?? HPK[DIFF.cur.name] ?? 1) * T.hp;
  u.vpK = T.vp;
  const vw = S.vw || 1;
  if (sp === 'runner') { u.runner = true; u.walkSpeed = Math.min(7, vw * rnd(1.05, 1.3) * D.speed); u.runSpeed = Math.min(9, rnd(4.3, 5.0) * Math.sqrt(D.run || 1)); }
  else if (sp === 'bloater') { u.runner = false; u.walkSpeed = Math.min(5, vw * rnd(0.62, 0.78) * D.speed); u.runSpeed = u.walkSpeed * 1.15; if (u.z) u.z.gait = 1; }
  else if (sp === 'screamer') { u.runner = false; u.walkSpeed = Math.min(6, vw * rnd(0.85, 1.05) * D.speed); u.runSpeed = u.walkSpeed * 1.4; }
  else if (sp === 'riot') { u.walkSpeed *= 0.9; u.runSpeed *= 0.9; u.dmgMod = (dmg, by, info) => riotMod(u, dmg, by, info); }
  else if (sp === 'crawler') {
    u.runner = false; u.crawl = true; u.limp = true; u.legDmg = 999;
    const dd = S.acts.Death_D && S.acts.Death_D.dur; if (dd) S.play('Death_D', { hold: true, snap: true, from: dd - 0.05 });
    if (u.z) { u.z.down = 0; u.z.lying = false; }
  }
  u.zTag = n => { if (C.t - (u.tagT ?? -9) < 0.3) { n.col = '#b4c6d6'; return ' ARMOR'; } return n.kill ? ' ' + T.name : ''; };
  // its gear and wounds, one mesh per bone (merged, built once per body)
  const parts = gearFor(S, sp); if (!parts.length) return;
  u.specM = [];
  for (const [bone, geo, mat] of parts) {
    const b = S.B[bone], m = new THREE.Mesh(geo, mat); if (!b) continue;
    const i = bindIdx(S, b); if (i < 0) continue;
    bm4.copy(skinOf(S).skeleton.boneInverses[i]); bm4.decompose(m.position, m.quaternion, m.scale);
    m.castShadow = !C.mobile && mat !== MATS().visor; m.userData.noShadow = C.mobile; m.userData.lkKeep = true; m.userData.specGear = true;
    b.add(m); u.specM.push(m);
  }
}
// a hit on a riot zombie: from in front (body, arms, legs) it glances off the vest, pads and guards. The head (the
// visor's up) and the back take it all. Blasts and fire don't care.
function riotMod(u, dmg, by, info) {
  if (info.blast || info.fire || info.fall || info.vehicle || info.remoteBy || info.part === 'head') return dmg;   /* [content] a car isn't stopped by a vest; a friend's hit comes in already cut by the gear on their side (net.js forwardHit) */
  let dx, dz; if (info.dir) { dx = info.dir.x; dz = info.dir.z; } else if (by && by.s) { dx = u.s.pos.x - by.s.pos.x; dz = u.s.pos.z - by.s.pos.z; } else return dmg;
  const L = Math.hypot(dx, dz); if (L < 1e-4) return dmg;
  if ((dx * Math.sin(u.s.yaw) + dz * Math.cos(u.s.yaw)) / L > -0.3) return dmg;   // the side or the back: no plate there
  u.tagT = C.t; if (SPECH.armor) SPECH.armor(u, info, dmg);
  return dmg * (info.melee ? 0.3 : 0.1);
}
// ---- building the gear: in the body's bind pose (metres, y up, facing +z), then hung on the bone
function skinOf(S) { if (S._skin !== undefined) return S._skin; let m = null; S.root.traverse(o => { if (!m && o.isSkinnedMesh && o.skeleton && o.skeleton.bones.includes(S.B.Hips)) m = o; }); return (S._skin = m); }
function bindIdx(S, b) { const m = skinOf(S); return m ? m.skeleton.bones.indexOf(b) : -1; }
const bindP = (S, n) => { const b = S.B[n], i = b ? bindIdx(S, b) : -1; return i < 0 ? null : V().setFromMatrixPosition(tm.copy(skinOf(S).skeleton.boneInverses[i]).invert()); };
let _M = null;
export function MATS() {
  if (_M) return _M;
  const grime = (() => { if (typeof document === 'undefined') return null; const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#d8d8d8'; g.fillRect(0, 0, 64, 64); for (let i = 0; i < 260; i++) { const v = 150 + Math.random() * 105 | 0; g.fillStyle = `rgba(${v},${v - 6},${v - 14},${0.25 + Math.random() * 0.35})`; g.fillRect(Math.random() * 64, Math.random() * 64, 1 + Math.random() * 5, 1 + Math.random() * 2); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const label = (() => { if (typeof document === 'undefined' || C.mobile) return null; const c = document.createElement('canvas'); c.width = 256; c.height = 48; const g = c.getContext('2d'); g.font = 'bold 40px Impact, Oswald, Arial Black, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#e8e2c8'; g.fillText('POLICE', 128, 26); g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(0,0,0,${Math.random() * 0.6})`; g.fillRect(Math.random() * 256, Math.random() * 48, 1 + Math.random() * 4, 1 + Math.random() * 3); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  _M = {
    gear: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12, map: grime }),
    visor: new THREE.MeshStandardMaterial({ color: 0x3a4650, roughness: 0.06, metalness: 0.4, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }),
    label: label ? new THREE.MeshStandardMaterial({ map: label, roughness: 0.7, alphaTest: 0.45, side: THREE.DoubleSide }) : null,
    flesh: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0 }),
  };
  _M.gear.name = _M.flesh.name = 'specGear';
  return _M;
}
// one merged geometry from pieces [geometry, colour hex, matrix]: vertex colours, normals, uvs
function merge(list) {
  let n = 0; const gs = list.map(([g, col, M]) => { let q = g.index ? g.toNonIndexed() : g.clone(); if (M) q.applyMatrix4(M); n += q.attributes.position.count; return [q, new THREE.Color(col)]; });
  const P = new Float32Array(n * 3), N = new Float32Array(n * 3), U = new Float32Array(n * 2), Cc = new Float32Array(n * 3); let o = 0;
  for (const [q, c] of gs) { const k = q.attributes.position.count; P.set(q.attributes.position.array, o * 3); N.set(q.attributes.normal.array, o * 3); if (q.attributes.uv) U.set(q.attributes.uv.array, o * 2); for (let i = 0; i < k; i++) { const sh = 0.9 + 0.2 * vr(o + i, 9); Cc[(o + i) * 3] = c.r * sh; Cc[(o + i) * 3 + 1] = c.g * sh; Cc[(o + i) * 3 + 2] = c.b * sh; } o += k; q.dispose(); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.BufferAttribute(U, 2)); g.setAttribute('color', new THREE.BufferAttribute(Cc, 3));
  g.computeBoundingSphere(); return g;
}
const mT = (x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz));
const along = (a, b, sx = 1, sz = 1) => { const d = V().subVectors(b, a), L = d.length(); return new THREE.Matrix4().compose(V().addVectors(a, b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(sx, 1, sz)); };
// lumpy: a ball with its surface pushed in and out (wet meat, a boil) — fixed per seed
function lumpy(r, det, seed, amt = 0.3) { const g = new THREE.IcosahedronGeometry(r, det), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + (vr(Math.round((x + 3) * 91 + (y + 3) * 57 + (z + 3) * 23), seed) - 0.5) * amt * 2; p.setXYZ(i, x * k, y * k, z * k); } g.computeVertexNormals(); return g; }
const GEAR = new Map();
function gearFor(S, sp) {
  if (sp !== 'riot' && sp !== 'crawler' && sp !== 'bloater') return [];
  const key = ((S.kind && S.kind.root && S.kind.root.uuid) || 'x') + sp + (C.mobile ? 'm' : '');
  if (GEAR.has(key)) return GEAR.get(key);
  let out = [];
  try { out = (sp === 'riot' ? riotGear : sp === 'crawler' ? stumps : boils)(S); } catch (e) { console.warn('specGear', e); }
  GEAR.set(key, out); return out;
}
// the torso's half width, half depth and middle (bind pose) between heights y0..y1: skin and clothes on the spine bones only
function torso(S, y0, y1) {
  const ok = new Set(['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'LeftShoulder', 'RightShoulder'].map(n => S.B[n]).filter(Boolean));
  let mx = 0, z0 = 1e9, z1 = -1e9, n = 0; const cx = (bindP(S, 'Spine2') || V()).x;
  S.root.traverse(o => {
    if (!o.isSkinnedMesh || !o.geometry || !o.visible || /eye|teeth|hair|beard|head/i.test(o.name)) return;
    const g = o.geometry, P = g.attributes.position, si = g.attributes.skinIndex, sw = g.attributes.skinWeight, bs = o.skeleton.bones; if (!P || !si || !sw) return;
    for (let i = 0; i < P.count; i++) {
      const y = P.getY(i); if (y < y0 || y > y1) continue;
      let bi = 0, bw = -1; for (let k = 0; k < 4; k++) { const w = sw.getComponent(i, k); if (w > bw) { bw = w; bi = si.getComponent(i, k); } }
      if (!ok.has(bs[bi])) continue;
      mx = Math.max(mx, Math.abs(P.getX(i) - cx)); const z = P.getZ(i); z0 = Math.min(z0, z); z1 = Math.max(z1, z); n++;
    }
  });
  return n > 20 ? { hw: mx, dz: (z1 - z0) / 2, cz: (z1 + z0) / 2 } : null;
}
// riot gear: helmet (visor pushed up), vest with a trauma plate, collar and pouches, POLICE on the back, shoulder
// pads, knee caps and shin guards. Black and dark grey with grime; a few bolts.
function riotGear(S) {
  const M = MATS(), out = [], mob = C.mobile;
  const hd = bindP(S, 'Head'), nk = bindP(S, 'Neck'), s2 = bindP(S, 'Spine2'), s1 = bindP(S, 'Spine1'), la = bindP(S, 'LeftArm'), ra = bindP(S, 'RightArm');
  if (!hd || !nk || !s2 || !s1) return out;
  const top = bindP(S, 'HeadTop_End') || V(hd.x, hd.y + 0.2, hd.z), hk = (top.y - hd.y) / 0.2;
  const BLK = 0x1b1d21, GRY = 0x34383e, STL = 0x8a8e94, STR = 0x24272b;
  // ---- helmet
  const r = 0.122 * clamp(hk, 0.85, 1.15), hc = V(hd.x, hd.y + (top.y - hd.y) * 0.5 + 0.005, hd.z + 0.01), th = Math.PI * 0.56;
  const H = [[new THREE.SphereGeometry(r, mob ? 14 : 22, mob ? 8 : 12, 0, Math.PI * 2, 0, th), BLK, mT(hc.x, hc.y, hc.z, 0, 0, 0, 1, 1.04, 1.13)]];
  if (!mob) {
    H.push([new THREE.TorusGeometry(r * Math.sin(th), 0.011, 6, 28), GRY, mT(hc.x, hc.y + r * Math.cos(th) * 1.04, hc.z, Math.PI / 2, 0, 0, 1, 1.13, 1)]);
    H.push([new THREE.CylinderGeometry(r * 1.02, r * 1.1, 0.07, 14, 1, true, Math.PI - 1.1, 2.2), BLK, mT(hc.x, hc.y + r * Math.cos(th) - 0.03, hc.z - 0.005, 0, 0, 0, 1, 1, 1.1)]);   // neck guard
    H.push([new THREE.TorusGeometry(r * 1.03, 0.012, 6, 20, Math.PI), GRY, mT(hc.x, hc.y, hc.z + 0.03, 0, 0, 0, 1, 1.04, 1)]);   // visor rail over the crown
    for (const sx of [-1, 1]) H.push([new THREE.CylinderGeometry(0.018, 0.018, 0.014, 10), STL, mT(hc.x + sx * r * 1.04, hc.y, hc.z + 0.03, 0, 0, Math.PI / 2)]);   // hinge bolts
  }
  out.push(['Head', merge(H), M.gear]);
  if (!mob) out.push(['Head', merge([[new THREE.CylinderGeometry(r * 1.1, r * 1.12, r * 0.85, 18, 1, true, -1.15, 2.3), 0xffffff, mT(hc.x, hc.y + r * 0.42, hc.z + 0.012, -0.42, 0, 0, 1, 1, 1.12)]]), M.visor]);   // visor, pushed up
  // ---- vest: sized to this body's own torso (its clothes included), measured from the skin at chest height
  const spn = bindP(S, 'Spine'), tp = nk.y - 0.03, bt = Math.min(s1.y - 0.13, spn ? spn.y - 0.06 : 9), h = tp - bt, cy = (tp + bt) / 2, T0 = torso(S, cy - 0.06, cy + 0.06);
  const hw = T0 ? clamp(T0.hw + 0.035, 0.14, 0.28) : clamp(la && ra ? Math.abs(la.x - ra.x) * 0.5 * 1.15 : 0.19, 0.15, 0.24), dz = T0 ? clamp(T0.dz + 0.035, 0.1, 0.24) : hw * 0.8, cz = T0 ? T0.cz : s2.z + 0.02;
  const T1 = torso(S, bt, bt + 0.07), lo = T1 ? clamp(Math.max((T1.hw + 0.03) / hw, (T1.dz + 0.03) / dz), 0.9, 1.35) : 0.95;   // the waist: a coat flares, a gut sticks out
  const rad = y => 1 + (lo - 1) * clamp((tp - y) / h, 0, 1);   // the vest's radius (x hw, dz) at a height
  // two halves, so it bends where the body does: the chest on Spine2, the belly on Spine (overlapping a little)
  const ym = s1.y, Vb = [], segs = mob ? 14 : 24;
  const Vt = [[new THREE.CylinderGeometry(1, rad(ym - 0.03), tp - ym + 0.03, segs, 1, true), BLK, mT(s2.x, (tp + ym - 0.03) / 2, cz, 0, 0, 0, hw, 1, dz)]];
  Vb.push([new THREE.CylinderGeometry(rad(ym + 0.03) * 1.01, lo * 1.01, ym + 0.03 - bt, segs, 1, true), BLK, mT(s2.x, (ym + 0.03 + bt) / 2, cz, 0, 0, 0, hw, 1, dz)]);
  Vt.push([new THREE.CylinderGeometry(rad(cy + h * 0.41) * 1.05, rad(cy - h * 0.21) * 1.05, h * 0.62, 12, 1, true, -0.8, 1.6), GRY, mT(s2.x, cy + h * 0.1, cz, 0, 0, 0, hw, 1, dz)]);   // trauma plate
  if (!mob) {
    Vt.push([new THREE.TorusGeometry(0.095, 0.026, 7, 18, Math.PI * 1.45), BLK, mT(nk.x, tp - 0.005, nk.z - 0.005, Math.PI / 2, 0, -Math.PI * 1.225, 1, 1.15, 1)]);   // collar (open at the throat)
    for (let i = -1; i <= 1; i++) Vb.push([new THREE.CapsuleGeometry(0.028, 0.045, 3, 8), STR, mT(s2.x + i * hw * 0.5, bt + 0.07, cz + dz * rad(bt + 0.07) + 0.01, 0, 0, 0, 1, 1, 0.62)]);   // pouches
    for (const sx of [-1, 1]) Vb.push([new THREE.CylinderGeometry(rad(cy - h * 0.2) * 1.012, rad(cy - h * 0.2) * 1.012, 0.035, 8, 1, true, sx > 0 ? 1.05 : -1.75, 0.7), STR, mT(s2.x, cy - h * 0.2, cz, 0, 0, 0, hw, 1, dz)]);   // side straps
    for (const sx of [-1, 1]) Vt.push([new THREE.SphereGeometry(0.009, 6, 4), STL, mT(s2.x + sx * hw * 0.42, cy + h * 0.33, cz + dz * rad(cy + h * 0.33) * 1.02)]);   // plate rivets
  }
  out.push(['Spine2', merge(Vt), M.gear]); out.push([S.B.Spine ? 'Spine' : 'Spine1', merge(Vb), M.gear]);
  if (M.label) out.push(['Spine2', merge([[new THREE.CylinderGeometry(rad(cy + h * 0.25) * 1.015, rad(cy + h * 0.19) * 1.015, 0.065, 12, 1, true, Math.PI - 0.8, 1.6), 0xffffff, mT(s2.x, cy + h * 0.22, cz, 0, 0, 0, hw, 1, dz)]]), M.label]);
  if (mob) return out;
  // ---- shoulder pads
  for (const [side, a, sx] of [['LeftArm', la, 1], ['RightArm', ra, -1]]) {
    if (!a) continue;
    const ax = Math.sign(a.x - s2.x) || sx;
    out.push([side, merge([[new THREE.SphereGeometry(0.075, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.45), BLK, mT(a.x + ax * 0.035, a.y + 0.035, a.z, 0, 0, -ax * 0.85, 1.1, 0.8, 1.25)],
      [new THREE.SphereGeometry(0.068, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.4), GRY, mT(a.x + ax * 0.1, a.y + 0.0, a.z, 0, 0, -ax * 1.25, 1, 0.75, 1.15)]]), M.gear]);
  }
  // ---- knee caps and shin guards
  for (const side of ['Left', 'Right']) {
    const k = bindP(S, side + 'Leg'), f = bindP(S, side + 'Foot'); if (!k || !f) continue;
    const a = V().lerpVectors(k, f, 0.12), b = V().lerpVectors(k, f, 0.86); a.z += 0.025; b.z += 0.03;
    out.push([side + 'Leg', merge([[new THREE.CylinderGeometry(0.058, 0.048, 1, 12, 1, true, -1.25, 2.5), BLK, along(a, b).multiply(mT(0, 0, 0, 0, 0, 0, 1, b.distanceTo(a), 1))],
      [new THREE.SphereGeometry(0.056, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), GRY, mT(k.x, k.y, k.z + 0.04, Math.PI / 2, 0, 0, 1, 0.75, 1.1)],
      [new THREE.CylinderGeometry(0.061, 0.061, 0.022, 10, 1, true, -1.3, 2.6), STR, along(a, b).multiply(mT(0, -0.05, 0))]]), M.gear]);
  }
  return out;
}
// a crawler's stumps: the legs end at the knee in torn trouser cloth, wet meat and the end of the bone
function stumps(S) {
  const M = MATS(), out = [];
  for (const side of ['Left', 'Right']) {
    const k = bindP(S, side + 'Leg'), hip = bindP(S, side + 'UpLeg'); if (!k || !hip) continue;
    const d = V().subVectors(k, hip).normalize(), seed = side === 'Left' ? 3 : 7;
    const cloth = new THREE.CylinderGeometry(0.072, 0.062, 0.09, 12, 2, true), cp = cloth.attributes.position;
    for (let i = 0; i < cp.count; i++) if (cp.getY(i) > 0.01) cp.setY(i, cp.getY(i) + vr(i, seed) * 0.05);   // ragged hem (toward the knee)
    cloth.computeVertexNormals();
    const P = [[lumpy(0.064, 1, seed, 0.28), 0x5a0d0a, along(V().copy(k).addScaledVector(d, -0.005), V().copy(k).addScaledVector(d, 0.03), 1, 1).multiply(mT(0, 0, 0, 0, 0, 0, 1, 0.75, 1))],
      [new THREE.CylinderGeometry(0.014, 0.018, 0.08, 7), 0xd8ccb0, along(V().copy(k).addScaledVector(d, 0.0), V().copy(k).addScaledVector(d, 0.07))],
      [cloth, 0x3a352c, along(V().copy(k).addScaledVector(d, -0.07), V().copy(k).addScaledVector(d, 0.02))]];
    if (!C.mobile) P.push([lumpy(0.03, 0, seed + 2, 0.4), 0x7a1410, along(V().copy(k).addScaledVector(d, 0.02), V().copy(k).addScaledVector(d, 0.06)).multiply(mT(0.02, 0, 0.01))]);
    out.push([side + 'UpLeg', merge(P), M.flesh]);
  }
  return out;
}
// ---------------------------------------------------------------- [design] the bosses, each its own creature
// They were all the same: an ordinary dead man scaled up. Now (cheap: one merged mesh per boss, on one bone, phones
// get the low-detail version; shapes are bone scales):
//  MINI BOSS  the brute: one arm swollen to twice the other, bone spurs bursting out of that forearm, a tumour on the
//             other shoulder — lopsided, top-heavy;
//  BOSS       the hulk: a massive chest and bull neck, both arms like legs, a ridge of bone spikes erupting from the
//             shoulders and back through a mound of grown-over flesh;
//  THE ZOMBIE the tower: long thin arms that hang to its knees, a gaunt frame, the spine standing out of its back in
//             a row of bare vertebrae, ribs showing through torn flesh on one side.
const BOSS_SHAPES = {
  mini: { s1: [1.1, 1, 1.08], s2: [1.12, 1.02, 1.08], neck: [1.15, 0.95, 1.15], arm: [1.08, 1.02, 1.08], upLeg: [1.08, 1, 1.08] },
  boss: { sp: [1.16, 1, 1.18], s1: [1.26, 1.02, 1.22], s2: [1.3, 1.04, 1.2], neck: [1.45, 0.86, 1.4], arm: [1.32, 1.02, 1.32], upLeg: [1.2, 1, 1.2], leg: [1.12 / 1.2, 1, 1.12 / 1.2] },
  giant: { s1: [0.9, 1.06, 0.88], s2: [0.94, 1.06, 0.9], neck: [0.9, 1.2, 0.9], arm: [0.9, 1.14, 0.9], upLeg: [0.92, 1.04, 0.92] },
};
const BOSSGEAR = new Map();
function bossGearFor(S, type) {
  const key = ((S.kind && S.kind.root && S.kind.root.uuid) || 'x') + type + (C.mobile ? 'm' : '');
  if (BOSSGEAR.has(key)) return BOSSGEAR.get(key);
  const mob = !!C.mobile, det = mob ? 0 : 1, P = [], BONE = 0xcfc3a4, BONE2 = 0xa8987a, MEAT = 0x5c1712, ROT = 0x6b5a44;
  const spike = (a, dir, L, r, col = BONE) => { const g = new THREE.ConeGeometry(r, L, mob ? 5 : 7, 1); g.translate(0, L / 2, 0); const b = V().copy(a).addScaledVector(dir.clone().normalize(), L); P.push([g, col, new THREE.Matrix4().compose(a, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), V().subVectors(b, a).normalize()), V(1, 1, 1))]); P.push([lumpy(r * 1.5, 0, 31 + P.length, 0.35), MEAT, mT(a.x, a.y, a.z, 0, 0, 0, 1, 0.6, 1)]); };
  let bone = 'Spine2';
  const s2 = bindP(S, 'Spine2'), s1 = bindP(S, 'Spine1'), sp = bindP(S, 'Spine'), nk = bindP(S, 'Neck');
  if (!s2 || !s1 || !sp || !nk) { BOSSGEAR.set(key, []); return []; }
  if (type === 'mini') {
    bone = 'RightForeArm';
    const e = bindP(S, 'RightForeArm'), h = bindP(S, 'RightHand'); if (!e || !h) { BOSSGEAR.set(key, []); return []; }
    const d = V().subVectors(h, e), side = V(0, 0, -1), out = V().crossVectors(d, V(0, 1, 0)).normalize();
    for (const [t, L, r, a] of [[0.22, 0.2, 0.026, 0.3], [0.45, 0.26, 0.03, -0.25], [0.68, 0.17, 0.022, 0.65], [0.85, 0.11, 0.016, -0.6]]) { const at = V().copy(e).addScaledVector(d, t), dir = V().copy(out).multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a)).add(V(0, 0.25, 0)); spike(at, dir, L, r, t > 0.6 ? BONE2 : BONE); }
    if (!mob) P.push([lumpy(0.05, det, 5, 0.3), ROT, along(V().copy(e).addScaledVector(d, 0.15), V().copy(e).addScaledVector(d, 0.6), 1.25, 1.1).multiply(mT(0, 0, 0, 0, 0, 0, 1, 3.5, 1))]);   // the swollen, split flesh along it
  } else if (type === 'boss') {
    const back = -0.1, ys = [nk.y - 0.02, s2.y + 0.04, s2.y - 0.06, s1.y + 0.02];
    P.push([lumpy(0.13, det, 7, 0.32), ROT, mT(0, s2.y + 0.05, back - 0.04, 0, 0, 0, 1.45, 0.8, 0.7)]);   // the grown-over mound
    ys.forEach((y, i) => { spike(V(0.0, y, back - 0.07), V((i % 2 ? 0.15 : -0.15), 0.35, -1), 0.13 - i * 0.015, 0.024); });
    for (const sx of [-1, 1]) { spike(V(sx * 0.13, nk.y - 0.04, back + 0.02), V(sx * 0.6, 0.8, -0.4), 0.12, 0.022); if (!mob) spike(V(sx * 0.17, s2.y + 0.02, back + 0.03), V(sx * 0.9, 0.3, -0.5), 0.09, 0.018, BONE2); }
  } else if (type === 'giant') {
    bone = 'Spine1';
    const back = -0.115, top = nk.y - 0.03, bot = sp.y - 0.05, n = mob ? 5 : 9;
    for (let i = 0; i < n; i++) { const y = top + (bot - top) * i / (n - 1), r = 0.022 - i * 0.0008; P.push([lumpy(r * 1.4, 0, 40 + i, 0.2), BONE, mT(0, y, back - 0.012, 0, 0, 0, 1.2, 0.8, 1)]); if (!mob) P.push([new THREE.ConeGeometry(r * 0.8, 0.04, 5).rotateX(-Math.PI / 2), BONE2, mT(0, y, back - 0.04)]); }
    P.push([lumpy(0.075, det, 9, 0.25), MEAT, mT(0.12, s1.y + 0.02, 0.06, 0, 0.3, 0, 0.55, 1.4, 0.7)]);   // the torn flank
    for (let i = 0; i < (mob ? 2 : 4); i++) P.push([new THREE.TorusGeometry(0.11, 0.008, 4, 10, 1.3), BONE, mT(0.02, s1.y + 0.08 - i * 0.045, 0.0, 0, 0, -0.35, 1, 0.75, 1)]);   // ribs showing through
  }
  const r = P.length ? [[bone, merge(P), MATS().gear]] : [];
  if (type === 'mini' && !mob) {   // and a tumour swelling up the other side of its neck and shoulder
    const sh = bindP(S, 'LeftShoulder') || nk; r.push(['Spine2', merge([[lumpy(0.09, 1, 13, 0.34), ROT, mT(sh.x + 0.02, sh.y + 0.02, -0.01, 0, 0, 0.3, 1.2, 0.9, 1)], [lumpy(0.05, 1, 17, 0.4), MEAT, mT(sh.x - 0.03, sh.y + 0.07, 0.03)]]), MATS().gear]);
  }
  BOSSGEAR.set(key, r); return r;
}
function bossLook(u) {
  const S = u.s;
  if (u.bossM) { for (const m of u.bossM) m.removeFromParent(); u.bossM = null; }
  if (!u.bossT || !BOSS_SHAPES[u.bossT]) return;
  shape(S, BOSS_SHAPES[u.bossT]);
  if (u.bossT === 'mini') { const b = S.B.RightArm; if (b) b.scale.set(b.scale.x * 1.5, b.scale.y * 1.07, b.scale.z * 1.5); }   // lopsided: one arm swollen huge
  u.bossM = [];
  for (const [bone, geo, mat] of bossGearFor(S, u.bossT)) {
    const b = S.B[bone]; if (!b) continue; const i = bindIdx(S, b); if (i < 0) continue;
    const m = new THREE.Mesh(geo, mat); bm4.copy(skinOf(S).skeleton.boneInverses[i]); bm4.decompose(m.position, m.quaternion, m.scale);
    m.castShadow = !C.mobile; m.userData.noShadow = C.mobile; m.userData.lkKeep = true; m.userData.specGear = true;
    b.add(m); u.bossM.push(m);
  }
}
// a bloater's skin: boils and blisters swelling out of the gut and back, glistening yellow-grey
function boils(S) {
  if (C.mobile) return [];
  const M = MATS(), s1 = bindP(S, 'Spine1'), sp = bindP(S, 'Spine'); if (!s1 || !sp) return [];
  const P = []; const spots = [[0.07, 0.03, 0.11, 0.032], [-0.05, -0.04, 0.12, 0.04], [0.11, -0.08, 0.06, 0.026], [-0.12, 0.05, 0.02, 0.03], [0.04, 0.06, -0.11, 0.034], [-0.07, -0.02, -0.12, 0.028], [0.0, -0.1, 0.12, 0.024]];
  spots.forEach(([x, y, z, r], i) => P.push([lumpy(r, 1, 11 + i, 0.18), i % 3 ? 0xa8a068 : 0x8c6a4a, mT(sp.x + x, (sp.y + s1.y) / 2 + y, sp.z + z, 0, 0, 0, 1, 0.8, 1)]));
  return [['Spine', merge(P), M.flesh]];
}
export function sleep(u) {
  u.active = false; u.alive = false; u.s.setVisible(false); u.corpse = null;  u.held = false;   // [mob]
  const i = Z.list.indexOf(u); if (i >= 0) Z.list.splice(i, 1);
}

// ---------------------------------------------------------------- senses
function canSee(u, P, G) {
  const S = u.s, d = S.pos.distanceTo(P.s.pos);
  const W = C.world;
  const night = W.night;
  let range = lerp(30, 9, night) * (1 - (W.rain || 0) * 0.25) * (C.zSight || 1) * (C.pSight || 1);   /* [content] C.pSight: a dark hoodie at night (wardrobe.js) */   // rain hides you a little   /* [content] C.zSight: the blood moon / fog (events.js) */
  if (G.flashlight && night > 0.2) range = Math.max(range, 26);   // your light gives you away
  if (P.s.crouchW > 0.5) range *= 0.55;
  if (G.inside && G.inside !== W.houseAt(S.pos.x, S.pos.z)) range *= 0.7;
  if (d > range) return false;
  // in front, or very close (they feel you there)
  const a = Math.atan2(P.s.pos.x - S.pos.x, P.s.pos.z - S.pos.z);
  const off = Math.abs(wrapPi(a - S.yaw));
  if (off > 1.15 && d > 2.2) return false;
  eye.set(S.pos.x, S.pos.y + (u.crawl ? 0.35 : 1.6 * (u.sizeK || 1)), S.pos.z); tgt.set(P.s.pos.x, P.s.pos.y + 1.3 - P.s.crouchW * 0.4, P.s.pos.z);   // [extra] real heights (stairs, roofs, crawlers)
  if (C.homeSee && !C.homeSee(eye, tgt)) return false;   /* [content] drawn curtains: nothing to see through that window (act/homelife.js) */
  return W.los(eye, tgt);
}
// can it see somebody else (a neighbour, a survivor)?
function canSeeH(u, h) {
  const S = u.s, d = S.pos.distanceTo(h.s.pos), W = C.world;
  const range = lerp(26, 8, W.night) * (1 - (W.rain || 0) * 0.25) * (C.zSight || 1);   /* [content] */
  if (d > range) return false;
  const off = Math.abs(wrapPi(Math.atan2(h.s.pos.x - S.pos.x, h.s.pos.z - S.pos.z) - S.yaw));
  if (off > 1.3 && d > 3) return false;
  eye.set(S.pos.x, S.pos.y + (u.crawl ? 0.35 : 1.6 * (u.sizeK || 1)), S.pos.z); tgt.set(h.s.pos.x, h.s.pos.y + 1.3, h.s.pos.z);   // [extra]
  return W.los(eye, tgt);
}
// noises the dead can hear: { x, z, t, loud (radius in m) }
function hear(u) {
  let best = null, bd = 0;
  for (const n of C.noises) {
    if (n.heardBy && n.heardBy.has(u.id)) continue;
    const d = Math.hypot(n.x - u.s.pos.x, n.z - u.s.pos.z);
    const r = n.loud * (C.world.houseAt(u.s.pos.x, u.s.pos.z) ? 0.6 : 1);
    if (d < r && (!best || n.loud / (d + 1) > bd)) { best = n; bd = n.loud / (d + 1); }
  }
  if (best) { (best.heardBy ||= new Set()).add(u.id); }
  return best;
}

// ---------------------------------------------------------------- finding the way
// Round walls, fences and houses on the town's walking grid (people.js's A*), shared out a few searches a frame
// so a crowd never stalls the game. A clear straight line needs no search at all.
let findPath = null;
import('./people.js').then(m => { findPath = m.findPath; }).catch(() => {});
let pushB = null;   /* [wave3] cars left about, bikes, traffic: solid only through drive.js pushBodies (not in the world's boxes) */
import('./drive.js').then(m => { pushB = m.pushBodies; }).catch(() => {});
let PQ = 0, PQt = -1;
const hpF = new THREE.Vector3();
const pA = V(), pB = V(), fP = V();   // [wave3] fP: the feeler
function wayTo(u, gx, gz, every = 1.5) {
  const Zb = u.z, S = u.s, W = C.world;
  const straight = Math.atan2(gx - S.pos.x, gz - S.pos.z);
  const far = Math.hypot(gx - S.pos.x, gz - S.pos.z);
  if (!findPath || !W.NAV || !W.NAV.nx) return straight;
  if (!(Zb.forcePath > C.t) && (far < 2.5 || W.los(pA.set(S.pos.x, 0.6, S.pos.z), pB.set(gx, 0.6, gz)))) { Zb.path = null; return straight; }
  const g = Zb.pathGoal;
  if (!g || Math.hypot(g.x - gx, g.z - gz) > 2 || C.t - Zb.pathAt > every + (u.id % 10) * 0.05) {
    if (PQt !== C.t) { PQt = C.t; PQ = 0; }
    if (PQ < 6) { PQ++; Zb.path = findPath(S.pos.x, S.pos.z, gx, gz, 8000); Zb.pathI = 0; Zb.pathAt = C.t; Zb.pathGoal = { x: gx, z: gz }; Zb.waitT = 0; }
    else Zb.waitT = (Zb.waitT || 0) + 1;
  }
  const p = Zb.path;
  if (p && p.length) {
    while (Zb.pathI < p.length - 1 && Math.hypot(p[Zb.pathI][0] - S.pos.x, p[Zb.pathI][1] - S.pos.z) < 0.6) Zb.pathI++;
    const q = p[Zb.pathI]; return Math.atan2(q[0] - S.pos.x, q[1] - S.pos.z);
  }
  // no path yet (this frame's searches are used up) and a wall between: stand and sway a moment, don't walk into it
  // (a search that found no way at all still heads straight: the stuck handling takes it from there)
  return Zb.waitT > 0 && Zb.waitT < 30 ? null : straight;
}

// a goal inside a wall or a house's solid bits: move it to the nearest walkable cell (or give it up: null)
function freeCell(g) {
  const N = C.world && C.world.NAV;
  if (!N || !N.blocked || !N.nx) return g;
  const c = N.cell, i0 = Math.round((g.x - N.x0) / c), j0 = Math.round((g.z - N.z0) / c);
  for (let r = 0; r <= 6; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
    if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
    const i = i0 + di, j = j0 + dj; if (i < 0 || j < 0 || i >= N.nx || j >= N.nz) continue;
    const b = N.blocked[j * N.nx + i]; if (b === 0 || b === 3) { if (r) g.set(N.x0 + i * c, 0, N.z0 + j * c); return g; }
  }
  return null;
}

// ---------------------------------------------------------------- the voice
// the jaw moves for exactly as long as the sound plays (audio returns how long; nothing heard, nothing moves)
function voice(u, ev, guess, ...a) {
  const d = emit(ev, u, ...a);
  if (typeof d === 'number') { if (d > 0) u.s.talkT = Math.min(d, 3); }
  else if (C.events[ev]) u.s.talkT = guess;
}

// ---------------------------------------------------------------- one zombie's tick
// returns a command for the body
const hp = V(), hd = V();
export function zombieThink(u, dt, P, G) {
  const Zb = u.z, S = u.s, W = C.world;
  if (u.bossT && u.heavy && S.fly) S.fly = null;   // [boss] a blast or a car doesn't throw a boss through the air
  if (u.giant && BOSSH.think) return BOSSH.think(u, dt, P, G);   // [boss] The Zombie has a mind of its own (bosses.js)
  const cmd = { move: null, speed: 0, face: null };
  S.noLod = !!(Zb.swing || Zb.grab || Zb.doorHit || S.pos.distanceToSquared(P.s.pos) < 9);   // never half-animate one that's on you
  // a turned body: the last of the colour goes out of them before they're up
  if (S.zTurn && S.zTurn.value < 1) S.zTurn.value = Math.min(1, S.zTurn.value + dt / Math.max(0.4, Zb.down > 0 && Zb.down < 30 ? Zb.down : 1));
  if (Zb.down > 0) {                       // knocked down: lie there, then get back up
    Zb.down -= dt; Zb.doorHit = null;
    // a front knockdown: once the stagger back has put it on the floor, it lies there like any other fall
    if (S.act === 'Hit_Knockback' && S.actTime() > 0.3) { const dd = S.acts.Death_D.dur; S.play('Death_D', { hold: true, from: dd - 0.05, fade: 0.3 }); }
    if (Zb.fallYaw != null) { S.yaw = dampAngle(S.yaw, Zb.fallYaw, 3, dt); if (Math.abs(wrapPi(S.yaw - Zb.fallYaw)) < 0.02 || S.actTime() > 0.7) Zb.fallYaw = null; }
    if (Zb.down <= 0 && u.alive) {
      if (u.crawl) { Zb.down = 0; Zb.crawlT = 0; Zb.fallYaw = null; }   // legs shot out: it never stands again, it drags itself
      else { S.play('LayToIdle', { fade: 0.35, rate: rnd(0.8, 1.1) }); Zb.getUp = true; }
    }
    return cmd;
  }
  if (Zb.getUp) { if (!S.act || S.act !== 'LayToIdle') Zb.getUp = false; else return cmd; }
  if (Zb.stunT > 0) { Zb.stunT -= dt; if (!Zb.hold) return cmd; }   // a hard hit: it stalls a moment, swaying, before it comes on again
  // who it's after: you, or one of the living around town
  if (Zb.tgt && Zb.tgt.zIgnore && Zb.state === 'chase') { Zb.tgt = null; Zb.state = 'idle'; Zb.path = null; }   /* [content] an infected player (MP infection mode): they lose interest */
  if (Zb.tgt && Zb.tgt !== P && (!Zb.tgt.alive || Zb.tgt.gone)) { const v = Zb.tgt; Zb.tgt = null; if (Zb.state === 'chase') { if (v.downAt && !v.gone && S.pos.distanceTo(v.s.pos) < 6) { Zb.state = 'feed'; Zb.feedOn = v; Zb.t = rnd(5, 9) * (C.feedK || 1); } else { Zb.state = 'investigate'; Zb.goal = Zb.lastSeen.clone(); Zb.t = 5; } } }
  const T = Zb.tgt && Zb.tgt !== P ? Zb.tgt : P;
  const pd = S.pos.distanceTo(T.s.pos);
  const feeding = Zb.state === 'feed';
  // ---- perception (throttled) ----
  Zb.losT -= dt;
  if (Zb.losT <= 0 && !C.calm) {   // on the title screen they don't notice you
    Zb.losT = pd < 12 ? 0.15 : pd < 35 ? 0.35 : 0.8;
    const dP = S.pos.distanceTo(P.s.pos);
    // one that's feeding only looks up for somebody right on top of it
    if (P.alive && !C.ignoreP && !P.zIgnore && (!feeding || dP < 9) && canSee(u, P, G)) {
      if (Zb.state !== 'chase' || Zb.tgt !== P) { if (Zb.state !== 'chase') voice(u, 'zombieSpots', u.runner ? 1.3 : 1.1, dP); if (S.act === 'Fixing_Kneeling') S.stopAct(0.3); Zb.state = 'chase'; Zb.path = null; }
      Zb.tgt = P; Zb.seen = C.t; Zb.lastSeen.copy(P.s.pos);
    } else if (C.npcs && C.npcs.length && Zb.tgt !== P) {
      let best = null, bd = 1e9;
      for (const h of C.npcs) { if (!h.alive || h.hidden || h.gone || h.zIgnore) continue; const d = S.pos.distanceTo(h.s.pos); if (d < bd && d < 28 && canSeeH(u, h)) { best = h; bd = d; } }
      if (best && (!feeding || bd < 4) && (Zb.state !== 'chase' || best === Zb.tgt || (bd < pd - 2 && !(Zb.lockT > C.t)))) {
        if (Zb.state !== 'chase') { voice(u, 'zombieSpotsNPC', 1.1, best); if (S.act === 'Fixing_Kneeling') S.stopAct(0.3); }
        if (Zb.tgt !== best) Zb.path = null;
        Zb.state = 'chase'; Zb.tgt = best; Zb.seen = C.t; Zb.lastSeen.copy(best.s.pos);
      }
    }
  }
  const n = C.calm ? null : hear(u);
  if (n && Zb.state !== 'chase' && (Zb.state !== 'feed' || n.loud > 40)) { if (S.act === 'Fixing_Kneeling') S.stopAct(0.3); Zb.state = 'investigate'; Zb.goal = freeCell(V(n.x + rnd(-2, 2), 0, n.z + rnd(-2, 2))); Zb.path = null; Zb.t = rnd(8, 14); if (n.loud > 40 && Math.random() < 0.4) voice(u, 'zombieAlert', 1.6); }
  else if (n && Zb.state === 'chase' && T === P && C.t - Zb.seen > 2) { Zb.lastSeen.set(n.x, 0, n.z); }
  // ---- [content] a SCREAMER that has you in sight: it stops, rears back and shrieks (bosses.js: the sound, and every
  // one of the dead nearby coming), then comes on; again every 13-19 s while it can still see you
  if (u.specT === 'screamer' && !u.crawl) {
    Zb.scrCD = (Zb.scrCD ?? rnd(0.3, 1.2)) - dt;
    if (Zb.scream) {
      Zb.scream.t += dt; Zb.reach = 0; Zb.swing = null; S.noLod = true;
      if (!Zb.scream.done && Zb.scream.t >= 0.35) { Zb.scream.done = true; if (SPECH.scream) SPECH.scream(u, T); }
      if (Zb.scream.t > 2.6) Zb.scream = null;
      else return { move: null, speed: 0, face: Math.atan2(T.s.pos.x - S.pos.x, T.s.pos.z - S.pos.z) };
    } else if (Zb.state === 'chase' && T.alive && C.t - Zb.seen < 0.4 && Zb.scrCD <= 0 && pd < 30 && pd > 2 && !S.act && !S.up) { Zb.scream = { t: 0 }; Zb.scrCD = rnd(13, 19); }
  }
  // ---- legs shot out: it lies on its back and drags itself along the floor toward you, head first ----
  if (u.crawl && u.alive) {
    const dd = S.acts.Death_D.dur;
    if (S.act !== 'Death_D') S.play('Death_D', { hold: true, from: dd - 0.05, fade: 0.3 });
    Zb.reach = 0; Zb.swing = null; Zb.doorHit = null; Zb.door = null;
    let gx = null, gz = null;
    if (Zb.state === 'chase' && T.alive) { const fr = C.t - Zb.seen < 1.5; gx = fr ? T.s.pos.x : Zb.lastSeen.x; gz = fr ? T.s.pos.z : Zb.lastSeen.z; if (C.t - Zb.seen > 12) { Zb.state = 'idle'; Zb.tgt = null; } }
    else if (Zb.state === 'investigate' && Zb.goal) { gx = Zb.goal.x; gz = Zb.goal.z; Zb.t -= dt; if (Zb.t <= 0 || Math.hypot(gx - S.pos.x, gz - S.pos.z) < 1) { Zb.state = 'idle'; Zb.t = rnd(3, 8); } }
    else if (Zb.state !== 'idle') { Zb.state = 'idle'; Zb.t = rnd(3, 8); }
    if (gx != null && Math.hypot(gx - S.pos.x, gz - S.pos.z) > 0.7) {
      const dir = wayTo(u, gx, gz, 2) ?? Math.atan2(gx - S.pos.x, gz - S.pos.z);
      // lying on its back with its head toward you: the body's yaw points away from where it's going
      S.yaw = dampAngle(S.yaw, dir + Math.PI, 2.5, dt);
      Zb.crawlT = (Zb.crawlT || 0) + dt * 4;
      const pull = (u.specT === 'crawler' ? 0.85 : 0.6) * Math.max(0, Math.sin(Zb.crawlT)) * Math.min(1, Math.abs(Math.cos(wrapPi(S.yaw - dir - Math.PI))) + 0.2);
      S.pos.x += Math.sin(dir) * pull * dt; S.pos.z += Math.cos(dir) * pull * dt;
      if (Math.sin(Zb.crawlT) > 0.7 && !Zb.crawlSnd) { Zb.crawlSnd = true; if (Math.random() < 0.3) voice(u, 'zombieGroan', 1.4, true); }
      if (Math.sin(Zb.crawlT) < 0) Zb.crawlSnd = false;
    }
    // at your ankles: it claws at you (half the damage of a standing one)
    Zb.atkT -= dt;
    if (Zb.state === 'chase' && T.alive && pd < 1.0 && Zb.atkT <= 0) { Zb.atkT = rnd(1.8, 2.8) / (DIFF.cur.aggro || 1); if (T === P) { if (!G.vaulting) emit('zombieClaw', u, { half: true, low: true }); } else emit('zombieClawNPC', u, T, { half: true }); }
    Zb.groanT -= dt;
    if (Zb.groanT <= 0) { Zb.groanT = rnd(4, 10) * (u.specT === 'crawler' ? 2.2 : 1); voice(u, 'zombieGroan', 1.8, Zb.state === 'chase'); }   // [content] a crawler: hardly a sound
    Zb.lastP.copy(S.pos);
    return cmd;
  }
  // ---- behaviour ----
  const legK = u.crawl ? 0.18 : u.limp ? 0.55 : 1;   // shot in the legs: limping, or dragging itself
  if (Zb.state === 'chase') {
    const lost = C.t - Zb.seen;
    if (!T.alive || lost > 12) { Zb.state = 'investigate'; Zb.goal = Zb.lastSeen.clone(); Zb.t = 6; Zb.tgt = null; Zb.path = null; }
    // being close counts as seeing
    if (pd < 2.5 && T.alive) { Zb.seen = C.t; Zb.lastSeen.copy(T.s.pos); }
    const fresh = lost < 1.5;
    let dir = null;
    if (T === P && fresh && pd < 54 && W.NAV.gen > 0 && !(Zb.forcePath > C.t)) dir = W.navDir(S.pos.x, S.pos.z);
    if (dir == null) {
      const gx = fresh ? T.s.pos.x : Zb.lastSeen.x, gz = fresh ? T.s.pos.z : Zb.lastSeen.z;
      if (Math.hypot(gx - S.pos.x, gz - S.pos.z) > 0.8) dir = wayTo(u, gx, gz, Zb.forcePath > C.t ? 0.5 : 1.5);
    }
    const run = (u.runner ? u.runSpeed : u.walkSpeed * (pd < 8 ? 1.15 : 1) * (T === P ? 1 : 1.1)) * legK;
    const stopD = Zb.atStop ? 1.05 : 0.85; Zb.atStop = pd <= stopD;   // (hysteresis: no stepping in and out at the edge)
    if (!Zb.atStop && dir != null) { cmd.move = dir; cmd.speed = run * clamp((pd - 0.8) / 0.8, 0.25, 1); }
    // out of sight it only knows where it last saw you: it faces there, not through the walls at you
    const fx = fresh ? T.s.pos.x : Zb.lastSeen.x, fz = fresh ? T.s.pos.z : Zb.lastSeen.z;
    cmd.face = Math.hypot(fx - S.pos.x, fz - S.pos.z) > 0.3 ? Math.atan2(fx - S.pos.x, fz - S.pos.z) : (dir ?? S.yaw);
    Zb.reach = fresh ? clamp(1 - (pd - 1.2) / 5, 0, 1) : 0;
    // got to where it last saw you and you're gone: keep searching on along the way it was going
    if (!fresh && Zb.state === 'chase' && Math.hypot(Zb.lastSeen.x - S.pos.x, Zb.lastSeen.z - S.pos.z) < 1.2) {
      const h = S.yaw + rnd(-0.5, 0.5), L = rnd(3, 6);
      Zb.state = 'investigate'; Zb.goal = V(Zb.lastSeen.x + Math.sin(h) * L, 0, Zb.lastSeen.z + Math.cos(h) * L); Zb.t = rnd(5, 8); Zb.path = null;
    }
    // attack
    Zb.atkT -= dt;
    if (T.alive && !u.crawl && pd < (u.atkR || 1.2 * u.sizeK) && Zb.atkT <= 0 && !S.up && Math.abs(wrapPi(cmd.face - S.yaw)) < 0.9 && reachP(u, T)) {
      Zb.atkT = rnd(1.6, 2.4) * (u.runner ? 0.8 : 1) * (T === P ? 1 : 0.75) / (DIFF.cur.aggro || 1) / (u.atkRate || 1);
      if (T === P && !G.grabbedBy && !u.bossT && Math.random() < (u.runner ? 0.38 : 0.25) * (DIFF.cur.aggro || 1) && !(G.noGrabT > C.t)) emit('zombieGrab', u);
      else {
        // the hit lands when the captured swing's hand gets there at this speed (plus a frame: never before it)
        const rate = rnd(1.0, 1.25) * (u.atkRate || 1);
        S.playUp('Zombie_Scratch', { rate, fade: 0.1, fadeAt: 1.3 / (u.atkRate || 1), fadeOut: 0.3 });
        Zb.swing = { t: 0, hitAt: (Z.swings?.Zombie_Scratch?.hit || 0.6) / rate + 1 / 60, done: false, on: T, lunge: !u.bossT && !u.big && !u.limp && pd > 0.8 && Math.random() < 0.15 + (Zb.lungeK || 0) * 0.4 };   // [wave3] lunge: some throw their whole weight in
        voice(u, 'zombieGrowl', 0.7);
      }
    }
  } else if (Zb.state === 'feed') {   // crouched over somebody it pulled down, tearing at them
    Zb.reach = 0; Zb.t -= dt;
    const v = Zb.feedOn;
    // the body, not the victim's pivot: they fell some way from where they stood
    if (v && !v.gone) { if (v.s.B && v.s.B.Spine2) v.s.B.Spine2.getWorldPosition(hpF); else hpF.copy(v.s.pos); Zb.feedAt = hpF; }
    const d = v ? Math.hypot(hpF.x - S.pos.x, hpF.z - S.pos.z) : 0;
    if (!v || v.gone || Zb.t <= 0) { if (S.act === 'Fixing_Kneeling') S.stopAct(0.5); Zb.feedOn = null; Zb.feedAt = null; Zb.state = 'idle'; Zb.t = rnd(2, 5); Zb.dipT = -1; }
    else if (d > 0.7 && !S.act) { cmd.move = wayTo(u, hpF.x, hpF.z, 2) ?? Math.atan2(hpF.x - S.pos.x, hpF.z - S.pos.z); cmd.speed = u.walkSpeed * legK * clamp(d / 1.2, 0.35, 1); }
    else if (!S.act) { cmd.face = Math.atan2(hpF.x - S.pos.x, hpF.z - S.pos.z); if (Math.abs(wrapPi(cmd.face - S.yaw)) < 0.15) { S.play('Fixing_Kneeling', { loop: true, fade: 0.4, rate: 1.1 }); Zb.biteT = rnd(0.6, 1.0); Zb.bites = 0; } }
    else if (S.act === 'Fixing_Kneeling') {
      // every second or so it dips its head and tears another mouthful: you hear it as it happens
      Zb.biteT -= dt;
      if (Zb.biteT <= 0 && Zb.dipT < 0) { Zb.biteT = rnd(0.9, 1.6); Zb.dipT = 0; Zb.bitDone = false; }
    }
  } else if (Zb.state === 'investigate') {
    Zb.t -= dt; Zb.reach = 0;
    const g = Zb.goal, d = g ? Math.hypot(g.x - S.pos.x, g.z - S.pos.z) : 0;
    if (!g || d < 1.2 || Zb.t <= 0) { Zb.state = 'idle'; Zb.t = rnd(3, 9); Zb.path = null; }
    else { cmd.move = wayTo(u, g.x, g.z, 3); cmd.speed = (u.runner ? u.walkSpeed * 1.6 : u.walkSpeed) * legK; }
  } else if (Zb.state === 'wander') {
    Zb.t -= dt; Zb.reach = 0;
    if (Zb.wHead == null) Zb.wHead = S.yaw;
    Zb.wHead += (Math.random() - 0.5) * dt * 0.6;   // a heading of its own in the world: it shambles somewhere, not in circles
    cmd.move = Zb.wHead; cmd.speed = u.walkSpeed * 0.7 * legK;
    if (Zb.t <= 0) { Zb.state = 'idle'; Zb.t = rnd(4, 12); }
  } else {   // idle: standing, swaying, now and then wandering off
    Zb.t -= dt; Zb.reach = 0;
    if (Zb.t <= 0) { if (!Zb.indoor || Math.random() < 0.3) { Zb.state = 'wander'; Zb.t = rnd(3, 9); Zb.wHead = S.yaw + rnd(-1.2, 1.2); } else Zb.t = rnd(4, 10); }
  }
  // ---- the feeding dip: down, the bite at the bottom, back up ----
  if (Zb.dipT >= 0) {
    Zb.dipT += dt;
    if (!Zb.bitDone && Zb.dipT >= 0.2) {
      Zb.bitDone = true; Zb.bites++;
      if (C.events.zombieChew) voice(u, 'zombieChew', 0.6); else voice(u, 'zombieFeed', 0.6);
      if (Zb.bites % 2 === 0 && C.fx && S.B.Head && S.visible) { S.B.Head.getWorldPosition(hp); hp.y -= 0.12; hd.set(Math.sin(S.yaw), 0.6, Math.cos(S.yaw)); C.fx.blood(hp, hd, 0.45); }
    }
    if (Zb.dipT > 0.42 || Zb.state !== 'feed') Zb.dipT = -1;
  }
  // ---- doors in the way: beat on them until they give ----
  Zb.doorT -= dt;
  if (cmd.move != null && Zb.doorT <= 0) {
    Zb.doorT = 0.25; Zb.door = null; Zb.dway = null;
    let bwd = 2.6;   /* [wave3] the nearest open (or broken) doorway too: it lines up square with it before going through */
    for (const D of W.doors) {
      const dd = Math.hypot(D.x - S.pos.x, D.z - S.pos.z); if (dd > 2.6) continue;
      if (D.broken || D.box.off) { if (dd < bwd && !D.fall) { bwd = dd; Zb.dway = D; } continue; }
      if (dd > 1.15) continue;
      const toD = Math.atan2(D.x - S.pos.x, D.z - S.pos.z);
      if (Math.abs(wrapPi(toD - cmd.move)) < 1.2) { Zb.door = D; break; }
    }
  }
  if (Zb.door && !Zb.door.broken && !Zb.door.box.off) {
    const D = Zb.door;
    cmd.face = Math.atan2(D.x - S.pos.x, D.z - S.pos.z); cmd.move = null;
    // the bang (and the shake, and the damage) come when the fist actually lands on the door
    if (!S.up && !Zb.doorHit) { const rate = rnd(0.9, 1.2); S.playUp('Zombie_Scratch', { rate, fade: 0.1, fadeAt: 1.2 }); Zb.doorHit = { t: 0, at: (Z.swings?.Zombie_Scratch?.hit || 0.57) / rate + 1 / 60, D }; }
  }
  if (Zb.doorHit) {
    const H = Zb.doorHit, D = H.D; H.t += dt;
    if (H.t >= H.at) {
      Zb.doorHit = null;
      if (!D.broken && !D.box.off && S.up === 'Zombie_Scratch' && Math.hypot(D.x - S.pos.x, D.z - S.pos.z) < 1.3) {
        emit('doorBang', D, u); D.hp -= rnd(8, 14) * (u.runner ? 1.5 : 1) * (u.big ? 2.5 * u.bigK : 1) * (u.dmgK || 1) * (D.hlock ? 0.4 : 1);   /* [content] D.hlock: the deadbolt's on (act/homelife.js) */ D.bangT = 0.3;
        if (D.hp <= 0) emit('doorBreak', D, u);
      }
    }
  }
  // ---- [wave3] an open doorway ahead: come at it square, down the middle (cutting the corner caught a shoulder
  // on the jamb, and it ground there, twitching left-right). Aim at a point on the door's centre line between it and
  // the door, then straight through and out the other side.
  if (cmd.move != null && Zb.dway && !Zb.door && !u.giant) {
    const D = Zb.dway, nX = Math.sin(D.yaw), nZ = Math.cos(D.yaw), tX = Math.cos(D.yaw), tZ = -Math.sin(D.yaw);
    const rx = S.pos.x - D.x, rz = S.pos.z - D.z, a = rx * nX + rz * nZ, l = rx * tX + rz * tZ;
    const mn = Math.sin(cmd.move) * nX + Math.cos(cmd.move) * nZ;
    if (Math.abs(a) < 2.2 && Math.abs(l) < 1.4 && mn * a < -0.2 * Math.abs(a) && Math.abs(a) > 0.02) {
      const sa = Math.sign(a), k = Math.abs(l) > 0.12 && (Math.abs(a) > 0.55 || Math.abs(l) > 0.25) ? Math.max(0.35, Math.abs(a) * 0.45) : -1.2;
      const ax = D.x + nX * sa * k, az = D.z + nZ * sa * k;
      cmd.move = Math.atan2(ax - S.pos.x, az - S.pos.z); Zb.inDoor = C.t;
    }
  }
  // ---- [wave3] feeler: a probe half a step ahead; a pot, a porch post, a car's corner the route map doesn't know
  // about pushes it aside, and it steers round that way instead of walking into it and grinding
  if (cmd.move != null && cmd.speed > 0.05 && !u.giant && W.collide) {
    Zb.feelT -= dt;
    if (Zb.feelT <= 0) {
      Zb.feelT = C.mobile ? 0.16 : 0.1; Zb.feelA = null;
      const fx = Math.sin(cmd.move), fz = Math.cos(cmd.move);
      for (const L of [0.35, 0.7]) {   // (two probes: a thin thing, a bike on its side, is missed by one that lands past it)
        const px = S.pos.x + fx * L, pz = S.pos.z + fz * L;
        fP.set(px, S.pos.y, pz); fP.gy = S.pos.gy; fP.noClimb = true;   /* [wave3] a zombie's probe: the zombie-only stair blocks count too */
        const hitW = W.collide(fP, 0.3), hitC = pushB ? pushB(fP, 0.3) : false;
        if (!hitW && !hitC) continue;
        const sx = fP.x - px, sz = fP.z - pz, push = Math.hypot(sx, sz);
        if (push < 0.03) continue;
        const side = (sx * fz - sz * fx) / push;
        if (Math.abs(side) > 0.3 || Zb.inDoor > C.t - 0.3) Zb.feelA = wrapPi(Math.atan2(fP.x - S.pos.x, fP.z - S.pos.z) - cmd.move);
        else if (hitC || (hitW && hitW.navSkip)) {
          // square on to something small the route map can't see: round it, one way, and keep to that way a while
          if (!(Zb.avT > C.t)) Zb.avS = Math.abs(side) > 0.05 ? Math.sign(side) : (Math.random() < 0.5 ? 1 : -1);
          Zb.avT = C.t + 1.5; Zb.feelA = Zb.avS * 0.85;
        }
        /* (a wall square on: no way round from here; the route and the stuck handling take it) */
        break;
      }
      // going round one way: stay on that way (the far end of the thing nudging it back was a left-right dither);
      // getting nowhere that way, try the other
      if (Zb.avT > C.t) {
        if (Zb.stuckT > 0.5 && !(Zb.avFlip > C.t)) { Zb.avS = -Zb.avS; Zb.avFlip = C.t + 1.2; Zb.stuckT = 0; Zb.avT = C.t + 1.5; }
        if (Zb.feelA != null && Math.sign(Zb.feelA) !== Zb.avS) Zb.feelA = Zb.avS * 0.85;
      }
    }
    if (Zb.feelA != null) cmd.move = wrapPi(cmd.move + clamp(Zb.feelA * 1.3, -1.1, 1.1));
  } else Zb.feelA = null;
  // ---- [wave3] a lunge: as the arm comes over it throws itself a half step in at you (the legs take the step: the
  // stride follows how far the body went) ----
  if (Zb.swing && Zb.swing.lunge && !Zb.swing.lunged && Zb.swing.t >= Zb.swing.hitAt * 0.4) {
    Zb.swing.lunged = true; const V2 = Zb.swing.on || P, a = Math.atan2(V2.s.pos.x - S.pos.x, V2.s.pos.z - S.pos.z);
    if (S.pos.distanceTo(V2.s.pos) > 0.75 && Math.abs(wrapPi(a - S.yaw)) < 0.7) { S.vel.x += Math.sin(a) * 1.6 * legK; S.vel.z += Math.cos(a) * 1.6 * legK; }
  }
  // ---- [wave3] a stumble: now and then a foot catches (the dead don't watch where they put them); it pitches
  // forward, loses half a stride, catches itself and comes on (zombiePose leans it over) ----
  if (Zb.trip > 0) { Zb.trip = Math.max(0, Zb.trip - dt); if (cmd.move != null) cmd.speed *= 1 - 0.6 * Math.sin(Math.PI * (1 - Zb.trip / 0.8)); }
  else if (cmd.move != null && cmd.speed > 0.4 && !u.crawl && !u.heavy && !Zb.swing && !Zb.door) {
    Zb.tripT -= dt;
    if (Zb.tripT <= 0) { Zb.tripT = rnd(8, 26); if (pd > 2.5) { Zb.trip = 0.8; Zb.tripS = Math.random() < 0.5 ? 'Left' : 'Right'; } }
  }
  // ---- [wave3] a bad leg: the weight comes off it quick, so every other step is short (in time with the stride) ----
  if (u.limp && !u.crawl && cmd.move != null) cmd.speed *= 0.82 + 0.3 * Math.cos(((S.phase || 0) + ((Zb.gSide || 1) > 0 ? 0 : 0.5)) * Math.PI * 2);
  // ---- the claw lands (only if the swinging hand really got to them) ----
  if (Zb.swing) {
    Zb.swing.t += dt;
    if (!Zb.swing.done && Zb.swing.t >= Zb.swing.hitAt) {
      const V2 = Zb.swing.on || P, vd = S.pos.distanceTo(V2.s.pos);
      const a = Math.atan2(V2.s.pos.x - S.pos.x, V2.s.pos.z - S.pos.z);
      if (!(V2.alive && vd < (u.atkR || 1.2 * u.sizeK) && Math.abs(wrapPi(a - S.yaw)) < 1.0 && reachP(u, V2))) Zb.swing.done = true;   // missed
      // the hand is still on its way (the pose here is last frame's): give it a few frames to arrive, then it's a miss
      // ([boss] a big one's hands swing down from above your head: in reach and facing you is a hit)
      else if (u.bossT || handReaches(u, V2)) { Zb.swing.done = true; if (V2 === P) { if (!G.vaulting) { emit('zombieClaw', u); if (u.heavy && BOSSH.heavyHit) BOSSH.heavyHit(u, V2); } } else { emit('zombieClawNPC', u, V2); if (u.heavy && BOSSH.heavyHit) BOSSH.heavyHit(u, V2); } }
      else if (Zb.swing.t > Zb.swing.hitAt + 0.15) Zb.swing.done = true;
    }
    if (Zb.swing.t > 1.4 / (u.atkRate || 1)) Zb.swing = null;
  }
  // ---- stuck on something: try sideways for a moment ----
  if (cmd.move != null) {
    const moved = Math.hypot(S.pos.x - Zb.lastP.x, S.pos.z - Zb.lastP.z);
    Zb.stuckT = moved < cmd.speed * dt * 0.25 ? Zb.stuckT + dt : Math.max(0, Zb.stuckT - dt * 2);
    if (Zb.stuckT > 0.8 && Zb.state === 'wander') { Zb.wHead = (Zb.wHead ?? S.yaw) + Math.PI * rnd(0.6, 1.0); Zb.stuckT = 0; }   // walked into a wall: turn away from it
    /* [wave3] a sidestep it commits to (it used to flick back the moment it moved: a left-right twitch in the doorway) */
    if (Zb.stuckT > 0.8 && !(Zb.sideT > 0)) { Zb.side = -(Zb.sideL || -1.1); Zb.sideL = Zb.side; Zb.sideT = rnd(0.7, 1.0); }
    if (Zb.sideT > 0) { Zb.sideT -= dt; cmd.move += Zb.side; }
    if (Zb.stuckT > 0.8) { if (Zb.stuckT > 2.4) { Zb.stuckT = 0; Zb.side = null; Zb.path = null; Zb.pathAt = -9; if (Zb.state !== 'chase') { Zb.state = 'wander'; Zb.t = rnd(2, 4); Zb.wHead = S.yaw + Math.PI + rnd(-0.6, 0.6); Zb.goal = null; } } }
  }
  // ---- not getting any closer (sliding along a car, round a fence): find a real way round ----
  if (Zb.state === 'chase' || Zb.state === 'investigate') {
    const gx = Zb.state === 'chase' ? (C.t - Zb.seen < 1.5 ? T.s.pos.x : Zb.lastSeen.x) : Zb.goal ? Zb.goal.x : S.pos.x;
    const gz = Zb.state === 'chase' ? (C.t - Zb.seen < 1.5 ? T.s.pos.z : Zb.lastSeen.z) : Zb.goal ? Zb.goal.z : S.pos.z;
    const gd = Math.hypot(gx - S.pos.x, gz - S.pos.z);
    if (cmd.move == null || gd < 2) { Zb.progAt = C.t; Zb.progD = gd; }
    else if (Zb.progAt == null || C.t - Zb.progAt > 1.5) {
      if (Zb.progAt != null && Zb.progD - gd < 0.4 && !(Zb.forcePath > C.t)) { Zb.path = null; Zb.pathAt = -9; Zb.forcePath = C.t + 3; }
      Zb.progAt = C.t; Zb.progD = gd;
    }
  } else Zb.progAt = null;
  // [push] it steers round, never snaps: the way it walks swings over to the new heading in a fraction of a second
  // (the route map's cell-to-cell turns and the path's corners were jerking the body left-right every few frames)
  if (cmd.move != null) { if (Zb.mvA == null) Zb.mvA = cmd.move; else { const dA = wrapPi(cmd.move - Zb.mvA); Zb.mvA = wrapPi(Zb.mvA + dA * (1 - Math.exp(-dt * (Math.abs(dA) > 1.3 ? 9 : 5.5)))); } cmd.move = Zb.mvA; } else Zb.mvA = null;   // [push]
  Zb.lastP.copy(S.pos);
  // ---- groans ----
  Zb.groanT -= dt;
  if (Zb.groanT <= 0 && Zb.state !== 'feed') { Zb.groanT = Zb.state === 'chase' ? rnd(2.5, 6) : rnd(6, 16); voice(u, 'zombieGroan', 2.2, Zb.state === 'chase'); }
  return cmd;
}

// can its hands actually get to you? (not through a wall, a window or a closed door)
const rA = V(), rB = V();
function reachP(u, T) { if (Math.abs((T.s.pos.y || 0) - (u.s.pos.y || 0)) > 1.0) return false; rA.set(u.s.pos.x, 1.25, u.s.pos.z); rB.set(T.s.pos.x, 1.25, T.s.pos.z); return C.world.los(rA, rB); }
// did the swinging hand get to the body? (nearest hand to the nearest hit sphere)
const hA = V();
function handReaches(u, T) {
  const B = u.s.B;
  if (!T.sph || !T.sph.length) return true;   // no hit shapes on this one: the distance test above is all there is
  let best = 1e9;
  for (const side of ['RightHand', 'LeftHand']) {
    if (!B[side]) continue; B[side].getWorldPosition(hA);
    for (const sp of T.sph) best = Math.min(best, hA.distanceTo(sp.c) - sp.r);
  }
  return best < 0.25 * u.sizeK;
}
// arms out toward you, head lolling, the hunch: on top of the captured walk
const fwd = V(), lft = V(), UPV = V(0, 1, 0);   // ([zReal] UPV)
export function zombiePose(u, P, dt) {
  const S = u.s, Zb = u.z, B = S.B;
  if (!u.alive || S.frozen) return;
  // dragging itself along on its back: the arms reach back over the head and pull, one then the other
  if (u.crawl && S.act === 'Death_D' && Zb.down <= 0 && B.LeftArm) {
    const w = S.acts.Death_D.w, ph = Zb.crawlT || 0, back = S.yaw + Math.PI;
    for (const [side, k] of [['Left', 0], ['Right', Math.PI]]) {
      const a = Math.sin(ph + k), up = 0.25 + 0.35 * Math.max(0, a);
      fwd.set(Math.sin(back + (side === 'Left' ? 0.35 : -0.35)) * (0.6 + 0.4 * a), up, Math.cos(back + (side === 'Left' ? 0.35 : -0.35)) * (0.6 + 0.4 * a)).normalize();
      aimBone(B[side + 'Arm'], B[side + 'ForeArm'], fwd, 0.8 * w, true);
      fwd.y -= 0.35 + 0.3 * Math.max(0, -a); fwd.normalize();
      aimBone(B[side + 'ForeArm'], B[side + 'Hand'], fwd, 0.7 * w, true);
    }
    S.curlFingers(1, 0.6, w); S.curlFingers(-1, 0.6, w);
    if (B.Head) { tv2.set(Math.sin(S.yaw), 0, Math.cos(S.yaw)); lft.set(Math.cos(S.yaw), 0, -Math.sin(S.yaw)); addTurn(B.Neck, lft, -0.35 * w); }
    S.setMorph(['jawOpen', 'mouthOpen'], 0.35 + 0.3 * Math.max(0, Math.sin(ph * 0.5)));
    return;
  }
  if (Zb.down > 0) return;
  lft.set(Math.cos(S.yaw), 0, -Math.sin(S.yaw));   // the body's left: turning round it bends forward
  tv2.set(Math.sin(S.yaw), 0, Math.cos(S.yaw));
  // feeding: the head and shoulders dip into the body at every bite
  if (S.act === 'Fixing_Kneeling' && Zb.state === 'feed') {
    // hunched over the body, hands down on it (not a repair pose working at the floor)
    const k = Math.min(1, S.actTime() / 0.5);
    addTurn(B.Spine1, lft, 0.35 * k); addTurn(B.Neck, lft, 0.3 * k);
    if (Zb.feedAt) for (const side of ['Left', 'Right']) {
      const sh = B[side + 'Arm'].getWorldPosition(tv);
      fwd.set(Zb.feedAt.x - sh.x + lft.x * (side === 'Left' ? 0.12 : -0.12), Zb.feedAt.y + 0.05 - sh.y, Zb.feedAt.z - sh.z + lft.z * (side === 'Left' ? 0.12 : -0.12)).normalize();
      aimBone(B[side + 'Arm'], B[side + 'ForeArm'], fwd, 0.8 * k); aimBone(B[side + 'ForeArm'], B[side + 'Hand'], fwd, 0.6 * k);
    }
  }
  if (Zb.dipT >= 0 && S.act === 'Fixing_Kneeling') {
    const w = Math.sin(clamp(Zb.dipT / 0.42, 0, 1) * Math.PI);
    addTurn(B.Spine2, lft, 0.45 * w); addTurn(B.Neck, lft, 0.5 * w);
    S.setMorph(['jawOpen', 'mouthOpen'], w);
    return;
  }
  if (S.act) return;
  // [content] a screamer's shriek: arched right back, chin to the sky, arms flung out and back, jaw as wide as it goes,
  // the head shaking with it (a client runs the clock itself: the host only says when)
  if (Zb.scream) {
    if (u.puppet) { Zb.scream.t += dt; if (Zb.scream.t > 2.6) { Zb.scream = null; return; } }
    const t = Zb.scream.t, w = clamp(t / 0.35, 0, 1) * clamp((2.6 - t) / 0.4, 0, 1), e = w * w * (3 - 2 * w), sh = t > 0.35 ? Math.sin(t * 38) * 0.05 : 0;
    addTurn(B.Spine1, lft, -0.16 * e); if (B.Spine2) addTurn(B.Spine2, lft, -0.14 * e); addTurn(B.Neck, lft, -0.4 * e); addTurn(B.Head, lft, -0.3 * e); addTurn(B.Head, UPV, sh * e); addTurn(B.Head, tv2, sh * 0.6 * e);
    for (const side of ['Left', 'Right']) { if (!B[side + 'Arm']) continue; const sg = side === 'Left' ? 1 : -1; fwd.set(lft.x * sg * 0.72 - tv2.x * 0.5, -0.55, lft.z * sg * 0.72 - tv2.z * 0.5).normalize(); aimBone(B[side + 'Arm'], B[side + 'ForeArm'], fwd, 0.85 * e, true); fwd.y += 0.55; fwd.addScaledVector(tv2, 0.25).normalize();   /* [design] flung down and back, elbows bent, claws up: it read as a T-pose */ aimBone(B[side + 'ForeArm'], B[side + 'Hand'], fwd, 0.6 * e, true); S.curlFingers(sg, 0.7, e); }
    S.setMorph(['jawOpen', 'mouthOpen'], 0.3 + 0.7 * e);
    return;
  }
  // its own stoop, and a flinch forward when hit from behind
  Zb.flinchF = damp(Zb.flinchF || 0, 0, 5, dt);
  addTurn(B.Spine1, lft, (Zb.lean || 0) * 0.8 + Zb.flinchF);
  // running: pitched forward from the waist, chin up to keep its eyes on you, the shoulders rolling with each stride
  const runW = S.speed > S.vw ? clamp((S.speed - S.vw) / Math.max(0.5, (S.vr || 3) - S.vw), 0, 1) : 0;
  if (runW > 0.02 && B.Spine2) {
    addTurn(B.Spine2, lft, 0.2 * runW); addTurn(B.Neck, lft, -0.16 * runW);
    addTurn(B.Spine1, tv2, Math.sin((S.phase || 0) * Math.PI * 2) * 0.09 * runW);
  }
  // staggered by a hard hit: the upper body rocks off to the side it was knocked
  if (Zb.stunT > 0) addTurn(B.Spine1, tv2, -(Zb.stagS || 1) * Math.sin(Math.min(1, Zb.stunT / 0.4) * Math.PI) * 0.22);
  // holding on to you: both hands clamp your shoulders and it lunges in to bite, jaw wide, again and again
  Zb.holdW = damp(Zb.holdW || 0, Zb.hold ? 1 : 0, 8, dt);
  if (Zb.holdW > 0.02 && P && P.s && P.s.B && P.s.B.LeftArm) {
    const w = Zb.holdW;
    for (const side of ['Left', 'Right']) {
      const sh = B[side + 'Arm'].getWorldPosition(tv), to = P.s.B[(side === 'Left' ? 'Right' : 'Left') + 'Arm'].getWorldPosition(hA);
      fwd.subVectors(to, sh).normalize();
      aimBone(B[side + 'Arm'], B[side + 'ForeArm'], fwd, 0.9 * w);
      aimBone(B[side + 'ForeArm'], B[side + 'Hand'], fwd, 0.75 * w);
    }
    S.curlFingers(1, 0.85, w); S.curlFingers(-1, 0.85, w);
    Zb.holdT = (Zb.holdT || 0) + dt;
    const lunge = Math.pow(Math.max(0, Math.sin(Zb.holdT * 5.2)), 3) * w;
    addTurn(B.Spine2, lft, 0.18 * lunge); addTurn(B.Neck, lft, 0.3 * lunge);
    // [push] it goes for the side of your neck: the head turns and tips in as it bites, the body tugging you about
    const bs = Zb.gSide || 1, tug = Math.sin(Zb.holdT * 2.3) * w;
    if (B.Head) { addTurn(B.Head, UPV, bs * 0.32 * lunge * w); addTurn(B.Head, tv2, bs * 0.22 * lunge * w); }
    addTurn(B.Spine1, tv2, tug * 0.07); addTurn(B.Spine1, UPV, Math.sin(Zb.holdT * 1.7 + 1) * 0.08 * w);   // [push]
    S.setMorph(['jawOpen', 'mouthOpen'], 0.35 + 0.65 * lunge);
    Zb.sway += dt * 0.7;
    return;
  } else Zb.holdT = 0;
  // [wave3] a bad leg, in time with the stride (it used to roll on a clock of its own: the feet slid). Three ways:
  // 0 hitching (the hip drops onto the good side), 1 a stiff leg swung out round the side, 2 dragged, the body
  // hanging off the good side with a hand pressed to the bad thigh. The thighs undo the hip roll: feet stay planted.
  if (u.limp && !u.crawl && B.Hips) {
    const lw = Math.min(1, S.speed / Math.max(0.3, S.vw || 1)), gs = Zb.gSide || 1, bad = gs > 0 ? 'Left' : 'Right';
    const ph = ((S.phase || 0) + (gs > 0 ? 0 : 0.5)) * Math.PI * 2, c = Math.cos(ph), v = Zb.limpV || 0;
    const roll = (v === 0 ? 0.13 : 0.08) * c * gs * lw;
    addTurn(B.Hips, tv2, roll); if (B.LeftUpLeg && B.RightUpLeg) { addTurn(B.LeftUpLeg, tv2, -roll); addTurn(B.RightUpLeg, tv2, -roll); }
    addTurn(B.Spine1, tv2, -roll * (v === 2 ? 1.6 : 0.9));
    if (v === 0) addTurn(B.Spine1, lft, Math.max(0, c) * 0.1 * lw);   // ducks onto the good leg
    else if (v === 1 && B[bad + 'UpLeg']) addTurn(B[bad + 'UpLeg'], tv2, -gs * Math.max(0, -c) * 0.16 * lw);   // swung out round the side
    else if (v === 2 && B[bad + 'Arm'] && !(Zb.reachW > 0.3)) {
      fwd.set(tv2.x * 0.25 + lft.x * (gs > 0 ? 0.12 : -0.12), -1, tv2.z * 0.25 + lft.z * (gs > 0 ? 0.12 : -0.12)).normalize();
      aimBone(B[bad + 'Arm'], B[bad + 'ForeArm'], fwd, 0.6, true); fwd.set(tv2.x * 0.6 - lft.x * 0.0, -1, tv2.z * 0.6).normalize(); aimBone(B[bad + 'ForeArm'], B[bad + 'Hand'], fwd, 0.5, true);
      addTurn(B.Spine1, lft, 0.12 * lw);
    }
  }
  Zb.reachW = damp(Zb.reachW || 0, (Zb.reach || 0) * (S.up ? 0 : 1), 4, dt);
  if (Zb.reachW > 0.02 && P) {
    for (const side of ['Left', 'Right']) {
      const sh = B[side + 'Arm'].getWorldPosition(tv);
      fwd.set(P.s.pos.x - sh.x, (P.head ? P.head.y - 0.2 : 1.3) - sh.y, P.s.pos.z - sh.z).normalize();
      fwd.x += Math.sin(S.yaw + (side === 'Left' ? 0.5 : -0.5)) * 0.15; fwd.z += Math.cos(S.yaw + (side === 'Left' ? 0.5 : -0.5)) * 0.15;
      aimBone(B[side + 'Arm'], B[side + 'ForeArm'], fwd, Zb.reachW * 0.85);
      aimBone(B[side + 'ForeArm'], B[side + 'Hand'], fwd, Zb.reachW * 0.7);
    }
    S.curlFingers(1, 0.45, Zb.reachW); S.curlFingers(-1, 0.45, Zb.reachW);
  }
  // [push] the swing: it rears back a little as the arm comes up, then throws its weight in behind the claw
  if (Zb.swing && S.up === 'Zombie_Scratch' && Zb.swing.hitAt > 0) {
    const x = Zb.swing.t / Zb.swing.hitAt, lw = x < 0.55 ? -0.35 * Math.sin(x / 0.55 * Math.PI / 2) : x < 1.35 ? Math.sin(clamp((x - 0.55) / 0.8, 0, 1) * Math.PI) - 0.35 * (1 - clamp((x - 0.55) / 0.3, 0, 1)) : 0;
    addTurn(B.Spine1, lft, 0.16 * lw); if (B.Spine2) addTurn(B.Spine2, lft, 0.1 * lw); addTurn(B.Spine1, UPV, (Zb.gSide || 1) * 0.12 * lw);   // [push]
    if (Zb.swing.lunge && lw > 0) { addTurn(B.Spine1, lft, 0.16 * lw); addTurn(B.Neck, lft, -0.12 * lw); S.setMorph(['jawOpen', 'mouthOpen'], 0.5 + 0.5 * lw); }   // [wave3] a lunge: bent right over into it, chin up, jaw wide
  }
  // [wave3] the stumble: pitched forward over the foot that caught, arms coming out to save itself, then upright
  if (Zb.trip > 0) {
    const e = Math.sin(Math.PI * (1 - Zb.trip / 0.8)), sd = Zb.tripS || 'Left';
    addTurn(B.Spine1, lft, 0.32 * e); if (B.Spine2) addTurn(B.Spine2, lft, 0.12 * e); addTurn(B.Neck, lft, -0.2 * e);
    addTurn(B.Spine1, tv2, (sd === 'Left' ? 1 : -1) * 0.1 * e);
    if (B[sd + 'UpLeg'] && B[sd + 'Leg']) { addTurn(B[sd + 'UpLeg'], lft, 0.22 * e); addTurn(B[sd + 'Leg'], lft, -0.4 * e); }
    if (!(Zb.reachW > 0.3)) for (const side of ['Left', 'Right']) {
      if (!B[side + 'Arm']) continue;
      fwd.set(tv2.x * 0.8 + lft.x * (side === 'Left' ? 0.45 : -0.45), -0.35, tv2.z * 0.8 + lft.z * (side === 'Left' ? 0.45 : -0.45)).normalize();
      aimBone(B[side + 'Arm'], B[side + 'ForeArm'], fwd, 0.55 * e, true);
    }
  }
  // [push] hit reactions on top of the clip: the shoulders twist away from the side it was hit on, the chest is
  // punched back, and a leg shot buckles that knee for a moment
  if (Zb.hitW > 0) {
    Zb.hitW = Math.max(0, Zb.hitW - dt * 3.2); const e = Zb.hitW * Zb.hitW * (3 - 2 * Zb.hitW);   // [push]
    addTurn(B.Spine1, UPV, (Zb.hitTw || 0) * 0.32 * e); addTurn(B.Spine2 || B.Spine1, lft, -(Zb.hitBk || 0) * 0.22 * e); addTurn(B.Spine1, tv2, (Zb.hitTw || 0) * 0.1 * e);   // [push]
    if (Zb.hitLeg && B[Zb.hitLeg + 'UpLeg'] && B[Zb.hitLeg + 'Leg']) { addTurn(B[Zb.hitLeg + 'UpLeg'], lft, 0.3 * e); addTurn(B[Zb.hitLeg + 'Leg'], lft, -0.55 * e); }   // [push]
  }
  // [zReal] its own gait on top of the captured walk (never The Zombie: it has its own long strides)
  if (!u.giant) {
    const walkW = clamp(S.speed / Math.max(0.3, S.vw || 1), 0, 1) * (1 - runW), ph = (S.phase || 0) * Math.PI * 2, gs = Zb.gSide || 1, sn = Math.sin(ph);
    if (Zb.gait === 3) { addTurn(B.Spine2, lft, 0.2 * (1 - runW)); addTurn(B.Neck, lft, -0.22 * (1 - runW)); }   // hunched, head craned out
    if (walkW > 0.02) {
      if (Zb.gait === 1) {   // a lurch: the whole body rolls over onto each foot in turn, the head lagging behind
        addTurn(B.Spine1, tv2, sn * 0.13 * walkW); if (B.Hips) { addTurn(B.Hips, tv2, -sn * 0.05 * walkW); if (B.LeftUpLeg && B.RightUpLeg) { addTurn(B.LeftUpLeg, tv2, sn * 0.05 * walkW); addTurn(B.RightUpLeg, tv2, sn * 0.05 * walkW); } }   // [push] the thighs undo the hip roll: the feet stay planted, no skating
        addTurn(B.Neck, tv2, -Math.sin(ph - 0.7) * 0.1 * walkW);
      } else if (Zb.gait === 2) {   // a bad leg: toes turned out and dragged, the hip drops and it pitches onto the good one
        const bf = B[(gs > 0 ? 'Left' : 'Right') + 'Foot'];   // [push] the toes turn out at the ankle (turning the whole leg swung the planted foot sideways: skating)
        if (bf) addTurn(bf, UPV, gs * 0.35 * walkW); else addTurn(B[(gs > 0 ? 'Left' : 'Right') + 'UpLeg'], UPV, gs * 0.3 * walkW);   // [push]
        if (B.Hips) { addTurn(B.Hips, tv2, sn * 0.08 * gs * walkW); if (B.LeftUpLeg && B.RightUpLeg) { addTurn(B.LeftUpLeg, tv2, -sn * 0.08 * gs * walkW); addTurn(B.RightUpLeg, tv2, -sn * 0.08 * gs * walkW); } }   // [push] (thighs undo the hip drop)
        addTurn(B.Spine1, tv2, -sn * 0.1 * gs * walkW); addTurn(B.Spine1, lft, Math.max(0, sn * gs) * 0.1 * walkW);
      }
    }
    // one arm hanging dead at its side, or held half up in front of it (not while it reaches for you or runs)
    const aW = (1 - (Zb.reachW || 0)) * (1 - runW), side = gs > 0 ? 'Right' : 'Left';
    if (Zb.arm && aW > 0.02 && B[side + 'Arm']) {
      if (Zb.arm === 1) { fwd.set(tv2.x * 0.12 + lft.x * (gs > 0 ? -0.08 : 0.08), -1, tv2.z * 0.12 + lft.z * (gs > 0 ? -0.08 : 0.08)); aimBone(B[side + 'Arm'], B[side + 'ForeArm'], fwd, 0.6 * aW, true); aimBone(B[side + 'ForeArm'], B[side + 'Hand'], fwd, 0.5 * aW, true); }
      else { fwd.set(tv2.x * 0.85 + lft.x * (gs > 0 ? -0.15 : 0.15), -0.4 + Math.sin(Zb.sway * 1.7) * 0.06, tv2.z * 0.85 + lft.z * (gs > 0 ? -0.15 : 0.15)); aimBone(B[side + 'Arm'], B[side + 'ForeArm'], fwd, 0.65 * aW, true); fwd.y += 0.15; aimBone(B[side + 'ForeArm'], B[side + 'Hand'], fwd, 0.5 * aW, true); S.curlFingers(gs > 0 ? 1 : -1, 0.5, aW); }
    }
    // a sudden twitch of the head: a jerk to one side, held, then it slowly sags back
    Zb.twT = (Zb.twT ?? 3) - dt;
    if (Zb.twT <= 0) { Zb.twT = rnd(1.5, 7); Zb.tw = 1; Zb.twA = rnd(-1, 1); Zb.twB = rnd(-0.7, 0.7); }
    if (Zb.tw > 0) {
      Zb.tw = Math.max(0, Zb.tw - dt * 2.2);
      const e = 1 - Zb.tw, j = (e < 0.08 ? e / 0.08 : Math.min(1, Zb.tw / 0.6)) * (1 + Math.sin(e * 70) * 0.12 * Zb.tw);
      addTurn(B.Head, UPV, Zb.twA * 0.4 * j); addTurn(B.Head, tv2, Zb.twB * 0.45 * j);
    }
  } else {   // The Zombie: the whole weight of it rolls over onto each foot as it comes down, the head swinging after
    const gw = clamp(S.speed / Math.max(0.3, S.vw || 1), 0, 1), sn = Math.sin((S.phase || 0) * Math.PI * 2);
    if (gw > 0.02) { addTurn(B.Spine1, tv2, sn * 0.09 * gw); addTurn(B.Neck, tv2, -Math.sin((S.phase || 0) * Math.PI * 2 - 0.9) * 0.08 * gw); addTurn(B.Spine2, lft, 0.12); }
  }
  // [zReal] shot in the head: it snaps back on its neck, then the head swings forward again
  if (Zb.headJ > 0) { Zb.headJ = Math.max(0, Zb.headJ - dt * 3); const j = Zb.headJ * Zb.headJ; addTurn(B.Neck, lft, -0.45 * j); addTurn(B.Head, lft, -0.35 * j); addTurn(B.Head, UPV, (Zb.headJS || 0) * 0.3 * j); }
  // [extra] face up: a fixed lift while it walks so you see its face, and in a chase the chin comes up more and more
  // as it closes in, eyes on your head (split between neck and head)
  { const ww = clamp(S.speed / Math.max(0.3, S.vw || 1), 0, 1);
    addTurn(B.Head, lft, -0.15 * ww);
    const T = Zb.tgt || P;
    if (Zb.state === 'chase' && T && T.s && B.Head) {
      const hp = B.Head.getWorldPosition(tv), d = Math.hypot(T.s.pos.x - hp.x, T.s.pos.z - hp.z);
      const ty = T === P && P.head ? P.head.y : T.s.pos.y + 1.55;
      const k = clamp(1 - (d - 1) / 8, 0, 1), up = clamp(Math.atan2(ty - hp.y, Math.max(0.3, d)) + (Zb.lean || 0) * 0.6 + 0.12 * runW, -0.2, 0.7) * k;
      Zb.chinW = damp(Zb.chinW || 0, up, 4, dt);
    } else Zb.chinW = damp(Zb.chinW || 0, 0, 3, dt);
    if (Zb.chinW) { addTurn(B.Neck, lft, -Zb.chinW * 0.55); addTurn(B.Head, lft, -Zb.chinW * 0.45); } }
  // the head lolls to one side
  Zb.sway += dt * 0.7;
  const roll = Zb.tilt + Math.sin(Zb.sway) * 0.05;
  addTurn(B.Neck, tv2, roll * 0.5); addTurn(B.Head, tv2, roll * 0.6);
  S.setMorph(['jawOpen', 'mouthOpen'], 0.25 + Math.max(0, S.mouth) * 1.4);
}

// ---------------------------------------------------------------- getting hurt
// (called by combat.damage through emit('hurt'))
export function zombieHurt(u, dmg, by, info) {
  const Zb = u.z, S = u.s;
  if (by && !by.zIgnore && (by.isPlayer || by.npc) && (Zb.state !== 'chase' || Zb.tgt !== by && by.npc && !(Zb.tgt === C.player))) { if (S.act === 'Fixing_Kneeling') S.stopAct(0.2); Zb.state = 'chase'; Zb.tgt = by; Zb.seen = C.t; Zb.lastSeen.copy(by.s.pos); Zb.path = null; }
  if (info.fire) return;   // [fix100] burning hurts (combat.js) but it doesn't flinch at every lick of flame: it keeps coming
  const knock = (info.knock || 0) * (u.big ? 0.35 / u.bigK : 1) / (u.bossT ? u.sizeK * u.sizeK : 1) * (u.specT === 'riot' && !info.blast ? 0.45 : u.specT === 'bloater' ? 0.6 : 1);   // [content] the gear / the bulk takes some of it   // the big ones barely stagger ([boss] the special ones less still)
  const dir = info.dir || V(Math.sin(S.yaw + Math.PI), 0, Math.cos(S.yaw + Math.PI));
  Zb.doorHit = null;
  if (info.part === 'head' && dmg > 0 && !u.giant) { Zb.headJ = Math.min(1, 0.6 + dmg / 80); Zb.headJS = Math.random() < 0.5 ? 1 : -1; }   // [zReal] the head snaps back
  // shot in the legs: a limp, then it can't stand at all
  if (info.part === 'legs' && dmg > 0 && !u.heavy) {   // ([boss] a boss or The Zombie never goes down on its belly)
    u.legDmg = (u.legDmg || 0) + dmg / (u.bossT ? 2 : 1);
    if (u.legDmg > 80 && !u.crawl) { u.crawl = true; u.limp = true; if (Zb.down <= 0) { knockDown(u, dir); Zb.down = rnd(1.5, 2.5); return; } }
    else if (u.legDmg > 45 && !u.limp) { u.limp = true; if (Math.random() < 0.3 && Zb.down <= 0) { knockDown(u, dir); return; } }
  }
  // heavy blow or shove: stagger back, maybe go down
  if (knock > 0) {
    S.vel.set(dir.x * (1.2 + knock * 2.2), 0, dir.z * (1.2 + knock * 2.2));
    if (Math.random() < knock * (info.part === 'head' ? 0.9 : 0.55) && Zb.down <= 0) { knockDown(u, dir); return; }
  }
  Zb.atkT = Math.max(Zb.atkT, 0.6 + knock);   // it takes them a moment to come again
  if (Zb.swing) Zb.swing = null;
  // a hard hit (20+): it stalls on the spot and staggers half a step sideways, off its line (not on the boss ones)
  if (dmg >= 20 && !u.heavy && Zb.down <= 0 && !S.act) {
    Zb.stunT = Math.max(Zb.stunT || 0, 0.3 + Math.min(0.45, dmg / 160));
    const sd = Math.random() < 0.5 ? 1 : -1, st = 0.6 + Math.min(0.7, dmg / 90);
    S.vel.x += -dir.z * sd * st; S.vel.z += dir.x * sd * st; Zb.stagS = sd;
  }
  // which way the hit came from: from behind it lurches forward, not back toward the shooter
  const rel = wrapPi(Math.atan2(dir.x, dir.z) - S.yaw);
  if (dmg > 0 && !u.giant) {   // [push] the body reacts to where it was hit (zombiePose): twist away, chest knocked back, a knee buckling
    const k = clamp(dmg / 45, 0.35, 1) / (u.bossT ? 1.6 : u.big ? 1.3 : 1);
    Zb.hitW = Math.max(Zb.hitW || 0, k); Zb.hitTw = -Math.sin(rel) * (info.part === 'legs' ? 0.4 : 1); Zb.hitBk = Math.abs(rel) > Math.PI / 2 && info.part !== 'legs' ? 1 : -0.4;
    Zb.hitLeg = info.part === 'legs' && !u.heavy ? (Math.random() < 0.5 ? 'Left' : 'Right') : null;
  }
  if (Math.abs(rel) < Math.PI / 2) { Zb.flinchF = 0.35 + Math.min(0.2, dmg / 200); if (!S.act && Zb.down <= 0) S.vel.addScaledVector(dir, 0.6); }   // lurches a step forward
  else if (!S.act) S.playUp(info.part === 'head' ? 'Hit_Head' : 'Hit_Chest', { rate: 1.3, fade: 0.05, fadeAt: 0.55, fadeOut: 0.25 });
}
// knocked off its feet: hit from the front it staggers back and goes over; from behind it twists as it falls
export function knockDown(u, dir) {
  const Zb = u.z, S = u.s;
  if (u.bossT && Math.random() < (u.kdK || 0)) { Zb.atkT = Math.max(Zb.atkT, 0.5); return; }   // [boss] it rocks, and stays up
  // already down (or going down): it stays down a bit longer, no snapping back upright to fall again
  if (Zb.down > 0 || S.act === 'Death_D' || S.act === 'Hit_Knockback') { Zb.down = Math.max(Zb.down, rnd(1.2, 2.2)); Zb.swing = null; Zb.doorHit = null; return; }
  if (S.act === 'LayToIdle') { Zb.getUp = false; S.play('Death_D', { hold: true, from: S.acts.Death_D.dur * 0.75, fade: 0.3 }); Zb.down = rnd(1.8, 3.4); Zb.swing = null; Zb.doorHit = null; emit('bodyDown', u, 2.5); return; }
  if (S.up) { S.ups[S.up].target = 0; S.up = null; }   // (play() crossfades the move going out: nothing snaps)
  if (S.act === 'Fixing_Kneeling') Zb.feedOn = null;
  let rate;
  const fall = Math.atan2(-dir.x, -dir.z), rel = Math.abs(wrapPi(fall - S.yaw));
  if (rel < Math.PI / 2) {
    S.yaw = fall + rnd(-0.3, 0.3); Zb.fallYaw = null;
    if (Math.random() < 0.6) { rate = 1.25; S.play('Hit_Knockback', { rate, fade: 0.1, hold: true }); }
    else { rate = 1.4; S.play('Death_D', { hold: true, fade: 0.15, rate }); }
  } else {
    // from behind: it twists a little as it goes down, never spins round on the spot
    Zb.fallYaw = S.yaw + clamp(wrapPi(fall - S.yaw), -0.6, 0.6) * (Math.random() < 0.5 ? 1 : -1);
    rate = 1.25; S.play('Death_D', { hold: true, fade: 0.15, rate });
  }
  emit('bodyDown', u, rate);   // the body hitting the ground (main.js: SND.bodyFall)
  Zb.down = rnd(1.8, 3.4); Zb.swing = null; Zb.doorHit = null; Zb.dipT = -1;
}
