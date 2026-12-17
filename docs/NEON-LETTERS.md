# Neon letters

Optional pack of 44 powered neon glyphs (A-Z, 0-9, `: ! ? + - . ' @`), dyeable in 16 colours, crafted from their braille
cell. [in game] lighting, dye and Dust, looks, and the pack switched off.

## Design

- **Pack**: optional `starstone_letters_bp` (data only, depends on `starstone_bp`). Textures, models and names live in the
  shared `starstone_rp`, like Vending's feature packs: permutations come only from BP block definitions, so a world
  without the pack pays none. Generator `tools/make_neon_letters.py` writes the whole BP, merges RP art into the atlases and
  `blocks.json`, and the catalog names in nine locales.
- **Blocks**: `tel_starstone:neon_<key>` (Starstone blue: mount 12 x powered 2) and hidden `tel_starstone:neon_<key>_dyed` (mount 12
  x 16 dyes x powered 2): 44 x 408 = **17,952** permutations. Keys: a-z, 0-9, colon exclamation question plus hyphen period
  apostrophe at.
- **Why a separate plain block**: a block state array takes at most 16 values and the integer range form is rejected, so 16
  dyes plus "plain" does not fit one state.
- **Behaviour**: powered, lit only when its Starstone network is on, like the Lamp; a thin panel, the block behind shows
  through. On a wall upright; on the floor or ceiling the top points the way the player faces (readable from where they
  stand, never mirrored). Dye recolours it (one dye, sign-dye sound), Starstone Dust turns it back; a dyed letter drops a
  plain letter, like a dyed sign. A click with a block in hand places that block against the letter, no sneaking (the
  surface component has no `onPlayerInteract`).
- **Script (core pack)**: letters are flat consumers like the Lamp (`constants.js` `NEON_IDS` in `KIND_BY_ID`,
  `SURFACE_IDS`; `powerPropagation` and `support` sets). `mountFaceOf` turns `tel_starstone:mount` into the face the network
  uses (`up_north` -> `up`). `neonLetters.js`: the mount (from the shared surface placement hook, after its support
  check), the break split (the surface component's break hook, `electricalBreak.js`), and the recolour (a
  `world.beforeEvents.playerInteractWithBlock` handler: dye and Dust swap plain <-> dyed keeping mount and power; one item
  used outside Creative; gated by item and block type; deferred one tick; re-checks block and held item; cancels nothing).
  - A `playerBreakBlock` subscription filtered by letter ids and made at world load never split the row in game (cause not
    found); the surface break hook does.
  - Engine filters (`playerBreakBlock` blockTypes, repair `includeTypes`) get only letter ids the world registers
    (`presentIds`, `BlockTypes.get`), because the ids are missing when the pack is off. Whether an unknown id there throws
    was not tested; it is avoided.
  - Creative pick-block on a dyed letter gives the auto block item; `registerPickFix` turns it into the plain letter (also
    used for cables and inner corners).
- **Recipe** (owner): braille cell in columns 2-3 (Dust = dot, glass pane = flat), Crystal bottom left, **4 per craft**. Column
  1 is the prefix, the right half of the braille prefix cell: Dust top = `@` (dot 4), middle = `+` (dot 5), top and middle =
  digits (number sign 3456; its bottom slot is the crystal); empty for the other 32 glyphs. No recipe uses up another
  letter. `assume_symmetry: false` keeps mirrored recipes (D/F, E/I, H/J) apart; unlocked by the Crystal. Names "Neon Letter
  A", "Neon Digit 1", "Neon Symbol :". The "Neon Letters" creative group lists no dyed variants (custom groups keep `items[]`
  order).
- **Art**: the 5x7 font as 2x2-texel tubes (16 texels per block), hyphen shortened to 3, in the "B smooth" look (owner pick):
  diagonal steps joined by the two texels beside the touching corner, except in the notch where two arms meet (V, X, Y, W,
  M, Q, K). Front shaded per texel (light = top edge, or a left edge with the above-left texel clear; else shade); light =
  the brighter of core and a core-rim mix; one cube per light or shade rectangle.
  - Rejected: flat front, 1-texel tubes ("too thin"), a translucent wall halo, one join per step, trimmed jags.
  - Sides in the rim colour (lit black: the shade darkened to 70 %), so every colour has sides darker than its front. One
    16x16 texture per colour and power with inline MERS (lit glow 115, light gray 60, gray 30; light level 12, 10, 7, 2).
  - Black: core `1a1726`, rim `4e4878`; lit black's top/left edge texels are `5a5290` ("violet+") and only they glow (MERS
    TGA, emissive 115; body and sides 0). The older edge `37324f` was too dim; `8478c8` leaned to the rejected bright
    purple; steel greys lost a side-by-side comparison.
  - Item sprites: the placed glyph's texels and tones in lit Starstone blue, with a dark outline. Pack icon: the real A, B,
    C glyph models, powered, wall-mounted on deepslate bricks (`tools/make_letters_pack_icon.py`).

## Content Log decisions (pack on or off must give a clean log)

- **Sound**: the letters carry `minecraft:sound` `{"sound": "glass"}` in their own BP definition, not a letter entry in
  `starstone_rp/blocks.json`: with the pack off, `blocks.json` lines naming absent blocks fill the log (about 76 lines). The
  generator writes none; `block_materials.json` records the sound as `property_checks["minecraft:sound"]` (counterpart
  redstone lamp).
