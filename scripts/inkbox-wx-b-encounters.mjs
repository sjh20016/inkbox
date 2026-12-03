import assert from 'node:assert/strict';
import {stepEncounters,stepEncounterTravel,finishEncounter} from '../src/inkbox/wanxiang/encounters.js';
import {recordLegendHealing,stepLegendConsequences} from '../src/inkbox/wanxiang/legend.js';
import {initializeProfile} from '../src/inkbox/wanxiang/profile.js';
import {World} from '../src/inkbox/world/World.js';
import {serializeWorld,deserializeWorld} from '../src/inkbox/io/save.js';
import {invalidateTransitGeography,transitGeographyStats,transitGeographyVersion} from '../src/inkbox/world/transitGeography.js';
const entity=()=>({id:1,sp:'cultivator',hp:100,maxHp:100,level:5,x:5,y:5,techniques:[]});
const scene=()=>{const w=new World(20,20,812);w.type.fill(5);w.height.fill(.5);w.day=30;
 w.sites=[{id:1,kind:'cave',x:5,y:5,inheritanceManual:'卷'}];w.entities=[entity()];w.wanxiang={enabled:true};return w;};
for(const cause of ['death','timeout','withdrawal','removed','arrived','claimed']) {
 const w=scene();stepEncounters(w);const s=w.wanxiang.encounters[0];assert(s);
 if(cause==='death')w.entities[0].hp=0;
 if(cause==='timeout')w.day=s.untilDay;
 if(cause==='withdrawal')w.entities[0].hp=20;
 if(cause==='removed')w.sites=[];
 if(cause==='claimed')w.sites[0].inheritanceExhausted=true;
 if(cause==='withdrawal'||cause==='arrived')stepEncounterTravel(w,{moveTowards(){}},w.entities[0],1,()=>({ok:true}));
 else stepEncounters(w);
 assert.notEqual(s.stage,'open',cause);
 if(w.sites.length)assert.equal(w.sites[0].encounterMode,false,cause);
}
{
 const w=scene();stepEncounters(w);const first=w.wanxiang.encounters[0];finishEncounter(w,first,'withdrawn');
 const resumed=Object.assign(scene(),structuredClone({day:w.day,sites:w.sites,entities:w.entities,wanxiang:w.wanxiang}));resumed.day+=30;stepEncounters(resumed);assert.equal(resumed.wanxiang.encounters.filter(s=>s.stage==='open').length,0);
 resumed.day+=180;stepEncounters(resumed);assert.equal(resumed.wanxiang.encounters.filter(s=>s.stage==='open').length,1);assert.notEqual(resumed.wanxiang.encounters.at(-1).id,first.id);
 resumed.sites[0].inheritanceExhausted=true;stepEncounters(resumed);resumed.day+=360;stepEncounters(resumed);assert.equal(resumed.wanxiang.encounters.filter(s=>s.stage==='open').length,0);
}
{
 const w=scene();w.sites[0].encounterMode=true;w.entities=[];stepEncounters(w);assert.equal(w.sites[0].encounterMode,false,'orphaned save flag released');
}
{
 const original=scene();
 original.sites[0].x=14;original.sites[0].y=13;
 stepEncounters(original);
 const participant=w=>w.wanxiang.encounters[0].participants[0];
 const advance=w=>stepEncounterTravel(w,{moveTowards(){}},w.entities[0],.1);
 assert(advance(original));
 assert(participant(original).corners.length>=2);
 participant(original).corner=1;
 const encode=w=>JSON.stringify(serializeWorld(w,{}, {exactTerrain:true}));
 const persistedScene=text=>JSON.parse(text).wanxiang.world.encounters[0];
 const saved=encode(original);
 assert.equal(persistedScene(saved).participants[0].routePlannedDay,original.day);
 assert.equal(participant(original).routePlannedDay,undefined,'save does not mutate the active plan');
 const restored=deserializeWorld(JSON.parse(saved));
 assert.deepEqual(persistedScene(encode(restored)),persistedScene(saved),'resume preserves the same active route and original plan day');
 const routePoint=participant(restored).corners[1];
 for(const w of [original,restored]) {
  w.day=119;
  assert(advance(w));
  assert.deepEqual([w.entities[0].tx,w.entities[0].ty],[routePoint.x,routePoint.y]);
  assert.equal(participant(w).corner,1,'route is not prematurely replanned');
  w.day=120;
  assert(advance(w));
  assert.equal(participant(w).corner,0,'the original 90-day deadline still replans');
 }
 assert.deepEqual(persistedScene(encode(original)),persistedScene(encode(restored)),'expiry follows the same authority in both arms');
 const edited=deserializeWorld(JSON.parse(saved));
 assert.equal(transitGeographyStats(edited).builds,0,'no topology build needed during restoration');
 const epoch=transitGeographyVersion(edited);
 invalidateTransitGeography(edited);invalidateTransitGeography(edited);
 assert.equal(transitGeographyVersion(edited),epoch+1,'first edit invalidates a restored route before topology is built');
 assert.equal(persistedScene(encode(edited)).participants[0].routePlannedDay,undefined);
 assert(advance(edited));
 assert.equal(participant(edited).corner,0,'invalid route is replanned at the next travel decision');
 const legacy=JSON.parse(saved);
 delete legacy.wanxiang.world.encounters[0].participants[0].routePlannedDay;
 const migrated=deserializeWorld(legacy);
 assert(advance(migrated));
 assert.equal(participant(migrated).corner,0,'older archive still replans without the plan day');
 legacy.wanxiang.world.encounters[0].participants[0].routePlannedDay=31;
 assert.throws(()=>deserializeWorld(legacy),/invalid-encounter-plan/);
 console.log('WX-B exact encounter plan, ageing, terrain invalidation and legacy fallbacks passed');
}
{
 const w=scene(),e=w.entities[0],p=initializeProfile(e);w.artifacts=[];w.wanxiang.legend={siteId:1};e.x=20;e.y=20;
 p.states.push({id:'sword_blight',artifactId:3});
 assert.equal(recordLegendHealing(w,e,7,true),false);
 for(const day of [30,60,90]){w.day=day;assert(recordLegendHealing(w,e,8,true));stepLegendConsequences(w);}
 assert.equal(p.states.length,1);w.day=120;stepLegendConsequences(w);assert.equal(p.states.length,0);
}
console.log('WX-B encounter terminal/reopen, old-save orphan repair, unique resources and paid legend healing passed');
{
 const {World}=await import('../src/inkbox/world/World.js');
 const w=new World(20,20,812);w.sites.push({id:1,kind:'cave',x:5,y:5,visits:0,encounterRetryDay:180,phoenixFeatherCharges:1,godFragmentCharges:1});
 const r=deserializeWorld(serializeWorld(w));
 for(const key of ['encounterRetryDay','phoenixFeatherCharges','godFragmentCharges'])assert.equal(r.sites[0][key],w.sites[0][key]);
 console.log('WX-B cave cooldown and finite bloodline resources survive official serde');
}
