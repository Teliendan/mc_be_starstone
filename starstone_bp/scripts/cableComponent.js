import { neonLetterComponent } from "./neonLetters.js";
import { message } from "./messages.js";
import { world, system, BlockPermutation } from "@minecraft/server";
import { isSupportValid, isFaceSupportValid, dropAndClear, mountFace } from "./support.js";
import { worldOffset, supportOffset, faceNormal } from "./surfaceFrame.js";
import { cableConnectionMask } from "./cableTopology.js";
import { outerArmMask, innerOuterArmBits, outerContactedFaces, outerCornerOffset } from "./cornerTopology.js";
import { innerSupports, stateOfFaces, facesOfPair, pairFromPermutation, withFacePair, faceSetStates,
    armsFromPermutation, withArms, innerArmBits, contactedFaces, externalArms } from "./innerCorner.js";
import { descriptorForBlock, cableDescriptor } from "./electricalBlocks.js";
import { extendFromPlacement, captureRemovedNetworks, removeAndSplitNetwork } from "./networkController.js";
import { CABLE_ID, INNER_CORNER_IDS, KIND_BY_ID, SURFACE_IDS, ARM_NAMES, ARM_BITS, FACE_LIST } from "./constants.js";
import { placementIndex } from "./persistence.js";
import { trackInput, refreshAdapterVisuals, reactToRedstoneUpdate } from "./redstoneAdapters.js";
import { queueMutation } from "./mutationController.js";
import { pistonSupport } from "./pistonController.js";
import { topologyChanged } from "./networkEvents.js";
import { readBlock, chunkOf, NEIGHBOR_OFFSETS_18 } from "./blockKeys.js";
import { placementFacing, AXIS_OF_FACING } from "./pistonFacing.js";

const pending = new Map();
const discoveries = new Map();
let flushScheduled = false;
function scheduleFlush() {
    if (flushScheduled) return;
    flushScheduled = true;
    system.run(() => { flushScheduled = false; flushPending(); });
}
function queue(map, dim, location) {
    if (!map.has(dim)) map.set(dim, new Set());
    map.get(dim).add(`${location.x},${location.y},${location.z}`);
}
export function scheduleAffected(block) {
    const { dimension, location } = block;
    queue(pending, dimension, location);
    for (const [dx,dy,dz] of NEIGHBOR_OFFSETS_18) {
        queue(pending, dimension, { x: location.x + dx, y: location.y + dy, z: location.z + dz });
    }
    scheduleFlush();
}
export function schedulePlaced(block) {
    trackInput(block);
    try {
        placementIndex.record(block);
    } catch (err) {
        // A persistence failure must not stop the live network from updating.
        console.warn(`[Starstone] Could not persist placement: ${err.message}`);
    }
    topologyChanged(block.dimension, block.location);
    scheduleAffected(block);
    queue(discoveries, block.dimension, block.location);
}

