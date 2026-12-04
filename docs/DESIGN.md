# Starstone design

The product design, kept to decisions that are still true. Implementation details live in
[CHUNK-SEGMENTS.md](CHUNK-SEGMENTS.md), [ADAPTER-API.md](ADAPTER-API.md),
[INNER-CORNER.md](INNER-CORNER.md), [GRAPHICS.md](GRAPHICS.md) and
[VANILLA_PARITY.md](VANILLA_PARITY.md). The original research proposal and the crystal-refining
proposal are retired: git `1492493` holds `docs/PROPOSAL.md` and `docs/CRYSTAL-REFINING-PROPOSAL.md`
(the proposal's API research list and its MVP order, all built since, are only there).

## Goal

A separate electrical network that replaces the wiring role of redstone, with a cyberpunk
neon look:

- Wall-, floor- and ceiling-mountable glowing cables with automatic connections and junction
  geometry.
- **Electricity is binary.** A network is powered when any of its sources is on; there is no
  0-15 strength and no attenuation. This is deliberately simpler than redstone.
- Explicit two-way adapters to vanilla redstone: redstone above 0 turns the network on;
  the network drives redstone 0 when off and 15 when on. Vanilla redstone itself is not
  modified or reimplemented.

The system's name is Starstone (ore, dust, crystal).

### Naming rule (owner, 2026-12-04)

"Starstone" stays only where the name alone would be generic or vanilla-like: the materials (Ore, Dust, Crystal, Compressed
Starstone Dust, Block of Starstone), the Lamp, Redstone Input/Output, and the network parts Cable, Conduit, Conduit Elbow,
Bridge, Inner Corner and Generator. A device with a distinctive name of its own drops the prefix: Hologram Pedestal, Force
Field, Spike Trap, Flame Jet. A future device follows the same test: would its bare name read as vanilla or generic? If
not, no prefix. Block, item and file IDs keep their names; the catalog (`localization/catalog.json`) is the one place a
display name changes, in all nine locales.

Neon letters (A-Z, 0-9, `: ! ? + - . ' @`) are flat consumers like the Lamp, in an optional pack so worlds
without them pay none of their block permutations: [NEON-LETTERS.md](NEON-LETTERS.md).

## Architecture decisions

1. **Cables are blocks, never entities.** A cable is a thin custom geometry on a support
   face; connection shape comes from neighbouring cables (endpoint, straight, corner, T,
   cross, vertical, outside and inside edges).
2. **World blocks are authoritative.** Runtime graph data is a reconstructable cache, and
   saved metadata (chunk segments, placement hints) may lag until a changed chunk is observed.
3. **Topology and power state are separate.** Topology changes only when blocks change;
   a power change never rebuilds topology.
4. **Unloaded chunks are an unresolved continuation, not a broken circuit.** Each chunk keeps a
   segment with boundary ports; reciprocal ports join logical networks through saved metadata,
   and a returning chunk receives the network's current state: power writes skipped because a
   chunk was unloaded are remembered per chunk (latest state wins) and re-applied about 0.5 s
   after it returns (`catchUpPending`, every 10 ticks, only that chunk's nodes; 2026-11-17, owner
   M50). The 100-tick chunk poll stays as the fallback. No ticking areas, no forced
   chunk loading just for electricity.
5. **Event-driven, with a bounded safety net.** Placement and removal update topology locally
   and merge or split networks. Commands, explosions, structures and pistons, which have no
   universal callback, are caught by bounded periodic validation (see README and
   SUPPORT-MOTION.md). Nothing scans every cable every tick.
   A placement walks only the new nodes and merges the cached network records it touches
   (`extendFromPlacement`, SS-07, 2026-11-12); it falls back to the full walk for an owned
   seed, an incomplete owner or a vanished owner. The old full re-walk on every placement
   also repaired stale runtime records (a block removed by a command without an event);
   that repair now comes only from periodic validation (6 positions per 100 ticks) and
   `rebuild_nearby`. Removal still re-walks (`removeAndSplitNetwork`).
6. **Do not fight the vanilla redstone engine**: adapters only.
7. **One-way links: panel groups are separate records fed by feeder lanes; a feed contact is never an edge.** Power
   enters a Hardlight Panel group and never leaves it; two networks feeding one wall stay separate
   ([Hardlight Panel](#hardlight-panel-accepted-2026-12-03-bedrock-12665)).

## Blocks and basic operation

Electrical blocks: cable, isolated bridge, conduit, generator, lamp, redstone input and
output, the Hardlight Panel (a one-way consumer field, below), plus the Inner Corner item. Survival content: Ore, Dust, Compressed Dust, Crystal
([SURVIVAL.md](SURVIVAL.md)). Give a cable with `/give @s starstone:cable_item`; other
blocks and items use their normal IDs (`starstone:generator`, `starstone:dust`).

- **Lighting**: ore always emits level 3. Active cables, conduits, generators and adapters
  emit 1, inactive ones 0. A bridge emits 1 when either lane is powered while its lane
  textures stay independent. Powered lamps emit 15. Art readability accepted in game
  (2026-09-29).
- **Mounting**: cables, bridges, lamps and adapters mount on all six support faces. Cables
  expose joined tangent arms; a bridge keeps two independent lanes and has tangent contacts
  only. Every one-face device also wraps around the outside edges of its support cube, so a
  lamp on top of a block meets a cable on its side. An Inner Corner (crafted from two
  Cables) fills an empty inside-corner cell with two perpendicular support faces and joins
  both runs.
- **Conduit**: placed like a piston (owner 2026-11-30): the native `minecraft:placement_direction` trait stores
  `minecraft:facing_direction` and the axis X/Y/Z is that direction's axis (`conduitAxisOf`; no `starstone:axis`
  state and no placement script, so released 0.5.0 conduits load with the default facing; accepted in game
  2026-11-30, commit dc41da5); it conducts only between its
  opposite ends. A device mounted on an end, or any arm beside an end pointing into it,
  connects there; its sides never connect. Break and replace it to change the axis. A matching
  conduit or full generator supplies a back contact.
- **Conduit Elbow** (owner request 2026-12-03, built the same day on Bedrock 1.26.65, accepted in game 2026-12-03 at `29b4756`): an L-shaped
  Conduit for corners, e.g. power under a floor rising into the floor's last tile and leaving forward into a Force Field
  (two Elbows make a Z). Its two ports sit on two perpendicular faces (`starstone:bend`, 12 values `<a>_<b>`); otherwise it
  is a Conduit: kind `conduit`, one main lane with two world ports (`conduitElbowDescriptor`), a back contact for a device
  on either port face (`conduitPortFaces` in `constants.js` serves both conduits), sides never connect, moves with
  pistons, same material, light and drop rules. No rotate tool: break and place it again (owner 2026-12-03).
  - **Placement** (owner pick 2026-12-03): one port goes into the clicked block; the other turns toward the edge of the
    clicked face nearest the click (the face's two diagonals split it into four zones). A dead-centre or unmatched click
    falls back to the side of the attached axis the player's eyes are on. Rejected: "toward the player" (vanilla piston
    precedent; owner's first idea) and "the way the player looks" (stairs): each gets one half of the Z wrong from the
    floor, while the click point does not depend on where the player stands. Only the top/bottom half of a face has a
    vanilla precedent (slabs, stairs, trapdoors); left/right is new, hence the hint. The placement follows the hint's own
    server view ray (`aimedZone`) when it hits the face placed against, so the Elbow turns where the dots point. Reason
    (owner in game 2026-12-03, at `a7dca7b`): at a shallow angle the client's click point and the server ray land in
    different zones, the dots showed the near edge and the Elbow turned the far way. Fallback, e.g. a touch tap away
    from the screen centre: the click point, which `playerInteractWithBlock` records (`beforeOnPlayerPlace` has the face
    but not the point) and the placement uses when it was on the block placed against, in the same or the previous tick.
  - **Placement hint** (owner request 2026-12-03: from an angle it is hard to tell, as with stairs): while a player holds
    the Elbow, every 2 ticks a line of 7 cyan dots (`starstone:elbow_hint`, lifetime 0.2 s, `Player.spawnParticle`, seen
    only by that player) marks the edge of the aimed-at face it would turn to; none on dead centre or when the cell in
    front is not air or liquid. It follows the view ray (7 blocks). Vibrant Visuals emissive 64 of 255 and 80 % opacity
    (full emissive was far too bright, owner 2026-12-03). With touch controls without a crosshair a tap off the screen
    centre falls back to the tap point (unverified).
  - **Art and pack** (`tools/make_conduit_elbow.py`, listed in `tools/generators.json`): the Conduit's cube and
    textures. The two ports show the Conduit end; the face behind a port has its vents along the other port's axis (the
    power turning past it); the two flank faces follow the vertical port, or run north-south on a flat Elbow. Recipe:
    the Conduit's with the top Dust and the right Copper Ingot swapped, makes 2 (owner 2026-12-03).
- **Generator**: starts enabled, interaction toggles it. Redstone toggles it like a copper bulb
  (owner request 2026-11-30): native `redstone_consumer` (`propagates_power: true`, matching its
  conductor casing) and `onRedstoneUpdate`; each rising edge (0 -> any power) flips `starstone:enabled`,
  holding or losing power does nothing. The last seen power is the block state
  `starstone:redstone_powered`, so it survives reloads and pistons and repeats are no edge. Placement
  adopts the power it finds (`getRedstonePower()` in `onPlace`) instead of flipping, so a placed
  generator stays enabled; a piston push into power does not flip it either (owner in game 2026-11-30). A redstone flip clears that generator's kill credit (redstone carries no
  player). Any active source powers its whole
  connected component. Besides its six faces it wraps every outside edge of its cube to a
  one-face device or inner-corner face, exactly as a lamp in its cell would (a generator on a
  block meets a cable on that block's side); two diagonal generators do not join (owner report
  2026-11-24, `outer-corner` suite).
- **Support and motion**: removing a support drops the surface device once and repairs the
  network. Generator, conduit and ore move with pistons; mounted devices pop when pushed or
  when a selected original support moves, even if a valid block replaces it
  ([SUPPORT-MOTION.md](SUPPORT-MOTION.md); accepted in game 2026-09-29). Explosions are
  reconciled in one deduplicated, yielded batch; command edits are caught by the bounded
  validation. Partial-block support classification still needs in-game validation.
- **Diagnostics**: `/scriptevent starstone:diagnose` (counts, bounded work, retries, dynamic
  property bytes, the looked-at block), `diagnose chunk <x> <z> <y>` (chunk availability
  without reading a block), `rebuild_nearby`, `debug on|off` (persisted). Normal play sends
  no unsolicited chat; player-facing text uses resource-pack localization; startup logs one
  informational line.

## Timed devices and the Spike Trap (owner decisions 2026-11-29)

Built 2026-11-29 (Bedrock 1.26.65): `scripts/timedDevices.js` (beat, strike, display entity, trap
component), `damageStep.js`, `killCredit.js`; pack content from `tools/make_timed_devices.py` (was
`make_spike_trap.py` until the Flame Jet, 2026-11-30) and
`tools/make_block_art.py`, spike positions in `tools/spike_layout.json`; tests `tests/spikeTrap.test.mjs`
(suite `spike-trap`). Owner accepted the block in game on 2026-11-29 (Bedrock 1.26.65; TEST-WORLD.md owner
results); final commits `ab8724f`..`ba5d502`.

### Rules for every timed device (spikes first; more trap types planned)

- **Power arms, the device keeps its own rhythm.** There is no clock block and no periodic
  signal on the network: a network power change rewrites every node's visual state and light,
  so a clocked network would cost writes in proportion to cable length on every beat. A network
  stays steady (on = armed, off = stopped). A redstone clock into a Redstone Input remains the
  player's own, rarer route to a pulsed network.
- **One shared beat.** A device strikes when `world tick % period` equals its phase offset, not
  relative to when it was powered, so equal settings stay in sync across networks, reloads and
  power-on times. Settings are block states, cycled by interacting with any face except the
  working face (no menu; the spike face does nothing, owner 2026-11-29); one cycle of six:
  quick-magenta -> normal-magenta -> slow-magenta -> quick-yellow -> normal-yellow -> slow-yellow.
  Quick 20 ticks, normal 40, slow 80 (`PERIODS`). Magenta strikes at offset 0, yellow at
  half the period, so the two phases alternate.
- **No script and no entity while unpowered.** A native looping `minecraft:tick` (20 ticks) only in
  the armed permutation keeps an armed device registered (the Lothlorien button pattern); one shared
  1-tick script interval fires the strikes on the beat and runs only while at least one device is
  registered. A trap that is gone, unpowered or unloaded at its own strike is dropped and its display
  removed. The armed permutation lists both custom components (`starstone:spike_trap` for placement and
  interaction, `starstone:spike_trap_armed` for `onTick`, next to its `minecraft:tick`): a permutation's
  custom components replace the base list, and with only the tick component the settings could not be
  changed while powered (owner, 2026-11-29). The native tick alone cannot align to the world beat (it counts from arming). The beat
  uses `system.currentTick`: all traps share it, so their relative timing holds.
- **One damage step for all devices.** A device never damages directly; it reports
  (entity, amount, attacker). After the beat's hits are collected each entity receives one combined
  hit (summed; 4 damage per Spike Trap and strike, owner 2026-11-29: one trap kills a zombie in about
  six strikes, a six-trap chamber in one), so every trap type combines with
  every other on the same tick. A credited hit uses cause `entityAttack`; an uncredited one `contact`.
  Non-damage effects (fire, slowness) are applied separately. Reason: the hurt cooldown
  (about 10 ticks) would otherwise drop all but one same-tick hit; magenta and yellow hits stay
  separate hits, and both land 10 ticks apart at quick (owner in game, 2026-11-29).
- **Kill credit, the trident way.** Every hit names the credited player as attacker
  (`applyDamage(..., { damagingEntity })`), so XP, player-kill drops, looting (from that
  player's held weapon, engine-defined) and retaliation work as for a thrown trident; other
  players are hit under the PvP rules. The credited player caught in their own network's trap
  is hit with no attacker (as the grenade treats its thrower). The credited player is whoever
  last switched on a generator that is still on in that network (placing one counts, it starts
  enabled), and must be online. A network powered only through a Redstone Input credits nobody:
  drops, no XP. This gives the generator its own role.

### Spike Trap

- Full block; the working face points at the placing player, like a piston (owner decision 2026-11-30, shared
  with the Flame Jet). Native route: the `minecraft:placement_direction` trait stores `minecraft:facing_direction`,
  the way the player looked; the working face is its opposite (`frontFaceOf` in constants.js; the permutations
  draw the face texture on that side). No script placement hook, so the first frame is already right. Owner game
  check 2026-11-30 (1.26.65): a piston, this trait and a script rule (player position and look, removed once
  the trait was chosen) all ended the same; a comparison build that copied the trait's value in `onPlace` flickered, so nothing may
  correct the face after placement. The earlier clicked-face (`block_face`) state is gone: traps placed before
  this change load with the default facing (unreleased, so only test worlds). Accepted in game 2026-11-30
  (commits f925ccf native facing, 3e089fa no support).
  It stands on its own: the clicked block is no support, and breaking it leaves the trap (owner 2026-11-30;
  `describePistonBlock` skips `MACHINE_IDS`, regression in `piston.test.mjs`).
  Network kind `machine`: a full-cube consumer powered **only through its back** (the face opposite the
  working face), which behaves exactly like a Conduit end (owner decision 2026-11-30, Bedrock 1.26.65): a
  device mounted on the back, a cable arm beside the back pointing into it, or a Conduit or Generator behind
  it. One port (`machineDescriptor`), no edge wraps (`wrapFaces` is empty), so a trap is a terminal and never
  carries power between neighbours. Reasons: the back art is the Conduit's port and promises the inlet;
  five live faces merged neighbouring networks by accident and made the trap a cheaper junction than the
  Conduit; a trap set into a wall is fed by a Conduit through the wall. Earlier (2026-11-29 to 11-30) it had
  contacts on the five non-working faces and wrapped every edge. A Generator touching the back still wraps
  the trap's edges as it wraps any block (generator rule), so test fixtures feed traps through a Conduit.
  Saved test-world topology: `/scriptevent starstone:rebuild_nearby` or re-place the trap.
  Accepted in game 2026-11-30 (1.26.65): back feed, floor cable into the back, Conduit through a wall, sides
  and top stay dark, notches glow armed (commit `9b9e007`).
- Immovable by pistons (owner-visible decision 2026-11-29): the display entity and the working face
  would part company. Mining, blast resistance, sound and drops are the Generator's.
- **Reach:** the spikes extend into the front cell when it is air, water, or a block that
  `canBeDestroyedByLiquidSpread(water)`, or that water can flow into (`!isLiquidBlocking(water)`)
  without holding it (`!canContainLiquid(water)`). No block list, so other add-ons' plants work
  (Lothlorien flowers popped in the probe). Such blocks pop with their drops
  (`setblock <x y z> air destroy`), so a trap can harvest crops. `canBeDestroyedByLiquidSpread`
  alone is false for flowers (probe v1, 2026-11-29). Any other block stops the spikes: no animation, no damage. Water flows
  through the front cell freely (nothing is placed there).
- **Hit:** on the strike tick, mobs and players inside the front cell are reported to the damage
  step. Several traps may face one cell (U-shape) without interfering.
- **Animation:** one display entity per armed trap carries the spike model and plays a multi-stage
  out/hold/back animation per strike (`playAnimation`, one message per strike), with sound. No
  collision, physics, pushing or attack (`minecraft:cannot_be_attacked`); `minecraft:transient`
  so it is never saved; spawned on arming (not at the first strike: spawned and animated in one tick it
  showed nothing, owner 2026-11-29) and the trap strikes only `SETTLE_TICKS` (10) after a spawn; removed on
  disarming. Each display is tagged with its trap's position and a trap adopts only its own leftover, so
  traps aimed at one space never share spikes (a shared display restarted its animation mid-way). Block states were rejected:
  every state write remeshes the client chunk section, per trap per beat (tablet cost), and block
  geometry cannot reach a full block. The trap block shows only the spike holes.
- **Indicators:** on the four corners of every face except the working face (cables leave corners
  free). Speed: 1 (slow), 2 (normal) or 3 (quick) lit White corners. Phase: the fourth corner,
  Magenta or Yellow (vanilla dye names, localized officially; red, green, blue and cyan avoided:
  they mean redstone and Starstone energy). Dim while unpowered (settable before wiring), bright
  when armed. Layout per casing texture: phase lamp top-left; white pips fill clockwise from the next
  corner (owner 2026-11-29): top-right (slow), + bottom-right (normal), + bottom-left (quick); the lamps
  replace the casing's corner rivets. Every trap face shows its texture unmirrored (derived from the hole
  mapping confirmed in game; top and bottom are only turned), so the fill reads clockwise on all faces.
- **Look:** the casing is the shared navy machine frame of Generator and Conduit with the
  Conduit's vented sides (same palette ramps); the vents are steel, dark unpowered and silver-white armed
  (owner 2026-11-30: each vented device shows its own colour, Flame Jet embers, Conduit starstone blue).
  The vent lines run along the trap's axis on all four casing faces, as on the Conduit (owner 2026-11-30;
  `vertical_vents` in `make_timed_devices.py` picks the `_v` casing per face). The back face (opposite the working
  face) is the Conduit's round port in the trap's colour, no vents or lamps (owner: "same as conduit but with
  respective color"), with the Conduit's frame notches, glowing in the trap's colour when powered (owner 2026-11-30:
  removed earlier the same day, restored with back-only power), so the back reads as the power inlet; the setting is changed on any face but the working face. The working face has no frame (owner 2026-11-29: "more
  natural"): edge-to-edge brushed iron in the manner of vanilla iron (one-texel darker rim, soft
  horizontal bands) with five sockets of mixed size (3x3 and 2x2) at irregular positions, drawn as shallow recesses (socket style B, owner pick 2026-11-29; no tip glint). The display entity's model has
  five iron spikes from those sockets, tapered, of different lengths (about 9 to 15 px into the
  front cell), two tilted a few degrees. At rest they sit wholly inside the trap cell (owner 2026-11-30: the bases
  showed 2 px out of the back face): bases 0.5 px behind the working face, retract and strike 15.3 px
  (`BASE_DEPTH`, `RETRACT` in `make_timed_devices.py`; checked in `spikeTrap.test.mjs`). Vents, backs and
  spike fit accepted by the owner 2026-11-30 (commit `7e80556`). Strike: out fast (2-3 ticks), hold with damage at full
  extension, back by 0.7 s; fits the 20-tick quick period. Strike sound `item.trident.hit`;
  each setting change clicks (`random.click`). Art: GRAPHICS.md generators.
