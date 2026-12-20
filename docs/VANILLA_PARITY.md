# Vanilla parity: counterparts, materials, water, harvest, limits

Each Starstone block is matched to a vanilla counterpart (redstone ore, block, lamp, repeater/dust, glass pane) for material,
sounds, water and drops; where Starstone deliberately differs the difference is here. Per-block policy lives in
`starstone_bp/block_materials.json`; shared standard: workspace `.claude/skills/bedrock-blocks/references/materials.md`. The
redstone adapters: [ADAPTER-API.md](ADAPTER-API.md); generator toggling: [DESIGN.md](DESIGN.md). Open checks: [TODO.md](TODO.md).

## Design in short

- A separate **binary** electrical network with six-face mounting, bridge lanes, axial conduits, growing inner corners and a
  manual generator. A redstone-block material profile does not make the generator or conduit a native redstone source.
- **Ore**: iron/diamond/netherite pickaxes, custom 2-4 Dust (capped Fortune), Silk Touch self-drop, light 3,
  `instrument_sound.up = note.bd`, furnace and blast furnace give 1 Dust (no XP field exists in Bedrock recipes).
  [in game] Fortune and Silk Touch; Silk-Touched ore smelting gives no XP.
- **Ore XP**: an after-break event (filtered to `tel_starstone:ore`) for Survival/Adventure, not Silk Touch, `doTileDrops` not
  false: random 1-5, spawned with native `Dimension.spawnXp(block.center(), n)`, one call per orb with the split `[1] [1,1] [3]
  [3,1] [3,1,1]`; native pickup owns Mending and the award. Wrong-tool breaks are cancelled by `harvestGate`, so the handler
  does not re-check the tool. The `doTileDrops:false` gate is a guess (Java does it), not verified Bedrock parity.
- Tags: the pickaxe tag (`minecraft:is_pickaxe_item_destructible`) sits on ore and every redstone-block-profile block
  (generator, conduit, elbow, traps, Force Field, Block of Starstone); thin devices and lamps carry no tag. Tags are not harvest gates; do not infer them from texture or sound.

## Materials

| Blocks | Vanilla counterpart | Mining | Blast | Collection |
| --- | --- | ---: | ---: | --- |
| Conduit, Conduit Elbow, Generator, Spike Trap, Flame Jet, Sorter, Launch Pad, Landing Pad, Block of Starstone | Redstone block | 5 | 6 | pickaxe is faster; any tool or hand collects |
| Force Field | Generator (owner) | 5 | 6 | as above; stone sounds |
| Ore | Redstone ore | 3 | 3 | iron+ pickaxe (harvest gate) |
| Lamp, Hologram Pedestal | Redstone lamp | 0.3 | 0.3 | any |
| Cable, bridge, inner corner, redstone input/output | Repeater / thin redstone device | 0 | 0 | any |

- All nonflammable. Ore has no fixed per-tier times; native tool effectiveness applies.
- Sounds: conduit, generator, ore stone; lamp glass; thin repeater devices wood (the vanilla repeater's sound is wood despite
  its stone base). Sourced `property_checks` enforce them, including RP sound precedence over BP components.
- Conduit declares light dampening 15 (solid opaque cube) and `redstone_conductor: true` (owner: its casing conducts ordinary
  redstone; no native producer; the scripted network stays separate). The generator already conducted.
- Owner: Conduit, generator and the other machines drop with any tool or hand; only ore keeps a wrong-tool rule.

## Water [in game]: Starstone components work underwater

| Block (`tel_starstone:`) | Bucket waterlogging | Incoming flow |
| --- | --- | --- |
| cable, inner_corner, bridge, redstone_input, redstone_output | yes | survives; flow goes through (Bedrock repeater/comparator parity) |
| lamp | yes | survives; flow through; stays lit when powered (owner accepted this custom panel policy) |
| ore, generator, conduit | no | survives; blocks flow (solid) |
| hardlight_panel (Force Field) | no bucket | off: flow through; on: stopped from all six sides, drains itself ([FORCE-FIELD.md](FORCE-FIELD.md)) |

- Surface parts declare containment true + `no_reaction`, outgoing restrictions empty. The lamp's waterlogging is a custom
  design, not a claim that the full-cube vanilla lamp waterlogs. The owner's repeater/comparator comparison replaced the first
  idea that supported parts pop.
- Blocks at format 1.26.70 carry an explicit `use_liquid_clipping: true` (the pre-1.26 default): do not drop it. Thin
  non-colliding shapes need rendering checks; Lothlorien's unclipped rule is not universal.
- Mutation tests model forced replacement (cable replaced by air/water), not flooding; bounded reconciliation handles silent
  removal, no water poller exists.

## Harvest: two mechanisms

- Native efficiency tags set tool effectiveness, not a collection gate; positive `match_tool` loot conditions also exclude
  tool-less environmental destruction, and a negated tool test cannot tell an empty hand from an explosion. So:
  - **Native loot** owns all mining and environmental drops (explosion decay, `doTileDrops`). Conduit/generator: one self
    item then `explosion_decay`. Ore: custom Dust 2-4, Fortune 3-5 / 4-6 / 5-7, Silk Touch one ore, decay last
    ([SURVIVAL.md](SURVIVAL.md)).
  - **`harvestGate.js`** intercepts only a completed wrong-tool Ore player break (Survival/Adventure) in
    `world.beforeEvents.playerBreakBlock`, cancels it and defers a guarded `Block.setType("minecraft:air")`: no items.
    Creative, Spectator, valid tools, other blocks and earlier cancellations pass through.
