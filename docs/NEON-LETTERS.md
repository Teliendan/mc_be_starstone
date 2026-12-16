# Starstone neon letters (accepted 2026-12-03)

Optional pack of 44 powered neon glyphs (A-Z, 0-9, `: ! ? + - . ' @`), dyeable in 16 colours, crafted from their
braille cell. Owner decisions 2026-11-29/30, game 1.26.65. Full history (idea, proposals, the probe v1-v5 and its
results): git `a53e90b`, this file and `tools/neon_probe/`.

## Design

- **Pack:** optional `starstone_letters_bp` (data only, depends on `starstone_bp`); textures, models, names in the
  shared `starstone_rp`, like Vending's feature packs (owner 2026-11-30: permutations come only from BP block
  definitions, so a world without the pack pays none). Generator: `tools/make_neon_letters.py` (whole BP, RP art
  merged into the atlases and `blocks.json`, catalog names in nine locales).
- **Blocks (option C):** `starstone:neon_<key>` (Starstone blue: mount 12 x powered 2) and hidden
  `starstone:neon_<key>_dyed` (mount 12 x 16 dyes x powered 2), 44 x 408 = **17,952** permutations; Starstone
  with letters 34,489. Keys: a-z, 0-9, colon exclamation question plus hyphen period apostrophe at.
- **Behaviour (owner 2026-11-29, probe D and H passed):** powered, lit only when its Starstone network is on, like
  the Lamp; a thin panel, the block behind shows through. On a wall upright; on the floor or ceiling the top points
  the way the player faces (readable from where they stand, never mirrored). Dye recolours it (one dye, sign-dye
  sound), Starstone Dust turns it back; a dyed letter drops a plain letter, like a dyed sign.
- **Script (core pack):** letters are flat consumers like the Lamp (`constants.js` `NEON_IDS` in `KIND_BY_ID`,
  `SURFACE_IDS`; `powerPropagation` and `support` sets). `mountFaceOf` turns `starstone:mount` into the face the
  network uses (`up_north` -> `up`). `neonLetters.js`: the mount (called from the shared surface component's placement hook, after its support check),
  the break split (its break hook) and the recolour, a `world.beforeEvents.playerInteractWithBlock` handler (dye and
  Dust swap plain <-> dyed keeping mount and power, one item used outside Creative, `sign.dye.use`; gated by item and
  block type, deferred one tick, re-checks the block and the held item type, cancels nothing). No letter-only
  component, see "Clean Content Log". Engine filters
  (`playerBreakBlock` blockTypes, repair `includeTypes`) get only letter ids the world registers (`presentIds`,
  `BlockTypes.get`), because the ids are missing when the pack is off; whether an unknown id there throws was not
  tested, it is avoided. Tests: suite `neon-letters`.
- **Art:** the probe's 5x7 font as 2x2-texel tubes (16 texels per block), hyphen shortened to 3, in the "B smooth"
  look (owner pick, 2026-11-30): diagonal steps joined by the two texels beside
  the touching corner, except in the notch where two arms meet (V, X, Y, W, M, Q, K); the front shaded per texel
  (light = top edge, or a left edge with the above-left texel clear; else shade), light = the brighter of core and a
  core-rim mix (black's core is the darker one); one cube per light or shade rectangle. Rejected on 2026-11-30: flat
  front (previous look), 1-texel tubes ("too thin"), a translucent wall halo, one join per step, trimmed jags.
  Sides in the rim colour, or for lit black (whose rim is its brighter tone) the shade darkened to 70 %, so every
  colour has sides darker than its front (owner, 2026-11-30); per colour and power one 16x16 texture with inline MERS (lit glow 115,
  light gray 60, gray 30; light level 12, 10, 7, 2). Black = look 1 with less violet (core `1a1726`, rim
  `4e4878`); lit black's top/left edge texels are `5a5290` ("violet+") and only they glow (MERS TGA, emissive 115;
  body and sides 0). Owner 2026-11-30: the old edge `37324f` was too dim next to the other colours; violet+ picked
  over violet++ (`8478c8`, leaned to the rejected bright purple) and steel greys after a side-by-side DIAG build.
  Item sprites: the placed glyph's texels and tones in lit Starstone blue, icons with a dark outline. Pack icon (2026-12-03, house
  style): the real A, B, C glyph models, powered, wall-mounted on deepslate bricks (`tools/make_letters_pack_icon.py`).
  Art commit: 47b52b0.
