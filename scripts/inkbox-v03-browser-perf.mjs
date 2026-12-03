// V03 browser baseline. Uses the repository-owned browser and official file picker.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {findEdge, launch, sleep} from './cdp.mjs';
import {launchOwnedServer} from './inkbox-owned-server.mjs';

const option = (name, fallback) => process.argv.find(value => value.startsWith('--'+name+'='))?.slice(name.length+3) ?? fallback;
const root = process.cwd(), anchor = '15e33856';
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
export function distribution(values) {
  const ordered = values.filter(Number.isFinite).sort((a,b)=>a-b);
  const at = p => ordered[Math.max(0,Math.ceil(ordered.length*p)-1)] ?? null;
  return {count:ordered.length,p50:at(.5),p95:at(.95),p99:at(.99),max:ordered.at(-1)??null,total:ordered.reduce((a,b)=>a+b,0)};
}
const durationMs = Number(option('duration-ms','30000')), rounds = Number(option('rounds','3'));
const renderers = option('renderers','canvas,three').split(',');
const speeds = option('speeds','0,2,5').split(',').map(Number);
const shelves = option('shelves','open,folded').split(',');
const books = option('books','closed').split(',');
const views = option('views','overview').split(',');
const planes = option('planes','mortal').split(',');
assert(durationMs>=1000 && durationMs<=120000 && Number.isInteger(rounds) && rounds>=1);
assert(renderers.every(x=>['canvas','three'].includes(x)) && speeds.every(x=>[0,1,2,3,4,5].includes(x)));
assert(shelves.every(x=>['open','folded'].includes(x)) && books.every(x=>['closed','ordinary','long'].includes(x)));
assert(views.every(x=>['overview','near'].includes(x)) && planes.every(x=>['mortal','upper','nether'].includes(x)));
const requested = option('cases','').split(',').filter(Boolean);
const plan = [];
for(const renderer of renderers) for(const speed of speeds) for(const book of books)
  for(const view of views) for(const plane of planes) for(let round=0;round<rounds;round++) for(const shelf of shelves)
    plan.push({id:`${renderer}-s${speed}-${shelf}-${book}-${view}-${plane}-r${round}`,renderer,speed,shelf,book,view,plane,round});
