// timedDevices.js
//
// Timed devices and the Spike Trap (docs/DESIGN.md "Timed devices and the Spike Trap").
//
// - Power arms a device; it keeps its own rhythm. The network never carries a periodic signal.
// - One shared beat: a device strikes when `tick % period == offset`, so equal settings stay in
//   sync whatever powered them and when. Six settings, cycled by interaction:
//   0-2 magenta quick/normal/slow (offset 0), 3-5 yellow quick/normal/slow (offset period/2).
// - No script and no entity while unpowered: a native looping tick exists only in the armed
//   permutation and (re)registers the trap here; the beat interval runs only while at least one
//   trap is registered and drops traps that are gone or unpowered at their own strike.
// - Hits go through the shared damage step (damageStep.js), credited by killCredit.js.
// - The spikes are a display entity (one per armed trap, transient, never saved) that plays the
//   strike animation; block states would remesh the chunk section on every beat.

import { world, system, LiquidType } from "@minecraft/server";
import {
    SPIKE_TRAP_ID, SPIKE_DISPLAY_ID, STATE_SETTING, STATE_POWERED, STATE_BLOCK_FACE
} from "./constants.js";
import { queueHit, flushHits } from "./damageStep.js";
import { creditedPlayer } from "./killCredit.js";
import { schedulePlaced } from "./cableComponent.js";

const TAG = "[Starstone]";
export const PERIODS = [20, 40, 80];          // quick, normal, slow (ticks)
export const SETTING_COUNT = 6;
export const HIT_DELAY = 2;                   // strike start -> full extension (animation 0.1 s)
export const SPIKE_DAMAGE = 4;                // per trap and strike (owner, 2026-11-29)
const SPIKE_ARMED_COMPONENT = "starstone:spike_trap_armed";
const STRIKE_SOUND = "item.trident.hit";
const SETTING_SOUND = "random.click";
const DIRS = {
    down: [0, -1, 0], up: [0, 1, 0], north: [0, 0, -1], south: [0, 0, 1], west: [-1, 0, 0], east: [1, 0, 0]
};
const YAW = { south: 0, west: 90, north: 180, east: -90, up: 0, down: 0 };
const VERTICAL = { up: 1, down: 2 };
const ANIMATION = {
    up: "animation.starstone.spike_trap.strike_up",
    down: "animation.starstone.spike_trap.strike_down"
};
const ANIMATION_HORIZONTAL = "animation.starstone.spike_trap.strike_horizontal";
const NOT_TARGETS = new Set(["minecraft:item", "minecraft:xp_orb", SPIKE_DISPLAY_ID]);

// --- Pure rules (unit-tested) --------------------------------------------------------------

export function beatOf(setting) {
    const period = PERIODS[setting % 3];
    return { period, offset: setting < 3 ? 0 : period / 2 };
}

export function strikesAt(tick, setting) {
    const { period, offset } = beatOf(setting);
    return tick % period === offset;
}

export const nextSetting = setting => (setting + 1) % SETTING_COUNT;

// Only the casing faces (where the lights are) change the setting; the spike face does not (owner, 2026-11-29).
export const changesSetting = (clickedFace, workFace) => clickedFace?.toLowerCase() !== workFace;

export function frontOf(location, face) {
    const d = DIRS[face];
    return d && { x: location.x + d[0], y: location.y + d[1], z: location.z + d[2] };
}

// What the spikes do with the front cell: "open" (air, liquid), "pop" (water would wash it away,
// or water could flow in without the block holding it; no block list, so other add-ons' plants
// work) or "blocked". flags: { air, liquid, washable, liquidBlocking, holdsLiquid }.
export function frontRule(flags) {
    if (flags.air || flags.liquid) return "open";
    if (flags.washable || (!flags.liquidBlocking && !flags.holdsLiquid)) return "pop";
    return "blocked";
}

// Axis-aligned overlap of an entity box ({center, extent}) with the unit cell at `cell`.
export function overlapsCell(box, cell) {
    const { center: c, extent: e } = box;
    return Math.abs(c.x - (cell.x + 0.5)) < e.x + 0.5 && Math.abs(c.y - (cell.y + 0.5)) < e.y + 0.5 &&
        Math.abs(c.z - (cell.z + 0.5)) < e.z + 0.5;
}

