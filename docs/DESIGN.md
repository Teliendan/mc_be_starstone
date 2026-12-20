# Starstone design

The product design: goals, naming, architecture and the basic blocks. Decisions are the owner's unless marked otherwise.
Other topics: [TRAPS](TRAPS.md), [FORCE-FIELD](FORCE-FIELD.md), [HOLOGRAM](HOLOGRAM.md); index in [README](README.md).

## Goal

A separate electrical network that takes over the wiring role of redstone, with a cyberpunk neon look:

- Wall-, floor- and ceiling-mountable glowing cables with automatic connections and junction geometry.
- **Electricity is binary.** A network is on when any of its sources is on: no 0-15 strength, no attenuation. Deliberately
  simpler than redstone.
- Explicit two-way adapters to vanilla redstone: redstone above 0 turns the network on; the network drives redstone 15
  when on and 0 when off. Vanilla redstone is never modified or reimplemented.

## Naming rule

- "Starstone" stays only where the bare name would be generic or vanilla-like: the materials (Ore, Dust, Crystal,
  Compressed Starstone Dust, Block of Starstone), the Lamp, Redstone Input/Output, and the network parts Cable, Conduit,
  Conduit Elbow, Bridge, Inner Corner, Generator.
- A device with a distinctive name drops the prefix: Hologram Pedestal, Force Field, Spike Trap, Flame Jet. Test for a
  new device: would its bare name read as vanilla or generic? If not, no prefix.
- Block, item and file IDs keep their names (the Force Field is `hardlight_panel`); a display name changes only in
  `localization/catalog.json`, in all nine locales.
- Neon letters are flat consumers in an optional pack ([NEON-LETTERS.md](NEON-LETTERS.md)).

## Architecture decisions

1. **Cables are blocks, never entities.** Thin custom geometry on a support face; the shape (endpoint, straight, corner,
   T, cross, vertical, outside and inside edges) comes from neighbouring cables.
2. **World blocks are authoritative.** Runtime graph data is a reconstructable cache; saved metadata (chunk segments,
   placement hints) may lag until a changed chunk is observed.
