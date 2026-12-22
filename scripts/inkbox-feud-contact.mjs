import assert from 'node:assert/strict';
import { readEyeObjects } from '../src/inkbox/ui/v02/eyeFacts.js';
import { World } from '../src/inkbox/world/World.js';
import { TERRAIN } from '../src/inkbox/core/config.js';
import { Life, FEUD_RANGE, STRIKE_RANGE, pairNearbyFeuds } from '../src/inkbox/sim/life.js';
import { addRelation, RELATION_TYPES } from '../src/inkbox/sim/relations.js';
import { drainRuntimeEvents } from '../src/inkbox/core/runtimeEvents.js';
import { serializeWorld, deserializeWorld } from '../src/inkbox/io/save.js';

function scene(distance=1, count=2) {
  const world=new World(48,40,705);
  world.type.fill(TERRAIN.GRASS); world.height.fill(.5); world.day=30;
  const life=new Life(world,()=>.5);
  for(let i=0;i<count;i++) {
    assert.equal(life.spawn(10,10,'cultivator',1),1);
    const x=i ? 10+distance : 10;
    Object.assign(world.entities.at(-1),{x,y:10,tx:x,ty:10,hp:180,maxHp:180,age:1,lifespan:1e9,
      exp:0,level:4,restUntil:0,madUntil:0,relations:new Map(),state:'wander',timer:5});
  }
  drainRuntimeEvents(world);
  const [a,b,c]=world.entities;
  return {world,life,a,b,c};
}
const hits=world=>drainRuntimeEvents(world).filter(row=>row.type==='combat-hit').map(row=>[row.subjectId,row.targetId]);
const hate=(a,b)=>addRelation(a,b,RELATION_TYPES.RIVAL,-30);
assert.equal(FEUD_RANGE,9);
assert.equal(STRIKE_RANGE,1.6);
assert.equal(Life.prototype.findEnemy,undefined);
assert.equal(Life.prototype.findAnyNear,undefined);
{
  const {world,life,a,b}=scene();
  a.madUntil=60; a.faction=1; b.faction=2;
  life.step(.01);
  assert.deepEqual(hits(world),[]);
  assert.equal(a.state,'mad');
  for (const [type,score] of [['friend',-100],['rival',0],['enmity',20]]) {
    a.relations.set(b.id,{type,score});
    assert.equal(pairNearbyFeuds(world),null);
  }
  a.relations.clear(); hate(a,b); b.sp='beast';
  assert.equal(pairNearbyFeuds(world),null);
}
{
  const {world,life,a,b}=scene(STRIKE_RANGE);
  a.relations.set(b.id,{type:'enmity',score:-60,since:1,bloodFeud:{
    self:a.id+':1:native',other:b.id+':1:native',victimId:10,lastYear:-1}});
  assert.equal(b.relations.size,0);
  const restored=deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world))));
  assert.equal(pairNearbyFeuds(restored)?.size,2);
  const second=restored.entities[1];
  const reverse=readEyeObjects(restored,'bonds',second.id);
  assert.equal(reverse.rings[0].radius,FEUD_RANGE);
  assert.equal(reverse.links[0].close,true);
  assert.equal(reverse.links[0].to.id,a.id);
  second.incarnation=2;assert.equal(pairNearbyFeuds(restored),null);
  second.incarnation=1;second.possessedBy={day:20};assert.equal(pairNearbyFeuds(restored),null);
  assert.equal(readEyeObjects(restored,'bonds',second.id).rings.length,0);
  life.step(.01);
  assert.deepEqual(hits(world),[[a.id,b.id],[b.id,a.id]]);
  assert(a.hp<a.maxHp && b.hp<b.maxHp);
}
{
  const {world,life,a,b}=scene(FEUD_RANGE);
  hate(a,b);
  assert.equal(pairNearbyFeuds(world).get(b),a);
  life.step(.01);
  assert.equal(a.state,'fight');assert.equal(b.state,'fight');
  assert(a.x>10 && b.x<19);
  assert.deepEqual(hits(world),[]);
  const oldDestination=a.tx;
  a.madUntil=55;b.x=a.x+FEUD_RANGE+.01;
  assert.equal(pairNearbyFeuds(world),null);
  assert.equal(readEyeObjects(world,'bonds',a.id).links[0].close,false);
  life.step(.1);
  assert.equal(a.state,'mad');assert.notEqual(a.tx,oldDestination);
  assert.notEqual(b.state,'fight');assert.deepEqual(hits(world),[]);
}
{
  const {world,life,a,b,c}=scene(1,3);
  hate(a,c);hate(a,b);
  assert.equal(pairNearbyFeuds(world).get(a),b,'same distance resolves by ID');
  b.x+=1;assert.equal(pairNearbyFeuds(world).get(a),c);
  assert.equal(pairNearbyFeuds(world).size,2);
  c.hp=0;
  for(const state of [{hp:0},{_ascended:true},{age:b.lifespan},{restUntil:31},{possessionScar:{mode:'haunt',until:32}}]) {
    const saved={...b};Object.assign(b,state);
    assert.equal(pairNearbyFeuds(world),null);
    for(const key of Object.keys(state)) b[key]=saved[key];
  }
  const paired=pairNearbyFeuds(world);
  b.restUntil=50;
  life.stepEntity(a,.05,false,paired);
  assert.notEqual(a.state,'fight','live eligibility is checked again');
}
{
  const {world,life,a,b}=scene(2);
  hate(a,b);a.hp=18;a.madUntil=60;
  life.step(.01);
  assert.equal(a.state,'flee');
  const timer=a.timer;
  life.step(.01);assert(a.timer<timer,'mad retreat does not re-roll every tick');
  assert.deepEqual(hits(world),[]);
}
{
  const {world,a,b}=scene(1,11);
  for(const far of world.entities.slice(2)) {
    far.x=a.x+12;
    addRelation(a,far,RELATION_TYPES.ENMITY,-90);
  }
  b.relations.set(a.id,{type:'rival',score:-30});
  const before=serializeWorld(world);
  const eye=readEyeObjects(world,'bonds',a.id);
  assert.equal(eye.links.length,8);
  assert.equal(eye.links[0].to.id,b.id);
  assert(eye.links[0].close);
  assert(!a.relations.has(b.id),'incoming bonds are observation only');
  assert.deepEqual(serializeWorld(world),before);
}
{
  const {world,life,a,b}=scene();
  b.sp='human';b.level=0;
  hate(a,b);
  assert.equal(pairNearbyFeuds(world)?.get(b),a,'a mortal can return a personal grudge');
  life.step(.01);
  assert.deepEqual(hits(world),[[a.id,b.id],[b.id,a.id]]);
  a.relations.clear();b.relations.clear();
  life.step(.01);
  assert.deepEqual(hits(world),[]);
  assert.notEqual(a.state,'fight');
  assert.notEqual(b.state,'fight');
}
console.log('Contact feuds passed: real reciprocal hits, one-sided memory, range, identity, retreat and disengagement.');