// --- Registry and beat -----------------------------------------------------------------------

const armed = new Map(); // key -> { dimension, location, face, setting, displayId, readyTick }
let beatHandle;

// A freshly spawned display needs a moment on the client before it can play an animation: one spawned
// and animated in the same tick showed nothing (owner, 2026-11-29: "the first trigger only does sound").
export const SETTLE_TICKS = 10;

const keyOf = (dimension, l) => `${dimension.id}|${l.x}|${l.y}|${l.z}`;

// Each display carries its trap's position, so two traps aimed at one space never share one
// (owner, 2026-11-29: shared displays restarted each other's animation).
export const displayTag = l => `starstone:spikes@${l.x},${l.y},${l.z}`;

export function armedCount() {
    return armed.size;
}

// Called by the armed state's native tick (every 20 ticks while powered). The display is spawned
// here, ahead of the first strike.
export function armTrap(block) {
    const key = keyOf(block.dimension, block.location);
    const permutation = block.permutation;
    let entry = armed.get(key);
    if (!entry) {
        entry = { dimension: block.dimension, location: { ...block.location }, readyTick: 0 };
        armed.set(key, entry);
    }
    entry.face = permutation.getState(STATE_BLOCK_FACE);
    entry.setting = Number(permutation.getState(STATE_SETTING)) || 0;
    if (!liveDisplay(entry)) ensureDisplay(entry);
    if (beatHandle === undefined) beatHandle = system.runInterval(() => beatAt(system.currentTick), 1);
}

function liveDisplay(entry) {
    const display = entry.displayId ? world.getEntity(entry.displayId) : undefined;
    return display?.isValid ? display : undefined;
}

// Adopt this trap's own display (left over from before a chunk reload) or spawn one. Returns false
// while the front cell is not loaded.
function ensureDisplay(entry) {
    const front = frontOf(entry.location, entry.face);
    if (!front || !entry.dimension.isChunkLoaded(front)) return false;
    const spot = { x: front.x + 0.5, y: front.y, z: front.z + 0.5 };
    const tag = displayTag(entry.location);
    const own = entry.dimension.getEntities({ type: SPIKE_DISPLAY_ID, tags: [tag], location: spot, maxDistance: 1 });
    let display = own.shift();
    for (const extra of own) extra.remove();
    if (!display) {
        display = entry.dimension.spawnEntity(SPIKE_DISPLAY_ID, spot, { initialRotation: YAW[entry.face] });
        display.setProperty("starstone:vertical", VERTICAL[entry.face] ?? 0);
        display.addTag(tag);
        entry.readyTick = system.currentTick + SETTLE_TICKS;
    }
    entry.displayId = display.id;
    return true;
}

function removeDisplay(entry) {
    if (!entry.displayId) return;
    try { world.getEntity(entry.displayId)?.remove(); } catch { /* already gone */ }
    entry.displayId = undefined;
}

function unregister(key) {
    const entry = armed.get(key);
    if (!entry) return;
    armed.delete(key);
    removeDisplay(entry);
    if (!armed.size && beatHandle !== undefined) {
        system.clearRun(beatHandle);
        beatHandle = undefined;
    }
}

export function disarmAt(dimension, location) {
    unregister(keyOf(dimension, location));
}

function cellCenter(cell) {
    return { x: cell.x + 0.5, y: cell.y + 0.5, z: cell.z + 0.5 };
}

function frontFlags(block) {
    const flags = { air: block.isAir, liquid: block.isLiquid };
    if (flags.air || flags.liquid) return flags;
    const ask = name => { try { return block[name](LiquidType.Water); } catch { return undefined; } };
    flags.washable = ask("canBeDestroyedByLiquidSpread") === true;
    flags.liquidBlocking = ask("isLiquidBlocking") !== false;
    flags.holdsLiquid = ask("canContainLiquid") === true;
    return flags;
}

