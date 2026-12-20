# Starstone status

Release blockers: none known. Open work: the in-game manual ([IDEAS.md](IDEAS.md)).

## Open in-game checks (only the game can settle them)

| Check | How | Why open |
|---|---|---|
| Unloaded middle chunk | Generator in A, line through B, lamp in C; confirm B unloaded with `diagnose chunk <x> <z> <y>`; toggle A: C shows the latest state, B returns without duplicates | Offline only ([CHUNK-SEGMENTS.md](CHUNK-SEGMENTS.md)) |
| Real-tick cost | 1,000-cable line toggled on PC and tablet: time to the far lamp, stutter, watchdog; then 5k and 10k. Lever if the tablet stutters: drop light emission on powered cables | Offline only ([PERFORMANCE.md](PERFORMANCE.md)) |
| Field Manual | Layout on the tablet; long locales (de_DE, pt_BR) fit the notes panel | Works on PC in English [in game] ([MANUAL.md](MANUAL.md)) |
| Sorter: contents | A bundle passes with its contents, from a chest and as a drop in a stream; nothing lost or doubled. Full shulker boxes: owner decision pending | Enchanted tools work [in game] |
| Sorter cost | 30 powered Sorters over a hopper line, PC and tablet | Unmeasured |
| Launch Pad: other devices | 128 blocks on a tablet and for a second player; a world reload or returning chunk does not fire a powered pad | One player on PC confirmed all heights, a lever and mobs; rubber-banding would show only there |
| Landing: multiplayer | A second player lands: no damage, ring and sound | Edge, carpet and horse work [in game] |
| Landing Pad: ring | The landing ring shows at contact (instant emitter), in Creative too, on both pads; the rising ring near, far, at night, in Vibrant Visuals; no crumbs when landing on either powered pad; 8 x 8 powered pads on the tablet | New model and flipbook, cost unmeasured; `onEntityFallOn` in Creative is undocumented |
| Hologram grid on the tablet | Many powered Hologram Pedestals | Client cost of the display entity unmeasured |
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
