# Verification: suite map

Feature suites are registered in `tests/suites.json` (one per test file, some files shared); list them with
`.\mods suites starstone`. Run one while iterating (`.\mods verify starstone --suite <name>`) and the full run before
hand-over. `.\mods brief starstone` is the docs index.

The shared verifier is `.claude/skills/bedrock-lookup/scripts/verify_addon.py`; it stays generic (no Starstone IDs or rules in
it) and runs the project runner `tests/run.mjs` through `--regression-tests`. Its negative fixtures are permanent in
`tools/verification/test_verify_addon.py`. Node is required because scripts are parsed as modules. Manual extra:
`node tests/stress.mjs` ([PERFORMANCE.md](PERFORMANCE.md)); `tests/mutation-check.mjs` is a deliberate mutation experiment
(a wrong mounting-plane edge in an isolated copy must be rejected by the graph suite), not a regression runner.

## What guards what

| Error class | Suite or check |
|---|---|
| Malformed JSON/JS, invented components, bad loot/light/item shapes, display_name, block_placer format floor, loot `count` on entries, nested `match_tool`, `query.is_valid()` bone visibility, geometry/bone/UV-material references | shared verifier (generic checks and fixtures) |
| Block component registered but not wired by main; startup, placement, interaction, break, script-command dispatch | `event-wiring` |
| Cable masks and arms (16 masks, six mounting rotations, hub UV), powered/off art, lamp transparency, conduit face bindings, pack icons | `cable-visual`, `cable-direction-regression`, `visual-geometry`, `adapter-visual`, `pack-contract` |
| Contacts: six faces, devices, generators, side contacts, outside and inside corners | `integration-regression`, `side-contacts`, `outer-corner`, `inner-corner`, `support-connections`, `geometry-tables` |
| Bridge lanes (discovery, isolation, short circuit) | `network-runtime`, `network-split`, `geometry-tables`, `power-budget` |
| Support removal, drops, splits, placement guard | `support-policy`, `placement-guard`, `network-split`, `integration-regression` |
| Rapid toggles, stale writes, unload between plan and write, 32-node planning, 16-write callbacks, backpressure | `power-budget`, `generator-toggle`, `integration-regression`, `dirty-queue` |
| Placement hints, restart, corruption, oversized properties, failed writes | `persistence`, `repair` |
| Chunk segments: reciprocity, paging, restart, corrupt pages, rollback; A-B-C metadata paths, stale metadata, revision rejection | `chunk-segments`, `segment-graph`, `chunk-controller`, `stale-metadata` |
| Explosion batching, command replacement, bounded validation, pistons | `mutation`, `piston` |
| Rebuild/diagnostics: restored networks, concurrent rejection, 2,601-position maximum scan, player filter | `diagnostics`, `event-wiring`, `repair` |
| Redstone adapters: six supports, 0/1/15 transitions, unloaded retention, source-state protection, native callbacks | `redstone-adapters` |
| Ore loot (exclusive Silk/Fortune branches, no-tool context, decay), harvest gate tiers, tool wear, ore XP | `ore-loot`, `harvest-gate`, `harvest-wear`, `ore-experience` |
| Recipes, unlocks, precursor, no amethyst gate | shared verifier (every recipe shaped, unlocks) |
| Force Field: block/pack contract (12 permutations, boxes, culling, water rules, materials), one-way groups (placement, removal, two feeders, sound count, water drain) | `hardlight-panel` (`hardlightPanelPack.test.mjs`, `hardlightPanel.test.mjs`) |
| Force Field persistence: panel segments, feeds, feed links, logical power, chunk return, random full-build equivalence | `hardlight-panel-chunks` |
| Force Field per-call budget (400-panel wall beside a 2,024-cable network) | `hardlight-panel-budget` |
| Hologram Pedestal: network by the Lamp rule (fixed mount face, descriptor, walk, break split, support, placement hook, pistons, chunk segments, outer-edge wrap, power-switch callback) | `hologram-pedestal-network` |
| Hologram Pedestal: use, cycle, clear, power off and on, adoption without doubles, removal paths, stale key, unknown item, hold-style rule | `hologram-pedestal` |
| Hologram Pedestal pack: 16 permutations, boxes, powered components, light, recipe, catalog position, display properties, client constants equal `tools/hologram_calibration.json`, geometry chain, names | `hologram-pedestal-pack` |
| Hologram Pedestal world clock (rings, bob, flicker): float32 mirror above 2^24 ticks, two entities in step (inferred; above 2^24 ticks not checked in game) | `hologram-clock` |
| Sorter: orientation, single inlet, filter rule, sources and targets, moves without loss or doubles, speed, lifecycle, 48 state combinations, recipe | `sorter` |
| Launch Pad, Landing Pad: one pool in any mix, nothing joins at a side (live, arms, saved segments), bottom socket, split and rejoin; who is launched and when, heights, late catch-up, landing cases, recipes, states, field model | `launch-pad` |
| Conduit Elbow: 12 bends and their textures, recipe and name; a Z route, side refusal, back contacts, cable arms, saved segments, piston identity; four-zone placement, centre fallback, click matching; the held-item hint | `conduit-elbow` |
| Broken tests or a silently failed child process | the verifier runs the runner and fails on nonzero or timeout |

## Limits

Static registration analysis cannot prove computed IDs, aliases or startup execution; the verifier warns when dynamic
registration is present, and the runtime suites check the real wiring. A pass does not prove in-game behaviour, rendering,
partial-block support, bridge back-contact lane policy (a design choice), unloaded-chunk continuity or safe network sizes:
those are the open checks in [TODO.md](TODO.md).
