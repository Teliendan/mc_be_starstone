# Starstone piston policy

Accepted rollout 2026-10-09 (Bedrock 1.26.52). Redesigned 2026-12-10 for Bedrock 1.26.70 (`@minecraft/server` 2.12.0):
the released `minecraft:neighbor_change` replaced the script support service. The redesign is documented and unit
tested; the owner has not checked it in game yet (checks at the end).

## Policy

Generator and conduit (and the Conduit Elbow) use native `push_pull`; enabled state and conduit axis travel with the
permutation. Cable, inner corner, bridge, lamp, both redstone adapters, Hologram Pedestal and the neon letters use
native `popped`. A stationary mounted device also drops once when a selected original support departs by piston,
including replacement by a valid support (vanilla dust and torch parity). A departure destroys a whole inner corner;
any other support loss only schedules the normal refresh, which lets an inner corner shrink to a remaining bend.

## Design

- Blocks: every mounted device carries the script component `starstone:piston_support` and
  `minecraft:neighbor_change`: `["all"]` (face mounts), `["down"]` for the Hologram Pedestal (fixed face up). A custom
  component with `onNeighborChanged` on a block without the JSON component would hear all six directions, so it is
  always declared (verifier rule). Generator, conduit and elbow carry neither. JSON owners: hand-written `bridge`,
  `cable`, `lamp`, `redstone_input`, `redstone_output`; generators `build_inner_corner.py`, `make_neon_letters.py`,
  `make_hologram_pedestal.py`; the elbow copies the conduit's base components.
- `scripts/pistonController.js`: `describePistonBlock` (mounted devices only; cubes, timed devices and the Hardlight
  Panel return nothing) feeds the shared `support_neighbor.js` (canonical copy `tools/shared/`, `.\mods sync-shared`):
  an event matters only when a changed direction is one of the device's support cells; a support cell that became
  `moving_block` or a piston head is a departure, otherwise one live read decides; removals run through one
  deduplicated queue and a job (at most 16 per step). Departure removal: `setblock ... air destroy` (native loot),
  placement index, `scheduleAffected`, `queueMutation`. Invalid support: `scheduleAffected` only. The component is
  `{ onNeighborChanged }` only (a surface's own `onPlace` already validates a new device); no random tick, no
  `playerPlaceBlock`/`playerBreakBlock`/`blockExplode` subscription, no records.
- `scripts/pistonRepair.js` (local, not shared): bookkeeping for the cubes the engine moves. On `pistonActivate` it takes
  the head and `getAttachedBlocksLocations()` at sample zero (the attached list is complete then), each cell +-1 along
  the push as candidates, samples every tick until at least ten samples and a stationary piston (cap 40), then for each
  candidate re-records the final block in the placement index (a Starstone kind) or removes the hint, and runs
  `scheduleAffected` + `queueMutation`. Only the head captured: skips to the settle sample. Timeout: releases only
  (indexed validation recovers). `isPending(dimension, position)` is true for candidate cells and their six neighbours
  while a job runs; `cableComponent.js` and `mutationController.js` leave those cells alone.
- Runtime networks, source metadata, masks and saved chunk graphs rebuild from the resulting world state.

## Limits

- Mojang 26.60 notes: at most 100 neighbour events per chunk per tick are delivered and 4,096 queued; no fallback
  (owner decision 2026-12-10). A dropped event loses only a cosmetic pop; the indexed validation (100 ticks, six
  positions, `mutationController.js`) still re-checks support.
- Unavailable chunks and moving blocks read as unknown (nothing happens).
- Power-state changes beside a cable also deliver events ("all" directions); the handler returns before any block read
  (test: 1,000 cables, zero reads). Narrowing per permutation needs an in-game probe first.

## Tests

`tests/piston.test.mjs` (neighbour departure incl. valid replacement, inner corner drop vs shrink, unknown support,
read budget, cube index migration, chains, chunk snapshots, native pop cleanup, pending cells),
`packContract`, `innerCorner`, `neonLetters`, `hologramPedestalPack`, `eventWiring` (JSON directions, one piston
subscription). `.\mods verify starstone`.

## Owner checks (open, 1.26.70)

1. Cable on stone; a piston pushes the stone and another stone takes its place: the cable drops once, the network splits.
2. Powered network; push a generator with a piston: power continues from its new cell.
3. Toggle a large network on and off a few times: no hitch.

## History (script service, 1.26.52 to 1.26.65)

Rollout 2026-10-09 with the shared `support_motion_service.js` (records per attachment, reverse index, piston sampling,
random-tick recovery); the world-load warm-up was removed 2026-11-21 (~24 objects per cable kept alive). Performance
correction 2026-10-11: removing all eight looping [2,2] support timers alone removed the reported lag (qualitative, not a
benchmark; do not attribute it to later electrical optimisations). The 18-case engine probe of the native support recipe
passed; six-direction cube travel was calibrated in game (1.26.52). Reusable lessons:
`.claude/skills/bedrock-scripting/references/performance.md`, `.claude/skills/bedrock-blocks/references/support-and-pistons.md`.
