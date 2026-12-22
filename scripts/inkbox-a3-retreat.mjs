import assert from 'node:assert/strict';
import {emptyProfile} from '../src/inkbox/wanxiang/profile.js';
import {CATALOG} from '../src/inkbox/wanxiang/catalog.js';
import {readEffects,readRetreatEffects,readTravelEffect,observeEffects,measureEffects} from '../src/inkbox/wanxiang/effects.js';
import {observeConditions} from '../src/inkbox/wanxiang/conditions.js';
import {enableWorkMetrics,workMetricsSnapshot} from '../src/inkbox/sim/workMetrics.js';

const actor={id:1,sp:'human',hp:29,maxHp:100,level:0,x:0,y:0,techniques:[],wanxiang:emptyProfile()};
const target={id:2,hp:29,maxHp:100,level:10,x:6,y:0};
const world={plane:'mortal',day:10,entities:[actor,target]};
let comparisons=0;
function check(context={world,target}) {
  const {retreat,escape}=readEffects(actor,context,'retreat');
  assert.deepEqual(readRetreatEffects(actor,context),{retreat,escape},JSON.stringify({day:context.day??world.day,profile:actor.wanxiang,target:context.target}));
  comparisons++;
}
assert.deepEqual(readRetreatEffects(null),{retreat:0,escape:0});
const legacy={...actor};delete legacy.wanxiang;
assert.deepEqual(readRetreatEffects(legacy,{world}),{retreat:0,escape:0});
for(const row of Object.values(CATALOG).flat()) {
  actor.wanxiang=emptyProfile();
  actor.wanxiang.hexagram={id:row.id};
  assert.equal(readTravelEffect(actor,world),readEffects(actor,{world,day:world.day},'movement').travel,row.id);
  for(const day of [9,10,11])for(const hp of [29,30,80,81]) {
    actor.hp=hp;actor.wanxiang.hexagram.expiresDay=10;
    check({world,day,target});check({world,day,target:null});
    actor.wanxiang.hexagram.dormant=true;check({world,day,target});
    actor.wanxiang.hexagram.dormant=false;
  }
}
actor.wanxiang=emptyProfile();
actor.wanxiang.traits=[{id:'risk_fear',dormant:true,expiresDay:10}];
for(const day of [9,10,11])check({world,day,target});
actor.wanxiang.traits[0].expiresDay=null;
actor.wanxiang.traits[0].untilDay=1;check();
actor.wanxiang.hexagram={id:'hex_36'};
for(const changed of [null,{...target,hp:0},{...target,hp:31},{...target,level:0}])check({world,target:changed});
actor.wanxiang.bonds=[{id:'shared_insight',targetKey:'mortal:2',expiresDay:20}];
actor.relations=new Map([[2,{type:'mentor'}]]);check();
actor.wanxiang.bloodlines=[{id:'true_dragon',grade:9,purity:100}];check();
let movementCalls=0;
observeEffects((e,c,source)=>{assert.equal(source,'movement');movementCalls++;});
try { assert.equal(readTravelEffect(actor,world),1); } finally { observeEffects(); }
assert.equal(movementCalls,1);
let notifications=0;
observeEffects((e,c,source,effects)=>{assert.equal(source,'retreat');assert.equal(typeof effects.travel,'number');notifications++;});
readRetreatEffects(actor,{world,target});observeEffects();assert.equal(notifications,1);
const metrics=measureEffects();readRetreatEffects(actor,{world,target});measureEffects(false);assert.equal(metrics.calls,1);
actor.wanxiang.physique={id:'lunar'};
const observedConditions=[];
observeConditions((entity,context,values)=>observedConditions.push({needed:[...context.needed],values}));
try {
  check();
  assert.equal(observedConditions.length,2);
  assert.deepEqual(observedConditions[0],observedConditions[1]);
} finally {observeConditions();}
enableWorkMetrics(world,true,{timing:false});readRetreatEffects(actor,{world,target});
const counts=workMetricsSnapshot(world);enableWorkMetrics(world,false);
assert.equal(counts['effects.source.retreat'],1);
assert.equal(counts['effects.alloc.result'],1);
assert.equal(counts['effects.alloc.entryArrays'],3);
assert.equal(counts['experience.shared.calls'],undefined,'Retreat does not read shared cultivation');
console.log(JSON.stringify({pass:true,comparisons,counts}));
