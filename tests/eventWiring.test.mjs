import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mc, fixture, drain, intervals, player } from './runtimeFixture.mjs';
let currentTick=0;
const scheduledIntervals=new Map(); let intervalSerial=0;
globalThis.__mcRunInterval=(callback,period)=>{
    intervals.push(callback);
    const id=++intervalSerial;
    scheduledIntervals.set(id,{callback,period,next:currentTick+period});
    return id;
};
globalThis.__mcClearRun=id=>scheduledIntervals.delete(id);
const definitions = new Map();
mc.system.beforeEvents = { startup:{ subscribe(cb) { cb({ blockComponentRegistry:{ registerCustomComponent(id,definition) {
    assert.ok(!definitions.has(id),`duplicate registration ${id}`); definitions.set(id,definition);
} } }); } } };
let commandHandler;
mc.system.afterEvents.scriptEventReceive.subscribe = cb => { commandHandler = cb; };
const props = new Map();
mc.world.getDynamicProperty = key => props.get(key);
mc.world.setDynamicProperty = (key,value) => props.set(key,value);
mc.world.getDynamicPropertyIds = () => [...props.keys()];
await import('../starstone_bp/scripts/main.js');
assert.equal(typeof commandHandler,'function','main must register diagnostics');
assert.ok(intervals.length,'main must schedule pending work');
assert.ok((await import('../starstone_bp/scripts/networkEvents.js')).panelFeedsConfigured(), 'main wires panel groups to their feeders (a generator switch reaches a wall)');
{
    const click = { block: { typeId: 'starstone:hardlight_panel' }, itemStack: { typeId: 'minecraft:stone_button' }, cancel: false };
    for (const cb of globalThis.__mcWorldBeforeSubscribers?.playerInteractWithBlock || []) cb(click);
    assert.equal(click.cancel, true, 'main refuses a button placed against a panel');
}
const bp = 'starstone_bp';
for (const file of fs.readdirSync(`${bp}/blocks`).filter(f => f.endsWith('.json'))) {
    const node = JSON.parse(fs.readFileSync(`${bp}/blocks/${file}`,'utf8'))['minecraft:block'];
    for (const group of [node.components, ...(node.permutations || []).map(p => p.components)]) {
        for (const id of Object.keys(group || {}).filter(id => !id.startsWith('minecraft:'))) assert.ok(definitions.has(id),`${file}: ${id} must register through main startup`);
    }
}
assert.ok((await import('../starstone_bp/scripts/networkEvents.js')).deviceSwitchConfigured(), 'main wires the power writer to the Hologram Pedestal (power on and off shows and hides the hologram)');
for (const id of ['conduit','generator','bridge','surface','input_surface','inner_corner','cable','hardlight_panel','hologram_pedestal']) assert.equal(typeof definitions.get(`starstone:${id}`).onPlace,'function',`${id} discovers its own placement`);
const runtime = (await import('../starstone_bp/scripts/networkRuntime.js')).default;
const { createPlacementIndex } = await import('../starstone_bp/scripts/persistence.js');
const saved = () => createPlacementIndex(mc.world).positionsInChunk('minecraft:overworld',0,0);
function fire(name,event) { for (const cb of globalThis.__mcWorldSubscribers[name] || []) cb(event); }
async function tick() {
    await drain(); currentTick++;
    for (const task of scheduledIntervals.values()) if (task.next<=currentTick) {
        task.next=currentTick+task.period; task.callback();
    }
    await drain();
}
function liveFixture() {
    const f=fixture();
    // Controllers resolve dimensions by id during deferred index validation.
    // Each scenario replaces the fake overworld, so the world lookup must point
    // at this scenario, rather than a previous discovery's cached dimension.
    globalThis.__mcDimensions=new Map([[f.dim.id,f.dim]]);
    return f;
}
for (const last of ['generator','lamp','cable']) {
    runtime.clearNetworks();
    const f = liveFixture();
    const gen = f.put('starstone:generator',0,0,0);
    const cable = f.put('starstone:cable',1,0,0);
    const lamp = f.put('starstone:lamp',2,0,0);
    f.put('minecraft:stone',1,-1,0); f.put('minecraft:stone',2,-1,0);
    if (last === 'cable') definitions.get('starstone:cable').onPlace({block:cable});
    else definitions.get(last === 'generator' ? 'starstone:generator' : 'starstone:surface').onPlace({block:last === 'generator' ? gen : lamp});
    await tick();
    assert.equal(lamp.permutation.getState('starstone:powered'),true,`${last}-last event must power lamp`);
    const placed = last === 'generator' ? gen : last === 'lamp' ? lamp : cable;
    assert.ok(saved().some(p => p.x === placed.location.x && p.y === 0 && p.z === 0),'placement hook persists position');
    const owner = runtime.networkIdOf('minecraft:overworld|0|0|0#main');
    definitions.get('starstone:generator').onPlayerInteract({block:gen}); await tick();
    assert.equal(lamp.permutation.getState('starstone:powered'),false);
    assert.equal(runtime.networkIdOf('minecraft:overworld|0|0|0#main'),owner,'toggle must preserve topology');
    definitions.get('starstone:generator').onPlayerInteract({block:gen}); await tick();
    const support = f.dim.getBlock({x:1,y:-1,z:0});
    f.store.delete('1,-1,0');
    fire('playerBreakBlock',{block:f.dim.getBlock(support.location),dimension:f.dim,brokenBlockPermutation:support.permutation});
    await tick();
    assert.equal(f.dim.getBlock(cable.location).typeId,'minecraft:air');
    assert.ok(!saved().some(p => p.x === 1 && p.y === 0 && p.z === 0),'support drop removes placement hint');
    assert.equal(lamp.permutation.getState('starstone:powered'),false,'support event must split network');
}
const f = liveFixture();
const user = player(f.dim);
commandHandler({id:'starstone:debug',sourceEntity:user,message:'on'});
assert.equal(props.get('starstone:diagnostics:debug'),'on');
commandHandler({id:'starstone:rebuild_nearby',sourceEntity:user,message:''});
await drain();
assert.ok(user.messages.some(message => message.includes('Rebuild complete')),'main command must actually dispatch rebuild');
runtime.clearNetworks();
const source = f.put('starstone:generator',0,0,0);
const lamp = f.put('starstone:lamp',1,0,0);
assert.ok(globalThis.__mcWorldSubscribers.playerSpawn?.length,'main must register recovery');
fire('playerSpawn',{player:user,initialSpawn:true});
await drain();
assert.equal(lamp.permutation.getState('starstone:powered'),true,'main initial-spawn hook restores power');
runtime.clearNetworks();
f.store.delete('0,0,0');
fire('playerBreakBlock',{block:f.dim.getBlock(source.location),dimension:f.dim,brokenBlockPermutation:source.permutation});
await drain();
assert.ok(!saved().some(p => p.x === 0 && p.y === 0 && p.z === 0),'break removes saved hint even without a runtime owner');

