# Starstone graphics contract

The look: dark navy/gunmetal hardware with blue and cyan energy. Powered surfaces may reach cyan-white; unpowered ones stay
dark blue. Cables, bridges, lamps and adapters mount on full support faces; generator, ore and conduit are full cubes. Every
asset below is [in game] accepted unless a row says otherwise.

## Generators and rules

All art is 16x16 at 1 texel = 1 model unit, made by deterministic generators: edit the script and rerun, never the PNG. All
generators are listed in `tools/generators.json`; `.\mods regen starstone` proves they still give the same bytes.

| Script (`tools/`) | Makes |
|---|---|
| `starstone_art.py` | Shared ramps (METAL navy/gunmetal, STONE dark purple-grey, CRYSTAL, ENERGY_OFF/ON, RED_OFF/ON) and pixel helpers |
| `make_block_art.py` | Every block texture; `LAYOUT` names the texture windows the models sample |
| `make_block_models.py` | Face UVs of the hand-made block models (`assign_uvs`, also used by `build_inner_corner.py`); cube sizes are hand-edited in the geometry files |
| `make_item_art.py` | Item icons |
| `make_pack_icon.py`, `make_letters_pack_icon.py` | The 256x256 pack icons (a render of real blocks over the workspace house-style background, `tools/render/pack_icon.py`; `--sheet` writes a size check to `temp/`); the letters icon is called by `make_neon_letters.py` |
| `make_timed_devices.py` | Spike Trap and Flame Jet blocks, spike entity, model, animations, textures, flame particle ([TRAPS.md](TRAPS.md)) |
| `make_hardlight_panel.py`, `make_hardlight_sounds.py` | Force Field block, model, culling, textures, sounds ([FORCE-FIELD.md](FORCE-FIELD.md)) |
| `make_conduit_elbow.py`, `make_sorter.py`, `make_launch_pads.py`, `make_hologram_pedestal.py`, `make_neon_letters.py` | Elbow, Sorter block ([SORTER.md](SORTER.md)), pads and their particles ([LAUNCH-PAD.md](LAUNCH-PAD.md)), pedestal ([HOLOGRAM.md](HOLOGRAM.md)), letters pack ([NEON-LETTERS.md](NEON-LETTERS.md)) |
| `pbr_spec.json` + the skill's `pbr_mers.py` | Vibrant Visuals material sets (below) |

- **Rules**: light from the top on full cubes. Parts that turn with their support face (cable arms and hubs, adapter arms)
  are shaded symmetrically and their strips are palindromes, so every arm meets its neighbour with a clamp pair at the cell
  edge. Custom geometry renders model X mirrored: the machine frame shared by Generator (vanilla cube) and Conduit (custom
  cube) is symmetric left-right, and adapter emblems are drawn mirrored in the texture.
- **Icon rule (owner)**: a flat device's icon is the top view of the placed block; where that view is unclear the block
  changes, not just the icon. Bridge, Lamp and both adapters are held as flat item sprites: each has a same-ID item with
  `minecraft:block_placer` + `replace_block_item` and its own icon (without one the hand shows the thin block floating).
- **PBR**: every colour texture has a `<name>.texture_set.json` and `<name>_mers.tga`, generated from `tools/pbr_spec.json`
  (each texture names a vanilla look-alike, mostly the redstone family; selectors are palette hex lists). Only powered
  textures glow. Rerun after any colour-texture change; `--check` exits 1 when files are stale.

## Per-asset design

