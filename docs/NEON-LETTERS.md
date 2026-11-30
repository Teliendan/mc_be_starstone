# Starstone neon letters: brief and probe (owner decisions, 2026-11-29/30)

Started from a brand-repo handoff, 2026-11-29, game version 1.26.65. The owner may be on their phone (Remote
Control), so keep replies short and give decisions as a numbered list.

## Build (2026-11-30, owner check pending)

Built from the decisions below; the probe (`tools/neon_probe/`) stays until the owner accepts, then goes.

- **Pack:** optional `starstone_letters_bp` (data only, depends on `starstone_bp`); textures, models, names in the
  shared `starstone_rp`, like Vending's feature packs (owner 2026-11-30: permutations come only from BP block
  definitions, so a world without the pack pays none). Generator: `tools/make_neon_letters.py` (whole BP, RP art
  merged into the atlases and `blocks.json`, catalog names in nine locales).
- **Blocks (option C):** `starstone:neon_<key>` (Starstone blue: mount 12 x powered 2) and hidden
  `starstone:neon_<key>_dyed` (mount 12 x 16 dyes x powered 2), 44 x 408 = **17,952** permutations; Starstone
  with letters 34,489. Keys: a-z, 0-9, colon exclamation question plus hyphen period apostrophe at.
- **Script (core pack):** letters are flat consumers like the Lamp (`constants.js` `NEON_IDS` in `KIND_BY_ID`,
  `SURFACE_IDS`; `powerPropagation` and `support` sets). `mountFaceOf` turns `starstone:mount` into the face the
  network uses (`up_north` -> `up`). `neonLetters.js`: placement (surface support check, then the mount), dye and
  Dust swap plain <-> dyed keeping mount and power, one item used outside Creative, `sign.dye.use`. Engine filters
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
  Item sprites and pack icon: the placed glyph's texels and tones in lit Starstone blue, icons with a dark outline.
  Art commit: 47b52b0.
