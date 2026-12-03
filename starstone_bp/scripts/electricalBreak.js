// electricalBreak.js
//
// A player broke a Starstone block: forget its placement and split the networks it was part of. Core blocks come
// through main.js's filtered playerBreakBlock subscription; neon letters through the shared surface component's
// onPlayerBreak (the letters pack may be off, and a filtered subscription made at world load missed direct breaks,
// owner in game 2026-12-02).
import { system } from "@minecraft/server";
import { KIND_BY_ID } from "./constants.js";
import { placementIndex } from "./persistence.js";
import { removeAndSplitNetwork, captureRemovedNetworks } from "./networkController.js";

const TAG = "[Starstone]";

// When a Starstone block is removed, its old network must be re-fragmented
// using its cached nodes. The removed type comes from
// event.brokenBlockPermutation, because event.block already holds air or the
// replacement block. Every cached network that references the removed block is
// captured synchronously in the event, then the re-fragmentation is deferred so
// it can safely update surviving blocks. Non-Starstone removals are
// skipped.
export function handleElectricalBreak(event) {
    if (KIND_BY_ID[event.brokenBlockPermutation.type.id] === undefined) {
        return;
    }
    const dimension = event.dimension;
    const { x, y, z } = event.block.location;
    try {
        placementIndex.remove(dimension.id, { x, y, z });
    } catch (err) {
        console.warn(`${TAG} Could not persist removal: ${err.message}`);
    }
    const capture = captureRemovedNetworks(dimension, x, y, z);
    system.run(() => {
        try {
            return removeAndSplitNetwork(capture).catch((err) => {
                console.warn(`${TAG} Could not split network after removal: ${err.message}`);
            });
        } catch (err) {
            console.warn(`${TAG} Could not split network after removal: ${err.message}`);
        }
    });
}
