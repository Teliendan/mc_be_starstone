# Inner Corner design

How the Inner Corner block works: states, geometry, contact rule and refresh.

## Model

A corner's active faces are one of 54 face sets (any set with a perpendicular
pair, `INNER_PAIRS`). Since 2026-11-30 they live on two blocks behind one item and
loot table (a block's permutations are the product of its state sizes; see
bedrock-blocks `block-permutations.md`):

| Block | Face sets | States | Permutations |
|---|---|---|---|
| `starstone:inner_corner` | 39 with at most 6 external arms | `face_set_low/high` 8 x 5, `arms_low/high` 8 x 8, `powered` | 5,120 |
| `starstone:inner_corner_trench` | 15 trench/tunnel sets (two opposite faces), 8 external arms | `face_set` 16, `arms_low/high` 16 x 16, `powered` | 8,192 |

The face-set state holds 1 + the set's index in that block's list; 0, the default,
means no faces chosen yet, which `onPlace` resolves (as after an unreadable
pre-place). `CORNER_LAYOUTS` in `scripts/innerCorner.js` is the one table of
sets, states and bit tables; `build_inner_corner.py` mirrors it. A face change
that crosses blocks goes through `cornerPermutation` (`cableComponent.js`):
`BlockPermutation.resolve` of the other block, powered kept, arms recomputed;
`beforeOnPlayerPlace` places the other block the same way. Creative pick-block on
either block gives its own auto block item, which a script replaces with the Inner Corner
item (2026-12-16, VANILLA_PARITY.md). Unverified in game:
the swap itself, and whether it runs the new block's `onPlace` (harmless).
Old worlds: corners placed before this layout lose their faces (owner: no
migration, pre-release).

One geometry, `geometry.starstone_inner_corner`, with a cable-sized center per
face and a cable-sized arm per (face, tangent direction), 30 bones. Arm
`arm_<face>_<toward>` is:

- internal (the bend) when the face whose support lies at `toward` is active -
  always visible with both faces;
- external otherwise - visible only when its arm bit is set.

Each block has a fixed arm-bit table (`ARM_BIT`, a 6-colouring for the main
block's 39 sets; `TRENCH_ARM_BIT`, an 8-colouring): for every set the block
holds, the external arms own distinct bits, so the bone visibility Molang never
depends on the face set's bit layout.

Contact rule (`neighborContactsFace`): an external arm on face f toward t is set
when the block at t is a cable/lamp/adapter/bridge mounted on f with a port back
at the corner, an inner corner with f active, or a mount-less source. Conduits
never contact.

Refresh (`refreshInnerCorner`, run before cables in each flush, from repair and
mutation reconcile, and by the periodic validator for chunk-border staleness):
active faces = still-supported active faces + supported faces a neighbor already
contacts. Losing one support drops that face; fewer than two perpendicular faces
destroys the corner. A face change re-queues neighbors and `queueMutation`.

Outer wraps (`cornerTopology.outerWrap`): an inner corner's face wraps an
outside support edge to a diagonal one-face device (cable, bridge, lamp,
adapter) or inner corner exactly like two cables do (floor -> inner corner ->
wall -> over the wall top). A generator wraps like a one-face device mounted on
each of its faces (`wrapFaces`), so a corner face also wraps to a diagonal
generator; two generators never wrap to each other. A face's arm also reaches a conduit end or
generator it points at, so a corner laid over a conduit end takes its power
(owner report 2026-10-26). The arm toward
the edge must be external. Live graph, saved segments (including diagonal
chunk-border ports), cable masks, corner arms, growth and placement all use it.

Arm strips sample the 6x2 conductor window of `starstone:cable_arm_off/on`, hubs the 4x4
window of `starstone:cable_hub_off/on` (16x16 textures from `tools/make_block_art.py`, UVs from
`tools/make_block_models.py`, see `docs/GRAPHICS.md`). Adapter red arms use
`starstone:redstone_arm_off/on`, lit by the adapter's redstone state.

Placement: contacted supported faces + clicked face; if that is not a bend, all
supported faces. `onPlace` keeps the pre-place choice while still supported.

## Geometry convention

Built from world-space boxes with model X = -world X. The test compares every
center/arm against the cable's cube rotated by that face's cable rotation, so
the corner inherits whatever the cable does in game.

`tools/build_inner_corner.py` owns both block files, the item, loot, recipe and
geometry (the earlier hand fixes were ported in 2026-11-30); `--model-only` writes
just the geometry.

## Still to confirm in game

Wall-wall and wall-floor bend sides, stacked vertical arms, arm strip direction on
walls, growth when a cable is placed on a bare supported face.

Run from `C:\mcmods`:
`python -B mods/starstone/tools/build_inner_corner.py` (regenerates both blocks and the model), then
`python -B .claude/skills/bedrock-lookup/scripts/verify_addon.py mods/starstone/starstone_bp mods/starstone/starstone_rp --regression-tests mods/starstone/tests/run.mjs`.
