// Piston-style placement (owner 2026-11-30). Spike Trap and Flame Jet use the native placement_direction trait
// (matched a real piston in game); the Conduit, released with a stored axis, uses the script rule (pistonFacing.js).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mc, fixture } from './runtimeFixture.mjs';
const definitions = new Map();
mc.system.beforeEvents = {startup:{subscribe(cb) { cb({blockComponentRegistry:{
    registerCustomComponent(id, definition) { definitions.set(id, definition); }
}}); }}};
globalThis.__mcDimensions = new Map();
await import('../starstone_bp/scripts/main.js');
const { pistonFacing } = await import('../starstone_bp/scripts/pistonFacing.js');
const { frontFaceOf, mountFaceOf } = await import('../starstone_bp/scripts/constants.js');

const EYE = 1.62;
// A player standing with feet at (x, y, z), looking along view.
const player = (x, y, z, view = { x: 0, y: 0, z: 1 }) => ({
    location: { x, y, z },
    getHeadLocation: () => ({ x, y: y + EYE, z }),
    getViewDirection: () => view
});
const at = { x: 0, y: 64, z: 0 };

// Horizontal: the front looks back at the player, whatever face was clicked.
assert.equal(pistonFacing(player(0.5, 64, -3, { x: 0, y: -0.3, z: 1 }), at), 'north', 'player north, looking south');
assert.equal(pistonFacing(player(0.5, 64, 4, { x: 0, y: -0.3, z: -1 }), at), 'south');
assert.equal(pistonFacing(player(4, 64, 0.5, { x: -1, y: -0.3, z: 0.2 }), at), 'east');
assert.equal(pistonFacing(player(-3, 64, 0.5, { x: 1, y: -0.3, z: -0.2 }), at), 'west');
// Far away and high above: still horizontal (a piston placed on the floor from a distance).
assert.equal(pistonFacing(player(0.5, 70, -5, { x: 0, y: -0.8, z: 0.6 }), at), 'north', 'distance keeps it horizontal');
// Close and eyes more than two blocks above the base: up. Standing on the block itself counts.
assert.equal(pistonFacing(player(0.5, 65, 0.5, { x: 0, y: -1, z: 0 }), at), 'up', 'standing on top');
assert.equal(pistonFacing(player(1.9, 65, 0.5, { x: -0.5, y: -0.8, z: 0 }), at), 'up', 'one block over, one up');
// Close at the same level: horizontal from the look direction.
assert.equal(pistonFacing(player(1.6, 64, 0.5, { x: -1, y: -0.4, z: 0 }), at), 'east', 'same level, beside it');
// Close and the block above the eyes: down.
assert.equal(pistonFacing(player(0.5, 62, 0.5, { x: 0, y: 1, z: 0 }), at), 'down', 'block over the head');
// The near box is centred on the block, so negative coordinates behave the same.
const neg = { x: -10, y: 64, z: -10 };
assert.equal(pistonFacing(player(-11.4, 65, -9.5, { x: 0.5, y: -0.8, z: 0 }), neg), 'up', 'negative x, west side');
assert.equal(pistonFacing(player(-7.6, 65, -9.5, { x: -0.5, y: -0.8, z: 0 }), neg), 'up', 'negative x, east side');
assert.equal(pistonFacing(player(-12.6, 65, -9.5, { x: 1, y: -0.5, z: 0 }), neg), 'west', 'outside the box');

// Timed devices: the native trait owns the direction; no script placement hook, so nothing rotates after placing.
const f = fixture();
for (const id of ['spike_trap', 'flame_jet']) {
    const block = JSON.parse(readFileSync(`starstone_bp/blocks/${id}.json`, 'utf8'))['minecraft:block'];
    assert.deepEqual(block.description.traits,
        { 'minecraft:placement_direction': { enabled_states: ['minecraft:facing_direction'] } }, `${id}: native facing only`);
    assert.equal(definitions.get(`starstone:${id}`).beforeOnPlayerPlace, undefined, `${id}: no script placement`);
    // Looking down at the floor gives facing_direction down: the working face is up, its texture on top.
    const up = block.permutations.find(p => p.condition.startsWith("query.block_state('minecraft:facing_direction') == 'down'"));
    assert.ok(up.components['minecraft:material_instances'].up, `${id}: looked down, working face drawn on top`);
    const placed = f.put(`starstone:${id}`, 0, 64, 0, { 'minecraft:facing_direction': 'north', 'starstone:setting': 0 });
    assert.equal(frontFaceOf(placed.permutation), 'south', `${id}: looked north, faces back south`);
    assert.equal(mountFaceOf(placed.permutation), 'south', `${id}: the network reads the same working face`);
}
const conduit = f.put('starstone:conduit', 0, 64, 0, { 'starstone:axis': 'y' }).permutation;
const look = { block: { location: at }, face: 'Up', permutationToPlace: conduit, player: player(4, 64, 0.5, { x: -1, y: -0.4, z: 0 }) };
definitions.get('starstone:conduit').beforeOnPlayerPlace(look);
assert.equal(look.permutationToPlace.getState('starstone:axis'), 'x', 'conduit: axis toward the player, not the clicked top');
const above = { block: { location: at }, face: 'North', permutationToPlace: conduit, player: player(0.5, 65, 0.5, { x: 0, y: -1, z: 0 }) };
definitions.get('starstone:conduit').beforeOnPlayerPlace(above);
assert.equal(above.permutationToPlace.getState('starstone:axis'), 'y', 'conduit: from above it stands upright');
const noPlayer = { block: { location: at }, face: 'East', permutationToPlace: conduit };
definitions.get('starstone:conduit').beforeOnPlayerPlace(noPlayer);
assert.equal(noPlayer.permutationToPlace.getState('starstone:axis'), 'x', 'conduit: no player keeps the clicked face');
console.log('pistonFacing ok');
