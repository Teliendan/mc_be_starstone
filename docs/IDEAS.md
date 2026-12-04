# Starstone idea list

Non-trap uses for Starstone networks. Owner triage 2026-11-30 (Bedrock 1.26.65); nothing here is built
except the Block of Starstone (accepted) and the Hardlight Panel (owner check pending). Traps and timed-device rules: [DESIGN.md](DESIGN.md).

## Ground rules (owner, 2026-11-30)

- **No item generators.** Devices move, sort, show or switch things; they never create items or durability.
- **No copies of vanilla redstone components.** If a vanilla block already does it (daylight sensor,
  note block, observer...), the player uses it through a Redstone Input or Output. Rejected on this rule:
  Solar Cell (= daylight sensor).
- Existing engine rules still hold: binary networks, no clock on the network (a power change rewrites every
  node, cost grows with cable length), timed devices keep their own beat and run only while powered,
  tablet is the performance target.

## Build (owner wants these)

### Hardlight Panel (force field)

Built 2026-12-02 (`f17e623`, `0e91cfa`); design, decisions and probe results moved to [DESIGN.md](DESIGN.md) "Hardlight Panel".

### Glow Glass

Glass that lights up when its network is on: walls and ceilings that switch on from one place, the neon
look in building form. Full block, transparent like glass, a consumer like the Lamp.

Open decisions:

- Adjacent Glow Glass conducts (recommended, same as the panel), so glass walls need no cables on them.
- Light when on: 15 like the Lamp, or lower so it reads as glowing glass rather than a lamp.
- Drops itself (like the Redstone Lamp; recommended, it contains Crystal) or only with Silk Touch (glass
  parity).
- One colour first; dye colours and a pane variant later (each costs block permutations: the budget work
  in `f3d3847` applies).

### Starstone Sorter (one-block item filter)

Replaces the vanilla comparator sorter module (filter hopper, comparator, repeater, torch, 41 filler
items) with one block.

**Can it simulate a hopper?** Partly, and that is enough. A custom block cannot be a real container that
hoppers push into: the `minecraft:block_entity` container extension is still experimental
(`bedrock-blocks` reference `remaining-block-properties.md`). But the Script API reads and moves items in
vanilla containers (`BlockInventoryComponent`, `Container.transferItem`, which moves the real stack with
its enchantments and name, so no duplication). So the Sorter does not hold items; it **pulls** them, exactly
the role the filter hopper has in the vanilla design:

```
 hopper -> hopper -> hopper -> (vanilla hopper line, unchanged)
 Sorter    Sorter    Sorter     takes its filter item out of the hopper above
 chest     chest     chest      ...and puts it into the container below
```

- Filter: interact holding an item to set it (item type), interact again to change it. Wins over vanilla:
  sorts unstackable items (tools, books, potions), no filler items, never breaks when the chest is full
  (the item just stays in the line).
- Speed equal to a vanilla hopper (2.5 items/s), so it is not a better hopper, only a smaller filter.
- Armed by power like the timed devices (native tick only in the powered permutation, one shared interval,
  per-tick budget); unpowered sorters cost nothing. Gives Starstone its role.
- Recipe should contain a hopper and a comparator, so it is never cheaper than the vanilla module.

Open decisions:

- Filter by exact item type only, or also groups (any log, any wool)?
- Show the filter: action-bar text on interaction (cheap) or a small hologram (see below)?
- Alternative filter rule with no setup: "send items the container below already contains". Simpler to
  use, but an empty chest takes nothing until primed.
- Pull from any container above (chest, barrel), not only hoppers: then it is also a filtered unloader.

Probe first: does a sorter checking every few ticks catch every item passing through the hopper above
(hopper transfer timing in Bedrock), and the cost of 30 armed sorters on the tablet.

### Elytra Launch Pad (owner, 2026-11-30)

A powered pad that throws whatever stands on it upward: an elytra takeoff without a firework or a tower,
a jump pad, a mob or item launcher. Takeoff only, no boost in flight; fireworks still pay for distance.

