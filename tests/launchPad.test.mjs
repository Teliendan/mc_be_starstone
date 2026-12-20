// Launch Pad and Landing Pad (docs/LAUNCH-PAD.md): one power pool through touching sides, the bottom socket, launching on a
// jump and on power, landing without damage, and the pack files.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { mc, fixture, drain } from './runtimeFixture.mjs';
const C = await import('../starstone_bp/scripts/constants.js');
const { descriptorForBlock, feedLaneToward } = await import('../starstone_bp/scripts/electricalBlocks.js');
const { buildChunkSegments, validateChunkSegments, compatibleSegmentContacts, feedSegmentContact } = await import('../starstone_bp/scripts/chunkIndex.js');
const { discoverNetwork } = await import('../starstone_bp/scripts/networkGraph.js');
const { deviceSwitched } = await import('../starstone_bp/scripts/networkEvents.js');
const { handleElectricalBreak } = await import('../starstone_bp/scripts/electricalBreak.js');
const { describePistonBlock } = await import('../starstone_bp/scripts/pistonController.js');
const { cableConnectionMask } = await import('../starstone_bp/scripts/cableTopology.js');
const power = await import('../starstone_bp/scripts/powerPropagation.js');
const cable = await import('../starstone_bp/scripts/cableComponent.js');
const runtime = (await import('../starstone_bp/scripts/networkRuntime.js')).default;
const P = await import('../starstone_bp/scripts/launchPad.js');

const LAUNCH = 'tel_starstone:launch_pad', LANDING = 'tel_starstone:landing_pad';
const POWERED = 'tel_starstone:powered', SETTING = 'tel_starstone:setting';
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const powered = block => block.permutation.getState(POWERED);
const placed = async block => { cable.schedulePlaced(block); cable.flushPending(); await drain(); return block; };
const broken = async (f, block) => {
    const { x, y, z } = block.location, brokenBlockPermutation = block.permutation;
    f.store.delete(`${x},${y},${z}`);
    handleElectricalBreak({ block: f.dim.getBlock({ x, y, z }), dimension: f.dim, brokenBlockPermutation });
    await drain(); await drain();
};
mc.system.beforeEvents = { startup: { subscribe() {} } };
P.registerLaunchPad();
let now = 100;
const tick = () => { mc.system.currentTick = ++now; };

// --- Descriptor and the one rule for pad sides ------------------------------------------------------------------------
{
    const f = fixture();
    for (const id of [LAUNCH, LANDING]) {
        const pad = f.put(id, 0, 0, 0), d = descriptorForBlock(pad);
        assert.equal(C.KIND_BY_ID[id], 'pad');
        assert.ok(C.MACHINE_IDS.has(id));
        assert.equal(d.kind, 'pad');
        assert.equal(d.mountFace, undefined);
        assert.deepEqual([...d.lanes[0].ports].sort(), ['world_down', 'world_east', 'world_north', 'world_south', 'world_west']);
        assert.equal(describePistonBlock(id, pad.permutation), undefined, 'immovable: pistons never move it');
    }
    for (const dir of [[1, 0, 0], [0, 0, -1]]) {
        assert.ok(C.padContactAllowed('pad', 'pad', dir));
        for (const kind of ['cable', 'inner-corner', 'bridge', 'conduit', 'source', 'consumer', 'adapter-in', 'machine', 'panel']) {
            assert.ok(!C.padContactAllowed('pad', kind, dir) && !C.padContactAllowed(kind, 'pad', dir), kind);
            assert.ok(C.padContactAllowed(kind, 'cable', dir), 'no pad: the ordinary rules');
        }
    }
    assert.ok(C.padContactAllowed('pad', 'cable', [0, -1, 0]), 'the socket takes a cable');
    const pad = descriptorForBlock(f.put(LANDING, 0, 0, 0));
    assert.equal(feedLaneToward(pad, [1, 0, 0]), undefined, 'a pad side never feeds a Force Field');
    assert.ok(feedLaneToward(pad, [0, -1, 0]));
}

