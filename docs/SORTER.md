# Starstone Sorter

One-block item filter (`tel_starstone:sorter`): replaces the hopper, comparator, repeater and torch module of a vanilla
sorter. Script `scripts/sorter.js`, generator `tools/make_sorter.py`, textures `sorter_*` in `tools/make_block_art.py`,
suite `sorter`. Tested offline only; open checks in [TODO.md](TODO.md).

## Rules (owner decisions)

- **Filter**: its own 9-slot container, opened like a chest (`minecraft:block_entity`, native UI). The samples are the filter,
  never storage; empty moves nothing; they drop when the block breaks. Changes count within a second (`armSorter`).
- **Match**: items that stack match when they would stack with a sample (`isStackableWith`, so names and data count). Items
  that never stack match by type, whatever their wear, enchantments, name or
  variant (bed colours and goat horns share one id); potions also by effect and kind.
- **Takes from**: the container above (a hopper there too, wherever it points and even when locked), dropped items in the
  cell above when there is no container (streams), and hoppers beside it that point into it and are not locked.
  Everything else stays where it is.
- **Puts into** the container at the spout only. No container or no room: takes nothing. It never holds an item.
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

Vanilla blocks are an allowlist (`PLAIN`): chests, copper chests, barrels, shulker boxes, hoppers, droppers, dispensers. Others
have slots with their own rules (fuel, ingredients) that `addItem` ignores: a hopper between keeps them. As a source it also
takes the furnaces' result and the brewing stand's bottles. Other add-ons: any block with an inventory. Never a Sorter; never a
shulker box into a shulker box.
Minecarts and boats with chests are not seen.

## Block

- `redstone_conductor: false`: a conducting cube would lock the hoppers around it. `chest_obstruction: never`: the chest under
  the spout opens. Immovable: pistons would part it from its container. Other components as the Generator's.
- Comparators: not decided by us; what the engine reads from a custom container is unknown.
