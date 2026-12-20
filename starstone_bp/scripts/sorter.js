// sorter.js
//
// Starstone Sorter (docs/SORTER.md): while powered it moves the items that match its filter from above (a container, or
// items lying or floating there) and from hoppers pointing into it, straight into the container at its spout. A chest
// boat, chest minecart or hopper minecart counts as a container on both ends.
//
// - The block's own container holds the filter samples. Vanilla hoppers ignore custom containers, so nothing else can take
//   them, and the move itself is scripted. One item always stays in a slot; more than one is goods: it leaves by the spout
//   first, and what the spout cannot take waits there (pad).
// - No script while unpowered: the native looping tick exists only in the powered permutation. It registers the Sorter
//   and re-reads its filter and side hoppers; one shared interval does the moves, each Sorter on every BEAT-th tick.
// - An item leaves its source only in the same step in which the target or a filter slot accepts it.

import { world, system } from "@minecraft/server";
import { SORTER_ID, STATE_POWERED, sorterFaces } from "./constants.js";
import { schedulePlaced } from "./cableComponent.js";
import { isMachine, fillSlots, emptySlots, staysInside, fillCrafter, CRAFTER } from "./sorterMachines.js";

const TAG = "[Starstone]";
export const BEAT = 4;               // ticks between a Sorter's moves; a hopper passes an item on after 8
export const ITEMS_PER_BEAT = 2;     // from containers: 2 per 4 ticks = 10 items a second, four times a hopper
export const SLOTS_PER_BEAT = 9;     // slot reads per beat and source; a large chest is read in turns
export const OWN_SLOTS_PER_BEAT = 3; // filter slots checked for extras per beat, only while there are any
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

// Plain vanilla storage. Furnaces and brewing stands follow sorterMachines.js. Other vanilla blocks with an inventory
// need a hopper in between. The crafter is a target only, through its own component (fillCrafter).
const PLAIN = new Set(["chest", "trapped_chest", "barrel", "hopper", "dropper", "dispenser"]);
// Entities with a container, and their hitboxes (width, height) as in the vanilla entity files.
const CARTS = new Map([
    ["minecraft:chest_boat", [1.4, 0.455]], ["minecraft:chest_minecart", [0.98, 0.7]], ["minecraft:hopper_minecart", [0.98, 0.7]]
]);
const DROP = "minecraft:item";
const DROP_SIZE = [0.25, 0.25];
const REACH = 0.7;                   // half of the widest hitbox: how far outside a cell an overlapping entity can stand
const isShulkerBox = typeId => typeId.endsWith("shulker_box");

export function acceptsItems(typeId) {
    if (typeId === SORTER_ID) return false;          // its slots are a filter, not storage
    if (!typeId.startsWith("minecraft:")) return true;  // other add-ons' containers
    const name = typeId.slice(10);
    return PLAIN.has(name) || name.endsWith("copper_chest") || isShulkerBox(name);
}

// The slots to take from: "all", a list, or undefined when the block is no source.
export function sourceSlots(typeId) {
    return acceptsItems(typeId) ? "all" : isMachine(typeId) ? emptySlots(typeId) : undefined;
}