// --- Live network: a mixed row is one pool; blocks beside it stay separate ------------------------------------------------
{
    runtime.clearNetworks();
    const f = fixture(); f.dim.id = 'test:pads';
    f.dim.getEntities = () => [];
    await placed(f.put('tel_starstone:generator', 0, 0, 0));
    const first = await placed(f.put(LAUNCH, 0, 1, 0, { [SETTING]: 2 }));
    const second = await placed(f.put(LANDING, 1, 1, 0));
    const third = await placed(f.put(LAUNCH, 2, 1, 0));
    const corner = await placed(f.put(LANDING, 2, 1, 1));
    for (const pad of [first, second, third, corner]) assert.equal(powered(pad), true);
    assert.equal(first.permutation.getState(SETTING), 2, 'power writes keep the height');

    for (const [x, y, z] of [[2, 0, 2], [3, 0, 0]]) f.put('minecraft:stone', x, y, z);
    const wire = await placed(f.put('tel_starstone:cable', 2, 1, 2, { 'minecraft:block_face': 'up' }));
    const lamp = await placed(f.put('tel_starstone:lamp', 3, 1, 0, { 'minecraft:block_face': 'up' }));
    const pipe = await placed(f.put('tel_starstone:conduit', 1, 1, 1, { 'minecraft:facing_direction': 'north' }));
    const above = await placed(f.put(LANDING, 1, 2, 0));
    assert.equal(powered(wire), false, 'a cable beside a pad gets nothing');
    assert.equal(wire.permutation.getState('tel_starstone:connections'), 0, 'and draws no arm to it');
    assert.equal(powered(lamp), false);
    assert.equal(powered(pipe), false, 'a conduit pointing at a side');
    assert.equal(powered(above), false, 'a pad on top of a pad');

    await broken(f, second);
    assert.equal(powered(first), true);
    assert.equal(powered(third), false, 'the row is split');
    assert.equal(powered(corner), false);
    await placed(f.put(LAUNCH, 1, 1, 0));
    assert.ok(powered(third) && powered(corner), 'joined again');
}
// A generator beside a pad feeds nothing; a cable on the underside and an arm from the cell below do.
{
    runtime.clearNetworks();
    const f = fixture(); f.dim.id = 'test:pad-sockets';
    f.dim.getEntities = () => [];
    await placed(f.put('tel_starstone:generator', 0, 0, 0));
    const beside = await placed(f.put(LANDING, 1, 0, 0));
    assert.equal(powered(beside), false, 'a generator at the side');
    await placed(f.put('tel_starstone:conduit_elbow', 0, 1, 0, { 'tel_starstone:bend': 'down_east' }));
    const atSide = await placed(f.put(LAUNCH, 1, 1, 0));
    assert.equal(powered(atSide), false, 'an elbow at the side');

    await placed(f.put('tel_starstone:generator', 9, 0, 0));
    const under = f.put(LANDING, 10, 1, 0);                         // the cable hangs on its underside
    await placed(under);
    const hanging = await placed(f.put('tel_starstone:cable', 10, 0, 0, { 'minecraft:block_face': 'down' }));
    assert.equal(powered(hanging), true);
    assert.equal(powered(under), true, 'a cable on the underside');
    assert.equal(cableConnectionMask('up', { north: descriptorForBlock(under) }), 0);
}
// Two networks that feed one row become one network.
{
    const f = fixture(); f.dim.id = 'test:pad-join';
    const a = f.put('tel_starstone:generator', 0, 0, 0);
    f.put('tel_starstone:generator', 3, 0, 0);
    for (let x = 0; x < 4; x++) f.put(x % 2 ? LAUNCH : LANDING, x, 1, 0);
    const promise = discoverNetwork(a); await drain();
    const net = await promise;
    assert.equal(net.consumers.size, 4);
    assert.ok(net.nodes.has('test:pad-join|3|0|0#main'), 'the other generator is in the same network');
}

