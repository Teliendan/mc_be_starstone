# Timed devices: Spike Trap and Flame Jet

Two powered traps share one set of rules and one script path (`scripts/timedDevices.js`, `DEVICES`; damage in
`damageStep.js`, credit in `killCredit.js`). One generator writes both blocks: `tools/make_timed_devices.py` (spike
positions `tools/spike_layout.json`, casing art `tools/make_block_art.py`; art contract in [GRAPHICS.md](GRAPHICS.md)).
Tests: suite `spike-trap` (`spikeTrap*.test.mjs`, `flameJet.test.mjs`). Both traps are [in game].

## Rules for every timed device

- **Power arms, the device keeps its own rhythm.** No clock block and no periodic signal on the network: a power change
  rewrites every node's state and light, so a clocked network would cost writes in proportion to cable length on every
  beat. A network stays steady (on = armed, off = stopped). A redstone clock into a Redstone Input stays the player's own
  route to a pulsed network.
- **One shared beat.** A device strikes when `world tick % period` equals its phase offset, not relative to when it was
  powered, so equal settings stay in step across networks, reloads and power-on times (`system.currentTick`).
  - Settings are block states, cycled by interacting with any face except the working face (no menu). One cycle of six:
    quick-magenta, normal-magenta, slow-magenta, quick-yellow, normal-yellow, slow-yellow.
  - Periods `PERIODS` = 20 / 40 / 80 ticks. Magenta strikes at offset 0, yellow at half the period, so the phases alternate.
- **No script and no entity while unpowered.**
  - A native looping `minecraft:tick` (20 ticks) exists only in the armed permutation and keeps an armed device registered
    (the Lothlorien button pattern). One shared 1-tick script interval fires the strikes and runs only while a device is
    registered. A trap that is gone, unpowered or unloaded at its strike is dropped and its display removed.
  - The armed permutation lists both custom components (`tel_starstone:spike_trap` for placement and interaction,
    `tel_starstone:spike_trap_armed` for `onTick`): a permutation's custom components replace the base list, and with only the
    tick component the settings could not be changed while powered. The native tick alone cannot align to the world beat
    (it counts from arming).
- **One damage step for all devices.** A device never damages directly; it reports (entity, amount, attacker). After the
  beat's hits are collected each entity takes one combined hit (summed), so every trap type combines with every other on
  the same tick. Reason: the hurt cooldown (about 10 ticks) drops all but one same-tick hit. Magenta and yellow hits stay
  separate; at quick they land 10 ticks apart and both count [in game]. Credited hit: cause `entityAttack`; uncredited:
  `contact`. Non-damage effects (fire) are applied separately.
