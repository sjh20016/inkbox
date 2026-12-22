import assert from 'node:assert/strict';
import { World } from '../src/inkbox/world/World.js';
import { Life } from '../src/inkbox/sim/life.js';
import { DAO_BY_KEY } from '../src/inkbox/core/cultivation.js';
import { stepDaoActivities, stepDaoTravel, daoActivityFor } from '../src/inkbox/sim/daoActivities.js';
import { forgeArtifact, toGround } from '../src/inkbox/sim/artifacts.js';
import { foundSect } from '../src/inkbox/sim/sects.js';
import { serializeWorld, deserializeWorld } from '../src/inkbox/io/save.js';
import { wanlingVillageInfluence } from '../src/inkbox/world/wanlingInfluence.js';

function scene(path) {
  const world = new World(32, 32, 711); world.day = 30;
  const life = new Life(world, () => 0.5);
  const actor = world.addEntity({ sp: 'cultivator', x: 10.5, y: 10.5, hp: 100, maxHp: 100,
    level: 8, age: 1200, lifespan: 50000, state: 'wander', tx: 10.5, ty: 10.5,
    name: `${path}修士`, kills: 0, dao: { path: DAO_BY_KEY[path], stage: 0, progress: 0 }, artifacts: [], karma: 0, pollution: 0 });
  return { world, life, actor };
}
function targetEntity(world, sp='human', extra={}) {
  return world.addEntity({ sp, x: 10.7, y: 10.5, hp: 100, maxHp: 100, level: sp==='cultivator'?5:0,
    state:'wander',tx:10.7,ty:10.5,name:'目标',kills:0,karma:0,...extra });
}
function unit(world,id=-1,form='tian-gou') {
  const u={id,form,sp:'beast',x:10.6,y:10.5,hp:20,maxHp:20,count:1,state:'idle'};
  world.wanling={v:1,enabled:true,nextId:2,lastEcoDay:0,lastSpawnDay:0,lastPathDay:0,units:[u],effects:[],jobs:[],events:[],stats:{}};
  return u;
}
function run(path,prepare,verify) {
  const s=scene(path); const target=prepare(s);
  assert.ok(stepDaoActivities(s.world,s.life)>=1,`${path}: target should create a job`);
  const before=s.world.chronicle.length;
  const did=stepDaoTravel(s.world,s.life,s.actor,1);
  assert.equal(did,true,`${path}: job should own movement/action`);
  assert.ok(daoActivityFor(s.world,s.actor.id)?.stage==='done',`${path}: job should finish on contact`);
  assert.equal(s.world.wanling.stats.daoActions,1,`${path}: action should update the activity ledger`);
  verify(s,target,before);
}

