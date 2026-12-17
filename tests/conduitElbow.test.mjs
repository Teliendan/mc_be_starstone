// Conduit Elbow (docs/DESIGN.md "Conduit Elbow"): an L-shaped Conduit. Pack mapping, the network
// (ports, back contacts, saved segments), the four-zone placement and the held-item hint.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fixture, drain, mc, intervals } from './runtimeFixture.mjs';
const { scheduleAffected, flushPending } = await import('../starstone_bp/scripts/cableComponent.js');
const { descriptorForBlock } = await import('../starstone_bp/scripts/electricalBlocks.js');
const { discoverNetwork } = await import('../starstone_bp/scripts/networkGraph.js');
const { buildChunkSegments, validateChunkSegments } = await import('../starstone_bp/scripts/chunkIndex.js');
const { buildSegmentGraph } = await import('../starstone_bp/scripts/segmentGraph.js');
const { conduitPortFaces } = await import('../starstone_bp/scripts/constants.js');
const { describePistonBlock } = await import('../starstone_bp/scripts/pistonController.js');
const elbow = await import('../starstone_bp/scripts/conduitElbow.js');

const OPPOSITE = { up: 'down', down: 'up', north: 'south', south: 'north', east: 'west', west: 'east' };
const AXIS = { east: 'x', west: 'x', up: 'y', down: 'y', north: 'z', south: 'z' };

async function reaches(f, seed, x, y, z) {
    const promise = discoverNetwork(seed); await drain();
    return (await promise).nodes.has(`${f.dim.id}|${x}|${y}|${z}#main`);
}
function savedNetworks(f, blocks) {
    const chunks = [...new Set(blocks.map(b => b.location.x >> 4))];
    const snapshots = chunks.map(cx => buildChunkSegments(f.dim.id, cx, 0, blocks
        .filter(b => b.location.x >> 4 === cx)
        .map(b => ({ location: b.location, descriptor: descriptorForBlock(b) }))));
    for (const snapshot of snapshots) assert.equal(validateChunkSegments(snapshot), true);
    return buildSegmentGraph(snapshots).networks;
}
function settle(...blocks) {
    for (const block of blocks) scheduleAffected(block);
    flushPending(); flushPending();
}

// --- Pack: 12 bends, the Conduit's textures mapped per face ------------------------------------------------------
const block = JSON.parse(readFileSync('starstone_bp/blocks/conduit_elbow.json', 'utf8'))['minecraft:block'];
const bends = block.description.states['tel_starstone:bend'];
assert.equal(new Set(bends).size, 12, 'one bend per pair of perpendicular faces');
assert.ok(!block.description.traits, 'no native placement trait: the script sets the bend');
assert.equal(block.components['tel_starstone:conduit_elbow'] !== undefined, true, 'placement component');
assert.equal(block.components['minecraft:movable'].movement_type, 'push_pull', 'moves with pistons like the Conduit');
const condition = (bend, on) => `query.block_state('tel_starstone:bend') == '${bend}' && query.block_state('tel_starstone:powered') == ${on}`;
const ventVertical = (face, axis) => AXIS[face] === 'y' ? axis === 'z' : axis === 'y';
for (const bend of bends) {
    const ports = conduitPortFaces({ type: { id: 'tel_starstone:conduit_elbow' }, getState: () => bend });
    assert.deepEqual(ports, bend.split('_'), `${bend}: port faces`);
    assert.notEqual(AXIS[ports[0]], AXIS[ports[1]], `${bend}: perpendicular`);
    for (const on of [false, true]) {
        const permutation = block.permutations.find(p => p.condition === condition(bend, on));
        assert.ok(permutation, `${bend} ${on}: permutation`);
        const mats = permutation.components['minecraft:material_instances'];
        const off = on ? '' : '_off';
        for (const face of Object.keys(AXIS)) {
            if (ports.includes(face)) { assert.equal(mats[face].texture, `tel_starstone:conduit_end${off}`, `${bend} ${face} port`); continue; }
            assert.match(mats[face].texture, new RegExp(`^tel_starstone:conduit_side(_v)?${off}$`), `${bend} ${face} casing`);
            // The face behind a port shows the power turning toward the other port.
            const other = ports.find(port => OPPOSITE[port] === face) === ports[0] ? ports[1] : ports[0];
            if (ports.some(port => OPPOSITE[port] === face)) {
                assert.equal(mats[face].texture.includes('_v'), ventVertical(face, AXIS[other]), `${bend} ${face} vents`);
            }
        }
        assert.equal(permutation.components['minecraft:light_emission'], on ? 1 : 0);
    }
}
const recipe = JSON.parse(readFileSync('starstone_bp/recipes/conduit_elbow.json', 'utf8'))['minecraft:recipe_shaped'];
assert.deepEqual(recipe.pattern, [' C ', 'CSD', ' D '], "the Conduit's recipe with the top Dust and right Copper swapped");
assert.deepEqual(recipe.result, { item: 'tel_starstone:conduit_elbow', count: 2 });
assert.match(readFileSync('starstone_rp/texts/en_US.lang', 'utf8'), /^tile\.tel_starstone:conduit_elbow\.name=/m);
console.log('conduit elbow: 12 bends, end textures on the ports, casing vents, recipe and name passed');

