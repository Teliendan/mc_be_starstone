// sorter.js
//
// Starstone Sorter (docs/SORTER.md): while powered it moves the items that match its filter from above (a container, or
// items lying or floating there) and from hoppers pointing into it, straight into the container at its spout.
//
// - The block's own container holds the filter samples, never the goods: vanilla hoppers ignore custom containers, so
//   nothing can take the samples, and the move itself is scripted.
// - No script while unpowered: the native looping tick exists only in the powered permutation. It registers the Sorter
//   and re-reads its filter and side hoppers; one shared interval does the moves, each Sorter on every BEAT-th tick.
// - Nothing is held in between: an item leaves its source only in the same step in which the target accepts it.

import { world, system } from "@minecraft/server";
import { SORTER_ID, STATE_POWERED, sorterFaces } from "./constants.js";
import { schedulePlaced } from "./cableComponent.js";

const TAG = "[Starstone]";
export const BEAT = 4;               // ticks between a Sorter's moves; a hopper passes an item on after 8
export const ITEMS_PER_BEAT = 2;     // from containers: 2 per 4 ticks = 10 items a second, four times a hopper
export const SLOTS_PER_BEAT = 9;     // slot reads per beat and source; a large chest is read in turns
export const STACKS_PER_BEAT = 4;    // dropped stacks per beat, taken whole as a hopper does
const ARMED_COMPONENT = "tel_starstone:sorter_armed";
const INVENTORY = "minecraft:inventory";
const HOPPER = "minecraft:hopper";
const DIRS = {
    down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0]
};
const SIDES = ["north", "south", "west", "east"];
// minecraft:hopper facing_direction that points back at the Sorter, by the side the hopper stands on.
const HOPPER_FACING_BACK = { north: 3, south: 2, west: 5, east: 4 };

// --- Pure rules (unit-tested) --------------------------------------------------------------

// Plain vanilla storage. Every other vanilla block with an inventory has slots with rules of their own (fuel,
// ingredients, one item a slot), which a scripted move would break: a hopper in between keeps them.
const PLAIN = new Set(["chest", "trapped_chest", "barrel", "hopper", "dropper", "dispenser"]);
// Where a hopper takes finished goods from machines above it: furnace result, brewing stand bottles.
const RESULT_SLOTS = {
    furnace: [2], lit_furnace: [2], blast_furnace: [2], lit_blast_furnace: [2], smoker: [2], lit_smoker: [2],
    brewing_stand: [1, 2, 3]
};
const isShulkerBox = typeId => typeId.endsWith("shulker_box");

export function acceptsItems(typeId) {
    if (typeId === SORTER_ID) return false;          // its slots are a filter, not storage
    if (!typeId.startsWith("minecraft:")) return true;  // other add-ons' containers
    const name = typeId.slice(10);
    return PLAIN.has(name) || name.endsWith("copper_chest") || isShulkerBox(name);
}

// The slots to take from: "all", a list, or undefined when the block is no source.
export function sourceSlots(typeId) {
    return acceptsItems(typeId) ? "all" : RESULT_SLOTS[typeId.replace("minecraft:", "")];
}

export const phaseOf = l => (((l.x + 2 * l.z + 3 * l.y) % BEAT) + BEAT) % BEAT;

function potionKey(item) {
    const potion = item.getComponent("minecraft:potion");
    return potion ? `${potion.potionEffectType.id}|${potion.potionDeliveryType.id}` : undefined;
}

// Samples by type id. Returns undefined for an empty filter (which moves nothing).
export function readFilter(container) {
    let filter;
    for (let slot = 0; slot < container.size; slot++) {
        const sample = container.getItem(slot);
        if (!sample) continue;
        filter ??= new Map();
        const same = filter.get(sample.typeId);
        if (same) same.push(sample); else filter.set(sample.typeId, [sample]);
    }
    return filter;
}

// Stackable items match when they would stack with a sample. Items that never stack (tools, armour, books) match by
// type, whatever their wear, enchantments or name; potions also need the same effect.
export function matches(filter, item) {
    const samples = filter.get(item.typeId);
    if (!samples) return false;
    if (item.maxAmount > 1) return samples.some(sample => sample.isStackableWith(item));
    const key = potionKey(item);
    return key === undefined || samples.some(sample => potionKey(sample) === key);
}

// --- Moving ------------------------------------------------------------------------------------

// Target: { container, shulker }. Shulker boxes never go into shulker boxes.
const refuses = (target, item) => target.shulker && isShulkerBox(item.typeId);

// Move up to `limit` of one slot's stack. Returns the number moved.
function moveFromSlot(source, slot, item, target, limit) {
    if (refuses(target, item)) return 0;
    if (item.maxAmount === 1) {
        // The engine moves the real stack: wear, enchantments, names and box contents go with it.
        if (!target.container.emptySlotsCount) return 0;
        source.transferItem(slot, target.container);
        return 1;
    }
    const count = Math.min(limit, item.amount);
    const part = item.clone();
    part.amount = count;
    const moved = count - (target.container.addItem(part)?.amount ?? 0);
    if (!moved) return 0;
    if (moved === item.amount) {
        source.setItem(slot, undefined);
    } else {
        item.amount -= moved;
        source.setItem(slot, item);
    }
    return moved;
}

