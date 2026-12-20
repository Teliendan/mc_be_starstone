# Performance

The weakest device (a tablet) sets the target. Everything here is **offline** evidence (Node, not QuickJS, no game ticks):
no safe in-game network size is claimed, and the real-tick measurement is an open check ([TODO.md](TODO.md)). The general rule
"no call grows with the world" and the job pattern are in workspace `.claude/skills/bedrock-scripting/references/performance.md`.

## Budgets in force

- **Rule (owner)**: no callback, job step or microtask burst does work that grows with the network or chunk. Per step at most
  about 128 block reads, 16 writes, 1-3 ms of pure JS (`slicing.js`: `SLICE_NODES` 256, `SLICE_BUILD` 128, `SLICE_SOURCES` 48).
- **Power visuals**: one engine-paced `system.runJob` generator (`powerPropagation.js`). One target per node and lane
  (consumers first); a newer state supersedes an unread one. Per step: `isChunkLoaded`, one block read, `setPermutation` only
  on a difference, one write at most. Unloaded writes wait in `pendingReconciliation` (one entry per node, grouped per chunk);
  `catchUpPending` runs every 10 ticks (`PENDING_CATCHUP_INTERVAL_TICKS`), probes one `isChunkLoaded` per pending chunk and
  re-queues only that chunk's nodes. Force Field groups go through a separate `priorityTargets` map drained first, so a wall
  answers a switch first; a panel switch-on is the state write plus at most one `setWaterlogged(false)`.
- **Sliced work** (generators `...Steps`, slices of 128-256 nodes, 48 sources): chunk snapshot build, write (one property page
  per step, head last), validation, graph update and cold load (`loadGraphSteps`; until ready callers use the live walk), the
  refresh walk after a source toggle or redstone-input edge (`networkWalks.js`, a newer walk of the same key supersedes a
  running one), split and registration (a cooperative gate keeps the placement merge out of a half-registered network),
  panel discovery (one group at a time).
- **Timers**: validation 6 indexed positions per 100 ticks (`VALIDATION_POSITION_BUDGET`); chunk observer 32 cached chunk
  candidates per 100 ticks; redstone-input visual refresh 32 positions per 100 ticks, only while inputs are tracked; pending
  catch-up every 10 ticks (zero work when nothing is pending). No idle per-tick flush timer.
- **Index caches**: each index lists property ids once, lazily, then keeps a RAM copy current from its own writes; chunk
  snapshots are cached deep-frozen after the head commit; the placement index keeps decoded shards in a 64-entry LRU.
  Memory: about 0.6 KB per cable (0.7 MB at 1k, 5.8 MB at 10k cables, Node heap; QuickJS may be larger).
- **Hologram Pedestal**: per powered pedestal with a stored type one native tick every 40 ticks (one Map lookup plus
  `world.getEntity`); nothing per tick. Client cost of the transient display entity is unmeasured; a tablet run with a pedestal
  grid is open.
- **Sorter**: one beat every 4 ticks, staggered by position: at most 9 slot reads per source, 2 items, 4 dropped stacks;
  3 of its own slots only while one holds extras. One
  `getEntities` around a cell when no container block is above, one more when none is at the spout (boats, minecarts). Nothing while unpowered or with an empty filter beyond two block reads a beat.
  Many Sorters on a tablet: unmeasured.
- **Launch Pad, Landing Pad**: no work between a jump, a power switch and a fall; each reads the 1-4 blocks under one box. The sparks
  are 48 small faces per powered Landing Pad with one shared flipbook. A large lit floor on a tablet: unmeasured.
- **Support**: native `minecraft:neighbor_change`, no support records or timers; an event beside a cable that is not at its
  support costs no block read (test: 1,000 cables). Details: [SUPPORT-MOTION.md](SUPPORT-MOTION.md).
- A placement walks only new nodes and merges cached networks; the logical graph updates incrementally; a toggle writes a
  30-100 byte source overlay ([CHUNK-SEGMENTS.md](CHUNK-SEGMENTS.md)). Place-one-cable cost no longer depends on network
  size (about 330 block reads, one chunk snapshot write of about 27 KB, an unavoidable topology write).

## Method

- `node tests/stress.mjs` from the mod folder: one generator and 1,000 / 5,000 / 10,000 cables; discovery, chunk segments,
  persistence, logical graph from saved segments, then power on. Asserts membership, power and exact write counts. Fixture
  blocks are loaded Node objects: numbers exclude native and dynamic-property cost and QuickJS (an interpreter) will be slower
  (an order of magnitude is a hypothesis, not measured). Call counts are exact and engine-independent.
- Per-call limits: `sliceBudget.test.mjs` (2,048-cable chunk, counting mock), `hardlightPanelBudget.test.mjs` (2,024 cables beside
  a 400-panel wall: worst call 122 reads, limit 128; a thicker wall would need a yield on a cell-read counter in
  `discoverNetwork`), `powerBudget.test.mjs` (one read and at most one write per step, superseding, unloaded nodes).
- In-game measurement: a DIAG build, `.\mods diag starstone <version> [--deploy]` (`tools/diag/`).

## Current numbers

| Cables | Topology job steps | Segment steps | Power job steps | Max reads per step | Largest property |
|---:|---:|---:|---:|---:|---:|
| 1,000 | 42 | 1,064 | 1,002 | 1 | about 6.0 KB |
| 5,000 | 209 | 5,314 | 5,002 | 1 | about 6.0 KB |
| 10,000 | 417 | 10,627 | 10,002 | 1 | about 6.1 KB |

Stored properties stay below the 32,767-byte limit (24,000-byte pages). Timings in the fixture (tens to hundreds of ms) are
illustrative, not thresholds. How many job steps the engine runs per tick is not measured.

## Open

- Real 1k/5k/10k tick behaviour, queue and watchdog, on PC and tablet.
- Chunk JSON serialization and metadata graph computation remain CPU work that needs dense-chunk game profiling.
- Actual short-pulse delivery through large networks (no pulse-fidelity promise).
