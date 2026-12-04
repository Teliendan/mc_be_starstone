# Starstone variant cleanup (done 2026-11-30)

Goal: cut Starstone's block permutations so the neon letters and later blocks fit under the world's 65,536
warning ([NEON-LETTERS.md](NEON-LETTERS.md)). Owner: Starstone is before public release, **no migration or
backward compatibility needed**.

| Block | Before | After |
|---|---|---|
| Inner Corner | 64 face masks x 256 arms x 2 = 32,768 | two blocks: 5,120 + 8,192 = 13,312 ([INNER-CORNER.md](INNER-CORNER.md)) |
| Redstone Input | 16 blue x 16 red x 2 x 2 x 6 faces = 6,144 | 9 x 9 x 2 x 2 x 6 = 1,944 |
| Redstone Output | 3,072 | 972 |
| Starstone total | 42,293 | 16,537 (with the letters, option C: about 34,500) |

Later blocks (2026-12-04): the Hologram Pedestal adds 16 (setting 8 x powered 2); the core pack is now 16,670 and the total 34,622
of the 65,536 warning (computed from the block JSONs).

Decisions (owner, 2026-11-30):

- The plan assumed 12 face pairs; the code has 54 face sets (trenches, three-way corners, holes). The owner chose
  to keep every shape, then to split the corner into two blocks for more headroom instead of only indexing
  the sets (27,648 for one block).
- Adapters: each arm edge shows nothing, blue or red (`adapterArms` / `withAdapterArms` in
  `redstoneAdapters.js`). Blue wins an edge that meets both, which only an outside-edge wrap beside a redstone part
  can produce; both arms are the same box, so before this the two z-fought.

Accepted in game by the owner 2026-12-02 (1.26.65): every corner shape, the trench swap and the adapter arms.
