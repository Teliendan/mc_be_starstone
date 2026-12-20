// launchPad.js
//
// Launch Pad and Landing Pad (docs/LAUNCH-PAD.md).
//
// - A powered Launch Pad throws every player and mob on it straight up: when a player standing on it jumps, and once
//   when its network switches on. One push, nobody is tracked afterwards.
// - Landing on a powered pad of either kind costs no health: the engine asks before it deals fall damage, and only then
//   is the block below read. The ring also comes from the block's own fall event: no damage is dealt in Creative.
// - Event-driven only: no tick, no interval, no work between a jump, a power switch and a fall.

import { world, system, InputButton, ButtonState, EntityDamageCause, GameMode } from "@minecraft/server";
import { LAUNCH_PAD_ID, PAD_IDS, SPIKE_DISPLAY_ID, HOLOGRAM_DISPLAY_ID, STATE_SETTING, STATE_POWERED } from "./constants.js";
import { configureDeviceSwitch } from "./networkEvents.js";
import { schedulePlaced } from "./cableComponent.js";

const TAG = "[Starstone]";
export const HEIGHTS = [8, 32, 64, 128];          // blocks above the pad, one per setting
// Upward speed (blocks per tick) that reaches each height under vanilla gravity: v = (v - 0.08) * 0.98 every tick.
export const SPEEDS = [1.18, 2.63, 4.02, 6.27];
// A jump press arrives with the player still on the pad or just off it. Less than the first tick of the weakest launch,
// so the second press, which opens an elytra, never launches again.
export const JUMP_REACH = 0.8;
// How far below the feet a pad still catches a fall: through a carpet or slab on top of it.
export const LANDING_REACH = 0.6;
const RING_ABOVE = 0.3;                           // the landing ring, above the ring that rises from a Landing Pad
const STAND_REACH = 1;                            // feet this far above the pad's top still count as "on it"
const EDGE = 0.001;                               // boxes that only touch do not overlap
const LAUNCH_SOUND = "mob.breeze.jump";
const LANDING_SOUND = "mob.breeze.land";
const SETTING_SOUND = "random.click";
const LAUNCH_PARTICLE = "tel_starstone:launch_ring";
const LANDING_PARTICLE = "tel_starstone:landing_ring";
// Have health, but are no mobs.
const NOT_TARGETS = new Set(["minecraft:armor_stand", SPIKE_DISPLAY_ID, HOLOGRAM_DISPLAY_ID]);

export const nextSetting = setting => (setting + 1) % HEIGHTS.length;

// Entity.getAABB() -> { feet, x0, x1, z0, z1 }.
export function footprint({ center: c, extent: e }) {
    return { feet: c.y - e.y, x0: c.x - e.x + EDGE, x1: c.x + e.x - EDGE, z0: c.z - e.z + EDGE, z1: c.z + e.z - EDGE };
}

// Is an entity with this footprint standing on (or at most STAND_REACH above) the block at `cell`?
export function standsOn(print, cell) {
    const above = print.feet - (cell.y + 1);
    return above > -0.1 && above <= STAND_REACH &&
        print.x1 > cell.x && print.x0 < cell.x + 1 && print.z1 > cell.z && print.z0 < cell.z + 1;
}

const isPoweredPad = (block, ids) => Boolean(block) && ids.has(block.typeId) && Boolean(block.permutation.getState(STATE_POWERED));

// Every powered pad of the given ids within `reach` below the entity that its box overlaps.
function padsBelow(entity, reach, ids) {
    const { dimension } = entity, print = footprint(entity.getAABB()), { min, max } = dimension.heightRange;
    const pads = [];
    // Feet exactly on a block's top belong to the block below them.
    for (let y = Math.floor(print.feet - EDGE); y >= Math.floor(print.feet - reach); y--) {
        if (y < min || y >= max) continue;
        for (let x = Math.floor(print.x0); x <= Math.floor(print.x1); x++) {
            for (let z = Math.floor(print.z0); z <= Math.floor(print.z1); z++) {
                if (!dimension.isChunkLoaded({ x, y, z })) continue;
                const block = dimension.getBlock({ x, y, z });
                if (isPoweredPad(block, ids)) pads.push(block);
            }
        }
    }
    return pads;
}

function canBeLaunched(entity) {
    if (NOT_TARGETS.has(entity.typeId) || !entity.getComponent("minecraft:health")) return false;
    if (entity.getComponent("minecraft:riding")) return false;                // its mount is launched and carries it
    if (entity.typeId !== "minecraft:player") return true;
    return !entity.isFlying && entity.getGameMode() !== GameMode.Spectator;
}

function launch(entity, speed) {
    // A player moves on their own device: knockback is the call that reaches it.
    if (entity.typeId === "minecraft:player") {
        entity.applyKnockback({ x: 0, z: 0 }, speed);
    } else {
        entity.clearVelocity();
        entity.applyImpulse({ x: 0, y: speed, z: 0 });
    }
}

function effect(dimension, location, particle, sound) {
    try {
        dimension.playSound(sound, location);
        dimension.spawnParticle(particle, location);
    } catch { /* cosmetic only */ }
}

