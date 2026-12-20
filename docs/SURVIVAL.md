# Starstone survival content

Where the materials come from, what they drop, how they craft, and how ore generates. Vanilla counterparts and harvest
mechanics: [VANILLA_PARITY.md](VANILLA_PARITY.md).

## Ore and drops

- Starstone Ore is a full block with the normal Redstone Ore profile: mining parameter 3, blast resistance 3, native pickaxe
  effectiveness (the stone ore counterpart, not Deepslate Redstone Ore at 4.5). Light 3, including hand-placed ore; it does
  not shine through solid stone and does not change generation.
- **Drops**: 2-4 Dust with an iron, diamond or netherite pickaxe; gold, wood, stone and copper pickaxes collect nothing.
  Fortune I/II/III yield 3-5 / 4-6 / 5-7. Silk Touch on a valid pickaxe drops the ore block.
- **XP**: eligible non-Silk player mining releases 1-5 XP as native orbs (gates: [VANILLA_PARITY.md](VANILLA_PARITY.md)).
- **Smelting**: a collected ore smelts to one Dust in a furnace or blast furnace (Bedrock recipes have no XP field: a smelted
  Silk-Touched ore gives no furnace XP [in game]). Ore under a note block plays the bass drum (`note.bd`).
- **Loot is native**: exclusive pools with positive enchantment ranges and 26.50 condition negation, each followed by
  `explosion_decay`. A negated "has Fortune" test would match a missing enchantment as level zero. Creative breaks and
  `doTileDrops` follow native loot. Wrong-tool ore breaks: the harvest gate ([VANILLA_PARITY.md](VANILLA_PARITY.md)).
- Conduit and generator collect with any tool or hand (owner); their pickaxe effectiveness changes speed only.

## Recipes

Recipes unlock when the relevant Starstone material is first carried. Every crafting recipe is shaped (workspace rule,
enforced by the verifier). Dust comes from ore only; there is no craftable Dust shortcut. Counts are the recipe outputs.

| Result | Grid (`.` = empty) | Key | Method |
|---|---|---|---|
| 1 `tel_starstone:starstone_block` | `SSS` x 3 rows | `S` Dust | Crafting table |
| 9 Dust | 1 Block of Starstone | | Crafting table |
| 1 `tel_starstone:cable_item` | `CSC` | `C` copper ingot, `S` Dust | Crafting table |
| 1 `tel_starstone:inner_corner_item` | `C.` / `.C` | `C` Cable | Crafting table |
| 1 `tel_starstone:compressed_dust` | `.S.` / `SCS` / `.S.` | `S` Dust, `C` copper ingot | Crafting table |
| 1 Crystal | 1 Compressed Dust + fuel | | Furnace |
| 1 Dust | 1 Silk-Touched Starstone Ore + fuel | | Furnace or blast furnace |
| 4 `tel_starstone:bridge` | `.C.` / `CIC` / `.C.` | `C` Cable, `I` iron ingot | Crafting table |
| 2 `tel_starstone:conduit` | `.D.` / `CSC` / `.D.` | `D` Dust, `C` copper ingot, `S` chiseled stone bricks | Crafting table |
| 2 `tel_starstone:conduit_elbow` | `.C.` / `CSD` / `.D.` | as the Conduit, top Dust and right copper swapped | Crafting table |
| 1 `tel_starstone:generator` | `CCC` / `SGS` / `CCC` | `C` copper ingot, `S` Crystal, `G` gold ingot | Crafting table |
| 1 `tel_starstone:lamp` | `.C.` / `.S.` / `.G.` | `S` Crystal, `G` glass, `C` copper ingot | Crafting table |
| 1 `tel_starstone:hologram_pedestal` | `.P.` / `.C.` / `SSS` | `P` glass pane, `C` Crystal, `S` smooth stone slab (unlocks with Crystal) | Crafting table |
| 1 `tel_starstone:redstone_input` | `.C.` / `RXD` / `.S.` | `S` Crystal, `D` Dust, `C` copper ingot, `R` redstone, `X` comparator | Crafting table |
| 1 `tel_starstone:redstone_output` | `.C.` / `DXR` / `.S.` | `S` Crystal, `D` Dust, `C` copper ingot, `R` redstone, `X` repeater | Crafting table |
| 2 `tel_starstone:spike_trap` | `III` / `BTB` / `BSB` | `I` iron ingot, `T` trident, `B` chiseled stone bricks, `S` Crystal | Crafting table |
| 2 `tel_starstone:flame_jet` | `III` / `BRB` / `BSB` | `I` iron ingot, `R` blaze rod, `B` chiseled stone bricks, `S` Crystal | Crafting table |
| 1 `tel_starstone:sorter` | `SQS` / `CHC` / `BDB` | `S` Crystal, `Q` nether quartz, `C` copper ingot, `H` hopper, `B` chiseled stone bricks, `D` Dust | Crafting table |
| 2 `tel_starstone:launch_pad` | `III` / `BRB` / `BSB` | `I` iron ingot, `R` breeze rod, `B` chiseled stone bricks, `S` Crystal | Crafting table |
| 4 `tel_starstone:landing_pad` | `III` / `BRB` / `BSB` | as above, `R` phantom membrane | Crafting table |
| 8 `tel_starstone:hardlight_panel` | `GGG` / `GSG` / `GGG` | `G` glass pane, `S` Crystal | Crafting table (unlocks on carrying a Crystal) |
| 4 neon letters (optional pack) | the glyph's braille cell in columns 2-3, Crystal bottom left; column 1 the prefix: `D` top = `@`, middle = `+`, both = digits ([NEON-LETTERS.md](NEON-LETTERS.md)) | `D` Dust (raised dot), `g` glass pane (flat dot), `C` Crystal | Crafting table |

A Generator therefore costs at least eight mined Dust (through two Crystals), two copper ingots in the precursors, six copper
ingots and one gold ingot in its grid, and fuel for two furnace operations: a deliberate permanent source, while the Redstone
Input offers a cheaper way to power Starstone from an existing circuit.

The furnace and its hoppers use vanilla behaviour: precursor from above, fuel from a side, Crystals extracted below. The
four-Dust step can be automated with a vanilla Crafter. A custom Crystal Kiln stays a later option ([DESIGN.md](DESIGN.md)).

## Generation tuning (one home)

- `tel_starstone:ore_underground`: four uniform attempts per Overworld chunk, Y -64 to 15. `tel_starstone:ore_deep`: eight triangular
  attempts, Y -96 to -32. Both place one ore feature with `count: 8`, replacing stone or deepslate; no air-exposure discard.
- These mirror the bundled vanilla Redstone Ore rules: parity with the versioned reference configuration, not a guarantee of
  equal measured counts; existing chunks are not regenerated, so a new world is needed to see a change.
- Untested in game: generation frequency and visible cave exposure ([TODO.md](TODO.md)).