- **Recipe (shaped, piston-like layout):** `III` / `BTB` / `BSB` gives 2 Spike Traps;
  `I` iron ingot, `T` trident, `B` chiseled stone bricks (the Conduit's casing material), `S`
  Crystal. Two per trident, so a U-shape costs two tridents, not three.

### Flame Jet (owner decisions 2026-11-30, Bedrock 1.26.65; accepted in game 2026-12-02)

The second timed device. Everything in "Rules for every timed device" and the Spike Trap's block, power,
settings, indicators, interaction, immovability, mining and drops applies unchanged (one generator,
`trap_block()` in `tools/make_timed_devices.py`; one script path, `DEVICES` in `timedDevices.js`). Differences:

- **Working face:** brushed iron with one round nozzle in the middle (owner: "only one central hole"); symmetric,
  so one texture `starstone:flame_jet_face` serves every orientation. **Casing:** the Spike Trap casing and lamps
  with warm vents (owner pick): the two vent slots hold embers, dim unpowered, glowing armed; back face an ember port.
- **Reach: two cells** (owner). Per cell `flameRule`: air passes; water, lava or a waterlogged block quenches the
  flame there (a fizz when it is the first cell); the spikes' pop class (plants, crops, torches, anything water would
  wash away or flow into) **burns without drops** (owner pick "burn plants, no drops"; `setType(air)`, never
  `setblock ... destroy`) and the flame goes on; any other block stops it. No fire block is ever placed.
