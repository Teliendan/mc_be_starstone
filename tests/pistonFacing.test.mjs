// Piston-style placement for Spike Trap, Flame Jet and Conduit (pistonFacing.js, owner 2026-11-30):
// the front points at the player from their position and look direction, not from the clicked face.
import assert from 'node:assert/strict';
import { mc, fixture } from './runtimeFixture.mjs';
const definitions = new Map();
mc.system.beforeEvents = {startup:{subscribe(cb) { cb({blockComponentRegistry:{
    registerCustomComponent(id, definition) { definitions.set(id, definition); }
}}); }}};
globalThis.__mcDimensions = new Map();
await import('../starstone_bp/scripts/main.js');
const { pistonFacing } = await import('../starstone_bp/scripts/pistonFacing.js');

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

// Registered components: traps set block_face, the conduit its axis; no player keeps the engine choice.
const f = fixture();
for (const id of ['starstone:spike_trap', 'starstone:flame_jet']) {
    const base = f.put(id, 0, 64, 0, { 'minecraft:block_face': 'up', 'starstone:setting': 0 }).permutation;
    const event = { block: { location: at }, face: 'Up', permutationToPlace: base,
        player: player(0.5, 64, -3, { x: 0, y: -0.5, z: 1 }) };
    definitions.get(id).beforeOnPlayerPlace(event);
    assert.equal(event.permutationToPlace.getState('minecraft:block_face'), 'north', `${id}: clicked top, faces the player`);
    const noPlayer = { block: { location: at }, face: 'Up', permutationToPlace: base };
    definitions.get(id).beforeOnPlayerPlace(noPlayer);
    assert.equal(noPlayer.permutationToPlace.getState('minecraft:block_face'), 'up', `${id}: no player keeps the clicked face`);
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
