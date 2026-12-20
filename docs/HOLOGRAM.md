# Hologram Pedestal

A low floor device that, while powered, floats a hologram of an item **type** above itself; the item faces each viewer and
bobs. [in game] Generator `tools/make_hologram_pedestal.py` (hold-style constants `tools/hologram_calibration.json`),
runtime `scripts/hologramPedestal.js`, tests `tests/hologramPedestal*.test.mjs`, `hologramClock.test.mjs` (suites
`hologram-pedestal`, `-network`, `-pack`, `hologram-clock`). Art contract: [GRAPHICS.md](GRAPHICS.md).

## Behaviour (owner decisions)

- **Ghost display**: the type is shown, the item stays in the hand; nothing is stored or lost. Type only: no glint, name or
  damage. An unknown item id (its add-on was removed) shows nothing and keeps the stored type.
- **Power: the Lamp rule.** Use an item on a powered pedestal to show its type; use the **same item** to cycle the settings;
  use an **empty hand** to clear; sneak-use places blocks as on a chest. Power off hides the hologram and **remembers** the
  type.
- **No per-item tables**: nothing in the display logic is keyed by an item id (owner rule).
- Short base (14 x 4 x 14), the item in the upper part of its own cell so it fits under ceilings. Light 7 on, 0 off. Mined
  like the Lamp (0.3 s, explosion 0.3); immovable. Recipe: glass pane over Crystal over three smooth stone slabs; makes 1.
- Beam: emitter, glowing disc and two rising rings (additive).
- Rejected routes: a dropped item (pickup copies, despawn, hoppers), an armor stand or item frame, per-item attachables. A
  vanilla glow item frame covers much of this; the pedestal adds floating, facing the viewer, power switching and 3D blocks.
- **Settings**: 8 block states = float phase (light position N, E, S, W = bob phase 0, 90, 180, 270 degrees = 0, 10, 20, 30
  ticks) x flicker (magenta settings 0-3 flicker, yellow 4-7 do not). Four small lights on the base edge, one lit; dark
  unpowered; no colours near Starstone blue, red or green. Default setting 0. No action-bar message after a cycle (the
  lights are the display); only "needs power" shows when unpowered.

## Motion: billboard + bob + flicker

Owner chose this from a test build; a spin was rejected because the hand transform draws each item off-centre by its own
amount, so a spin made many items circle.

1. **Billboard, no spin.** Each client turns the item to its own camera:
   `v.yaw = q.camera_rotation(1) - q.body_y_rotation + v.face`, with `v.face` per hold style: block -90, flat 0, tool 90,
   attachable 90 (without the 90 the sword, bow and shield were edge-on; heads use the block style and looked 90 degrees
   left with 0, so block is -90 for the whole style). A positive bone yaw turns the item the way camera yaw grows. Order
   trap: `v.face` needs `v.cls`, so the yaw line follows it.
2. **Bob**: spin-bone y = `sin(tp * 9) * 1.2` texels, one cycle per 40 ticks, `tp = mod(v.t + phase, 80)`: pedestals on the
   same light bob together.
3. **Flicker (magenta only)**: for 1-2 ticks at uneven moments (`tf` mod 37 = 0, or `tf + 11` mod 53 < 2) the holder scale
   is `v.sz * (1 - v.flick)` (item hidden) and the bone shifts 0.6 texel in x.
   - Timed per pedestal from its position, not from the setting: `v.tf = mod(v.t + v.seed, 80)`, `v.seed` from the block x/z
     (each coordinate reduced mod 80 first so huge coordinates stay exact in float32; abs guards a negative fmod),
     evaluated in `pre_animation` from the display entity's own position (`q.position` in `initialize` is unreliable).
   - Neighbouring pedestals blink apart whatever their lights. The 37/53 pattern has a seam at the 80-tick wrap; it is
     uneven anyway.
