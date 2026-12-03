// ============================================================================================================
// js/act/secrets.js — [armor] SECRETS: the hidden swords and the armour stashes, one or two of each to a map.
//
//   Maple     a katana behind the old picture frames in one attic, a longsword in another attic;
//             a stab vest on a police cruiser's back seat; a motorbike helmet and pads in a garage
//   Desert    a rusty cavalry sabre under a loose flagstone in the chapel's sacristy;
//             a plate carrier by the army ammo crate; a motorbike helmet at the workbench
//   Prison    a confiscated katana (evidence tag) behind the warden's safe; riot armour and a riot helmet by the
//             control-room gun locker
//   Jungle    a longsword wrapped in waxed cloth by the carved stone chest; a stab vest and pads at the ranger's locker
//   Stadium   a cavalry sabre at the back of the storeroom's parts shelves; a padded vest and a riot helmet by the
//             officials' (security) lockers
//
// Each is a real thing lying there (the very sword, in its wrapping; the vest, the helmet), glows when you aim at it,
// and E / USE picks it up: your hand goes to it, it goes into the pack (main.js addItem → melee / armor.js), a
// "SECRET FOUND" toast. Found ones stay found for the run (G.armor.found, saved with the run).
// The places are found from the map's own containers (by label), so they follow the map if it's moved about.
// ============================================================================================================
import * as THREE from 'three';
import { makeMeleeMesh, MELEE } from '../melee.js';
import { armorModel, ARMOR_DEF } from '../armor.js';
import { ITEMS } from '../loot.js';
import { ITEM_ICON } from '../icons.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const found = G => ((G && G.armor && G.armor.found) || {});
const nameOf = id => (ITEMS[id] ? ITEMS[id].name : id);
const MESHES = [];   // [{ id, obj, world }] — the things lying about on this map

// ---------------------------------------------------------------- where: next to a container found by its label
function byLabel(W, re, kind) { return W.containers.filter(c => (!kind || c.kind === kind) && re.test(c.label || '')); }
// a free spot beside container c (on its floor), preferring its sides; null when there's no room
function beside(A, c, r = 0.9, maxR = 2.2) {
  const fy = c.floorY || 0, yaw = c.yaw || 0, sx = Math.cos(yaw), sz = -Math.sin(yaw);
  for (const d of [0.95, -0.95, 1.3, -1.3]) { const x = c.x + sx * d, z = c.z + sz * d; if (A.spaceFree(x, z, r * 0.8, fy) && (!A.world.walkable || A.world.walkable(x, z))) return { x, z, floorY: fy }; }
  const f = A.findFree(c.x, c.z, r * 0.8, maxR, fy); return f ? { x: f.x, z: f.z, floorY: fy } : null;
}
// Maple attics: the trunk ('attic') and the suitcases ('atticCase') of the same house give the attic's own axes
function atticSpots(W) {
  const out = [];
  for (const t of W.containers.filter(c => c.kind === 'attic' && c.stand)) {
    const cs = W.containers.find(c => c.kind === 'atticCase' && c.house === t.house); if (!cs) continue;
    // trunk: local (-4.65, 1.05); its stand (-4.1, 1.05); the suitcases (-4.85, -1.35)
    const ux = V(t.stand.x - t.x, 0, t.stand.z - t.z).divideScalar(0.55);
    let uz = V(-ux.z, 0, ux.x); const toCase = V(cs.x - t.x, 0, cs.z - t.z); if (toCase.dot(uz) > 0) uz.negate();
    const at = (lx, lz) => V(t.x, 0, t.z).addScaledVector(ux, lx + 4.65).addScaledVector(uz, lz - 1.05);
    out.push({ t, ux, uz, at, floorY: t.floorY || 0, house: t.house });
  }
  return out;
}

