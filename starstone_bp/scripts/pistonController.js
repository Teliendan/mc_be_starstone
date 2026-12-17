// Native movement handles full cubes (pistonRepair.js repairs their indexes afterwards) and pops mounted
// devices. A mounted device listens to its support cells with minecraft:neighbor_change; the shared
// support_neighbor.js module decides (a support that departed by piston or became invalid) and queues the
// removal. Documented in docs/SUPPORT-MOTION.md.
import { system } from "@minecraft/server";
import { createNeighborSupport } from "./support_neighbor.js";
import { KIND_BY_ID, GENERATOR_ID, CONDUIT_IDS, INNER_CORNER_IDS, MACHINE_IDS, HARDLIGHT_PANEL_ID } from "./constants.js";
import { innerSupports, pairFromPermutation } from "./innerCorner.js";
import { mountFace, isFaceSupportValid } from "./support.js";
import { supportOffset } from "./surfaceFrame.js";
import { placementIndex } from "./persistence.js";
import { readPistonBlock, registerPistonRepair } from "./pistonRepair.js";
import { queueMutation } from "./mutationController.js";
import { scheduleAffected } from "./cableComponent.js";

export function describePistonBlock(block) {
    if (!block?.isValid || !KIND_BY_ID[block.typeId]) return undefined;
    // Timed devices are free-standing full blocks: their facing is the working face, not a mount,
    // and native "immovable" keeps pistons off them, so there is no support or motion to track.
    if (MACHINE_IDS.has(block.typeId)) return undefined;
    // A Hardlight Panel is natively immovable and nothing supports it: no support or motion to track.
    if (block.typeId === HARDLIGHT_PANEL_ID) return undefined;
    // Push/pull cubes (generator, conduit, elbow) move natively and have no support: pistonRepair.js.
    if (block.typeId === GENERATOR_ID || CONDUIT_IDS.has(block.typeId)) return undefined;
    const face = mountFace(block);
    const pair = INNER_CORNER_IDS.has(block.typeId) ? pairFromPermutation(block.permutation) : undefined;
    const supports = INNER_CORNER_IDS.has(block.typeId) ? innerSupports(block.location, pair) : (() => {
        if (!face) return undefined;
        const [x,y,z] = supportOffset(face);
        return [{ face, position: { x:block.location.x+x, y:block.location.y+y, z:block.location.z+z } }];
    })();
    if (!supports?.length) return undefined;
    return {
        identity: `${block.typeId}|${pair || face}`,
        supports: supports.map(({face: selected, position}) => ({ position, valid: support => isFaceSupportValid(support, selected) }))
    };
}
export const pistonSupport = createNeighborSupport({
    read: readPistonBlock,
    describe: describePistonBlock,
    runJob: job => system.runJob(job),
    remove(block, reason) {
        // A selected support that departed by piston (even if a valid block replaced it) pops the whole
        // device. Any other loss only refreshes: the existing refresh decides, and an inner corner may shrink.
        if (reason !== "support-departed") { scheduleAffected(block); return; }
        const { dimension, location: p } = block;
        dimension.runCommand(`setblock ${p.x} ${p.y} ${p.z} air destroy`);
        try { placementIndex.remove(dimension.id, p); }
        catch (error) { console.warn(`[Starstone] Piston removal persistence: ${error.message}`); }
        scheduleAffected({dimension, location:p});
        queueMutation(dimension, p);
    }
});
let registered = false;
export function registerPistonController() {
    if (registered) return;
    system.beforeEvents.startup.subscribe(({ blockComponentRegistry }) => {
        // Surface onPlace already validates a new device; later changes arrive as neighbour events only.
        blockComponentRegistry.registerCustomComponent("tel_starstone:piston_support", {
            onNeighborChanged(event) { pistonSupport.onNeighborChanged(event); }
        });
    });
    registerPistonRepair();
    registered = true;
}
