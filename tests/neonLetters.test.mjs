// Neon letters (optional pack starstone_letters_bp, docs/NEON-LETTERS.md): ids match the generated pack, the
// 12-value mount maps to the network's mount face, dye and Starstone Dust swap plain <-> dyed, and a letter is a
// flat consumer that lights on a powered network and passes power along like the Lamp.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { mc, fixture, drain } from './runtimeFixture.mjs';
const { NEON_KEYS, NEON_PLAIN_IDS, NEON_DYED_IDS, NEON_IDS, KIND_BY_ID, CORE_ELECTRICAL_IDS, SURFACE_IDS, mountFaceOf } =
    await import('../starstone_bp/scripts/constants.js');
const { mountFor, facingOfYaw, neonRecolor, presentIds, applyMountOnPlace, splitOnLetterBreak, recolorGate, NEON_DYES, pickedItemOf, replacePickedItem } =
    await import('../starstone_bp/scripts/neonLetters.js');
const { descriptorForBlock } = await import('../starstone_bp/scripts/electricalBlocks.js');
const cable = await import('../starstone_bp/scripts/cableComponent.js');
const runtime = (await import('../starstone_bp/scripts/networkRuntime.js')).default;

// --- The ids and states match the generated pack -------------------------------------------------------------
const blockDir = new URL('../starstone_letters_bp/blocks/neon/', import.meta.url);
const files = readdirSync(blockDir).filter(name => name.endsWith('.json'));
const blocks = new Map(files.map(name => {
    const block = JSON.parse(readFileSync(new URL(name, blockDir), 'utf8'))['minecraft:block'];
    return [block.description.identifier, block];
}));
assert.equal(NEON_KEYS.length, 44);
assert.deepEqual([...blocks.keys()].sort(), [...NEON_IDS].sort(), 'constants.js lists exactly the generated letter blocks');
for (const id of NEON_PLAIN_IDS) {
    const { states } = blocks.get(id).description;
    assert.deepEqual(Object.keys(states), ['tel_starstone:mount', 'tel_starstone:powered'], id);
    assert.equal(states['tel_starstone:mount'].length, 12);
}
for (const id of NEON_DYED_IDS) {
    const { states, menu_category } = blocks.get(id).description;
    assert.deepEqual(states['tel_starstone:color'], NEON_DYES, `${id}: colour order = the script's dye list`);
    assert.equal(menu_category.category, 'none', 'dyed letters stay out of the Creative inventory');
}
const permutations = [...blocks.values()].reduce((sum, b) =>
    sum + Object.values(b.description.states).reduce((n, values) => n * values.length, 1), 0);
assert.equal(permutations, 17952, 'docs/NEON-LETTERS.md budget');
for (const block of blocks.values()) {
    // No letter-only component (the core would register it with the pack off: Content Log warning, 1.26.65, 2026-12-03).
    assert.ok('tel_starstone:surface' in block.components && 'tel_starstone:piston_support' in block.components);
    assert.deepEqual(block.components['minecraft:neighbor_change'], { neighbor_directions: ['all'] });
    assert.ok(!('tel_starstone:neon_letter' in block.components));
    // The glass sound is the block's own: a shared-RP blocks.json entry warns "does not exist in the registry" with the pack off.
    assert.deepEqual(block.components['minecraft:sound'], { sound: 'glass' });
}
const rpBlocks = JSON.parse(readFileSync(new URL('../starstone_rp/blocks.json', import.meta.url), 'utf8'));
assert.deepEqual(Object.keys(rpBlocks).filter(key => key.startsWith('tel_starstone:neon_')), [], 'no letter key in the shared RP blocks.json');
for (const name of readdirSync(new URL('../starstone_bp/scripts/', import.meta.url)).filter(n => n.endsWith('.js'))) {
    assert.ok(!readFileSync(new URL(`../starstone_bp/scripts/${name}`, import.meta.url), 'utf8').includes('"tel_starstone:neon_letter"'),
        `${name} registers no letter-only component`);
}
// Engine filters never name letter ids unless the world registers them (the pack may be off).
assert.ok(CORE_ELECTRICAL_IDS.every(id => !NEON_IDS.has(id)));
assert.ok([...NEON_IDS].every(id => KIND_BY_ID[id] === 'consumer' && SURFACE_IDS.has(id)));
globalThis.__mcBlockTypes = undefined;
assert.deepEqual(presentIds(NEON_IDS), [], 'letters pack off: no letter id reaches an engine filter');
globalThis.__mcBlockTypes = new Set(['tel_starstone:neon_a']);
assert.deepEqual(presentIds(NEON_IDS), ['tel_starstone:neon_a']);
globalThis.__mcBlockTypes = undefined;