- **Hit:** every mob and player in a reached cell, once per jet even across both cells: set on fire for
  `FLAME_FIRE_SECONDS` = 4 s (Fire Aspect I; vanilla burning deals 1 damage per second; owner asked how long
  normal fire lasts and accepted 4 s as a single constant) and `FLAME_DAMAGE` = 2 through the shared damage step
  (owner: less than the spikes' 4). Fire immune mobs (`minecraft:fire_immune`: blaze, strider, magma cube, wither
  skeleton...) and Fire Resistance take neither. In rain or water the burn does not stick (engine rule of
  `setOnFire`), the hit still lands. Dropped items are not targets, so drops survive; burning mobs drop cooked
  meat as in vanilla.
- **Look:** no entity. One `spawnParticle("starstone:flame_jet")` per strike at the nozzle with
  `variable.direction` (unit vector) and `variable.reach` (cells); the particle (`starstone_rp/particles/flame_jet.json`,
  4-frame 8x32 flipbook `textures/particle/starstone_flame.png`, both generated) flies at 10 blocks/s for
  `reach / 10` s, so it ends where the flame ends. No settle wait (that was a display-entity need). Sound
  `mob.blaze.shoot`; quenched `random.fizz`. The flame gives no light.
- **Recipe:** `III` / `BRB` / `BSB` gives 2, `R` blaze rod (owner), otherwise the Spike Trap's.
- **Accepted** by the owner in game 2026-12-02 (1.26.65, deployed `3a36be6`: "both traps seem to work fine"); built in
  `83acd2e`, piston-style placement `9b396e5`. Not checked one by one: XP for a mob whose last burn tick kills it (that
  tick has no attacker; vanilla credits a recent player hit).

