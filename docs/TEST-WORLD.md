# Repeatable in-game acceptance checklist

Status: **partly run by the owner** (details in "Owner results" at the end). Accepted in
game: six-face placement, art readability, piston policy, explosions, strong redstone output,
support input, mining and new-chunk ore distribution (2026-09-29); sustained, placed-beside
and observer-pulse input, quick mining with Mending (2026-10-25); the 16x16 art and the
side-contact fixes (2026-10-26). Fortune and Silk Touch drops and no furnace XP accepted 2026-11-22 (1.26.63). Still open: the unloaded-middle sequence (gate 7.6) and 1k/5k/10k real-tick budgets. Node results do not establish game
compatibility.

Use a disposable creative world with both development packs. Record game version,
experiments, simulation distance, pack UUIDs and Content Log before testing.
Do not alter existing survival worlds for these checks. Give cable using
`/give @s starstone:cable_item`; other electrical blocks use their block IDs.
Use `/scriptevent starstone:diagnose` at each checkpoint. `rebuild_nearby` repairs
a 17x9x17 seed volume; connected loaded components can extend beyond it.

## Placement and shapes

1. Build stone supports exposing floor, ceiling, north, south, east, and west
   faces. Place cable, bridge, lamp, redstone_input and redstone_output against
   every face. Each must sit on its support, show the correct orientation and
   retain transparency. Repeat on every face of a Generator: each device must
   mount. Placement on a cable, bridge, lamp or adapter must fail. Break each
   support; the device drops once.
2. On a stone floor, construct isolated cable, endpoint, straight, elbow, T and
   four-arm intersection using neighboring cable cells. Repeat against a wall
   and ceiling. Place one neighbor at a time in each direction. Only that arm
   must appear, touching the central hub and extending to the cell edge without
   gaps or repeated mini-cables. If a direction reverses, look at the cable and
   run `/scriptevent starstone:diagnose cable`. Record its coordinate, reported
   mount face and mask, plus the neighbor coordinate and a screenshot. The
   ordinary four-arm crossing
   joins every arm.
   Then put one cable on the top and another on a side of the same solid cube.
   Their arms should meet around the outside edge and conduct in either
   direction. Repeat with the cube at a chunk border and after breaking one side.
   Repeat with a lamp, a bridge and an output adapter on top instead of the top
   cable: each must light or carry power from the side cable.
   Lay a horizontal conduit fed from a generator at one end. At its other end,
   run a floor cable away from it: the cable's arm must reach into the conduit
   end and carry power. Replace that cable with an Inner Corner laid over the
   conduit end (floor + conduit end face) and a floor cable beyond it: power
   must pass. A floor cable beside the conduit's side must not connect.
   For an inside edge, craft an Inner Corner from two Cables and place it into
   the empty cell between a floor and wall (or two walls). Its traces must
   join the adjacent cable runs. Also make a one-block hole with a solid floor
   and four solid walls, then place the corner in that cell. Run cable to its
   floor and multiple wall faces; they should form one powered network. Remove
   any selected support: the corner should drop once and disconnect the line.
   Check placement at a chunk boundary too.
3. Cross two lines with a bridge in the shared cell. Put a generator at each
   line's start and lamp at each end. Toggle separately: only the corresponding
   lane and lamp change. The compact bridge body must touch its support and
   resemble the bridge texture rather than floating wires. Both lanes must be
   dark when off, and only the powered lane should glow. Break the bridge and
   verify both paths disconnect.
4. Put a conduit between a source and lamp in X, Y, then Z alignment, placing
   it like a piston: from beside it for X or Z, from right above or below for Y. Only its opposite end faces conduct;
   a surface device touching a perpendicular conduit side must not connect.
   Toggle the source: unpowered Conduit ends and Generator faces must be dark
   blue, with no bright powered graphic retained.

## Loaded topology and mutation

5. Make generator—cable—cable—lamp at `(0,64,0)` through `(3,64,0)`, on stone
   at Y63. Repeat with lamp last, generator last and cable last. Toggle rapidly;
   all nodes must settle to the final source state.
   Extend the line across at least three loaded chunks and break a middle cable:
   the distant lamp must switch off. Compare the first and 257th cable when
   powering a long line; the lamp should respond before the full visual wave
   finishes.
6. Add a second generator at the lamp end. Either source on keeps the lamp on;
   both off turns it off. Disconnect each source independently.
7. Join a powered and an unpowered line with one cable. Both become powered.
   Remove that cable; each side recomputes its own source state.
8. Build a rectangular cable loop with a generator and a lamp on opposite sides.
   Remove one edge (lamp stays on), then the opposite edge (lamp turns off).
