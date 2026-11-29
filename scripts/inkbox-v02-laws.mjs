import assert from 'node:assert/strict';
import {World} from '../src/inkbox/world/World.js';
import {placeHeavenLaw,endHeavenLaw,stepHeavenLaws,heavenLawFactorAt,serializeHeavenLaws,restoreHeavenLaws} from '../src/inkbox/sim/heavenLaws.js';
import {cultivationRate} from '../src/inkbox/sim/cultivation.js';
import {foundSect,stepSects} from '../src/inkbox/sim/sects.js';
const w=new World(40,40,42);w.day=0;w.qi.fill(.5);
assert.equal(placeHeavenLaw(null,{}).reason,'wrong-plane');
const locked=new World(40,40,12);locked.mapProgress={stage:0};
assert.equal(placeHeavenLaw(locked,{type:'tide',x:0,y:0,radius:8,level:1,durationYears:10}).reason,'locked-region');
assert.equal(Object.hasOwn(locked,'heavenLaws'),false);
assert.equal(endHeavenLaw(locked,1).reason,'not-active');assert.equal(Object.hasOwn(locked,'heavenLaws'),false);
const e={id:1,x:20,y:20,hp:100,maxHp:100,exp:0,mind:80,pollution:0,fortune:50,level:3,techniques:[],bloodline:null};w.entities=[e];
const base=cultivationRate(w,e);
const a=placeHeavenLaw(w,{type:'tide',x:20,y:20,radius:6,level:2,durationYears:60});assert(a.ok);
assert.equal(heavenLawFactorAt(w,20,20),1.25);assert.equal(heavenLawFactorAt(w,30,30),1);
assert(cultivationRate(w,e)>base);
assert.equal(placeHeavenLaw(w,{type:'tide',x:20,y:20,radius:6,level:2,durationYears:60}).reason,'duplicate-law');
const b=placeHeavenLaw(w,{type:'wane',x:20,y:20,radius:6,level:1,durationYears:10});assert(b.ok);
assert(Math.abs(heavenLawFactorAt(w,20,20)-1.1)<1e-6);
const saved=serializeHeavenLaws(w),other=new World(40,40,43);restoreHeavenLaws(other,saved);
assert(Math.abs(heavenLawFactorAt(other,20,20)-1.1)<1e-6);
for(const bad of [
  {...saved,revision:-1},
  {...saved,entries:saved.entries.map((l,i)=>i?{...l,observations:[{...l.observations[0],people:-1}]}:l)},
  {...saved,entries:saved.entries.map((l,i)=>i?{...l,endedDay:1}:l)},
])assert.throws(()=>restoreHeavenLaws(new World(40,40,1),bad),/invalid-heaven-laws/);
assert(endHeavenLaw(w,b.law.id).ok);assert.equal(heavenLawFactorAt(w,20,20),1.25);
w.day=3600;stepHeavenLaws(w);assert(a.law.observations.some(o=>o.label==='10y'));
w.day=10800;stepHeavenLaws(w);assert(a.law.observations.some(o=>o.label==='30y'));
w.day=a.law.endDay;stepHeavenLaws(w);assert.equal(a.law.status,'expired');assert.equal(heavenLawFactorAt(w,20,20),1);
const empty=new World(40,40,44);restoreHeavenLaws(empty,null);assert.equal(heavenLawFactorAt(empty,20,20),1);
assert.equal(Object.hasOwn(empty,'heavenLaws'),false);
for(let i=0;i<8;i++)assert(placeHeavenLaw(empty,{type:'tide',x:i,y:0,radius:1,level:1,durationYears:10}).ok);
assert.equal(placeHeavenLaw(empty,{type:'wane',x:20,y:20,radius:1,level:1,durationYears:10}).reason,'active-limit');
function sectIncome(withLaw) {
  const world=new World(40,40,87);world.day=30;world.entities=[];
  const sect=foundSect(world,20,20,null,()=>.5,{fixture:true});
  const ley=world.addLeyline({x:20,y:20,strength:1});sect.leylines=[ley.id];
  if(withLaw)placeHeavenLaw(world,{type:'tide',x:20,y:20,radius:3,level:2,durationYears:10});
  const before=sect.resources.spiritStone;stepSects(world,{},1,()=>.5);
  return sect.resources.spiritStone-before;
}
assert(sectIncome(true)>sectIncome(false));
console.log('V0.2 laws: bounded placement, overlap, cultivation, restoration, milestones, expiry, lift and limit passed');