// --- Network: a Z under a floor, side contacts refused, saved segments agree ------------------------------------
{
    const f = fixture(); f.dim.id = 'test:elbow-z';
    const source = f.put('tel_starstone:generator', 0, -1, 1);
    const run = f.put('tel_starstone:conduit', 0, -1, 2, { 'minecraft:facing_direction': 'north' });
    const lower = f.put('tel_starstone:conduit_elbow', 0, -1, 3, { 'tel_starstone:bend': 'up_north' });
    const upper = f.put('tel_starstone:conduit_elbow', 0, 0, 3, { 'tel_starstone:bend': 'down_south' });
    const out = f.put('tel_starstone:conduit', 0, 0, 4, { 'minecraft:facing_direction': 'south' });
    const lamp = f.put('tel_starstone:lamp', 0, 0, 5, { 'minecraft:block_face': 'south' });
    const side = f.put('tel_starstone:conduit', 1, -1, 3, { 'minecraft:facing_direction': 'east' });
    assert.ok(await reaches(f, source, 0, 0, 5), 'generator -> conduit -> elbow -> elbow -> conduit -> lamp');
    assert.ok(!(await reaches(f, source, 1, -1, 3)), "an elbow's side carries nothing");
    const networks = savedNetworks(f, [source, run, lower, upper, out, lamp, side]);
    const powered = networks.filter(network => network.powered);
    assert.equal(powered.length, 1);
    assert.ok(powered[0].nodes.has(`${f.dim.id}|0|0|5#main`), 'saved segments carry the power through both elbows');
    assert.ok(!powered[0].nodes.has(`${f.dim.id}|1|-1|3#main`), 'saved segments refuse the side contact too');
    assert.equal(describePistonBlock(upper), undefined, 'a push/pull cube has no support to track (pistonRepair.js repairs its index)');
}
// Back contacts: a device mounted on a port face connects, on any other face it does not. One lamp per world: lamps
// on neighbouring faces of one block join around its edge.
for (const [x, y, z, face, expected, label] of [[1, 0, 2, 'east', true, 'a lamp on the east port takes power through its back'],
    [0, 1, 2, 'up', false, 'a lamp on top (no port) does not'], [-1, 0, 2, 'west', false, 'a lamp on the west side (no port) does not']]) {
    const f = fixture(); f.dim.id = 'test:elbow-back';
    const source = f.put('tel_starstone:generator', 0, 0, 0);
    // A Conduit between, so the Generator's own outer-edge wrap cannot reach the lamp.
    f.put('tel_starstone:conduit', 0, 0, 1, { 'minecraft:facing_direction': 'north' });
    f.put('tel_starstone:conduit_elbow', 0, 0, 2, { 'tel_starstone:bend': 'north_east' });
    f.put('tel_starstone:lamp', x, y, z, { 'minecraft:block_face': face });
    assert.equal(await reaches(f, source, x, y, z), expected, label);
}
// A floor cable beside an elbow's horizontal port reaches into it, as with a Conduit end.
{
    const f = fixture(); f.dim.id = 'test:elbow-cable';
    f.put('minecraft:stone', 1, -1, 0); f.put('minecraft:stone', 2, -1, 0);
    const source = f.put('tel_starstone:generator', 0, -1, 0);
    f.put('tel_starstone:conduit_elbow', 0, 0, 0, { 'tel_starstone:bend': 'down_east' });
    const cable = f.put('tel_starstone:cable', 1, 0, 0, { 'minecraft:block_face': 'up' });
    f.put('tel_starstone:lamp', 2, 0, 0, { 'minecraft:block_face': 'up' });
    settle(cable);
    assert.ok(cable.permutation.getState('tel_starstone:connections') & 8, 'the cable arm reaches west into the port');
    assert.ok(await reaches(f, source, 2, 0, 0), 'generator -> elbow (down, east) -> floor cable -> lamp');
}
console.log('conduit elbow: Z route, side refusal, back contacts, cable arms and saved segments passed');

