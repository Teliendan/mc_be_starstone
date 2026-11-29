# Starstone variant cleanup (plan, owner-approved 2026-11-30)

Goal: cut Starstone's block permutations (42,293 today; the world warning counts add-on blocks only, cap
65,536, measured in game 2026-11-30, see [NEON-LETTERS.md](NEON-LETTERS.md)) so the neon letters and later blocks
fit. Owner: Starstone is before public release, **no migration or backward compatibility needed**.

## Targets

| Block | Today | Idea | After (estimate) |
|---|---|---|---|
| Inner Corner | 16 x 4 face mask x 16 x 16 arms x 2 = 32,768 | face pair as one 12-value state (only 12 perpendicular pairs exist); arms per pair: each face has 3 external edges (the fourth meets the other face), so 6 arm bits = two 8-value states, if `ARM_BIT` can be remapped per pair | 12 x 64 x 2 = 1,536 (6,144 if the 8-bit arm layout stays) |
| Redstone Input | 16 x 16 x 2 x 2 x 6 = 6,144 | if an edge carries a Starstone arm or a redstone arm, never both (check `redstoneAdapters.js` ~line 110): per edge 3 options, two 9-value states | 81 x 2 x 2 x 6 = 1,944 |
| Redstone Output | 16 x 16 x 2 x 6 = 3,072 | same | 972 |

Others (cable 192, Spike Trap 72, smaller) stay.

## Files that read or write these states

`starstone_bp/scripts/innerCorner.js` (`pairFromPermutation`, `withFacePair`, `ARM_BIT`, `armsFromPermutation`,
`withArms`), `mutationController.js` (state key, line ~41), `redstoneAdapters.js`, `tools/build_inner_corner.py`
(generates the block JSON and geometry visibility; diff every file it touches, see bedrock-art generated-art.md),
`docs/INNER-CORNER.md`, tests: `innerCorner`, `adapterVisual`, `dirtyQueue`, `piston`, `redstoneAdapters`,
`runtimeFixture`.

## Steps

1. `.\mods brief starstone`; read `docs/INNER-CORNER.md` and the files above.
2. Inner Corner: new states, encode/decode, generator, tests; `.\mods verify starstone --suite <inner corner suites>`.
3. Adapters: confirm exclusivity in code first; if not exclusive, leave them.
4. Full `.\mods verify starstone`, deploy, owner checks Inner Corners and adapters in a fresh world (all 12 face pairs,
   arms on each edge, powered look). Record the per-state 16-value limit and the permutation cap in
   `.claude/skills/bedrock-blocks/references/` (facts in the neon brief) and add a verifier rule for state arrays over
   16 values (passing and broken fixture).

Then: neon letters as an optional pack ([NEON-LETTERS.md](NEON-LETTERS.md)).