- **Recipe (owner 2026-11-30):** braille cell in columns 2-3 (Dust = dot, glass pane = flat), Starstone Crystal
  bottom left, **4 per craft**. Column 1 is the prefix, the right half of the braille prefix cell (owner's layout):
  Dust top = `@` (dot 4), middle = `+` (dot 5), top and middle = digits (number sign 3456, its bottom slot is the
  crystal); empty for the other 32 glyphs. No recipe uses up another letter.
  `assume_symmetry: false`, unlocked by the Crystal. Names: "Neon Letter A", "Neon Digit 1", "Neon Symbol :".

## Acceptance

Owner in game 2026-12-02 (1.26.65): lighting, dye and Dust, looks and the pack switched off pass. Fixed the same day
and passed the retest on 2026-12-03: a letter broken directly splits its network from the surface component's
break hook (`onPlayerBreak` -> `electricalBreak.js`; a `playerBreakBlock` subscription filtered by letter ids and made at world
load never split the row in game, cause not found), and a dyed letter's auto item (Creative pick-block) becomes the
plain letter when it lands in an inventory (`registerPickFix`, since 2026-12-16 also for cables and inner corners). Settled by code: pack name, 44 recipes (4 per
craft, no mirroring, Crystal unlock, no two alike), the "Neon Letters" group in order with no dyed variants.

## Clean Content Log with the pack on or off (2026-12-03, game 1.26.65)

Owner report: with Starstone on and the letters BP off the Content Log held `Block custom component
'starstone:neon_letter' is not being used by a block` and about 76 lines `The block named starstone:neon_<x>[_dyed]
used in a "blocks.json" file does not exist in the registry`. Both were ours; the released 0.5.0 had neither.

- **Sound:** the letters take `minecraft:sound` `{"sound": "glass"}` in their own BP definition (stable since 26.50),
  not a letter entry in `starstone_rp/blocks.json` (the generator drops them; `block_materials.json` records the
  sound as `property_checks["minecraft:sound"]`, counterpart redstone lamp). Decision D2 = A.
- **Component:** the letters attach the shared `starstone:surface`; `starstone:neon_letter` is gone, because the core
  registers whatever it registers whether or not the optional pack is on, and `BlockTypes.get` is not allowed in early
  execution, so the core cannot tell. Registering conditionally was rejected: a block using an unregistered component
  becomes an unknown block. Decision D1 = B.
- **Consequence (owner wants it):** `surface` has no `onPlayerInteract`, so a click on a letter with a block in hand
  places that block against it like against a Lamp, with no sneaking. Dye and Dust moved to the world event above.
- **Verifier:** two new warnings in every mod (`check_rp_block_entries`, `check_unused_block_registrations`) catch
  both mistakes; Vending has the same warnings, fixed separately.

## Engine facts found on the way

- A block state array takes at most 16 values ("too many input elements, expected no more than 16"); the integer
  range form `{"values": {"min", "max"}}` is rejected. Hence 16 dyes plus a separate plain block (option C).
- The 65,536 permutation warning counts add-on blocks only (vanilla alone has 70,946); see
  [VARIANT-CLEANUP.md](VARIANT-CLEANUP.md) for the budget.
- `assume_symmetry: false` keeps mirrored recipes (D/F, E/I, H/J) apart; custom creative groups keep `items[]` order.
- Reusable details: workspace skills `bedrock-items/references/recipes-groups-packs.md` and
  `bedrock-blocks/references/block-permutations.md`.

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

**Vibrant Visuals light (owner 2026-12-16, 1.26.70):** no coloured light, a known limitation (wiki `starstone:neon_letters/vv-light`).
`local_lighting.json` takes a block id, never a state, and the 16 dyes are a state of one `_dyed` block; 16 ids per glyph (704
more block types) was rejected for load cost. Plain and dyed letters both keep the standard colour (absent records written by
`tools/make_neon_letters.py`).