// Who was pushed in the current tick: someone across two pads that switch on together gets one push.
let pushed = { tick: -1, ids: new Set() };

// Launch everybody on the pad.
export function fire(block) {
    if (pushed.tick !== system.currentTick) pushed = { tick: system.currentTick, ids: new Set() };
    const { dimension, location: l } = block;
    const speed = SPEEDS[Number(block.permutation.getState(STATE_SETTING)) || 0];
    const top = { x: l.x + 0.5, y: l.y + 1, z: l.z + 0.5 };
    let launched = 0;
    for (const entity of dimension.getEntities({ location: top, maxDistance: 3 })) {
        if (pushed.ids.has(entity.id) || !standsOn(footprint(entity.getAABB()), l) || !canBeLaunched(entity)) continue;
        pushed.ids.add(entity.id);
        try { launch(entity, speed); launched++; } catch { /* this mob cannot be pushed */ }
    }
    if (launched) effect(dimension, { ...top, y: top.y + 0.1 }, LAUNCH_PARTICLE, LAUNCH_SOUND);
    return launched;
}

const LAUNCHERS = new Set([LAUNCH_PAD_ID]);

export function onJump(player) {
    try {
        if (player.isFlying || player.isGliding) return;
        const pads = padsBelow(player, JUMP_REACH, LAUNCHERS);
        // Across two pads the one under the player's centre decides the height.
        const { x, z } = player.location;
        const distance = ({ location: l }) => Math.hypot(l.x + 0.5 - x, l.z + 0.5 - z);
        pads.sort((a, b) => distance(a) - distance(b));
        if (pads.length) fire(pads[0]);
    } catch (err) {
        console.warn(`${TAG} Launch failed: ${err.message}`);
    }
}

// The network switched this pad (powerPropagation.js, after its write). A switch caught up in a returning chunk is old news.
export function padSwitched(block, powered, late) {
    if (!powered || late) return;
    try { fire(block); } catch (err) { console.warn(`${TAG} Launch failed: ${err.message}`); }
}

// Who showed a landing ring a moment ago: the fall damage and the block's fall event report the same landing.
const LANDED_TICKS = 5;
const landed = new Map();                         // entity id -> tick

function landingRing(entity) {
    const now = system.currentTick;
    for (const [id, tick] of landed) if (now - tick > LANDED_TICKS) landed.delete(id);
    if (landed.has(entity.id)) return;
    landed.set(entity.id, now);
    const { x, y, z } = entity.location;
    effect(entity.dimension, { x, y: y + RING_ABOVE, z }, LANDING_PARTICLE, LANDING_SOUND);
}

// Before-event: reads only; the effect follows in the next run.
export function onFall(event) {
    const entity = event.hurtEntity;
    try {
        // A rider lands with the feet of the mount.
        const body = entity.getComponent("minecraft:riding")?.entityRidingOn ?? entity;
        if (!padsBelow(body, LANDING_REACH, PAD_IDS).length) return;
        event.cancel = true;
        system.run(() => { if (body.isValid) landingRing(body); });
    } catch (err) {
        console.warn(`${TAG} Landing check failed: ${err.message}`);
    }
}

// Something fell on the pad itself (minecraft:entity_fall_on), hurt or not.
export function onFallOn({ block, entity }) {
    try {
        if (!entity?.isValid || NOT_TARGETS.has(entity.typeId) || !entity.getComponent("minecraft:health")) return;
        if (isPoweredPad(block, PAD_IDS)) landingRing(entity);
    } catch (err) {
        console.warn(`${TAG} Landing ring failed: ${err.message}`);
    }
}

export const launchPadComponent = {
    onEntityFallOn: onFallOn,
    onPlace({ block }) { schedulePlaced(block); },
    onPlayerInteract({ block, dimension }) {
        try {
            const setting = nextSetting(Number(block.permutation.getState(STATE_SETTING)) || 0);
            block.setPermutation(block.permutation.withState(STATE_SETTING, setting));
            dimension.playSound(SETTING_SOUND, block.center(), { volume: 0.6 });
        } catch (err) {
            console.warn(`${TAG} Could not change Launch Pad height: ${err.message}`);
        }
    }
};

export function registerLaunchPad() {
    // Literal ids, one call each: the pack verifier resolves registrations statically.
    system.beforeEvents.startup.subscribe(({ blockComponentRegistry: registry }) => {
        registry.registerCustomComponent("tel_starstone:launch_pad", launchPadComponent);
        registry.registerCustomComponent("tel_starstone:landing_pad", { onEntityFallOn: onFallOn, onPlace({ block }) { schedulePlaced(block); } });
    });
    configureDeviceSwitch({ typeId: LAUNCH_PAD_ID, switched: padSwitched });
    world.afterEvents.playerButtonInput.subscribe(({ player }) => onJump(player),
        { buttons: [InputButton.Jump], state: ButtonState.Pressed });
    world.beforeEvents.entityHurt.subscribe(onFall, { allowedDamageCauses: [EntityDamageCause.fall] });
}
