// timedDevices.js
//
// Timed devices: the Spike Trap and the Flame Jet (docs/DESIGN.md "Timed devices and the Spike Trap",
// "Flame Jet").
//
// - Power arms a device; it keeps its own rhythm. The network never carries a periodic signal.
// - One shared beat: a device strikes when `tick % period == offset`, so equal settings stay in
//   sync whatever powered them and when. Six settings, cycled by interaction:
//   0-2 magenta quick/normal/slow (offset 0), 3-5 yellow quick/normal/slow (offset period/2).
// - No script and no entity while unpowered: a native looping tick exists only in the armed
//   permutation and (re)registers the device here; the beat interval runs only while at least one
//   device is registered and drops devices that are gone or unpowered at their own strike.
// - Hits go through the shared damage step (damageStep.js), credited by killCredit.js.
// - The spikes are a display entity (one per armed trap, transient, never saved) that plays the
//   strike animation; block states would remesh the chunk section on every beat. The flame is a
//   particle effect (one spawnParticle per strike), no entity.

import { world, system, LiquidType, MolangVariableMap } from "@minecraft/server";
import {
    SPIKE_TRAP_ID, SPIKE_DISPLAY_ID, FLAME_JET_ID, STATE_SETTING, STATE_POWERED, STATE_BLOCK_FACE
} from "./constants.js";
import { queueHit, flushHits } from "./damageStep.js";
import { creditedPlayer } from "./killCredit.js";
import { schedulePlaced } from "./cableComponent.js";
import { placementFacing } from "./pistonFacing.js";

const TAG = "[Starstone]";
export const PERIODS = [20, 40, 80];          // quick, normal, slow (ticks)
export const SETTING_COUNT = 6;
export const HIT_DELAY = 2;                   // strike start -> full extension (animation 0.1 s)
export const SPIKE_DAMAGE = 4;                // per trap and strike (owner, 2026-11-29)
export const FLAME_DAMAGE = 2;                // per jet and strike, below the spikes (owner, 2026-11-30)
export const FLAME_FIRE_SECONDS = 4;          // burn time per strike, Fire Aspect I (owner, 2026-11-30)
export const FLAME_REACH = 2;                 // cells (owner, 2026-11-30)
const SPIKE_ARMED_COMPONENT = "starstone:spike_trap_armed";
const FLAME_ARMED_COMPONENT = "starstone:flame_jet_armed";
const FLAME_PARTICLE = "starstone:flame_jet";
const STRIKE_SOUND = "item.trident.hit";
const FLAME_SOUND = "mob.blaze.shoot";
const FIZZ_SOUND = "random.fizz";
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

// Only the casing faces (where the lights are) change the setting; the working face does not (owner, 2026-11-29).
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

// What the flame does with one cell of its reach: "open" (air), "quench" (water, lava or a
// waterlogged block: the flame stops there), "burn" (the spikes' pop class, removed without drops,
// owner 2026-11-30) or "blocked". flags as frontRule plus { waterlogged }.
export function flameRule(flags) {
    if (flags.air) return "open";
    if (flags.liquid || flags.waterlogged) return "quench";
    const spikes = frontRule(flags);
    return spikes === "pop" ? "burn" : "blocked";
}

// Axis-aligned overlap of an entity box ({center, extent}) with the unit cell at `cell`.
export function overlapsCell(box, cell) {
    const { center: c, extent: e } = box;
    return Math.abs(c.x - (cell.x + 0.5)) < e.x + 0.5 && Math.abs(c.y - (cell.y + 0.5)) < e.y + 0.5 &&
        Math.abs(c.z - (cell.z + 0.5)) < e.z + 0.5;
}

// --- Registry and beat -----------------------------------------------------------------------

const armed = new Map(); // key -> { typeId, dimension, location, face, setting, displayId, readyTick }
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

