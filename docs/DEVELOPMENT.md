# Starstone: development

Public entry point (linked from the mod README): pack layout, generators, commands and test-fixture notes. Index of all
docs: [README.md](README.md). Open checks and known issues: [TODO.md](TODO.md).

| | |
|---|---|
| Packs | `starstone_bp/` (JSON + Script API in `scripts/`) and `starstone_rp/`, namespace `tel_starstone:` (was `starstone:` up to 0.7.0; saved worlds: workspace `tools/migrate_world.py`). Optional `starstone_letters_bp/` (neon letters: data only, depends on `starstone_bp`, art in the shared `starstone_rp`) |
| Script API | `@minecraft/server` 2.12.0, min engine 1.26.70 (`starstone_bp/manifest.json`) |
| Redstone input | native `onRedstoneUpdate` callbacks, not polling ([ADAPTER-API.md](ADAPTER-API.md)) |
| Build | `.\mods package starstone` from the workspace; `.\mods deploy starstone` |

## Layout

- `tests/`: Node suites (`node tests/run.mjs`) with a `@minecraft/server` shim in `tests/shims/`; `wiki/`: player-facing records;
  `localization/`: the nine-locale catalog ([LOCALIZATION.md](LOCALIZATION.md)); `changes/`: change notes.
- `tools/`: every generator, listed with its outputs in `tools/generators.json`. Rerun a generator instead of editing its output;
  `.\mods regen starstone` proves the generators still give the same bytes (`--only <name>` for one). Roles: [GRAPHICS.md](GRAPHICS.md).
  - Generators that write the same shared files (`blocks.json`, atlases, catalog) declare `after` in `generators.json`; `regen` runs
    them in that order.
  - The generators each own a block family: `make_timed_devices.py` ([TRAPS.md](TRAPS.md)), `make_hardlight_panel.py`
    ([FORCE-FIELD.md](FORCE-FIELD.md)), `make_sorter.py` ([SORTER.md](SORTER.md)), `make_launch_pads.py` ([LAUNCH-PAD.md](LAUNCH-PAD.md)), `make_hologram_pedestal.py` (`DECISIONS` dict at the top, constants in
    `hologram_calibration.json`; [HOLOGRAM.md](HOLOGRAM.md)), `make_conduit_elbow.py`, `build_inner_corner.py`
    ([INNER-CORNER.md](INNER-CORNER.md)), `make_neon_letters.py` ([NEON-LETTERS.md](NEON-LETTERS.md)). Most have `--check`
    (rebuild in memory, exit 1 on a difference).
  - Names are catalog entries, not generator output.

## Commands

From the workspace root: `.\mods verify starstone` (shared verifier + every regression suite; `--suite <name>`, list with
`.\mods suites starstone`; suite map in [VERIFICATION.md](VERIFICATION.md)), `.\mods deploy starstone`, `.\mods brief starstone`,
`.\mods regen starstone`. Offline stress: `node tests/stress.mjs`. In game: `/scriptevent tel_starstone:diagnose`,
`diagnose chunk <x> <z> <y>`, `rebuild_nearby` ([DESIGN.md](DESIGN.md)).

## In-game test worlds

Use a disposable creative world with the packs; give a cable with `/give @s tel_starstone:cable_item` (other blocks use their
IDs); run `/scriptevent tel_starstone:diagnose` at each checkpoint; check the Content Log. Do not use a survival world. Creative
mining drops nothing: switch to Survival for drop checks. Worldgen needs a new world.

## Test fixture notes

- `tests/runtimeFixture.mjs`: `withState` throws on a state key the permutation does not have, so a new block needs its
  default states in `put()` (and the shim's `cornerDefaults`) before a test can place it.
- A sliced job's promise (for example `discoverNetwork`) settles only while `drain()` runs: a test that awaits it first
  deadlocks; start the job, `await drain()`, then read the promise (`settle()` in `hardlightPanel.test.mjs`).
- A new block fails the `manual` suite until the Field Manual covers it: [MANUAL.md](MANUAL.md), "A new block".
- A new custom component id needs its `registerCustomComponent` in the same step: the verifier fails `verify --quick` on a block
  that names a component nothing registers.
- A random full-build equivalence test (build a world piece by piece, compare with one full build) finds links kept beside the
  adjacency graph that nobody rebuilds when a segment's own contacts change (`hardlightPanelChunks.test.mjs`).
