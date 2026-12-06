// [w9] the survivor camp's activities (js/camp.js does the camp itself): talk to the leader (jobs), trade with the
// trader (buy / sell / swap), talk to the others, sit by the fire, brace the gate, bring a lost survivor home, read
// the graves. Everything is a spot for the one-button chooser, so desktop (E / aim) and touch (USE / tap) both work.
import * as CAMP from '../camp.js';
import { ITEMS } from '../loot.js';
import { icon, ITEM_ICON } from '../icons.js';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const zl = n => `<span class="zl"><b>Z</b>&#8201;${n}&#8201;<b>Lux</b></span>`;
const pick = a => a[Math.floor(Math.random() * a.length)];
const live = () => CAMP.shown() && window.ZA && window.ZA.G && window.ZA.G.phase === 'outbreak';
// a button that answers a tap at once (touch) and a click (mouse), never both
function tap(b, fn) { let t = 0; b.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); t = performance.now(); fn(e); }, { passive: false }); b.addEventListener('click', e => { e.preventDefault(); if (performance.now() - t < 600) return; fn(e); }); }
const ROLE_SPOTS = ['cook', 'sit', 'sit2', 'watch', 'gate'];

export default function setup(A) {
  CAMP.init(A);
  A.onBuild('*', (K, A2) => { try { CAMP.build(K, (K.W && K.W.mapId) || A2.map); } catch (e) { console.error('[camp] build', e); } });
  A.tick(dt => { try { CAMP.update(dt); syncSpots(A); } catch (e) { if (!setup.err) { setup.err = true; console.error('[camp] tick', e); } } return true; });

  // ---- the trader
  A.registerSpot({
    id: 'camp.trade', map: '*', radius: 3.0, bias: -0.05,
    where: () => CAMP.site() ? [posOf('trade')] : [],
    label: () => { const u = CAMP.figOf('trade'); return u ? `Trade with ${u.name}` : 'Trade'; },
    sub: ctx => `buy · sell · swap · you have Z ${ctx.G.inv.zlux || 0} Lux`,
    canUse: () => live() && !!CAMP.figOf('trade'),
    use: ctx => { const u = CAMP.figOf('trade'); if (!u) return; ctx.face(u.s.pos.x, u.s.pos.z); CAMP.sayAs(u, pick(['What are you after?', 'Let\'s see what you\'ve got.', 'Fresh stock today. Have a look.'])); tradeUI(ctx, u); },
  });
  // ---- the leader: jobs, news, the ones they lost
  A.registerSpot({
    id: 'camp.lead', map: '*', radius: 3.0, bias: -0.05,
    where: () => CAMP.site() ? [posOf('lead')] : [],
    label: () => { const u = CAMP.figOf('lead'); return u ? `Talk to ${u.name}` : 'Talk'; },
    sub: () => { const j = CAMP.jobInfo(); return j && j.ph === 'offer' ? 'camp leader · has a job for you' : j && j.ph === 'on' && j.k === 'meds' && CAMP.hasMeds() ? 'camp leader · hand over the medicine' : 'camp leader'; },
    canUse: () => live() && !!CAMP.figOf('lead'),
    use: ctx => { const u = CAMP.figOf('lead'); if (!u) return; ctx.face(u.s.pos.x, u.s.pos.z); leaderUI(ctx, u); },
  });
  // ---- everybody else: a word each
  A.registerSpot({
    id: 'camp.talk', map: '*', radius: 2.2,
    where: () => CAMP.site() ? ROLE_SPOTS.map(r => ({ ...posOf(r), role: r })) : [],
    label: ctx => { const u = CAMP.figOf(ctx.rec.role); return u ? `Talk to ${u.name}` : 'Talk'; },
    sub: ctx => { const u = CAMP.figOf(ctx.rec.role); return u ? ({ cook: 'the camp cook', sit: 'warming up by the fire', sit2: 'warming up by the fire', watch: 'the lookout', gate: 'the gate guard' })[u.role] || 'survivor' : ''; },
    canUse: (G, P, ctx) => live() && !!CAMP.figOf(ctx.rec.role),
    use: ctx => {
      const u = CAMP.figOf(ctx.rec.role); if (!u) return; ctx.face(u.s.pos.x, u.s.pos.z);
      const d = CAMP.dead(), h = CAMP.horde();
      const L = h && h.ph === 'on' ? ['Not now — the gate!', 'Shoot them, don\'t talk to me!']
        : u.role === 'cook' ? ['Here — eat something. You look half dead. No offence.', 'Beans with a bit of everything. Don\'t ask.', ...(d.length ? [`${d[d.length - 1].n} used to help me with the pot.`] : [])]
        : u.role === 'gate' ? ['Living in, dead out. That\'s the rule.', 'If you hear me yell, get inside and stay inside.']
        : u.role === 'watch' ? ['I can see most of the road from here. Nothing gets near without me knowing.', 'Bring me coffee next time. Kidding. Unless...']
        : ['You got family out there?', 'First night here I didn\'t sleep at all. Now I sleep with my boots on.', 'Sit down. The fire\'s the only warm thing left.'];
      CAMP.sayAs(u, pick(L));
      if (u.role === 'cook' && ctx.state.fed !== (ctx.G.day || 1)) { ctx.state.fed = ctx.G.day || 1; ctx.addItem('soup', 1); ctx.toast(`${u.name} gave you a bowl of stew (Canned soup) · one a day`, 'good', ITEM_ICON.soup || 'food'); }
    },
  });
  // ---- the log seats round the fire: sit and warm up (it heals a little)
  A.registerSpot({
    id: 'camp.seat', map: '*', radius: 1.3,
    where: () => CAMP.site() ? CAMP.seats() : [],
    label: 'Sit by the fire', sub: 'warm up · rest a while',
    canUse: () => live(),
    use: ctx => {
      ctx.pose('sit', { at: { x: ctx.at.x, z: ctx.at.z, y: 0.44, yaw: ctx.spot.yaw, floorY: ctx.spot.floorY }, slump: 0.1,
        update: dt => { const P = ctx.P; if (P && P.alive && P.hp < (P.maxHp || 100)) P.hp = Math.min(P.maxHp || 100, P.hp + dt * 0.6); },
        prompt: () => ({ label: 'Get up', sub: 'warm by the fire' }) });
      ctx.think(pick(['The heat on my hands. I forgot what that felt like.', 'Just for a minute. Just sit.', 'The fire crackles. Somebody hums. For a second it\'s almost normal.']), 3);
    },
  });
  // ---- the gate: brace it (boards + nails make it much stronger)
  A.registerSpot({
    id: 'camp.gate', map: '*', radius: 2.2,
    where: () => CAMP.site() ? [CAMP.gatePoint()] : [],
    label: () => CAMP.gate().broken ? 'Put the gate back up' : 'Brace the gate',
    sub: ctx => { const g = CAMP.gate(), inv = ctx.G.inv; return `${g.broken ? 'it\'s down' : Math.round(g.hp) + '% strong'}${(inv.boards > 0 && inv.nails > 0) ? ' · uses 1 board + nails' : ' · boards + nails help'}`; },
    canUse: () => live() && (CAMP.gate().broken || CAMP.gate().hp < 99),
    use: ctx => {
      const inv = ctx.G.inv, big = inv.boards > 0 && inv.nails > 0;
      if (big) { inv.boards--; inv.nails--; if (!inv.boards) delete inv.boards; if (!inv.nails) delete inv.nails; }
      ctx.pose('crouch', { at: { ...ctx.at, yaw: ctx.spot.yaw + Math.PI, floorY: ctx.spot.floorY } });
      ctx.sound('r/hit_heavy', ctx.at, { n: 10, gain: 0.8 }); ctx.later(() => ctx.sound('r/hit_heavy', ctx.at, { n: 10, gain: 0.8 }), 0.55); ctx.noise(ctx.at, 14);
      ctx.later(() => { CAMP.brace(big); ctx.leave(); ctx.toast(big ? 'Nailed a board across the gate' : 'Wedged the gate and tied it off', 'good', 'gear'); }, 1.6);
    },
  });
  // ---- the lost survivor: "come with me"
  A.registerSpot({
    id: 'camp.lost', map: '*', radius: 2.4, los: false,
    where: () => CAMP.site() ? [{ x: 99999, z: 99999, y: 1.1, floorY: 0 }] : [],
    label: () => { const u = CAMP.lostFig(); return u ? `"Come with me, ${u.name}"` : 'Help them'; },
    sub: 'they\'ll follow you back to the camp',
    canUse: () => live() && !!CAMP.lostFig(),
    use: ctx => { const u = CAMP.lostFig(); if (!u) return; CAMP.followMe(); CAMP.sayAs(u, pick(['Okay. Okay — I\'m right behind you.', 'Thank God. Lead the way.', 'You\'re from the camp? Let\'s go. Quick.'])); },
  });
  // ---- the graves: the camp remembers
  A.registerSpot({
    id: 'camp.grave', map: '*', radius: 2.0, los: false,
    where: () => CAMP.site() ? [graveAt()] : [],
    label: 'Read the graves', sub: () => { const d = CAMP.dead(); return d.length === 1 ? '1 name' : d.length + ' names'; },
    canUse: () => live() && CAMP.dead().length > 0,
    use: ctx => { const d = CAMP.dead(); ctx.think(d.map(x => `${x.n} — day ${x.d}`).join(' · ') + '. Somebody keeps the crosses straight.', 4.5); },
  });
}
// where each person stands right now (the spot follows them; act/core.js reads I.x / I.z)
function posOf(role) { const u = CAMP.figOf(role); if (u) return { x: u.s.pos.x, z: u.s.pos.z, y: role === 'sit' || role === 'sit2' ? 0.9 : role === 'cook' ? 0.8 : 1.35, floorY: u.s.pos.y || 0, yaw: 0, role }; const S = CAMP.site(); return { x: S.x, z: S.z, y: 1.3, floorY: S.gy, yaw: 0, role }; }
function graveAt() { const T = CAMP._test, [x, z] = T.toW(-1, -9 - 2.6); return { x, z, y: 0.6, floorY: CAMP.site().gy, yaw: 0 }; }
function syncSpots(A) {
  if (!CAMP.site()) return;
  const all = A.find.spots(); if (all !== syncSpots.L) { syncSpots.L = all; syncSpots.M = all.filter(I => I.def.id.slice(0, 5) === 'camp.'); }   /* [w9] integration: not every spot on the map every frame */
  for (const I of syncSpots.M) {
    const id = I.def.id;
    let u = null;
    if (id === 'camp.trade') u = CAMP.figOf('trade'); else if (id === 'camp.lead') u = CAMP.figOf('lead'); else if (id === 'camp.talk') u = CAMP.figOf(I.rec.role); else if (id === 'camp.lost') u = CAMP.lostFig();
    if (!u) { if (id === 'camp.lost') { I.x = 99999; I.z = 99999; } continue; }
    I.x = u.s.pos.x; I.z = u.s.pos.z; I.floorY = u.s.pos.y || 0; I.obj = null;
  }
}

