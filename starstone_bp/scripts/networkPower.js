// networkPower.js
//
// Power rules of a runtime network record, kept apart from networkController.js so persistence, the walk code and the
// controller can all use them (no controller imports here).
//
// An ordinary network is on when any of its sources is on (anySourceOnSteps). A Hardlight Panel group has no sources:
// it is on when any lane that feeds it is on (panelPoweredSteps), and the feeding network never learns about it
// (docs/DESIGN.md "Hardlight Panel": one-way links, a feed contact is never an edge).

import runtime, { isCompleteNetwork, warmProbes } from "./networkRuntime.js";
import { descriptorForBlock } from "./electricalBlocks.js";
import { parseNodeRef } from "./blockKeys.js";
import { SLICE_SOURCES } from "./slicing.js";
import { resolveNetworkPowerSteps } from "./networkEvents.js";
import { PANEL_SOUND_ON, PANEL_SOUND_OFF } from "./constants.js";

// True when at least one source node in the discovered network is currently on.
// Every node of a single discovery shares the seed's dimension, so each source
// ref resolves through that one dimension. A source ref is "<dim>|<x>|<y>|<z>#<lane>".
// A generator: yields every SLICE_SOURCES sources (two native reads each).
export function* anySourceOnSteps(discovered, dimension) {
    let counted = 0;
    for (const ref of discovered.sources) {
        if (++counted % SLICE_SOURCES === 0) yield;
        const { x, y, z } = parseNodeRef(ref);
        let block;
        try {
            if (!dimension.isChunkLoaded({ x, y, z })) continue;
            block = dimension.getBlock({ x, y, z });
        }
        catch { continue; }
        if (!block || !block.isValid) {
            continue;
        }
        const descriptor = descriptorForBlock(block);
        if (descriptor && descriptor.lanes.some((lane) => lane && lane.sourceOn)) {
            return true;
        }
    }
    return false;
}

// Is the feeder lane `ref` on? Mirrors the "live complete wins, saved metadata may only add" rule
// (staleMetadata.test): a live network that is on, or that is complete, decides; otherwise the saved graph; with
// neither (the feeder is not indexed yet) the lane's own block state.
export function* feedPoweredSteps(ref, dimension) {
    const id = runtime.networkIdOf(ref);
    const live = id === undefined ? undefined : runtime.networkOf(id);
    if (live) {
        yield* warmProbes(live);
        if (live.powered || isCompleteNetwork(live, dimension)) return Boolean(live.powered);
    }
    const logical = yield* resolveNetworkPowerSteps({ nodes: new Set([ref]) }, dimension);
    if (logical !== undefined) return logical;
    if (live) return false;
    const { x, y, z, lane } = parseNodeRef(ref);
    try {
        if (!dimension.isChunkLoaded({ x, y, z })) return false;
        const block = dimension.getBlock({ x, y, z });
        const descriptor = block?.isValid ? descriptorForBlock(block) : undefined;
        return Boolean(descriptor?.lanes.some(l => l && l.id === lane && (l.powered || l.sourceOn)));
    } catch {
        return false;
    }
}

// A panel group is on when any feeder lane is on; stops at the first one. Yields every SLICE_SOURCES feeds.
export function* panelPoweredSteps(feeds, dimension) {
    let counted = 0;
    for (const ref of feeds || []) {
        if (yield* feedPoweredSteps(ref, dimension)) return true;
        if (++counted % SLICE_SOURCES === 0) yield;
    }
    return false;
}

// The power of a discovered or registered record: feeders for a panel group, sources for any other network.
export function networkPowerSteps(record, dimension) {
    return record.panel ? panelPoweredSteps(record.feeds, dimension) : anySourceOnSteps(record, dimension);
}

// A group of panels with the given on/off counts switches when some panel is in the other state.
export function panelSwitched(states, powered) {
    return powered ? states.off > 0 : states.on > 0;
}

// One sound per group per switch, at the group's centre. An unloaded or invalid location skips the sound.
export function* panelSoundSteps(nodes, dimension, on) {
    let x = 0, y = 0, z = 0, count = 0;
    for (const ref of nodes) {
        const p = parseNodeRef(ref);
        x += p.x; y += p.y; z += p.z;
        if (++count % SLICE_SOURCES === 0) yield;
    }
    if (!count) return;
    try {
        dimension.playSound(on ? PANEL_SOUND_ON : PANEL_SOUND_OFF, { x: x / count + 0.5, y: y / count + 0.5, z: z / count + 0.5 });
    } catch { /* unloaded or invalid location: no sound */ }
}