### Probe results (owner in game, 2026-11-29, Bedrock 1.26.65; the probe scratch was deleted on acceptance)

- Display entity: spikes come out of the right face on walls, floors and ceilings; the playAnimation
  strike reads well; it does not block clicks; visible from far away (owner fine). Transient removal on
  chunk unload was not run: check it in the real build.
- `applyDamage` naming the player gives XP, player-kill drops, looting and retaliation.
- Separate same-tick hits from several traps do not stack (a six-trap chamber took 3-4 rounds); the
  combined hit works. In the real build, hits 10 ticks apart (magenta and yellow at quick) both land, so quick
  stays 20 ticks (owner, 2026-11-29).
- Popping with the rule above works, Lothlorien flowers included. Interaction fires while holding a
  block; sneaking places blocks against the trap (wanted). The recipe with a trident behaves as vanilla.
- Working-face sockets must come from the same spike table as the entity model (the probe's first
  face did not match). Probe mapping, (a, b) on the face to texel (u, v): sides (a, 16-b), up (a, 16-b),
  down (a, b); owner confirmed the holes match on wall, floor and ceiling (2026-11-29).

## Hardlight Panel (accepted 2026-12-03, Bedrock 1.26.65)

A glowing translucent field: **solid and lit when powered, passable and faint when off**. Doors, mob-proof gates,
light bridges, vault walls, water gates. Built in two commits: `f17e623` (block, art, sounds, recipe, live one-way
groups) and `0e91cfa` (chunk segments, logical groups, write priority, diagnostics); owner fixes `a53e90b` and
`fd7de8e`. Accepted by the owner in game 2026-12-03 at `fd7de8e` ([TEST-WORLD.md](TEST-WORLD.md) "Owner results"). A pure consumer: a power change swaps the permutation
(collision, look, light, water rule); nothing runs while a panel stands still. Player-facing name "Force Field" (owner, 2026-12-02; was "Hardlight Panel"; "Starstone" prefix dropped 2026-12-04, see "Naming rule");
block, item and file IDs keep `hardlight_panel` ([LOCALIZATION.md](LOCALIZATION.md)).

