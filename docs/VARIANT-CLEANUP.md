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

Decisions (owner, 2026-11-30):

- The plan assumed 12 face pairs; the code has 54 face sets (trenches, three-way corners, holes). The owner chose
  to keep every shape, then to split the corner into two blocks for more headroom instead of only indexing
  the sets (27,648 for one block).
- Adapters: each arm edge shows nothing, blue or red (`adapterArms` / `withAdapterArms` in
  `redstoneAdapters.js`). Blue wins an edge that meets both, which only an outside-edge wrap beside a redstone part
  can produce; both arms are the same box, so before this the two z-fought.

Owner check in a fresh world (deployed, not yet confirmed): all corner shapes (floor-wall, two walls, three-way,
trench floor + two walls, tunnel, hole), arms on each edge, a corner growing into a trench and back (block swap),
powered look, adapter arms blue and red on every side.
