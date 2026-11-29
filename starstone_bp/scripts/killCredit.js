// killCredit.js
//
// Kill credit for timed devices (docs/DESIGN.md, "Kill credit, the trident way"): a trap's hits name
// the player who last switched on a generator that is still on in the trap's network. Placing a
// generator counts (it starts enabled); switching one off removes its credit. Redstone inputs carry
// no player, so a network powered only through them credits nobody (drops, no XP).
//
// Stored as one small world dynamic property: { "<dim>|<x>|<y>|<z>": { p: playerId, t: epoch ms } }.
// An entry left by a generator removed without an event (explosion, command) is harmless: lookups
// only consult generators that are still sources of the trap's runtime network.

import { world } from "@minecraft/server";
import runtime from "./networkRuntime.js";
import { nodeRef } from "./blockKeys.js";

const PROPERTY = "starstone:kill_credit";
let credits;

const blockKey = (dimension, l) => `${dimension.id}|${l.x}|${l.y}|${l.z}`;

function load() {
    if (credits) return credits;
    credits = new Map();
    try {
        const text = world.getDynamicProperty(PROPERTY);
        if (typeof text === "string") for (const [key, value] of Object.entries(JSON.parse(text))) credits.set(key, value);
    } catch { /* unreadable: start empty */ }
    return credits;
}

function save() {
    try {
        world.setDynamicProperty(PROPERTY, JSON.stringify(Object.fromEntries(credits)));
    } catch (err) {
        console.warn(`[Starstone] Could not save kill credit: ${err.message}`);
    }
}

// A player switched a generator on (or placed one): its network's traps credit them.
export function creditGenerator(dimension, location, player) {
    if (!player?.id) return;
    load().set(blockKey(dimension, location), { p: player.id, t: Date.now() });
    save();
}

// A generator was switched off or removed.
export function clearGenerator(dimension, location) {
    if (load().delete(blockKey(dimension, location))) save();
}

// Pure choice: the newest credit among the network's source refs ("<key>#<lane>").
export function newestCredit(sourceRefs, creditMap) {
    let best;
    for (const ref of sourceRefs) {
        const entry = creditMap.get(ref.slice(0, ref.lastIndexOf("#")));
        if (entry && (!best || entry.t > best.t)) best = entry;
    }
    return best;
}

// The online player credited for a device at `location`, or undefined.
export function creditedPlayer(dimension, location) {
    const id = runtime.networkIdOf(nodeRef(dimension, location, "main"));
    const record = id === undefined ? undefined : runtime.networkOf(id);
    if (!record) return undefined;
    const best = newestCredit(record.sources, load());
    if (!best) return undefined;
    return world.getAllPlayers().find(player => player.id === best.p);
}

// Tests reset the in-memory copy.
export function resetKillCreditForTests() {
    credits = undefined;
}
