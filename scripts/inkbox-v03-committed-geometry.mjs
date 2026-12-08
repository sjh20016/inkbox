import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {readFileSync,writeFileSync,unlinkSync} from 'node:fs';
import * as candidate from '../src/inkbox/presentation/readView/committedStore.js';
import {noteTerrainCell,noteAllTerrain,TERRAIN_JOURNAL_CAPACITY} from '../src/inkbox/world/terrainChanges.js';
import {configureFrameBreakdown,snapshotFrameBreakdown} from '../src/inkbox/dev/frameBreakdown.js';

function fixture(plane='mortal',w=32,h=24) {
  return {plane,w,h,size:w*h,seed:123,day:100,reliefScale:10,mapProgress:{stage:3},
    height:new Float32Array(w*h).fill(.3),water:new Float32Array(w*h),type:new Uint8Array(w*h),
    veg:new Float32Array(w*h).fill(.2),fire:new Float32Array(w*h),entities:[],factions:[],
    wanling:{units:[]},wraiths:[],villages:[],settlementRuins:[]};
}
const root=fixture();root.upper=fixture('upper');root.nether=fixture('nether');
candidate.manageCommittedWorlds(root);
const first=candidate.getCommittedFrame(root);
candidate.beginCompleteStep(root);root.day++;
assert.equal(candidate.getCommittedFrame(root),first);
candidate.publishCompleteStep(root);
let frame=candidate.getCommittedFrame(root);
assert.notEqual(frame,first);assert.equal(frame.commitSequence,first.commitSequence+1);
assert.equal(frame.geometry,first.geometry,'ordinary commits reuse immutable geometry');
assert.notEqual(frame.geometry,candidate.getCommittedFrame(root,'upper').geometry,'planes own snapshots');
const before=frame.geometry;
noteAllTerrain(root);candidate.publishAfterCommand(root);frame=candidate.getCommittedFrame(root);
for(const name of ['height','water','type','veg','fire']) assert.equal(frame.geometry[name],before[name],'unchanged dirty layer is shared');
assert.equal(frame.geometry.terrainRevision,before.terrainRevision+1,'dirty revision contract is preserved');
root.height[3]=.75;noteTerrainCell(root,'height',3);candidate.publishAfterCommand(root);
const edited=candidate.getCommittedFrame(root).geometry;
assert.equal(edited.height[3],.75);assert.equal(before.height[3],Math.fround(.3));
root.height[3]=Math.fround(.3);noteTerrainCell(root,'height',3);candidate.publishAfterCommand(root);
assert.equal(candidate.getCommittedFrame(root).geometry.height[3],before.height[3],'undo is published');
const metadata=candidate.getCommittedFrame(root).geometry;root.reliefScale=14;root.mapProgress.stage=2;
candidate.publishAfterCommand(root);
assert.notEqual(candidate.getCommittedFrame(root).geometry,metadata);
assert.equal(candidate.getCommittedFrame(root).geometry.reliefScale,14);
for(let i=0;i<TERRAIN_JOURNAL_CAPACITY+1;i++)noteTerrainCell(root,'height',0);
root.height[0]=.875;candidate.publishAfterCommand(root);
assert.equal(candidate.getCommittedFrame(root).geometry.height[0],.875,'overflow still refreshes');
const last=candidate.getCommittedFrame(root);candidate.beginCompleteStep(root);root.height[0]=.5;noteTerrainCell(root,'height',0);
candidate.abortCompleteStep(root);
assert.equal(candidate.getCommittedFrame(root),last);assert.throws(()=>candidate.publishAfterCommand(root));
candidate.disposeCommittedWorlds(root);
const replacement=fixture();candidate.manageCommittedWorlds(replacement);
assert.notEqual(candidate.getCommittedFrame(replacement).geometry,last.geometry,'new world owns new geometry');
candidate.disposeCommittedWorlds(replacement);

// Compare identical producer work against the frozen pre-V0.3 implementation.
// This measures complete publication, without running or reducing Authority.
const fixtureDir=new URL('../tests/fixtures/v03/',import.meta.url);
const provenance=JSON.parse(readFileSync(new URL('geometry-baseline.json',fixtureDir),'utf8'));
const source=readFileSync(new URL('committedStore.15e33856.js',fixtureDir));
assert.equal(createHash('sha256').update(source).digest('hex'),provenance.sha256,'historical geometry source matches its recorded digest');
// The original module imports siblings using paths relative to readView/.
const baselineUrl=new URL(`../src/inkbox/presentation/readView/.v03-geometry-baseline-${randomUUID()}.mjs`,import.meta.url);
writeFileSync(baselineUrl,source,{flag:'wx'});
try {
  const baseline=await import(baselineUrl.href);
  function run(api,kind) {
    const w=fixture('mortal',512,320);api.manageCommittedWorlds(w);
    configureFrameBreakdown({enabled:true});
    const started=performance.now();
    for(let i=0;i<20;i++) {
      w.day+=3;
      if(kind==='full-dirty') {w.veg[i]=(i+1)/32;noteAllTerrain(w);}
      api.beginCompleteStep(w);api.publishCompleteStep(w);
    }
    const elapsedMs=performance.now()-started;
    const metrics=snapshotFrameBreakdown().samples.filter(row=>row.name==='readView.publishCost');
    const result={elapsedMs,commits:metrics.length,
      layersSha256:createHash('sha256').update(JSON.stringify(api.getCommittedFrame(w).geometry.layers)).digest('hex'),
      copiedElements:metrics.reduce((sum,row)=>sum+row.terrainCopiedElements,0),
      geometryReused:metrics.reduce((sum,row)=>sum+(row.geometryReused||0),0),
      height:api.getCommittedFrame(w).geometry.height[0],veg:api.getCommittedFrame(w).geometry.veg[19],
      sequence:api.getCommittedFrame(w).commitSequence,day:w.day};
    configureFrameBreakdown({enabled:false});api.disposeCommittedWorlds(w);return result;
  }
  const output={baseline:provenance.commit,scope:'complete producer publication fixture, 512x320, 20 commits; excludes simulation, GPU and browser',pairs:[]};
  for(const kind of ['entity-only','full-dirty']) {
    let expectedLayers;
    run(baseline,kind);run(candidate,kind);
    for(const label of ['A','B','B','A']) {
      const row=run(label==='A'?baseline:candidate,kind);
      expectedLayers ??= row.layersSha256;assert.equal(row.layersSha256,expectedLayers,'all retained terrain values match frozen baseline');
      assert.equal(row.sequence,20);assert.equal(row.day,160);assert.equal(row.commits,20);
      assert.equal(row.height,Math.fround(.3));
      if(kind==='full-dirty')assert.equal(row.veg,Math.fround(20/32));
      output.pairs.push({kind,label,...row});
    }
  }
  console.log(JSON.stringify(output,null,2));
} finally {unlinkSync(baselineUrl);}
console.log('V03 committed geometry: atomic boundaries, dirty revisions, no-op sharing, edits/undo, metadata, overflow, abort and world/plane isolation passed');