### Decisions (owner 2026-12-01; orchestrator picks D1-D10 accepted by the owner 2026-12-02)

- **Shape: thin panel**, 3 px like a trapdoor, flush with the cell side facing the player (native
  `minecraft:placement_direction`, no placement script). Six facings x on/off = 12 permutations. Rejected: a full-cell
  field (reads as glass) and clicked-face placement (in a doorway the sheet ends up across the doorway's depth).
- **No mode setting**: powered = solid, unpowered = no collision. An open-on-signal gate is a Redstone Output, a vanilla
  torch and a Redstone Input.
- **Power enters** from any Starstone lane whose arm, end or face points into the panel's cell (cable arm, Conduit end,
  Generator face, Redstone Input or other flat device, also Lamps, Bridge lanes and Inner Corners by the same reciprocal-port
  rule; D1 = A). Not the surface `back` port and not outer-edge wraps. `feedLaneToward(descriptor, dir)` in
  `electricalBlocks.js` decides it for the live walk; `feedSegmentContact` (`chunkIndex.js`) is its snapshot twin.
  A Conduit's side never feeds.
- **One-way groups**: touching panels conduct to each other whatever their facing; power never comes back into a cable.
  A group fed by two networks is on when either is on, and the networks stay separate (a Lamp-style join was rejected).
- **Not a support**: nothing mounts on a panel (`support: stair`, the no-support trick). With the facing state the trick still let buttons and Lothlorien antlers attach (owner 2026-12-02), so a click on a panel with an item whose block needs support (vanilla mounted families, Lothlorien mounted blocks: a list in `refusesPlacementOn`, `panelComponent.js`, `playerInteractWithBlock` before event) is cancelled, as a torch is refused. Full blocks and other panels place against a panel as against any block (owner 2026-12-03). **Immovable** by pistons. Mining, blast resistance and drops are the Generator's (drops itself, any tool);
  stone sounds (D10). Light 6 on, 0 off; light passes in both states (dampening 0).
- **Water gate**: off, water flows in and through (`can_contain_liquid` true, `no_reaction`); on, flow is stopped from all
  six sides; every panel drains itself with one `setWaterlogged(false)` on switch-on, only when waterlogged. The air
  pocket and the sheet's reflection are accepted (as with trapdoors).
- **Sound**: one per group per switch (D5), for each player from the panel nearest to them (owner 2026-12-02: from the centre a wide wall sounded faint at its edge), own synthesized sounds: on = take 4 (sparky two-tone,
  0.28 s), off = take 1 (falling hiss, 0.34 s). Never on a logical re-apply, so a returning chunk switches silently (D6).
- **Fresh panel** is placed off and turns on when its group is evaluated (D2). Creative tab Items (D7). Panels do not
  conduct vanilla redstone (D9).
- **Recipe**: 8 glass panes around 1 Crystal give 8 ([SURVIVAL.md](SURVIVAL.md)). Inventory icon: the flat on tile (D4).
- **Art** ([GRAPHICS.md](GRAPHICS.md)): on = A2b (bluescale honeycomb, light cyan lines), off = Off 1 (the same hexes in dark
  Starstone blue), fill 50 %, emissive only on the lines.
- Entity inside a cell that turns solid: unharmed, pushed out in the direction of its centre of mass (accepted).

### Probe results (owner in game 2026-12-01, Bedrock 1.26.65; condensed, scratch `temp/hardlight/`)

- Collision and selection boxes must be written with the same x as the (x-mirrored) geometry cube; then they coincide with
  the sheet on all six facings. `one_way_collidable` changes nothing.
- Arrows, items, mobs and pathfinding pass an off panel and are stopped by an on one; TNT breaks it and it drops.
- Containable-water rules alone leave water stuck after switching or breaking; the drain on switch-on fixes it.
- One culling layer per sheet side with edge-only `same_culling_layer` rules: flat walls and bridges are seamless,
  floor-wall edges and L-corners keep their faces, nothing is culled against full blocks.
- Fill about 50 % without Vibrant Visuals; with Vibrant Visuals a uniformly emissive fill hides what is behind, so only
  the lines glow (MERS fill emissive 0, matte). Sounds picked among generated takes.

### Network model (the main work)

A panel group is a record in the **same runtime index** as ordinary networks (`networkRuntime.js`), flagged
`panel: true`, with no sources and `feeds: Set<ref>`; the index adds `feederIndex: feederRef -> group ids`. A walk never
crosses between panel and non-panel nodes, so "one network per node" holds and the feeding networks stay separate. Every
existing flow (placement merge, removal split, mutation reconcile, validation, `rebuild_nearby`, pending catch-up) works
on panel groups unchanged because it works on records and node positions.

- **Power rule** (`networkPower.js`): `groupPowered = OR over feeds of feedPowered(ref)`, short-circuiting; `feedPowered`
  uses the "live complete wins, saved metadata may only add" rule, falling back to the lane's block state.
- **Hook**: `applyPowerSteps` calls `networkEvents.feederPowerChanged(ref, dim)` for every queued ref of a non-panel
  network (two Map lookups); it schedules a keyed refresh `panel:<groupId>` for each live group fed by the ref and, for a
  saved group, discovers it (chunk loaded) or applies it logically.
- **Topology**: a feeder placed records `panelContacts` in the ordinary walk and links them; a feeder removed also captures
  the groups it fed so the split re-walks them. The power writer drains panel targets before ordinary ones, so a wall
  answers a switch first ([PERFORMANCE.md](PERFORMANCE.md)).
- **Persistence**: panel segments, feeds and feed links: [CHUNK-SEGMENTS.md](CHUNK-SEGMENTS.md). A feed link kept beside the
  adjacency graph needs its own rebuild rule when a segment's own contacts change (found by the random full-build
  equivalence test).
- Code: `panelComponent.js`, `networkPower.js`, `networkGraph.js`, `networkController.js`, `networkRuntime.js`,
  `powerPropagation.js`, `networkEvents.js`, `chunkIndex.js`, `segmentGraph.js`. Generators: `tools/make_hardlight_panel.py`,
  `tools/make_hardlight_sounds.py` ([DEVELOPMENT.md](DEVELOPMENT.md)). Tests: suites `hardlight-panel`,
  `hardlight-panel-chunks`, `hardlight-panel-budget` ([VERIFICATION.md](VERIFICATION.md)).
