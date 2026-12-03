// conduitElbow.js
//
// Conduit Elbow placement (owner 2026-12-03, docs/DESIGN.md "Conduit Elbow"). One port goes into the block the player
// clicks; the other turns toward the edge of the clicked face nearest the aimed point (the face's two diagonals split
// it into four zones). A dead-centre aim falls back to the side of the attached axis the player's eyes are on.
// While a player holds the Elbow, a short line of dots on the aimed-at face marks the edge it will turn to.
//
// The dots and the placement read the same server view ray (aimedZone), so the Elbow turns where the dots point.
// The client's own click point (faceLocation) is only the fallback when that ray hits another block or face (a touch
// tap away from the screen centre): at a shallow angle a tiny difference between the two rays moves the hit point
// across the face, and the dots showed the near edge while the click turned the far way (owner in game 2026-12-03).
// beforeOnPlayerPlace has the face but not the point, so playerInteractWithBlock records the click.
import { system, world } from "@minecraft/server";
import { CONDUIT_ELBOW_ID, STATE_BEND, OPPOSITE_FACE } from "./constants.js";
import { schedulePlaced } from "./cableComponent.js";
import { debugEnabled } from "./diagnostics.js";

const VECTOR = { up: [0, 1, 0], down: [0, -1, 0], north: [0, 0, -1], south: [0, 0, 1], east: [1, 0, 0], west: [-1, 0, 0] };
const AXIS_INDEX = { east: 0, west: 0, up: 1, down: 1, north: 2, south: 2 };
const POSITIVE = ["east", "up", "south"];
const NEGATIVE = ["west", "down", "north"];
// Bend state names list the earlier face of this order first (tools/make_conduit_elbow.py).
const ORDER = ["up", "down", "north", "south", "east", "west"];
export const HINT_PARTICLE = "starstone:elbow_hint";
const HINT_INTERVAL = 2;      // ticks; the dot lives 0.2 s, so the line stays steady and follows a moving aim
const HINT_DOTS = 7;
const HINT_INSET = 0.07;      // the line sits just inside the targeted edge
const HINT_LIFT = 0.02;       // off the face, so it does not sink into it

const lower = direction => typeof direction === "string" ? direction.toLowerCase() : undefined;
const components = v => [v.x, v.y, v.z];

// The state value of the bend joining two perpendicular faces; undefined when they are not perpendicular.
export function bendOf(a, b) {
    if (!VECTOR[a] || !VECTOR[b] || AXIS_INDEX[a] === AXIS_INDEX[b]) return undefined;
    return ORDER.indexOf(a) < ORDER.indexOf(b) ? `${a}_${b}` : `${b}_${a}`;
}

// The face's edge nearest a point on it: the in-face axis with the larger offset from the centre, toward its sign.
// faceLocation is relative to the block's north-west-bottom corner (0..1). Undefined on a diagonal or the centre.
export function zoneDirection(face, faceLocation) {
    const normal = AXIS_INDEX[face];
    if (normal === undefined || !faceLocation) return undefined;
    const offsets = components(faceLocation).map(value => value - 0.5);
    const [first, second] = [0, 1, 2].filter(axis => axis !== normal);
    const a = Math.abs(offsets[first]), b = Math.abs(offsets[second]);
    if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a - b) < 1e-4) return undefined;
    const axis = a > b ? first : second;
    return (offsets[axis] > 0 ? POSITIVE : NEGATIVE)[axis];
}

// Fallback: the direction off the attached axis that points most toward the player's eyes.
export function towardPlayer(attached, cellCentre, eyes) {
    const delta = components(eyes).map((value, i) => value - components(cellCentre)[i]);
    delta[AXIS_INDEX[attached]] = 0;
    let axis = -1;
    for (let i = 0; i < 3; i++) if (i !== AXIS_INDEX[attached] && (axis < 0 || Math.abs(delta[i]) > Math.abs(delta[axis]))) axis = i;
    return (delta[axis] >= 0 ? POSITIVE : NEGATIVE)[axis];
}

// The bend a click gives: `face` is the clicked face (support -> new cell), the click point relative to the clicked
// block, or undefined; `eyes` and `cellCentre` serve the fallback.
export function placedBend(face, faceLocation, cellCentre, eyes) {
    const attached = OPPOSITE_FACE[face];
    if (!attached) return undefined;
    const free = zoneDirection(face, faceLocation) || towardPlayer(attached, cellCentre, eyes);
    return bendOf(attached, free);
}

// Engines have reported faceLocation in world space at times; accept both (relative stays as is).
export function relativeFaceLocation(faceLocation, blockLocation) {
    if (!faceLocation) return undefined;
    const rel = components(faceLocation);
    if (rel.every(value => value >= -0.01 && value <= 1.01)) return faceLocation;
    const base = components(blockLocation);
    return { x: rel[0] - base[0], y: rel[1] - base[1], z: rel[2] - base[2] };
}

