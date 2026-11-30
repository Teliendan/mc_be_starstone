// Flame Jet: flame rule, reach, particle, burn and hit, network topology and block definition
// (docs/DESIGN.md "Flame Jet"; owner decisions 2026-11-30).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fixture, drain, mc } from './runtimeFixture.mjs';
const { flameRule, armTrap, beatAt, disarmAt, armedCount, FLAME_DAMAGE, FLAME_FIRE_SECONDS, FLAME_REACH, SPIKE_DAMAGE } =
    await import('../starstone_bp/scripts/timedDevices.js');
const { descriptorForBlock } = await import('../starstone_bp/scripts/electricalBlocks.js');
const { discoverNetwork } = await import('../starstone_bp/scripts/networkGraph.js');

// --- Owner numbers ---------------------------------------------------------------------------------
assert.equal(FLAME_DAMAGE, 2, 'owner 2026-11-30');
assert.ok(FLAME_DAMAGE < SPIKE_DAMAGE, 'less than the spikes');
assert.equal(FLAME_FIRE_SECONDS, 4, 'Fire Aspect I burn time');
assert.equal(FLAME_REACH, 2, 'two blocks long');

// --- Flame rule per cell ---------------------------------------------------------------------------
assert.equal(flameRule({ air: true }), 'open');
assert.equal(flameRule({ liquid: true }), 'quench', 'water (or lava) stops the flame');
assert.equal(flameRule({ waterlogged: true, liquidBlocking: false, holdsLiquid: true }), 'quench', 'seagrass, waterlogged slab');
assert.equal(flameRule({ washable: true, liquidBlocking: false, holdsLiquid: false }), 'burn', 'crop, grass: no drops');
assert.equal(flameRule({ washable: false, liquidBlocking: false, holdsLiquid: false }), 'burn', 'flower');
assert.equal(flameRule({ washable: false, liquidBlocking: true, holdsLiquid: false }), 'blocked', 'stone');
assert.equal(flameRule({ washable: false, liquidBlocking: false, holdsLiquid: true }), 'blocked', 'dry waterloggable fence');

// --- Topology: the same machine contacts as the Spike Trap --------------------------------------------
const t = fixture(); t.dim.id = 'test:flame-net';
const gen = t.put('starstone:generator', 0, 1, 0);
const jetBlock = t.put('starstone:flame_jet', 1, 1, 0, { 'minecraft:facing_direction': 'west', 'starstone:setting': 0 });
t.put('starstone:lamp', 1, 1, 1, { 'minecraft:block_face': 'south' });   // on the jet's south side
assert.equal(descriptorForBlock(jetBlock).kind, 'machine');
let promise = discoverNetwork(gen);
await drain();
let live = await promise;
const ref = (x, y, z) => `${t.dim.id}|${x}|${y}|${z}#main`;
assert.ok(live.consumers.has(ref(1, 1, 0)), 'the jet is a consumer fed through a contact face');
assert.ok(live.nodes.has(ref(1, 1, 1)), 'a lamp on a jet side joins through its back contact');
// Alone on the working face (a lamp on a side would meet it around the edge, as for the Spike Trap).
const w = fixture(); w.dim.id = 'test:flame-front';
const gen2 = w.put('starstone:generator', 0, 1, 0);
w.put('starstone:flame_jet', 1, 1, 0, { 'minecraft:facing_direction': 'west', 'starstone:setting': 0 });
w.put('starstone:lamp', 2, 1, 0, { 'minecraft:block_face': 'east' });
promise = discoverNetwork(gen2);
await drain();
live = await promise;
assert.ok(live.nodes.has(`${w.dim.id}|1|1|0#main`));
assert.ok(!live.nodes.has(`${w.dim.id}|2|1|0#main`), 'a lamp on the working face stays apart');

// --- Runtime against a mock world ------------------------------------------------------------------
const f = fixture(); f.dim.id = 'test:flame-runtime';
const entities = new Map(), timeouts = [], particles = [], sounds = [];
let nextId = 1;
function mob(typeId, center, { fireImmune = false, fireResistance = false } = {}) {
    const e = {
        id: `m${nextId++}`, typeId, isValid: true, burned: [], hits: [], location: center,
        getComponent: name => (name === 'minecraft:health' || (name === 'minecraft:fire_immune' && fireImmune) ? {} : undefined),
        getEffect: name => (name === 'fire_resistance' && fireResistance ? {} : undefined),
        getAABB: () => ({ center, extent: { x: 0.3, y: 0.9, z: 0.3 } }),
        setOnFire(seconds, useEffects) { this.burned.push([seconds, useEffects]); return true; },
        applyDamage(amount, options) { this.hits.push({ amount, options }); return true; }
    };
    entities.set(e.id, e);
    return e;
}
f.dim.getEntities = ({ location, maxDistance = Infinity } = {}) => [...entities.values()].filter(e =>
    !location || Math.hypot(e.location.x - location.x, e.location.y - location.y, e.location.z - location.z) <= maxDistance);
f.dim.spawnEntity = () => assert.fail('the Flame Jet spawns no entity');
f.dim.spawnParticle = (id, location, variables) => particles.push({ id, location, vars: variables.values });
f.dim.playSound = (id) => sounds.push(id);
mc.system.runTimeout = (cb) => { timeouts.push(cb); return timeouts.length; };
const at = tick => { mc.system.currentTick = tick; };
const runHits = () => { while (timeouts.length) timeouts.shift()(); };