- **Molang trap**: `q.equipped_item_is_attachable(0)` inside `||` is a Content Log error ("Logical Or '||' expressions may
  only contain query functions that return numbers"). Read it into `v.att` first and use ternaries; the pack test fails on
  any `q.` call inside an `||` line.

## Decisions D1-D9

| | Decision | Value | Where it lives |
|---|---|---|---|
| D1 | Name | "Hologram Pedestal", no prefix | `localization/catalog.json` `tile.tel_starstone:hologram_pedestal.name`; wiki name in `wiki/features.json` |
| D2 | Selection box | 14 x 16 x 14 (the floating item is clickable) | `DECISIONS["selection_size"]` in the generator |
| D3 | Support for sneak-placed torches and buttons | none (`stair` trick) | `DECISIONS["support_shape"]` |
| D4 | Inventory icon | top view of the lit block | `make_icon()` in the generator |
| D5 | Creative position | after the Lamp (groups by use, [DESIGN.md](DESIGN.md)) | `DECISIONS["catalog_position"]` |
| D6 | Action bar | only "needs power" | `onPlayerInteract` |
| D7 | Sounds | `random.pop` on set, pitch 0.8 on clear, `random.click` on cycle | `SOUNDS` |
| D8 | Outer-edge wraps | kept (Lamp parity): a cable on the side of the block below also connects | `cornerTopology.wrapFaces` |
| D9 | Lens | dark unpowered, lit powered | `DECISIONS["lens_dark_unpowered"]` |

After changing a `DECISIONS` value: run the generator, `.\mods verify starstone --suite hologram-pedestal-pack`, `.\mods regen starstone`.

## Network: the Lamp rule through a fixed mount face

The pedestal is kind `consumer` with the mount face **up**, fixed by block id (`constants.js` `FIXED_MOUNT_FACE`, read first
by `mountFaceOf`). No mount state and no placement trait, so no extra permutations (16 = setting 8 x powered 2).
Everything downstream keys on the mount face and is reused: `descriptorForBlock` (`flatDescriptor` plus the back contact
over a Generator, a vertical Conduit or an up-facing trap), the live walk, the break split, chunk segments, pistons
(`describePistonBlock`: one support below, not movable, so pushing the block below pops the pedestal), mutation reconcile,
outer-edge wraps. It is in `SURFACE_IDS`, `support.js` `THIN_STARSTONE` (nothing Starstone mounts on it),
`powerPropagation.js` `POWERED_CAPABLE` and `CORE_ELECTRICAL_IDS`.

The shared surface `beforeOnPlayerPlace` (`surfaceHooks` from `cableComponent.js`) checks the cell **below** whatever face was
clicked, like vanilla carpets and plates: a side click on a wall places nothing, a click on the floor beside it places it there.

## Display lifecycle (no interval)

- The display is a transient `tel_starstone:hologram_pedestal_display` entity tagged `tel_starstone:pedestal@x,y,z`, one per powered
  pedestal with a stored type. Equipped with `replaceitem entity @s slot.weapon.mainhand 0 <id> 1` (at spawn and one tick
  later; `setEquipment` does not work on this entity).
- **Created by**: the powered permutation's native tick (every 40 ticks; `ensureDisplay` is O(1) while the display lives and
  adopts a tagged survivor after a chunk reload), the power writer (`powerPropagation.applyTarget` calls `deviceSwitched`
  through `networkEvents.js`), and a use.
- **Removed at once by**: power off (type kept), a placement-index "remove" notification (break, support pop, piston,
  mutation, validation), `blockExplode`, an engine-filtered break.
- Idle cost per powered pedestal: one Map lookup plus `world.getEntity` per 40 ticks; nothing per tick.
- **Persistence**: one world dynamic property per pedestal `tel_starstone:pedestal:<dim>|x|y|z` holding the item type id, cleared by
  every removal above. `onPlace` clears a stale key left by a command removal, but only when the previous block was not the
  pedestal itself (a permutation write must keep the type).