- The feeder hook (`configurePanelFeeds`) is wired in `registerPanelController`; until 2026-12-02 only the tests wired it,
  so in game a generator switch never reached a wall (`eventWiring` now asserts it).
- Known limit: a thick wall (several layers) may need a yield on a cell-read counter in `discoverNetwork` (not needed by the budget test).

After the owner accepts the feature in game, delete the scratch listed in [TODO.md](TODO.md) and name the acceptance
commit here.

## Hologram Pedestal (built 2026-12-04, Bedrock 1.26.65, Script API 2.11.0; in-game check pending)

A low floor device that, while powered, floats a hologram of an item **type** above itself; the item faces each viewer and bobs (no spin since 2026-12-04, see "Motion"). Generator
`tools/make_hologram_pedestal.py` (constants `tools/hologram_calibration.json`), runtime `hologramPedestal.js`, tests
`tests/hologramPedestal*.test.mjs`. Probe history (rounds 1 and 2, scratch `temp/hologram/`) is condensed at the end.

### Owner decisions (2026-12-03)

Ghost display (the type is shown, the item stays in the hand; nothing is stored or lost). A short base with the item in the
upper part of its own cell, so it fits under ceilings. Power: the **Lamp rule**. Use an item on a powered pedestal to show
its type, use the **same item** to cycle eight settings, use an **empty hand** to clear; sneak-use places blocks as on a chest.
Only while powered: power off hides the hologram and **remembers** the type. Type only (no glint, name or damage). Motion: see
"Motion" below (the first design, a slow spin with eight clockwise/counterclockwise settings, was replaced 2026-12-04). Eight
settings, four small lights on the base edge, one lit: its position (N, E, S, W) is the bob phase, its colour (magenta, yellow)
the flicker (on, off); dark when unpowered; no colours near Starstone blue, red or green. Light 7 when on, 0 off;
mined like the Lamp (0.3 s, explosion 0.3); immovable; recipe glass pane over Crystal over three smooth stone slabs, one
pedestal. Beam **D**: emitter, glowing disc and two rising rings (additive). **No per-item tables**: nothing in the display
logic is keyed by an item id. An item that cannot be classified may sit a little off-centre but always inside the cell.
Rejected routes: a dropped item (pickup copies, despawn, hoppers, its own bob and clock), an armor stand or item frame, per-item
attachables, sizes, speeds. A still mode was never offered; the owner compared alternatives to the spin and chose the motion below.

### Motion (owner decision 2026-12-04, game 1.26.65, seen in game in a look-only test build)

The spin made many items circle: the hand transform draws each item off-centre by its own amount (the earlier "bone, blaze rod,
stick, trident, bow circle" residuals). Replaced by:

1. **Billboard, no spin.** Each client turns the item to its own camera: `v.yaw = q.camera_rotation(1) - q.body_y_rotation + v.face`,
   with `v.face` per hold style (calibration key `face`): block -90, flat 0, tool 90, attachable 90 (without the 90 the sword, bow
   and shield were edge-on; confirmed in game). Heads (player_head, zombie_head...) use the block style and looked 90 degrees to the
   owner's left with 0; owner decision 2026-12-04: block face -90, one rule for the whole style (no per-item list). Sign: with the
   billboard unflipped a positive bone yaw turns the item the way camera yaw grows (clockwise from above); turning a head's gaze from
   the viewer's left onto the viewer is counterclockwise, so -90. Blocks with a front (furnace, carved pumpkin, chest) should now
   show their front to the viewer too: the owner checks in game. No sign flip. Order trap: `v.face` needs `v.cls`, so the yaw line follows it.
2. **Bob:** spin-bone position y = `sin(tp * 9) * 1.2` texels, one cycle per 40 ticks (`motion` in the calibration file).
3. **Flicker:** for 1-2 ticks at uneven moments (`tf` mod 37 = 0, or `tf + 11` mod 53 < 2) the holder scale is `v.sz * (1 - v.flick)`
   (item hidden) and the spin bone shifts 0.6 texel in x. Owner decision 2026-12-04: timed per pedestal from its position, not from the
   float phase. `v.tf = mod(v.t + v.seed, 80)` with `v.seed = mod(abs(mod(floor(q.position(0)), 80) * 23 + mod(floor(q.position(2)), 80) * 41), 80)`
   (multipliers `seed_x`, `seed_z` in the calibration `motion` block; each coordinate is reduced first so huge coordinates stay exact in
   float32, abs guards a negative fmod), evaluated client-side in `pre_animation` from the display entity's own position (`q.position`
   in `initialize` was not confirmed, so it stays in `pre_animation`; it is cheap). The bob stays on `tp = mod(v.t + phase, 80)`, so
   pedestals on the same light bob together but blink at their own moments, whatever their lights; the flicker no longer depends on
   the setting phase (only magenta settings 0-3 flicker). The 37/53 pattern has a seam at the 80-tick wrap; it is uneven anyway.
4. **Settings** (block states, lights and cycling unchanged): light position N, E, S, W = bob phase 0, 90, 180, 270 degrees
   (0, 10, 20, 30 ticks); colour = flicker: magenta (settings 0-3) on, yellow (4-7) off. Default setting 0 = phase 0, flicker on.
   No action-bar message after a cycle (owner 2026-12-04): the lights are the display; the catalog keys `pedestal.setting.flicker_on|off` and
   `pedestal.side.*` are gone.
5. The fitted hold constants, the beam and the rings stay.

