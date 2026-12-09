// Bookkeeping after a piston has moved blocks. Native movement moves full cubes (generator, conduit,
// elbow) and pops mounted devices (minecraft:neighbor_change, pistonController.js); this module only
// repairs what the engine cannot tell us: the placement index and the electrical networks of the cubes
// that moved. It keeps no support history. Documented in docs/SUPPORT-MOTION.md.
import { system, world } from "@minecraft/server";
import { KIND_BY_ID } from "./constants.js";
import { placementIndex } from "./persistence.js";
import { queueMutation } from "./mutationController.js";
import { scheduleAffected } from "./cableComponent.js";

// Measured by the six-direction engine calibration on Bedrock 1.26.52.
export const PISTON_AXES = Object.freeze([
    { x:0, y:-1, z:0 }, { x:0, y:1, z:0 },
    { x:0, y:0, z:1 }, { x:0, y:0, z:-1 },
    { x:1, y:0, z:0 }, { x:-1, y:0, z:0 }
]);
export const MIN_SAMPLES = 10;
export const MAX_SAMPLES = 40;
const CELL_AND_NEIGHBOURS = [[0,0,0], [1,0,0], [-1,0,0], [0,1,0], [0,-1,0], [0,0,1], [0,0,-1]];

export function readPistonBlock(dimension, position) {
    try {
        if (!dimension.isChunkLoaded(position)) return undefined;
        const block = dimension.getBlock(position);
        return block?.isValid ? block : undefined;
    } catch { return undefined; }
}

const add = (p, a, n = 1) => ({ x: p.x + a.x * n, y: p.y + a.y * n, z: p.z + a.z * n });
const keyOf = (dimension, p) => `${dimension.id}|${p.x}|${p.y}|${p.z}`;

// Cells next to a piston's moving cells while the job runs (reference counts: pistons can overlap).
// cableComponent.js and mutationController.js leave them alone: a device there is about to be popped by
// the engine, and a refresh or validation in the middle of the move would read a half-finished world.
const pending = new Map();
export function isPending(dimension, position) { return pending.has(keyOf(dimension, position)); }
function hold(dimension, cell, held) {
    for (const [x, y, z] of CELL_AND_NEIGHBOURS) {
        const key = keyOf(dimension, { x: cell.x + x, y: cell.y + y, z: cell.z + z });
        pending.set(key, (pending.get(key) || 0) + 1);
        held.push(key);
    }
}
function release(held) {
    for (const key of held) {
        const left = (pending.get(key) || 0) - 1;
        if (left > 0) pending.set(key, left); else pending.delete(key);
    }
}
function later(callback, delay = 1) {
    function step() { if (--delay <= 0) callback(); else system.run(step); }
    system.run(step);
}

// One piston event: sample the attached cells while the piston moves (sample zero must see them before the
// moving blocks disappear), then re-record every touched cell and refresh the networks around it.
export function repairPiston({ dimension, position, axis, isExpanding, piston }) {
    if (!axis) return;
    const delta = isExpanding ? axis : add({ x:0, y:0, z:0 }, axis, -1);
    const candidates = new Map(), held = [];
    function candidate(p) {
        const key = `${p.x},${p.y},${p.z}`;
        if (candidates.has(key)) return;
        candidates.set(key, { ...p });
        hold(dimension, p, held);
    }
    candidate(add(position, axis));
    let samples = 0;
    function sample() {
        let current;
        try { current = readPistonBlock(dimension, position)?.getComponent("minecraft:piston") || piston; } catch { /* unloaded */ }
        let attached = [];
        try { attached = current?.getAttachedBlocksLocations() || []; } catch { /* moving or unloaded */ }
        for (const p of attached) for (const n of [-1, 0, 1]) candidate(add(p, delta, n));
        samples++;
        return current;
    }
    function settle() {
        for (const p of candidates.values()) {
            const current = readPistonBlock(dimension, p);
            // The index follows what finally stands there: a moved cube, or nothing of ours.
            try {
                if (current && KIND_BY_ID[current.typeId]) placementIndex.record(current);
                else if (current) placementIndex.remove(dimension.id, p);
            } catch (error) { console.warn(`[Starstone] Piston migration persistence: ${error.message}`); }
            try {
                scheduleAffected({ dimension, location: p });
                queueMutation(dimension, p);
            } catch (error) { console.warn(`[Starstone] Piston settle: ${error.message}`); }
        }
        release(held);
    }
    function step() {
        const current = sample();
        let moving = true;
        try { moving = !current || current.isMoving; } catch { /* unloaded */ }
        if (samples >= MIN_SAMPLES && !moving) { settle(); return; }
        // Unresolved moving cells are not read as settled blocks; indexed validation recovers later.
        if (samples >= MAX_SAMPLES) { release(held); return; }
        // Only the head was captured at sample zero: the attached list is complete then (in-game probe,
        // 2026-10-27), so skip to the settle sample.
        if (samples === 1 && candidates.size === 1) {
            samples = MIN_SAMPLES - 1;
            later(step, MIN_SAMPLES - 1);
            return;
        }
        later(step, 1);
    }
    step();
}

let registered = false;
export function registerPistonRepair() {
    if (registered) return;
    world.afterEvents.pistonActivate.subscribe(event => {
        try {
            const axis = PISTON_AXES[event.block.permutation.getState("facing_direction")];
            if (!axis) return;
            repairPiston({ dimension: event.dimension || event.block.dimension,
                position: { ...event.block.location }, axis, isExpanding: event.isExpanding,
                piston: event.piston || event.block.getComponent("minecraft:piston") });
        } catch (error) { console.warn(`[Starstone] Piston observer: ${error.message}`); }
    });
    registered = true;
}
