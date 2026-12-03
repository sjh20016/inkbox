import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { findEdge, launch, sleep } from './cdp.mjs';
import { launchOwnedServer } from './inkbox-owned-server.mjs';

const root = process.cwd();
const mode = process.argv[2] || 'pair';
const output = path.resolve(process.env.INKBOX_V021_BROWSER_OUT || `reports/local/v021/browser-${mode}`);
const input = process.env.INKBOX_V021_BROWSER_SAVE;
const sampleMs = Number(process.env.INKBOX_V021_SAMPLE_MS || 8500);
const soakMinutes = Number(process.env.INKBOX_V021_SOAK_MINUTES || 60);
const runRenderers = (process.env.INKBOX_V021_RENDERERS || 'canvas,three').split(',');
const baseline = process.env.INKBOX_V021_BASELINE;
assert(['pair','soak'].includes(mode) && input && Number.isFinite(sampleMs) && sampleMs >= 1000);
assert(mode !== 'pair' || baseline, 'Set INKBOX_V021_BASELINE to the frozen V0.2 worktree');
assert(Number.isFinite(soakMinutes) && soakMinutes > 0);
assert(runRenderers.every(renderer => ['canvas','three'].includes(renderer)));
const save = path.resolve(input);
const revision = cwd => {
  const git = (...args) => execFileSync('git', args, {cwd, encoding:'utf8'}).trim();
  return {commit:git('rev-parse','HEAD'), tree:git('rev-parse','HEAD^{tree}'), edits:git('status','--short')};
};
const report = {
  mode, sampleMs, soakMinutes, start:new Date().toISOString(), pass:false, runs:[],
  input:{file:path.basename(save), sha256:createHash('sha256').update(fs.readFileSync(save)).digest('hex')},
  sources:{B:revision(root), ...(baseline ? {A:revision(path.resolve(baseline))} : {})},
};
fs.mkdirSync(output, {recursive:true});
const write = () => fs.writeFileSync(path.join(output,'report.json'), JSON.stringify(report,null,2));
const page = (browser, code) => browser.js(`return (async()=>{${code}})();`,{timeoutMs:60000});
const quantiles = values => {
  if (!values.length) return null;
  const ordered = values.slice().sort((a,b)=>a-b);
  const at = p => ordered[Math.max(0,Math.ceil(ordered.length*p)-1)];
  return {p50:at(.5),p95:at(.95),p99:at(.99),count:ordered.length};
};

async function click(browser, selector) {
  const result = await page(browser,`const e=document.querySelector(${JSON.stringify(selector)});
    if(!e||e.disabled||!e.getClientRects().length)throw Error('Unavailable '+${JSON.stringify(selector)});
    e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();
    const x=r.x+r.width/2,y=r.y+r.height/2;
    return {x,y,hit:e.contains(document.elementFromPoint(x,y))};`);
  assert(result.hit, `unobscured UI control ${selector}`);
  const at = performance.now();
  await browser.click(result.x,result.y);
  return at;
}

async function loadWorld(browser) {
  assert(await browser.waitFor('return !!window.inkbox?.v02;', {timeoutMs:45000}));
  const dismiss = await page(browser,'return !!document.querySelector("#inkCreationMenu.on .g2-creation__close");');
  if (dismiss) await click(browser,'#inkCreationMenu.on .g2-creation__close');
  if (await page(browser,'return inkbox.speedIndex!==0;')) await click(browser,'#inkBtnPause');
  await page(browser,'window.__v021Previous=inkbox.world;return true;');
  await browser.cdp.send('Page.setInterceptFileChooserDialog',{enabled:true});
  await click(browser,'#inkBtnImport');
  if (await page(browser,'return inkbox.qol.confirmOpen();')) await click(browser,'#inkConfirmOk');
  assert(await browser.waitFor('return !!inkbox.importRequest;', {timeoutMs:10000}), 'formal import picker opened');
  const {root:document} = await browser.cdp.send('DOM.getDocument',{depth:0});
  const {nodeId} = await browser.cdp.send('DOM.querySelector',{nodeId:document.nodeId,selector:'#inkImportFile'});
  await browser.cdp.send('DOM.setFileInputFiles',{nodeId,files:[save]});
  const imported = await browser.waitFor('return inkbox.world!==window.__v021Previous && !inkbox.qol.isBusy("inkBtnImport");',
    {timeoutMs:25000});
  if (!imported) {
    const detail = await page(browser,'return {toast:inkbox.toast,files:document.querySelector("#inkImportFile").files.length,requested:!!inkbox.importRequest,day:inkbox.world.day};');
    throw new Error(`actual file import: ${JSON.stringify(detail)}`);
  }
  return page(browser,`const k=inkbox,g=k.render3d?.renderer?.gpu,gl=g?.getContext();
    const ext=gl?.getExtension('WEBGL_debug_renderer_info');
    return {day:k.world.day,seed:k.world.seed,people:k.world.entities.length,userAgent:navigator.userAgent,
      gpu:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),calls:g?.info.render.calls};`);
}

async function start(browser) {
  const actionStart = await click(browser,'#inkSpeedBar [data-speed="2"]');
  assert(await browser.waitFor('return inkbox.speedIndex===2;', {timeoutMs:10000}));
  return performance.now()-actionStart;
}