- **Component**: the letters attach the shared `tel_starstone:surface`; there is no letter-only component. The core registers
  its components whether or not the optional pack is on, and `BlockTypes.get` is not allowed in early execution, so the core
  cannot tell; a registered component used by no block is a log line, and registering conditionally was rejected (a block
  using an unregistered component becomes an unknown block).
- Vibrant Visuals light (owner): no coloured light, a known limitation (wiki `tel_starstone:neon_letters/vv-light`).
  `local_lighting.json` takes a block id, never a state, and the 16 dyes are a state of one `_dyed` block; 16 ids per glyph
  (704 more block types) was rejected for load cost. Plain and dyed letters keep the standard colour (absent records
  written by the generator).

## Permutation budget (the whole add-on)

- The engine warns above 65,536 permutations; the count covers add-on blocks only (vanilla alone has 70,946). Core pack
  16,670 + letters 17,952 = **34,622**, computed from the block JSONs (states x trait values).
- Biggest core blocks: Inner Corner 5,120 + Inner Corner Trench 8,192 (two blocks, so a 16-value state limit and the
  budget both hold; [INNER-CORNER.md](INNER-CORNER.md)); Redstone Input 1,944 and Output 972 (9 x 9 arm looks x 6 faces).
  New blocks must keep the total well below the warning; each state or dye multiplies.
- `tests/neonLetters.test.mjs` and `tests/hologramPedestalPack.test.mjs` guard their own counts.

## Braille table (UEB)

Grid rows are top / middle / bottom, left column = dots 1-2-3, right = 4-5-6. `D` = Starstone
Dust, `g` = glass pane. All 43 patterns are unique (checked by script).

| Glyph | Braille | Dots | Grid |
|---|---|---|---|
| `A` | ⠁ | 1 | Dg / gg / gg |
| `B` | ⠃ | 12 | Dg / Dg / gg |
| `C` | ⠉ | 14 | DD / gg / gg |
| `D` | ⠙ | 145 | DD / gD / gg |
| `E` | ⠑ | 15 | Dg / gD / gg |
| `F` | ⠋ | 124 | DD / Dg / gg |
| `G` | ⠛ | 1245 | DD / DD / gg |
| `H` | ⠓ | 125 | Dg / DD / gg |
| `I` | ⠊ | 24 | gD / Dg / gg |
| `J` | ⠚ | 245 | gD / DD / gg |
| `K` | ⠅ | 13 | Dg / gg / Dg |
| `L` | ⠇ | 123 | Dg / Dg / Dg |
| `M` | ⠍ | 134 | DD / gg / Dg |
| `N` | ⠝ | 1345 | DD / gD / Dg |
| `O` | ⠕ | 135 | Dg / gD / Dg |
| `P` | ⠏ | 1234 | DD / Dg / Dg |
| `Q` | ⠟ | 12345 | DD / DD / Dg |
| `R` | ⠗ | 1235 | Dg / DD / Dg |
| `S` | ⠎ | 234 | gD / Dg / Dg |
| `T` | ⠞ | 2345 | gD / DD / Dg |
| `U` | ⠥ | 136 | Dg / gg / DD |
| `V` | ⠧ | 1236 | Dg / Dg / DD |
| `W` | ⠺ | 2456 | gD / DD / gD |
| `X` | ⠭ | 1346 | DD / gg / DD |
| `Y` | ⠽ | 13456 | DD / gD / DD |
| `Z` | ⠵ | 1356 | Dg / gD / DD |
| `1` | ⠼⠁ | 3456, then 1 (A) | gD / gD / DD + A block in column 3 |
| `2` | ⠼⠃ | 3456, then 12 (B) | gD / gD / DD + B block in column 3 |
| `3` | ⠼⠉ | 3456, then 14 (C) | gD / gD / DD + C block in column 3 |
| `4` | ⠼⠙ | 3456, then 145 (D) | gD / gD / DD + D block in column 3 |
| `5` | ⠼⠑ | 3456, then 15 (E) | gD / gD / DD + E block in column 3 |
| `6` | ⠼⠋ | 3456, then 124 (F) | gD / gD / DD + F block in column 3 |
| `7` | ⠼⠛ | 3456, then 1245 (G) | gD / gD / DD + G block in column 3 |
| `8` | ⠼⠓ | 3456, then 125 (H) | gD / gD / DD + H block in column 3 |
| `9` | ⠼⠊ | 3456, then 24 (I) | gD / gD / DD + I block in column 3 |
| `0` | ⠼⠚ | 3456, then 245 (J) | gD / gD / DD + J block in column 3 |
| `:` | ⠒ | 25 | gg / DD / gg |
| `!` | ⠖ | 235 | gg / DD / Dg |
| `?` | ⠦ | 236 | gg / Dg / DD |
| `-` | ⠤ | 36 | gg / gg / DD |
| `.` | ⠲ | 256 | gg / DD / gD |
| `'` | ⠄ | 3 | gg / gg / Dg |
| `+` | ⠐⠖ | 5, then 235 (!) | gg / gD / gg + ! block in column 3 |
| `@` | ⠈⠁ | 4, then 1 (A) | gD / gg / gg + A block in column 3 |

`@` was added by the owner (44 glyphs). Its dot-4 prefix is used by no other recipe, so all 44 stay unique.

In the digit, `+` and `@` recipes, the top and bottom slots of column 3 are empty. Column 3 can't be
mirrored, because `assume_symmetry` is false.