- Real limits (bounded, harmless): a `/setblock` or `/fill` removal leaves the hologram until the chunk unloads; a
  notify-free chunk-validation removal (`chunkController.js` "stale" cells) leaves a stored key until the next placement.

## Hold styles

- All hold-style compensation lives in `tools/hologram_calibration.json` (fix x/y/z, size, rotation, face per style; values
  are not repeated here) and is baked into the client entity as Molang selects on `v.cls`: 0 block, 1 flat, 2 tool, 3
  reserved (sprite class, unused), 4 attachable (`q.equipped_item_is_attachable(0)` on the client); an unlisted index falls
  back to flat. Fitted with a measuring station [in game]: 3D blocks centre within about 0.1 px; flat items, tools and
  attachables are recentred.
- The entity has two int properties only (`tel_starstone:setting`, `tel_starstone:style`): no per-entity float traffic. (A `float`
  property with an int default made the engine drop all properties; `overlay_color` does not tint a held item.)
- **Contract with a measuring build**: the generator writes each constant as its own `pre_animation` line beginning exactly
  `v.face = `, `v.fx = `, `v.fy = `, `v.fz = `, `v.sz = `, `v.rx = `, `v.ry = `, `v.yaw = `, `v.seed = `, `v.tf = `, `v.ts = `,
  so a scratch build can rewrite them. Rig: `spin` (billboard yaw, bob, flicker shift) > `comp` (position = fix x size) >
  `holder` (rotation, scale = size) > `rightItem`, all pivoted at the item centre (y 10.25).
- **Classification** is from the item, never its id: a block item (`BlockTypes.get`) that water does not wash away
  (`canBeDestroyedByLiquidSpread`) is **block**; items tagged `minecraft:is_tool`, `is_sword`, `is_axe`, `is_pickaxe`,
  `is_shovel`, `is_hoe`, `is_spear`, `is_mace`, `is_trident` are **tool**; everything else is **flat**. No API exposes the
  collision or render shape, "drawn as a sprite" or `hand_equipped`.
- **Accepted limits (owner)**:
  - Block items the game draws as flat sprites (lantern, torch, flowers, doors, ladder, bell, hopper, cauldron, cake, candle,
    chain, rails...) lie tilted under the upright block angle. No Script API predicate separates them from 3D blocks (best
    rule: 24 of 79 wrong) and one shared tilt would tumble solid cubes; no list of vanilla sprite ids either (it would treat
    other add-ons differently and need a measuring run after each game update).
  - A spear or other long hand-held tool may reach past the cell (iron spear y 3.9..19.6 texels, cell 0..16), accepted
    instead of shrinking all tools. The crossbow lies flat in every style (engine model).

## The world clock (documented and inferred; past 2^24 ticks untested)

`q.time_stamp` is a float32 tick count: exact below 2^24 ticks (about 9.7 days of play), then it steps by 2, 4, ... A plain
`time_stamp + frame_alpha` would stutter. The entity's lines interpolate between steps: below 2^24 the result is exactly
`mod(T, 80) + frame_alpha` [in game]; above it, every entity on a client sees `v.q` change in the same frame and resets
`v.since` together, so equal settings stay in step and motion is linear between steps, at most one step behind true time. An
entity created mid-step catches up at the next step change (at most 0.8 s, only above 2^28 ticks).
`tests/hologramClock.test.mjs` runs a float32 mirror over 60 fps frames for two entities. Rejected: `q.time_of_day` (stops
when `doDaylightCycle` is false), `q.life_time` plus an epoch (counted per client, displays desync), per-entity script
writes (cost per tick).

## Art

Block base 14 x 4 x 14: gunmetal plate, dished top, four edge slots with 2 x 1 px lights, round lens, rivets. Unpowered:
dark lens and lights. Powered: bright (emissive) lens, one light lit per setting. Entity texture 32 x 16 (glow disc, ring
colour, emitter colour), additive. Icon: the lit top seen from above with the first setting's light, outlined.