// World points of the hint line: on the clicked face of the block at `blockLocation`, just inside the edge toward
// `free`, spread along the face's remaining axis.
export function hintPoints(blockLocation, face, free) {
    const normal = AXIS_INDEX[face], along = AXIS_INDEX[free];
    const spread = [0, 1, 2].find(axis => axis !== normal && axis !== along);
    const base = components(blockLocation);
    const points = [];
    for (let i = 0; i < HINT_DOTS; i++) {
        const p = [0.5, 0.5, 0.5];
        p[normal] = VECTOR[face][normal] > 0 ? 1 + HINT_LIFT : -HINT_LIFT;
        p[along] = VECTOR[free][along] > 0 ? 1 - HINT_INSET : HINT_INSET;
        p[spread] = 0.12 + 0.76 * i / (HINT_DOTS - 1);
        points.push({ x: base[0] + p[0], y: base[1] + p[1], z: base[2] + p[2] });
    }
    return points;
}

// The last click with an Elbow in hand, per player: the clicked block, face and point. Read once by the placement.
const clicks = new Map();

function heldTypeId(player) {
    try {
        return player.getComponent("minecraft:inventory")?.container?.getItem(player.selectedSlotIndex)?.typeId;
    } catch {
        return undefined;
    }
}

// The block, face and zone the player's view ray hits: what the dots show and what the placement follows.
export function aimedZone(player) {
    let hit;
    try {
        hit = player.getBlockFromViewDirection({ maxDistance: 7 });
    } catch {
        return undefined;
    }
    const face = lower(hit?.face);
    if (!hit?.block?.isValid || !VECTOR[face]) return undefined;
    const free = zoneDirection(face, relativeFaceLocation(hit.faceLocation, hit.block.location));
    if (!free) return undefined;
    const { x, y, z } = hit.block.location;
    return { location: { x, y, z }, face, free };
}

function showHint(player) {
    const aim = aimedZone(player);
    if (!aim) return;
    let target;
    try {
        const [dx, dy, dz] = VECTOR[aim.face];
        const { x, y, z } = aim.location;
        target = player.dimension.getBlock({ x: x + dx, y: y + dy, z: z + dz });
    } catch {
        return;
    }
    // Only where an Elbow could go: an empty (or water) cell in front of the face.
    if (!target?.isValid || !(target.isAir || target.isLiquid)) return;
    for (const point of hintPoints(aim.location, aim.face, aim.free)) {
        try { player.spawnParticle(HINT_PARTICLE, point); } catch { return; }
    }
}

export function registerConduitElbow() {
    world.beforeEvents.playerInteractWithBlock.subscribe(event => {
        if (event.itemStack?.typeId !== CONDUIT_ELBOW_ID || !event.block) return;
        const { x, y, z } = event.block.location;
        clicks.set(event.player.id, { tick: system.currentTick, x, y, z, face: lower(event.blockFace),
            faceLocation: relativeFaceLocation(event.faceLocation, event.block.location) });
    });
    world.afterEvents.playerLeave.subscribe(({ playerId }) => clicks.delete(playerId));
    system.beforeEvents.startup.subscribe((init) => {
        init.blockComponentRegistry.registerCustomComponent(CONDUIT_ELBOW_ID, {
            beforeOnPlayerPlace(event) {
                const face = lower(event.face);
                const { x, y, z } = event.block.location;
                const click = event.player ? clicks.get(event.player.id) : undefined;
                if (event.player) clicks.delete(event.player.id);
                // The recorded click counts only when it was on the block this one is placed against, this tick or the last.
                const vector = VECTOR[face];
                const against = location => vector && location.x + vector[0] === x && location.y + vector[1] === y &&
                    location.z + vector[2] === z;
                // The dots' ray first, when it hits the face placed against; then the client's click point.
                const aim = event.player ? aimedZone(event.player) : undefined;
                const matches = click && click.face === face && system.currentTick - click.tick <= 1 && against(click);
                let eyes;
                try { eyes = event.player?.getHeadLocation(); } catch { eyes = undefined; }
                const bend = aim && aim.face === face && against(aim.location)
                    ? bendOf(OPPOSITE_FACE[face], aim.free)
                    : placedBend(face, matches ? click.faceLocation : undefined,
                        { x: x + 0.5, y: y + 0.5, z: z + 0.5 }, eyes || { x: x + 0.5, y: y + 2, z: z + 0.5 });
                if (bend) event.permutationToPlace = event.permutationToPlace.withState(STATE_BEND, bend);
                // `/scriptevent starstone:debug on`: both readings in the Content Log, to compare ray and click in game.
                if (debugEnabled()) {
                    const round = v => v && [v.x, v.y, v.z].map(n => Math.round(n * 100) / 100).join(",");
                    console.warn(`[Starstone] Elbow on ${face}: ray ${aim ? `${aim.face} ${aim.free}` : "none"}, click ${
                        matches ? `${zoneDirection(face, click.faceLocation)} at ${round(click.faceLocation)}` : "none"} -> ${bend}`);
                }
            },
            onPlace({ block }) { schedulePlaced(block); }
        });
    });
    system.runInterval(() => {
        for (const player of world.getAllPlayers()) {
            if (heldTypeId(player) === CONDUIT_ELBOW_ID) showHint(player);
        }
    }, HINT_INTERVAL);
}

