import { system } from "@minecraft/server";
import { REDSTONE_INPUT_ID, REDSTONE_OUTPUT_ID, STATE_POWERED } from "./constants.js";
import { worldOffset } from "./surfaceFrame.js";
import { ARM_NAMES } from "./constants.js";
import { cableConnectionMask } from "./cableTopology.js";
import { outerArmMask } from "./cornerTopology.js";
import { descriptorForBlock, cableDescriptor } from "./electricalBlocks.js";
import { CABLE_ID } from "./constants.js";
import { blockKey, parseNodeRef } from "./blockKeys.js";
import runtime from "./networkRuntime.js";
import { scheduleNetworkRefresh } from "./networkController.js";
import { sourceChanged, subscribeNetworkDiscovery } from "./networkEvents.js";

export const INPUT_RECHECK_TICKS = 100; // Cosmetic refresh only; native events own signal changes.
export const INPUT_RECHECK_BATCH = 32;
const inputs = new Map();
const rechecks = new Set();
const initial = new Set(); // Inputs whose first power read is still pending.
let registered = false, initialReads = 0, transitions = 0;
let inputTimer;
let recheckScheduled = false;

function syncInputTimer() {
    if (registered && inputs.size && inputTimer === undefined) inputTimer = system.runInterval(recheckInputs, INPUT_RECHECK_TICKS);
    else if (!inputs.size && inputTimer !== undefined) { system.clearRun(inputTimer); inputTimer = undefined; }
}

// fromEvent: the callback is the first power authority, so no initial read.
export function trackInput(block, fromEvent = false) {
    if (!block?.isValid || block.typeId !== REDSTONE_INPUT_ID) return;
    const key = blockKey(block.dimension, block.location);
    if (!inputs.has(key)) {
        inputs.set(key, { key, dimension: block.dimension, location: { ...block.location }, last: undefined });
        rechecks.add(key);
        if (!fromEvent) initial.add(key);
        scheduleRechecks();
    }
    syncInputTimer();
    return inputs.get(key);
}

export function adapterStats() {
    return { mode: "native", registeredInputs: inputs.size, initialReads, transitions,
        interval: INPUT_RECHECK_TICKS, recheckBudget: INPUT_RECHECK_BATCH, queuedRechecks: rechecks.size };
}

// The blue contacts follow the same coplanar network edges as cable. Red
// contacts are independent: they indicate a neighboring redstone conductor or
// source even when that neighbor currently carries zero power.
const REDSTONE_CONTACTS = new Set([
    "minecraft:redstone_wire", "minecraft:redstone_block", "minecraft:redstone_torch",
    "minecraft:unlit_redstone_torch", "minecraft:repeater", "minecraft:powered_repeater",
    "minecraft:unpowered_repeater", "minecraft:comparator", "minecraft:powered_comparator",
    "minecraft:unpowered_comparator", "minecraft:lever", "minecraft:stone_button",
    "minecraft:wooden_button", "minecraft:tripwire_hook", "minecraft:observer",
    "minecraft:daylight_detector", "minecraft:daylight_detector_inverted"
]);
function isRedstoneContact(block) {
    if (!block?.isValid || block.typeId?.startsWith("tel_starstone:")) return false;
    if (REDSTONE_CONTACTS.has(block.typeId)) return true;
    try { return (block.getRedstonePower() ?? 0) > 0; } catch { return false; }
}
export function redstoneContactMask(block) {
    const face = block?.permutation?.getState("minecraft:block_face");
    if (!face) return 0;
    let mask = 0;
    for (let i = 0; i < ARM_NAMES.length; i++) {
        const [dx,dy,dz] = worldOffset(face, ARM_NAMES[i]);
        const { x,y,z } = block.location;
        const position = { x:x+dx, y:y+dy, z:z+dz };
        try {
            if (!block.dimension.isChunkLoaded(position)) continue;
            if (isRedstoneContact(block.dimension.getBlock(position))) mask |= 1 << i;
        } catch { /* Unknown neighbor is not a visual contact. */ }
    }
    return mask;
}
// Each arm edge (n, e, s, w = bits 0..3 of the masks) draws nothing, a blue arm
// or a red arm: both arms are the same box, so a Starstone contact wins an edge
// that also meets redstone. Two edges share one 9-value state (value = first +
// 3 * second), which keeps the adapters at 81 arm looks instead of 256.
export const ADAPTER_ARM_STATES = [["tel_starstone:arms_ne", 0, 1], ["tel_starstone:arms_sw", 2, 3]];
export function adapterArms(permutation) {
    let blue = 0, red = 0;
    for (const [name, ...edges] of ADAPTER_ARM_STATES) {
        let value = permutation.getState(name) || 0;
        for (const edge of edges) {
            if (value % 3 === 1) blue |= 1 << edge;
            if (value % 3 === 2) red |= 1 << edge;
            value = Math.floor(value / 3);
        }
    }
    return { blue, red };
}
export function withAdapterArms(permutation, blue, red) {
    const look = edge => blue & (1 << edge) ? 1 : red & (1 << edge) ? 2 : 0;
    return ADAPTER_ARM_STATES.reduce((next, [name, first, second]) => {
        const value = look(first) + 3 * look(second);
        return next.getState(name) === value ? next : next.withState(name, value);
    }, permutation);
}
export function refreshAdapterVisuals(block) {
    if (!block?.isValid || (block.typeId !== REDSTONE_INPUT_ID && block.typeId !== REDSTONE_OUTPUT_ID)) return;
    const face = block.permutation.getState("minecraft:block_face");
    const neighbors = {};
    for (const arm of ARM_NAMES) {
        const [dx,dy,dz] = worldOffset(face,arm);
        const {x,y,z} = block.location;
        const position = {x:x+dx,y:y+dy,z:z+dz};
        try {
            if (!block.dimension.isChunkLoaded(position)) continue;
            const adjacent = block.dimension.getBlock(position);
            if (!adjacent?.isValid) continue;
            neighbors[arm] = adjacent.typeId === CABLE_ID
                ? cableDescriptor({mountFace:adjacent.permutation.getState("minecraft:block_face"),connections:15})
                : descriptorForBlock(adjacent);
        } catch { /* An unavailable neighbor is not a visual contact. */ }
    }
    const {x,y,z} = block.location;
    const blue = cableConnectionMask(face,neighbors) | outerArmMask(face,([dx,dy,dz]) => {
        const position = {x:x+dx,y:y+dy,z:z+dz};
        try {
            if (!block.dimension.isChunkLoaded(position)) return undefined;
            const other = block.dimension.getBlock(position);
            if (!other?.isValid) return undefined;
            return other.typeId === CABLE_ID
                ? cableDescriptor({mountFace:other.permutation.getState("minecraft:block_face"),connections:15})
                : descriptorForBlock(other);
        } catch { return undefined; }
    });
    const red = redstoneContactMask(block);
    const permutation = withAdapterArms(block.permutation, blue, red);
    if (permutation !== block.permutation) block.setPermutation(permutation);
}

