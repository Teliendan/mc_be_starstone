// hologramPedestal.js
//
// Hologram Pedestal (docs/DESIGN.md "Hologram Pedestal").
//
// - The block is a floor consumer powered by the Lamp rule (constants.js FIXED_MOUNT_FACE; nothing here touches the network).
// - Use an item on it: its TYPE is stored (world dynamic property per pedestal) and a display entity shows it: it faces each player, floats and may flicker.
//   The same item again cycles the 8 settings (bob phase x flicker), an empty hand clears.
// - The hologram exists only while powered; the stored type is remembered while off.
// - The display is a transient entity (never saved). Lifecycle without any interval: the powered permutation's native tick
//   (every 40 ticks) re-ensures it (chunk reload), the power writer calls deviceSwitched, and every removal path of the
//   placement index (break, support pop, piston, mutation) plus explosions forget the pedestal at once.
// - Held-item compensation (the constants of tools/hologram_calibration.json) is baked into the client entity; the script
//   only chooses the hold STYLE from the item itself (no item id table anywhere).

import { world, system, ItemStack, ItemTypes, BlockTypes, BlockPermutation, LiquidType, EquipmentSlot } from "@minecraft/server";
import { HOLOGRAM_PEDESTAL_ID, HOLOGRAM_DISPLAY_ID, STATE_SETTING, STATE_POWERED } from "./constants.js";
import { surfaceHooks } from "./cableComponent.js";
import { placementIndex } from "./persistence.js";
import { configureDeviceSwitch } from "./networkEvents.js";
import { message } from "./messages.js";

const TAG = "[Starstone]";

// --- Owner-tunable choices (docs/DESIGN.md "Hologram Pedestal, open decisions") ---------------------------------------
// D7 sounds: set / clear / cycle. One entry each: id, volume, pitch.
export const SOUNDS = {
    set: { id: "random.pop", volume: 0.6, pitch: 1.0 },
    clear: { id: "random.pop", volume: 0.6, pitch: 0.8 },
    cycle: { id: "random.click", volume: 0.6, pitch: 1.0 }
};
// D6 action bar: only the unpowered hint and the setting after a cycle (messages "pedestal.unpowered", "pedestal.setting.flicker_on|flicker_off" with a "pedestal.side.*" label).

// --- Pure rules (unit-tested) ---------------------------------------------------------------------------------------------

export const SETTING_COUNT = 8;
export const nextSetting = s => (s + 1) % SETTING_COUNT;

// The lit light is the bob phase (north, east, south, west = 0, 90, 180, 270 degrees = 0, 10, 20, 30 ticks of the 40-tick bob);
// settings 0-3 (magenta light) flicker, 4-7 (yellow light) do not. The matching client constants: tools/make_hologram_pedestal.py.
export const litFace = s => ["north", "east", "south", "west"][s % 4];
export const hasFlicker = s => s < 4;
// Literal keys (the localization scanner reads them): the compass name of the lit side, nested into the setting message.
const sideLabel = s => [message("pedestal.side.north"), message("pedestal.side.east"), message("pedestal.side.south"), message("pedestal.side.west")][s % 4];

export const storeKey = (dimId, l) => `starstone:pedestal:${dimId}|${l.x}|${l.y}|${l.z}`;
export const displayTag = l => `starstone:pedestal@${l.x},${l.y},${l.z}`;
const keyOf = (dimension, l) => `${dimension.id}|${l.x}|${l.y}|${l.z}`;

// What a use does. stored/held are item type ids or undefined.
export function interactAction({ powered, held, stored }) {
    if (!powered) return "unpowered";
    if (!held) return stored ? "clear" : "none";
    return held === stored ? "cycle" : "set";
}

// Item tags that mean "held like a tool" (tag names, not item ids: no per-item table).
export const TOOL_TAGS = ["minecraft:is_tool", "minecraft:is_sword", "minecraft:is_axe", "minecraft:is_pickaxe",
    "minecraft:is_shovel", "minecraft:is_hoe", "minecraft:is_spear", "minecraft:is_mace", "minecraft:is_trident"];
// The client entity property `starstone:style`; 3 is reserved (sprite blocks, measuring station) and 4 (attachables) is
// chosen on the client. The matching constants are tools/hologram_calibration.json (checked by the pack test).
export const STYLE_INDEX = { block: 0, flat: 1, tool: 2 };

// A block item drawn as a 3D cube is "block"; a block vanilla draws flat (breaks in flowing water: flowers, torches,
// saplings) is "flat"; tagged tools are "tool"; everything else, and every unknown, is "flat".
export function styleOf({ isBlock = false, liquidBreakable = false, tags = [] } = {}) {
    if (isBlock && !liquidBreakable) return "block";
    if (tags.some(t => TOOL_TAGS.includes(t))) return "tool";
    return "flat";
}

// --- Item classification (runtime, from the item itself; cached by type id) -----------------------------------------------

