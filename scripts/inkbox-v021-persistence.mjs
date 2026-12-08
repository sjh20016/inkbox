import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { launch } from './cdp.mjs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { launchOwnedServer } from './inkbox-owned-server.mjs';
const output=path.resolve(process.env.INKBOX_V021_PERSIST_DIR||'reports/local/v021');
const server = await launchOwnedServer({root:process.cwd()});
let browser;
const report={};

async function openMatureFile(file) {
 const click=await browser.js(`const k=inkbox; k.qol.resetDirty(); window.__v021ImportBefore=k.world;
 const button=document.querySelector('#inkBtnImport');button.scrollIntoView({block:'nearest'});
 const r=button.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
 return {x,y,available:!button.disabled&&button.contains(document.elementFromPoint(x,y))};`);
 assert(click.available,'formal file import button is available');
 await browser.cdp.send('Page.setInterceptFileChooserDialog',{enabled:true});
 await browser.click(click.x,click.y);
 assert(await browser.waitFor('return !!inkbox.importRequest;',{timeoutMs:10000}),'formal file picker opened');
 const {root}=await browser.cdp.send('DOM.getDocument',{depth:0});
 const {nodeId}=await browser.cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#inkImportFile'});
 const started=performance.now();
 await browser.cdp.send('DOM.setFileInputFiles',{nodeId,files:[path.resolve(file)]});
 assert(await browser.waitFor('return inkbox.world!==window.__v021ImportBefore&&!inkbox.qol.isBusy("inkBtnImport");',
  {timeoutMs:45000}),'mature checkpoint restored through normal file picker');
 return performance.now()-started;
}