9. Explode TNT beside several middle cables and a surface support. Surviving
   components must split correctly, masks refresh and unsupported devices drop.
10. Try a normal and sticky piston against every electrical block. The declared
    policy is `push_pull` for generator/conduit/ore and `popped` for mounted
    devices. Move a vanilla supporting block away from a surface device: settled
    piston handling must drop it once even when a valid support replaces it.
    Check the original/destination electrical indexes and both networks;
    bounded periodic validation must also recover current unsupported devices
    and repair their networks. Periodic delay scales with indexed-position count
    and the diagnostic validation budget; piston events have their own local queue.
11. Replace an indexed middle cable with air using `/setblock`. After periodic
    validation reaches it, its placement hint and runtime ownership disappear,
    and disconnected lamps turn off. Place unknown circuits with commands and
    use `rebuild_nearby` to register them; no broad recurring scan is promised.

## Persistence and actual chunk loading (gate 7.6)

12. Save/reopen beside the first circuit. Initial-spawn recovery reconstructs
    the spawn section once; a respawn does not start another scan. Repeat at a
    substantially different Y level and in another dimension.
13. Build a line from X0 through X47 at Y64/Z0: generator in chunk A (0,0),
    cables through B (1,0), lamp in C (2,0). Visit the entire line so all positions
    and segments are indexed, then diagnose and confirm power.
14. Arrange players/simulation distance so B actually unloads; confirm using
    `/scriptevent starstone:diagnose chunk 1 0 64` from the same dimension.
    A visual impression or distance alone is not evidence of unloading.
15. Toggle the source in A while B is confirmed unloaded. Visit/load C and
    confirm its lamp receives the latest state. Reload B and confirm no duplicate
    segments or phantom sources. Repeat with the source off, save/reopen, and
    with a removed boundary cable before unloading. A returning chunk shows the latest state
    within about 1 s (pending writes are re-applied every 10 ticks; was up to 5-10 s).
16. If simulation rules cannot keep A/C observable while B unloads, record that
    limitation. Run the equivalent sequence: index all, leave B/C unloaded,
    toggle A, save/reopen, visit C, then B. Record exact observations and diagnose
    output. Do not call an adjacent-loaded-chunk test unloaded continuity.

## Redstone adapters

17. Put each input on a solid support and cable it tangentially to a lamp. Supply
    redstone to the support: 0→1 turns Starstone on, 15→0 turns it off, and 1→15
    produces no extra binary transition. Repeat all six faces, then power
    adjacent redstone dust/device while the support remains unpowered. A nearby
    generator or cable must connect to the adapter's Starstone network. Only
    touching blue Starstone and red redstone arms should be visible; the center
    box must remain grounded without stray side fragments.
18. Power an output from a Starstone generator. Its supporting block must be
    strongly powered at 15 when on, and 0 when off. Check floor, wall, ceiling
    and all surrounding faces: the output now directly serves touching redstone
    neighbors on all faces.
19. Remove/unload an input or its support; no bogus source transitions or errors
    should appear. Input is native-callback driven; the diagnose adapter counts must not
    grow with the cable count.

## Survival, resources, and release

20. Give Dust, Crystal and Ore; check names/icons and storage. Switch to Survival
    before testing drops (Creative mining intentionally drops nothing). Mine
    hand-placed ore with hand, wooden/stone/gold picks (no drops), then iron,
    diamond and netherite picks. Verify 2–4 Dust without Fortune, increased
    Fortune yield, and exactly one Ore with Silk Touch. See SURVIVAL.md for the
    implemented Fortune formula and generation tuning. Break time follows the
    native redstone-ore profile (VANILLA_PARITY.md "Block materials"); compare it with redstone ore.
21. Search only newly generated Overworld chunks in both the general Y -64..15
    and deep Y -96..-32 ranges. Record sampled chunk count, ore count/heights,
    exposed ore and replacement blocks; compare a redstone sample from the same
    chunks. Existing chunks must not be retroactively populated.
22. Craft every recipe in SURVIVAL.md and confirm counts, icons and dependence
    on mined material. Feed Compressed Dust through a hopper into a vanilla
    furnace, fuel from the side and extract Crystal from below.
23. Test 1,000, 5,000 and 10,000 cable nodes separately. Record real rebuild ticks,
    power-update ticks, queue peaks, dynamic-property bytes and watchdog/Content
    Log messages. Offline PERFORMANCE.md measurements are algorithm evidence only.
    Since 2026-11-12 power visuals are written by one engine-paced job (one read and at most
    one write per step, no fixed per-tick budget): on a straight 1,000-cable line with the
    generator at one end and a lamp at the other, toggle the generator and note the time until the
    far lamp and the last cable change and any stutter or Content Log watchdog warning, on PC and
    on the tablet. The far lamp changes first. If the tablet stutters the next lever is dropping
    `minecraft:light_emission` on powered cables (not done).