const styles = new Map();

export function classifyItem(typeId) {
    const cached = styles.get(typeId);
    if (cached) return cached;
    let style = "flat";
    try {
        const isBlock = !!BlockTypes.get(typeId);
        let liquidBreakable = false;
        if (isBlock) {
            try { liquidBreakable = BlockPermutation.resolve(typeId).canBeDestroyedByLiquidSpread(LiquidType.Water) === true; }
            catch { liquidBreakable = false; }
        }
        const raw = new ItemStack(typeId, 1).getTags?.();
        style = styleOf({ isBlock, liquidBreakable, tags: Array.isArray(raw) ? raw : [] });
    } catch { style = "flat"; }
    styles.set(typeId, style);
    return style;
}

// --- Stored type (world dynamic property per pedestal) -------------------------------------------------------------------

const getStored = (dimension, l) => {
    const value = world.getDynamicProperty(storeKey(dimension.id, l));
    return typeof value === "string" ? value : undefined;
};
const setStored = (dimension, l, typeId) => world.setDynamicProperty(storeKey(dimension.id, l), typeId);
const clearStored = (dimension, l) => world.setDynamicProperty(storeKey(dimension.id, l), undefined);

// --- Registry and displays -----------------------------------------------------------------------------------------------

const registry = new Map(); // key -> { dimension, location, displayId }

export function pedestalStats() {
    let live = 0;
    for (const entry of registry.values()) if (liveDisplay(entry)) live++;
    return { registered: registry.size, live };
}

function liveDisplay(entry) {
    const display = entry.displayId ? world.getEntity(entry.displayId) : undefined;
    return display?.isValid ? display : undefined;
}

const settingOf = block => Number(block.permutation.getState(STATE_SETTING)) || 0;
const isPowered = block => block.permutation.getState(STATE_POWERED) === true;
const spotOf = l => ({ x: l.x + 0.5, y: l.y, z: l.z + 0.5 });
const centre = l => ({ x: l.x + 0.5, y: l.y + 0.5, z: l.z + 0.5 });

// The held item is set with a command: EntityEquippableComponent.setEquipment does not work on this entity (1.26.65).
function equip(display, typeId) {
    try {
        display.runCommand(`replaceitem entity @s slot.weapon.mainhand 0 ${typeId} 1`);
    } catch (err) {
        console.warn(`${TAG} Hologram could not hold ${typeId}: ${err.message}`);
    }
}

function removeDisplay(entry) {
    if (!entry?.displayId) return;
    try { world.getEntity(entry.displayId)?.remove(); } catch { /* already gone */ }
    entry.displayId = undefined;
}

function removeTagged(dimension, l) {
    try {
        for (const e of dimension.getEntities({ type: HOLOGRAM_DISPLAY_ID, tags: [displayTag(l)], location: spotOf(l), maxDistance: 1 })) e.remove();
    } catch { /* chunk not loaded */ }
}

// Make sure the pedestal shows its stored type. Nothing stored, or the type unknown (its add-on was removed: the stored
// type is kept and shows again when the add-on returns): no display. Otherwise adopt the live or tagged one, or spawn.
export function ensureDisplay(block) {
    const { dimension, location } = block;
    const type = getStored(dimension, location);
    if (!type || !ItemTypes.get(type)) return undefined;
    const key = keyOf(dimension, location);
    let entry = registry.get(key);
    if (entry && liveDisplay(entry)) return entry;
    const spot = spotOf(location);
    if (!dimension.isChunkLoaded(spot)) return undefined;
    const tag = displayTag(location);
    const found = dimension.getEntities({ type: HOLOGRAM_DISPLAY_ID, tags: [tag], location: spot, maxDistance: 1 });
    const adopted = found.shift();
    for (const extra of found) extra.remove();
    const fresh = !adopted;
    const display = adopted ?? dimension.spawnEntity(HOLOGRAM_DISPLAY_ID, spot, { initialRotation: 0 });
    if (fresh) display.addTag(tag);
    if (!entry) { entry = { dimension, location: { ...location }, displayId: undefined }; registry.set(key, entry); }
    entry.displayId = display.id;
    display.setProperty("starstone:setting", settingOf(block));
    display.setProperty("starstone:style", STYLE_INDEX[classifyItem(type)] ?? STYLE_INDEX.flat);
    equip(display, type);
    // A display equipped in its spawn tick may not show yet: equip once more a tick later.
    if (fresh) system.runTimeout(() => { if (display.isValid) equip(display, type); }, 1);
    return entry;
}

// The pedestal is gone (or its type cleared): the display, any tagged leftover and the stored type go.
export function forget(dimension, location) {
    const key = keyOf(dimension, location);
    removeDisplay(registry.get(key));
    removeTagged(dimension, location);
    registry.delete(key);
    clearStored(dimension, location);
}