// ---------------------------------------------------------------- the trader's screen
function tradeUI(ctx, u) {
  return ctx.minigame(host => {
    host.title(`${u.name}'s trading post`); host.root.classList.add('cpUI');
    let tab = 'buy', flash = '';
    const G = ctx.G, inv = () => G.inv;
    const render = () => {
      const have = inv().zlux || 0;
      let h = `<div class="cpWal">${icon('wallet')}<span>In your wallet:</span> ${zl(have)}</div><div class="cpTabs">`;
      for (const [t, nm] of [['buy', 'Buy'], ['sell', 'Sell'], ['swap', 'Swap']]) h += `<button data-tab="${t}" class="${t === tab ? 'on' : ''}">${nm}</button>`;
      h += '</div>';
      if (flash) h += `<div class="cpNote" style="color:#f0d27a">${esc(flash)}</div>`;
      if (tab === 'buy') {
        h += `<div class="cpNote">Day ${G.day || 1} stock. It changes every morning.</div><div class="cpGrid">`;
        CAMP.stock().forEach((it, i) => {
          const I = ITEMS[it.id]; if (!I) return;
          const why = it.left <= 0 ? 'Sold out' : have < it.price ? `Need ${it.price - have} more` : 'Buy';
          h += `<div class="zsIt ${why !== 'Buy' ? 'no' : ''}"><div class="zsTop">${icon(ITEM_ICON[it.id] || 'box')}<div class="zsNm">${esc(I.name)}${it.n > 1 ? ` <small>×${it.n}</small>` : ''}</div></div><div class="zsRow"><span class="zsPrice">${zl(it.price)}</span><span class="zsStock">${it.left} left</span></div><button data-buy="${i}" ${why !== 'Buy' ? 'disabled' : ''}>${why}</button></div>`;
        });
        h += '</div>';
      } else if (tab === 'sell') {
        const mine = Object.keys(inv()).filter(id => inv()[id] > 0 && CAMP.sellPrice(id) > 0 && ITEMS[id]);
        h += `<div class="cpNote">${esc(u.name)} pays cash for things the camp can use.</div>`;
        if (!mine.length) h += '<div class="cpNote">You\'ve got nothing they want right now.</div>';
        h += '<div class="cpGrid">';
        for (const id of mine) { const I = ITEMS[id], p = CAMP.sellPrice(id); h += `<div class="zsIt"><div class="zsTop">${icon(ITEM_ICON[id] || 'box')}<div class="zsNm">${esc(I.name)} <small>×${inv()[id]}</small></div></div><div class="zsRow"><span class="zsPrice">${zl(p)}</span><span class="zsStock">each</span></div><button data-sell="${id}">Sell one</button></div>`; }
        h += '</div>';
      } else {
        h += `<div class="cpNote">Straight swaps — no money. Two of each a day.</div><div class="cpGrid">`;
        CAMP.swaps().forEach((s, i) => {
          const [gi, gn] = s.give, [ti, tn] = s.get, can = (inv()[gi] || 0) >= gn && s.left > 0;
          const why = s.left <= 0 ? 'Done for today' : can ? 'Swap' : `Need ${gn} ${ITEMS[gi].name.toLowerCase()}`;
          h += `<div class="zsIt ${can ? '' : 'no'}"><div class="cpSwap">${icon(ITEM_ICON[gi] || 'box')}<span>${gn} × ${esc(ITEMS[gi].name)}</span><span class="arr">→</span>${icon(ITEM_ICON[ti] || 'box')}<span>${tn} × ${esc(ITEMS[ti].name)}</span></div><div class="zsRow"><span class="zsStock">you have ${inv()[gi] || 0}</span><span class="zsStock">${s.left} left today</span></div><button data-swap="${i}" ${can ? '' : 'disabled'}>${esc(why)}</button></div>`;
        });
        h += '</div>';
      }
      host.el.innerHTML = h;
      for (const b of host.el.querySelectorAll('[data-tab]')) tap(b, () => { tab = b.dataset.tab; flash = ''; render(); });
      for (const b of host.el.querySelectorAll('[data-buy]')) tap(b, () => buy(+b.dataset.buy));
      for (const b of host.el.querySelectorAll('[data-sell]')) tap(b, () => sell(b.dataset.sell));
      for (const b of host.el.querySelectorAll('[data-swap]')) tap(b, () => swap(+b.dataset.swap));
    };
    const ding = () => { try { ctx.SND.ui && ctx.SND.ui('buy'); } catch { } try { ctx.SND.pickup && ctx.SND.pickup('item'); } catch { } };
    const buy = i => {
      const it = CAMP.stock()[i]; if (!it || it.left <= 0 || (inv().zlux || 0) < it.price) return;
      inv().zlux -= it.price; ctx.addItem(it.id, it.n); CAMP.noteBuy(it.id); ding();
      flash = `Bought ${ITEMS[it.id].name}${it.n > 1 ? ' ×' + it.n : ''} for Z ${it.price} Lux`; render();
    };
    const sell = id => {
      if (!(inv()[id] > 0)) return; const p = CAMP.sellPrice(id); if (!p) return;
      inv()[id]--; if (!inv()[id]) delete inv()[id]; ctx.addItem('zlux', p); ding();
      flash = `Sold ${ITEMS[id].name} for Z ${p} Lux`; render();
    };
    const swap = i => {
      const s = CAMP.swaps()[i]; if (!s || s.left <= 0) return; const [gi, gn] = s.give, [ti, tn] = s.get;
      if ((inv()[gi] || 0) < gn) return;
      inv()[gi] -= gn; if (!inv()[gi]) delete inv()[gi]; ctx.addItem(ti, tn); CAMP.noteSwap(s.i); ding();
      flash = `Swapped ${gn} × ${ITEMS[gi].name} for ${tn} × ${ITEMS[ti].name}`; render();
    };
    render();
    host.foot('');
    const done = host.button('Done', () => host.close(true)); host.root.querySelector('.ft').appendChild(done);
  }, { title: 'Trader' });
}