run('alchemy',({world})=>{const t=targetEntity(world);t.hp=50;return t;},({actor},t)=>assert.ok(t.hp>50));
run('talisman',({world})=>{const v={id:41,x:10.7,y:10.5,hp:100,food:10,name:'山村'};world.villages.push(v);return v;},({world},v)=>assert.ok(world.wanling.effects.some(x=>x.kind==='ward'&&x.targetId===v.id)));
run('formation',({world})=>{const s={id:2,x:10.7,y:10.5,kind:'formation',age:80,name:'古阵'};world.sites.push(s);world.villages.push({id:22,x:12,y:10.5,hp:100,food:20,name:'阵旁村'});return s;},({world},s)=>{
  const village=world.villages[0]; assert.ok(world.wanling.effects.some(x=>x.kind==='formation'&&x.targetId===s.id));
  assert.ok(wanlingVillageInfluence(world,village).damageScale<1,'maintained formation reduces real village damage');
  world.sites.splice(world.sites.indexOf(s),1);
  assert.equal(wanlingVillageInfluence(world,village).damageScale,1,'removed site immediately stops the protection');
});
{
  const s=scene('formation'); const site={id:7,x:10.7,y:10.5,kind:'formation',age:80,name:'古阵'};
  const village={id:72,x:12,y:10.5,hp:100,food:20,name:'阵旁村'};s.world.sites.push(site);s.world.villages.push(village);
  stepDaoActivities(s.world,s.life); village.hp=0; const hp=s.actor.hp;
  stepDaoTravel(s.world,s.life,s.actor,1);
  assert.equal(s.actor.hp,hp,'formation that lost its nearby live village consumes nothing');
  assert.equal(s.world.wanling.effects.some(x=>x.kind==='formation'),false);
  assert.notEqual(daoActivityFor(s.world,s.actor.id)?.stage,'done');
}
run('artifact',({world,actor})=>{const a=forgeArtifact(world,actor,()=>.5);toGround(world,a,a.x,a.y);return a;},({actor,world},a)=>{assert.equal(a.ownerId,actor.id);assert.ok(!world.artifacts.includes(a));assert.equal(a.history.at(-1)[1],'found');});
// Retired autonomous fights. The low-level sparring transaction remains
// non-lethal and cannot ignite terrain when used by an explicit fixture.
{
  const {world,life,actor}=scene('sword');world.veg.fill(.8); world.moist.fill(.1);
  actor.level=10; actor.root={elements:['火']};
  const t=targetEntity(world,'cultivator',{level:10,dao:{path:DAO_BY_KEY.sword,stage:0,progress:0}});
  assert.equal(stepDaoActivities(world,life),0);assert.equal(t.hp,100);
  life.attack(actor,t,.01,{sparring:true});
  assert.ok(t.hp<100&&t.hp>0);
  assert.equal(actor.kills,0); assert.equal(t.killedBy,undefined);
  assert.equal(world.fire.reduce((n,x)=>n+x,0),0,'fire-root sparring cannot ignite terrain');
}
for (const resumed of [false,true]) {
  const {world,life,actor}=scene('body'), wolf=unit(world,-1,'wolf');
  wolf.x=actor.x+1.9;
  stepDaoActivities(world,life);
  if(!resumed) assert(stepDaoTravel(world,life,actor,.01));
  const job=world.wanling.jobs.find(row=>row.actorId===actor.id);
  assert.equal(job.stage,'travel');
  if(resumed) { job.x=28; actor.tx=28; actor.ty=job.y; }
  wolf.x=28;
  assert.equal(stepDaoTravel(world,life,actor,.1),false);
  assert.equal(job.stage,'done');
  assert.equal(actor.tx,actor.x);
  assert.equal(world.wanling.stats.daoActions||0,0);
}
run('body',({world})=>unit(world,-1,'wolf'),(_,u)=>{assert.equal(u.state,'flee');assert.notEqual(u.tx,u.x);});
run('sound',({world})=>unit(world,-1,'wolf'),({world},u)=>assert.ok(world.wanling.effects.some(x=>x.kind==='calm'&&x.targetId===u.id)));
run('buddha',({world})=>{world.wraiths=[{id:2000001,x:10.7,y:10.5,hp:10,name:'怨影'}];return world.wraiths[0];},({world})=>{assert.equal(world.wraiths.length,0);assert.equal(world.wraithLog.dissolved,1);});
run('spirit',({world})=>unit(world,-1,'wood'),(_,u)=>{assert.ok(u.bondedBy>0);assert.equal(u.bondDay,30);});
for (const path of ['blood','corpse']) {
  const {world,actor,life}=scene(path);
  const v={id:51,x:10.7,y:10.5,hp:100,food:8,name:'村落'};
  const s={id:17,x:10.7,y:10.5,kind:'secret',visits:2,name:'阵眼'};
  world.villages.push(v);world.sites.push(s);
  assert.equal(stepDaoActivities(world,life),0);
  const job={actorId:actor.id,path,stage:'travel',targetId:path==='blood'?51:17,targetKind:path==='blood'?'village':'site',startedDay:0};
  world.wanling.jobs.push(job);
  assert.equal(stepDaoTravel(world,life,actor,1),false);assert.equal(job.stage,'done');
  assert.deepEqual([v.food,v.hp,actor.karma,actor.hp,s.visits,s.lastInvestigationDay],[8,100,0,100,2,undefined]);
}
run('soul',({world})=>{const g={id:2000002,x:10.7,y:10.5,hp:20,soulKind:'ghostCultivator',rancor:8,name:'怨魂'};world.wraiths=[g];return g;},(_,g)=>assert.ok(g.rancor<8&&g.hp<20));