// --- Saved chunk segments draw the same picture ----------------------------------------------------------------------------
{
    const f = fixture(), entry = block => ({ location: block.location, descriptor: descriptorForBlock(block) });
    const row = [f.put('tel_starstone:generator', 1, 0, 0), f.put(LAUNCH, 1, 1, 0), f.put(LANDING, 2, 1, 0)];
    f.put('minecraft:stone', 3, 0, 0);
    const wire = f.put('tel_starstone:cable', 3, 1, 0, { 'minecraft:block_face': 'up' });
    const beside = f.put('tel_starstone:conduit', 2, 1, 1, { 'minecraft:facing_direction': 'north' });
    const snapshot = buildChunkSegments('minecraft:overworld', 0, 0, [...row, wire, beside].map(entry));
    assert.equal(validateChunkSegments(snapshot), true);
    const pool = snapshot.segments.find(s => s.members.some(m => m.includes('|1|1|0#')));
    assert.equal(snapshot.segments.length, 3, 'the row, the cable and the conduit are three networks');
    assert.deepEqual([pool.members.length, pool.consumers.length, pool.activeSources.length], [3, 2, 1]);
    // Over a chunk border the kinds decide.
    const lane = (kind, mountFace) => ({ kind, mountFace });
    assert.ok(compatibleSegmentContacts(lane('pad'), lane('pad'), [1, 0, 0]));
    assert.ok(!compatibleSegmentContacts(lane('pad'), lane('conduit'), [1, 0, 0]));
    assert.ok(!compatibleSegmentContacts(lane('cable', 'up'), lane('pad'), [0, 0, 1]));
    assert.ok(!feedSegmentContact({ kind: 'pad' }, [1, 0, 0]));
}

// --- People and mobs -----------------------------------------------------------------------------------------------------------
let nextId = 0;
function being(dim, typeId, x, y, z, { width = 0.6, height = 1.8, components = ['minecraft:health'], ...more } = {}) {
    const entity = { id: String(nextId++), isValid: true, typeId, dimension: dim, location: { x, y, z }, pushes: [], isFlying: false, isGliding: false,
        getAABB: () => ({ center: { x: entity.location.x, y: entity.location.y + height / 2, z: entity.location.z }, extent: { x: width / 2, y: height / 2, z: width / 2 } }),
        getComponent: id => (components.includes(id) ? {} : undefined), getGameMode: () => 'Survival',
        applyKnockback(v, up) { entity.pushes.push(['knockback', v.x, up, v.z]); },
        clearVelocity() { entity.pushes.push(['clear']); },
        applyImpulse(v) { entity.pushes.push(['impulse', v.x, v.y, v.z]); }, ...more };
    return entity;
}
function world() {
    const f = fixture(), all = []; f.dim.particles = [];
    f.dim.getEntities = ({ location: l, maxDistance: d }) => all.filter(e => Math.hypot(e.location.x - l.x, e.location.y - l.y, e.location.z - l.z) <= d);
    f.dim.spawnParticle = id => f.dim.particles.push(id);
    return { ...f, all, add: (...args) => { const e = being(f.dim, ...args); all.push(e); return e; } };
}
const player = 'minecraft:player';

// Heights: the speeds reach them under vanilla gravity.
assert.deepEqual(P.HEIGHTS, [8, 32, 64, 128]);
P.SPEEDS.forEach((speed, i) => {
    let y = 0;
    for (let v = speed; v > 0; v = (v - 0.08) * 0.98) y += v;
    assert.ok(Math.abs(y - P.HEIGHTS[i]) / P.HEIGHTS[i] < 0.02, `${P.HEIGHTS[i]} blocks: ${y.toFixed(1)}`);
});
assert.ok(P.JUMP_REACH < P.SPEEDS[0], 'the second jump press is already out of reach');
assert.deepEqual([0, 1, 2, 3].map(P.nextSetting), [1, 2, 3, 0]);