// Power went off or on (powerPropagation.js, after its write). Off hides the hologram but keeps the type.
export function deviceSwitched(block, powered) {
    try {
        if (powered) { ensureDisplay(block); return; }
        const key = keyOf(block.dimension, block.location);
        removeDisplay(registry.get(key));
        registry.delete(key);
    } catch (err) {
        console.warn(`${TAG} Hologram switch failed: ${err.message}`);
    }
}

// --- Block components ------------------------------------------------------------------------------------------------------

function heldTypeId(player) {
    try { return player.getComponent("minecraft:equippable")?.getEquipment(EquipmentSlot.Mainhand)?.typeId; } catch { return undefined; }
}

function bar(player, text) {
    try { player.onScreenDisplay.setActionBar(text); } catch { /* not a player */ }
}

function play(dimension, location, sound) {
    dimension.playSound(sound.id, centre(location), { volume: sound.volume, pitch: sound.pitch });
}

// A new item type while the display is up: restyle and re-equip it; otherwise spawn it.
function showType(block, typeId) {
    const entry = registry.get(keyOf(block.dimension, block.location));
    const display = entry ? liveDisplay(entry) : undefined;
    if (!display) { ensureDisplay(block); return; }
    display.setProperty("starstone:style", STYLE_INDEX[classifyItem(typeId)] ?? STYLE_INDEX.flat);
    equip(display, typeId);
}

function onPlayerInteract({ block, dimension, player }) {
    try {
        const stored = getStored(dimension, block.location);
        const held = heldTypeId(player);
        const action = interactAction({ powered: isPowered(block), held, stored });
        if (action === "set") {
            setStored(dimension, block.location, held);
            showType(block, held);
            play(dimension, block.location, SOUNDS.set);
        } else if (action === "clear") {
            forget(dimension, block.location);
            play(dimension, block.location, SOUNDS.clear);
        } else if (action === "cycle") {
            const setting = nextSetting(settingOf(block));
            block.setPermutation(block.permutation.withState(STATE_SETTING, setting));
            const entry = registry.get(keyOf(dimension, block.location));
            const display = entry ? liveDisplay(entry) : undefined;
            if (display) display.setProperty("starstone:setting", setting);
            else ensureDisplay(dimension.getBlock(block.location));
            play(dimension, block.location, SOUNDS.cycle);
            bar(player, message(hasFlicker(setting) ? "pedestal.setting.flicker_on" : "pedestal.setting.flicker_off", sideLabel(setting)));
        } else if (action === "unpowered") {
            bar(player, message("pedestal.unpowered"));
        }
    } catch (err) {
        console.warn(`${TAG} Hologram pedestal interaction failed: ${err.message}`);
    }
}

// The base component: the shared surface hooks (support check, placement discovery, break) plus the interaction.
// A fresh placement clears a stale stored type left by a /setblock removal; a permutation write on the same block does not.
export const pedestalComponent = {
    ...surfaceHooks,
    onPlace(event) {
        try {
            if (event.previousBlock?.type?.id !== HOLOGRAM_PEDESTAL_ID) clearStored(event.block.dimension, event.block.location);
        } catch (err) {
            console.warn(`${TAG} Hologram stale type not cleared: ${err.message}`);
        }
        surfaceHooks.onPlace(event);
    },
    onPlayerInteract
};

// Only on the powered permutation, next to its native tick (a permutation's components replace the base list).
export const onComponent = {
    onTick({ block }) {
        try { ensureDisplay(block); } catch (err) { console.warn(`${TAG} Hologram tick failed: ${err.message}`); }
    }
};

export function registerHologramPedestal() {
    // Literal ids, one call each: the pack verifier resolves registrations statically.
    system.beforeEvents.startup.subscribe(({ blockComponentRegistry: registryApi }) => {
        registryApi.registerCustomComponent("starstone:hologram_pedestal", pedestalComponent);
        registryApi.registerCustomComponent("starstone:hologram_pedestal_on", onComponent);
    });
    configureDeviceSwitch({ switched: deviceSwitched });
    // Every path that removes a Starstone block tells the placement index: break, support pop, piston, mutation, validation.
    placementIndex.subscribeChanges(({ type, dimensionId, location }) => {
        if (type !== "remove") return;
        try {
            if (!registry.has(`${dimensionId}|${location.x}|${location.y}|${location.z}`) &&
                world.getDynamicProperty(storeKey(dimensionId, location)) === undefined) return;
            forget(world.getDimension(dimensionId), location);
        } catch (err) {
            console.warn(`${TAG} Hologram forget failed: ${err.message}`);
        }
    });
    world.afterEvents.playerBreakBlock.subscribe(e => forget(e.dimension, e.block.location), { blockTypes: [HOLOGRAM_PEDESTAL_ID] });
    world.afterEvents.blockExplode.subscribe(e => {
        if (e.explodedBlockPermutation.type.id === HOLOGRAM_PEDESTAL_ID) forget(e.dimension, e.block.location);
    });
}