Owner decisions 2026-11-30 (simplified; **no complicated scripts**: no tracking of launched players, no
per-tick checks):

- **Launches everybody** on the pad: players, mobs, maybe items (players by `applyKnockback`, other
  entities by impulse).
- **Trigger, one of two (pick at design time):**
  - A. **On activation**: interact with the pad's top face to launch. Nothing runs between clicks.
    Setting: **three heights** (jump pad, high, very high for an elytra), cycled by interacting with a
    side face (the top face launches; the Spike Trap uses the same split between working face and
    setting faces).
  - B. **On the beat**, like the traps: the shared timed-device rules with the same speed and phase
    settings (quick/normal/slow, magenta/yellow) and fixed height. Reuses the existing timed-device code;
    suits automatic mob and item launchers.
  - Settable height goes with A; with B the settings are the frequency.
- **Safe landing by a landing property, not by tracking.** Preferred: a block (the pad and/or a Landing
  Mat to lay around it) that removes fall damage like water or slime, without the bounce. Bedrock has no
  block component that reduces fall damage, so the smallest route is two event handlers and no polling:
  the block's `onEntityFallOn` (`minecraft:entity_fall_on`) marks the entity, and the `entityHurt`
  before-event cancels that entity's fall damage on the same tick. Worst case: the pad is waterloggable
  and players land in water around it.

Open decisions: A or B; block shape (full block or slab-height pad); whether items are launched.

Probe: height reached per strength (vertical knockback may be capped) and the three heights; knockback on
the tablet in multiplayer (server-driven movement can rubber-band); the elytra opens after the launch;
`onEntityFallOn` fires before the fall damage on the same tick (else the landing route needs another
approach); whether landing on a waterlogged pad counts as landing in water.

### Fill Gauge (owner idea and go-ahead, 2026-11-30)

A strip mounted on a container's face that shows how full it is while powered. Chests, barrels, shulker
boxes, hoppers: anything with an inventory. A display, not a redstone copy: it outputs nothing.

- Reading: the comparator formula, sum of (amount / max stack) over all slots, divided by the slot count.
  Script reads it from the container (`BlockInventoryComponent`; an empty container is answered by
  `emptySlotsCount` without reading slots).
- No event fires when a hopper or a player changes a container's contents, so it polls. It only matters
  when someone can see it: a gauge updates only while powered **and** a player is within about 24 blocks,
  every 1-2 s, under a per-tick budget (a double chest is 54 slot reads). A block state write happens
  only when the shown level changes.
- Display: discrete steps in a block state, colour graded green, yellow, orange, red; "full" pulses with an
  animated (flipbook) texture and emits light, which costs no script. Smooth percentages are not possible
  with block states; 8 steps (2 px each on a 16 px strip) look nearly smooth. Any item shows at least
  one step, like a comparator.

Open decisions:

- Step count: 8 or 15 (comparator parity). Each step multiplies the block's permutations (face, level,
  powered, contacts): check against the permutation budget (`f3d3847`).
- Vertical or horizontal strip.
- Later, maybe: a mode that powers the network when the container is full ("chest full" alarm). This
  overlaps the comparator, so check it against the no-copies rule.

Probe: mounting on a chest side (the chest model is inset, and partial-block support is unvalidated;
barrels are full cubes); a double chest reports all 54 slots; polling cost of 20 gauges on the tablet.

### Hologram Pedestal

**Feasible, and it does not need an entity per item.** One custom display entity type with an invisible
body and one held-item bone (`rightItem`, client entity `enable_attachables: true`). The engine renders
whatever item is in its main hand: blocks as small 3D blocks, items flat, the way mobs hold items
(`bedrock-mobs` reference `combat.md`). A bone animation spins it. The item is set through the equippable
component (2.11.0 lists it for all mobs; the class text still says players only) or the `replaceitem`
command. Spawned when powered, removed when off, `minecraft:transient` (the Spike Trap display pattern).

