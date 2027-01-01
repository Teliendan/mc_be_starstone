# Changelog

Player-facing changes of each published release, newest first.

## 0.10.1 (2027-01-01)

### Fixed

- The furnace recipes for Starstone Dust and Starstone Crystals no longer show in the recipe book from the start. Each unlocks when you first get the item you put in, like vanilla smelting recipes.

## 0.10.0 (2026-12-20)

### New

- **Starstone Sorter**: Sorts items with one powered block instead of a redstone item sorter. Put up to 9 sample items in it, and it moves matching items from the container, hopper line or water stream above into the chest, furnace, brewing stand, crafter, chest boat or minecart at its spout, four times as fast as a hopper. Tools and potions too.
- **Launch Pad**: Jump on a powered Launch Pad and it throws you 8, 32, 64 or 128 blocks up, high enough to start a long Elytra flight without fireworks. Mobs fly too, and it also fires when its power comes on. Use it to change the height.
- **Landing Pad**: A ring of light rises from a powered Landing Pad, and players and mobs that fall onto it take no damage. Lay several side by side, next to Launch Pads too: pads that touch share power.

### Changed

- The Starstone Network and Starstone Devices groups in the Creative inventory are now ordered by use: wiring parts that belong together sit side by side, then lights, helpers and traps.

## 0.9.0 (2026-12-20)

### New

- **Starstone Field Manual**: A handheld guide with drawings and short notes on finding Starstone, wiring, power and every device. Every player gets one on joining a world with Starstone on; more are crafted from a Glass Pane and Starstone Dust.

## 0.8.0 (2026-12-17)

> ⚠ Changes marked ⚠ change or remove content in existing worlds. Back up your worlds first.

### New

- With Vibrant Visuals on, the Starstone Lamp, Force Field, Hologram Pedestal and Block of Starstone give Starstone-blue light, and Starstone Ore glows pale blue.

### Changed

- **Starstone Generator**: Switching it by hand now makes a relay clunk with an electrical hum: rising when it switches on, falling when it switches off.
- Maps now use the colours of vanilla maps. Cables, bridges, adapters, lamps, neon letters, Force Fields and Hologram Pedestals are no longer drawn, so the block below shows, as with redstone dust. Starstone Ore looks like deepslate on maps and no longer stands out.
- All internal names changed. Convert existing worlds with the world converter linked at the top before you update, or Starstone blocks and items in them disappear. New worlds are not affected. ⚠

### Fixed

- **Neon Letters**: Other players now see your arm swing when you recolour a letter.
- In Creative, pick block on a Starstone Cable or Inner Corner now gives the normal item, which stacks with crafted ones and works in recipes.

## 0.7.0 (2026-12-14)

> ⚠ Changes marked ⚠ change or remove content in existing worlds. Back up your worlds first.

### Changed

- Torches, buttons, lanterns, levers and other blocks that need support no longer attach to cables, bridges, lamps, Redstone Inputs and Outputs, inner corners, neon letters or Force Fields. Force Fields placed before this lose their direction once and must be placed again. ⚠
- Now needs Minecraft Bedrock 1.26.70 or newer.
- Cables, lamps, adapters, Neon Letters, Inner Corners, Bridges and Hologram Pedestals now pop the moment their support is pushed away, removed or replaced, including by a piston, instead of a moment later. It uses the new block-change detection from Minecraft 1.26.70, so the add-on also does less work in the background.

## 0.6.0 (2026-12-06)

> ⚠ Changes marked ⚠ change or remove content in existing worlds. Back up your worlds first.

### New

