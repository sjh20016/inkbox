import assert from 'node:assert/strict';
import {emptyProfile} from '../src/inkbox/wanxiang/profile.js';
import {CATALOG} from '../src/inkbox/wanxiang/catalog.js';
import {readEffects,readHpEffect,observeEffects,measureEffects} from '../src/inkbox/wanxiang/effects.js';
import {observeConditions} from '../src/inkbox/wanxiang/conditions.js';
import {maxHpFor} from '../src/inkbox/sim/cultivation.js';
import {bodyHpMultiplier} from '../src/inkbox/wanxiang/bloodPhysique.js';
import {enableWorkMetrics,workMetricsSnapshot} from '../src/inkbox/sim/workMetrics.js';

const actor={id:1,sp:'human',hp:100,maxHp:100,level:0,x:0,y:0,techniques:[],wanxiang:emptyProfile()};
const peer={id:2,sp:'human',hp:29,maxHp:100,level:10,x:6,y:0};
const world={plane:'mortal',day:10,entities:[actor,peer]};
let comparisons=0;
function check(context={world}) {
  const expected=readEffects(actor,context,'hp-limit').hp;
  assert.equal(readHpEffect(actor,context),expected,JSON.stringify({day:context.day??world.day,profile:actor.wanxiang}));
  assert.equal(maxHpFor(actor,context.day??world.day,world),Math.round(100*(1+actor.level*.55)*expected*bodyHpMultiplier(actor)));
  comparisons++;
}
assert.equal(readHpEffect(null),1);
const noProfile={...actor};delete noProfile.wanxiang;
assert.equal(readHpEffect(noProfile,{world}),readEffects(noProfile,{world}).hp);
for(const row of Object.values(CATALOG).flat()) {
  actor.wanxiang=emptyProfile();
  actor.wanxiang.hexagram={id:row.id};
  for(const day of [9,10,11])for(const bone of [0,50,100]) {
    actor.wanxiang.attributes.bone=bone;
    actor.wanxiang.hexagram.expiresDay=10;
    check({world,day,target:peer});
    actor.wanxiang.hexagram.dormant=true;check({world,day,target:peer});
    actor.wanxiang.hexagram.dormant=false;
  }
}
actor.wanxiang=emptyProfile();
actor.wanxiang.traits=['tempered_bones','wounded_insight','seal_vow','sword_blight','meridian_damage','site_wound'].map(id=>({id,anchorX:0,anchorY:0,dormant:true,expiresDay:10}));
for(const day of [9,10,11])for(const x of [5.999,6,6.001]) {
  actor.x=x;check({world,day});
  actor.wanxiang.attributes.bone=100;actor.wanxiang.permanent.bone=-100;check({world,day});
}
actor.wanxiang=emptyProfile();actor.x=0;
actor.wanxiang.physique={id:'dao_embryo'};
actor.wanxiang.bloodlines=[{id:'true_dragon',grade:9,purity:100},{id:'true_dragon',grade:1,purity:0,latent:true}];
actor.wanxiang.bonds=[{id:'shared_insight',targetKey:'mortal:2',expiresDay:20}];
actor.relations=new Map([[2,{type:'mentor'}]]);
check();peer.x=9;check();actor.wanxiang.physique.id='wood';check();
actor.wanxiang.traits=Array.from({length:24},()=>({id:'tempered_bones'}));check();
let notifications=0;
observeEffects((e,c,source,effects)=>{assert.equal(source,'hp-limit');assert.equal(typeof effects.travel,'number');notifications++;});
readHpEffect(actor,{world});observeEffects();assert.equal(notifications,1);
const metrics=measureEffects();readHpEffect(actor,{world});measureEffects(false);assert.equal(metrics.calls,1);
actor.wanxiang.physique.id='lunar';
const observedConditions=[];
observeConditions((entity,context,values)=>observedConditions.push({needed:[...context.needed],values}));
try {
  assert.equal(readHpEffect(actor,{world}),readEffects(actor,{world},'hp-limit').hp);
  assert.equal(observedConditions.length,2);
  assert.deepEqual(observedConditions[0],observedConditions[1]);
} finally {observeConditions();}
enableWorkMetrics(world,true,{timing:false});readHpEffect(actor,{world});
const counts=workMetricsSnapshot(world);enableWorkMetrics(world,false);
assert.equal(counts['effects.source.hp-limit'],1);
assert.equal(counts['experience.shared.calls'],undefined,'HP does not need shared cultivation lookup');
console.log(JSON.stringify({pass:true,comparisons,counts}));
