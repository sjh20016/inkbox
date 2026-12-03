import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { WORLD_PRESETS } from '../src/inkbox/core/config.js';
import { rngStream } from '../src/inkbox/core/noise.js';
import { Life } from '../src/inkbox/sim/life.js';
import { UpperLife } from '../src/inkbox/sim/upperLife.js';
import { advanceWorld, createAdvanceState } from '../src/inkbox/sim/advance.js';
import { captureRuntimeState } from '../src/inkbox/sim/runtimeState.js';
import { serializeWorld } from '../src/inkbox/io/save.js';
import { placeHeavenLaw, heavenLawFactorAt } from '../src/inkbox/sim/heavenLaws.js';
import { enableWanxiang } from '../src/inkbox/wanxiang/runtime.js';
import { initializePlayableScenario } from '../src/inkbox/world/playableScenarios.js';
import { generateUpperWorld } from '../src/inkbox/world/worldgenUpper.js';
import { generateNetherWorld } from '../src/inkbox/world/worldgenNether.js';
import { createSandboxWorld } from '../src/inkbox/ui/worldCreation.js';
const out = path.resolve(process.env.INKBOX_V021_TRIAL_OUT || 'reports/local/v021/world-trial');
fs.mkdirSync(out,{recursive:true});
const seeds = [123456, 20260914, 42];
const dt = 30;
const report = { schema:1, started:new Date().toISOString(), node:process.version, dt, mode:'headless equal-work natural simulation', scenario:'two-sects', pass:false, runs:[] };
const write = () => fs.writeFileSync(path.join(out,'trial.json'),JSON.stringify(report,null,2));
function create(seed) {
  const preset=WORLD_PRESETS.small;
  const world=createSandboxWorld(preset,seed,{progressive:false});
  world.upper=generateUpperWorld({preset,seed});
  world.nether=generateNetherWorld({preset,seed}); world.nether.souls=world.souls;
  const run={world,life:new Life(world,rngStream(world.seed^0xa5a5a5a5)),upperLife:new UpperLife(world.upper),advanceState:createAdvanceState(),playerRng:rngStream(12345)};
  enableWanxiang(world,{fresh:true,experimental:false});
  initializePlayableScenario(world,run.life,'two-sects');
  run.evidence={choices:[],pressure:[],arrivals:[]}; run.seen=new Set(); run.targets=new Map();
  return run;
}
const hash = run => createHash('sha256').update(JSON.stringify(serializeWorld(run.world,{}, {runtime:captureRuntimeState(run)}))).digest('hex');
function collect(run) {
  const w=run.world;
  for(const e of w.entities) {
    for(const event of e.log||[]) if(event.kind==='environment-choice') {
      const key=`e:${e.id}:${event.day}:${event.text}`;
      if(!run.seen.has(key)){run.seen.add(key);run.evidence.choices.push({entityId:e.id,...event});}
    }
    const target=run.targets.get(e.id);
    if(target && Math.hypot(e.x-target.x,e.y-target.y)<1) {
      run.evidence.arrivals.push({entityId:e.id,day:w.day,x:e.x,y:e.y,target}); run.targets.delete(e.id);
    }
    if(Number.isFinite(e.tx)&&Number.isFinite(e.ty)&&Math.hypot(e.x-e.tx,e.y-e.ty)>1)
      run.targets.set(e.id,{x:e.tx,y:e.ty});
  }
  for(const v of w.villages) for(const event of v.history||[]) if(event.type==='maintenance-pressure') {
    const key=`v:${v.id}:${event.day}:${event.text}`;
    if(!run.seen.has(key)){run.seen.add(key);run.evidence.pressure.push({villageId:v.id,...event});}
  }
}
function facts(run,place) {
  const w=run.world, inside=e=>Math.hypot(e.x-place.x,e.y-place.y)<=place.radius;
  const people=w.entities.filter(e=>e.hp>0), region=people.filter(inside);
  const levels={}; for(const e of people) levels[e.level]=(levels[e.level]||0)+1;
  return structuredClone({day:w.day,population:people.length,regionalPopulation:region.length,levels,
    regionalExpStock:region.reduce((s,e)=>s+(e.exp||0),0),
    spiritStoneStock:w.factions.reduce((s,f)=>s+(f.resources?.spiritStone||0),0),
    sects:w.factions.map(f=>({id:f.id,pop:f.pop,stones:f.resources?.spiritStone,leylines:f.leylines,economy:f.economy})),
    villages:w.villages.length,upper:w.upper.entities.length,nether:w.nether.entities.length,
    siteVisits:w.sites.reduce((s,site)=>s+(site.visits||0),0),
    environmentChoices:run.evidence.choices.length,maintenancePressure:run.evidence.pressure.length,
    sampledTargetArrivals:run.evidence.arrivals.length,
    factorAtCenter:heavenLawFactorAt(w,place.x,place.y),law:w.heavenLaws?.entries[0]||null});
}
try {
 for(let index=0;index<seeds.length;index++) {
  const seed=seeds[index], years=index===0?100:30;
  const runs={A:create(seed),B:create(seed),C:create(seed)};
  const hashes=Object.fromEntries(Object.entries(runs).map(([key,run])=>[key,hash(run)]));
  assert.equal(hashes.A,hashes.B);assert.equal(hashes.A,hashes.C);
  const firstLine=runs.A.world.leylines.find(l=>Number.isInteger(l.x)&&Number.isInteger(l.y));
  const place={x:firstLine?.x??100,y:firstLine?.y??64,radius:14,level:2,durationYears:30};
  const record={seed,years,initialHashes:hashes,place,samples:[]};report.runs.push(record);
  record.samples.push({year:0,groups:Object.fromEntries(Object.entries(runs).map(([key,run])=>[key,facts(run,place)]))});
  for(const [key,type] of [['B','tide'],['C','wane']]) assert(placeHeavenLaw(runs[key].world,{...place,type}).ok);
  for(let year=1;year<=years;year++) {
   for(let day=0;day<360;day+=dt) for(const run of Object.values(runs)) {
     advanceWorld(run.world,dt,{life:run.life,upperLife:run.upperLife,state:run.advanceState,riftActive:false});collect(run);
   }
   if([1,10,30,60,100].includes(year)) {
    record.samples.push({year,groups:Object.fromEntries(Object.entries(runs).map(([key,run])=>[key,facts(run,place)]))});
    write();console.log(`seed=${seed} year=${year} populations=${Object.values(runs).map(r=>r.world.entities.length).join('/')} choices=${Object.values(runs).map(r=>r.evidence.choices.length).join('/')}`);
   }
  }
  for(const [key,run] of Object.entries(runs)) {
    assert.equal(run.world.day,years*360);
    if(key!=='A')assert.equal(run.world.heavenLaws.entries[0].status,'expired');
    fs.writeFileSync(path.join(out,`${seed}-${key}-evidence.json`),JSON.stringify(run.evidence));
    record[key]={finalHash:hash(run),choices:run.evidence.choices.length,pressure:run.evidence.pressure.length,arrivals:run.evidence.arrivals.length};
  }
  write();
 }
 report.pass=true;
} catch(error) {report.error=error.stack;process.exitCode=1;console.error(error);}
finally {report.ended=new Date().toISOString();write();}
