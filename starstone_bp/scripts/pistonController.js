// Native movement handles full cubes and pops mounted devices. This observer
// preserves original support relationships and repairs the electrical indexes
// after the engine has finished moving blocks.
import { system, world } from "@minecraft/server";
import { createSupportMotionService } from "./support_motion_service.js";
import { KIND_BY_ID, GENERATOR_ID, CONDUIT_IDS, INNER_CORNER_IDS, MACHINE_IDS, HARDLIGHT_PANEL_ID } from "./constants.js";
import { innerSupports, pairFromPermutation } from "./innerCorner.js";
import { mountFace, isFaceSupportValid } from "./support.js";
import { supportOffset } from "./surfaceFrame.js";
import { placementIndex } from "./persistence.js";
import { queueMutation } from "./mutationController.js";
import { scheduleAffected } from "./cableComponent.js";

// Measured by the six-direction engine calibration on Bedrock 1.26.52.
export const PISTON_AXES = Object.freeze([
    { x:0, y:-1, z:0 }, { x:0, y:1, z:0 },
    { x:0, y:0, z:1 }, { x:0, y:0, z:-1 },
    { x:1, y:0, z:0 }, { x:-1, y:0, z:0 }
]);
export function readPistonBlock(dimension, position) {
    try {
        if (!dimension.isChunkLoaded(position)) return undefined;
        const block = dimension.getBlock(position);
        return block?.isValid ? block : undefined;
    } catch { return undefined; }
}
export function describePistonBlock(block) {
    if (!block?.isValid || !KIND_BY_ID[block.typeId]) return undefined;
    // Timed devices are free-standing full blocks: their facing is the working face, not a mount,
    // and native "immovable" keeps pistons off them, so there is no support or motion to track.
    if (MACHINE_IDS.has(block.typeId)) return undefined;
    // A Hardlight Panel is natively immovable and nothing supports it: no support or motion to track.
    if (block.typeId === HARDLIGHT_PANEL_ID) return undefined;
    if (block.typeId === GENERATOR_ID || CONDUIT_IDS.has(block.typeId)) {
        return { identity: block.typeId, supports: [], movable: true };
    }
    const face = mountFace(block);
    const pair = INNER_CORNER_IDS.has(block.typeId) ? pairFromPermutation(block.permutation) : undefined;
    const supports = INNER_CORNER_IDS.has(block.typeId) ? innerSupports(block.location, pair) : (() => {
        if (!face) return undefined;
        const [x,y,z] = supportOffset(face);
        return [{ face, position: { x:block.location.x+x, y:block.location.y+y, z:block.location.z+z } }];
    })();
    if (!supports?.length) return undefined;
    return {
        identity: `${block.typeId}|${pair || face}`, movable: false,
        supports: supports.map(({face: selected, position}) => ({ position, valid: support => isFaceSupportValid(support, selected) }))
    };
}
export const pistonSupport = createSupportMotionService({
    now: () => system.currentTick,
    schedule: (callback, delay = 1) => {
        function step() { if (--delay <= 0) callback(); else system.run(step); }
        system.run(step);
    },
    read: readPistonBlock,
    describe: describePistonBlock,
    remove(block) {
        const { dimension, location: p } = block;
        dimension.runCommand(`setblock ${p.x} ${p.y} ${p.z} air destroy`);
        try { placementIndex.remove(dimension.id, p); }
        catch (error) { console.warn(`[Starstone] Piston removal persistence: ${error.message}`); }
        scheduleAffected({dimension, location:p});
        queueMutation(dimension, p);
    },
    onGone(dimension, record) {
        scheduleAffected({dimension, location:record.position});
        queueMutation(dimension, record.position);
    },
    onMove(block, record) {
        // Keep occupied cells in chains: another moved cube may now occupy the
        // old position. Reconciliation reads final blocks rather than guessed IDs.
        for (const p of [block.location, record.position]) {
            const current = readPistonBlock(block.dimension, p);
            try {
                if (current && KIND_BY_ID[current.typeId]) placementIndex.record(current);
                else if (current) placementIndex.remove(block.dimension.id, p);
            } catch (error) { console.warn(`[Starstone] Piston migration persistence: ${error.message}`); }
            scheduleAffected({dimension:block.dimension, location:p});
        }
        queueMutation(block.dimension, record.position);
        queueMutation(block.dimension, block.location);
    },
    onSettled(dimension, positions) {
        for (const position of positions) {
            scheduleAffected({dimension, location:position});
            queueMutation(dimension, position);
        }
    }
});
let registered = false;
export function registerPistonController() {
    if (registered) return;
    system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
        blockComponentRegistry.registerCustomComponent("starstone:piston_support", {
            onPlace({block}) { pistonSupport.observe(block, {reset:true}); },
            onRandomTick({block}) { pistonSupport.tick(block); }
        });
    });
    world.afterEvents.pistonActivate.subscribe(event => {
        try {
            const axis = PISTON_AXES[event.block.permutation.getState("facing_direction")];
            if (!axis) return;
            pistonSupport.onPiston({ dimension:event.dimension || event.block.dimension,
                position:{...event.block.location}, axis, isExpanding:event.isExpanding,
                piston:event.piston || event.block.getComponent("minecraft:piston") });
        } catch (error) { console.warn(`[Starstone] Piston observer: ${error.message}`); }
    });
    for (const name of ["playerPlaceBlock", "playerBreakBlock", "blockExplode"]) {
        world.afterEvents[name].subscribe(event => {
            const dimension = event.dimension || event.block.dimension;
            pistonSupport.invalidate(dimension, event.block.location);
            if (name === "playerPlaceBlock") pistonSupport.observe(event.block, {reset:true});
            pistonSupport.resetAround(dimension, event.block.location);
        });
    }
    // No world-load warm-up: a record per indexed block kept ~24 objects per cable alive for
    // the whole session (GC pauses grow with the heap). Piston events discover the nearby
    // attachments themselves (onPiston), placement observes, and sparse random ticks recover
    // the rest, as for every other abundant block (bedrock-scripting performance.md).
    registered = true;
}
