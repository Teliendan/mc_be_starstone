# Starstone backlog

## Later (owner, 2026-11-22)

- In-game manual (guide book item or a form opened from an item): power networks, redstone adapters,
  wall placement, inner corners, conduits through walls, bridges for crossings. Wiring rules are not
  discoverable alone; the release notes stay short and the long description lives on the owner's website.
  Refined 2026-11-30 (also recipe unlocks, route and open decisions): [IDEAS.md](IDEAS.md) "In-game manual".

## Next (owner, 2026-11-29)

- Open owner checks, in game only: [TEST-WORLD.md](TEST-WORLD.md) "Open in-game checks" (Force Field, Inner Corner
  and adapter arms after the variant cleanup, neon letters). Spike Trap and Flame Jet accepted (2026-11-29, 2026-12-02).
- Neon letters (optional pack `starstone_letters_bp`): after acceptance delete `tools/neon_probe/` and condense
  [NEON-LETTERS.md](NEON-LETTERS.md).
- Hardlight Panel built 2026-12-02 (M1 `f17e623`, M2 `0e91cfa`, docs/wiki/note in the M3 commit): player name "Starstone Force Field";
  owner check in TEST-WORLD.md (above); design [DESIGN.md](DESIGN.md) "Hardlight Panel". Provisional picks D1-D10 (DESIGN.md)
  count as accepted with the game check unless the owner objects. After acceptance: delete the workspace scratch `temp/hardlight/probe/` (out/, sounds/, art_src/,
  build.py, probe.js, make_sounds.py, load.mjs, mock_*.mjs, plan.md, CHECKS.md, texture_preview.png), `temp/hardlight/art/`
  (make_hardlight_variants.py, sheets, tiles/, notes.md, plan.md, __pycache__/), `temp/hardlight/plan.md`,
  `temp/starstone-sound-build/` if left and `temp/wiki/starstone-preview/`; then name the acceptance commit in DESIGN.md.
- Later: a creative-menu group for the other Starstone items (custom groups work, neon probe 2026-11-30).
- Non-trap device ideas, owner triage 2026-11-30: [IDEAS.md](IDEAS.md) (build: Hardlight Panel, Glow Glass,
  Sorter, Elytra Launch Pad, Fill Gauge, Hologram Pedestal; maybe: Keycard Reader; later: Mob Sensor, teleports).