Molang trap (game 1.26.65): `q.equipped_item_is_attachable(0)` inside `||` is a Content Log error ("Logical Or '||' expressions
may only contain query functions that return numbers"); read it into `v.att` first and use ternaries. The pack test fails on any
`q.` call inside an `||` line.

### Open decisions (planner's recommendation is built; the owner may change any with one edit)

| | Decision | Built | Where it lives (one edit) |
|---|---|---|---|
| D1 | Name | "Hologram Pedestal" (no Starstone prefix, owner 2026-12-04) | `localization/catalog.json` key `tile.starstone:hologram_pedestal.name` (English `source`, then the eight translations), `.\mods localize build starstone`; the wiki name in `wiki/features.json` |
| D2 | Selection box | 14 x 16 x 14 (the floating item is clickable) | `DECISIONS["selection_size"]` in `tools/make_hologram_pedestal.py`; `[14, 4, 14]` = base only |
| D3 | Support given to sneak-placed torches and buttons | none (`stair` trick) | `DECISIONS["support_shape"]`; `None` = the default full support |
| D4 | Inventory icon | top view of the lit block | `make_icon()` in the generator |
| D5 | Creative position | last in Starstone Devices | `DECISIONS["catalog_position"]`: `"last"` or `"after_lamp"` |
| D6 | Action bar | only "needs power"; cycling the setting shows nothing, only the lights (owner 2026-12-04, game 1.26.65) | messages in `hologramPedestal.js` `onPlayerInteract` (naming the item on set would add one catalog key and one `bar()` call; a setting message would need catalog keys again) |
| D7 | Sounds | `random.pop` on set, `random.pop` pitch 0.8 on clear, `random.click` on cycle | `SOUNDS` in `hologramPedestal.js` |
| D8 | Outer-edge wraps | kept (Lamp parity): a cable on the side of the block below also connects | nothing to edit: it is the Lamp rule (`cornerTopology.wrapFaces`); dropping it means special-casing the pedestal there |
| D9 | Lens | dark when unpowered, lit when powered | `DECISIONS["lens_dark_unpowered"]` |

After changing a `DECISIONS` value: run the generator, `.\mods verify starstone --suite hologram-pedestal-pack`, regen check.

### Network: the Lamp rule through a fixed mount face

The pedestal is kind `consumer` with the mount face **up**, fixed by block id (`constants.js` `FIXED_MOUNT_FACE`, read first
by `mountFaceOf`). It has no mount state and no placement trait, so there are no extra permutations (16 = setting 8 x powered 2).
Everything downstream keys on the mount face and is reused unchanged: `descriptorForBlock` (`flatDescriptor` plus the back contact
over a Generator, a vertical Conduit or an up-facing trap), the live walk, the break split, chunk segments and the saved
graph, pistons (`describePistonBlock`: one support below, not movable, so pushing the block below pops the pedestal),
mutation reconcile, outer-edge wraps. It is in `SURFACE_IDS`, `support.js` `THIN_STARSTONE` (nothing Starstone mounts on it),
`powerPropagation.js` `POWERED_CAPABLE` and `CORE_ELECTRICAL_IDS` (the engine-filtered break split). The shared surface
`beforeOnPlayerPlace` (exported as `surfaceHooks` from `cableComponent.js`) checks the cell **below** whatever face was clicked,
as vanilla carpets and plates do: a side click on a wall places nothing, a click on the floor beside it places it there.

### Display lifecycle (no interval)

The display is a transient `starstone:hologram_pedestal_display` entity, tagged `starstone:pedestal@x,y,z`, one per powered
pedestal that has a stored type. It is equipped with `replaceitem entity @s slot.weapon.mainhand 0 <id> 1` (at spawn and one tick
later; `setEquipment` does not work on this entity). It is created by: the powered permutation's native tick (every 40 ticks;
`ensureDisplay` is O(1) while the display is alive, and it adopts a tagged survivor after a chunk reload), the power writer
(`powerPropagation.applyTarget` calls `deviceSwitched` through `networkEvents.js`), and a use. It is removed at once by: power off
(the type is kept), a placement-index "remove" notification (break, support pop, piston, mutation, validation), `blockExplode`
and an engine-filtered break. Idle cost per powered pedestal: one Map lookup plus `world.getEntity` every 2 s; nothing runs per
tick. An unknown item id (its add-on was removed) shows nothing and keeps the stored type.

Persistence: one world dynamic property per pedestal `starstone:pedestal:<dim>|x|y|z` holding the item type id. It is cleared
by every removal above. `onPlace` clears a stale key left at that cell by a command removal, but only when the previous block was
not the pedestal itself (a permutation write must keep the type). Real limits: a `/setblock` or `/fill` removal leaves the
hologram until the next tick finds no block (the native tick stops with the block, so the display lingers until the chunk
unloads) and a notify-free chunk-validation removal (`chunkController.js` "stale" cells) leaves a stored key behind; both are bounded
and harmless (a stale key is cleared by the next placement).

### Baked constants and the contract with the measuring station (M2 done 2026-12-04)

All hold-style compensation lives in `tools/hologram_calibration.json` and is baked into the client entity as Molang selects on
`v.cls` (0 block, 1 flat, 2 tool, 3 reserved for a sprite class, 4 attachable, chosen on the client by
`q.equipped_item_is_attachable(0)`; every unlisted index falls back to flat). The entity has two int properties only
(`starstone:setting`, `starstone:style`): no per-entity float traffic. **Contract:** the generator writes each constant as its
own `pre_animation` line beginning exactly `v.face = `, `v.fx = `, `v.fy = `, `v.fz = `, `v.sz = `, `v.rx = `, `v.ry = `, `v.yaw = `, `v.seed = `, `v.tf = ` and
`v.ts = `, so a scratch build can rewrite those lines to read entity properties. Values per unit of size in the animation frame
at setting 0 (+x east, +z north): block fix (4.06, 0.75, -3.99) size 0.75 rot (-20, 135); flat (-2.09, -6.8, 1.78) size 0.45 rot
(-80, 0); tool (0.12, -7.34, 2.58) size 0.42 rot (-80, 0); attachable (-0.23, -2.46, 2.26) size 0.306 rot (-80, 0)
(fitted by the measuring station run 1, 2026-12-04, game 1.26.65; attachable size lowered so the trident stays in the cell). Rig: `spin` (billboard yaw, bob and flicker shift) > `comp`
(position = fix x size) > `holder` (rotation, scale = size) > `rightItem`, all pivoted at the item centre (y 10.25).

### The world clock (rings, bob and flicker; documented/inferred, NOT yet checked in game)

