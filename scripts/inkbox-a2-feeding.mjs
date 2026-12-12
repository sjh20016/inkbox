import assert from 'node:assert/strict';
import { World } from '../src/inkbox/world/World.js';
import { Life } from '../src/inkbox/sim/life.js';
import { initEntity, maxHpFor } from '../src/inkbox/sim/cultivation.js';
import { initializeProfile } from '../src/inkbox/wanxiang/profile.js';
import { readEffects, observeEffects, measureEffects } from '../src/inkbox/wanxiang/effects.js';
import { enableWorkMetrics, workMetricsSnapshot } from '../src/inkbox/sim/workMetrics.js';
import { rngStream } from '../src/inkbox/core/noise.js';

let checks=0, savedReads=0, eatingReads=0;
for(const profiled of [false,true]) for(const mode of ['normal','observer','measure']) {
  for(const condition of ['full','wounded','near-full','max-changed','hungry','fire']) {
    const world=new World(20,20,71);world.day=100;world.height.fill(.5);
    const rng=rngStream(17),life=new Life(world,rng);
    const entity=world.addEntity({sp:'human',name:'进食测试',x:5.5,y:5.5,anim:0,carried:.2,age:360,level:0});
    initEntity(entity,rng);entity.age=360;
    if(profiled)initializeProfile(entity);
    entity.maxHp=maxHpFor(entity,world.day,world);entity.hp=entity.maxHp;
    if(condition==='wounded')entity.hp*=.5;
    if(condition==='near-full')entity.hp-=Number.EPSILON*entity.maxHp;
    if(condition==='max-changed'){entity.maxHp*=2;entity.hp=entity.maxHp;}
    const fertility=condition==='hungry'?0:.8;
    world.fertility=()=>fertility;world.isWalkable=()=>true;
    const here=world.idx(5,5);
    if(condition==='fire')world.fire[here]=.7;
    // A real active transit state ends ground AI after feeding and fire handling.
    world.transit={journeys:[{actorId:entity.id,status:'active',mode:'air'}]};
    const dt=.1;
    const postMax=profiled?maxHpFor(entity,world.day,world):entity.maxHp;
    const postHp=profiled?Math.min(entity.hp,postMax):entity.hp;
    const feed=condition!=='hungry'&&condition!=='fire';
    const eat=Math.min(1,fertility*dt*.05);
    const multiplier=readEffects(entity,{day:world.day,world},'reference').healingReceived;
    let expectedHp=feed?Math.min(postMax,postHp+postMax*eat*.35*multiplier):postHp-postMax*dt*.00035;
    // The actual fire interval helper determines exposure; check it separately below.
    if(condition==='fire') {
      const {fireExposure}=await import('../src/inkbox/sim/nature.js');
      expectedHp-=postMax*fireExposure(world,here,world.day-dt,world.day)*.25;
    }
    const expectedCarried=feed?Math.min(1,entity.carried+eat*.5):entity.carried;
    let callbacks=0;
    if(mode==='observer')observeEffects((e,c,source)=>{if(source==='eating')callbacks++;});
    const measured=mode==='measure'?measureEffects(true):null;
    enableWorkMetrics(world,true,{timing:false});
    try {
      life.stepEntity(entity,dt);
      assert.equal(entity.hp,expectedHp,`${profiled}/${mode}/${condition} health`);
      assert.equal(entity.carried,expectedCarried,`${condition} carried food`);
      assert.equal(entity.state,'journey-air');
      if(condition==='hungry')assert.equal(entity.diedOf,'famine');
      const skipped=feed&&postHp===postMax&&mode==='normal';
      const calls=workMetricsSnapshot(world)['effects.source.eating']||0;
      assert.equal(calls,feed&&!skipped?1:0);
      assert.equal(callbacks,feed&&profiled&&mode==='observer'?1:0);
      assert.equal(measured?.sources?.eating||0,feed&&mode==='measure'?1:0);
      savedReads+=Number(skipped);eatingReads+=calls;checks++;
    } finally {observeEffects();measureEffects(false);enableWorkMetrics(world,false);}
  }
}
// The shortcut is valid only for finite full health and nonnegative meals.
// Retain the original IEEE arithmetic for zero, negative, NaN and infinity.
for(const maximum of [0,-1,NaN,Infinity,100]) for(const hp of [NaN,Infinity,0,99,100]) {
  for(const eat of [NaN,-1,0,.1,Infinity]) {
    const skip=hp===maximum&&Number.isFinite(maximum)&&maximum>0&&Number.isFinite(eat)&&eat>=0;
    const full=Math.min(maximum,hp+maximum*eat*.35*.1);
    const reduced=Math.min(maximum,hp+maximum*eat*.35*(skip?1:.1));
    assert(Object.is(full,reduced),'legal shortcut preserves exact clamped arithmetic');checks++;
  }
}
console.log(`A2 feeding: ${checks} checks passed; ${savedReads} unused full-health reads removed, ${eatingReads} required reads retained; diagnostics preserved`);
