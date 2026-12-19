# Starstone status

Release blockers: none known. Open work: the in-game manual ([IDEAS.md](IDEAS.md)).

## Open in-game checks (only the game can settle them)

| Check | How | Why open |
|---|---|---|
| Pistons after the `neighbor_change` redesign | Cable on stone, push the stone and put another in its place: cable drops once, network splits. Push a generator: power continues from its new cell. Toggle a large network: no hitch | 0.7.0, tested offline only ([SUPPORT-MOTION.md](SUPPORT-MOTION.md)) |
| Unloaded middle chunk | Generator in A, line through B, lamp in C; confirm B unloaded with `diagnose chunk <x> <z> <y>`; toggle A: C shows the latest state, B returns without duplicates | Offline only ([CHUNK-SEGMENTS.md](CHUNK-SEGMENTS.md)) |
| Real-tick cost | 1,000-cable line toggled on PC and tablet: time to the far lamp, stutter, watchdog; then 5k and 10k. Lever if the tablet stutters: drop light emission on powered cables | Offline only ([PERFORMANCE.md](PERFORMANCE.md)) |
| Field Manual | Use it: opens on the last sheet; Back/Next wrap; a tab opens its chapter; Close and Esc both keep the sheet; notes scroll; layout on the tablet; long locales (de_DE, pt_BR) fit the notes panel | New JSON UI layout, offline only ([MANUAL.md](MANUAL.md)) |
| Hologram grid on the tablet | Many powered Hologram Pedestals | Client cost of the display entity unmeasured |
| Fixes never re-run | Cable at the loaded-area edge keeps its arm; no stale source state after a toggle; a returning chunk shows the latest state within about 1 s | Fixed after a failed test, not repeated |
| Not run | A redstone clock into a Redstone Input; an old (0.5.0 / 0.6.0) world loads; letters give a clean Content Log with the pack on and off | |
| Optional | World past 2^24 ticks (hologram clock); Conduit Elbow touch tap off-centre; dust bends into a Redstone Output (MCPE-242204; if so close the watch note in workspace `docs/workarounds.md`); partial-block support classification; ore XP 1-5 per break, two quick breaks, `doTileDrops` false; ore generation frequency in a new world; Flame Jet XP when the last burn tick kills; note block under ore plays the bass drum | |

## Known issues and limits

- Other add-ons' blocks can attach to thin Starstone blocks and Force Fields; carpets and signs place on a Force Field.
- No pulse-fidelity promise through large networks; very short pulses can merge.
- Silk-Touched ore smelts without furnace XP. Command removals leave a pedestal hologram until chunk unload.
- Hologram items the game draws as flat sprites lie tilted ([HOLOGRAM.md](HOLOGRAM.md) accepted limits).
- 0.5.0 inner corners and adapter arms were lost on 0.6.0 (release-noted; owner decision: no migration).

## Later

- In-game manual; other unbuilt devices: [IDEAS.md](IDEAS.md). Crystal Kiln: [DESIGN.md](DESIGN.md).