// ---------------------------------------------------------------- the things themselves
const MAT = {};
function mats() {
  if (MAT.cloth) return MAT;
  const c = document.createElement('canvas'); c.width = c.height = 128; const g = c.getContext('2d');
  g.fillStyle = '#6b5a3e'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '30,22,12' : '150,130,95'},${Math.random() * 0.12})`; g.fillRect(Math.random() * 128, Math.random() * 128, 2, 1); }
  for (let i = 0; i < 12; i++) { g.fillStyle = `rgba(30,25,15,${0.12 + Math.random() * 0.15})`; g.beginPath(); g.arc(Math.random() * 128, Math.random() * 128, 4 + Math.random() * 14, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  MAT.cloth = new THREE.MeshStandardMaterial({ map: t, roughness: 0.92, side: THREE.DoubleSide });   // oilcloth / waxed canvas
  MAT.twine = new THREE.MeshStandardMaterial({ color: 0xb8a070, roughness: 0.9 });
  MAT.stone = new THREE.MeshStandardMaterial({ color: 0x9a8f80, roughness: 0.95 });
  MAT.tag = new THREE.MeshStandardMaterial({ color: 0xe8d9a8, roughness: 0.8 });
  MAT.bag = new THREE.MeshStandardMaterial({ color: 0xd8dde2, roughness: 0.25, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
  return MAT;
}
// a sword, part wrapped (the hilt showing), laid or leant. lean: angle from upright (0 = lying flat on the floor)
function swordProp(id, wrap = 'cloth') {
  const g = new THREE.Group(), K = mats(), s = makeMeleeMesh(id), tip = s.userData.tip || 0.8;
  g.add(s);
  if (wrap === 'cloth') {   // a roll of oilcloth round the blade, tied with twine
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.026, tip * 0.78, 10, 1, true), K.cloth); w.position.y = 0.1 + tip * 0.39; w.scale.z = 0.55; g.add(w);
    for (const k of [0.25, 0.55, 0.8]) { const t = new THREE.Mesh(new THREE.TorusGeometry(0.029, 0.003, 4, 12), K.twine); t.rotation.x = Math.PI / 2; t.position.y = 0.1 + tip * 0.78 * k; t.scale.y = 0.55; g.add(t); }
  } else if (wrap === 'bag') {   // a clear evidence bag with a brown tag
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.11, tip + 0.3, 0.05), K.bag); b.position.y = tip / 2 - 0.08; g.add(b);
    const t = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.08, 0.002), K.tag); t.position.set(0.03, -0.05, 0.03); g.add(t);
  }
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}
function armorProp(ids) {
  const g = new THREE.Group();
  ids.forEach((id, i) => {
    const m = armorModel(id), d = ARMOR_DEF[id];
    if (d.slot === 'torso') { m.rotation.x = -Math.PI / 2 + 0.08; m.position.set(0, 0.06, 0); m.scale.setScalar(0.95); }   // laid down flat
    else if (d.slot === 'head') { m.position.set(i ? 0.38 : 0, 0.13, i ? 0.05 : 0); m.rotation.y = 0.6; }
    else { m.position.set(i ? -0.36 : 0, 0.06, 0.1); m.rotation.set(Math.PI / 2, 0, 0.4); }
    g.add(m);
  });
  g.traverse(o => { if (o.isMesh) o.castShadow = true; });
  return g;
}

// ---------------------------------------------------------------- the list
// at(W, A) → { x, z, floorY, yaw?, y? } or null; put(obj, p) places the model at it
const LIST = [
  { id: 'secret.maple.katana', map: 'maple', items: ['katana'], attic: true, label: 'Something long by the old picture frames', sub: 'wrapped in oilcloth',
    at: (W, A) => { const s = atticSpots(W)[0]; if (!s) return null; const p = s.at(-5.62, 0.25); return { x: p.x, z: p.z, floorY: s.floorY, y: 0.25, along: s.uz.clone(), house: s.house }; } },
  { id: 'secret.maple.longsword', map: 'maple', items: ['longsword'], attic: true, label: 'A long bundle under the eaves', sub: 'against the gable wall',
    at: (W, A) => { const L = atticSpots(W); if (L.length < 2) return null; const a = L[0].t; let best = L[1], bd = 0; for (const s of L.slice(1)) { const d = Math.hypot(s.t.x - a.x, s.t.z - a.z); if (d > bd) { bd = d; best = s; } } const p = best.at(-5.62, 0.25); return { x: p.x, z: p.z, floorY: best.floorY, y: 0.25, along: best.uz.clone(), house: best.house }; } },
  { id: 'secret.maple.vest', map: 'maple', items: ['vestStab'], label: 'Police stab vest', sub: 'dumped beside the cruiser', armor: true,
    at: (W, A) => { const c = byLabel(W, /Police cruiser/i)[0] || W.containers.find(c => c.kind === 'police'); return c ? beside(A, c, 1.1, 3) : null; } },
  { id: 'secret.maple.moto', map: 'maple', items: ['helmetMoto', 'pads'], label: 'A motorbike helmet and pads', sub: 'on the garage floor', armor: true,
    at: (W, A) => { const c = W.containers.find(c => c.kind === 'garage' && c.house); return c ? beside(A, c) : null; } },
  { id: 'secret.desert.sabre', map: 'desert', items: ['sabre'], label: 'A loose flagstone', sub: 'something under it', stone: true,
    at: (W, A) => { const c = byLabel(W, /Sacristy/i)[0] || byLabel(W, /chapel|Father/i)[0]; return c ? beside(A, c, 0.8) : null; } },
  { id: 'secret.desert.plate', map: 'desert', items: ['plateCarrier'], label: 'An army plate carrier', sub: 'by the ammo crate', armor: true,
    at: (W, A) => { const c = byLabel(W, /Army ammo crate/i)[0]; return c ? beside(A, c, 1.0, 3) : null; } },
  { id: 'secret.desert.moto', map: 'desert', items: ['helmetMoto'], label: 'A motorbike helmet', sub: 'under the workbench', armor: true,
    at: (W, A) => { const c = byLabel(W, /^Workbench/i, 'garage')[0]; return c ? beside(A, c) : null; } },
  { id: 'secret.prison.katana', map: 'prison', items: ['katana'], label: 'An evidence bag behind the safe', sub: 'CONFISCATED — do not open', wrap: 'bag',
    at: (W, A) => { const c = byLabel(W, /warden's safe/i)[0] || byLabel(W, /warden/i)[0]; return c ? beside(A, c, 0.75, 2.5) : null; } },
  { id: 'secret.prison.riot', map: 'prison', items: ['armorRiot', 'helmetRiot'], label: 'Riot gear', sub: 'armour and a helmet, by the gun locker', armor: true,
    at: (W, A) => { const c = byLabel(W, /Control gun locker/i)[0] || byLabel(W, /gun locker/i)[0]; return c ? beside(A, c, 0.9, 3) : null; } },
  { id: 'secret.jungle.longsword', map: 'jungle', items: ['longsword'], label: 'A long bundle in waxed cloth', sub: 'beside the carved chest',
    at: (W, A) => { const c = byLabel(W, /Carved stone chest/i)[0]; return c ? { x: c.x + 1.75, z: c.z + 0.2, floorY: c.floorY != null ? c.floorY : Math.max(0, c.y - 0.95) } : null; } },   // in the hilltop shrine, beside the altar
  { id: 'secret.jungle.ranger', map: 'jungle', items: ['vestStab', 'pads'], label: 'A ranger\'s vest and pads', sub: 'by the gun locker', armor: true,
    at: (W, A) => { const c = byLabel(W, /Ranger/i, 'police')[0] || byLabel(W, /Ranger/i)[0]; return c ? beside(A, c, 0.9, 3) : null; } },
  { id: 'secret.stadium.sabre', map: 'stadium', items: ['sabre'], label: 'Something wrapped up behind the shelves', sub: 'in the storeroom',
    at: (W, A) => { const c = byLabel(W, /Parts shelves/i)[0] || byLabel(W, /Groundsman/i)[0]; return c ? beside(A, c, 0.8, 2.5) : null; } },
  { id: 'secret.stadium.security', map: 'stadium', items: ['vestPadded', 'helmetRiot'], label: 'Stewards\' gear', sub: 'a padded vest and a riot helmet', armor: true,
    at: (W, A) => { const c = byLabel(W, /Officials/i)[0] || byLabel(W, /Reception/i)[0]; return c ? beside(A, c, 0.9, 3) : null; } },
];

// ---------------------------------------------------------------- the model for an entry at its place
function makeProp(def, p) {
  const g = new THREE.Group(), id = def.items[0];
  g.position.set(p.x, p.floorY, p.z);
  if (def.armor) { g.add(armorProp(def.items)); g.rotation.y = Math.random() * Math.PI * 2; }
  else {
    const s = swordProp(id, def.wrap || 'cloth');
    if (p.along) { // laid on the boards along the gable wall, the hilt towards you
      g.rotation.y = Math.atan2(-p.along.z, p.along.x); s.rotation.set(0, 0, Math.PI / 2); s.position.set(0.4, 0.035, 0);
    } else { s.rotation.set(0, 0, Math.PI / 2); s.position.set(0.2, 0.035, 0); g.rotation.y = Math.random() * Math.PI * 2; }
    g.add(s);
    if (def.stone) { // the flagstone, lifted a little off the bundle
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.06, 0.42), mats().stone); st.position.set(0.18, 0.05, 0.08); st.rotation.set(0.06, 0.2, 0.08); st.castShadow = true; st.receiveShadow = true; g.add(st);
    }
  }
  return g;
}

export default function setup(A) {
  // keep the models in step with the run: hidden once found (a saved run too), back after a new run
  A.tick(() => { const f = found(A.G); for (const m of MESHES) if (m.world === A.world) m.obj.visible = !f[m.id]; return true; });
  for (const def of LIST) {
    A.registerSpot({
      id: def.id, map: def.map, radius: 2.0, ...(def.attic ? { los: false } : {}),   // (an attic is over several rooms: the room check would say no)
      where: (W, A2) => {
        // the models from another map go (a map change rebuilds the world)
        for (let i = MESHES.length - 1; i >= 0; i--) if (MESHES[i].world !== W || MESHES[i].id === def.id) { MESHES[i].obj.removeFromParent(); MESHES.splice(i, 1); }
        let p = null; try { p = def.at(W, A2); } catch (e) { console.warn('[secrets] ' + def.id, e); }
        if (!p) return [];
        const obj = makeProp(def, p); A2.scene.add(obj); MESHES.push({ id: def.id, obj, world: W });
        return [{ x: p.x, z: p.z, y: p.y ?? 0.35, floorY: p.floorY || 0, yaw: 0, obj }];
      },
      label: () => def.label, sub: () => def.sub,
      canUse: (G) => !found(G)[def.id],
      use: (c) => {
        const G = c.G; if (found(G)[def.id]) return;
        const at = c.pos(); c.face(at.x, at.z);
        const low = c.spot.y < 0.5;
        if (low) c.anim('PickUp_Table'); else c.hands(1, { x: at.x, y: at.y, z: at.z }, { inT: 0.45, hold: 0.25, out: 0.35, curl: 0.95 });
        c.later(() => {
          if (found(G)[def.id]) return;
          G.armor ||= {}; G.armor.found ||= {};
          for (const id of def.items) { const r = c.addItem(id, 1); void r; }
          G.armor.found[def.id] = 1;
          if (c.obj) c.obj.visible = false;
          const sword = !def.armor;
          c.sound(sword ? 'r/metal_hit' : 'r/rummage', at, sword ? { n: 5, gain: 0.22, rate: 1.7 } : { n: 29, gain: 0.4, rate: 1.1 });
          c.SND.pickup && c.SND.pickup(sword ? 'weapon' : 'item');
          const what = def.items.map(nameOf).join(' + ');
          c.toast(`SECRET FOUND — ${what}`, 'gold', ITEM_ICON[def.items[0]] || 'sword');
          if (sword) c.later(() => c.think(`${nameOf(def.items[0])}. ${MELEE[def.items[0]] && MELEE[def.items[0]].twoHand ? 'Two hands on this one.' : 'Light in the hand.'} Slot 2.`, 3), 1.2);
          try { const ACH = window.ZA && window.ZA.ACH; if (ACH && ACH.event) ACH.event('secretFound'); } catch { }   // (an achievement hook, for when achieve.js has one)
        }, 0.6);
      },
      reset: (inst) => { if (inst.obj) inst.obj.visible = true; },
    });
  }
}
export const _SECRETS = LIST;