// A jump launches everybody on the pad, each in their own way, and nothing else.
for (let setting = 0; setting < 4; setting++) {
    tick();
    const w = world(); w.put(LAUNCH, 0, 0, 0, { [SETTING]: setting, [POWERED]: true });
    const me = w.add(player, 0.5, 1, 0.5), cow = w.add('minecraft:cow', 1.2, 1, 0.5, { width: 0.9, height: 1.3 });
    const item = w.add('minecraft:item', 0.5, 1, 0.5, { components: [] }), stand = w.add('minecraft:armor_stand', 0.5, 1, 0.5);
    const next = w.add('minecraft:pig', 1.46, 1, 0.5, { width: 0.9 }), rider = w.add('minecraft:chicken', 0.5, 1.6, 0.5, { components: ['minecraft:health', 'minecraft:riding'] });
    const flyer = w.add(player, 0.4, 1, 0.4, { isFlying: true }), ghost = w.add(player, 0.4, 1, 0.4, { getGameMode: () => 'Spectator' });
    P.onJump(me);
    assert.deepEqual(me.pushes, [['knockback', 0, P.SPEEDS[setting], 0]]);
    assert.deepEqual(cow.pushes, [['clear'], ['impulse', 0, P.SPEEDS[setting], 0]], 'a cow partly on the pad');
    for (const other of [item, stand, next, rider, flyer, ghost]) assert.deepEqual(other.pushes, [], other.typeId);
    assert.deepEqual(w.dim.particles, ['tel_starstone:launch_ring']);
    assert.equal(w.dim.sounds.length, 1);
}
// When a jump does nothing.
{
    const tried = (states, position, more, id = LAUNCH) => {
        tick(); const w = world(); w.put(id, 0, 0, 0, { [POWERED]: true, ...states });
        const me = w.add(player, ...position, more); P.onJump(me);
        return me.pushes.length;
    };
    assert.equal(tried({}, [0.5, 1, 0.5]), 1);
    assert.equal(tried({}, [0.5, 1.42, 0.5]), 1, 'the press arrives with the jump under way');
    assert.equal(tried({}, [-0.25, 1, 0.5]), 1, 'on the edge');
    assert.equal(tried({ [POWERED]: false }, [0.5, 1, 0.5]), 0, 'no power');
    assert.equal(tried({}, [0.5, 1, 0.5], {}, LANDING), 0, 'a Landing Pad only catches');
    assert.equal(tried({}, [0.5, 2.2, 0.5]), 0, 'above the pad: the press that opens an elytra');
    assert.equal(tried({}, [1.4, 1, 0.5]), 0, 'beside it');
    assert.equal(tried({}, [0.5, 1, 0.5], { isFlying: true }), 0);
    assert.equal(tried({}, [0.5, 1, 0.5], { isGliding: true }), 0);
}
// Across two pads the nearer one decides; switching both on together pushes once.
{
    tick(); const w = world();
    const a = w.put(LAUNCH, 0, 0, 0, { [POWERED]: true }), b = w.put(LAUNCH, 1, 0, 0, { [POWERED]: true, [SETTING]: 3 });
    const me = w.add(player, 1.2, 1, 0.5);
    P.onJump(me);
    assert.deepEqual(me.pushes, [['knockback', 0, P.SPEEDS[3], 0]]);
    tick(); deviceSwitched(a, true); deviceSwitched(b, true);
    assert.equal(me.pushes.length, 2, 'one push for both');
    tick(); deviceSwitched(a, false); deviceSwitched(a, true, true);
    assert.equal(me.pushes.length, 2, 'not when it goes off, nor when a returning chunk catches up');
    tick(); deviceSwitched(a, true);
    assert.equal(me.pushes.length, 3);
}
// Through the real network: closing the circuit fires the pad once.
{
    runtime.clearNetworks(); tick();
    const w = world(); w.dim.id = 'test:pad-fire';
    const pad = await placed(w.put(LAUNCH, 0, 1, 0)), cow = w.add('minecraft:cow', 0.5, 2, 0.5);
    assert.deepEqual(cow.pushes, []);
    await placed(w.put('tel_starstone:generator', 0, 0, 0));
    assert.equal(powered(pad), true);
    assert.equal(cow.pushes.filter(([how]) => how === 'impulse').length, 1);
}
// A pad that was unloaded while its network switched on does not fire when its chunk returns.
{
    tick(); const w = world(); w.dim.id = 'test:pad-late';
    let gone = true; w.dim.isChunkLoaded = () => !gone;
    const pad = w.put(LAUNCH, 0, 1, 0), cow = w.add('minecraft:cow', 0.5, 2, 0.5);
    power.applyPower({ nodes: new Set([`${w.dim.id}|0|1|0#main`]), powered: true }, w.dim); await drain();
    assert.equal(powered(pad), false);
    gone = false; power.catchUpPending(); await drain();
    assert.equal(powered(pad), true, 'caught up');
    assert.deepEqual(cow.pushes, []);
}
// Falls: any overlap with a powered pad of either kind, also through a carpet; the rider of a landing mount too.
{
    const fall = async (id, states, position, more = {}) => {
        const w = world(); w.put(id, 0, 0, 0, { [POWERED]: true, ...states });
        const event = { hurtEntity: w.add(player, ...position, more), damage: 30, cancel: false };
        P.onFall(event); await drain();
        assert.equal(w.dim.particles.length, event.cancel ? 1 : 0);
        return event.cancel;
    };
    for (const id of [LAUNCH, LANDING]) {
        assert.ok(await fall(id, {}, [0.5, 1, 0.5]), id);
        assert.ok(!await fall(id, { [POWERED]: false }, [0.5, 1, 0.5]), 'no power');
    }
    assert.ok(await fall(LANDING, {}, [1.25, 1, 0.5]), 'the edge counts');
    assert.ok(!await fall(LANDING, {}, [1.35, 1, 0.5]), 'beside it');
    assert.ok(await fall(LANDING, {}, [0.5, 1.0625, 0.5]), 'a carpet on top');
    assert.ok(await fall(LANDING, {}, [0.5, 1.5, 0.5]), 'a slab on top');
    assert.ok(!await fall(LANDING, {}, [0.5, 2, 0.5]), 'a full block on top');
    const w = world(); w.put(LANDING, 0, 0, 0, { [POWERED]: true });
    const horse = w.add('minecraft:horse', 0.5, 1, 0.5, { width: 1.4, height: 1.6 });
    const event = { hurtEntity: w.add(player, 0.5, 2.1, 0.5, { getComponent: id => (id === 'minecraft:riding' ? { entityRidingOn: horse } : {}) }), cancel: false };
    P.onFall(event); await drain();
    assert.ok(event.cancel, 'the rider is as safe as the mount');
}
// The block's own fall event shows the ring too (Creative: no damage). One landing, one ring; only for players and mobs, only with power.
{
    tick(); const w = world();
    const pad = w.put(LANDING, 0, 0, 0, { [POWERED]: true }), off = w.put(LANDING, 3, 0, 0), launcher = w.put(LAUNCH, 5, 0, 0, { [POWERED]: true });
    const me = w.add(player, 0.5, 1, 0.5), item = w.add('minecraft:item', 0.5, 1, 0.5, { components: [] });
    P.onFallOn({ block: pad, entity: item }); P.onFallOn({ block: off, entity: me }); P.onFallOn({ block: pad, entity: undefined });
    assert.deepEqual(w.dim.particles, []);
    P.onFallOn({ block: pad, entity: me }); tick();
    P.onFall({ hurtEntity: me, cancel: false }); await drain();
    assert.deepEqual(w.dim.particles, ['tel_starstone:landing_ring']);
    for (let i = 0; i < 6; i++) tick();
    P.onFallOn({ block: launcher, entity: me });
    assert.equal(w.dim.particles.length, 2, 'the next landing, on a Launch Pad');
    for (const id of ['launch_pad', 'landing_pad'])
        assert.equal(json(`starstone_bp/blocks/${id}.json`)['minecraft:block'].components['minecraft:entity_fall_on'].min_fall_distance, 2, 'a jump in place shows nothing');
}
// Only jumps and falls wake the script.
assert.deepEqual(globalThis.__mcWorldSubscribers.playerButtonInput[0].options, { buttons: ['Jump'], state: 'Pressed' });
assert.deepEqual(globalThis.__mcWorldBeforeSubscribers.entityHurt[0].options, { allowedDamageCauses: ['fall'] });

