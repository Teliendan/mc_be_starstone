# Starstone idea list

Non-trap uses for Starstone networks, owner-triaged. Nothing listed here is built; built devices are in
[DESIGN.md](DESIGN.md), [TRAPS.md](TRAPS.md), [FORCE-FIELD.md](FORCE-FIELD.md) and [HOLOGRAM.md](HOLOGRAM.md).

## Ground rules (owner)

- **No item generators.** Devices move, sort, show or switch things; they never create items or durability.
- **No copies of vanilla redstone components.** If a vanilla block already does it (daylight sensor,
  note block, observer...), the player uses it through a Redstone Input or Output. Rejected on this rule:
  Solar Cell (= daylight sensor).
- Existing engine rules still hold: binary networks, no clock on the network (a power change rewrites every
  node, cost grows with cable length), timed devices keep their own beat and run only while powered,
  tablet is the performance target.

## Build (owner wants these)

### Glow Glass

Glass that lights up when its network is on: walls and ceilings that switch on from one place, the neon
look in building form. Full block, transparent like glass, a consumer like the Lamp.

Open decisions:

- Adjacent Glow Glass conducts (recommended, same as the panel), so glass walls need no cables on them.
- Light when on: 15 like the Lamp, or lower so it reads as glowing glass rather than a lamp.
- Drops itself (like the Redstone Lamp; recommended, it contains Crystal) or only with Silk Touch (glass
  parity).
- One colour first; dye colours and a pane variant later (each costs block permutations: see the budget in
  [NEON-LETTERS.md](NEON-LETTERS.md)).

### Fill Gauge (owner idea and go-ahead)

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
  powered, contacts): check against the permutation budget ([NEON-LETTERS.md](NEON-LETTERS.md)).
- Vertical or horizontal strip.
- Later, maybe: a mode that powers the network when the container is full ("chest full" alarm). This
  overlaps the comparator, so check it against the no-copies rule.

Probe: mounting on a chest side (the chest model is inset, and partial-block support is unvalidated;
barrels are full cubes); a double chest reports all 54 slots; polling cost of 20 gauges on the tablet.

## Maybe

### Keycard Reader

A source that turns on when a player interacts holding the matching key item (e.g. a renamed Crystal).
Click-driven, nothing runs in the background. Pairs with the Force Field as a locked door.

## Later

### Mob Sensor

A source that looks at the cells in front: players, hostile mobs or any mob (vanilla cannot tell these
apart). Can arm Spike Traps only while hostiles are present. Needs a minimum on-time (about 2 s) so a
player at the edge does not flicker the whole network.

### Linked Teleport Pads (owner designs first)

Step on a pad, arrive at the other pad on the same network; the cable to the destination is the price.
Known issue: the destination may be in an unloaded chunk, so pads need a saved position index.
Look to try: the tall rising sparks built for the Landing Pad (owner: beautiful, wrong role): commit 89fd888, `landing_sparks()` in
`make_block_art.py` and `SPARK_POSTS` in `make_launch_pads.py`.

## Not discussed yet (check against the no-redstone-copies rule)

- Lift Pads: jump up, sneak down to the next pad in the column; only players on pads are checked.
- Speed pads.
- Item Link: sender on a container, receivers on the same network, a few items per beat, filtered;
  long-distance item transport over the network.
- Fan: pushes mobs and items in front, every few ticks.
- Dyeable Lamps.
- Possibly redstone copies: Siren (note block), Collector (hopper pickup), Relay and Inverter
  (repeater, torch; inverter loops also need a switch rate limit).