- **Kill credit, the trident way.** Every hit names the credited player as attacker (`applyDamage(..., { damagingEntity })`):
  XP, player-kill drops, looting (the player's held weapon) and retaliation work as for a thrown trident [in game]; other
  players are hit under PvP rules.
  - Credited player = whoever last switched on a generator that is still on in that network (placing one counts), and must
    be online. A network powered only through a Redstone Input credits nobody: drops, no XP. This gives the generator its role.
  - The credited player caught in their own network's trap is hit with no attacker (as the grenade treats its thrower).
  - A redstone flip of a generator clears its credit.

## Spike Trap

- **Placement**: full block, working face toward the placing player, like a piston. Native route: the
  `minecraft:placement_direction` trait stores `minecraft:facing_direction`; the working face is its opposite
  (`frontFaceOf` in `constants.js`; the permutations draw the face texture on that side). No placement hook, so the first
  frame is already right. Trap: nothing may correct the face after placement; a build that copied the trait's value in
  `onPlace` flickered. [in game]
- **Stands on its own**: the clicked block is no support; breaking it leaves the trap (`describePistonBlock` skips
  `MACHINE_IDS`; `piston.test.mjs`). **Immovable** by pistons: the display entity and the working face would part company.
  Mining, blast resistance, sound and drops are the Generator's.
- **Power only through the back** (the face opposite the working face), exactly like a Conduit end: a device mounted on
  the back, a cable arm beside the back pointing into it, or a Conduit or Generator behind it. Network kind `machine`, one
  port (`machineDescriptor`), `wrapFaces` empty: a terminal that never carries power between neighbours. [in game]
  - Reasons (owner): the back art is the Conduit's port and promises the inlet; five live faces merged neighbouring
    networks by accident and made the trap a cheaper junction than the Conduit; a trap set into a wall is fed by a Conduit
    through the wall.
  - A Generator touching the back still wraps the trap's edges like any block, so test fixtures feed traps through a Conduit.
- **Reach**: the spikes extend into the front cell when it is air, water, or a block that water destroys or flows into
  without holding it (`canBeDestroyedByLiquidSpread(water)`, or `!isLiquidBlocking(water)` and `!canContainLiquid(water)`).
  No block list, so other add-ons' plants work (Lothlorien flowers). Such blocks pop with drops
  (`setblock ... air destroy`), so a trap can harvest crops. `canBeDestroyedByLiquidSpread` alone is false for flowers.
  Any other block stops the spikes: no animation, no damage. Water flows through the cell (nothing is placed there).
- **Hit**: on the strike tick, mobs and players in the front cell go to the damage step: 4 damage per trap and strike (one
  trap kills a zombie in about six strikes, a six-trap chamber in one). Several traps may face one cell (U-shape).
- **Animation**: one display entity per armed trap carries the spike model and plays an out/hold/back animation per strike
  (`playAnimation`), with sound `item.trident.hit`; each setting change clicks (`random.click`).
  - No collision, physics or attack (`minecraft:cannot_be_attacked`); `minecraft:transient`, never saved. Spawned on
    arming, not at the first strike (spawned and animated in one tick it shows nothing); the trap strikes only
    `SETTLE_TICKS` (10) after a spawn; removed on disarming.
  - Each display is tagged with its trap's position and a trap adopts only its own leftover: a shared display restarted its
    animation mid-way.
  - Rejected: block states for the spikes (every state write remeshes the client chunk section per trap per beat, a tablet
    cost; block geometry cannot reach a full block). The block shows only the spike holes.
- **Indicators** on the four corners of every face except the working face (cables leave corners free). Speed: 1 (slow),
  2 (normal), 3 (quick) lit white corners. Phase: the fourth corner, magenta or yellow (vanilla dye names; red, green, blue
  and cyan are avoided: they mean redstone and Starstone energy). Dim unpowered (settable before wiring), bright armed.
  Layout: phase lamp top-left; white pips fill clockwise: top-right (slow), + bottom-right (normal), + bottom-left (quick).
  Every face shows its texture unmirrored (top and bottom only turned), so the fill reads clockwise on all faces.
- **Look** [in game]:
  - Casing: the Generator/Conduit navy machine frame with the Conduit's vented sides. Vents are steel, dark unpowered and
    silver-white armed (each vented device shows its own colour: Flame Jet embers, Conduit starstone blue). Vent lines run
    along the trap's axis on all four casing faces (`vertical_vents` picks the `_v` casing).
  - Back face: the Conduit's round port with its frame notches in the trap's colour (glowing when powered), no vents or
    lamps, so it reads as the inlet.
  - Working face: no frame (owner: "more natural"), edge-to-edge brushed iron like vanilla iron, five sockets of mixed size
    (3x3, 2x2) at irregular positions, drawn as shallow recesses, no tip glint. Sockets and the entity's spikes come from the
    same spike table, so they match.
  - Display model: five tapered iron spikes of different lengths (about 9 to 15 px into the front cell), two tilted a few
    degrees. At rest wholly inside the trap cell: bases 0.5 px behind the working face (`BASE_DEPTH`), strike 15.3 px
    (`RETRACT`; `spikeTrap.test.mjs` checks). Strike: out in 2-3 ticks, hold with damage at full extension, back by 0.7 s;
    fits the 20-tick quick period.
  - Face-hole mapping, (a, b) on the face to texel (u, v): sides (a, 16-b), up (a, 16-b), down (a, b).
- **Recipe** (shaped, piston-like): `III` / `BTB` / `BSB` makes 2. `I` iron ingot, `T` trident, `B` chiseled stone bricks (the
  Conduit's casing), `S` Crystal. Two per trident, so a U-shape costs two tridents.

## Flame Jet

The Spike Trap's block, power, settings, indicators, interaction, immovability, mining and drops apply unchanged (one
generator, `trap_block()`). Differences:

- **Working face**: brushed iron with one round central nozzle (owner: "only one central hole"); symmetric, so one texture
  `tel_starstone:flame_jet_face` serves every orientation. **Casing**: the Spike Trap's with warm vents (the two slots hold
  embers: dim unpowered, glowing armed); back face an ember port.
- **Reach: two cells.** Per cell (`flameRule`): air passes; water, lava or a waterlogged block quenches the flame there
  (a fizz when it is the first cell); the spikes' pop class (plants, crops, torches, anything water washes away or flows
  into) **burns without drops** and the flame goes on (owner: "burn plants, no drops"; `setType(air)`, never
  `setblock ... destroy`); any other block stops it. No fire block is ever placed.
- **Hit**: every mob and player in a reached cell, once per jet even across both cells: on fire for `FLAME_FIRE_SECONDS` = 4
  (Fire Aspect I; vanilla burning deals 1 per second; one constant) and `FLAME_DAMAGE` = 2 through the shared damage step
  (owner: less than the spikes' 4). Fire-immune mobs (`minecraft:fire_immune`) and Fire Resistance take neither. In rain or
  water the burn does not stick (engine rule of `setOnFire`); the hit still lands. Dropped items are not targets; burning
  mobs drop cooked meat as in vanilla.
- **Look**: no entity. One `spawnParticle("tel_starstone:flame_jet")` per strike at the nozzle with `variable.direction` (unit
  vector) and `variable.reach` (cells); the particle (`particles/flame_jet.json`, 4-frame 8x32 flipbook
  `textures/tel/starstone/particle/flame.png`, both generated) flies 10 blocks/s for `reach / 10` s, so it ends where the flame
  ends. No settle wait. Sound `mob.blaze.shoot`; quenched `random.fizz`. The flame gives no light.
- **Recipe**: `III` / `BRB` / `BSB` makes 2; `R` blaze rod, otherwise the Spike Trap's.
- Not checked in game: XP for a mob whose last burn tick kills it (that tick has no attacker; vanilla credits a recent
  player hit). Open check in [TODO.md](TODO.md).
