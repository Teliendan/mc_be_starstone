# Launch Pad and Landing Pad

`tel_starstone:launch_pad` throws players and mobs up (elytra start, jump pad, mob launcher); `tel_starstone:landing_pad` takes
away fall damage. Script `scripts/launchPad.js`, generator `tools/make_launch_pads.py`, textures `launch_pad_*`, `landing_pad_*` in
`tools/make_block_art.py`, suite `launch-pad`. Heights, jump and power-on launches, mobs and landings work [in game]; open checks in [TODO.md](TODO.md).

## Rules (owner decisions)

- **Launch**: when a player standing on a powered pad jumps, and once when its network switches on. A pad that catches up on power
  in a returning chunk stays still (`late` in `deviceSwitched`).
- **Who**: every player and mob whose box touches the pad. Not dropped items, armor stands, flying or spectating players; a rider goes
  with the mount. Across two pads one push: the pad nearer the player's centre decides.
- **Heights** 8 / 32 / 64 / 128 blocks (next floor, tower, long flight, above the clouds); using the pad cycles them. 1-4 white corner
  lights, filling clockwise. New pads: 8. All four work in one push [in game].
- **Landing**: a powered pad of **either** kind cancels fall damage for players and mobs, with a ring and a soft sound. Any overlap
  counts; a carpet or slab on top does not matter, a full block does.
- **Power**: one socket, in the bottom (the traps' back rule, [TRAPS.md](TRAPS.md)). Touching pads of both kinds are **one pool**
  through their sides; two networks feeding one pool join. Cables, conduits and generators at a side never connect.
- **Look**: the pool contacts on the edges light up when on and sit **off the centre**, where a cable would arrive, so nobody expects
  one to connect. Landing Pad: a plain plate, so the Launch Pad's white corner lights stand out in a mixed floor;
  while powered one ring a time starts small at the centre, rises 3 px, widens, dims and is gone, then a pause. Rejected: a still sheet
  above the top (read as a Force Field); tall sparks on posts (loved, but too high and restless here: [IDEAS.md](IDEAS.md), Linked Teleport Pads).
- **No crumbs on landing**: powered pads of both kinds use an empty texture for `destruction_particles`, so only the ring shows. The same
  component covers walking on and mining a powered pad.
- **Recipes** `III` / `BRB` / `BSB`: Breeze Rod makes 2 Launch Pads, Phantom Membrane makes 4 Landing Pads ([SURVIVAL.md](SURVIVAL.md)).

## How it works

- No tick, no interval, nobody is tracked: jump button (`playerButtonInput`, engine-filtered to Jump pressed), power writer
  (`configureDeviceSwitch`), `beforeEvents.entityHurt` filtered to `fall`.
- The landing ring has two triggers, one ring per landing: the cancelled fall damage (also through a carpet, for a rider) and the block's
  `entity_fall_on` from 2 blocks up, because no damage is dealt in Creative or after a short fall.
- The jump press can arrive with the jump under way, so the pad is searched up to `JUMP_REACH` 0.8 below the feet. That is less than
  the first tick of the weakest launch: the press that opens the elytra cannot launch again.
- Speeds come from vanilla gravity, `v = (v - 0.08) * 0.98` a tick (`SPEEDS`, checked by the test). Players by `applyKnockback` (they move
  on their own device), mobs by `clearVelocity` and `applyImpulse`.
- **Network kind `pad`**: ports down and to four sides. `padContactAllowed` (`constants.js`) is the one rule that a side joins pads only;
  the live walk, cable and Inner Corner arms, saved segments and Force Field feeds all call it.

## Blocks

- Components as the Generator's, immovable. Light when on: Launch Pad 1, Landing Pad 6 in Starstone blue.
- Powered Landing Pad: own geometry (body + 4 flat sheets), all materials `alpha_test_to_opaque`, because a block takes one render method and
  plain `alpha_test` disappears far away. Standing planes
  would turn into dark walls there; flat sheets stay thin. They share one 12-frame flipbook (`landing_pad_ring`, 32 x 32 a frame, one
  16 x 16 tile per sheet, 3 ticks a frame): the ring is on one sheet at a time, all pads move in step and no script runs. Touching pads cull their sides by
  `same_culling_layer`.