// A cell in another chunk column whose chunk is not loaded: its content is unknown.
function unknownCell(dimension, location, x, z) {
    if (chunkOf(x) === chunkOf(location.x) && chunkOf(z) === chunkOf(location.z)) return false;
    try { return !dimension.isChunkLoaded({ x, y: location.y, z }); } catch { return true; }
}
// A neighbor cable exposes potential contacts regardless of its old mask. An arm
// whose direct or outside-edge neighbour is in an unloaded chunk keeps its drawn
// state: unloaded is not proof of removal (owner M50, a border cable lost an arm).
export function computeCableMask(block) {
    const face = mountFace(block);
    if (!face) return 0;
    const neighbors = {};
    const { x,y,z } = block.location;
    const normal = faceNormal(face);
    let unknown = 0;
    for (const arm of ARM_NAMES) {
        const [dx,dy,dz] = worldOffset(face, arm);
        if (unknownCell(block.dimension, block.location, x+dx, z+dz) ||
            unknownCell(block.dimension, block.location, x+dx-normal[0], z+dz-normal[2])) unknown |= ARM_BITS[arm];
        const nb = readBlock(block.dimension, { x: x+dx, y: y+dy, z: z+dz });
        if (!nb?.isValid) continue;
        neighbors[arm] = nb.type.id === CABLE_ID
            ? cableDescriptor({ mountFace: mountFace(nb), connections: 15 })
            : descriptorForBlock(nb);
    }
    const mask = cableConnectionMask(face, neighbors) |
        outerArmMask(face, diagonalReader(block.dimension, block.location));
    return unknown ? mask | (block.permutation.getState("starstone:connections") & unknown) : mask;
}
function removeUnsupported(block) {
    const { x,y,z } = block.location;
    const snapshot = { dimension: block.dimension, location: { x,y,z } };
    const capture = captureRemovedNetworks(block.dimension, x,y,z);
    dropAndClear(block, () => {
        try {
            placementIndex.remove(snapshot.dimension.id, snapshot.location);
        } catch (err) {
            console.warn(`[Starstone] Could not persist support removal: ${err.message}`);
        }
        scheduleAffected(snapshot);
        removeAndSplitNetwork(capture).catch(err => console.warn(`[Starstone] Support split: ${err.message}`));
    });
}
// The descriptor seen from a neighboring surface. A cable exposes its potential
// arms regardless of its old mask, so contacts are symmetric on first sight.
function contactDescriptor(dimension, location) {
    const nb = readBlock(dimension, location);
    if (!nb?.isValid) return undefined;
    return nb.type.id === CABLE_ID
        ? cableDescriptor({ mountFace: mountFace(nb), connections: 15 })
        : descriptorForBlock(nb);
}
function supportedFaces(dimension, location) {
    const result = [];
    for (const face of FACE_LIST) {
        const [dx,dy,dz] = supportOffset(face);
        const support = readBlock(dimension, { x: location.x+dx, y: location.y+dy, z: location.z+dz });
        if (support && isFaceSupportValid(support, face)) result.push(face);
    }
    return result;
}
function neighborReader(dimension, location) {
    const cache = new Map();
    return face => {
        if (!cache.has(face)) {
            const [dx,dy,dz] = faceNormal(face);
            cache.set(face, contactDescriptor(dimension, { x: location.x+dx, y: location.y+dy, z: location.z+dz }));
        }
        return cache.get(face);
    };
}
// Descriptors one outside edge away, keyed by diagonal offset.
function diagonalReader(dimension, location) {
    const cache = new Map();
    return ([dx,dy,dz]) => {
        const key = `${dx},${dy},${dz}`;
        if (!cache.has(key))
            cache.set(key, contactDescriptor(dimension, { x: location.x+dx, y: location.y+dy, z: location.z+dz }));
        return cache.get(key);
    };
}
// The face set and visual arms an inner corner should show now. Returns
// undefined when fewer than two perpendicular faces keep support, and null
// when a support is unreadable, which is never proof that it was removed.
export function computeInnerCornerState(block) {
    const { dimension, location } = block;
    const active = facesOfPair(pairFromPermutation(block.permutation)) || [];
    for (const { position } of innerSupports(location, stateOfFaces(active)) || []) {
        const support=readBlock(dimension, position);
        if (!support || support.typeId === "minecraft:moving_block") return null;
    }
    const supported = supportedFaces(dimension, location);
    const neighborAt = neighborReader(dimension, location);
    const diagonalAt = diagonalReader(dimension, location);
    // A conductor that arrives on another supported face, directly or around
    // an outside edge, joins the corner; a face whose own support vanished is
    // dropped instead of the whole bend.
    const grown = [...contactedFaces(supported, neighborAt), ...outerContactedFaces(supported, diagonalAt)];
    const pair = stateOfFaces([...active.filter(face => supported.includes(face)), ...grown]);
    if (!pair) return undefined;
    let arms = innerArmBits(pair, neighborAt) | innerOuterArmBits(pair, diagonalAt);
    // An arm whose direct or outside-edge neighbour sits in an unloaded chunk keeps its drawn
    // state (same rule as computeCableMask, owner M50): unknown is not proof of removal.
    if (pair === pairFromPermutation(block.permutation)) {
        let unknown = 0;
        for (const { face, toward, bit } of externalArms(facesOfPair(pair))) {
            const [nx, ny, nz] = faceNormal(toward);
            const offset = outerCornerOffset(face, toward);
            if (unknownCell(dimension, location, location.x + nx, location.z + nz) ||
                (offset && unknownCell(dimension, location, location.x + offset[0], location.z + offset[2]))) unknown |= 1 << bit;
        }
        if (unknown) arms = (arms & ~unknown) | (armsFromPermutation(block.permutation) & unknown);
    }
    return { pair, arms };
}
// `permutation` showing `pair`. A pair stored on the other corner block resolves
// that block's permutation: same powered look, arms cleared (the bit layouts differ).
export function cornerPermutation(permutation, pair) {
    const { id, states } = faceSetStates(pair);
    if (permutation.type.id === id) return withFacePair(permutation, pair);
    return BlockPermutation.resolve(id, { ...states,
        "starstone:powered": Boolean(permutation.getState("starstone:powered")) });
}
export function refreshInnerCorner(block, { notify = true } = {}) {
    if (!block?.isValid || !INNER_CORNER_IDS.has(block.type.id)) return;
    if (pistonSupport.isPending(block.dimension, block.location)) return;
    const next = computeInnerCornerState(block);
    if (next === null) return;
    if (next === undefined) { removeUnsupported(block); return; }
    const oldPair = pairFromPermutation(block.permutation);
    let permutation = block.permutation;
    if (oldPair !== next.pair) permutation = cornerPermutation(permutation, next.pair);
    if (armsFromPermutation(permutation) !== next.arms) permutation = withArms(permutation, next.arms);
    if (permutation === block.permutation) return;
    block.setPermutation(permutation);
    if (oldPair !== next.pair && notify) {
        // Other faces change which neighbors may draw arms and join the graph.
        scheduleAffected(block);
        try { queueMutation(block.dimension, block.location); }
        catch (err) { console.warn(`[Starstone] Inner corner rebuild: ${err.message}`); }
    }
}
// Repair refreshes masks before discovering graph edges.
export function refreshCable(block) {
    if (block?.isValid && INNER_CORNER_IDS.has(block.type.id)) refreshInnerCorner(block);
    if (block?.isValid && block.type.id === CABLE_ID) {
        const mask = computeCableMask(block);
        if (block.permutation.getState("starstone:connections") !== mask) {
            block.setPermutation(block.permutation.withState("starstone:connections", mask));
        }
    }
}
function refreshSurface(dim, block, x, y, z) {
    if (pistonSupport.isPending(dim, block.location)) return;
    try {
        let supports;
        if (INNER_CORNER_IDS.has(block.type.id)) {
            supports=innerSupports(block.location,pairFromPermutation(block.permutation));
        } else {
            const [dx,dy,dz]=supportOffset(mountFace(block));
            supports=[{position:{x:x+dx,y:y+dy,z:z+dz}}];
        }
        // An unavailable support is not proof it was destroyed.
        if (!supports || supports.some(({position})=> {
            const support=readBlock(dim,position);
            return !support || support.typeId === "minecraft:moving_block";
        })) return;
        if (!isSupportValid(block)) removeUnsupported(block);
        else if (block.type.id === CABLE_ID || INNER_CORNER_IDS.has(block.type.id)) refreshCable(block);
        else refreshAdapterVisuals(block);
    } catch (err) { console.warn(`[Starstone] Surface refresh: ${err.message}`); }
}
export function flushPending() {
    const work = [...pending];
    pending.clear();
    // Corners settle their faces first, so neighboring cables in the same pass
    // already see the faces they may connect to. The corner pass only rewrites
    // corner states (removals are deferred), so it alone reads every queued
    // position; the second pass re-reads just the other surfaces it found.
    const others = [];
    for (const [dim, positions] of work) for (const key of positions) {
        const [x,y,z] = key.split(",").map(Number);
        const block = readBlock(dim, { x,y,z });
        if (!block?.isValid || !SURFACE_IDS.has(block.type.id)) continue;
        if (INNER_CORNER_IDS.has(block.type.id)) refreshSurface(dim, block, x, y, z);
        else others.push([dim, x, y, z]);
    }
    for (const [dim, x, y, z] of others) {
        const block = readBlock(dim, { x,y,z });
        if (block?.isValid && SURFACE_IDS.has(block.type.id) && !INNER_CORNER_IDS.has(block.type.id)) {
            refreshSurface(dim, block, x, y, z);
        }
    }
    const seeds = [...discoveries];
    discoveries.clear();
    for (const [dim, positions] of seeds) {
        for (const key of positions) {
            const [x,y,z] = key.split(",").map(Number);
            const block = readBlock(dim, { x,y,z });
            if (!block?.isValid || !KIND_BY_ID[block.type.id]) continue;
            if (SURFACE_IDS.has(block.type.id) && !isSupportValid(block)) continue;
            extendFromPlacement(block).catch(err => console.warn(`[Starstone] Placement discovery: ${err.message}`));
        }
    }
}
function cornerPlacementState(dimension, location, clickedFace) {
    const supported=supportedFaces(dimension,location);
    const contacted=[...contactedFaces(supported,neighborReader(dimension,location)),
        ...outerContactedFaces(supported,diagonalReader(dimension,location))];
    // A block placer may target an existing thin cable rather than the bare
    // supporting face. The selected supports, not the clicked face, decide
    // whether this cell can contain an inner corner. Bare faces join only when
    // the contacted ones cannot form a bend on their own.
    const chosen=[...new Set([...contacted,...(supported.includes(clickedFace)?[clickedFace]:[])])];
    return stateOfFaces(chosen) || stateOfFaces(supported);
}
export function registerCableComponent() {
    system.beforeEvents.startup.subscribe(init => {
        const surface = {
            beforeOnPlayerPlace(event) {
                try {
                    const face = String(event.face).toLowerCase();
                    const [dx,dy,dz] = supportOffset(face);
                    const { x,y,z } = event.block.location;
                    const location = { x:x+dx, y:y+dy, z:z+dz };
                    const dimension = event.dimension;
                    if (!dimension.isChunkLoaded(location)) { event.cancel = true; return; }
                    event.cancel = !isFaceSupportValid(dimension.getBlock(location), face);
                } catch {
                    // An unreadable support is not a valid player placement.
                    event.cancel = true;
                }
            },
            onPlace({ block }) { schedulePlaced(block); },
            onPlayerBreak({ block }) { scheduleAffected(block); }
        };
        init.blockComponentRegistry.registerCustomComponent("starstone:cable", surface);
        init.blockComponentRegistry.registerCustomComponent("starstone:bridge", surface);
        init.blockComponentRegistry.registerCustomComponent("starstone:surface", surface);
        // Neon letters (optional pack): the surface rules plus their mount and dye handling.
        init.blockComponentRegistry.registerCustomComponent("starstone:neon_letter", neonLetterComponent(surface));
        // onRedstoneUpdate needs minecraft:redstone_consumer, which only the input block has.
        init.blockComponentRegistry.registerCustomComponent("starstone:input_surface",
            { ...surface, onRedstoneUpdate: reactToRedstoneUpdate });
        init.blockComponentRegistry.registerCustomComponent("starstone:inner_corner", {
            beforeOnPlayerPlace(event) {
                try {
                    const face=String(event.face).toLowerCase();
                    const state=cornerPlacementState(event.dimension,event.block.location,face);
                    // Reads may be unavailable in this read-only callback. A
                    // missing result is rechecked after placement, where the
                    // world state is authoritative.
                    if (!state) return;
                    event.permutationToPlace=cornerPermutation(event.permutationToPlace,state);
                } catch (err) {
                    // Some world reads are unavailable during the read-only
                    // before event. Complete placement in onPlace instead.
                    console.warn(`[Starstone] Inner corner pre-place deferred: ${err.message}`);
                }
            },
            onPlace({block,player}) {
                try {
                    // Keep the face set chosen before placement while it is
                    // still supported; the clicked face is not available here.
                    const placed=pairFromPermutation(block.permutation);
                    const supported=supportedFaces(block.dimension,block.location);
                    const state=placed && facesOfPair(placed).every(face=>supported.includes(face))
                        ? placed : cornerPlacementState(block.dimension,block.location);
                    if (!state) {
                        system.run(()=>{
                            try { player?.sendMessage(message("corner.support")); }
                            catch { /* Player may have left before the next tick. */ }
                        });
                        removeUnsupported(block);
                        return;
                    }
                    if (pairFromPermutation(block.permutation)!==state)
                        block.setPermutation(cornerPermutation(block.permutation,state));
                    // Placement discovery below rebuilds the graph once.
                    refreshInnerCorner(block,{notify:false});
                    schedulePlaced(block);
                } catch (err) {
                    console.warn(`[Starstone] Inner corner placement failed: ${err.message}`);
                    removeUnsupported(block);
                }
            },
            onPlayerBreak({block}) {scheduleAffected(block);}
        });
        init.blockComponentRegistry.registerCustomComponent("starstone:conduit", {
            onPlace({ block }) { schedulePlaced(block); },
            beforeOnPlayerPlace(event) {
                // Piston-style: the axis points at the player (pistonFacing.js); the clicked face only
                // when there is no player.
                const face = placementFacing(event) || String(event.face).toLowerCase();
                event.permutationToPlace = event.permutationToPlace.withState("starstone:axis", AXIS_OF_FACING[face] || "z");
            }
        });
    });
    world.afterEvents.playerBreakBlock.subscribe(event => {
        scheduleAffected(event.block);
    });
    world.afterEvents.playerPlaceBlock.subscribe(event => {
        scheduleAffected(event.block);
    });
}