3. **Topology and power state are separate.** Topology changes only when blocks change; a power change never rebuilds it.
4. **An unloaded chunk is an unresolved continuation, not a broken circuit.** Each chunk keeps a segment with boundary
   ports; reciprocal ports join logical networks through saved metadata ([CHUNK-SEGMENTS.md](CHUNK-SEGMENTS.md)). Power
   writes skipped for an unloaded chunk are remembered per chunk (latest state wins) and re-applied about 0.5 s after it
   returns (`catchUpPending`, every 10 ticks, only that chunk's nodes); the 100-tick chunk poll is the fallback. No ticking
   areas, no forced chunk loading for electricity.
5. **Event-driven with a bounded safety net.** Placement and removal update topology locally and merge or split networks.
   Commands, explosions, structures and pistons have no universal callback: bounded periodic validation catches them
   ([SUPPORT-MOTION.md](SUPPORT-MOTION.md), [PERFORMANCE.md](PERFORMANCE.md)). Nothing scans all cables every tick.
   - A placement walks only the new nodes and merges the cached records it touches (`extendFromPlacement`); it falls back
     to the full walk for an owned seed, an incomplete owner or a vanished owner.
   - Repair of stale records (a block removed by a command without an event) therefore comes only from periodic
     validation (6 positions per 100 ticks) and `rebuild_nearby`. A removal still re-walks (`removeAndSplitNetwork`).
6. **Do not fight the vanilla redstone engine**: adapters only.
7. **One-way links**: Force Field groups are separate records fed by feeder lanes; a feed contact is never an edge.
   Power enters a panel group and never leaves; two networks feeding one wall stay separate ([FORCE-FIELD.md](FORCE-FIELD.md)).

## Blocks and basic operation

Electrical blocks: cable, bridge (two isolated lanes), conduit, conduit elbow, generator, lamp, redstone input and output,
Force Field, Hologram Pedestal, Spike Trap, Flame Jet, Sorter ([SORTER.md](SORTER.md)), Launch Pad and Landing Pad ([LAUNCH-PAD.md](LAUNCH-PAD.md)), plus the Inner Corner item. Survival materials: Ore, Dust,
Compressed Dust, Crystal ([SURVIVAL.md](SURVIVAL.md)). `/give @s tel_starstone:cable_item` gives a cable.

- **Lighting**: ore always 3. Active cables, conduits, generators and adapters 1, inactive 0. A bridge emits 1 when either
  lane is powered (lane textures stay independent). Powered lamp 15. Block of Starstone 6.
- **Mounting**: cables, bridges, lamps and adapters mount on all six support faces. Cables expose joined tangent arms; a
  bridge has two independent lanes and tangent contacts only. Every one-face device also wraps around the outside edges of
  its support cube, so a lamp on top of a block meets a cable on its side. The Inner Corner (crafted from two Cables)
  fills an empty inside-corner cell and joins both runs ([INNER-CORNER.md](INNER-CORNER.md)). [in game]
- **Conduit**: placed like a piston: the native `minecraft:placement_direction` trait stores `minecraft:facing_direction`;
  the axis is that direction's axis (`conduitAxisOf`). No `tel_starstone:axis` state, no placement script. It conducts only
  between its two opposite ends; a device mounted on an end, or any arm beside an end pointing into it, connects there;
  its sides never connect. A matching conduit or full generator supplies a back contact. Break and replace to change the
  axis. [in game]
  - Compatibility: 0.5.0 conduits (which had an axis state) load with the default facing.
- **Conduit Elbow**: an L-shaped Conduit for corners (power under a floor rising into the floor's last tile and leaving
  forward into a Force Field; two Elbows make a Z). [in game]
  - Ports on two perpendicular faces (`tel_starstone:bend`, 12 values `<a>_<b>`). Otherwise a Conduit: kind `conduit`, one
    main lane with two world ports (`conduitElbowDescriptor`), back contact for a device on either port face
    (`conduitPortFaces` in `constants.js`), sides never connect, moves with pistons, same material, light, drops.
  - No rotate tool (break and place again). Recipe: the Conduit's with top Dust and right Copper Ingot swapped; makes 2.
  - **Placement**: one port goes into the clicked block; the other turns toward the edge of the clicked face nearest the
    click (the face's diagonals split it into four zones). Dead centre or an unmatched click: the side of the attached
    axis the player's eyes are on. Rejected: "toward the player" (piston) and "the way the player looks" (stairs): each
    gets one half of a Z wrong from the floor; the click point does not depend on where the player stands.
  - The placement uses the hint's own server view ray (`aimedZone`) when it hits the face placed against, so the Elbow
    turns where the dots point (the client click point and the server ray can land in different zones at a shallow angle).
    Fallback (e.g. a touch tap off the screen centre): the click point recorded by `playerInteractWithBlock`, if it was on
    the block placed against in the same or previous tick (`beforeOnPlayerPlace` has no click point). Touch: untested.
  - **Placement hint**: while a player holds the Elbow, every 2 ticks a line of 7 cyan dots (`tel_starstone:elbow_hint`, 0.2 s,
    `Player.spawnParticle`, seen only by that player) marks the edge it would turn to; none on dead centre or when the cell
    in front is not air or liquid. Vibrant Visuals emissive 64/255 at 80 % opacity (full emissive was far too bright).
- **Generator**: starts enabled; interaction toggles it with a generated breaker clunk and hum (`tel_starstone.generator.on`
  rising / `.off` falling; `tools/make_generator_sounds.py`; owner picked one of three variants by ear). Redstone switching
  is silent. Any active source powers its whole connected component. It also wraps every outside edge of its cube like a
  lamp in its cell; two diagonal generators do not join (`outer-corner` suite).
  - **Redstone toggles it like a copper bulb**: native `redstone_consumer` (`propagates_power: true`) and
    `onRedstoneUpdate`; each rising edge (0 to any power) flips `tel_starstone:enabled`; holding or losing power does nothing.
    The last seen power is the state `tel_starstone:redstone_powered`, so it survives reloads and pistons. Placement adopts
    the power it finds (`getRedstonePower()` in `onPlace`) instead of flipping; a piston push into power does not flip it.
    A redstone flip clears the generator's kill credit (redstone carries no player). [in game]
- **Support and motion**: removing a support drops a surface device once and repairs the network. Generator, conduit and
  ore move with pistons; mounted devices pop when pushed or when a selected original support moves, even if a valid block
  replaces it. Explosions are reconciled in one deduplicated, yielded batch. [in game, before the 1.26.70 redesign]
  Partial-block support classification is untested ([SUPPORT-MOTION.md](SUPPORT-MOTION.md)).
- **Diagnostics**: `/scriptevent tel_starstone:diagnose` (counts, bounded work, retries, property bytes, panels, pedestals, the looked-at block), `diagnose chunk <x> <z> <y>` (chunk availability without reading a block),
  `rebuild_nearby`. Normal play sends no chat and logs nothing; player-facing text is localized.

## Block of Starstone

Storage block, counterpart of the Block of Redstone: 9 Dust craft one block, one block crafts back to 9. [in game]

- **Light 6**: between the ore (3) and the Lamp (15); never a cheaper light than the Lamp.
- **Not a power source**: a powering block would copy the Generator. It conducts ordinary redstone like a gold block.
- Material as the Block of Redstone (`redstone_block` profile, any tool collects it); pistons push and pull it; Items tab.
- Look: powered-energy colours, lit from inside (brightest middle), a one-texel dark frame, three white sparks
  (`make_block_art.py` `starstone_block`). Rejected: a darker blue with a light vanilla frame (too dark; a light frame breaks
  the lit-inside look), no frame (blocks merge), the palest ramp (reads as ice).
- Vibrant Visuals: graded glow on every tone but the frame (`pbr_spec.json`). Glow only on the bright middle left the mid
  cyan grey-teal at night, "like lichen".

## Creative inventory

Items tab, three own groups (`starstone_bp/item_catalog/crafting_item_catalog.json`, catalog order = display order):

Each group is ordered by use (owner); a new item joins its kind, and `tests/packContract.test.mjs` pins the order.

- **Starstone Network** (icon Generator): source (Generator), surface lines (Cable, Inner Corner, Bridge), through blocks
  (Conduit, Conduit Elbow), redstone (Input, Output). Adapters count as wiring, not devices.
- **Starstone Devices** (icon Lamp): light and display (Lamp, Hologram Pedestal), utility (Sorter, Launch Pad, Landing Pad), barrier and defence (Force
  Field, Spike Trap, Flame Jet).
- **Starstone Materials** (icon Crystal): the crafting route (Dust, Compressed Dust, Crystal), Block of Starstone (loose storage
  blocks in Construction are missed by players). The Field Manual is loose in the tab ([MANUAL.md](MANUAL.md)).
- Ore stays in Nature > Ores (vanilla parity). Neon Letters keep their own group in the letters pack; it shows after the
  three. `tests/packContract.test.mjs` keeps definitions and catalog equal.

## Crystal route

- Four Dust + one copper ingot make one Compressed Dust at a crafting table; Compressed Dust + ordinary fuel make one Crystal
  in a vanilla furnace. The precursor is a separate item because the furnace recipe accepts one input item ID, not a count
  of four. Hoppers keep vanilla furnace behaviour; a Crafter can automate the precursor. No amethyst or slime. Recipes:
  [SURVIVAL.md](SURVIVAL.md).
- **Later option, Crystal Kiln** (no work scheduled): four Dust + fuel into one Crystal in one machine (input above, fuel
  side, output below, saved progress, hopper transfer). Blocker: the custom `minecraft:block_entity` container (stable since
  26.70, used by the [Sorter](SORTER.md)) has no furnace UI, and vanilla hoppers do not reach it.

## Ore parity

Generation mirrors the bundled vanilla Redstone Ore rules (parity with the versioned reference configuration, not a
measured guarantee of equal counts; existing chunks are not regenerated). Settings and tuning: [SURVIVAL.md](SURVIVAL.md).