// Generator collection accepts hand and other tools. Its ordinary native break
// must still invoke placement-index/topology/support removal hooks.
runtime.clearNetworks();
const harvestWorld = liveFixture();
const harvestSource = harvestWorld.put('starstone:generator',0,0,0);
const harvestLamp = harvestWorld.put('starstone:lamp',1,0,0);
harvestWorld.put('minecraft:stone',1,-1,0);
definitions.get('starstone:generator').onPlace({block:harvestSource}); await tick();
assert.equal(harvestLamp.permutation.getState('starstone:powered'),true);
assert.ok(saved().some(p => p.x === 0 && p.y === 0 && p.z === 0));
const nativeBreak = { block:harvestSource, itemStack:undefined, cancel:false,
    player:{isValid:true,selectedSlotIndex:0,getGameMode:()=> 'Survival'} };
for (const cb of globalThis.__mcWorldBeforeSubscribers.playerBreakBlock) cb(nativeBreak);
assert.equal(nativeBreak.cancel,false,'hand collection must keep the native break route');
await drain();
assert.equal(harvestWorld.dim.getBlock(harvestSource.location).typeId,'starstone:generator','no deferred removal before native break');
assert.equal(harvestLamp.permutation.getState('starstone:powered'),true);
harvestWorld.store.delete('0,0,0');
fire('playerBreakBlock',{block:harvestWorld.dim.getBlock(harvestSource.location),dimension:harvestWorld.dim,
    brokenBlockPermutation:harvestSource.permutation,player:nativeBreak.player});