// --- Placement: four zones on the clicked face, fallback toward the player --------------------------------------
const { zoneDirection, placedBend, bendOf, hintPoints, relativeFaceLocation } = elbow;
assert.equal(zoneDirection('north', { x: 0.5, y: 0.9, z: 0 }), 'up');
assert.equal(zoneDirection('north', { x: 0.5, y: 0.1, z: 0 }), 'down');
assert.equal(zoneDirection('north', { x: 0.9, y: 0.5, z: 0 }), 'east');
assert.equal(zoneDirection('north', { x: 0.1, y: 0.6, z: 0 }), 'west');
assert.equal(zoneDirection('up', { x: 0.5, y: 1, z: 0.05 }), 'north');
assert.equal(zoneDirection('up', { x: 0.45, y: 1, z: 0.95 }), 'south');
assert.equal(zoneDirection('east', { x: 1, y: 0.5, z: 0.8 }), 'south');
assert.equal(zoneDirection('north', { x: 0.5, y: 0.5, z: 0 }), undefined, 'dead centre is no zone');
assert.equal(bendOf('north', 'up'), 'up_north');
assert.equal(bendOf('north', 'south'), undefined);
// Clicked the top of a block near its north edge: down into it, north out.
assert.equal(placedBend('up', { x: 0.5, y: 1, z: 0.1 }, { x: 0.5, y: 1.5, z: 0.5 }, { x: 0.5, y: 3, z: 5 }), 'down_north');
// Clicked the north face of a run's end near its top: south into it, up out.
assert.equal(placedBend('north', { x: 0.5, y: 0.85, z: 0 }, { x: 0.5, y: 0.5, z: -0.5 }, { x: 0.5, y: 3, z: -2 }), 'up_south');
// Dead centre: the side the player's eyes are on, off the attached axis.
assert.equal(placedBend('north', { x: 0.5, y: 0.5, z: 0 }, { x: 0.5, y: 0.5, z: -0.5 }, { x: 0.6, y: 2.2, z: -3 }), 'up_south');
assert.equal(placedBend('up', undefined, { x: 0.5, y: 1.5, z: 0.5 }, { x: -4, y: 3, z: 1 }), 'down_west');
{
    const rel = relativeFaceLocation({ x: 10.5, y: 64.9, z: -3 }, { x: 10, y: 64, z: -3 });
    assert.ok(Math.abs(rel.x - 0.5) < 1e-9 && Math.abs(rel.y - 0.9) < 1e-9 && rel.z === 0, 'world-space point made relative');
}
assert.deepEqual(relativeFaceLocation({ x: 0.5, y: 0.9, z: 0 }, { x: 10, y: 64, z: -3 }), { x: 0.5, y: 0.9, z: 0 });

// The placement hook reads the click recorded by playerInteractWithBlock in the same tick.
const definitions = new Map();
mc.system.beforeEvents = { startup: { subscribe(cb) { cb({ blockComponentRegistry: { registerCustomComponent(id, d) { definitions.set(id, d); } } }); } } };
mc.system.currentTick = 40;
elbow.registerConduitElbow();
const component = definitions.get('tel_starstone:conduit_elbow');
assert.ok(component?.beforeOnPlayerPlace && component.onPlace, 'placement component registered');
const interact = globalThis.__mcWorldBeforeSubscribers.playerInteractWithBlock.at(-1);
const player = { id: 'p1', getHeadLocation: () => ({ x: 5.5, y: 66.6, z: 9 }) };
const permutation = (bend) => ({ bend, withState(key, value) { assert.equal(key, 'tel_starstone:bend'); return permutation(value); } });
function place(clickedAt, face, faceLocation, cell, item = 'tel_starstone:conduit_elbow', tick = 40) {
    mc.system.currentTick = 40;
    interact({ player, itemStack: { typeId: item }, block: { location: clickedAt }, blockFace: face, faceLocation });
    mc.system.currentTick = tick;
    const event = { player, face, block: { location: cell }, permutationToPlace: permutation('up_south') };
    component.beforeOnPlayerPlace(event);
    return event.permutationToPlace.bend;
}
// Top of the block at (5,64,5) near its north edge -> the elbow above goes down and north.
assert.equal(place({ x: 5, y: 64, z: 5 }, 'Up', { x: 0.5, y: 1, z: 0.1 }, { x: 5, y: 65, z: 5 }), 'down_north');
// World-space faceLocation is accepted too.
assert.equal(place({ x: 5, y: 64, z: 5 }, 'Up', { x: 5.5, y: 65, z: 5.1 }, { x: 5, y: 65, z: 5 }), 'down_north');
// North face near its top edge -> south into the block, up out.
assert.equal(place({ x: 5, y: 64, z: 5 }, 'North', { x: 0.5, y: 0.9, z: 0 }, { x: 5, y: 64, z: 4 }), 'up_south');
// A stale or mismatched click falls back toward the player (eyes south-above of a cell at z=4: up wins over south).
assert.equal(place({ x: 5, y: 64, z: 5 }, 'North', { x: 0.9, y: 0.5, z: 0 }, { x: 5, y: 64, z: 4 }, 'tel_starstone:conduit_elbow', 45), 'up_south');
assert.equal(place({ x: 9, y: 64, z: 5 }, 'North', { x: 0.9, y: 0.5, z: 0 }, { x: 5, y: 64, z: 4 }), 'up_south');
// A click with another item records nothing.
assert.equal(place({ x: 5, y: 64, z: 5 }, 'North', { x: 0.9, y: 0.5, z: 0 }, { x: 5, y: 64, z: 4 }, 'minecraft:stone'), 'up_south');
assert.equal(place({ x: 5, y: 64, z: 5 }, 'North', { x: 0.9, y: 0.5, z: 0 }, { x: 5, y: 64, z: 4 }), 'south_east');
// The dots' view ray decides when it hits the face placed against: at a shallow angle the client click point can land
// in the far zone while the ray (and the dots) show the near one. Top of (5,64,5): the click
// says north, the ray says south.
player.getBlockFromViewDirection = () => ({ block: { isValid: true, location: { x: 5, y: 64, z: 5 } }, face: 'Up',
    faceLocation: { x: 0.5, y: 1, z: 0.8 } });
