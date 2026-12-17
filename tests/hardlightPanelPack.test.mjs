// Hardlight Panel pack contract: the 12 permutations, boxes, culling layers, water rules, support, loot, recipe, item,
// sounds and atlas keys of the generated block (tools/make_hardlight_panel.py). Offline; reads the packs only.
import assert from 'node:assert/strict';
import fs from 'node:fs';
const bp = 'starstone_bp';
const rp = 'starstone_rp';
const read = file => JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
const ID = 'tel_starstone:hardlight_panel';
const FACINGS = ['down', 'up', 'north', 'south', 'west', 'east'];
const OPP = { down: 'up', up: 'down', north: 'south', south: 'north', west: 'east', east: 'west' };

const block = read(`${bp}/blocks/hardlight_panel.json`)['minecraft:block'];
assert.equal(block.description.identifier, ID);
assert.deepEqual(block.description.states, { 'tel_starstone:facing': ['south', 'down', 'up', 'north', 'west', 'east'], 'tel_starstone:powered': [false, true] }, 'default off');
assert.equal(block.description.traits, undefined, 'own facing state: the placement_direction trait leaks support');
assert.deepEqual(block.components['minecraft:support'], { shape: 'stair' });
assert.deepEqual(block.description.menu_category, { category: 'items', group: 'tel_starstone:itemGroup.name.devices' });

// The geometry cube of each side, in geometry coordinates (x mirrored: geo x in [5, 8] is the world west side).
const geometry = read(`${rp}/models/blocks/hardlight_panel.geo.json`)['minecraft:geometry'];
const cubes = Object.fromEntries(geometry.map(g => [g.description.identifier, g.bones[0].cubes[0]]));
assert.equal(Object.keys(cubes).length, 6);
const sideOf = ({ origin: [x, y, z], size: [sx, sy, sz] }) =>
    sx === 3 ? (x === 5 ? 'west' : x === -8 ? 'east' : '?') :
    sy === 3 ? (y === 0 ? 'down' : y === 13 ? 'up' : '?') :
    sz === 3 ? (z === -8 ? 'north' : z === 5 ? 'south' : '?') : '?';
// min/max collision (format 1.26.70) back to origin/size: the engine's formula inverted (block_format.to_origin_size).
const toOriginSize = ({ min, max }) => ({ origin: [8 - max[0], min[1], min[2] - 8], size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] });
const sameBox = (box, cube) => box && JSON.stringify(box.origin) === JSON.stringify(cube.origin) && JSON.stringify(box.size) === JSON.stringify(cube.size);

assert.equal(block.permutations.length, 12);
const layers = new Set();
const seen = new Set();
for (const { condition, components: c } of block.permutations) {
    const facing = /tel_starstone:facing'\) == '(\w+)'/.exec(condition)[1];
    const on = /tel_starstone:powered'\) == (true|false)/.exec(condition)[1] === 'true';
    seen.add(`${facing}/${on}`);
    const cube = cubes[c['minecraft:geometry'].identifier];
    assert.ok(cube, `${condition}: geometry exists`);
    assert.equal(sideOf(cube), OPP[facing], `${facing}: the sheet lies on the near side (opposite the facing)`);
    assert.ok(sameBox(c['minecraft:selection_box'], cube), `${facing}: selection box is the geometry cube`);
    if (on) {
        assert.equal(c['minecraft:collision_box'].length, 1);
        assert.ok(sameBox(toOriginSize(c['minecraft:collision_box'][0]), cube), `${facing}: collision is the geometry cube`);
    }
    else assert.equal(c['minecraft:collision_box'], false, `${facing}: off has no collision`);
    assert.equal(c['minecraft:geometry'].culling_layer, `tel_starstone:culling_layer.hardlight_panel_${OPP[facing]}`);
    assert.equal(c['minecraft:geometry'].culling, `tel_starstone:culling.hardlight_panel_${OPP[facing]}`);
    layers.add(c['minecraft:geometry'].culling_layer);
    assert.equal(c['minecraft:light_emission'], on ? 6 : 0);
    assert.deepEqual(Object.keys(c['minecraft:material_instances']).sort(), ['*', 'edge_h', 'edge_v']);
    for (const m of Object.values(c['minecraft:material_instances'])) {
        assert.equal(m.render_method, 'blend');
        assert.equal(m.face_dimming, false);
        assert.equal(m.ambient_occlusion, 0);
    }
    const [rule] = c['minecraft:liquid_detection'].detection_rules;
    assert.equal(c['minecraft:liquid_detection'].detection_rules.length, 1);
    assert.equal(rule.liquid_type, 'water');
    assert.equal(rule.can_contain_liquid, true);
    if (on) {
        assert.deepEqual([...rule.stops_liquid_flowing_from_direction].sort(), [...FACINGS].sort(), 'on stops flow from all six sides');
        assert.equal(rule.on_liquid_touches, 'blocking');
    } else {
        assert.deepEqual(rule.stops_liquid_flowing_from_direction, []);
        assert.equal(rule.on_liquid_touches, 'no_reaction');
    }
    // No custom component in a permutation: it would replace the base component list.
    assert.deepEqual(Object.keys(c).filter(k => !k.startsWith('minecraft:')), [], 'permutations carry no custom components');
}
assert.equal(seen.size, 12);
assert.equal(layers.size, 6, 'one culling layer per sheet side');