const paid=scene('alchemy'); const patient=targetEntity(paid.world);patient.hp=50;
stepDaoActivities(paid.world,paid.life); const hpBefore=paid.actor.hp;
stepDaoTravel(paid.world,paid.life,paid.actor,1);
assert.ok(paid.actor.hp<hpBefore,'alchemy uses persistent cultivator HP when no sect treasury exists');
const restored=deserializeWorld(serializeWorld(paid.world));
assert.ok(restored.entities.find(e=>e.id===paid.actor.id).hp<hpBefore,'activity cost survives world serialization');
const sectPaid=scene('alchemy'); const sect=foundSect(sectPaid.world,10,10,sectPaid.actor,()=>.5,{fixture:true});
const sectPatient=targetEntity(sectPaid.world);sectPatient.hp=50; const stonesBefore=sect.resources.spiritStone;
stepDaoActivities(sectPaid.world,sectPaid.life); stepDaoTravel(sectPaid.world,sectPaid.life,sectPaid.actor,1);
assert.ok(sect.resources.spiritStone<stonesBefore,'activity spends an existing sect treasury resource when available');
const sectRestored=deserializeWorld(serializeWorld(sectPaid.world));
assert.ok(sectRestored.factions[0].resources.spiritStone<stonesBefore,'sect treasury cost survives world serialization');
const bonded=scene('spirit'); const spirit=unit(bonded.world,-1,'wood');
stepDaoActivities(bonded.world,bonded.life); stepDaoTravel(bonded.world,bonded.life,bonded.actor,1);
bonded.world.day=151; stepDaoActivities(bonded.world,bonded.life);
assert.equal(spirit.bondedBy,undefined,'expired spirit bonds are cleared on the world-day cadence');
const removed=scene('formation'); removed.world.sites.push({id:88,x:10.7,y:10.5,kind:'formation'});
removed.world.villages.push({id:89,x:12,y:10.5,hp:100,food:20});
stepDaoActivities(removed.world,removed.life);
removed.world.entities.splice(removed.world.entities.indexOf(removed.actor),1); removed.world.day=60;
stepDaoActivities(removed.world,removed.life);
assert.equal(daoActivityFor(removed.world,removed.actor.id).stage,'done','removed actors release active jobs on the next cadence');
const dead=scene('formation'); dead.world.sites.push({id:90,x:10.7,y:10.5,kind:'formation'});
dead.world.villages.push({id:91,x:12,y:10.5,hp:100,food:20});
stepDaoActivities(dead.world,dead.life); dead.actor.hp=0;
assert.equal(stepDaoTravel(dead.world,dead.life,dead.actor,1),false);
assert.equal(daoActivityFor(dead.world,dead.actor.id).stage,'done','dead actors terminate travel immediately');

const isolatedDuel=scene('sword');
const duelTarget=targetEntity(isolatedDuel.world,'cultivator',{dao:{path:DAO_BY_KEY.sword,stage:0,progress:0}});
let oldDraws=0;isolatedDuel.life.rng=()=>{oldDraws++;return .5;};
isolatedDuel.life.attack(isolatedDuel.actor,duelTarget,.01,{sparring:true});
assert.equal(oldDraws,0,'new sparring randomness is independent of the historical Life stream');
assert(duelTarget.hp<duelTarget.maxHp&&duelTarget.hp>0);

// A paid artifact job must not consume resources if its holder cannot receive it.
const full=scene('artifact');
const donor=targetEntity(full.world,'cultivator',{level:8});
const ground=forgeArtifact(full.world,donor,()=>.5);toGround(full.world,ground,10.7,10.5);
stepDaoActivities(full.world,full.life);
for(let k=0;k<3;k++)assert.ok(forgeArtifact(full.world,full.actor,()=>.5));
const fullHp=full.actor.hp;
stepDaoTravel(full.world,full.life,full.actor,1);
assert.equal(full.actor.hp,fullHp,'full inventory rejects equal equipment before spending health');
assert.equal(ground.ownerId,0);assert.ok(full.world.artifacts.includes(ground));
assert.notEqual(daoActivityFor(full.world,full.actor.id)?.stage,'done');
const untouched=scene('artifact');
for(let k=0;k<3;k++)assert.ok(forgeArtifact(untouched.world,untouched.actor,()=>.5));
const other=targetEntity(untouched.world,'cultivator',{level:8});
const weakGround=forgeArtifact(untouched.world,other,()=>.5);toGround(untouched.world,weakGround,10.7,10.5);
assert.equal(stepDaoActivities(untouched.world,untouched.life),0,'ineligible ground equipment is not selected');
console.log('W0.1 dao paths: live activities and retired jobs passed');
