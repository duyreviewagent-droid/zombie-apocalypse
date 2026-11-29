# js/act — activities ("you can do anything")

`core.js` is the shared system. **Don't edit it.** Each builder writes in **one file of their own**. core.js already imports all of them and calls each one's default export once at start-up, with the API object `A`:

| file | what goes in it |
|---|---|
| `common.js` | EVERYWHERE 1–15 (has the 3 worked examples: **sit**, **lamps**, **flush**) |
| `maple.js` | 16–23 |
| `desert.js` | 24–27 |
| `prison.js` | 28–35 |
| `jungle.js` | 36–39 |
| `stadium.js` | 40–44 |
| `games.js` | the mini games (export functions the others call with `ctx.minigame(...)`) |
| `more.js` | 45–60 |

```js
export default function setup(A) {
  A.registerSpot({ ... });
}
```

## THE ONE-BUTTON RULE (already handled for you)
There is only one use button (E / USE / tapping the prompt). Every usable thing in reach is a **candidate**: doors, cupboards, people, cars, the shop, and your spots. The chooser (`choose()` in core.js, used by main.js `context()`) picks **the one the player points at**:
- desktop: nearest to the line from the camera through the **mouse cursor**
- touch: the middle of the screen, or **tapping the thing in the 3D view** (tap it again to use it)
- the pick gets a glowing ring (and `obj` meshes glow), and its label goes in the prompt
- if two are within ~10° of the aim and ~4° of each other, E opens a **pick list** (1/2/3/4, tap, Esc)

What you must do: **give every spot a correct point** (`x, y, z`: where the thing is, `y` above its floor), and when you ADD new objects, **spread them out**: use `A.findFree(x, z, 1.2)` / `A.spaceFree(x, z, 1.2)` (≥1.2 m from doors, containers, furniture and other spots, never in a doorway).

## Registering
### `A.registerSpot(def)`
| field | |
|---|---|
| `id` | unique string (`'maple.hoop'`) |
| `map` | `'maple'`, `['desert','jungle']` or `'*'` |
| `where` | `{x, z, y, yaw, floorY, obj}`, an array of them, or `(world, A) => [...]` (runs once when the map is ready). `y`: height of the use point above `floorY`. `yaw`: the way the player FACES when using it. `obj`: optional Object3D, glows when aimed at |
| `radius` | reach in metres (default 1.4) |
| `label`, `sub` | string or `ctx => string` |
| `canUse(G, P, ctx)` | `true` show it · `false` hide it · `'a reason'` show it, and E says the reason |
| `use(ctx)` | what E does |
| `bias` | optional, in radians; negative makes it win ties (rarely needed) |
| `los: false` | skip the line-of-sight and same-room check (the default stops use through walls and windows) |
| `reset(inst, A)` | optional: a new run started (turn things back off). `inst.state` is cleared after |

### `A.registerKind(kinds, def)`
The same as `registerSpot`, with one spot on EVERY object of those kinds:
- furniture records `world.furn` (Maple houses + benches): `sofa` (3 seats), `chair`, `toilet` (`rec.lever`), `bed` (`yaw` = head direction, `w`, `l`), `lamp` (`kindOf` floor/table, `shade`, `shadeY`), `sink`, `basin`, `shower`, `stove`, `microwave`, `table`, `bench`
- containers `world.containers` of that `kind` (`fridge`, `tv`, `radio`, `bench`, `shelf` …; `ctx.c` is the container)

Each record is `{ kind, x, z, y, yaw, floorY, house }` and is available as `ctx.rec`. To record furniture on other maps, call `world.furnRec(kind, x, z, y, yaw, extra)` from your `onBuild`.

### `A.onBuild(map, (K, A) => { ... })`
Runs while the map is being built, before it is merged and gridded. `K` is the map kit (`world.kit`: `K.box`, `K.solid`, `K.block`, `K.inst`, `K.xadd`, `K.container`, `K.light`, `K.deck`, `K.MAT`, `K.GEO`, `K.THREE` …, see js/maps/kit.js). Use it to add a basketball hoop, a piano or a trampoline with real collision. Then register a spot at the same place.

### `A.registerPose(name, { enter, exit, pivot(Z), start(Z), end(Z), apply(S, e, Z, dt) })`
Adds your own full-body pose. Copy the shape of the built-ins.

### Finders
`A.find.furn(kind)`, `A.find.containers(kind)`, `A.find.doors(fn)`, `A.find.houses()`, `A.find.benches()`, `A.find.spots(id)`, `A.spaceFree(x,z,r)`, `A.findFree(x,z,r,maxR)`.
Also on `A`: `map`, `world`, `G`, `P`, `SND`, `scene`, `camera`, `mp`, `touch`, `sound`, `toast`, `think`, `noise`, `buff`, `minigame`, `tick`.