// --- Mount ---------------------------------------------------------------------------------------------------
assert.equal(facingOfYaw(0), 'south');
assert.equal(facingOfYaw(90), 'west');
assert.equal(facingOfYaw(180), 'north');
assert.equal(facingOfYaw(-90), 'east');
assert.equal(mountFor('North', 0), 'north', 'walls: the support face, whatever the player faces');
assert.equal(mountFor('Up', 180), 'up_north');
assert.equal(mountFor('down', -90), 'down_east');
const perm = states => ({ getState: key => states[key] });
assert.equal(mountFaceOf(perm({ 'tel_starstone:mount': 'up_west' })), 'up');
assert.equal(mountFaceOf(perm({ 'tel_starstone:mount': 'down_south' })), 'down');
assert.equal(mountFaceOf(perm({ 'tel_starstone:mount': 'east' })), 'east');
assert.equal(mountFaceOf(perm({ 'minecraft:block_face': 'north' })), 'north', 'other surfaces keep block_face');
assert.equal(mountFaceOf(perm({})), undefined);

// --- Recolour ------------------------------------------------------------------------------------------------
assert.deepEqual(neonRecolor('tel_starstone:neon_a', undefined, 'minecraft:red_dye'), { id: 'tel_starstone:neon_a_dyed', color: 'red' });
assert.deepEqual(neonRecolor('tel_starstone:neon_a_dyed', 'red', 'minecraft:blue_dye'), { id: 'tel_starstone:neon_a_dyed', color: 'blue' });
assert.equal(neonRecolor('tel_starstone:neon_a_dyed', 'red', 'minecraft:red_dye'), 'same', 'the same colour uses nothing');
assert.deepEqual(neonRecolor('tel_starstone:neon_a_dyed', 'red', 'tel_starstone:dust'), { id: 'tel_starstone:neon_a', color: undefined });
assert.equal(neonRecolor('tel_starstone:neon_a', undefined, 'tel_starstone:dust'), 'same', 'already Starstone blue');
assert.deepEqual(neonRecolor('tel_starstone:neon_colon', undefined, 'minecraft:light_blue_dye'),
    { id: 'tel_starstone:neon_colon_dyed', color: 'light_blue' }, 'vanilla light blue differs from Starstone blue');
assert.equal(neonRecolor('tel_starstone:neon_a', undefined, 'minecraft:ink_sac'), undefined);
assert.equal(neonRecolor('tel_starstone:neon_a', undefined, 'minecraft:stone'), undefined);

// --- Surface component: support check, then the mount (any block with a mount state); breaks; recolour -------
const defs = new Map();
mc.system.beforeEvents = { startup: { subscribe(cb) { cb({ blockComponentRegistry: { registerCustomComponent(id, d) { defs.set(id, d); } } }); } } };
cable.registerCableComponent();
assert.ok(defs.has('tel_starstone:surface') && !defs.has('tel_starstone:neon_letter'), 'letters use the shared surface component');
const placing = (face, id = 'tel_starstone:neon_a', states = { 'tel_starstone:mount': 'north', 'tel_starstone:powered': false }) => ({
    face, player: { getRotation: () => ({ x: 0, y: 180 }) }, cancel: false,
    permutationToPlace: mc.BlockPermutation.resolve(id, states) });
{
    const ok = placing('Up');
    applyMountOnPlace(ok);
    assert.equal(ok.permutationToPlace.getState('tel_starstone:mount'), 'up_north');
    assert.equal(ok.cancel, false);
    const wall = placing('East');
    applyMountOnPlace(wall);
    assert.equal(wall.permutationToPlace.getState('tel_starstone:mount'), 'east');
    // Without the state (a Lamp, a cable) the placement is left alone.
    const lamp = placing('Up', 'tel_starstone:lamp', { 'tel_starstone:powered': false });
    applyMountOnPlace(lamp);
    assert.equal(lamp.cancel, false);
    assert.equal(lamp.permutationToPlace.getState('tel_starstone:mount'), undefined);
    // The real surface hook: an unsupported face is refused before any mount is set.
    const f = fixture();
    f.put('minecraft:stone', 0, -1, 0);
    const hook = placing('Up');
    hook.block = f.dim.getBlock({ x: 0, y: 0, z: 0 }); hook.dimension = f.dim;
    defs.get('tel_starstone:surface').beforeOnPlayerPlace(hook);
    assert.equal(hook.cancel, false, 'supported');
    assert.equal(hook.permutationToPlace.getState('tel_starstone:mount'), 'up_north', 'surface sets the letter mount');
    const bad = placing('Up');
    bad.block = f.dim.getBlock({ x: 5, y: 0, z: 5 }); bad.dimension = f.dim;
    defs.get('tel_starstone:surface').beforeOnPlayerPlace(bad);
    assert.equal(bad.cancel, true, 'unsupported');
    assert.equal(bad.permutationToPlace.getState('tel_starstone:mount'), 'north', 'no mount on a refused placement');
}

