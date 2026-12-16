// generatorComponent.js
//
// Task 4.6 — react to generator toggles without rebuilding topology.
//
// A generator's `enabled` flag is the network's only source flag. Toggling it
// must recompute the CONTAINING network's `powered` value and write power only
// when that value changes. This module never calls discoverNetwork(): it finds
// the owning network straight from the runtime node->network index
// (networkIdOf), recomputes power from that network's stored sources through
// anySourceOn (each source block's state read once, no edge walking), and queues
// the power writes only on a real change. Repeated toggles therefore cost no
// topology traversal.

import { system, world } from "@minecraft/server";
import runtime from "./networkRuntime.js";
import { scheduleNetworkRefresh } from "./networkController.js";
import { STATE_ENABLED, STATE_REDSTONE_POWERED, GENERATOR_ID, GENERATOR_SOUND_ON, GENERATOR_SOUND_OFF } from "./constants.js";
import { nodeRef } from "./blockKeys.js";
import { sourceChanged } from "./networkEvents.js";
import { schedulePlaced } from "./cableComponent.js";
import { creditGenerator, clearGenerator } from "./killCredit.js";

const TAG = "[Starstone]";

// The generator exposes one joined source lane, #main.
const GEN_LANE = "main";

// Recompute the containing network's powered value after a generator toggle and
// apply power only when it changed. The owning network is found from the runtime
// index (networkIdOf), never by discovering. The callback stays O(1): it commits the
// source state and queues a refresh walk (networkController.scheduleNetworkRefresh)
// that reads the sources in slices and queues the power writes in slices, so a toggle
// of a 10,000-cable network costs the same here as one of a 3-cable network. A newer
// toggle of the same generator supersedes an unfinished walk (the latest state wins).
// Returns { id, scheduled } or undefined when the generator owns no cached network.
export function reactToGeneratorToggle(dimension, x, y, z) {
    const ref = nodeRef(dimension, { x, y, z }, GEN_LANE);
    const id = runtime.networkIdOf(ref);
    const block = dimension.getBlock({ x, y, z });
    // Saved metadata decides only for a network that reaches unloaded chunks (the walk checks).
    const committed = Boolean(block?.isValid &&
        sourceChanged(dimension, { x, y, z }, Boolean(block.permutation.getState(STATE_ENABLED))));
    if (id === undefined) {
        return undefined;
    }
    scheduleNetworkRefresh(ref, dimension, { committed });
    return { id, scheduled: true };
}

// Redstone works like a copper bulb: each rising edge (no power -> any power) toggles the
// generator; power staying on or going off does not. The last seen power is a block state, so it
// survives reloads and moves with a piston, and a repeated callback at the same power does nothing.
// A redstone switch carries no player, so it clears this generator's kill credit either way.
export function reactToGeneratorRedstone(block, powerLevel) {
    const powered = powerLevel > 0;
    const permutation = block.permutation;
    if (Boolean(permutation.getState(STATE_REDSTONE_POWERED)) === powered) return false;
    if (!powered) {
        block.setPermutation(permutation.withState(STATE_REDSTONE_POWERED, false));
        return false;
    }
    const enabled = Boolean(permutation.getState(STATE_ENABLED));
    block.setPermutation(permutation.withState(STATE_REDSTONE_POWERED, true).withState(STATE_ENABLED, !enabled));
    clearGenerator(block.dimension, block.location);
    const { x, y, z } = block.location;
    reactToGeneratorToggle(block.dimension, x, y, z);
    return true;
}

// Placing a generator into power does not toggle it (it starts enabled, DESIGN.md): the stored
// redstone state takes the power it finds, so only a later rising edge switches it.
function adoptPlacedRedstone(block) {
    const powered = (block.getRedstonePower() ?? 0) > 0;
    if (Boolean(block.permutation.getState(STATE_REDSTONE_POWERED)) !== powered) {
        block.setPermutation(block.permutation.withState(STATE_REDSTONE_POWERED, powered));
    }
}

// Interaction and redstone change the state and immediately update the existing network.
// Other scripts changing STATE_ENABLED must call reactToGeneratorToggle too.
export function registerGeneratorController() {
    system.beforeEvents.startup.subscribe((event) => {
        event.blockComponentRegistry.registerCustomComponent("starstone:generator", {
            onPlace({ block }) {
                try { adoptPlacedRedstone(block); }
                catch (err) { console.warn(`${TAG} Could not read generator redstone: ${err.message}`); }
                schedulePlaced(block);
            },
            // Needs minecraft:redstone_consumer on the block (generator.json).
            onRedstoneUpdate({ block, powerLevel }) {
                try { reactToGeneratorRedstone(block, powerLevel); }
                catch (err) { console.warn(`${TAG} Could not switch generator by redstone: ${err.message}`); }
            },
            onPlayerInteract({ block, player }) {
                try {
                    const enabled = Boolean(block.permutation.getState(STATE_ENABLED));
                    block.setPermutation(block.permutation.withState(STATE_ENABLED, !enabled));
                    // Kill credit for the network's traps: whoever switched it on (killCredit.js).
                    if (enabled) clearGenerator(block.dimension, block.location);
                    else creditGenerator(block.dimension, block.location, player);
                    const { x, y, z } = block.location;
                    reactToGeneratorToggle(block.dimension, x, y, z);
                    // Generated relay clunk with a hum: rising for on, falling for off (make_generator_sounds.py).
                    block.dimension.playSound(enabled ? GENERATOR_SOUND_OFF : GENERATOR_SOUND_ON, block.center());
                } catch (err) {
                    console.warn(`${TAG} Could not toggle generator: ${err.message}`);
                }
            }
        });
    });
    // A placed generator starts enabled, so placing one credits the player; removing one clears it.
    world.afterEvents.playerPlaceBlock.subscribe(e => creditGenerator(e.dimension, e.block.location, e.player),
        { blockTypes: [GENERATOR_ID] });
    world.afterEvents.playerBreakBlock.subscribe(e => clearGenerator(e.dimension, e.block.location),
        { blockTypes: [GENERATOR_ID] });
}