// Culling files: only same_culling_layer rules on the four edge faces.
for (const side of FACINGS) {
    const rules = read(`${rp}/block_culling/hardlight_panel_${side}.json`)['minecraft:block_culling_rules'].rules;
    const faces = rules.map(r => r.geometry_part.face).sort().join();
    const edges = FACINGS.filter(d => d !== side && d !== OPP[side]).sort().join();
    assert.equal(faces, edges, `culling ${side}: rules on the four edge faces`);
    assert.ok(rules.every(r => r.condition === 'same_culling_layer' && r.direction === r.geometry_part.face));
}

// Base components.
const base = block.components;
assert.equal(base['minecraft:support']?.shape, 'stair', 'no vanilla attachments on a thin sheet');
assert.deepEqual(base['minecraft:movable'], { movement_type: 'immovable' });
assert.equal(base['minecraft:light_dampening'], 0);
assert.deepEqual(base[ID], {}, 'the custom component sits in the base only');
assert.deepEqual(Object.keys(base).filter(k => !k.startsWith('minecraft:')), [ID]);
assert.deepEqual(base['minecraft:tags'], ['minecraft:is_pickaxe_item_destructible']);
assert.equal(base['minecraft:destructible_by_explosion'].explosion_resistance, 6);
assert.equal(base['minecraft:destructible_by_mining'].base_time_to_destroy, 5);
assert.equal(base['minecraft:flammable'], false);
assert.equal(base['minecraft:loot'], 'loot_tables/tel/starstone/blocks/hardlight_panel.json');

// Loot, recipe, item.
const loot = read(`${bp}/loot_tables/tel/starstone/blocks/hardlight_panel.json`);
assert.equal(loot.pools[0].entries[0].name, ID);
assert.deepEqual(loot.pools[0].entries[0].functions, [{ function: 'explosion_decay' }]);
const recipe = read(`${bp}/recipes/hardlight_panel.json`)['minecraft:recipe_shaped'];
assert.deepEqual(recipe.pattern, ['GGG', 'GSG', 'GGG']);
assert.deepEqual(recipe.key, { G: { item: 'minecraft:glass_pane' }, S: { item: 'tel_starstone:crystal' } });
assert.deepEqual(recipe.result, { item: ID, count: 8 });
assert.deepEqual(recipe.unlock, [{ item: 'tel_starstone:crystal' }]);
const item = read(`${bp}/items/hardlight_panel.json`)['minecraft:item'];
assert.equal(item.description.identifier, ID);
assert.equal(item.components['minecraft:block_placer'].block, ID);
assert.equal(item.components['minecraft:block_placer'].replace_block_item, true);
assert.equal(item.components['minecraft:display_name'].value, `tile.${ID}.name`);

// Sounds, sound definitions, block sound, atlases.
const defs = read(`${rp}/sounds/sound_definitions.json`).sound_definitions;
for (const kind of ['on', 'off']) {
    const entry = defs[`tel_starstone.hardlight_panel.${kind}`];
    assert.equal(entry.category, 'block');
    assert.equal(entry.sounds[0].volume, 0.6);
    assert.ok(fs.existsSync(`${rp}/${entry.sounds[0].name}.ogg`), `${kind} sound file exists`);
}
assert.equal(read(`${rp}/blocks.json`)[ID].sound, 'stone');
const terrain = read(`${rp}/textures/terrain_texture.json`).texture_data;
for (const name of ['on', 'off', 'edge_on_h', 'edge_on_v', 'edge_off_h', 'edge_off_v']) {
    const entry = terrain[`tel_starstone:hardlight_${name}`];
    assert.ok(entry, `terrain key ${name}`);
    for (const ext of ['.png', '_mers.tga', '.texture_set.json']) assert.ok(fs.existsSync(`${rp}/${entry.textures}${ext}`), `${entry.textures}${ext}`);
}
for (const m of Object.values(block.permutations[0].components['minecraft:material_instances'])) assert.ok(terrain[m.texture], m.texture);
const icon = read(`${rp}/textures/item_texture.json`).texture_data['tel_starstone:hardlight_panel'];
assert.ok(fs.existsSync(`${rp}/${icon.textures}.png`));
assert.equal(item.components['minecraft:icon'], 'tel_starstone:hardlight_panel');
console.log('hardlight panel pack: ok');