await tick();
assert.equal(harvestWorld.dim.getBlock(harvestSource.location).typeId,'minecraft:air');
assert.equal(harvestLamp.permutation.getState('starstone:powered'),false,'native hand break must split powered network');
assert.ok(!saved().some(p => p.x === 0 && p.y === 0 && p.z === 0),'native hand break must delete saved hint');
// The real entry point must connect eligible native ore breaks to XP placement.
mc.world.gameRules={doTileDrops:true};
const ore=harvestWorld.put('starstone:ore',5,0,0);
const xpPlacements=harvestWorld.dim.xp;
const orePermutation=ore.permutation;
harvestWorld.store.delete('5,0,0');
fire('playerBreakBlock',{block:harvestWorld.dim.getBlock(ore.location),dimension:harvestWorld.dim,
    brokenBlockPermutation:orePermutation,player:nativeBreak.player,
    itemStackBeforeBreak:{typeId:'minecraft:iron_pickaxe',getComponent:()=>undefined}});
assert.ok(xpPlacements.length>=1&&xpPlacements.length<=3,'main registers exactly one ore XP owner');
assert.deepEqual(xpPlacements[0].location,{x:5.5,y:0.5,z:0.5});
assert.ok(xpPlacements.reduce((n,p)=>n+p.amount,0)>=1&&xpPlacements.reduce((n,p)=>n+p.amount,0)<=5);
const input=harvestWorld.put('starstone:redstone_input',10,0,0);input.redstonePower=0;
const output=harvestWorld.put('starstone:redstone_output',11,0,0);
harvestWorld.put('minecraft:stone',10,-1,0);harvestWorld.put('minecraft:stone',11,-1,0);
definitions.get('starstone:input_surface').onPlace({block:input});await tick();
const nativeInput=definitions.get('starstone:input_surface').onRedstoneUpdate;
assert.equal(typeof nativeInput,'function','input registration includes stable native hook');
for(const id of ['cable','bridge','surface'])assert.equal(definitions.get(`starstone:${id}`).onRedstoneUpdate,undefined,`${id} has no consumer, so no native hook`);
input.redstonePower=15;nativeInput({block:input,powerLevel:15,previousPowerLevel:0});await tick();
assert.equal(output.permutation.getState('starstone:powered'),true,'native hook powers discovered output');
input.redstonePower=0;nativeInput({block:input,powerLevel:0,previousPowerLevel:15});await tick();
assert.equal(output.permutation.getState('starstone:powered'),false,'native zero reaches output');
console.log('event wiring: real startup, placement, toggles, support, commands, ore XP and native input on/off passed');
// Support survival is the engine's neighbour change (26.70): the support component hears neighbours only and main wires
// one piston subscription, the index repair of moved cubes (pistonRepair.js).
{
    const support = definitions.get('starstone:piston_support');
    assert.equal(typeof support.onNeighborChanged, 'function');
    for (const hook of ['onPlace', 'onRandomTick', 'onTick', 'onPlayerBreak']) assert.equal(support[hook], undefined, hook);
    assert.equal((globalThis.__mcWorldSubscribers.pistonActivate || []).length, 1, 'one piston subscription: the cube index repair');
}