function holder(typeId, amount, mode = 'Survival') {
    let held = typeId ? new mc.ItemStack(typeId, amount) : undefined;
    return {
        isValid: true,
        swings: 0,
        playAnimation(name) { assert.equal(name, 'animation.tel_starstone.swing'); this.swings++; },
        held: () => held,
        set: (id, n) => { held = new mc.ItemStack(id, n); },
        getGameMode: () => mode,
        getComponent: () => ({ getEquipment: () => held, setEquipment: (_, item) => { held = item; } }),
    };
}
const interact = (block, player, isFirstEvent = true) => recolorGate({ block, player, isFirstEvent, itemStack: player.held() });
{
    const f = fixture();
    f.put('minecraft:stone', 0, -1, 0);
    let letter = f.put('tel_starstone:neon_a', 0, 0, 0, { 'tel_starstone:mount': 'up_east', 'tel_starstone:powered': true });
    const sounds = [];
    f.dim.playSound = id => sounds.push(id);
    const dyer = holder('minecraft:red_dye', 2);
    interact(letter, dyer);
    assert.equal(letter.typeId, 'tel_starstone:neon_a', 'deferred one tick, not at once');
    await drain();
    assert.equal(letter.typeId, 'tel_starstone:neon_a_dyed');
    assert.deepEqual(letter.permutation.getAllStates(),
        { 'tel_starstone:mount': 'up_east', 'tel_starstone:powered': true, 'tel_starstone:color': 'red' }, 'mount and power kept');
    assert.equal(dyer.held().amount, 1, 'one dye used');
    assert.deepEqual(sounds, ['sign.dye.use']);
    assert.equal(dyer.swings, 1, 'one arm swing per recolour');
    interact(letter, dyer); await drain();
    assert.equal(dyer.swings, 1, 'no swing when nothing happens');
    assert.equal(dyer.held().amount, 1, 'same colour: nothing used');
    const duster = holder('tel_starstone:dust', 1);
    interact(letter, duster); await drain();
    assert.equal(letter.typeId, 'tel_starstone:neon_a');
    assert.equal(letter.permutation.getState('tel_starstone:powered'), true);
    assert.equal(duster.held(), undefined, 'the last Dust is used up');
    const creative = holder('minecraft:lime_dye', 1, 'Creative');
    interact(letter, creative); await drain();
    assert.equal(letter.permutation.getState('tel_starstone:color'), 'lime');
    assert.equal(creative.held().amount, 1, 'Creative uses nothing');
    // Everything else schedules nothing: an empty hand, another item, a held button, another block.
    const before = letter.writes;
    interact(letter, holder(undefined, 0)); await drain();
    interact(letter, holder('minecraft:stick', 1)); await drain();
    interact(letter, holder('minecraft:red_dye', 1), false); await drain();
    const stone = f.dim.getBlock({ x: 0, y: -1, z: 0 });
    const stoneDyer = holder('minecraft:red_dye', 1);
    interact(stone, stoneDyer); await drain();
    assert.equal(letter.writes, before, 'only dye or Dust used on a letter recolours');
    assert.equal(stone.typeId, 'minecraft:stone');
    assert.equal(stoneDyer.held().amount, 1);
    // One tick later the held item is checked again: a swapped slot does nothing.
    const swapper = holder('minecraft:blue_dye', 1);
    interact(letter, swapper);
    swapper.set('minecraft:stick', 1); await drain();
    assert.equal(letter.permutation.getState('tel_starstone:color'), 'lime', 'item changed meanwhile: nothing');
}