- **Starstone Conduit Elbow**: New Starstone Conduit Elbow: a Conduit that turns a corner, for lines that rise out of a floor or turn inside a wall. One end goes into the block you click and the other turns toward the edge of that face you aim at; while you hold it, a line of glowing dots shows which edge.
- **Flame Jet**: New Flame Jet: a sibling of the Spike Trap that shoots a two-block jet of fire on the same steady beat, with the same speeds, timings and corner lights. It hurts and sets alight mobs and players in it; mobs that cannot burn and anyone with Fire Resistance are unharmed. The flame burns away plants without drops, goes out in water and never sets blocks alight. Crafted with a blaze rod.
- Redstone now switches a Starstone Generator like a copper bulb: each new redstone signal (a button press, a lever switched on, an observer pulse) flips it on or off. Placing it next to a signal that is already on leaves it on.
- **Force Field**: Force Field: a thin glowing field, solid and lit while powered, passable when off. Point a cable, Conduit end, Generator or Redstone Input at it; touching panels pass power on to each other, never back into the network. It stops water while powered and pistons cannot move it. Craft 8 from glass panes around a Crystal.
- **Hologram Pedestal**: New Hologram Pedestal: while it has Starstone power it floats a picture of an item above it that faces you and bobs gently. Use an item on it to show that kind, the same item again to cycle eight settings (bob, flicker), an empty hand to clear it. Powered like a Lamp; off, it hides the hologram but remembers the item. Craft it from a glass pane, a Crystal and three smooth stone slabs.
- **Neon Letters**: Neon letters, digits and symbols (A-Z, 0-9 and : ! ? + - . ' @) that light up on a Starstone network, in an optional pack: switch on Starstone Neon Letters in a world to use them. Dye a placed letter in any of the 16 dye colours; Starstone Dust turns it back to blue. Each recipe spells its character in braille.
- **Spike Trap**: New Spike Trap: power it through its back port and it shoots iron spikes out of its front face on a steady beat, hurting mobs and players in front of it. Use it to pick one of three speeds and two timings; traps aimed at the same space hit together as one stronger blow. Kills give experience to the player who switched on the network's Starstone Generator. Crafted with a trident.
- **Block of Starstone**: New Block of Starstone: nine Starstone Dust packed into one block, like the Block of Redstone, and crafted back into nine dust. Pure Starstone glows softly, brighter than the ore and far dimmer than a Starstone Lamp. It stores and decorates; it does not power a network.

### Changed

- **Starstone Conduit**: The Starstone Conduit now points toward you when you place it, like a piston: stand beside it to lay it flat toward you, or right above or below it to stand it upright. Conduits placed before this update may point a new way; break them and place them again. ⚠
- **Starstone Conduit**: The Starstone Conduit's side vents are now starstone blue, run along its length whichever way it points, and light up when it carries power, so it is easy to tell apart from the Spike Trap (steel vents) and the Flame Jet (ember vents).
- In the Creative inventory, Starstone items now sit in three collapsible groups in the Items tab: Starstone Network (generator, cables and connectors), Starstone Devices (lamp, force field and traps) and Starstone Materials (dust, crystal and block). Starstone Ore stays with the vanilla ores.
- Inner Corners and redstone adapters now take up far fewer block variants, leaving room for more add-on blocks in a world. Corners placed in an older world may drop as items and adapters may lose their arms until something next to them changes: place the corners again. ⚠
- The pack icon has a new, darker background shared with our other add-ons; the scene in it is unchanged.
- With Vibrant Visuals on, Starstone crystals, cables, lamps and ore now have proper materials: powered cables, conduits, generators and lamps glow, the ore glints faintly, and the metal casings shine. Without Vibrant Visuals nothing changes.

### Fixed

- A Starstone Generator now connects around the outside edge of a block, just like a lamp: a generator standing on a block powers a cable on that block's side.

## 0.5.0 (2026-11-22)

### Initial release

First release of Starstone.

- Build a power network that runs beside redstone. A network is simply on or off: when any generator or powered input in it is on, every cable and device connected to it gets power.
- Power has no strength levels and never fades with distance, so even a long cable line needs no repeaters. A change spreads through the whole network within moments; very large networks can take a little longer.
- The Starstone Redstone Input turns any redstone signal into Starstone power, so levers, buttons, observers and redstone circuits can switch a network. The Starstone Redstone Output turns the network back into a full-strength redstone signal for pistons, doors, lamps and other redstone devices.
- Cables, bridges, lamps and redstone adapters attach to floors, walls and ceilings, and cables join up on their own as you place them. A line can wrap around the outer edge of a block, for example from its top down onto its side.
- Craft a Starstone Inner Corner from two cables and place it in the inside corner where a floor meets a wall, or where two walls meet. It joins the cable lines on both faces into one network.
- A Starstone Conduit is a solid block that carries power straight through from one end to the other, so you can pass power through a wall or floor. It points the way you place it, and its sides do not connect.
- A Starstone Bridge lets two cable lines cross in the same spot without connecting. Each line keeps its own power, so one can be on while the other is off.
- The Starstone Generator powers its network as soon as you place it; use it to switch it off and on. The Starstone Lamp gives full-brightness light while its network is powered.
- Starstone Ore lies underground in the Overworld and glows faintly. Mine it with an iron, diamond or netherite pickaxe for 2-4 Starstone Dust and some experience; Fortune gives more dust and Silk Touch keeps the ore block.
- Cables need only copper and Starstone Dust. Four dust and a copper ingot make Compressed Starstone Dust, which a furnace smelts into a Starstone Crystal for the generator, lamp and redstone adapters. Recipes unlock when you first pick up the material they use.