if (requested.length) {
  const known = new Map(plan.map(entry => [entry.id,entry]));
  assert(requested.every(id => known.has(id)) && new Set(requested).size === requested.length, 'Requested cases must be unique members of the configured matrix');
  plan.splice(0, plan.length, ...requested.map(id => known.get(id)));
}
const softwareCheck = option('self-test','0')==='1';
if(softwareCheck) {
  assert.deepEqual(distribution([5,1,3,2,4]),{count:5,p50:3,p95:5,p99:5,max:5,total:15});
  assert.equal(distribution([]).max,null);
  console.log(JSON.stringify({pass:true,softwareOnly:true,cases:plan.length,plan},null,2));
} else {
  await run();
}
async function run() {
  const input = path.resolve(option('save',process.env.INKBOX_V03_BROWSER_SAVE || ''));
  assert(fs.statSync(input).isFile(),'Provide --save=<formal v11 JSON snapshot>');
  const bytes = fs.readFileSync(input), initial = JSON.parse(bytes);
  assert(initial.v===11 && initial.runtime,'Full v11/G8 snapshot required');
  const out = path.resolve(option('out','reports/local/v03/browser-baseline'));
  fs.mkdirSync(out,{recursive:true});
  const git = (...args) => execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:16*1024*1024}).trim();
  const source = () => ({head:git('rev-parse','HEAD'),tree:git('rev-parse','HEAD^{tree}'),dirty:git('status','--short'),
    hashes:Object.fromEntries(git('ls-files','src','vendor','inkbox.html').split(/\r?\n/).filter(Boolean).map(file=>[file,hash(fs.readFileSync(path.join(root,file)))]))});
  const report = {pass:false,anchor,source:source(),environment:{node:process.version,platform:process.platform,cpu:os.cpus()[0]?.model},
    toolSha256:hash(fs.readFileSync(new URL(import.meta.url))),
    fpsMeaning:'totalFps and fps describe an independent read-only browser RAF probe. productCallbackCount/productCallbacksPerSecond and jsMs describe actual product k.frame calls; render phases and draw samples may be empty while paused.',
    method:'Independent official file import each trial, fixed snapshot and deterministic subject/camera, DPR1, instrumentation ON. CPU sampling is an explicit separate run. GPU scheduling is not GPU execution time.',
    cpuProfileTrial:option('cpu-profile','0')==='1',durationMs,rounds,plan,
    input:{file:path.basename(input),sha256:hash(bytes),bytes:bytes.length,day:initial.day,seed:initial.seed,v:initial.v,runtimeExact:initial.runtime.exact,width:initial.w,height:initial.h,originalQaSnapshot:option('original-qa','0')==='1',provenance:option('provenance','user-supplied formal snapshot, age and QA identity unverified')},runs:[]};
  const write = () => fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(report,null,2));
  let server,browser,current;
  try {
    server = await launchOwnedServer({root,port:0}); report.server=server.identity;
    for(const entry of plan) {
      current={...entry,status:'running'};report.runs.push(current);write();
      browser=await launch({browser:findEdge(),gpu:true,width:1366,height:768,headless:option('headless','1')==='1',url:server.url+'/inkbox.html'+(entry.renderer==='three'?'?renderer=3d':'')});
      current.browser=browser.meta;current.version=await browser.cdp.send('Browser.getVersion');
      const page = code => browser.js(`return (async()=>{${code}})();`,{timeoutMs:120000});
      const click = async selector => {
        const point=await page(`const e=document.querySelector(${JSON.stringify(selector)});if(!e||e.disabled||!e.getClientRects().length)throw Error('Unavailable '+${JSON.stringify(selector)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};`);
        await browser.click(point.x,point.y);
      };
      assert(await browser.waitFor('return !!window.inkbox?.v02;',{timeoutMs:45000}),'official page boot');
      await page('inkbox.creationMenu.close();inkbox.setSpeed(0);window.__v03Old=inkbox.world;return true;');
      await browser.cdp.send('Page.setInterceptFileChooserDialog',{enabled:true});
      await click('#inkBtnImport');
      if(await page('return inkbox.qol.confirmOpen();')) await click('#inkConfirmOk');
      assert(await browser.waitFor('return !!inkbox.importRequest;',{timeoutMs:10000}),'official file chooser');
      const {root:document}=await browser.cdp.send('DOM.getDocument',{depth:0});
      const {nodeId}=await browser.cdp.send('DOM.querySelector',{nodeId:document.nodeId,selector:'#inkImportFile'});
      await browser.cdp.send('DOM.setFileInputFiles',{nodeId,files:[input]});
      assert(await browser.waitFor('return inkbox.world!==window.__v03Old&&!inkbox.qol.isBusy("inkBtnImport");',{timeoutMs:60000}),'official restore');
      if(entry.renderer==='three') assert(await browser.waitFor('return !!inkbox.render3d?.active;',{timeoutMs:60000}),'Three active');
      current.setup=await page(`const k=inkbox;delete window.__v03Old;k.setSpeed(0);k.hidePersonCard();
        const plane=${JSON.stringify(entry.plane)},w=plane==='mortal'?k.world:k.world[plane];if(!w)throw Error('Snapshot has no '+plane);
        const people=w.entities.filter(e=>e.hp>0&&['human','cultivator','ghost'].includes(e.sp)&&(plane!=='mortal'||k.camera.canAccess(e.x,e.y)));
        const explicit=${JSON.stringify(option('person-id',''))};
        const length=e=>(Array.isArray(e.log)?e.log:[]).reduce((total,row)=>total+String(row.text||'').length,0)+(e.wanxiang?.history?.length||0)+(e.wanxiang?.experienceLedger?.records?.length||0);
        const person=explicit?people.find(e=>e.id===Number(explicit)):${entry.book==='long'?'people.slice().sort((a,b)=>length(b)-length(a)||a.id-b.id)[0]':'people[0]'};
        if(!person)throw Error('No real subject in '+plane);
        if(k.render3d?.active){if(k.render3d.renderer.activePlane!==plane&&!k.render3d.setDisplayPlane(plane))throw Error('Display plane unavailable: '+plane);k.render3d.renderer.cameraRig.scenic(${entry.view==='near'?2:0});if(${entry.view==='near'})k.render3d.renderer.focusOn(person.x,person.y,{duration:0},plane);}
        else {if(plane!=='mortal'){k.selectTool(plane==='upper'?'viewUpper':'viewNether');const x0=Math.max(0,Math.floor(person.x)-8),y0=Math.max(0,Math.floor(person.y)-8),x1=Math.min(w.w,x0+16),y1=Math.min(w.h,y0+16);k.selection={x0,y0,x1,y1,area:(x1-x0)*(y1-y0),path:[[x0,y0],[x1,y0],[x1,y1],[x0,y1]]};}k.camera.focusOn(person.x,person.y,{duration:0,zoom:${entry.view==='near'?7.2:1}});}
        ${entry.book==='closed'?'':"if(!k.g1.open({plane,entityId:person.id},{focus:false}).ok)throw Error('Subject book failed');"}
        document.body.classList.toggle('r1-shelf-folded',${entry.shelf==='folded'});k.dirty=true;
        const gpu=k.render3d?.renderer?.gpu,gl=gpu?.getContext(),ext=gl?.getExtension('WEBGL_debug_renderer_info');
        return {day:k.world.day,seed:k.world.seed,w:k.world.w,h:k.world.h,plane,entities:w.entities.length,subject:{id:person.id,name:person.name,historyWeight:length(person),retainedLogCount:person.log?.length||0},shelfFolded:document.body.classList.contains('r1-shelf-folded'),bookVisible:!!document.querySelector('#inkPersonDetail.on'),viewport:{width:innerWidth,height:innerHeight,dpr:devicePixelRatio},visibility:document.visibilityState,gpu:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),camera:{x:k.camera.x,y:k.camera.y,zoom:k.camera.zoom},threeActive:!!k.render3d?.active};`);
      assert.equal(current.setup.viewport.dpr,1);assert.equal(current.setup.day,initial.day);
      if(entry.renderer==='three') assert(current.setup.gpu&&!/swiftshader|software|basic render/i.test(current.setup.gpu),'Hardware WebGL required');
      assert.equal(current.setup.bookVisible,entry.book!=='closed','requested real book visibility');
      if(entry.book==='long') {
        await click('#inkPersonDetail [data-g1-action="expand"]');
        assert(await browser.waitFor('return !!document.querySelector(".g1-mingpu:not([hidden]) .g1-biography");',{timeoutMs:10000}),
          'long-history book is visibly open on its biography');
        current.setup.mingpuExpanded=true;
      }
      await sleep(Number(option('warmup-ms','2000')));
      current.warmedView=await page('return {camera:{x:inkbox.camera.x,y:inkbox.camera.y,zoom:inkbox.camera.zoom},selected:inkbox.g1.current()?.identity,threeCamera:inkbox.render3d?.renderer?.cameraRig?.camera?.position?.toArray?.()};');
      await browser.cdp.send('HeapProfiler.collectGarbage');
      current.heapBefore=await browser.cdp.send('Runtime.getHeapUsage');current.domBefore=await browser.cdp.send('Memory.getDOMCounters');
      if(report.cpuProfileTrial){await browser.cdp.send('Profiler.enable');await browser.cdp.send('Profiler.start');}
      await page(`const [{configureFrameBreakdown},{enableWorkMetrics}]=await Promise.all([import('./src/inkbox/dev/frameBreakdown.js'),import('./src/inkbox/sim/workMetrics.js')]);
        const k=inkbox,run=window.__v03={start:performance.now(),startDay:k.world.day,frames:[],raf:[],longTasks:[],original:k.frame};
        k.frame=function(time){const start=performance.now(),day=this.world.day;try{return run.original.call(this,time);}finally{const gpu=this.render3d?.renderer?.gpu;run.frames.push({time,js:performance.now()-start,days:this.world.day-day,draw:gpu?{...gpu.info.render}:null});}};
        configureFrameBreakdown({enabled:true,capacity:500000,reset:true});enableWorkMetrics(k.world,true,{timing:false});
        run.probeActive=true;const probe=time=>{if(!run.probeActive)return;run.raf.push(time);run.probeHandle=requestAnimationFrame(probe);};run.probeHandle=requestAnimationFrame(probe);
        run.observer=new PerformanceObserver(list=>{for(const event of list.getEntries())run.longTasks.push({start:event.startTime,ms:event.duration});});run.observer.observe({type:'longtask',buffered:false});k.setSpeed(${entry.speed});return true;`);
      await sleep(durationMs);
      const raw=await page(`const k=inkbox,p=window.__v03;const [{configureFrameBreakdown,snapshotFrameBreakdown},{enableWorkMetrics,workMetricsSnapshot}]=await Promise.all([import('./src/inkbox/dev/frameBreakdown.js'),import('./src/inkbox/sim/workMetrics.js')]);k.setSpeed(0);p.probeActive=false;cancelAnimationFrame(p.probeHandle);k.frame=p.original;for(const e of p.observer.takeRecords())p.longTasks.push({start:e.startTime,ms:e.duration});p.observer.disconnect();const result={elapsedMs:performance.now()-p.start,startDay:p.startDay,endDay:k.world.day,frames:p.frames,raf:p.raf,longTasks:p.longTasks,breakdown:snapshotFrameBreakdown(),work:workMetricsSnapshot(k.world),entities:k.world.entities.length,heap:performance.memory?.usedJSHeapSize};configureFrameBreakdown({enabled:false});enableWorkMetrics(k.world,false);delete window.__v03;return result;`);
      if(report.cpuProfileTrial){const {profile}=await browser.cdp.send('Profiler.stop');fs.writeFileSync(path.join(out,entry.id+'.cpuprofile'),JSON.stringify(profile));}
      current.sampleCounts={probe:raw.raf.length,product:raw.frames.length,phaseSamples:raw.breakdown.samples.length,elapsedMs:raw.elapsedMs};
      current.rawFile=path.join(out,entry.id+'.json');fs.writeFileSync(current.rawFile,JSON.stringify(raw));write();
      assert(raw.raf.length>2,'independent browser RAF callbacks');assert.equal(raw.breakdown.dropped,0);assert.equal(raw.breakdown.activeSpans,0);
      if(entry.speed!==0) assert(raw.endDay>raw.startDay,'actual simulation advances');else assert.equal(raw.startDay,raw.endDay);
      const intervals=raw.raf.slice(1).map((time,index)=>time-raw.raf[index]);
      const productIntervals=raw.frames.slice(1).map((frame,index)=>frame.time-raw.frames[index].time);
      const phases={};for(const row of raw.breakdown.samples)(phases[row.name]??=[]).push(row.inclusiveMs);
      current.summary={totalFps:1000*raw.raf.length/raw.elapsedMs,wallPacedProbeFps:1000*raw.raf.length/raw.elapsedMs,probeCallbackCount:raw.raf.length,productCallbackCount:raw.frames.length,productCallbacksPerSecond:1000*raw.frames.length/raw.elapsedMs,productIntervalMs:distribution(productIntervals),rafMs:distribution(intervals),fps:distribution(intervals.filter(x=>x>0).map(x=>1000/x)),jsMs:distribution(raw.frames.map(x=>x.js)),longTasks:distribution(raw.longTasks.map(x=>x.ms)),daysPerSecond:1000*(raw.endDay-raw.startDay)/raw.elapsedMs,phases:Object.fromEntries(Object.entries(phases).map(([key,value])=>[key,distribution(value)])),drawCalls:distribution(raw.frames.filter(x=>x.draw).map(x=>x.draw.calls)),triangles:distribution(raw.frames.filter(x=>x.draw).map(x=>x.draw.triangles))};
      current.heapAfter=await browser.cdp.send('Runtime.getHeapUsage');current.domAfter=await browser.cdp.send('Memory.getDOMCounters');
      await browser.screenshot(path.join(out,entry.id+'.png'));
      current.errors=browser.errors();assert.equal(current.errors.length,0,'browser errors');current.cleanup=await browser.close();assert(current.cleanup.complete,'owned browser cleanup');browser=null;current.status='observed';write();console.log(JSON.stringify({id:entry.id,...current.summary.rafMs,daysPerSecond:current.summary.daysPerSecond}));
    }
    assert.deepEqual(source(),report.source,'sampled source unchanged');report.pass=true;
  } catch(error) {report.error=error.stack;if(current)current.status='failed';process.exitCode=1;}
  finally {
    if(browser){
      current.errors=browser.errors();
      try { current.failureFacts=await browser.js(`return (async()=>{const k=window.inkbox,p=window.__v03;let diagnosticCleanup=false;if(p&&k){p.probeActive=false;cancelAnimationFrame(p.probeHandle);k.frame=p.original;p.observer?.disconnect();const [{configureFrameBreakdown},{enableWorkMetrics}]=await Promise.all([import('./src/inkbox/dev/frameBreakdown.js'),import('./src/inkbox/sim/workMetrics.js')]);configureFrameBreakdown({enabled:false});enableWorkMetrics(k.world,false);delete window.__v03;diagnosticCleanup=true;}return {toast:k?.toast,day:k?.world?.day,speedIndex:k?.speedIndex,creationOpen:!!document.querySelector('#inkCreationMenu.on'),importRequested:!!k?.importRequest,activePlane:k?.render3d?.renderer?.activePlane,productCallbacks:p?.frames?.length,probeCallbacks:p?.raf?.length,diagnosticCleanup};})();`,{timeoutMs:15000}); }
      catch(error){current.failureCaptureError=String(error);}
      current.cleanup=await browser.close();
    }
    if(server&&server.child.exitCode===null&&server.child.signalCode===null){server.child.kill();await Promise.race([new Promise(resolve=>server.child.once('exit',resolve)),sleep(3000)]);}
    report.serverCleanup=server?{exited:server.child.exitCode!==null||server.child.signalCode!==null}:null;
    report.finishedAt=new Date().toISOString();write();
  }
}
