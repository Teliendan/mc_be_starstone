# Force Field (block ID `hardlight_panel`)

A glowing translucent field: **solid and lit when powered, passable and faint when off**. Uses: doors, mob-proof gates,
light bridges, vault walls, water gates. [in game] A pure consumer: a power change swaps the permutation (collision,
look, light, water rule); nothing runs while a panel stands still. The player name is "Force Field"; IDs and files keep
`hardlight_panel` ([DESIGN.md](DESIGN.md) naming rule).

Code: `panelComponent.js`, `networkPower.js`, `networkGraph.js`, `networkController.js`, `networkRuntime.js`,
`powerPropagation.js`, `networkEvents.js`, `chunkIndex.js`, `segmentGraph.js`. Generators: `tools/make_hardlight_panel.py`,
`tools/make_hardlight_sounds.py`. Suites: `hardlight-panel`, `hardlight-panel-chunks`, `hardlight-panel-budget`.

## Decisions

- **Shape: thin panel**, 3 px like a trapdoor, flush with the cell side facing the player. Six facings x on/off = 12
  permutations. Rejected: a full-cell field (reads as glass); clicked-face placement (in a doorway the sheet ends up across
  the doorway's depth; `minecraft:block_face` also places against the clicked face).
- **Own facing state** `tel_starstone:facing` [south, down, up, north, west, east], set in `panelComponent.js`
  `beforeOnPlayerPlace` from the player's eyes and view (`panelFacingFor`, the piston rule checked against a real piston).
  - Why not the native `placement_direction` trait: the panel uses `support: stair`, the no-support trick (nothing vanilla
    mounts on a panel), and the trait leaks it: buttons, antlers and, in 1.26.70, face-attached growths attached. With an
    own state the engine itself refuses buttons, torches, lanterns, levers, rails and the like; no script refusal list.
  - Compatibility: panels from 0.6.0 and older worlds lose their facing once (the old trait-based state no longer exists).
  - Known limits: carpets and signs still place on a panel (they need no support in vanilla; owner accepts); custom blocks
    of other mods (Lothlorien antlers) can attach until beta `Block.canPlace` is stable (workspace `docs/workarounds.md`).
  - Full blocks and other panels place against a panel as against any block. **Immovable** by pistons. Mining, blast
    resistance and drops are the Generator's (drops itself, any tool); stone sounds. Light 6 on, 0 off; light passes in
    both states (dampening 0).
- **No mode setting**: powered = solid, unpowered = no collision. An open-on-signal gate is a Redstone Output, a vanilla
  torch and a Redstone Input.
- **Power enters** from any Starstone lane whose arm, end or face points into the panel's cell: cable arm, Conduit end,
  Generator face, Redstone Input or other flat device; Lamps, Bridge lanes and Inner Corners by the same reciprocal-port
  rule. Not the surface `back` port, not outer-edge wraps, never a Conduit's side. `feedLaneToward(descriptor, dir)` in
  `electricalBlocks.js` decides it for the live walk; `feedSegmentContact` (`chunkIndex.js`) is its snapshot twin.
- **One-way groups**: touching panels conduct to each other whatever their facing; power never comes back into a cable. A
  group fed by two networks is on when either is on and the networks stay separate (a Lamp-style join was rejected).
- **Water gate**: off, water flows in and through (`can_contain_liquid` true, `no_reaction`); on, flow is stopped from all
  six sides, and every panel drains itself with one `setWaterlogged(false)` on switch-on, only when waterlogged (the drain
  is in `powerPropagation.js`). The air pocket and the sheet's reflection are accepted, as with trapdoors.
- **Sound**: one per group per switch, played for each player from the panel nearest to them (from the centre a wide wall
  sounded faint at its edge). Own synthesized takes: on = sparky two-tone (0.28 s), off = falling hiss (0.34 s). Never on
  a logical re-apply, so a returning chunk switches silently.
- **A fresh panel** is placed off and turns on when its group is evaluated. Creative tab Items, group Devices. Panels do
  not conduct vanilla redstone. An entity inside a cell that turns solid is unharmed and pushed out along its centre of
  mass (accepted).
- **Recipe**: 8 glass panes around 1 Crystal give 8 ([SURVIVAL.md](SURVIVAL.md)). Inventory icon: the flat on tile.
- **Art** ([GRAPHICS.md](GRAPHICS.md)): on = bluescale honeycomb with light cyan lines, off = the same hexes in dark
  Starstone blue, fill 50 %, emissive only on the lines.

## Engine facts from the probes [in game]

- Collision and selection boxes need the same x as the (x-mirrored) geometry cube; then they coincide with the sheet on all
  six facings. `one_way_collidable` changes nothing.
- Arrows, items, mobs and pathfinding pass an off panel and are stopped by an on one; TNT breaks it and it drops.
- Containable-water rules alone leave water stuck after switching or breaking; the drain on switch-on fixes it.
- One culling layer per sheet side with edge-only `same_culling_layer` rules: flat walls and bridges are seamless, floor-wall
  edges and L-corners keep their faces, nothing is culled against full blocks.
- Fill about 50 % without Vibrant Visuals; with it a uniformly emissive fill hides what is behind, so only the lines glow
  (MERS fill emissive 0, matte).

## Network model

A panel group is a record in the **same runtime index** as ordinary networks (`networkRuntime.js`), flagged `panel: true`,
with no sources and `feeds: Set<ref>`; the index adds `feederIndex: feederRef -> group ids`. A walk never crosses between
panel and non-panel nodes, so "one network per node" holds and feeding networks stay separate. Placement merge, removal
split, mutation reconcile, validation, `rebuild_nearby` and pending catch-up work on panel groups unchanged, because they
work on records and node positions.

- **Power rule** (`networkPower.js`): `groupPowered = OR over feeds of feedPowered(ref)`, short-circuiting; `feedPowered`
  uses "live complete wins, saved metadata may only add", falling back to the lane's block state.
- **Hook**: `applyPowerSteps` calls `networkEvents.feederPowerChanged(ref, dim)` for every queued ref of a non-panel network
  (two Map lookups). It schedules a keyed refresh `panel:<groupId>` for each live group fed by the ref and, for a saved
  group, discovers it (chunk loaded) or applies it logically. The hook (`configurePanelFeeds`) is wired in
  `registerPanelController`; `eventWiring.test.mjs` asserts it (a test-only wiring once left a generator switch unable to
  reach a wall in game).
- **Topology**: a placed feeder records `panelContacts` in the ordinary walk and links them; a removed feeder also captures
  the groups it fed so the split re-walks them. The power writer drains panel targets before ordinary ones, so a wall
  answers a switch first ([PERFORMANCE.md](PERFORMANCE.md)).
- **Persistence**: panel segments, feeds and feed links: [CHUNK-SEGMENTS.md](CHUNK-SEGMENTS.md). A feed link kept beside the
  adjacency graph needs its own rebuild rule when a segment's own contacts change (found by the random full-build
  equivalence test).
- Known limit: a thick wall (several layers) may need a yield on a cell-read counter in `discoverNetwork`; the budget test
  does not need it.