24. With debug off, normal placement, walking and source toggles produce no chat
    spam or Content Log warnings/errors. Recheck floor/wall/ceiling textures in
    bright and dark conditions. Both packs should show the new crystal-circuit
    icon. All messages and item names must resolve.

## Spike Trap (built 2026-11-29, Bedrock 1.26.65; DESIGN.md "Timed devices and the Spike Trap")

25. Craft (2 per trident). Place it from beside, from above and from below: the spike face points back at you,
    as a piston's head would, and its holes match the spikes. Power through a side, top or back face: it strikes; a cable or lamp in front
    of / on the spike face does not connect. Corner lights: dim unpowered, bright powered; using a casing face steps (the spike face does nothing)
    quick/normal/slow magenta, then yellow (one, two, three white lights filling clockwise after the magenta/yellow corner, also on top and bottom faces).
26. Rhythm: same-setting traps strike together; yellow strikes halfway between magenta. Quick magenta
    plus quick yellow on one zombie: do both hits land (10 ticks apart)? If the second never hurts,
    report it (quick then becomes 24 ticks).
27. Chamber of 4-6 traps on one space: one combined hit per beat (six traps kill a zombie in one beat; one trap takes about six strikes).
    XP and player-kill drops with a generator you switched on; none via a Redstone Input only; looting
    on your weapon applies; you yourself are hurt without being named.
28. Front cell: water stays and spikes go through; flowers (Lothlorien too), grass, torches, crops pop with
    drops; stone, fences and glass stop the spikes.
29. Two traps aimed at one space: each shows its own spikes, both strike, no spike starts before it has
    retracted. The first strike after power-on shows spikes (not only the sound). Settings change while powered.
    Spikes vanish at once when the trap is broken or blown up; switching the generator off leaves no
    spikes behind. Fly about 200 blocks away and back with an armed trap: one set of spikes, still striking
    (`/testfor @e[type=starstone:spike_trap_display]` counts them). Leave and re-enter: still works.
30. A piston does not move the trap. No Content Log warnings while traps run.

## Hardlight Panel (M1, built 2026-12-02, Bedrock 1.26.65; IDEAS.md "Hardlight Panel")

Use a new throwaway creative world: the probe blocks (`hl_probe_*`) are unknown now. This is the first real build:
block, art, sounds, recipe and live one-way panel groups. Known M1 limit (D8): after re-entering the world a wall follows
its power only once something next to it changes or after `/scriptevent starstone:rebuild_nearby` near it (M2 removes this).

31. Recipe: 8 glass panes around 1 Crystal give 8 Hardlight Panels; the recipe shows after you pick up a Crystal. The item
    is in the Items tab, named "Starstone Hardlight Panel", with the honeycomb icon.
32. Six facings: place one panel looking at each of the six directions; the sheet sits on the side nearest you. Outline,
    sheet and collision agree (walk into the on sheet, look at the outline from both sides).
33. Generator -> cable into a wall of panels: the wall turns on (solid, light 6) with one "bzzt"; switching the generator off
    gives one "fzzt" and the wall is passable. Feed a wall separately by a Conduit end, a touching Generator and a Redstone
    Input with a lever. A wall placed fresh next to a powered feeder starts off and turns on at once.
34. One-way: two separate networks (each with a generator) feed one wall. Either one on turns the wall on; the other network's
    lamp stays dark, and nothing behind the wall lights. Both off: wall off. A conduit's side does not feed a panel.
35. Nothing mounts on a panel, on or off: Starstone cable, lamp, torch, button, lever, rail, redstone dust. A click on its side
    must not attach anything.
36. Water gate (as probe round 3): off panels let water flow through, on panels stop it from all six sides, and a panel that
    switches on drains its water. Also empty a water bucket onto an ON panel and report what happens (water inside it or not).
37. Pistons cannot move a panel; TNT breaks it and it drops; mining takes the Generator's time and drops itself.
38. Seams: a flat wall, a bridge between two walls and an L-corner show no hollow gaps between touching panels; panels on
    different sides of one cell look right.
39. Break the feeding cable: the wall goes off with one "fzzt". Break a middle panel of a long wall: the half that lost its feed
    goes off, the fed half stays on.
