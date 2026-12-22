// Usage: node --expose-gc scripts/inkbox-slim-bench.mjs <reference checkout> <checkpoint.json> [ABBA blocks] [report.json]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nativeApi, digest, sourceInfo } from './inkbox-wx-e0-replay.mjs';

const [reference,checkpoint,blocks='2',output]=process.argv.slice(2);
assert(reference && checkpoint && Number.isInteger(+blocks) && +blocks>0,'provide reference checkout, checkpoint, optional block count and output');
const raw=fs.readFileSync(checkpoint), save=JSON.parse(raw);
const roots=[path.resolve(reference),fileURLToPath(new URL('..',import.meta.url))];
const arms=[];
for (const root of roots) {
  const api=await nativeApi(root);
  const {drainRuntimeEvents}=await api.load('core/runtimeEvents.js');
  arms.push({api,drainRuntimeEvents,source:sourceInfo(root),runs:[]});
}
function replay(arm,warm=false) {
  const {api,drainRuntimeEvents}=arm;
  const c=api.restore(save); c.riftActive=false;
  const w=c.world, startPopulation=w.entities.length;
  const frames=[],times=[];
  global.gc?.();
  for(let i=0;i<60;i++){
    const t=performance.now();
    const result=api.advance(c,3);
    const events=[w,w.upper,w.nether].map(p=>drainRuntimeEvents(p));
    times.push(performance.now()-t);
    frames.push([result,events]);
  }
  const signature={startPopulation,endPopulation:w.entities.length,worldAndRng:digest(api.capture(c)),events:digest(frames),
    combat:frames.reduce((n,[,planes])=>n+planes.flat().filter(e=>e.type==='combat-hit').length,0)};
  if(warm)arm.signature=signature;
  else {
    assert.deepEqual(signature,arm.signature,'deterministic within one revision');
    arm.runs.push({totalMs:times.reduce((a,b)=>a+b),times});
  }
}
const quantile=(a,q)=>a.toSorted((x,y)=>x-y)[Math.ceil(a.length*q)-1];
const median=a=>(quantile(a,.5)+a.toSorted((x,y)=>x-y)[Math.floor(a.length/2)])/2;
for(const arm of arms)replay(arm,true);
for(let n=0;n<+blocks;n++)for(const arm of [0,1,1,0])replay(arms[arm]);
const reports=arms.map(({source,signature,runs})=>({source,signature,runs,medianMs:median(runs.map(r=>r.totalMs)),
  p95Ms:quantile(runs.flatMap(r=>r.times),.95)}));
const report={node:process.version,cpu:os.cpus()[0].model,forcedGC:!!global.gc,checkpoint:path.basename(checkpoint),input:digest(raw),
  order:'ABBA'.repeat(+blocks),steps:60,dt:3,riftActive:false,reports};
if(output){fs.mkdirSync(path.dirname(output),{recursive:true});fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');}
console.log(report.checkpoint,reports.map(r=>({...r.signature,medianMs:r.medianMs,p95Ms:r.p95Ms,totals:r.runs.map(x=>Math.round(x.totalMs))})));
