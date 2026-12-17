import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fixture,drain} from './runtimeFixture.mjs';
import {worldOffset} from '../starstone_bp/scripts/surfaceFrame.js';
import {FACE_LIST,ARM_NAMES} from '../starstone_bp/scripts/constants.js';
const {refreshAdapterVisuals,redstoneContactMask,adapterArms,withAdapterArms}=await import('../starstone_bp/scripts/redstoneAdapters.js');
const {applyPower}=await import('../starstone_bp/scripts/powerPropagation.js');

const geo=JSON.parse(readFileSync('starstone_rp/models/blocks/starstone_adapter.geo.json','utf8'))['minecraft:geometry'][0];
const bones=new Map(geo.bones.map(bone=>[bone.name,bone]));
assert.equal(bones.get('center').cubes.length,1,'center box has no permanent side tabs');
for(const kind of ['blue','red']) for(const [direction,origin,size] of [
  ['n',[-1,.02,-8.14],[2,.12,4.14]],['e',[-8.14,.02,-1],[4.14,.12,2]],
  ['s',[-1,.02,4],[2,.12,4.14]],['w',[4,.02,-1],[4.14,.12,2]]
]) {
  const arm=bones.get(`${kind}_${direction}`).cubes[0];
  assert.deepEqual(arm.origin,origin,`${kind}_${direction} aligns with cable centerline`);
  assert.deepEqual(arm.size,size,`${kind}_${direction} matches cable width, height and edge overlap`);
  for(const face of ['up','down']) {
    assert.deepEqual(arm.uv[face].uv,[0,4],`${kind} arms sample the 4-unit conductor strip, not the center emblem`);
    assert.deepEqual(arm.uv[face].uv_size,[4,2],`${kind} arm texels match its 4x2 face`);
  }
}
for(const id of ['redstone_input','redstone_output']) {
  const block=JSON.parse(readFileSync(`starstone_bp/blocks/${id}.json`,'utf8'))['minecraft:block'];
  const visibility=block.components['minecraft:geometry'].bone_visibility;
  // Blue arms follow the Starstone signal and red arms the redstone signal:
  // the input senses redstone in `powered`; the output emits it while powered.
  const blueState=id==='redstone_input'?'tel_starstone:star_powered':'tel_starstone:powered';
  for(const blue of [false,true]) for(const red of [false,true]) {
    if(id==='redstone_output' && blue!==red) continue;
    const states={[blueState]:blue,'tel_starstone:powered':red};
    let materials=block.components['minecraft:material_instances'], light=block.components['minecraft:light_emission'];
    for(const p of block.permutations) {
      const holds=[...p.condition.matchAll(/query\.block_state\('([a-z_:]+)'\) == (true|false|'[a-z]+')/g)]
        .every(([,name,value])=>name in states ? String(states[name])===value : true);
      if(holds && p.components['minecraft:material_instances']) {
        materials=p.components['minecraft:material_instances'];
        light=p.components['minecraft:light_emission'];
      }
    }
    assert.equal(materials.blue.texture,blue?'tel_starstone:cable_arm_on':'tel_starstone:cable_arm_off',`${id} blue=${blue} red=${red}`);
    assert.equal(materials.red.texture,red?'tel_starstone:redstone_arm_on':'tel_starstone:redstone_arm_off',`${id} blue=${blue} red=${red}`);
    assert.equal(light||0,blue?1:0,`${id} glows with the Starstone signal`);
  }
  // Per edge: no arm, blue or red (blue wins an edge that meets both); 81 looks.
  const states=block.description.states;
  assert.equal(Object.values(states).reduce((n,values)=>n*values.length,1)*6,id==='redstone_input'?1944:972,`${id} permutations`);
  const compiled=Object.fromEntries(Object.entries(visibility).map(([bone,expr])=>{
    if(expr===true) return [bone,()=>true];
    const js=expr.replace(/query\.block_state\('([a-z_:]+)'\)/g,(_,name)=>{
      assert.ok(name in states,`${bone} reads declared state ${name}`);
      return `s[${JSON.stringify(name)}]`;
    });
    return [bone,new Function('s',`return ${js};`)];
  }));
  const f0=fixture();
  for(let blue=0;blue<16;blue++) for(let red=0;red<16;red++) {
    const perm=withAdapterArms(f0.put(`tel_starstone:${id}`,0,0,0).permutation,blue,red);
    assert.deepEqual(adapterArms(perm),{blue,red:red&~blue},`${id} blue ${blue} red ${red} round trip`);
    const s=perm.getAllStates();
    for(let i=0;i<4;i++) {
      assert.equal(compiled[`blue_${'nesw'[i]}`](s),Boolean(blue&(1<<i)),`${id} blue ${blue} arm ${i}`);
      assert.equal(compiled[`red_${'nesw'[i]}`](s),Boolean(red&~blue&(1<<i)),`${id} red ${red} arm ${i}`);
    }
  }
  for(const face of FACE_LIST) for(const [i,arm] of ARM_NAMES.entries()) {
    const f=fixture();
    const adapter=f.put(`tel_starstone:${id}`,0,10,0,{'minecraft:block_face':face});
    const [dx,dy,dz]=worldOffset(face,arm);
    f.put('tel_starstone:cable',dx,10+dy,dz,{'minecraft:block_face':face});
    refreshAdapterVisuals(adapter);
    assert.equal(adapterArms(adapter.permutation).blue,1<<i,`${id} ${face} blue ${arm}`);
    assert.equal(adapterArms(adapter.permutation).red,0,'blue cable is not redstone');
    f.put('minecraft:redstone_wire',dx,10+dy,dz);
    refreshAdapterVisuals(adapter);
    assert.equal(adapterArms(adapter.permutation).blue,0,'redstone wire is not blue contact');
    assert.equal(redstoneContactMask(adapter),1<<i,`${id} ${face} red ${arm}`);
    assert.equal(adapterArms(adapter.permutation).red,1<<i);
    f.store.delete(`${dx},${10+dy},${dz}`);
    refreshAdapterVisuals(adapter);
    assert.equal(adapterArms(adapter.permutation).red,0,'broken redstone retracts arm');
  }
}
const poweredFixture=fixture();
const input=poweredFixture.put('tel_starstone:redstone_input',0,10,0);
const network={nodes:new Set([`${poweredFixture.dim.id}|0|10|0#main`]),powered:true};
applyPower(network,poweredFixture.dim); await drain();
assert.equal(input.permutation.getState('tel_starstone:powered'),false,'Starstone signal cannot overwrite redstone sensing');
assert.equal(input.permutation.getState('tel_starstone:star_powered'),true,'passing Starstone signal lights input adapter arms');
network.powered=false; applyPower(network,poweredFixture.dim); await drain();
assert.equal(input.permutation.getState('tel_starstone:star_powered'),false,'blue arms darken when Starstone signal leaves');
const longFixture=fixture();
const longInput=longFixture.put('tel_starstone:redstone_input',0,10,0,{'tel_starstone:powered':true});
const longNodes=new Set([`${longFixture.dim.id}|0|10|0#main`]);
for(let x=1;x<=33;x++) {
  longFixture.put('tel_starstone:cable',x,10,0);
  longNodes.add(`${longFixture.dim.id}|${x}|10|0#main`);
}
const longNetwork={nodes:longNodes,powered:true};
applyPower(longNetwork,longFixture.dim);
longNetwork.powered=false;
applyPower(longNetwork,longFixture.dim);
await drain();
assert.equal(longInput.permutation.getState('tel_starstone:powered'),true,'large-network visual writes preserve redstone source flag');
assert.equal(longInput.permutation.getState('tel_starstone:star_powered'),false,'newer large-network off result wins');
longNetwork.powered=true; applyPower(longNetwork,longFixture.dim); await drain();
assert.equal(longInput.permutation.getState('tel_starstone:star_powered'),true,'large-network planner powers blue arms');
console.log('adapter visuals: independent blue/red tangent contacts on all six faces passed');