// ---------------------------------------------------------------- the leader's screen: the job, the camp, the dead
function leaderUI(ctx, u) {
  return ctx.minigame(host => {
    host.title(`${u.name} · camp leader`); host.root.classList.add('cpUI');
    const render = () => {
      const j = CAMP.jobInfo(), g = CAMP.gate(), dead = CAMP.dead(), live = CAMP.figs().filter(f => f.alive && !f.gone && !f.dying).length;
      let h = `<div class="cpNote">"${esc(CAMP.leaderTalk())}"</div>`;
      if (!j) h += `<div class="cpJob"><small>NO WORK RIGHT NOW</small>Nothing I need right now. Come back in a while — there's always something.</div>`;
      else if (j.ph === 'offer') h += `<div class="cpJob"><small>A JOB · ${esc(j.title)}</small>"${esc(j.ask)}"<br><b>Pays Z ${j.pay[0]} Lux</b> and supplies.</div>`;
      else if (j.ph === 'on') {
        const st = j.k === 'meds' ? (CAMP.hasMeds() ? 'You have what they need.' : 'Find a first aid kit, antibiotics, two bandages, two painkillers or two splints.')
          : j.k === 'clear' ? (j.spawned ? `${j.n} of them left on the road.` : 'Go out through the gate and down the road.')
          : j.lp === 'wait' ? `${esc(j.nm)} is out there somewhere. Look for them on your compass.` : `${esc(j.nm)} is with you. Get them inside.`;
        h += `<div class="cpJob"><small>YOUR JOB · ${esc(j.title)}</small>${st}</div>`;
      } else if (j.ph === 'done') h += `<div class="cpJob"><small>DONE</small>"Good work. Really. Thank you."</div>`;
      else h += `<div class="cpJob"><small>IT WENT WRONG</small>"It happens. It happens too much."</div>`;
      h += `<div class="cpNote" style="margin-top:10px">${live} people in camp · the gate is ${g.broken ? '<b>down</b>' : Math.round(g.hp) + '% strong'}</div>`;
      if (dead.length) h += `<div class="cpDead">We remember: ${dead.map(d => `<b>${esc(d.n)}</b> (day ${d.d})`).join(', ')}</div>`;
      host.el.innerHTML = h;
      const ft = host.root.querySelector('.ft'); ft.innerHTML = '';
      if (j && j.ph === 'offer') ft.appendChild(host.button('Take the job', () => { CAMP.acceptJob(); CAMP.sayAs(u, pick(['Good. Be careful out there.', 'Thank you. Don\'t get bitten.'])); setTimeout(render, 60); }, 'go'));
      if (j && j.ph === 'on' && j.k === 'meds' && CAMP.hasMeds()) ft.appendChild(host.button('Hand over the medicine', () => { if (CAMP.giveMeds()) CAMP.sayAs(u, 'That\'s... that\'s going to save a hand. Thank you.'); setTimeout(render, 60); }, 'go'));
      ft.appendChild(host.button(j && j.ph === 'offer' ? 'Not now' : 'Bye', () => host.close(true)));
    };
    render();
  }, { title: 'Camp leader' });
}
