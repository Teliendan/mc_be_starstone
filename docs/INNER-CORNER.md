# Inner Corner

How the block works: states, geometry, contact rule and refresh. Generator `tools/build_inner_corner.py` owns both block
files, the item, loot, recipe and the geometry (`--model-only` writes just the geometry). [in game] every corner shape and
the trench swap.

## Model

A corner's active faces are one of 54 face sets (any set with a perpendicular pair, `INNER_PAIRS`). They live on two blocks
behind one item and loot table (a block's permutations are the product of its state sizes, and a state array holds at
most 16 values; `bedrock-blocks` `block-permutations.md`):

| Block | Face sets | States | Permutations |
|---|---|---|---|
| `tel_starstone:inner_corner` | 39 with at most 6 external arms | `face_set_low/high` 8 x 5, `arms_low/high` 8 x 8, `powered` | 5,120 |
| `tel_starstone:inner_corner_trench` | 15 trench/tunnel sets (two opposite faces), 8 external arms | `face_set` 16, `arms_low/high` 16 x 16, `powered` | 8,192 |

- The owner chose to keep every shape (trenches, three-way corners, holes) and to split into two blocks instead of only
  indexing the sets (one block would be 27,648 permutations).
- The face-set state holds 1 + the set's index in that block's list; 0 (default) means no faces chosen yet, which `onPlace`
  resolves (as after an unreadable pre-place).
- `CORNER_LAYOUTS` in `scripts/innerCorner.js` is the one table of sets, states and bit tables; `build_inner_corner.py`
  mirrors it.
- A face change that crosses blocks goes through `cornerPermutation` (`cableComponent.js`): `BlockPermutation.resolve` of the
  other block, powered kept, arms recomputed; `beforeOnPlayerPlace` places the other block the same way.
- Creative pick-block on either block gives its own auto block item; a script replaces it with the Inner Corner item.
- **Compatibility**: corners placed in 0.5.0 (one block) lose their faces and may drop as items (release-noted in 0.6.0;
  owner decision: no migration).

## Geometry

- One geometry `geometry.tel_starstone.inner_corner`, 30 bones: a cable-sized centre per face and a cable-sized arm per (face,
  tangent direction). Arm `arm_<face>_<toward>` is **internal** (the bend) when the face whose support lies at `toward` is
  active, always visible with both faces; otherwise **external**, visible only when its arm bit is set.
- Each block has a fixed arm-bit table (`ARM_BIT`, a 6-colouring for the main block's 39 sets; `TRENCH_ARM_BIT`, an
  8-colouring): for every set the block holds, the external arms own distinct bits, so the bone visibility Molang never
  depends on the face set's bit layout.
- Built from world-space boxes with model X = -world X. The test compares every centre and arm against the cable's cube
  rotated by that face's cable rotation, so the corner inherits whatever the cable does in game.
- Textures: arm strips sample the 6x2 conductor window of `tel_starstone:cable_arm_off/on`, hubs the 4x4 window of
  `tel_starstone:cable_hub_off/on` (16x16 textures from `tools/make_block_art.py`, UVs from `tools/make_block_models.py`;
  [GRAPHICS.md](GRAPHICS.md)). Adapter red arms use `tel_starstone:redstone_arm_off/on`, lit by the adapter's redstone state.

## Contact rule and refresh

- **Contact** (`neighborContactsFace`): an external arm on face f toward t is set when the block at t is a cable, lamp,
  adapter or bridge mounted on f with a port back at the corner, an inner corner with f active, or a mount-less source.
  Conduits never contact.
- **Refresh** (`refreshInnerCorner`; run before cables in each flush, from repair and mutation reconcile, and by the periodic
  validator for chunk-border staleness): active faces = still-supported active faces + supported faces a neighbour already
  contacts. Losing one support drops that face; fewer than two perpendicular faces destroys the corner. A face change
  re-queues neighbours and `queueMutation`.
- **Outer wraps** (`cornerTopology.outerWrap`): a corner's face wraps an outside support edge to a diagonal one-face device
  (cable, bridge, lamp, adapter) or inner corner exactly like two cables do (floor, inner corner, wall, over the wall top).
  A generator wraps like a one-face device mounted on each of its faces (`wrapFaces`), so a corner face also wraps to a
  diagonal generator; two generators never wrap to each other. The arm toward the edge must be external. The live graph,
  saved segments (including diagonal chunk-border ports), cable masks, corner arms, growth and placement all use it.
- A face's arm also reaches a conduit end or generator it points at, so a corner laid over a conduit end takes its power.
- **Placement**: contacted supported faces + the clicked face; if that is not a bend, all supported faces. `onPlace` keeps
  the pre-place choice while still supported.
