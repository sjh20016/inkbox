import assert from 'node:assert/strict';
import fs from 'node:fs';
import { performance } from 'node:perf_hooks';
import { nativeApi, digest } from './inkbox-wx-e0-replay.mjs';
const base='reports/local/v02-wanling-pair';
const saved=JSON.parse(fs.readFileSync('../交付/WX_E_NEXT_20261114-001700/payload/inputs/20260914-400y-save.json'));
const api={A:await nativeApi(base+'/A'),B:await nativeApi(base+'/B')};
for(const dt of [3,.1]) {
 const days=dt===3?30:3, results=[];
 for(const mode of 'ABBAABBAAB') {
  const a=api[mode],c=a.restore(saved); a.metrics.enableWorkMetrics(c.world,true,{timing:false});
  const start=performance.now(),cpu=process.cpuUsage();
  for(let elapsed=0;elapsed<days-1e-9;elapsed+=dt) a.advance(c,Math.min(dt,days-elapsed));
  const time=process.cpuUsage(cpu),wall=performance.now()-start;
  results.push({mode,wall,cpu:(time.user+time.system)/1000,hash:digest(a.capture(c)),work:a.metrics.workMetricsSnapshot(c.world)});
 }
 assert.equal(new Set(results.map(r=>r.hash)).size,1);
 for(const r of results) assert.deepEqual(r.work,results[0].work);
 console.log(JSON.stringify({dt,days,hash:results[0].hash,times:results.map(({mode,wall,cpu})=>({mode,wall,cpu}))}));
}