- The deferred removal re-checks player, mode, block type and every state; same-cell attempts are deduplicated; placement
  and explosions invalidate it. A command replacing a cell with an identical block within that tick cannot be told apart
  (no block-instance token). A cancelled break issues no after-break event, so the callback runs the neighbour support
  refresh itself (a gated ore may support a cable).
- **Tool wear** (`harvestWear.js`): guarded vanilla-tool wear after a rejected break, with Unbreaking and slot/item identity
  checks; unknown custom tools and newer spears get none. Not emulated: the extra use at the last durability point; a native
  durability charge after the deferred callback is invisible.
- Limits of the script route (owner-accepted; revisit only on request): native break statistics, advancement triggers and
  other add-ons' after-break subscribers are not recreated; client sound/particles for a cancelled break are unmeasured.
- Open owner decisions: whether exact native wrong-tool effects or custom-tool wear are needed; whether custom or future
  pickaxe IDs may mine ore (no ID gets iron-tier ability silently).
- Tests: `oreLoot` (exclusive predicates, count endpoints, no-tool context, Silk priority, Fortune III+ cap, decay),
  `harvestGate`, `harvestWear`, `eventWiring` (native empty-handed generator mining removes its hint and switches off the lamp).

## Owner decisions as rules

- Native receiver input replaces the old maximum-of-six-neighbours rule; no experiments.
- Four-Dust + copper precursor, furnace Crystal route, constant light 3 and the existing worldgen stay.
- Traps ([TRAPS.md](TRAPS.md)): a kill credits the player who last switched on a still-on generator (like a thrown trident);
  same-tick hits from several traps combine into one hit (vanilla would swallow all but one); spikes pop blocks water would
  wash away (with drops); the flame burns the same class without drops, never places fire, is quenched by water and lava, and
  skips fire-immune mobs and dropped items; both are immovable by pistons.
- The XP value is checked with vanilla `/summon`; no probe pack.

## Known limits

- Thin Starstone blocks (cable, bridge, lamp, adapters, inner corners, neon letters, Force Field, Hologram Pedestal) carry
  `minecraft:support {"shape": "stair"}`, so vanilla torches, buttons, lanterns and the like no longer attach. [in game]
  placement unchanged, attachments refused, cables still mount and power. Custom blocks of other mods can still attach;
  carpets and signs place against a Force Field. Starstone's own mounting is script policy (`support.js`: thin Starstone
  blocks never support another part).
- Output writes are budgeted and coalesce newer levels: no pulse-fidelity promise through large networks.
- `replace_block_item: true` needs identical item and block IDs, so it cannot be added to the `_item` placers; no saved-item
  migration.
- The Lamp is a thin panel, not a full-cube lamp (no 6-tick off delay, no opacity); lamps and devices do not copy redstone
  ore's contact glow.
- Force Field: not a vanilla redstone conductor (like glass); `one_way_collidable` has no effect; TNT breaks it and it drops
  itself. Hologram Pedestal: material and water as the Lamp; a piston moving the block below pops it; placed on a floor only
  (a side click places it on the floor in front, like a carpet). Command removals of a pedestal leave its hologram until chunk
  unload ([HOLOGRAM.md](HOLOGRAM.md)).
- Sorter: material of the Generator, behaviour of the hopper (placement, sources, not a conductor, chest below opens). Unlike a
  hopper it is immovable, holds goods only on top of its samples and takes no ingredients out of a crafter; boats, minecarts, furnaces, brewing stands and filling
  a crafter as a hopper ([SORTER.md](SORTER.md)).
- Launch Pad, Landing Pad: material of the Generator. Landing costs nothing, unlike hay (a fifth) and without a slime block's bounce;
  sneaking changes nothing. A launch moves no dropped items ([LAUNCH-PAD.md](LAUNCH-PAD.md)).
- Silk-Touched ore smelting gives no furnace XP [in game].

## Maps

Colours come from the vanilla map palette. Surface devices are not drawn, like their counterparts (recorded in
`block_materials.json`): cables, inner corners, bridge (redstone wire), adapters (repeater), lamp, neon letters, pedestal
(redstone lamp), Force Field (glass pane). Drawn: ore `#646464` (deepslate ores, owner), Block of Starstone `#4a80ff` (lapis
block), conduits, generator, Flame Jet, Spike Trap, Sorter, Launch Pad, Landing Pad `#4c3e5c` (nearest to the dark casing).

## Decisions from the vanilla audit (offline tests only; [in game] where marked)

- **Note block instruments**: only the ore sets one (`note.bd`); every other counterpart plays the default harp (redstone
  block, redstone lamp, redstone wire and repeater counterparts). The lamp has the glass sound but is not in the glass
  instrument group. Recorded as `"absent": true` in both `block_materials.json` files (source: the instrument tables of
  Nukkit, PowerNukkitX and Allay; vanilla's own data covers newer blocks only). Untested in game.
- **Creative pick-block**: a cable and both inner corner blocks gave their own raw block item, which neither stacks with the
  crafted item nor fits recipes; `registerPickFix` (`neonLetters.js`) turns it into the item the block drops. [in game]
- **Generator by hand** plays `tel_starstone.generator.on/off` (a generated clunk, [DESIGN.md](DESIGN.md)); switched by redstone
  it is silent.
- **Arm swing**: recolouring a letter plays `animation.tel_starstone.swing` (RP `animations/swing.animation.json`, written by
  `.claude/skills/bedrock-scripting/scripts/gen_swing_animation.py`): other players and F5 see it, the own first-person view
  does not.
- The spike and hologram display entities need no sounds or poses: no damage, cannot be attacked, never saved.
- Redstone dust exposes `redstone_north/east/south/west` states on 1.26.60+; ignored (the current rule deliberately shows
  contact at zero power). MCPE-242204 (dust connecting to a custom `redstone_producer`) is an owner check in TODO.