Recommended: a **ghost display**. Interacting with an item shows a picture of its type; the item stays in
the player's hand. Nothing is stored in the pedestal, so nothing can be lost or duplicated. A pedestal
that really holds the item needs the full ItemStack saved somewhere; dynamic properties cannot hold
enchantments or names, and keeping it in the entity means the entity must never be removed.

Honest note: a vanilla glow item frame covers much of this. The pedestal's extra value is floating,
spinning, switchable with power, and showing blocks in 3D.

Owner accepted 2026-11-30: ghost display, real item colours, hologram look from the beam below.

**Look:** the item shows in full colour, because the engine draws the real
item. Tinting the item itself holographic blue is probably not possible: render-controller colour
overlays tint the entity's own geometry, and whether they reach a held item is unverified (probe; do not
count on it). The hologram feel comes from the entity's own geometry instead: a translucent, glowing blue
beam or cone rising from the pedestal to the item, scan-line rings, a flicker, and a slow spin
of the item (no bob: owner 2026-12-03, bobbing reads as a dropped item, holograms do not bob).

Probe: held-item size and orientation for blocks, items and tools; items from other add-ons; enchantment
glint; how bright it renders in the dark; whether an overlay colour tints the held item; cost of 30
pedestals on the tablet.

**Decisions (owner 2026-12-03, Bedrock 1.26.65), before the probe:**

- **Shape:** a short base standing on the floor; the item floats in the upper part of the pedestal's own cell
  (not in the cell above), so it fits under ceilings and on shelves.