// As a hopper: any part of the hitbox inside the cell counts. Entity locations are the middle of the hitbox's floor.
export function overlapsCell(location, [width, height], cell) {
    const reach = (1 + width) / 2;
    return Math.abs(location.x - cell.x - 0.5) < reach && Math.abs(location.z - cell.z - 0.5) < reach &&
        location.y < cell.y + 1 && location.y + height > cell.y;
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

// Target: { container, shulker, machine, fromAbove, entityId }, { grid } for a crafter, or {} when nothing is at the spout;
// `pad` is the Sorter's own container, for what the target cannot take. Shulker boxes never go into shulker boxes.
const refuses = (target, item) => target.shulker && isShulkerBox(item.typeId);

// The machine slot that still has room for the item, or undefined.
function machineSlot(target, item) {
    return fillSlots(target.machine, target.fromAbove, item).find(slot => {
        const there = target.container.getItem(slot);
        return !there || (there.amount < there.maxAmount && there.isStackableWith(item));
    });
}

// Put a stack in, as much as fits. Returns the number accepted.
function store(target, item) {
    if (target.grid) return fillCrafter(target.grid, item);
    if (!target.container) return 0;
    const count = item.amount;
    if (!target.machine) return count - (target.container.addItem(item)?.amount ?? 0);
    const slot = machineSlot(target, item);
    if (slot === undefined) return 0;
    const held = target.container.getItem(slot)?.amount ?? 0;
    const accepted = Math.min(count, item.maxAmount - held);
    const stack = item.clone();
    stack.amount = held + accepted;
    target.container.setItem(slot, stack);
    return accepted;
}

// Top up the filter slots that hold this item; never an empty slot, which would add a sample.
function padFilter(own, item) {
    let left = item.amount;
    for (let slot = 0; slot < own.size && left > 0; slot++) {
        const there = own.getItem(slot);
        const room = there?.isStackableWith(item) ? Math.min(left, there.maxAmount - there.amount) : 0;
        if (room <= 0) continue;
        there.amount += room;
        own.setItem(slot, there);
        left -= room;
    }
    return item.amount - left;
}

// The target first, then the filter slots. Returns the number accepted.
function deliver(target, item) {
    const count = item.amount;          // store may change the stack it is given
    const moved = store(target, item);
    if (moved >= count || !target.pad) return moved;
    item.amount = count - moved;
    return moved + padFilter(target.pad, item);
}

// Move up to `limit` of one slot's stack. Returns the number moved.
function moveFromSlot(source, slot, item, target, limit) {
    if (refuses(target, item)) return 0;
    if (item.maxAmount === 1) {
        // The engine moves the real stack: wear, enchantments, names and box contents go with it.
        if (target.grid) {
            // Not a container: a copy goes in first, then the source slot is cleared.
            if (!store(target, item)) return 0;
            source.setItem(slot, undefined);
        } else if (target.machine) {
            const to = machineSlot(target, item);
            if (to === undefined) return 0;
            source.moveItem(slot, to, target.container);
        } else {
            if (!target.container?.emptySlotsCount) return 0;
            source.transferItem(slot, target.container);
        }
        return 1;
    }
    const part = item.clone();
    part.amount = Math.min(limit, item.amount);
    const moved = deliver(target, part);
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
// `keep` items stay in every slot.
export function pullFromContainer(source, slots, filter, target, limit, cursors, key, keep = 0, slotsPerBeat = SLOTS_PER_BEAT) {
    const count = slots === "all" ? source.size : slots.length;
    let at = (cursors.get(key) ?? 0) % count;
    let moved = 0;
    if (slots !== "all" || source.emptySlotsCount < source.size) {
        for (let reads = Math.min(count, slotsPerBeat); reads > 0 && moved < limit; reads--) {
            const slot = slots === "all" ? at : slots[at];
            const item = source.getItem(slot);
            if (item && item.amount > keep && matches(filter, item) && !staysInside(slots, slot, item.typeId))
                moved += moveFromSlot(source, slot, item, target, Math.min(limit - moved, item.amount - keep));
            if (moved < limit) at = (at + 1) % count;
        }
    }
    cursors.set(key, at);
    return moved;
}

// Dropped items and container entities that reach into a cell. The query is wider than the cell, and the test is ours,
// so a boat standing half outside counts.
function entitiesIn(dimension, cell) {
    const location = { x: cell.x - REACH, y: cell.y - REACH, z: cell.z - REACH };
    return dimension.getEntities({ location, volume: { x: 1 + 2 * REACH, y: 1 + REACH, z: 1 + 2 * REACH } }).filter(entity => {
        const size = entity.typeId === DROP ? DROP_SIZE : CARTS.get(entity.typeId);
        return size && overlapsCell(entity.location, size, cell);
    });
}

// Take matching dropped stacks, whole. What does not fit stays behind as the same drop.
export function collectDrops(dimension, drops, filter, target) {
    let taken = 0;
    for (const entity of drops) {
        if (taken >= STACKS_PER_BEAT) break;
        const item = entity.getComponent("minecraft:item")?.itemStack;
        if (!item || !matches(filter, item) || refuses(target, item)) continue;
        const before = item.amount;     // addItem is not documented to leave its argument alone
        const moved = deliver(target, item);
        if (!moved) continue;
        taken++;
        const { location } = entity, velocity = entity.getVelocity();
        entity.remove();
        if (moved < before) {
            item.amount = before - moved;
            const rest = dimension.spawnItem(item, location);
            rest.clearVelocity();
            rest.applyImpulse(velocity);
        }
    }
    return taken;
}

// --- Registry and beat -----------------------------------------------------------------------

const armed = new Map(); // key -> { dimension, location, phase, filter, extras, hoppers, cursors }
let beatHandle;

const keyOf = (dimension, l) => `${dimension.id}|${l.x}|${l.y}|${l.z}`;
const beside = (l, face) => ({ x: l.x + DIRS[face][0], y: l.y + DIRS[face][1], z: l.z + DIRS[face][2] });

export const armedSorters = () => armed.size;

function loadedBlock(dimension, location) {
    const { min, max } = dimension.heightRange;
    if (location.y < min || location.y >= max || !dimension.isChunkLoaded(location)) return undefined;
    return dimension.getBlock(location);
}

const inventoryOf = holder => holder?.getComponent(INVENTORY)?.container;

// What the spout feeds: the container block or machine there, else a boat or minecart with a container, one with a free
// slot first, else {}. undefined: not loaded.
function targetAt(dimension, cell, spout) {
    const block = loadedBlock(dimension, cell);
    if (!block) return undefined;
    if (block.typeId === CRAFTER) {
        const grid = block.getComponent("minecraft:recipe_processing");
        return grid ? { grid } : {};
    }
    const { typeId } = block, machine = isMachine(typeId) ? typeId : undefined;
    const container = machine || acceptsItems(typeId) ? inventoryOf(block) : undefined;
    if (container) return { container, shulker: isShulkerBox(typeId), machine, fromAbove: spout === "down" };
    const carts = entitiesIn(dimension, cell).filter(entity => entity.typeId !== DROP)
        .map(entity => ({ container: inventoryOf(entity), entityId: entity.id })).filter(cart => cart.container);
    return carts.find(cart => cart.container.emptySlotsCount) ?? carts[0] ?? {};
}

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
    entry.extras = !!entry.filter && [...entry.filter.values()].some(samples => samples.some(sample => sample.amount > 1));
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
    const target = targetAt(dimension, beside(location, spout), spout);
    if (!target) return;

    const own = inventoryOf(block);
    let left = ITEMS_PER_BEAT;
    if (entry.extras) left -= pullFromContainer(own, "all", filter, target, left, cursors, "own", 1, OWN_SLOTS_PER_BEAT);
    target.pad = own;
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
    if (source) {
        if (left > 0) pullFromContainer(source, slots, filter, target, left, cursors, "up");
        return;
    }
    const drops = [];
    for (const entity of entitiesIn(dimension, above)) {
        if (entity.typeId === DROP) { drops.push(entity); continue; }
        // A boat can reach both the cell above and a spout at the side: never move a container into itself.
        const container = target.entityId !== undefined && entity.id === target.entityId ? undefined : inventoryOf(entity);
        if (container && left > 0) left -= pullFromContainer(container, "all", filter, target, left, cursors, "up");
    }
    collectDrops(dimension, drops, filter, target);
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