- **Recipe (owner 2026-11-30):** braille cell in columns 2-3 (Dust = dot, glass pane = flat), Starstone Crystal
  bottom left, **4 per craft**. Column 1 is the prefix, the right half of the braille prefix cell (owner's layout):
  Dust top = `@` (dot 4), middle = `+` (dot 5), top and middle = digits (number sign 3456, its bottom slot is the
  crystal); empty for the other 32 glyphs. No recipe uses up another letter.
  `assume_symmetry: false`, unlocked by the Crystal. Names: "Neon Letter A", "Neon Digit 1", "Neon Symbol :".

Owner check (fresh or test world; switch on Starstone Neon Letters beside both Starstone packs):

1. Pack list shows "Starstone — Neon Letters"; a world with it off loads with no content-log errors.
2. Creative Items tab: group "Neon Letters", A-Z, 0-9, symbols in order; no dyed variants listed.
3. Letters on a wall, floor (facing each way) and ceiling next to a cable from a generator: they light; a row of
   letters lights through each other; generator off: dark. Break the block behind: the letter drops.
4. Dye, Dust back, same dye twice (nothing used), Creative uses nothing; break a dyed letter: a blue one drops.
   Pick block on a dyed letter (Creative): note what it gives.
5. Recipes: A, D vs F (mirror pair), digit 1 (Dust top and middle of column 1 + A's cell), `+` (Dust middle + `!`'s
   cell), `@` (Dust top + A's cell); 4 per craft.
6. Look with Vibrant Visuals on and off, day and night: black, the greys, Starstone blue.

## The idea (owner)

Neon letter blocks for Starstone: capital letters A-Z, digits 0-9 and the symbols `: ! ? + -`
(no lower case, no diacritics). The owner asked whether more symbols are worth it. Braille is
part of the recipe, as an easter egg and an awareness/learning moment. Concerns: the number of
blocks, colours (16 colours would be over 500 blocks), whether textures cost performance even
when not placed, and an own ordered subcategory in the creative menu.

## Proposals given to the owner (not yet accepted)

- **Characters:** the owner's set is 41, not 40. Proposal: 43, adding `.` and `'` (one braille
  cell each, common on signs). Skip `/ & # =` (two cells in braille) and arrows or hearts (no
  braille form).
- **Colour:** v1 in Starstone blue only (`ENERGY_ON` ramp in `tools/starstone_art.py`), built so
  colours can come later without new items: the colour as a block state set by using dye on a
  placed letter (like dyeing sign text), with the letter shape as geometry and the colour as one
  small shared texture. Not checked; needs a probe before anyone promises colours.
- **Menu:** an own collapsible group (for example "Neon Letters") in one tab, icon = our own block.
- **Recipe:** the 2x3 braille cell, fully filled: dot = Starstone Dust, flat = glass pane (the
  tube). Every recipe has `"assume_symmetry": false`. Digits and `+` take two cells in braille
  and get a 3-column recipe: the prefix cell in columns 1-2, the letter block in column 3, so it
  reads left to right like braille. Capitals: braille letters have no case (the capital sign is
  a dot-6 prefix); ignored in recipes, mentioned in the wiki.
- **Item names** could show the braille: "Neon Letter A ⠁".

## Facts behind the proposals

| Fact | How solid |
|---|---|
| `minecraft:recipe_shaped` mirrors by default (`assume_symmetry` defaults to true); false lets mirrored patterns give different results. Without it D/F, E/I and H/J collide. | Documented (Microsoft Learn), not checked in game |
| Patterns smaller than the grid can sit anywhere in it. With empty slots, A ⠁, comma ⠂ and apostrophe ⠄ risk all being "one dot", and C ⠉, colon ⠒ and hyphen ⠤ "two side by side". A fully filled cell avoids both. | Shifting is normal crafting behaviour; whether Bedrock trims blank edges of a written pattern is unknown. The full fill makes it irrelevant |
| Custom creative groups: `BP/item_catalog/crafting_item_catalog.json`, `minecraft:crafting_items_catalog` > `categories[]` > `groups[]` with `group_identifier {icon, name}` and `items[]`; the name gets a `.lang` line; custom groups appear after vanilla groups. Whether `items[]` order sets display order is **not documented**. A vanilla item as the icon broke a group in preview 1.21.60.24 (MCPE-189368). | Documented (Bedrock Wiki), not checked in game. The workspace verifier warns on unknown `menu_category.group` values, so a custom group may need a verifier rule |
| Textures load into the terrain atlas whether placed or not. At 16x16 the cost is small. Community guidance: under ~3000 textures in total; an overfull atlas lowers texture resolution, which is a risk on the weak target tablet. Starstone ships 42 PNGs today; 43 glyphs on/off = 86 (plus PBR MERS files). | Community-compiled (Bedrock Wiki Add-On Performance), not measured |
| A world warns "Worlds with over 65536 block permutations may degrade performance" above 65,536 permutations of all blocks (product of each block's state values). No per-state value limit is documented, but the game rejects a state array of more than 16 values (verified in game, 1.26.65, 2026-11-29: 'too many input elements, expected no more than 16'), so 17 colours need light blue dye = Starstone blue, or two states. The integer range form `{"values": {"min", "max"}}` is rejected in game ('values: expected an array', probe v2, 2026-11-29). Verifier follow-up: it passed the 17-value array; add a rule for arrays over 16 values (with a broken fixture). Starstone today: 42,293 (Inner Corner alone 32,768); the owner's other mods 745. Letters: 44 x 12 mounts x 17 colours x 2 = 17,952, so about 61,000 together. Hence one 12-value mount state set in `beforeOnPlayerPlace`, not `block_face` x `cardinal_direction` (24, which would be 35,904) | Documented (Microsoft Learn "Block States and Permutations", read 2026-11-29); counts by script from the pack JSON. Whether vanilla blocks count is unknown: probe check A |
| The vanilla font has the braille page `font/glyph_28.png` (U+2800-28FF), so names and lore can show braille. | File present in `reference/vanilla/current`; display not checked in game |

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

## Owner's answers (2026-11-29)

1. Characters: 43 plus `@` = **44** (A-Z, 0-9, `: ! ? + - . ' @`).
2. Power: **powered**, lit only when its Starstone network is on, like the Lamp.
3. Shape: **thin panel**, the block behind shows through.
4. Colour: **dye colours from v1**, "exactly what I longed after" if possible. So the dye-state
   route must be proven by the probe before anything else is built.
5. Recipes and cost: **open, to be worked out together with the owner.** Their idea: the output
   count follows the rarer resources ("one cable = one product"). Today a cable is 2 copper ingots +
   1 Starstone Dust, giving 1 cable (`recipes/cable.json`).
6. Menu: **Items** tab, own group.

Proposed colour route (not checked): one block per glyph (44), glyph shape as geometry; states
for colour, power and facing; the colour comes from a small shared texture (16 dyes x on/off = 32,
plus Starstone blue), so the atlas grows by tens, not hundreds. Dye used on a placed letter sets
the colour (one dye used up in survival, like sign text). The Lamp already switches
`minecraft:light_emission` in a permutation.

Asked, unanswered:

Answered the same day: A broken dyed letter drops a plain letter, like a dyed sign (yes). Undyed =
Starstone blue, Starstone Dust turns a letter back (yes). The probe build comes before the recipe session.

Probe: built and deployed 2026-11-29 (the probe section below: checks A-H, results pending). Network power and
support dropping are not in the probe; the real build needs the network code to read the mount state
(it reads `minecraft:block_face` today, in `electricalBlocks.js`, `support.js`, `mutationController.js`,
`redstoneAdapters.js`, `diagnostics.js`). Lamps (flat consumers) have tangent ports, so a row of letters
should pass power along like lamps do: check in the real build.

## Next

1. Owner check of the build (list in "Build" above).
2. When accepted: condense this file to the final design and decisions, delete `tools/neon_probe/` (AGENTS.md
   "Writing"), name the commit here.

Reusable facts are recorded in `.claude/skills/bedrock-items/references/recipes-groups-packs.md` and
`.claude/skills/bedrock-blocks/references/block-permutations.md` (2026-11-30).

Sources: https://learn.microsoft.com/en-us/minecraft/creator/reference/content/recipereference/examples/recipedefinitions/minecraftrecipe_shaped ,
https://wiki.bedrock.dev/items/item-catalog , https://wiki.bedrock.dev/meta/addon-performance ,
https://bugs-legacy.mojang.com/browse/MCPE-189368

## Budget and later blocks (owner, 2026-11-30)

The owner wants more Starstone blocks and utilities after the letters. Measured in game (probe v4): vanilla 70,946
permutations, so the 65,536 warning can only count add-on blocks. Starstone 42,293 + letters (option C) 17,952 =
60,245, leaving about 5,300 for everything else in a world (other add-ons included). The Inner Corner holds 32,768:
its faces are a 6-bit mask (64 values) but only 12 face pairs exist; a 12-value pair state gives 12 x 256 arms x 2
= 6,144 and frees about 26,600. Placed corners in existing worlds would lose their faces: needs a migration plan.
Redstone Input 6,144 and Output 3,072 are the next largest. Art is judged with Vibrant Visuals on (owner).
Done 2026-11-30 without losing a shape: Starstone 16,537, with the letters about 34,500
([VARIANT-CLEANUP.md](VARIANT-CLEANUP.md)).

Owner, 2026-11-30: no permutation warning in the content log (probe v4, 59,573 add-on permutations). Colour model:
**option C** (plain Starstone-blue letter + coloured block with 16 dyes). Greys "kind of work"; black still reads as
purple/blue (open). **Shrink the Inner Corner** (and others): no migration needed, Starstone is before public release
(owner: backward compatibility not required). Candidates: Inner Corner 32,768 -> 6,144 (12-value face pair);
Redstone Input 6,144 and Output 3,072: if an edge can carry either a Starstone or a redstone arm but not both
(unchecked), two 9-value states (3 options per edge, 2 edges each) give 81 instead of 256 edge combinations:
1,944 and 972. Starstone would drop from 42,293 to about 9,400.

Owner, 2026-11-30: do the variant savings (Inner Corner, adapters). Wants the letters as a **separate optional
pack** in the Starstone download, switched on per world like the vending add-on's extra BPs
(`mods/vending/vending_*_bp`), so worlds without letters pay no variants. Probe v5: a black test block with four
lit looks (showcase bottom row) for the owner to pick.

Owner, 2026-11-30: black = look 1 (dark tube, faint edge glow) with a bit less violet. Art pass approved: keep
Minecraft resolution (16 texels per block, no finer detail) and one unified font for all 44 glyphs. Next: the
variant cleanup (`VARIANT-CLEANUP.md`), then the letters as an optional pack, then the recipe session.


## Probe (checks and results)


Answers the open engine checks for the neon letters (brief: `BRIEF.md`). Build: `python -I mods/starstone/tools/neon_probe/build.py`;
deploy: `.\mods deploy starstone --from temp/neon-letters/out`; restore the real packs: `.\mods deploy starstone`.
Pack name shows "PROBE". Use a test world with cheats: probe letters left in a world turn into unknown blocks after
the restore. Glyphs (5x7 pixel font as 2x2 tubes) and colours are placeholders, not the final art. Load test under
the DIAG mock: `node mods/starstone/tools/neon_probe/load.mjs`.

Content: 44 blocks `starstone:neon_probe_<key>` (a-z, 0-9, colon exclamation question plus hyphen period apostrophe at),
states mount (12) x colour (16) x powered (2) = 384 each, 16,896 in all; light blue dye gives Starstone blue. `starstone:neon_probe_range` (the A shape, last in the group) tries all 17 colours as an integer range state 0-16. Not in the probe: network power (empty hand
toggles lit instead), dropping when the support goes, final art, final recipe cost (4 per craft is a placeholder).

| # | Check | How |
|---|---|---|
| A | Variant budget | On world load, does the content log warn "Worlds with over 65536 block permutations"? `/scriptevent starstone:neon budget`: copy the chat line (counts every block type, vanilla included). |
| B | Colours, glow | `/scriptevent starstone:neon showcase` facing open ground: row 1 = the range test block in all 17 colours (empty if the range state failed), row 2 letters lit in the 16 letter colours (Starstone blue first), row 3 the same unlit, rows 4-5 every other glyph lit blue. Readable by day and night, with Vibrant Visuals on and off? The wall shows between the tubes? |
| C | Dye | Survival: a dye on a letter recolours it, uses one dye, plays the sign-dye sound; the same colour again uses nothing; Starstone Dust or light blue dye turns it back to Starstone blue and uses one. On the range test block light blue dye gives vanilla light blue. Creative: nothing used. |
| D | Direction | Place F (or R) on all four walls, on the floor facing each way, on the ceiling facing each way. Upright on walls, top away from you on the floor, readable looking up on the ceiling, never mirrored? Chat prints the mount. |
| E | Creative menu | Items tab: one collapsible group "Neon Letters", icon A. Order A-Z, 0-9, : ! ? + - . ' @ (0-9 first or apostrophe right after A means the game sorts by ID). Any letter also loose or twice? |
| F | Names | Hover a letter: "Neon A ⠁". Are the braille dots drawn? |
| G | Recipes | Crafting table, Dust + glass panes: D (DD/gD/gg) and F (DD/Dg/gg) give different letters, likewise E/I and H/J. The 2-wide pattern shifted one column right still works. Digit 1 = number sign (gD/gD/DD) + an A block in column 3, middle row. Recipe book shows them after Dust is picked up. |
| H | Break | A dyed letter drops a plain (blue) letter; pick block gives the letter. |

## Results

v1, owner in game 2026-11-29 (1.26.65): no letter loaded. Content log on every letter: `states -> starstone:color:
too many input elements, expected no more than 16` (then the bool and range-object alternatives), so every block,
item and blocks.json entry was missing. **A state array takes at most 16 values** (not in the Microsoft docs).

v2 (deployed 2026-11-29): letters with 16 colours, plus the range test block for 17. Owner's content log: only the
range block failed, `starstone:color_index: expected an array` and `-> values: expected an array`: the integer range
form `{"values": {"min": 0, "max": 16}}` from Microsoft Learn is rejected (format 1.26.50, game 1.26.65); the shared
verifier already errors on it. The letters loaded. Its catalog entry gives "Block  couldn't be found in the registry".
So 17 colours in one state is impossible: 16 it is, unless split over two states.

v2 owner results (in game 2026-11-30, 1.26.65): B showcase "I LOVE IT": wall shows through, glyphs and colours
liked; lit white, light gray, gray and black looked alike (the placeholder formula boosted every lit colour to full
brightness). C dye works. D direction works on walls, floor and ceiling ("choose the orientation on top and bottom").
E group works (order as listed); owner wants a group for the other Starstone items too. F braille shows in names,
but the owner drops it from names. G recipes work (assume_symmetry false keeps mirror pairs apart; 3-column digit
recipe works). H a dyed letter drops a plain one. A: `budget` threw "value is not iterable" (validValues of some
state); no permutation warning reported.

v3 (deployed 2026-11-30): budget accepts array-likes and names states without a value list; the range block is
replaced by a dye test block (16 dyes as an array, vanilla light blue included, showcase row 1); lit greys keep
brightness steps and black glows UV violet (proposal).

v3 owner results (2026-11-30): green and lime now differ; lit white and greys still alike; black lit a bright purple,
not a black light. `budget` threw "value is not iterable" again on `for (const v of validValues)` (it passes
Array.isArray). v4 (deployed 2026-11-30): budget indexes the arrays (no for...of over native arrays); darker grey and
black tubes, plus per-colour Vibrant Visuals glow (white 115, light gray 60, gray 30, black 25) and light level
(12, 10, 7, 4).

Colour model (owner's option C, 2026-11-30): a plain Starstone-blue block per glyph (recipes, item, drops) and a
coloured block per glyph with 16 dye colours; dye swaps plain -> coloured, Starstone Dust swaps back. Permutations:
plain 44 x 12 x 2 = 1,056 + coloured 44 x 12 x 16 x 2 = 16,896 = 17,952, exactly the cost of 17 colours (no
unused combinations); 1,056 more than dropping Starstone blue.

v4 owner results (2026-11-30): Vibrant Visuals on; owner: optimize the look for Vibrant Visuals. `budget`: "block
types 1535, permutations 130519 (cap 65536): minecraft 70946, starstone 42293, neon probe 17280". Vanilla alone is
over the cap, so the warning can only count add-on blocks: this world has 59,573 (no warning reported; to confirm).