- **Power: the Lamp rule.** A floor-mounted flat device that needs the block below (like a Lamp), takes power
  from lanes pointing into it and from a Generator or Conduit end below, and carries it on both ways: touching
  pedestals and cables conduct through it, and pedestals touching two networks join them (Lamp behaviour, not
  the Force Field's one-way groups).
- **Setting the item:** use an item on a powered pedestal to show its type (the item stays in the hand); an
  empty hand clears it; sneak-use places blocks as on a chest. Only while powered. Power off hides the
  hologram but **remembers** the type, which returns with the power.
- **Shown:** the item type only, no glint, name or damage.
- **Motion and settings:** a slow spin on the world clock (one turn about 4 s, checked in the probe), so equal
  settings turn in step anywhere, whenever powered. Use with the **same item** as shown cycles eight settings:
  clockwise phase 0, 90, 180, 270 degrees, then counterclockwise 0, 90, 180, 270. Counterclockwise is the exact
  mirror of clockwise, so two rows can turn against each other. Rejected: a still "face me" mode, sizes,
  speeds (owner 2026-12-03).
- **Setting indicator:** four small lights on the top edge of the base, one lit: its position is the phase
  (the side the item faces at the start of each turn), its colour the direction (magenta clockwise, yellow
  counterclockwise). Dark when unpowered. No colours near Starstone blue, red or green (the traps' rule).
  Rejected: four phase colours (too few safe colours), 0-3 pips (0 reads as unset), a moving light (block
  textures cannot follow the world clock).
- **Block:** light 7 when on, 0 off; mined like the Lamp; immovable by pistons; recipe glass pane over Crystal
  over three smooth stone slabs, one pedestal.

**Probe round 1 (owner in game 2026-12-03, Bedrock 1.26.65; scratch `temp/hologram/`, plan and build there):**

- Works: setting, clearing and cycling an item (the item stays in the hand); lights N-E-S-W magenta then yellow;
  magenta turns clockwise seen from above (`SIGN = 1`); the item faces the lit light when still; power off and on
  restores the item; sneak places blocks; rejoining and flying 300 blocks away and back restore holograms with
  no doubles; breaking by hand or TNT removes the hologram at once. 30 pedestals: the tick meter reads the same
  with the grid on and off (PC; tablet not run).
- First probe load failed: a `float` entity property with an integer default (`0`) is rejected and the engine then
  drops all properties (recorded in `bedrock-mobs` anatomy.md).
- Problems: the item **orbits** the axis instead of turning about its own centre (the hand transform offsets it from
  the `rightItem` bone); items reach into the cell above; sizes are inconsistent (a block fits, a bone is far too big);
  the crossbow lies flat while every other item stands upright; the shield and trident reach below the block; the beam
  planes partly hide the item (translucent planes in front of it).
- Look: "it looks beautiful". Additive beam (`holo_beam 0`) better than alpha blend, still to be tweaked. Ignoring
  lighting or not: no visible difference. `overlay_color` does **not** tint the held item (as expected). The
  enchanted book shows a faint glint (intrinsic, not from enchantments).
- Also confirmed: items with their own use (ender pearl, bucket, bone meal, spawn egg) are not used, they go onto
  the pedestal; holding use with a bow still draws and shoots it (vanilla), a click works. Rows 0 and 1 turn in
  step and as mirrors; a pedestal powered later is in step at once and after rejoining. Test world gametime 15391,
  far below the float precision limit of `q.time_stamp` (2^24 ticks, about 233 h of play): the real build must
  still decide how a very old world keeps a smooth spin.
- **No per-item tables** (owner 2026-12-03): offsets or sizes keyed by item id would break with other add-ons and
  game updates. Any compensation must come from something general (for example the engine's hold styles). An item
  that cannot be classified may sit **a little off-centre, but always inside the pedestal's cell** (owner accepted).
- Rejected: a real dropped item (`minecraft:item`) as the display, although its sizes are the target. Its renderer is
  built in and cannot be borrowed by a custom entity, and the real entity can be picked up (a free copy per pedestal),
  despawns after 5 minutes, is pulled into hoppers, merges with dropped items and bobs and spins on its own clock (no
  settings).
- Owner direction: the item turns about its own axis, stays inside the pedestal's cell, one consistent size (about
  a dropped item's); beam: lower the side planes or keep only the rings (owner undecided: compare in round 2).

**Probe round 2 (owner in game 2026-12-03/04, Bedrock 1.26.65; plan `temp/hologram/plan-round2.md`):**

- Rig `spin > comp > holder > rightItem`: compensation `comp.position = fix x size` outside the per-style rotation, so
  size changes keep the centring. Hold style per item: client `q.equipped_item_is_attachable(0)` (works on our custom
  entity: the class lamp showed red for bow, crossbow, trident, shield), script: block = `BlockTypes.get` and not
  water-breakable, tool = item tags (`minecraft:is_tool`, `is_sword`, ...), else flat. No item id tables.
- Equipping: `EntityEquippableComponent` did not work on the custom display entity; the probe fell back to
  `replaceitem entity @s slot.weapon.mainhand` (Content Log "equip route: command").
- Calibrated with a still measuring rack and screenshots (owner happy with the sizes, variant "A": everything as big as
  the bone):

  | Style | fx | fy | fz | size | rx | ry |
  |---|---|---|---|---|---|---|
  | block | 4.0 | 1.17 | -3.87 | 0.75 | -20 | 135 |
  | flat | -1.25 | -5.5 | 1.3 | 0.45 | -80 | 0 |
  | tool | -0.6 | -5.9 | 2.1 | 0.42 | -80 | 0 |
  | att | 0 | 0 | 0 | 0.35 | -80 | 0 |

  Units: per unit of size, animation frame at setting 0 (+x east, +z north, seen with the red/blue markers).
- Spinning gallery: blocks and stairs good; mace good; shield works (it turns about its handle, not its face:
  accepted as the price of no per-item tables); diamonds slightly off-centre (fine). Still wrong: **lantern, poppy,
  torch** (lie almost horizontal, above the centre, circle: block items drawn as flat sprites, the classification
  misses them); bone, blaze rod, stick and trident circle by about 0.5 px; bow and crossbow circle; spyglass above the
  centre; spear sticks out of the cell.
- Beam: **D** (rings and a glowing disc, no side planes) chosen.
- Manual screenshot calibration is too slow for the owner. Next: an automatic measuring station (script-driven camera,
  screenshots captured and measured on the PC) so the owner only starts it.

### Block of Starstone (owner idea, 2026-11-30) - built, accepted in game 2026-11-30 (Bedrock 1.26.65), commit `4ab4bb1`

Storage block of pure Starstone, the counterpart of the Block of Redstone: 9 Starstone Dust craft one block,
one block crafts back into 9 dust. It stores and decorates.

- **Light 6** (owner): between the ore (3, faint) and the Lamp (15, shines); never a cheaper light than the Lamp.
- **Not a power source** (owner confirmed): a powering block would copy the Generator. It conducts ordinary
  redstone like a gold block.
- Material as the Block of Redstone (`redstone_block` profile, any tool collects it); pistons push and pull it;
  Items tab, where vanilla keeps the Block of Redstone.
- Look (owner pick from variant sheets): powered-energy colours, **lit from inside** (brightest middle), a
  one-texel dark frame, three white sparks (`make_block_art.py` `starstone_block`). Rejected: a darker blue
  with a light vanilla frame (too dark; a light frame breaks the light-inside look), no frame (blocks merge),
  the palest ramp (reads as ice).
- Vibrant Visuals: graded glow on every tone but the dark frame (`pbr_spec.json`). Glow on the bright middle
  only left the mid cyan grey-teal at night, "like lichen" (owner in game).

### In-game manual (owner idea, 2026-11-22 and 2026-11-30)

A guide book item, "like all the cool mods have", that explains what a player cannot discover alone:
power networks, wiring rules (wall placement, inner corners, conduits through walls, bridges for crossings,
redstone adapters) and **recipe unlocks** (a recipe appears when its material is first picked up, so a new
player sees no Starstone recipes until they find Dust). Also in [TODO.md](TODO.md), "Later".

Route: a custom item that opens `@minecraft/server-ui` forms on use (a contents page of buttons, one
`ActionFormData` page per topic with back navigation). Click-driven, nothing runs in the background.
Not researched yet: whether an add-on can hand out a pre-written vanilla book instead; check before
designing.

Open decisions:

- How the player gets it: craft it (book + Starstone Dust, unlocked by picking up Dust, so it appears
  together with the first recipes) or given once on the first Dust pickup (needs a per-player flag).
- Text only, or with pictures: forms can show an icon per button (item and block textures), not
  free-standing diagrams; a wiring diagram would need custom images in the RP.
- Content length: every page goes through the nine-locale catalog, so short pages with the website's
  long guide linked as the deep reference.

## Maybe

### Keycard Reader

A source that turns on when a player interacts holding the matching key item (e.g. a renamed Crystal).
Click-driven, nothing runs in the background. Pairs with the Hardlight Panel as a locked door.

## Later

### Mob Sensor

A source that looks at the cells in front: players, hostile mobs or any mob (vanilla cannot tell these
apart). Can arm Spike Traps only while hostiles are present. Needs a minimum on-time (about 2 s) so a
player at the edge does not flicker the whole network.

### Linked Teleport Pads (owner designs first)

Step on a pad, arrive at the other pad on the same network; the cable to the destination is the price.
Known issue: the destination may be in an unloaded chunk, so pads need a saved position index.

## Not discussed yet (check against the no-redstone-copies rule)

- Lift Pads: jump up, sneak down to the next pad in the column; only players on pads are checked.
- Speed pads (the launch pad moved to Build).
- Item Link: sender on a container, receivers on the same network, a few items per beat, filtered;
  long-distance item transport over the network.
- Fan: pushes mobs and items in front, every few ticks.
- Dyeable Lamps.
- Possibly redstone copies: Siren (note block), Collector (hopper pickup), Relay and Inverter
  (repeater, torch; inverter loops also need a switch rate limit).
