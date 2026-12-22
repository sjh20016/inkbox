import assert from 'node:assert/strict';
import { World } from '../src/inkbox/world/World.js';
import { pairNearbyFeuds } from '../src/inkbox/sim/life.js';
import { initializeProfile } from '../src/inkbox/wanxiang/profile.js';
import { observeEffects, measureEffects, readPerception } from '../src/inkbox/wanxiang/effects.js';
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
      // One-sided bonds are enough. The closest resting rival cannot participate.
      world.entities=[actor,resting,first,last];
      for(const other of [last,first,resting]) actor.relations.set(other.id,{type:'rival',score:-30});
      let callbacks=0;
      const ownRestActive=restUntil>world.day;
      enableWorkMetrics(world,true,{timing:false});
      if(mode==='observer')observeEffects(()=>callbacks++);
      const measured=mode==='measure'?measureEffects(true):null;
      try {
        const pairs=pairNearbyFeuds(world);
        const result=pairs?.get(actor);
        assert.equal(result?.id??null,ownRestActive?null:3,'expiry boundary and nearest available rival');
        assert.equal(pairs?.get(first)??null,ownRestActive?null:actor,'duel is reciprocal');
        assert.equal(pairs?.has(resting)??false,false);
        assert.equal(workMetricsSnapshot(world)['effects.source.perception']||0,0);
        assert.equal(callbacks,0,'pairing never requests perception');
        readPerception(actor,{world,day:world.day});
        assert.equal(workMetricsSnapshot(world)['effects.source.perception'],1);
        assert.equal(callbacks,mode==='observer'&&profiled?1:0,'full effect observer still receives its original profile callback');
        assert.equal(measured?.sources?.perception||0,mode==='measure'?1:0);
      } finally {observeEffects();measureEffects(false);enableWorkMetrics(world,false);}
      count++;
    }
  }
} finally {observeEffects();measureEffects(false);}
console.log(`A2 rest: ${count} boundary cases passed; rest boundaries, mutual feuds and independent perception diagnostics`);