// A discovered network already has a source index. Registration reads only
// those source positions, never all cable nodes or a surrounding volume.
function observeSources(network, dimension) {
    for (const ref of network.sources) {
        const p = parseNodeRef(ref);
        if (!p || p.dimensionId !== dimension.id) continue;
        try {
            if (dimension.isChunkLoaded(p)) trackInput(dimension.getBlock(p));
        } catch { /* A later discovery will retry an unavailable source. */ }
    }
}

function commitInput(block, input, on, visualsReady = false) {
    if (on === input.last && on === Boolean(block.permutation.getState(STATE_POWERED))) return;
    if (!visualsReady) refreshAdapterVisuals(block);
    if (Boolean(block.permutation.getState(STATE_POWERED)) !== on) {
        block.setPermutation(block.permutation.withState(STATE_POWERED, on));
    }
    const { dimension, location } = block;
    // Preserve the existing durable source owner and loaded-network fallback.
    const committed = sourceChanged(dimension, location, on);
    // O(1) here: the walk over the network (sources, power writes) runs as a job and a newer
    // edge of this input supersedes it. A network that reaches unloaded chunks is left to saved metadata.
    const ref = `${input.key}#main`;
    if (runtime.networkIdOf(ref) !== undefined) scheduleNetworkRefresh(ref, dimension, { committed });
    input.last = on;
    transitions++;
}

// Called by the existing surface component, only on the native input consumer.
// Compare against committed/live state, not previousPowerLevel (previous tick).
export function reactToRedstoneUpdate(event) {
    const block = event.block;
    const input = trackInput(block, true);
    if (!input) return;
    initial.delete(input.key);
    try { commitInput(block, input, event.powerLevel > 0); }
    catch (error) { console.warn(`[Starstone] Native input update deferred: ${error.message}`); }
}

function scheduleRechecks() {
    if (recheckScheduled || !rechecks.size) return;
    recheckScheduled = true;
    try { system.run(processRechecks); }
    catch (error) { recheckScheduled = false; throw error; }
}

function processRechecks() {
    let visited = 0;
    for (const key of rechecks) {
        if (visited++ >= INPUT_RECHECK_BATCH) break;
        rechecks.delete(key);
        const input = inputs.get(key);
        if (!input) continue;
        const { dimension, location } = input;
        try {
            if (!dimension.isChunkLoaded(location)) continue;
            const block = dimension.getBlock(location);
            if (!block?.isValid) continue;
            if (block.typeId !== REDSTONE_INPUT_ID) { inputs.delete(key); initial.delete(key); continue; }
            refreshAdapterVisuals(block);
            // Only the first tracking reads the block's own power (load/placement
            // initialisation); afterwards callbacks are the only power authority.
            if (initial.delete(key)) {
                const power = block.getRedstonePower();
                if (power !== undefined) {
                    initialReads++;
                    commitInput(block, input, power > 0, true);
                }
            }
        } catch (error) {
            console.warn(`[Starstone] Input refresh failed: ${error.message}`);
        }
    }
    recheckScheduled = false;
    syncInputTimer();
    scheduleRechecks();
}

export function recheckInputs() {
    for (const key of inputs.keys()) rechecks.add(key);
    scheduleRechecks();
}

export function registerRedstoneAdapters() {
    if (registered) return;
    subscribeNetworkDiscovery(observeSources);
    registered = true;
    syncInputTimer();
}