## ctx (passed to `use`, `label`, `sub`, `canUse`)
| | |
|---|---|
| `ctx.pose(name, opt)` | full-body pose on the real rig: `'sit'` (hips onto the seat, thighs level, hands on the knees), `'lie'` (on a bed: `yaw` = head direction, `y` = mattress top), `'crouch'` (kneel, Fixing_Kneeling), `'lean'` (over a counter, `opt.bend`), `'hang'` (`opt.bar=[leftPt,rightPt]`, `handle.lift` 0..1 lifts you: pull-ups), `'stand'` (stay put, facing it). Smooth in and out. **Moving, attacking, jumping, E, being hit or grabbed gets you out.** `opt`: `at:{x,z,y,yaw,floorY}` (default: the spot), `stand:{x,z}` (where you get up to), `update(dt, handle)`, `onLeave(why)`, `prompt: handle => ({label, sub, go})` (what E does meanwhile; default "Get up"), `keepOnHit`, `slump`, `spread`, `hands:'free'`. Returns `handle` {w, phase, lift, leave(), on} |
| `ctx.leave()` | get out of the pose |
| `ctx.hands(side, target, {inT, hold, out, curl})` | a hand reaches a point with soldier IK: `side` 1 right, -1 left, 0 both. `target`: `{x,y,z}` or `out => (out.set(...), true)`. `hold: Infinity` keeps it there until the pose ends or `ctx.hands(side, null)` |
| `ctx.anim(clip, opt)` | the captured moves: full body `Interact, PickUp_Table, Chest_Open, Push, Fixing_Kneeling, Dance_Simple, OverhandThrow, Roll, Idle_ShakeOff` …; `{up:true}` for the upper-body ones (`Interact, Push, Consume, OverhandThrow, Punch_Jab` …). Returns the duration. `ctx.animStop()` |
| `ctx.face(x, z)` | turn the player to it |
| `ctx.sound('act/flush', pos, {n:2, gain, rate, loop, ref, delay})` | **real recordings only**: plays `web/sounds/act/flush_0.mp3` or `flush_1.mp3` (`n` variants; without `n` the exact file). Any path under `web/sounds/` works (`'r/bodyfall_3'`). Returns `{stop(fade)}`. Put your files in `web/sounds/act/` with a line in `sounds/act/CREDITS.txt` (CC0 or public domain). No TTS voices; for voices use the `sounds/r/v_*` clips. Game sounds: `ctx.SND.mech('switch', pos)`, `ctx.SND.eat()` … |
| `ctx.noise(pos, r)` | the dead hear it (r in metres; a flush is 8, a car alarm 60) |
| `ctx.toast(text, 'good'/'warn'/'bad'/'grey', icon)` · `ctx.think(text, secs)` | |
| `ctx.buff(name, secs, eff)` | a timed boost shown in the HUD: `{label, icon, stamina: per s, heal: hp per s, strength: ×melee dmg, speed: ×run, noWinded, tick(dt), onEnd}`. Read it anywhere with `ZA.ACT.mul('strength')` |
| `ctx.minigame(host => {...}, {title})` | an overlay that **returns a Promise(result)**. `host.el` (your area), `host.title(t)`, `host.foot(html)`, `host.button(label, fn)` (big touch target), `host.canvas(w, h)` (sized to fit an iPhone), `host.onKey((code, down, e) => …)`, `host.onTick(dt => …)`, `host.close(result)`, `host.touch`. Esc / ✕ closes with `null`. Single player: the world pauses. Online: it can't, so the player can't be hurt meanwhile. Keep text short and let it wrap (no fixed widths) |
| `ctx.later(fn, s)` · `ctx.tick(dt => keepGoing)` | timers on game time; a tick runs every frame until it returns `false` |
| `ctx.state` | this spot's own object for the run (`{on: true}` …) |
| `ctx.spot`, `ctx.rec`, `ctx.c`, `ctx.obj`, `ctx.at`, `ctx.pos(dy)` | the spot, its record, container, mesh, and use point |
| `ctx.G, ctx.C, ctx.P, ctx.S` (the player's Soldier), `ctx.world, ctx.scene, ctx.camera, ctx.THREE, ctx.SND, ctx.PEOPLE, ctx.Z, ctx.addItem(id, n)` | the game |
| `ctx.mp`, `ctx.map`, `ctx.touch` | online? which map? touch screen? |

## Rules
- **Multiplayer:** keep activities **local**. Never move other players or spawn shared zombies. Use `ctx.noise` and `ctx.toast`. If something can't work online, return a reason from `canUse` when `ctx.mp`.
- **Touch:** everything is reached through USE / the prompt / a tap. Mini-game buttons are ≥44 px, and text wraps.
- **Realism:** use the real body (poses, `hands`, `anim`), real recordings, and real lights (`world.addLight(pointLight)` is pooled and free; don't `scene.add` point lights).
- **Spread out** new objects (`A.findFree`), and keep them out of doorways and away from containers.
- Main.js hooks are marked `[act]`. Don't add more; ask core's owner instead.

## Testing
Run with `?nosave=1&map=maple&play=1&notut=1`. Use `window.ZA_ACT` (also `ZA.ACT`): `.instances`, `.use(id)`, `.posed()`, `.pick`, `.tapSelect(x, y)`, `.A.minigame(...)`, `.A.buff(...)`. Aim with `ZA.G.mouse.x/y` (project a point with `ZA.camera`). The Playwright WebKit scripts `act2.mjs`–`act6.mjs` in the job's tmp/pw folder show the pattern.