// Take matching items from one container, starting at the slot where the last beat stopped. cursors: source key -> slot.
export function pullFromContainer(source, slots, filter, target, limit, cursors, key) {
    const count = slots === "all" ? source.size : slots.length;
    let at = (cursors.get(key) ?? 0) % count;
    let moved = 0;
    if (slots !== "all" || source.emptySlotsCount < source.size) {
        for (let reads = Math.min(count, SLOTS_PER_BEAT); reads > 0 && moved < limit; reads--) {
            const slot = slots === "all" ? at : slots[at];
            const item = source.getItem(slot);
            if (item && matches(filter, item)) moved += moveFromSlot(source, slot, item, target, limit - moved);
            if (moved < limit) at = (at + 1) % count;
        }
    }
    cursors.set(key, at);
    return moved;
}

// Take matching dropped stacks in the cell above, whole. What does not fit stays behind as the same drop.
export function collectDrops(dimension, cell, filter, target) {
    let taken = 0;
    for (const entity of dimension.getEntities({ type: "minecraft:item", location: cell, volume: { x: 1, y: 1, z: 1 } })) {
        if (taken >= STACKS_PER_BEAT) break;
        const item = entity.getComponent("minecraft:item")?.itemStack;
        if (!item || !matches(filter, item) || refuses(target, item)) continue;
        const before = item.amount;     // addItem is not documented to leave its argument alone
        const left = target.container.addItem(item);
        if (left && left.amount >= before) continue;
        taken++;
        const { location } = entity, velocity = entity.getVelocity();
        entity.remove();
        if (left) {
            const rest = dimension.spawnItem(left, location);
            rest.clearVelocity();
            rest.applyImpulse(velocity);
        }
    }
    return taken;
}

// --- Registry and beat -----------------------------------------------------------------------

const armed = new Map(); // key -> { dimension, location, phase, filter, hoppers, cursors }
let beatHandle;

const keyOf = (dimension, l) => `${dimension.id}|${l.x}|${l.y}|${l.z}`;
const beside = (l, face) => ({ x: l.x + DIRS[face][0], y: l.y + DIRS[face][1], z: l.z + DIRS[face][2] });

export const armedSorters = () => armed.size;

function loadedBlock(dimension, location) {
    const { min, max } = dimension.heightRange;
    if (location.y < min || location.y >= max || !dimension.isChunkLoaded(location)) return undefined;
    return dimension.getBlock(location);
}

const inventoryOf = block => block?.getComponent(INVENTORY)?.container;

// A hopper beside the Sorter that points into it and is not locked by redstone (toggle_bit).
function feeds(block, side) {
    return block?.typeId === HOPPER && block.permutation.getState("facing_direction") === HOPPER_FACING_BACK[side] &&
        !block.permutation.getState("toggle_bit");
}

// The powered state's native tick (every 20 ticks): register, and refresh what changes rarely.
export function armSorter(block) {
    const { dimension, location } = block;
    const key = keyOf(dimension, location);
    let entry = armed.get(key);
    if (!entry) {
        entry = { dimension, location: { ...location }, phase: phaseOf(location), cursors: new Map() };
        armed.set(key, entry);
    }
    entry.filter = readFilter(inventoryOf(block));
    entry.hoppers = SIDES.filter(side => loadedBlock(dimension, beside(location, side))?.typeId === HOPPER);
    beatHandle ??= system.runInterval(() => beatAt(system.currentTick), 1);
}

function unregister(key) {
    armed.delete(key);
    if (armed.size || beatHandle === undefined) return;
    system.clearRun(beatHandle);
    beatHandle = undefined;
}

function sort(key, entry) {
    const { dimension, location, filter, cursors } = entry;
    const block = loadedBlock(dimension, location);
    if (block?.typeId !== SORTER_ID || !block.permutation.getState(STATE_POWERED)) { unregister(key); return; }
    if (!filter) return;
    const { spout } = sorterFaces(block.permutation);
    const targetBlock = loadedBlock(dimension, beside(location, spout));
    const container = targetBlock && acceptsItems(targetBlock.typeId) ? inventoryOf(targetBlock) : undefined;
    if (!container) return;
    const target = { container, shulker: isShulkerBox(targetBlock.typeId) };

    let left = ITEMS_PER_BEAT;
    for (const side of entry.hoppers) {
        if (side === spout || left <= 0) continue;
        const hopper = loadedBlock(dimension, beside(location, side));
        if (feeds(hopper, side)) left -= pullFromContainer(inventoryOf(hopper), "all", filter, target, left, cursors, side);
    }
    const above = beside(location, "up");
    const aboveBlock = loadedBlock(dimension, above);
    if (!aboveBlock) return;
    const slots = sourceSlots(aboveBlock.typeId);
    const source = slots && inventoryOf(aboveBlock);
    if (!source) collectDrops(dimension, above, filter, target);
    else if (left > 0) pullFromContainer(source, slots, filter, target, left, cursors, "up");
}

export function beatAt(tick) {
    for (const [key, entry] of armed) {
        if (tick % BEAT !== entry.phase) continue;
        try {
            sort(key, entry);
        } catch (err) {
            console.warn(`${TAG} Sorter move failed: ${err.message}`);
        }
    }
}

// --- Block components ------------------------------------------------------------------------

export function registerSorter() {
    system.beforeEvents.startup.subscribe(({ blockComponentRegistry: registry }) => {
        registry.registerCustomComponent(SORTER_ID, {
            onPlace({ block }) { schedulePlaced(block); }
        });
        // Only on the powered states, next to their minecraft:tick.
        registry.registerCustomComponent(ARMED_COMPONENT, {
            onTick({ block }) {
                try { armSorter(block); } catch (err) { console.warn(`${TAG} Could not arm Sorter: ${err.message}`); }
            }
        });
    });
}
