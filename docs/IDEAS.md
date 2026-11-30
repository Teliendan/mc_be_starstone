# Starstone idea list

Non-trap uses for Starstone networks. Owner triage 2026-11-30 (Bedrock 1.26.65); nothing here is built.
Traps and timed-device rules: [DESIGN.md](DESIGN.md).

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

A glowing translucent field block: **solid when powered, passable when off**. Secret doors, mob-proof
gates, light bridges, vault walls. A pure consumer like the Lamp: a power change swaps the permutation
(collision, look, light); no script runs while it stands still.

Open decisions:

- Adjacent panels conduct to each other, so one cable powers a whole door or wall (recommended).
- Mode setting by interaction, like the Spike Trap settings: "solid when powered" or "open when powered"
  (a gate that opens on a signal without an inverter). Recommended.
- Off state keeps a selection box so the panel can be mined; it then also catches clicks aimed at blocks
  behind it. Accept, or a thinner off-state selection box?
- Pistons: immovable (like the Spike Trap) or movable?
- Look: full-cell field (recommended) or a thin mounted pane.

Probe before building: what happens to a player or mob inside the cell when it turns solid (pushed out or
suffocation); whether arrows, items and water pass the off state; mob pathfinding through an off field.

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

## Maybe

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

Probe: held-item size and orientation for blocks, items and tools; items from other add-ons; enchantment
glint; how bright it renders in the dark; cost of 30 pedestals on the tablet.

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
- Launch and speed pads.
- Item Link: sender on a container, receivers on the same network, a few items per beat, filtered;
  long-distance item transport over the network.
- Fan: pushes mobs and items in front, every few ticks.
- Dyeable Lamps.
- Possibly redstone copies: Siren (note block), Collector (hopper pickup), Relay and Inverter
  (repeater, torch; inverter loops also need a switch rate limit).
