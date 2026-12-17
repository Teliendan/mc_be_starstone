# Redstone adapters (Redstone Input and Output)

The only bridge between vanilla redstone and a Starstone network; code `redstoneAdapters.js`. Both blocks are block format
1.26.70 with an explicit `use_liquid_clipping: true` (do not drop it) and use no experimental features, no `firstUpdate`,
no beta API.

## Output

- `minecraft:redstone_producer` gives 0/15 on all six connected faces. The canonical strong face is down, toward the
  mounting support; `transform_relative: true` rotates it with wall and ceiling mounts.
- Network write budgets are unchanged ([PERFORMANCE.md](PERFORMANCE.md)); writes coalesce newer levels, so there is no
  pulse-fidelity promise through large networks ([VANILLA_PARITY.md](VANILLA_PARITY.md) known limits).

## Input

- Base `minecraft:redstone_consumer {min_power: 0, propagates_power: false}`. The shared `tel_starstone:surface` component's
  `onRedstoneUpdate` hook forwards the received power to the adapter controller: positive = on, zero = off. A change from
  one positive level to another is not a transition.
- **Callbacks are the only power authority.** Deduplication is against the committed state, not the previous tick's power.
  Only the signal the engine delivers to the block counts: a powered neighbour alone no longer turns the input on (the older
  "maximum of six neighbours" rule is gone). The durable `sourceChanged` owner and the loaded-network fallback remain.
- Starstone power never writes the input's source flag (no feedback through its own visual state). An unavailable support
  keeps the previous state.
- **Initial read**: a newly tracked input (load, placement, network discovery; not a first callback) gets one deferred
  `block.getRedstonePower()` read. Diagnostics report `initialReads`.
- **Periodic pass**: every 100 ticks known inputs are queued, 32 per deferred run, for a visuals-only refresh of the contact
  masks. It never reads or commits power. Stale loaded entries are dropped; the timer stops when no input is tracked. There
  is no neighbour-power fallback, per-tick service or world scan.
- Topology is not rebuilt per edge. No native passthrough, conductor or producer is added to the input. Mounting guards,
  water behaviour, shapes, ports and saved identifiers are unchanged.

## Looks and states

- The adapter's emblem is a conversion arrow, not a placement direction. Red `tel_starstone:powered` (redstone side) and blue
  `tel_starstone:star_powered` (Starstone side) are independent.
- Arm edges (`adapterArms` / `withAdapterArms`): each of the four edges shows nothing, a blue arm or a red arm
  (`arms_ne`, `arms_sw` of 9 values each). **Blue wins an edge that meets both**: only an outside-edge wrap beside a
  redstone part can produce that, and both arms are the same box (they z-fought).
- Permutations: Input 9 x 9 x 2 x 2 x 6 faces = 1,944; Output 9 x 9 x 2 x 6 = 972 ([NEON-LETTERS.md](NEON-LETTERS.md) budget).

## Compatibility

- Adapters placed in 0.5.0 worlds may lose their arms (release-noted in 0.6.0; owner decision: no migration). Saved identifiers are otherwise
  unchanged.

## Redstone toggling a Generator

Not an adapter: the Generator is its own `redstone_consumer` ([DESIGN.md](DESIGN.md)). Owner in game: button, lever and
observer pulse flip it once each; placed beside a lit lever it stays enabled; dust is still powered through the casing
(`propagates_power: true`); a piston push into a powered position does not flip it. Untested: a redstone clock into a
Redstone Input.