// Using the pad: one height further, power untouched, a click.
{
    const f = fixture(), pad = f.put(LAUNCH, 0, 0, 0, { [SETTING]: 3, [POWERED]: true });
    P.launchPadComponent.onPlayerInteract({ block: pad, dimension: f.dim });
    assert.deepEqual([pad.permutation.getState(SETTING), powered(pad), f.dim.sounds.length], [0, true, 1]);
}

// --- Pack files ---------------------------------------------------------------------------------------------------------------------
for (const [id, middle, count] of [[LAUNCH, 'minecraft:breeze_rod', 2], [LANDING, 'minecraft:phantom_membrane', 4]]) {
    const r = json(`starstone_bp/recipes/${id.split(':')[1]}.json`)['minecraft:recipe_shaped'];
    assert.deepEqual(r.pattern, ['III', 'BRB', 'BSB']);
    assert.deepEqual(Object.values(r.key).map(k => k.item), ['minecraft:iron_ingot', 'minecraft:chiseled_stone_bricks', middle, 'tel_starstone:crystal']);
    assert.deepEqual(r.result, { item: id, count });
}
{
    const block = json('starstone_bp/blocks/launch_pad.json')['minecraft:block'];
    assert.deepEqual(block.description.states, { [SETTING]: [0, 1, 2, 3], [POWERED]: [false, true] });
    assert.equal(block.permutations.length, 8);
    for (const p of block.permutations) {
        const [, n, on] = p.condition.match(/== (\d) .* == (true|false)$/), w = on === 'true' ? 'on' : 'off';
        const m = p.components['minecraft:material_instances'];
        assert.equal(m.up.texture, `tel_starstone:launch_pad_top_${n}_${w}`);
        assert.equal(m.north.texture, `tel_starstone:launch_pad_side_${n}_${w}`);
        assert.equal(m.down.texture, w === 'on' ? 'tel_starstone:conduit_end' : 'tel_starstone:conduit_end_off');
        assert.equal(p.components['minecraft:light_emission'], on === 'true' ? 1 : undefined);
        assert.equal(p.components['minecraft:destruction_particles']?.texture, on === 'true' ? 'tel_starstone:pad_no_dust' : undefined, 'no crumbs on landing');
    }
}
{
    const block = json('starstone_bp/blocks/landing_pad.json')['minecraft:block'], on = block.permutations[0].components;
    assert.equal(block.components['minecraft:geometry'], 'minecraft:geometry.full_block', 'off: a plain cube without a field');
    assert.equal(on['minecraft:destruction_particles'].texture, 'tel_starstone:pad_no_dust');
    assert.deepEqual([...new Set(Object.values(on['minecraft:material_instances']).map(m => m.render_method))], ['alpha_test_to_opaque'], 'one render method');
    const geo = json('starstone_rp/models/blocks/landing_pad.geo.json')['minecraft:geometry'][0];
    const [[body], sheets] = geo.bones.map(b => b.cubes);
    assert.deepEqual([body.origin, body.size], [[-8, 0, -8], [16, 16, 16]]);
    assert.ok(sheets.every(({ origin: [x, y], size: [w, h] }, i) => y > 16 && y <= 19 && h === 0 && x === -w / 2 && w <= 16 &&
        (!i || (y > sheets[i - 1].origin[1] && w > sheets[i - 1].size[0]))), 'centred sheets, higher and wider, at most 3 px up');
    const [flip] = json('starstone_rp/textures/flipbook_textures.json');
    assert.equal(flip.atlas_tile, on['minecraft:material_instances'].ring.texture, 'the ring moves');
    for (const cube of [body, ...sheets]) for (const { material_instance: name } of Object.values(cube.uv))
        assert.ok(on['minecraft:material_instances'][name], name);
    const { rules } = json('starstone_rp/block_culling/landing_pad.json')['minecraft:block_culling_rules'];
    assert.deepEqual(rules.map(r => [r.condition, r.geometry_part.bone, r.direction === r.geometry_part.face]), Array(4).fill(['same_culling_layer', 'body', true]));
}
console.log('Launch Pad and Landing Pad: OK');