| Asset | Design |
|---|---|
| Ore | Dark purple-grey stone, six blue shards in different directions |
| Block of Starstone | Grainy packed dust (ramp `PACKED`) in powered-energy colours, lit from inside, dark-blue frame, three sparks; rejected looks in [DESIGN.md](DESIGN.md) |
| Generator | Navy machine frame, cut crystal; off = dark gem |
| Force Field on/off | On: bluescale honeycomb, light cyan lines, a two-step ramp to a dark fill with a lighter centre (white nodes rejected); off: the same hexes in dark Starstone blue. Fill scaled to **50 % opacity** (texels with alpha below 235 are fill, `FILL_OPACITY`), blend render method, no face dimming, no ambient occlusion. MERS: only the lines glow (emissive 200, fill 0 and matte) so Vibrant Visuals does not hide what is behind. Two edge strips per state (`edge_h`, `edge_v`) are the sheet's thin sides; the icon is the flat on tile |
| Hologram Pedestal | Gunmetal plate with a dished top, four edge slots with 2 x 1 px lights (magenta clockwise, yellow counterclockwise, dark when off), round crystal lens (dark unpowered, emissive powered), rivets, 14 x 4 x 14. Beam: glowing disc, two rising rings, emitter plate, additive (entity texture 32 x 16). Icon: the lit top seen from above, outlined |
| Conduit ends / sides | Ends: round port with glowing core. Sides: vented casing, the two vent slots in starstone blue (`CONDUIT_VENT`), dim unpowered, glowing powered. `_v` variants have vertical slots; each side face takes the one whose lines run along the axis (permutations checked by `packContract.test.mjs`) |
| Conduit Elbow | No new art: the Conduit's textures per face, the end on both ports, the vents of the face behind a port along the other port's axis, flank faces along the vertical port (north-south on a flat Elbow). Placement hint: 4x4 soft white dot tinted cyan, 80 % opacity, unlit, 0.045 blocks, Vibrant Visuals emissive 64/255 |
| Trap casing (12 states) | The Conduit casing with its four corner rivets replaced by 2x2 indicator lamps (layout: [TRAPS.md](TRAPS.md)); 24 textures with `_v` variants. Vents steel (`STEEL_VENT`), dark unpowered, silver-white armed; Flame Jet vents hold embers (`EMBER`): dark rust unpowered, orange-yellow armed (each vented device has its own colour) |
| Trap backs | The Conduit end's round port (`port()`) in the trap's colour (`STEEL_PORT` / `EMBER_PORT`), dim unpowered, glowing armed; frame notches in tone 1 of the port colour when armed (the back is the only inlet) |
| Spike Trap working face | Frameless brushed iron like vanilla iron, five recessed sockets from `tools/spike_layout.json` (one texture per face family so holes match the spikes). Spikes: five tapered iron spikes from the same layout, generated by script, not hand-made in Blockbench |
| Flame Jet working face / flame | Brushed iron with one round 6x6 nozzle (corners cut, shadowed rim top/left, lit rim bottom/right, dark bore, black throat), one texture for every orientation. Flame: 4-frame 8x32 flipbook, white-yellow core, orange tongue, red wisp, grey smoke; billboards grow along the jet and fade at the end |
| Sorter | `machine_frame()` on every face. Top: energy ring around a dark shaft under a 2 x 2 bar grate. Sides: two chevrons toward the spout, the leading one brighter, turned per orientation while the frame keeps its top light. Spout: square collar, black shaft. Inlet: the Conduit end [owner approved] |
| Launch Pad, Landing Pad | `machine_frame()`; pool contacts at texels 4-5 and 10-11 of each top edge, mirrored so they meet between neighbours in every turn; bottom: the Conduit end. Launch Pad: round thrust plate in an energy ring, two chevrons up the sides, 1-4 white corner lights. Landing Pad: plain inset plate (dark blue when on), three level bars on the sides; sparks: dashes on 12 scattered posts, rising 1 px a frame, shorter and darker with height |
| Cable arms and hubs | 2-wide conductor, clamp pair at each cell edge, 4-fold hub; the Inner Corner uses the same textures |
| Bridge | The cable dot (hub with metal east/west edges, on the north-south lane's material) carries the north-south lane; the east-west arms (4 long) run into two 2x4 port housings beside it, where they go underneath. Rejected: a 6x6 riveted plate (read as a beetle) |
| Lamp | Four-pane lens, contacts lit when powered |
| Redstone Input/Output | 8x8 casing with a 6x6 arrow "->" (shaft in the source colour, head in the target colour, drawn mirrored); arms 4.14 long (window `arm4`); red arm strips in vanilla redstone dust colours. Icons are top views of the placed block |
| Item icons | Crystal: brilliant-cut gem echoing the generator's crystal (the old three-prism fan was "usable, not nice"). Cable: stacked coil with a plug end. Inner Corner: square L bend (a 2:1 floor arm read as a wrong angle). Bridge, Lamp, Dust, Compressed Dust: top views or the lit panel |
| Neon letters | [NEON-LETTERS.md](NEON-LETTERS.md) |
| Pack icon | "Working circuit" render: deepslate-brick room corner, powered Generator, Cable, Inner Corner, lit Lamp on the side wall, one ore block in the back wall |

## Cables and edge joins

- `geometry.tel_starstone.cable`: a permanent `center` bone and four optional `arm_n/e/s/w` bones (bits 1, 2, 4, 8 of
  `tel_starstone:connections`). Arms reach 0.14 model units past the cell edge so adjoining arms meet without a seam, also around
  the outside edge of a support cube. Materials `tel_starstone:cable_off` / `tel_starstone:cable_on`. The four arms of an ordinary
  cable form one joined lane; a four-arm intersection is not an isolated crossing.
- An arm whose neighbour cell (direct or around an outside edge) is in an unloaded chunk keeps its drawn state on a refresh
  (`unloadedArms.test.mjs`); inner corners follow the same rule (`pendingCatchUp.test.mjs`).
- Inner Corner geometry: [INNER-CORNER.md](INNER-CORNER.md).

## Flat devices and full cubes

- Lamp: `geometry.tel_starstone.surface_device`, a thin panel and contacts; a consumer that also carries power between its four
  surface ports.
- `geometry.tel_starstone.bridge`: narrow north-south and east-west lanes to opposite cell edges, electrically isolated, mapped to
  on/off cable materials by `tel_starstone:powered_ns` / `powered_ew`. Bones: `lane_ns` (two 6-long arms), `hub` (the 4x4 dot,
  window `xhub`), `lane_ew` (two 4-long arms, window `arm4`), `body` (two 2x4 port housings, windows `port*`).
- `geometry.tel_starstone.adapter`: a grounded centre box with independently masked blue Starstone arms and red redstone arms;
  unused arms disappear; a blue arm also shows toward an outside edge that wraps to a conductor. Masks must refresh when
  touching blocks change ([ADAPTER-API.md](ADAPTER-API.md)).
- Generator: `tel_starstone:generator_off` while disabled, `tel_starstone:generator` while enabled. Conduit: dark
  `conduit_end_off` / `conduit_side_off` unpowered, bright `conduit_end` / `conduit_side` powered. Light: [DESIGN.md](DESIGN.md).
