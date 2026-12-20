# Starstone status

Release blockers: none known. Open work: the in-game manual ([IDEAS.md](IDEAS.md)).

## Open in-game checks (only the game can settle them)

| Check | How | Why open |
|---|---|---|
| Pistons after the `neighbor_change` redesign | Cable on stone, push the stone and put another in its place: cable drops once, network splits. Push a generator: power continues from its new cell. Toggle a large network: no hitch | 0.7.0, tested offline only ([SUPPORT-MOTION.md](SUPPORT-MOTION.md)) |
| Unloaded middle chunk | Generator in A, line through B, lamp in C; confirm B unloaded with `diagnose chunk <x> <z> <y>`; toggle A: C shows the latest state, B returns without duplicates | Offline only ([CHUNK-SEGMENTS.md](CHUNK-SEGMENTS.md)) |
| Real-tick cost | 1,000-cable line toggled on PC and tablet: time to the far lamp, stutter, watchdog; then 5k and 10k. Lever if the tablet stutters: drop light emission on powered cables | Offline only ([PERFORMANCE.md](PERFORMANCE.md)) |
| Field Manual | Use it (also the new Sorter and pad sheets): opens on the last sheet; Back/Next wrap; a tab opens its chapter; Close and Esc both keep the sheet; notes scroll; layout on the tablet; long locales (de_DE, pt_BR) fit the notes panel | New JSON UI layout, offline only ([MANUAL.md](MANUAL.md)) |
| Sorter: basics | Opens with 9 slots and the title "Sorter Filter"; samples survive power changes and reload, drop on break. Placed on a floor: inlet on the side away from you. The chest under it opens | New, offline only ([SORTER.md](SORTER.md)) |
| Sorter: catching | Over a running hopper line and under a water stream (also on ice): does any matching item slip past? Lever: `BEAT`, `ITEMS_PER_BEAT` in `sorter.js` | Hopper and stream timing only the game shows |
| Sorter: machines | Furnace under the spout (ingredient, keeps cooking while it is being filled) and beside it (lava bucket; Lothlorien's mallorn planks and door); brewing stand both ways | Slot writes into a working furnace: offline only |
| Sorter: extras | Put a stack into a filter slot: all but one leave; chest full: the slots fill to 64 and drain again when there is room, also with the filter open on screen | Script writes into an open custom container |
| Sorter: boats and carts | Fills and empties a chest boat, chest minecart and hopper minecart, standing and passing, also a boat half over the edge | Hitboxes and entity locations from the vanilla files |
| Sorter: contents | A full shulker box and a bundle pass with their contents, both from a chest and as drops in a stream (different API calls); worn, enchanted and named tools unchanged; nothing lost or doubled | Offline mock only |
| Sorter: vanilla neighbours | A hopper under or into the Sorter neither takes nor adds samples; a hopper line beside it is not locked | Documented before 26.70 |
| Sorter cost | 30 powered Sorters over a hopper line, PC and tablet | Unmeasured |
| Launch Pad: other devices | 128 blocks on a tablet and for a second player; a world reload or returning chunk does not fire a powered pad | One player on PC confirmed all heights, a lever and mobs; rubber-banding would show only there |
| Landing: edge cases | On the edge, on a carpet, on a horse, in multiplayer: no damage, ring and sound | Plain landings confirmed |
| Landing Pad: ring | The landing ring shows in Creative too, on both pads; the rising ring near, far, at night, in Vibrant Visuals; no crumbs when landing on either powered pad; 8 x 8 powered pads on the tablet | New model and flipbook, cost unmeasured; `onEntityFallOn` in Creative is undocumented |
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
