# Starstone Sorter

One-block item filter (`tel_starstone:sorter`): replaces the hopper, comparator, repeater and torch module of a vanilla
sorter. Scripts `scripts/sorter.js` and `scripts/sorterMachines.js` (slots, fuels), generator `tools/make_sorter.py`, textures `sorter_*` in `tools/make_block_art.py`,
suite `sorter`. Filter, catching, machines, extras, boats and carts, contents (bundles, shulker boxes) and vanilla neighbours work [in game]; open checks in [TODO.md](TODO.md).

## Rules (owner decisions)

- **Filter**: its own 9-slot container, opened like a chest (`minecraft:block_entity`, native UI). One item always stays in
  a slot; more than one is goods. Empty moves nothing; the contents drop when the block breaks. Changes count within a second (`armSorter`).
- **Match**: items that stack match when they would stack with a sample (`isStackableWith`, so names and data count). Items
  that never stack match by type, whatever their wear, enchantments, name or
  variant (bed colours and goat horns share one id); potions also by effect and kind. Shulker boxes match by colour, full or empty,
  and move with their contents (owner: sorting by colour is a feature vanilla sorters lack). A full box as a sample stays and drops with its contents.
- **Takes from**: the container block above (a hopper there too, wherever it points and even when locked); without one,
  chest boats, chest and hopper minecarts and dropped items in the cell above (streams); and hoppers beside it that point into it and are not locked.
  Everything else stays where it is.
- **Puts into** the container at the spout only: a block, else a boat or minecart there. What it cannot take (full, missing, refused) tops
  up filter slots that already hold the item, never an empty one, and later leaves by the spout; then nothing more is taken. Non-stacking
  items never wait there. Owner: no returning of extras to the player on closing.
- **Speed**: 10 items a second from containers (2 every 4 ticks, shared by all its sources, side hoppers first); a hopper does
  2.5. Dropped stacks are taken whole, up to 4 a beat.
- **Power**: works only while its network is on; starts up to a second after power-on, so short pulses may move nothing. Consumer with **one inlet**, never passes power on (a junction would be too
  strong): kind `machine`, as the traps.
- **Recipe**: needs quartz and a hopper ("no sorters without quartz"); the Crystals stand for the comparator's torches.

## Placement

Like a hopper, from two native traits (`sorterFaces` in `constants.js`, mirrored by `orientations()` in the generator):

| Clicked face (`block_face`) | Spout | Inlet |
|---|---|---|
| a side | at the clicked block | opposite the spout |
| top or bottom | down | the side away from the player (`cardinal_direction` = the way they looked) |

`block_face` is the clicked face, **not a mount**: `mountFaceOf` returns undefined for the Sorter, or breaking the clicked
block would drop it. Chevrons on the sides point at the spout; the inlet is the Conduit's round port.

## Why a script moves the items

Vanilla hoppers neither insert into nor extract from a custom container (documented for earlier formats, untested on 26.70),
so nothing steals the samples and every move is ours. Native `minecraft:tick` (20 ticks) exists only in the powered permutation:
it registers the Sorter and re-reads filter and side hoppers. One shared interval runs only while a Sorter is registered,
each Sorter on one tick in four by position.

- **No loss, no doubles**: a non-stacking item moves with `transferItem` (the real stack, box contents included) into a free
  slot; a stacking one by `addItem` of a copy, then the source loses exactly what fitted. A dropped stack goes in by
  `addItem` of its script copy, then the drop is removed.
- A large container is read 9 slots a beat with a cursor that waits on a hit.

## Targets and sources

Plain vanilla blocks are an allowlist (`PLAIN`): chests, copper chests, barrels, shulker boxes, hoppers, droppers, dispensers.
Other add-ons: any block with an inventory. Never a Sorter; never a shulker box, full or empty, into a shulker box [in game].

- **Furnaces and brewing stands** by the vanilla hopper's rules, slot by slot (`sorterMachines.js`; fuel from the side works [in game]): from above any item into
  the furnace's ingredient slot, only reagents into the stand's; from the side only fuel, or blaze powder and filled bottles.
  Out of them: the result, the bucket left in the fuel slot, the bottles. Scripts do not see
  `minecraft:fuel` [in game], so vanilla fuels and reagents are our lists. Other add-ons' items burn by vanilla tag (`FUEL_TAGS`:
  `wood`, burnable logs, planks, wooden slabs, coals); no tag of our own (owner). Their other fuels (boats, bows) need a hopper.
- **Boats and minecarts**: one search wider than the cell, then our own hitbox test, because how the engine's `volume` treats
  hitboxes is not documented. A boat can reach both the cell above and the spout's cell: never moved into itself.
- **Crafter**: target only. It has no inventory component [in game]; `minecraft:recipe_processing` gives its slots and
  `getInputSlotEnabled` (works [in game]). `fillCrafter` copies the hopper: first empty slot in reading order, then the smallest
  stack of the item, never a switched-off slot. No fill rule of our own (owner: it would confuse players).

## Block

- `redstone_conductor: false`: a conducting cube would lock the hoppers around it. `chest_obstruction: never`: the chest under
  the spout opens. Immovable: pistons would part it from its container. Other components as the Generator's.
- Comparators: not decided by us; what the engine reads from a custom container is unknown.