// Called by the armed state's native tick (every 20 ticks while powered). The spike display is
// spawned here, ahead of the first strike.
export function armTrap(block) {
    const key = keyOf(block.dimension, block.location);
    const permutation = block.permutation;
    let entry = armed.get(key);
    if (!entry) {
        entry = { typeId: block.typeId, dimension: block.dimension, location: { ...block.location }, readyTick: 0 };
        armed.set(key, entry);
    }
    entry.face = permutation.getState(STATE_BLOCK_FACE);
    entry.setting = Number(permutation.getState(STATE_SETTING)) || 0;
    if (entry.typeId === SPIKE_TRAP_ID && !liveDisplay(entry)) ensureDisplay(entry);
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

function cellFlags(block) {
    const flags = { air: block.isAir, liquid: block.isLiquid };
    if (flags.air || flags.liquid) return flags;
    const ask = name => { try { return block[name](LiquidType.Water); } catch { return undefined; } };
    flags.washable = ask("canBeDestroyedByLiquidSpread") === true;
    flags.liquidBlocking = ask("isLiquidBlocking") !== false;
    flags.holdsLiquid = ask("canContainLiquid") === true;
    try { flags.waterlogged = block.isWaterlogged === true; } catch { flags.waterlogged = false; }
    return flags;
}

// Spike Trap strike: returns the hit (cells and damage) when the spikes came out, else undefined.
function spikeStrike(entry, tick) {
    const { dimension, location } = entry;
    const front = frontOf(location, entry.face);
    if (!front || !dimension.isChunkLoaded(front)) return undefined;
    const frontBlock = dimension.getBlock(front);
    if (!frontBlock) return undefined;
    const rule = frontRule(cellFlags(frontBlock));
    if (rule === "blocked") return undefined;
    // No visible spikes, no strike: a display (re)spawned now strikes from a later beat on.
    let display = liveDisplay(entry);
    if (!display && ensureDisplay(entry)) display = liveDisplay(entry);
    if (!display || tick < entry.readyTick) return undefined;
    if (rule === "pop") dimension.runCommand(`setblock ${front.x} ${front.y} ${front.z} air destroy`);
    display.playAnimation(ANIMATION[entry.face] ?? ANIMATION_HORIZONTAL,
        { controller: "starstone.spike_strike", stopExpression: "query.all_animations_finished" });
    dimension.playSound(STRIKE_SOUND, cellCenter(front), { volume: 0.5 });
    return { cells: [front], damage: SPIKE_DAMAGE };
}

// Flame Jet strike: the flame runs up to FLAME_REACH cells and stops at the first cell it cannot
// enter; plants in its way burn without drops. Returns the hit when at least one cell is reached.
function flameStrike(entry) {
    const { dimension, location, face } = entry;
    const cells = [];
    let cell = location;
    for (let i = 0; i < FLAME_REACH; i++) {
        cell = frontOf(cell, face);
        if (!cell || !dimension.isChunkLoaded(cell)) break;
        const block = dimension.getBlock(cell);
        if (!block) break;
        const rule = flameRule(cellFlags(block));
        if (rule === "blocked") break;
        if (rule === "quench") {
            if (i === 0) dimension.playSound(FIZZ_SOUND, cellCenter(cell), { volume: 0.4 });
            break;
        }
        if (rule === "burn") block.setType("minecraft:air");
        cells.push(cell);
    }
    if (!cells.length) return undefined;
    const d = DIRS[face];
    const nozzle = { x: location.x + 0.5 + d[0] * 0.55, y: location.y + 0.5 + d[1] * 0.55, z: location.z + 0.5 + d[2] * 0.55 };
    const variables = new MolangVariableMap();
    variables.setVector3("variable.direction", { x: d[0], y: d[1], z: d[2] });
    variables.setFloat("variable.reach", cells.length);
    try { dimension.spawnParticle(FLAME_PARTICLE, nozzle, variables); } catch { /* cosmetic only */ }
    dimension.playSound(FLAME_SOUND, cellCenter(cells[0]), { volume: 0.5 });
    return { cells, damage: FLAME_DAMAGE, fireSeconds: FLAME_FIRE_SECONDS };
}

const DEVICES = {
    [SPIKE_TRAP_ID]: { name: "Spike Trap", strike: spikeStrike },
    [FLAME_JET_ID]: { name: "Flame Jet", strike: flameStrike }
};
export const TIMED_DEVICE_IDS = Object.keys(DEVICES);

// One device's strike. Returns its hit ({ cells, damage, fireSeconds? }) or undefined.
function strike(key, entry, tick) {
    const { dimension, location } = entry;
    if (!dimension.isChunkLoaded(location)) { unregister(key); return undefined; }
    const block = dimension.getBlock(location);
    if (block?.typeId !== entry.typeId || !block.permutation.getState(STATE_POWERED)) {
        unregister(key);
        return undefined;
    }
    entry.face = block.permutation.getState(STATE_BLOCK_FACE);
    return DEVICES[entry.typeId].strike(entry, tick);
}

// Fire immune mobs (blaze, strider, magma cube, wither skeleton...) and Fire Resistance take nothing
// from a flame: neither the burn nor its hit.
function fireProof(target) {
    try {
        return Boolean(target.getComponent("minecraft:fire_immune")) || Boolean(target.getEffect("fire_resistance"));
    } catch {
        return false;
    }
}

// The spikes reach full extension (the flame its end) HIT_DELAY ticks after the strike; everything
// struck in this beat then goes to the damage step together. A target in two cells of one device
// is hit once by it.
function hitStruck(struck) {
    for (const { dimension, location, cells, damage, fireSeconds } of struck) {
        if (!cells.every(cell => dimension.isChunkLoaded(cell))) continue;
        const attacker = creditedPlayer(dimension, location);
        const seen = new Set();
        for (const cell of cells) {
            for (const target of dimension.getEntities({ location: cellCenter(cell), maxDistance: 3 })) {
                if (seen.has(target.id) || NOT_TARGETS.has(target.typeId) || !target.getComponent("minecraft:health")) continue;
                if (!overlapsCell(target.getAABB(), cell)) continue;
                seen.add(target.id);
                if (fireSeconds) {
                    if (fireProof(target)) continue;
                    target.setOnFire(fireSeconds, true);
                }
                queueHit(target, damage, attacker);
            }
        }
    }
    flushHits();
}

export function beatAt(tick) {
    let struck;
    for (const [key, entry] of armed) {
        if (!strikesAt(tick, entry.setting)) continue;
        try {
            const hit = strike(key, entry, tick);
            if (hit) (struck ??= []).push({ dimension: entry.dimension, location: entry.location, ...hit });
        } catch (err) {
            console.warn(`${TAG} ${DEVICES[entry.typeId]?.name ?? "Timed device"} strike failed: ${err.message}`);
        }
    }
    if (struck) system.runTimeout(() => hitStruck(struck), HIT_DELAY);
}

// --- Block components ------------------------------------------------------------------------

function interactComponent(name) {
    return {
        // The working face points at the player, as a piston's head does (not the clicked face).
        beforeOnPlayerPlace(event) {
            const facing = placementFacing(event);
            if (facing) event.permutationToPlace = event.permutationToPlace.withState(STATE_BLOCK_FACE, facing);
        },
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
                console.warn(`${TAG} Could not change ${name} setting: ${err.message}`);
            }
        }
    };
}