// A jet at (0,1,0) firing east into (1,1,0) and (2,1,0).
const jet = f.put('starstone:flame_jet', 0, 1, 0,
    { 'minecraft:facing_direction': 'west', 'starstone:setting': 0, 'starstone:powered': true });
at(100); armTrap(jet);
assert.equal(armedCount(), 1);

// Open air: full reach, one particle effect along +x, a fire sound.
const zombie = mob('minecraft:zombie', { x: 2.5, y: 1.9, z: 0.5 });      // in the second cell
const blaze = mob('minecraft:blaze', { x: 1.5, y: 1.9, z: 0.5 }, { fireImmune: true });
const potion = mob('minecraft:player', { x: 1.5, y: 1.9, z: 0.5 }, { fireResistance: true });
const far = mob('minecraft:cow', { x: 3.5, y: 1.9, z: 0.5 });           // a third cell: out of reach
const between = mob('minecraft:pig', { x: 2.0, y: 1.5, z: 0.5 });       // straddles both cells
at(120); beatAt(120);
assert.equal(particles.length, 1);
assert.equal(particles[0].id, 'starstone:flame_jet');
assert.deepEqual(particles[0].vars['variable.direction'], { x: 1, y: 0, z: 0 });
assert.equal(particles[0].vars['variable.reach'], 2);
assert.ok(Math.abs(particles[0].location.x - 1.05) < 1e-9 && particles[0].location.y === 1.5, 'starts at the nozzle');
assert.ok(sounds.includes('mob.blaze.shoot'));
runHits();
assert.deepEqual(zombie.burned, [[FLAME_FIRE_SECONDS, true]], 'set on fire');
assert.equal(zombie.hits.length, 1);
assert.equal(zombie.hits[0].amount, FLAME_DAMAGE);
assert.deepEqual(zombie.hits[0].options, { cause: 'contact' }, 'no credited player in this world');
assert.deepEqual([blaze.burned, blaze.hits], [[], []], 'fire immune: untouched');
assert.deepEqual([potion.burned, potion.hits], [[], []], 'Fire Resistance: untouched');
assert.deepEqual([far.burned, far.hits], [[], []], 'beyond two blocks');
assert.equal(between.hits.length, 1, 'a mob in both cells is hit once per jet');
assert.equal(between.hits[0].amount, FLAME_DAMAGE);
entities.clear();

// Between beats nothing fires (magenta quick).
at(130); beatAt(130);
assert.equal(particles.length, 1);

// A solid block in the second cell: one block of flame.
f.put('minecraft:stone', 2, 1, 0);
at(140); beatAt(140);
assert.equal(particles.at(-1).vars['variable.reach'], 1);
runHits();

// A solid block in front: no flame at all.
f.put('minecraft:stone', 1, 1, 0);
at(160); beatAt(160);
assert.equal(particles.length, 2, 'blocked: no particle');
assert.equal(timeouts.length, 0, 'blocked: no hit step');

// Water in front: the flame fizzles.
const water = f.put('minecraft:water', 1, 1, 0);
water.isLiquid = true;
sounds.length = 0;
at(180); beatAt(180);
assert.equal(particles.length, 2, 'water: no flame');
assert.ok(sounds.includes('random.fizz'));

// A plant in front burns away without drops (no destroy command), the flame goes on through it.
f.store.delete('2,1,0');
const flower = f.put('minecraft:poppy', 1, 1, 0);
flower.isLiquidBlocking = () => false;
flower.canContainLiquid = () => false;
flower.canBeDestroyedByLiquidSpread = () => false;
f.dim.runCommand = () => assert.fail('burning uses setType, not setblock ... destroy (which drops items)');
at(200); beatAt(200);
assert.ok(f.dim.getBlock({ x: 1, y: 1, z: 0 }).isAir, 'burnt');
assert.equal(particles.at(-1).vars['variable.reach'], 2);
runHits();

// Switched off: dropped at its next beat.
jet.setPermutation(jet.permutation.withState('starstone:powered', false));
at(220); beatAt(220);
assert.equal(armedCount(), 0);
disarmAt(f.dim, jet.location);

// --- Block definition ----------------------------------------------------------------------------
const block = JSON.parse(readFileSync('starstone_bp/blocks/flame_jet.json', 'utf8'))['minecraft:block'];
const custom = comps => Object.keys(comps).filter(k => k.includes(':') && !k.startsWith('minecraft:'));
assert.deepEqual(custom(block.components), ['starstone:flame_jet']);
for (const p of block.permutations) {
    const listed = custom(p.components);
    if (listed.length) assert.ok(listed.includes('starstone:flame_jet'), `${p.condition}: keeps the interaction component`);
}
const armedPerm = block.permutations.find(p => p.components['starstone:flame_jet_armed']);
assert.ok(armedPerm.components['minecraft:tick'], 'the onTick component sits next to minecraft:tick');
assert.equal(block.components['minecraft:loot'], 'loot_tables/blocks/flame_jet.json');
assert.equal(block.components['minecraft:movable'].movement_type, 'immovable');

console.log('flame jet: ok');