assert.equal(place({ x: 5, y: 64, z: 5 }, 'Up', { x: 0.5, y: 1, z: 0.1 }, { x: 5, y: 65, z: 5 }), 'down_south', 'the ray wins');
// The ray on another block (a touch tap away from the screen centre): the click point decides.
player.getBlockFromViewDirection = () => ({ block: { isValid: true, location: { x: 6, y: 64, z: 5 } }, face: 'Up',
    faceLocation: { x: 0.5, y: 1, z: 0.8 } });
assert.equal(place({ x: 5, y: 64, z: 5 }, 'Up', { x: 0.5, y: 1, z: 0.1 }, { x: 5, y: 65, z: 5 }), 'down_north', 'click point on another block');
// The ray at dead centre of the right face: the click point decides.
player.getBlockFromViewDirection = () => ({ block: { isValid: true, location: { x: 5, y: 64, z: 5 } }, face: 'Up',
    faceLocation: { x: 0.5, y: 1, z: 0.5 } });
assert.equal(place({ x: 5, y: 64, z: 5 }, 'Up', { x: 0.5, y: 1, z: 0.1 }, { x: 5, y: 65, z: 5 }), 'down_north', 'centre ray, click decides');
delete player.getBlockFromViewDirection;
console.log('conduit elbow: four-zone placement follows the view ray, click and centre fallbacks passed');

// --- Hint: dots just inside the aimed-at edge, only for the holder and only in front of an empty cell -------------
const points = hintPoints({ x: 2, y: 10, z: -4 }, 'up', 'north');
assert.equal(points.length, 7);
for (const p of points) {
    assert.ok(Math.abs(p.y - 11.02) < 1e-9, 'just above the top face');
    assert.ok(Math.abs(p.z - (-4 + 0.07)) < 1e-9, 'just inside the north edge');
    assert.ok(p.x > 2 && p.x < 3, 'along the edge');
}
const tick = intervals.at(-1);
const f = fixture();
const particles = [];
const air = { isValid: true, isAir: true, isLiquid: false };
f.dim.getBlock = () => air;
const holder = (item, hit) => ({
    dimension: f.dim, selectedSlotIndex: 0,
    getComponent: () => ({ container: { getItem: () => item ? { typeId: item } : undefined } }),
    getBlockFromViewDirection: () => hit,
    spawnParticle: (id, location) => particles.push({ id, location })
});
const target = { isValid: true, location: { x: 2, y: 10, z: -4 } };
globalThis.__mcPlayers = [holder('tel_starstone:conduit_elbow', { block: target, face: 'Up', faceLocation: { x: 0.5, y: 1, z: 0.1 } }),
    holder('tel_starstone:conduit', { block: target, face: 'Up', faceLocation: { x: 0.5, y: 1, z: 0.1 } })];
tick();
assert.equal(particles.length, 7, 'only the Elbow holder sees the hint');
assert.ok(particles.every(p => p.id === 'tel_starstone:elbow_hint'));
assert.deepEqual(particles.map(p => p.location), points);
particles.length = 0;
f.dim.getBlock = () => ({ isValid: true, isAir: false, isLiquid: false });
tick();
assert.equal(particles.length, 0, 'no hint where the cell in front is taken');
f.dim.getBlock = () => air;
globalThis.__mcPlayers = [holder('tel_starstone:conduit_elbow', { block: target, face: 'Up', faceLocation: { x: 0.5, y: 1, z: 0.5 } })];
tick();
assert.equal(particles.length, 0, 'no hint on dead centre');
globalThis.__mcPlayers = [];
console.log('conduit elbow: placement hint passed');