async function sample(browser, caseInfo) {
  await sleep(2200);
  const heapBefore = await browser.cdp.send('Runtime.getHeapUsage');
  const raw = await page(browser,`const [{configureFrameBreakdown,snapshotFrameBreakdown},{enableWorkMetrics,workMetricsSnapshot}]=
    await Promise.all([import('./src/inkbox/dev/frameBreakdown.js'),import('./src/inkbox/sim/workMetrics.js')]);
    const k=inkbox,w=k.world,initialDay=w.day,initialEntities=w.entities.length,frames=[],longTasks=[];
    const observe=new PerformanceObserver(list=>{for(const e of list.getEntries()) longTasks.push(e.duration);});
    const advance=k.frame,begin=performance.now();
    k.frame=function(time){const start=performance.now();try{return advance.call(this,time);}
      finally{frames.push({time,js:performance.now()-start});}};
    configureFrameBreakdown({enabled:true,capacity:35000});
    enableWorkMetrics(w,true,{timing:false});
    observe.observe({type:'longtask',buffered:false});
    let snapshot,work;
    try { await new Promise(resolve=>setTimeout(resolve,${sampleMs})); snapshot=snapshotFrameBreakdown();work=workMetricsSnapshot(w); }
    finally { k.frame=advance;observe.disconnect();configureFrameBreakdown({enabled:false});enableWorkMetrics(w,false); }
    const phases=['update.hud','update.stage','advanceWorld','render','render.three','render.canvas'];
    const gpu=k.render3d?.renderer?.gpu;
    return {elapsedMs:performance.now()-begin,initialDay,finalDay:w.day,initialEntities,finalEntities:w.entities.length,
      frames,longTasks,work,spans:snapshot.samples.filter(s=>phases.includes(s.name)),
      dropped:snapshot.dropped,gpu:gpu&&{render:gpu.info.render,memory:gpu.info.memory}};`);
  const intervals = raw.frames.slice(1).map((frame,i)=>frame.time-raw.frames[i].time);
  assert(intervals.length > 0 && raw.finalDay > raw.initialDay, 'browser sampled presented frames and live simulation');
  const longFrames = Object.fromEntries([50,100,250].map(ms=>{
    const count = intervals.filter(value=>value > ms).length;
    return [ms,{count,fraction:count/intervals.length}];
  }));
  const stages = Object.fromEntries([...new Set(raw.spans.map(s=>s.name))].map(name=>
    [name,quantiles(raw.spans.filter(s=>s.name===name).map(s=>s.inclusiveMs))]));
  Object.assign(caseInfo,{raf:quantiles(intervals),longFrames,daysPerSecond:1000*(raw.finalDay-raw.initialDay)/raw.elapsedMs,
    stages,heapBefore,heapAfter:await browser.cdp.send('Runtime.getHeapUsage'),raw});
}

async function observeResources(browser, caseInfo) {
  const began = performance.now(), end = began+soakMinutes*60000;
  caseInfo.resources = [];
  do {
    await browser.cdp.send('HeapProfiler.collectGarbage');
    const [heap,dom,world] = await Promise.all([
      browser.cdp.send('Runtime.getHeapUsage'),
      browser.cdp.send('Memory.getDOMCounters'),
      page(browser,`const k=inkbox,g=k.render3d?.renderer?.gpu;
        return {day:k.world.day,entities:k.world.entities.length,speed:k.speedIndex,
          visible:document.visibilityState,render:g?.info.render,memory:g?.info.memory,programs:g?.info.programs?.length};`),
    ]);
    const elapsedMs = performance.now()-began;
    caseInfo.resources.push({elapsedMs,heap,dom,world});
    console.log(JSON.stringify({mode,elapsedMinutes:elapsedMs/60000,day:world.day,heapBytes:heap.usedSize,domNodes:dom.nodes}));
    write();
    if (performance.now() >= end) break;
    await sleep(Math.min(180000,end-performance.now()));
  } while (true);
  const first = caseInfo.resources[0], last = caseInfo.resources.at(-1);
  assert(last.elapsedMs >= soakMinutes*60000 && last.world.day > first.world.day, 'wall duration with live simulation');
}

try {
  const rendererSequence = mode === 'pair' ? runRenderers : [runRenderers.at(-1)];
  for (const renderer of rendererSequence) for (const [i, arm] of [...(mode==='pair'?'ABBA':'B')].entries()) {
    const current = {id:`${renderer}-${i+1}-${arm}`,renderer,arm};
    report.runs.push(current);
    write();
    const server = await launchOwnedServer({root:arm==='A'?path.resolve(baseline):root});
    let browser;
    try {
      browser = await launch({browser:findEdge(),gpu:true,width:1366,height:768,
        url:server.url+`/inkbox.html${renderer==='three'?'?renderer=3d':''}`});
      current.boot = await loadWorld(browser);
      if (renderer === 'three') {
        assert(current.boot.calls > 0 && current.boot.gpu && !/swiftshader|software|basic render/i.test(current.boot.gpu),
          `hardware WebGL required, got ${current.boot.gpu}`);
      }
      current.inputMs = await start(browser);
      if (mode === 'pair') await sample(browser,current);
      else await observeResources(browser,current);
      current.consoleErrors = browser.errors();
      assert.deepEqual(current.consoleErrors,[]);
      await browser.screenshot(path.join(output,`${current.id}.png`));
      console.log(JSON.stringify({id:current.id,raf:current.raf,daysPerSecond:current.daysPerSecond}));
    } catch (error) {
      if (browser) current.consoleErrors = browser.errors();
      throw error;
    } finally {
      if (browser) current.cleanup = await browser.close();
      if (server.child.exitCode === null && server.child.signalCode === null) {
        const done = new Promise(resolve=>server.child.once('exit',resolve));
        server.child.kill();
        await done;
      }
      write();
    }
    assert(current.cleanup?.complete,'owned Edge profile and processes accounted for');
  }
  assert.deepEqual(revision(root),report.sources.B,'actual paired candidate source remained frozen');
  report.pass = true;
} catch(error) {
  report.error = error.stack;
  process.exitCode = 1;
} finally {
  report.end = new Date().toISOString();
  write();
}