// --- Network: a letter is a flat consumer; letters in a row pass power along ----------------------------------
{
    const f = fixture();
    const letter = f.put('tel_starstone:neon_b', 0, 0, 0, { 'tel_starstone:mount': 'up_south' });
    const d = descriptorForBlock(letter);
    assert.equal(d.kind, 'consumer');
    assert.equal(d.mountFace, 'up');
    const wall = f.put('tel_starstone:neon_c_dyed', 0, 5, 0, { 'tel_starstone:mount': 'north', 'tel_starstone:color': 'pink' });
    assert.equal(descriptorForBlock(wall).mountFace, 'north');
}
for (const [mount, support, step] of [['up_north', [0, -1, 0], [1, 0, 0]], ['north', [0, 0, 1], [1, 0, 0]]]) {
    runtime.clearNetworks();
    const f = fixture();
    const face = mount.split('_')[0];
    for (let i = 1; i <= 3; i++) f.put('minecraft:stone', i * step[0] + support[0], support[1], i * step[2] + support[2]);
    // Placed one by one, as a player does (each placement extends the known network).
    const placed = async block => { cable.schedulePlaced(block); cable.flushPending(); await drain(); return block; };
    await placed(f.put('tel_starstone:generator', 0, 0, 0));
    const wire = await placed(f.put('tel_starstone:cable', step[0], 0, step[2], { 'minecraft:block_face': face }));
    const first = await placed(f.put('tel_starstone:neon_h', 2 * step[0], 0, 2 * step[2], { 'tel_starstone:mount': mount }));
    const second = await placed(f.put('tel_starstone:neon_i_dyed', 3 * step[0], 0, 3 * step[2],
        { 'tel_starstone:mount': mount, 'tel_starstone:color': 'red' }));
    assert.equal(first.permutation.getState('tel_starstone:powered'), true, `${mount}: the letter next to the cable lights`);
    assert.equal(second.permutation.getState('tel_starstone:powered'), true, `${mount}: the next letter lights through it`);
    assert.ok(wire.permutation.getState('tel_starstone:connections') > 0);
    // Breaking the support drops the letter and the one behind it goes dark.
    f.store.delete(`${2 * step[0] + support[0]},${support[1]},${2 * step[2] + support[2]}`);
    cable.scheduleAffected(f.dim.getBlock({ x: 2 * step[0] + support[0], y: support[1], z: 2 * step[2] + support[2] }));
    cable.flushPending(); await drain();
    assert.equal(f.dim.getBlock({ x: 2 * step[0], y: 0, z: 2 * step[2] }).typeId, 'minecraft:air', `${mount}: unsupported letter drops`);
    assert.equal(second.permutation.getState('tel_starstone:powered'), false, `${mount}: cut off, dark`);
}
// Breaking a letter directly (pickaxe) splits the network through the surface component's break hook: the letter
// behind goes dark (owner in game 2026-12-02: it stayed lit when only a filtered break subscription knew letters).
{
    runtime.clearNetworks();
    const f = fixture();
    for (let i = 1; i <= 3; i++) f.put('minecraft:stone', i, -1, 0);
    const placed = async block => { cable.schedulePlaced(block); cable.flushPending(); await drain(); return block; };
    await placed(f.put('tel_starstone:generator', 0, 0, 0));
    await placed(f.put('tel_starstone:cable', 1, 0, 0, { 'minecraft:block_face': 'up' }));
    const first = await placed(f.put('tel_starstone:neon_h', 2, 0, 0, { 'tel_starstone:mount': 'up_north' }));
    const second = await placed(f.put('tel_starstone:neon_i', 3, 0, 0, { 'tel_starstone:mount': 'up_north' }));
    assert.equal(second.permutation.getState('tel_starstone:powered'), true, 'lit through the first letter');
    const brokenBlockPermutation = first.permutation;
    f.store.delete('2,0,0');
    defs.get('tel_starstone:surface').onPlayerBreak({ block: f.dim.getBlock({ x: 2, y: 0, z: 0 }), dimension: f.dim, brokenBlockPermutation });
    cable.flushPending(); await drain(); await drain();
    assert.equal(second.permutation.getState('tel_starstone:powered'), false, 'a directly broken letter cuts the row');
}
// Creative pick-block: the auto item of a dyed letter, a cable or an inner corner becomes the item the block drops.
{
    const dropOf = file => JSON.parse(readFileSync(new URL(`../starstone_bp/loot_tables/tel/starstone/blocks/${file}.json`, import.meta.url), 'utf8'))
        .pools[0].entries[0].name;
    assert.equal(pickedItemOf('tel_starstone:neon_q_dyed'), 'tel_starstone:neon_q');
    assert.equal(pickedItemOf('tel_starstone:neon_q'), undefined);
    assert.equal(pickedItemOf('minecraft:stone_dyed'), undefined, 'only listed ids');
    assert.equal(pickedItemOf('tel_starstone:cable'), dropOf('cable'));
    assert.equal(pickedItemOf('tel_starstone:inner_corner'), dropOf('inner_corner'));
    assert.equal(pickedItemOf('tel_starstone:inner_corner_trench'), dropOf('inner_corner'));
    for (const id of ['tel_starstone:cable_item', 'tel_starstone:inner_corner_item']) assert.equal(pickedItemOf(id), undefined, 'no loop');
    const slots = new Map();
    const player = { getComponent: () => ({ container: { setItem: (slot, item) => slots.set(slot, item) } }) };
    replacePickedItem({ player, slot: 4, itemStack: { typeId: 'tel_starstone:neon_at_dyed', amount: 1 } });
    assert.deepEqual([slots.get(4).typeId, slots.get(4).amount], ['tel_starstone:neon_at', 1]);
    replacePickedItem({ player, slot: 5, itemStack: { typeId: 'tel_starstone:neon_at', amount: 1 } });
    replacePickedItem({ player, slot: 6, itemStack: undefined });
    assert.equal(slots.size, 1, 'plain letters and emptied slots are left alone');
}
console.log('neon letters ok');