40. Big wall: a wall of about 200 panels (for example 20 x 10) fed by a generator switches on and off with one sound and no hitch
    on the PC; report how it feels. Place a panel into an on wall: it turns on with one "bzzt" of its own.
41. No Content Log warnings or errors while doing all of the above.

## Hardlight Panel (M2, built 2026-12-02, Bedrock 1.26.65)

M2 adds chunk persistence: panels are saved in chunk snapshots, so a wall follows its power after you re-enter the world,
across chunk borders and when a chunk unloads. Worldgen is untouched (no new world needed; existing M1 panels are indexed
again when their chunk is rebuilt).

42. Re-enter the world with a powered wall (fed by a generator through a cable) and a wall fed by a Redstone Input with a
    lever. Without touching anything the walls are in the right state. Then switch the generator or the lever: the wall
    switches with sound, no `rebuild_nearby` needed.
43. Chunk unload: build a wall in one place with its generator, fly about 300 blocks away, toggle nothing, come back: the
    wall is in the state its feeder has (silently). Fly away with the generator loaded but the wall far away, toggle the
    generator, return: the wall already switched, with no sound for the chunk that was away.
44. A wall that crosses a chunk border (F3 shows the chunk edge; a 20-wide wall always does) fed at one end: the whole wall
    switches together, one sound, also after re-entering the world.
45. A feeder in another chunk: put the generator and cable in one chunk and the wall in the next. Toggle, re-enter and
    toggle again: the wall follows. Break and replace the feeder cable: the wall turns off, then on.
46. A big wall (about 200 panels, 20 x 10) switching: no hitch on the PC, one sound; the panels switch before the cable
    network behind them. Optional measurement: `.\mods diag starstone <version> --deploy`.
47. `/scriptevent starstone:diagnose` while looking at a panel: a "panelGroups=... feeders=... logicalPanelGroups=..."
    line and a "panel group: N panels, N feeds, powered yes/no" line.
48. Optional: a wall whose feeder chunk is unloaded while the generator is toggled by another route (Redstone Input with a
    lever far from the wall): the wall follows when its chunk is loaded.
49. No Content Log warnings or errors.

## Owner results

Bedrock 1.26.52 unless noted. Everything not listed here is unrun.

| Date | Result |
|---|---|
| 2026-09-29 | Accepted: six-face placement and final art readability, piston policy and explosions, strong redstone output and support input, mining and new-chunk ore distribution. Pack load accepted; Content Log/version details not needed. |
| 2026-10-25 | S1 sustained/reloaded input, S2 placement beside a powered source, S3 observer pulse, S5 quick mining breaks with Mending: owner PASS. S4 summoned XP orb: the native orb awards exactly 1 XP (no ore reward refactor in that pass). Input/output floating outside the hand: fixed with same-ID native block-item replacements using the existing inventory sprites; owner accepted ("Rest is OK"). Full graphics revision deferred, done on 2026-10-26. |
| 2026-10-26 | After the 16x16 art redo (commit `7aa74ca`) the owner said "The graphics as such is OK". Fixed and re-tested the same day (commit `f7e6283`; "Fixed, I like it."): Bridge and Lamp float in front of the player (same-ID block-item replacements with new icons, as for the adapters); a floor cable beside a horizontal conduit's end now extends its arm and takes power (a full block's world port facing a surface arm is a contact: `hasReciprocalPort`, live graph and saved segments); an inner corner laid over a conduit end now carries power (`innerNeighborAllowed`, `neighborContactsFace`); a lamp on a block with a cable on its side connects (every one-face device wraps outside edges: `wrapFaces`, `outerArmMask`; adapters draw their blue arm toward the edge); the adapter emblem reads "->" not ">>". A conduit side still never connects. `tests/sideContacts.test.mjs` covers each report (each failed before the fix). |
| 2026-11-22 | Bedrock 1.26.63: item 20 Fortune gives more Dust and Silk Touch keeps the Ore block: PASS. Smelting the Silk-Touched Ore in a furnace gives Dust and no furnace experience: confirmed, a documented limitation, not a bug. |
| 2026-11-29 | Spike Trap (1.26.65, after `ba5d502`): speeds, magenta/yellow phases, two traps on one space, settings while powered and the clockwise corner lights work. Earlier the same day: wrong spike-face holes, settings dead while powered, first strike only a sound and shared spikes, all fixed. Later: quick magenta + yellow both hit (zombie dies after 5 hits) and after flying 300 blocks away and back the trap still works. Owner accepted the block. |

Full text of the retired feedback notes: git `1492493` (`docs/TEST_FEEDBACK_2026-10-25.md`,
`docs/TEST_FEEDBACK_2026-10-26.md`).