try {
 browser=await launch({url:server.url+'/inkbox.html',gpu:false});
 assert(await browser.waitFor('return !!window.inkbox?.world;', {timeoutMs:30000}));
 const result=await browser.js(`return (async()=>{
 inkbox.creationMenu.close();
 inkbox.setSpeed(0);
 const save=await import('./src/inkbox/io/save.js');
 const backend=await import('./src/inkbox/io/slotBackend.js');
 const {APP}=await import('./src/inkbox/core/config.js');
 await save.prepareSlotStorage();
 const check=(v,m)=>{if(!v)throw Error(m)};
 check(save.storageCapabilities().backend==='IndexedDB','IDB selected');
 const original=inkbox.world;
 const raw=JSON.stringify(save.serializeWorld(original,{}, {runtime:inkbox.captureRuntime()}));
 localStorage.setItem(APP.saveKey+':legacy',raw);
 const old=await save.loadFromStorage('legacy');check(old.seed===original.seed,'legacy compatible read');
 const a=await save.saveToStorage(original,'slot1',{name:'保留名'},inkbox.captureRuntime());check(a.ok,'slot1 save');
 const b=await save.loadFromStorage('slot1');check(b.seed===original.seed,'roundtrip');
 let resolve; const delayed=new Promise(r=>resolve=r);
 const first=backend.writeSlot('ordered',delayed,{});
 const second=backend.writeSlot('ordered',Promise.resolve(raw),{});
 resolve(raw+' ');
 const [older,newer]=await Promise.all([first,second]);
 check(older.status==='superseded'&&newer===raw&&await backend.readSlot('ordered')===raw,'ordered completion');
 const pendingWrite=backend.writeSlot('ordered',Promise.resolve(raw),{});
 const deletion=save.deleteSlot('ordered');await Promise.all([pendingWrite,deletion]);check(await backend.readSlot('ordered')===null,'delete tombstone');
 const proto=IDBObjectStore.prototype, put=proto.put;
 proto.put=function(...args){if(this.name==='slots')throw new DOMException('simulated quota','QuotaExceededError');return put.apply(this,args)};
 let denied;try {denied=await save.saveToStorage(original,'slot1',{},inkbox.captureRuntime());}finally{proto.put=put}
 check(!denied.ok,'failure reported');check(!!await save.loadFromStorage('slot1'),'old copy preserved');
 const get=proto.get;
 const staged=new WeakSet();
 proto.put=function(...args){if(this.name==='slots')staged.add(this.transaction);return put.apply(this,args)};
 proto.get=function(...args){if(this.name==='slots'&&staged.has(this.transaction))throw new Error('simulated verification failure');return get.apply(this,args)};
 try {denied=await save.saveToStorage(original,'slot1',{},inkbox.captureRuntime());}finally{proto.get=get;proto.put=put}
 check(!denied.ok,'verification failure reported');check(!!await save.loadFromStorage('slot1'),'verify abort preserves copy');
 let release;const gate=new Promise(r=>release=r);
 const blocking=backend.writeSlot('queued',gate,{});
 const unhandled=[];const listener=e=>{unhandled.push(e.reason);e.preventDefault()};
 window.addEventListener('unhandledrejection',listener);
 const rejected=backend.writeSlot('queued',Promise.reject(Error('encoding denied')),{}).catch(e=>e.message);
 await new Promise(r=>setTimeout(r,20));release(raw);await blocking;
 check(await rejected==='encoding denied','encoding error surfaced');
 check(unhandled.length===0,'encoding rejection caught while queued');window.removeEventListener('unhandledrejection',listener);

 const factory=IDBFactory.prototype,open=factory.open;let lateClosed=0;
 const blocked=await import('./src/inkbox/io/slotBackend.js?blocked-fixture');
 factory.open=function(){const request={result:{close(){lateClosed++}}};setTimeout(()=>request.onblocked(),0);setTimeout(()=>request.onsuccess(),15);return request};
 try {await blocked.initializeSlots(async()=>{});await new Promise(r=>setTimeout(r,30));check(lateClosed===1,'late blocked connection closed');}finally{factory.open=open}
 // Only the competing tombstone matters in this test. The full legacy
 // checkpoint is already present in localStorage and consumes its quota.
 localStorage.setItem(APP.saveKey+':race','{}');
 const racing=await import('./src/inkbox/io/slotBackend.js?migration-race-fixture');
 const connection=await new Promise((resolve,reject)=>{const q=indexedDB.open(APP.saveKey+'-worlds');q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error)});
 await racing.initializeSlots(async()=>{await new Promise((resolve,reject)=>{const tx=connection.transaction('slots','readwrite');tx.objectStore('slots').put({slot:'race',deleted:true});tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error)})});
 check(!racing.slotMetadata().some(row=>row.slot==='race'),'concurrent tombstone hidden');
 check(await racing.readSlot('race')===null,'concurrent tombstone retained');connection.close();
 const {createSandboxWorld}=await import('./src/inkbox/ui/worldCreation.js');
 const {WORLD_PRESETS}=await import('./src/inkbox/core/config.js');
 const {Life}=await import('./src/inkbox/sim/life.js');
 const {rngStream}=await import('./src/inkbox/core/noise.js');
 const {createAdvanceState}=await import('./src/inkbox/sim/advance.js');
 const {captureRuntimeState}=await import('./src/inkbox/sim/runtimeState.js');
 const capacity=[];
 for(let i=0;i<3;i++){
  const world=createSandboxWorld(WORLD_PRESETS.expanse,73100+i,{terrainPreset:'standard'});
  const life=new Life(world,rngStream(world.seed^0xa5a5a5a5));life.processPendingSpawns();
  const runtime=captureRuntimeState({world,life,advanceState:createAdvanceState(),playerRng:rngStream(world.seed^0x504c4159)});
  const start=performance.now();const result=await save.saveToStorage(world,'wide'+i,{},runtime);
  check(result.ok,'expanse '+i);const loaded=await save.loadFromStorage('wide'+i);
  check(loaded.w===512&&loaded.h===320&&loaded.seed===world.seed,'expanse restore');
  capacity.push({seed:world.seed,w:world.w,h:world.h,bytes:result.bytes,rawBytes:result.rawBytes,
   timings:result.timings,roundtripMs:performance.now()-start});
 }
 return {backend:save.storageCapabilities(),bytes:a.bytes,capacity,slots:save.listSlots(),
  failuresVerified:['quota','write-verification','queued-rejection','blocked-open','migration-tombstone']};
 })();`,{timeoutMs:120000});
 Object.assign(report,result);
 report.mature=[];
 for(const file of (process.env.INKBOX_V021_SAVES||'').split(';').filter(Boolean)){
  const source=fs.readFileSync(file);
  const inputSha256=createHash('sha256').update(source).digest('hex');
  const {w,h,day,seed,entities}=JSON.parse(source);
  const slot='mature-'+inputSha256.slice(0,12);
  const importMs=await openMatureFile(file);
  const measured=await browser.js(`return (async()=>{
   const [s,backend,codec]=await Promise.all([import('./src/inkbox/io/save.js'),
    import('./src/inkbox/io/slotBackend.js'),import('./src/inkbox/io/codec.js')]);
   const slot=${JSON.stringify(slot)},world=inkbox.world,day=world.day;
   const started=performance.now(),runtime=inkbox.captureRuntime(),captured=performance.now();
   const inputReady=new Promise(resolve=>setTimeout(()=>resolve(performance.now()-captured),0));
   const result=await s.saveToStorage(world,slot,{},runtime);
   if(!result.ok)throw Error(result.error);
   const readAt=performance.now(),encoded=await backend.readSlot(slot),decodeAt=performance.now();
   const text=await codec.decodeSave(encoded),parseAt=performance.now();
   const data=JSON.parse(text),restoreAt=performance.now();
   s.deserializeWorld(data);const restoredAt=performance.now();
   const roundtrip=await s.loadFromStorage(slot);
   const restored=roundtrip?s.savedRuntimeOf(roundtrip):null;
   if(!roundtrip||roundtrip.seed!==world.seed||roundtrip.day!==day||!restored?.state?.exact)
    throw Error('mature roundtrip '+JSON.stringify({day,liveDay:world.day,speed:inkbox.speedIndex,
     savedDay:roundtrip?.day,seed:world.seed,savedSeed:roundtrip?.seed,serializedExact:data.runtime?.exact,
     status:restored?.status,error:restored?.error||s.lastStorageReadError()}));
   return {w:world.w,h:world.h,day,seed:world.seed,entities:world.entities.length,
    bytes:result.bytes,rawBytes:result.rawBytes,codec:result.codec,timings:{...result.timings,
     captureMs:captured-started,queuedInputMs:await inputReady,readMs:decodeAt-readAt,decodeMs:parseAt-decodeAt,
     parseMs:restoreAt-parseAt,constructMs:restoredAt-restoreAt}};
   })();`,{timeoutMs:120000});
  assert.deepEqual([measured.w,measured.h,measured.day,measured.seed,measured.entities],[w,h,day,seed,entities.length]);
  report.mature.push({file:path.basename(file),inputSha256,slot,importMs,...measured});
 }

 await browser.cdp.send('Page.reload');
 assert(await browser.waitFor('return !!window.inkbox?.world;', {timeoutMs:30000}));
 report.reload=await browser.js(`return (async()=>{const s=await import('./src/inkbox/io/save.js');await s.prepareSlotStorage();return {slots:s.listSlots(),restored:!!await s.loadFromStorage('slot1'),deleted:await s.loadFromStorage('ordered')===null,legacy:!!await s.loadFromStorage('legacy')};})();`,{timeoutMs:120000});
 assert(report.reload.restored && report.reload.deleted && report.reload.legacy);
 const profile=browser.userDataDir, child=browser.child;
 const exited=new Promise(resolve=>child.once('exit',resolve));
 await browser.cdp.send('Browser.close').catch(()=>{});
 let closeTimer;
 try {
  await Promise.race([exited,new Promise((_,reject)=>{closeTimer=setTimeout(()=>reject(Error('browser close timeout')),15000)})]);
 } finally {clearTimeout(closeTimer);}
 browser=null;
 // The standard helper always creates a new temporary profile. This local copy
 // accepts only our just-closed owned profile, retaining its normal ownership checks.
 const helperPath=path.join(output,'cdp-restart.mjs');
 fs.mkdirSync(path.dirname(helperPath),{recursive:true});
 fs.rmSync(path.join(profile,'DevToolsActivePort'),{force:true});
 fs.writeFileSync(helperPath,fs.readFileSync('scripts/cdp.mjs','utf8').replace(
  "const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-'));",
  "const userDataDir = process.env.INKBOX_RESTART_PROFILE || fs.mkdtempSync(path.join(os.tmpdir(), 'cdp-'));"));
 process.env.INKBOX_RESTART_PROFILE=profile;
 const restarted=await import(pathToFileURL(helperPath).href);
 try {browser=await restarted.launch({url:server.url+'/inkbox.html',gpu:false});}
 finally {delete process.env.INKBOX_RESTART_PROFILE;}
 assert(await browser.waitFor('return !!window.inkbox?.world;', {timeoutMs:30000}));
 const matureSlots=report.mature.map(({slot,w,h,day,seed,entities})=>({slot,w,h,day,seed,entities}));
 report.browserRestart=await browser.js(`return (async()=>{
  const s=await import('./src/inkbox/io/save.js');await s.prepareSlotStorage();
  const first=await s.loadFromStorage('slot1'),wide=await s.loadFromStorage('wide2'),mature=[];
  for(const expected of ${JSON.stringify(matureSlots)}){
   const value=await s.loadFromStorage(expected.slot);
   if(!value||value.w!==expected.w||value.h!==expected.h||value.day!==expected.day||value.seed!==expected.seed||
    value.entities.length!==expected.entities||!s.savedRuntimeOf(value).state?.exact)throw Error('mature restart '+expected.slot);
   mature.push(expected.slot);
  }
  return {restored:!!first,wide:wide?.w===512,deleted:await s.loadFromStorage('ordered')===null,slots:s.listSlots().length,mature};
 })();`,{timeoutMs:120000});
 assert(report.browserRestart.restored&&report.browserRestart.wide&&report.browserRestart.deleted);
 report.passed=true;
 console.log(JSON.stringify(report));
} catch (error) {
 report.passed=false;
 report.error=error.stack;
 throw error;
} finally {if(browser)await browser.close();server.child.kill();fs.mkdirSync(output,{recursive:true});fs.writeFileSync(path.join(output,'persistence.json'),JSON.stringify(report,null,2));}