// Only on the powered states, next to their minecraft:tick (onTick needs it on every state it is on).
function armedComponent(name) {
    return {
        onTick({ block }) {
            try { armTrap(block); } catch (err) { console.warn(`${TAG} Could not arm ${name}: ${err.message}`); }
        }
    };
}

export function registerTimedDevices() {
    // Literal ids, one call each: the pack verifier resolves registrations statically.
    system.beforeEvents.startup.subscribe(({ blockComponentRegistry: registry }) => {
        registry.registerCustomComponent(SPIKE_TRAP_ID, interactComponent("Spike Trap"));
        registry.registerCustomComponent(SPIKE_ARMED_COMPONENT, armedComponent("Spike Trap"));
        registry.registerCustomComponent(FLAME_JET_ID, interactComponent("Flame Jet"));
        registry.registerCustomComponent(FLAME_ARMED_COMPONENT, armedComponent("Flame Jet"));
    });
    // A broken or blown-up trap takes its spikes with it at once (retracted spikes would show).
    world.afterEvents.playerBreakBlock.subscribe(e => disarmAt(e.dimension, e.block.location),
        { blockTypes: TIMED_DEVICE_IDS });
    world.afterEvents.blockExplode.subscribe(e => {
        if (DEVICES[e.explodedBlockPermutation.type.id]) disarmAt(e.dimension, e.block.location);
    });
}