`q.time_stamp` is a float32 tick count: exact below 2^24 ticks (about 9.7 days of play), then it steps by 2, 4, ... A plain
`time_stamp + frame_alpha` would stutter. The entity's lines interpolate between steps: below 2^24 the result is exactly
`mod(T, 80) + frame_alpha` (the probe's formula, seen in game); above it, every entity on a client sees `v.q` change in the same
frame and resets `v.since` together, so equal settings stay in step and the motion is linear between steps, at most one step
behind true time. An entity created mid-step catches up at the next step change (at most 0.8 s, and only above 2^28 ticks).
`tests/hologramClock.test.mjs` runs a float32 mirror over 60 fps frames for two entities. Rejected: `q.time_of_day` (stops when
`doDaylightCycle` is false), `q.life_time` plus an epoch (counted per client, so displays desync), per-entity script writes
(cost per tick). To check in game later: a world past 2^24 ticks, or a station command that adds 2^n to `q.time_stamp` (M2).

### Hold-style classification and its known residuals

Chosen from the item itself, never from its id: a block item (`BlockTypes.get`) that water does not wash away
(`BlockPermutation.canBeDestroyedByLiquidSpread`) is **block**; tagged tools (`minecraft:is_tool`, `is_sword`, `is_axe`,
`is_pickaxe`, `is_shovel`, `is_hoe`, `is_spear`, `is_mace`, `is_trident`) are **tool**; everything else is **flat**; attachables
(bow, crossbow, trident, shield, spyglass and other add-ons') are told apart on the client. No API exposes the collision or render
shape, "drawn as a sprite" or `hand_equipped` to scripts (d.ts 2.11.0, checked 2026-12-04). Known residuals (players see them as
slightly off): lantern, poppy and torch lie almost flat and above the centre (block items drawn as sprites), bone, blaze rod,
stick and trident sat off-centre by about 0.5 px (visible only as a circle while spinning; gone with the billboard), the crossbow
lies flat, spyglass sits above the centre, a spear may reach out of the cell (see the result below).

**M2 result and owner decisions (2026-12-04, game 1.26.65).** The measuring station measured every style and fitted the
constants above: 3D blocks centre within about 0.1 px; flat items, tools and attachables are recentred by the fitted fixes.

| Topic | Decision / limit |
|---|---|
| Sprite-drawn block items | Block items keep the upright block angle. Those the game draws as flat sprites (lantern, torch, flowers, doors, ladder, bell, hopper, cauldron, cake, candle, chain, rails...) lie tipped over under it. No Script API predicate separates them from 3D blocks (best rule: 24 of 79 wrong); one shared tipped angle (rx -60..-80) makes sprites stand but solid cubes tumble (they were spinning then), so the owner chose upright cubes. No sprite class (index 3 stays reserved). No list of vanilla sprite-drawn block ids either (owner, 2026-12-04): it would make vanilla and other add-ons' items (e.g. Lothlorien's) look different and need a station run after every game update; the same rule for every add-on wins |
| Long tools | The spear (and other long hand-held tools) may poke out of the cell under the tool style (iron spear sweeps y 3.9..19.6 texels, cell 0..16); accepted instead of shrinking all tools |
| Crossbow | Lies flat in every style (engine model); unchanged |

### Art

Block base 14 x 4 x 14 (gunmetal plate, dished top, four edge slots with lights 2 x 1 px, round lens, rivets). Unpowered: dark
lens, dark lights. Powered: bright lens (emissive), one light lit per setting. Entity texture 32 x 16 (glow disc, ring colour,
emitter colour), additive. Icon: the lit top seen from above with the first setting's light, outlined (flat device icon rule).
All art verdicts are "to check" (GRAPHICS.md).

### Probe history (owner in game, Bedrock 1.26.65, scratch `temp/hologram/`)

- Round 1 (2026-12-03): set, clear, cycle, lights, the spin (replaced 2026-12-04 by the billboard), power off and on, sneak placing, rejoin, 300
  blocks away and back (no doubles), break and TNT removal all worked; 30 pedestals did not change the tick meter (PC; the tablet
  was not run). First load failed on a `float` property with an integer default (the engine drops all properties; recorded in
  `bedrock-mobs` anatomy.md). Problems found: the item orbits the axis (the hand transform offsets it), sizes differ per hold
  style, the crossbow lies flat, planes in the beam hid the item. `overlay_color` does not tint the held item.
- Round 2 (2026-12-03/04): the `spin > comp > holder > rightItem` rig with per-style compensation measured on a still rack (the
  table above; owner chose "everything as big as the bone"), attachables detected on the client, `replaceitem` as the equip
  route (`EntityEquippableComponent` did not work), beam **D** chosen. Manual screenshot calibration was too slow: M2 is an
  automatic measuring station.

## Creative inventory (owner decision and acceptance 2026-12-03, `e4075fa`)

Items tab, three own groups (`starstone_bp/item_catalog/crafting_item_catalog.json`, catalog order = display order):
**Starstone Network** (icon Generator): Generator, Cable, Inner Corner, Conduit, Conduit Elbow, Bridge, Redstone Input, Redstone
Output; **Starstone Devices** (icon Lamp): Lamp, Force Field, Spike Trap, Flame Jet; **Starstone Materials** (icon
Crystal): Dust, Compressed Dust, Crystal, Block of Starstone. Redstone adapters count as wiring, not devices. The
Block of Starstone stays with the materials (in vanilla, storage blocks are loose in Construction, where players
miss them). Ore stays in Nature > Ores (vanilla parity, 2026-11-17). Neon Letters keep their own group in the letters
pack; it shows after the three (owner, 1.26.65). `tests/packContract.test.mjs` keeps definitions and catalog equal.

## Crystal refining (owner decision 2026-10-21)

The route is four Dust plus one copper ingot into one Compressed Dust at a crafting table,
then Compressed Dust plus ordinary fuel into one Crystal in a vanilla furnace. The precursor
is a separate item because the modern furnace recipe accepts one input item ID, not a
four-item input count. Furnace hoppers keep vanilla input, fuel and output behaviour, and a
vanilla Crafter can automate the precursor where the world has one. No amethyst or slime is
needed. Exact recipes: [SURVIVAL.md](SURVIVAL.md).

### Later option: Crystal Kiln

Wanted: four Dust plus fuel into one Crystal in one machine, input above, fuel from the side,
output below, saved inventory and progress, hopper transfer. A plausible recipe is one
furnace, one piston, two copper ingots, four iron ingots and one Dust, so players can make
it before their first Crystal. Blocker: the custom `minecraft:block_entity` container
component arrived with block format 1.26.20 (Upcoming Creator Features in the 1.26.30
update; the pack was then at 1.21.120) and its documentation does not establish furnace UI
or hopper sided-slot behaviour. Build it only after confirming the installed version,
experiment policy, persistent slots and real hopper transfers in game. This stays a later,
version-gated option; no work is scheduled.

## Ore parity basis

Generation mirrors the bundled vanilla Redstone Ore rules (one feature with `count: 8`, four
uniform attempts from Y -64 to 15, eight triangular deep attempts from Y -96 to -32, no
air-exposure discard). This is parity with versioned reference configuration, not a measured
guarantee of identical counts; existing chunks are not regenerated. Settings and tuning:
[SURVIVAL.md](SURVIVAL.md).
