import assert from 'node:assert/strict';
import { World } from '../src/inkbox/world/World.js';
import { Life } from '../src/inkbox/sim/life.js';
import { initializeProfile } from '../src/inkbox/wanxiang/profile.js';
import { observeEffects, measureEffects } from '../src/inkbox/wanxiang/effects.js';
import { enableWorkMetrics, workMetricsSnapshot } from '../src/inkbox/sim/workMetrics.js';

let count=0;
try {
  for(const profiled of [false,true]) for(const mode of ['normal','observer','measure']) {
    for(const restUntil of [99.999,100,100.001]) {
      const world=new World(20,20,7);world.day=100;
      const actor={id:1,sp:'human',x:5,y:5,hp:50,maxHp:100,restUntil,relations:new Map()};
      if(profiled)initializeProfile(actor);
      const resting={id:2,sp:'human',x:6,y:5,hp:100,restUntil:101,madUntil:101};
      const first={id:3,sp:'human',x:7,y:5,hp:100,restUntil:99,madUntil:101};
      const last={id:4,sp:'human',x:8,y:5,hp:100,restUntil:99,madUntil:101};
      const life=Object.create(Life.prototype);life.world=world;
      let visited=0, callbacks=0;
      life.forEachNear=(x,y,r,visit)=>{for(const other of [actor,resting,first,last]){visited++;if(visit(other)===true)break;}};
      const ownRestActive=restUntil>world.day;
      enableWorkMetrics(world,true,{timing:false});
      if(mode==='observer')observeEffects(()=>callbacks++);
      const measured=mode==='measure'?measureEffects(true):null;
      try {
        const result=life.findEnemy(actor,9);
        assert.equal(result?.id??null,ownRestActive?null:3,'expiry boundary and first valid target');
        assert.equal(visited,ownRestActive?0:3,'resting targets are skipped in stable visitation order');
        assert.equal(workMetricsSnapshot(world)['effects.source.perception']||0,mode==='normal'&&ownRestActive?0:1);
        assert.equal(callbacks,mode==='observer'&&profiled?1:0,'full effect observer still receives its original profile callback');
        assert.equal(measured?.sources?.perception||0,mode==='measure'?1:0);
      } finally {observeEffects();measureEffects(false);enableWorkMetrics(world,false);}
      count++;
    }
  }
} finally {observeEffects();measureEffects(false);}
console.log(`A2 rest: ${count} boundary cases passed; normal resting perception skipped, diagnostic reads preserved`);