// One trap's strike. Returns the front cell when the spikes came out, else undefined.
function strike(key, entry, tick) {
    const { dimension, location } = entry;
    if (!dimension.isChunkLoaded(location)) { unregister(key); return undefined; }
    const block = dimension.getBlock(location);
    if (block?.typeId !== SPIKE_TRAP_ID || !block.permutation.getState(STATE_POWERED)) {
        unregister(key);
        return undefined;
    }
    entry.face = block.permutation.getState(STATE_BLOCK_FACE);
    const front = frontOf(location, entry.face);
    if (!front || !dimension.isChunkLoaded(front)) return undefined;
    const frontBlock = dimension.getBlock(front);
    if (!frontBlock) return undefined;
    const rule = frontRule(frontFlags(frontBlock));
    if (rule === "blocked") return undefined;
    // No visible spikes, no strike: a display (re)spawned now strikes from a later beat on.
    let display = liveDisplay(entry);
    if (!display && ensureDisplay(entry)) display = liveDisplay(entry);
    if (!display || tick < entry.readyTick) return undefined;
    if (rule === "pop") dimension.runCommand(`setblock ${front.x} ${front.y} ${front.z} air destroy`);
    display.playAnimation(ANIMATION[entry.face] ?? ANIMATION_HORIZONTAL,
        { controller: "starstone.spike_strike", stopExpression: "query.all_animations_finished" });
    dimension.playSound(STRIKE_SOUND, cellCenter(front), { volume: 0.5 });
    return front;
}

// The spikes reach full extension HIT_DELAY ticks after the strike; everything struck in this
// beat then goes to the damage step together.
function hitStruck(struck) {
    for (const { dimension, location, front } of struck) {
        if (!dimension.isChunkLoaded(front)) continue;
        const attacker = creditedPlayer(dimension, location);
        for (const target of dimension.getEntities({ location: cellCenter(front), maxDistance: 3 })) {
            if (NOT_TARGETS.has(target.typeId) || !target.getComponent("minecraft:health")) continue;
            if (!overlapsCell(target.getAABB(), front)) continue;
            queueHit(target, SPIKE_DAMAGE, attacker);
        }
    }
    flushHits();
}

export function beatAt(tick) {
    let struck;
    for (const [key, entry] of armed) {
        if (!strikesAt(tick, entry.setting)) continue;
        try {
            const front = strike(key, entry, tick);
            if (front) (struck ??= []).push({ dimension: entry.dimension, location: entry.location, front });
        } catch (err) {
            console.warn(`${TAG} Spike Trap strike failed: ${err.message}`);
        }
    }
    if (struck) system.runTimeout(() => hitStruck(struck), HIT_DELAY);
}

// --- Block component -------------------------------------------------------------------------

export function registerTimedDevices() {
    system.beforeEvents.startup.subscribe((event) => {
        event.blockComponentRegistry.registerCustomComponent(SPIKE_TRAP_ID, {
            onPlace({ block }) { schedulePlaced(block); },
            onPlayerInteract({ block, dimension, face }) {
                try {
                    if (!changesSetting(face, block.permutation.getState(STATE_BLOCK_FACE))) return;
                    const setting = nextSetting(Number(block.permutation.getState(STATE_SETTING)) || 0);
                    block.setPermutation(block.permutation.withState(STATE_SETTING, setting));
                    const entry = armed.get(keyOf(dimension, block.location));
                    if (entry) entry.setting = setting;
                    dimension.playSound(SETTING_SOUND, cellCenter(block.location), { volume: 0.6 });
                } catch (err) {
                    console.warn(`${TAG} Could not change Spike Trap setting: ${err.message}`);
                }
            }
        });
        // Only on the powered states, next to their minecraft:tick (onTick needs it on every state it is on).
        event.blockComponentRegistry.registerCustomComponent(SPIKE_ARMED_COMPONENT, {
            onTick({ block }) {
                try { armTrap(block); } catch (err) { console.warn(`${TAG} Could not arm Spike Trap: ${err.message}`); }
            }
        });
    });
    // A broken or blown-up trap takes its spikes with it at once (retracted spikes would show).
    world.afterEvents.playerBreakBlock.subscribe(e => disarmAt(e.dimension, e.block.location),
        { blockTypes: [SPIKE_TRAP_ID] });
    world.afterEvents.blockExplode.subscribe(e => {
        if (e.explodedBlockPermutation.type.id === SPIKE_TRAP_ID) disarmAt(e.dimension, e.block.location);
    });
}
