// V0.3 player-entry regression. Run GPU cases sequentially with other browser jobs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { launch, findEdge, sleep } from './cdp.mjs';
import { launchOwnedServer } from './inkbox-owned-server.mjs';

const option = (key, fallback) => process.argv.find(value => value.startsWith('--' + key + '='))?.slice(key.length + 3) ?? fallback;
const input = path.resolve(option('save', 'reports/local/v03/fixtures/expanse-100y-seed20260914-living-land-g8exact.json'));
const out = path.resolve(option('out', 'reports/local/v03/playtest'));
const selected = option('cases', 'mature-canvas,mature-three,390-canvas,680-canvas,960-canvas').split(',');
const cases = new Map([
  ...[[390,844],[680,844],[960,720],[1366,768],[1920,1080]].map(([width,height])=>['creation-'+width,{width,height,renderer:'canvas',creation:true}]),
  ['new-canvas', { width:1366, height:900, renderer:'canvas', newWorld:true }],
  ['history-three', { width:1366, height:900, renderer:'three', history:true }],
  ['quota-canvas', { width:680, height:844, renderer:'canvas', quota:true }],
  ['coverage-canvas', { width:1366, height:900, renderer:'canvas', coverage:true }],
  ['mature-canvas', { width:1366, height:900, renderer:'canvas', storage:true }],
  ['mature-three', { width:1366, height:900, renderer:'three', storage:true }],
  ...[390,680,960].flatMap(width => ['canvas','three'].map(renderer => [width + '-' + renderer,
    { width, height:844, renderer, storage:false }])),
]);
assert(selected.length && selected.every(key => cases.has(key)) && new Set(selected).size === selected.length);
const bytes = fs.readFileSync(input), fixture = JSON.parse(bytes);
assert(fixture.v === 11 && fixture.runtime?.exact, 'An exact v11/G8 snapshot is required');
fs.mkdirSync(out, { recursive:true });
const report = { pass:false, started:new Date().toISOString(), input:{ file:path.basename(input),
  sha256:createHash('sha256').update(bytes).digest('hex'), day:fixture.day, w:fixture.w, h:fixture.h }, runs:[] };
let server, browser, run;
const write = () => fs.writeFileSync(path.join(out,'report.json'), JSON.stringify(report,null,2));
const page = code => browser.js('return (async()=>{' + code + '})();', { timeoutMs:90000 });
const wait = async (code, name, timeoutMs = 45000) => assert(await browser.waitFor(code,{timeoutMs}),name);
const visible = selector => page('return !!document.querySelector(' + JSON.stringify(selector) + ')?.getClientRects().length;');
async function click(selector) {
  const point = await page(`const node=document.querySelector(${JSON.stringify(selector)});
    if(!node?.getClientRects().length||node.disabled)throw Error('Unavailable '+${JSON.stringify(selector)});
    node.scrollIntoView({block:'nearest',inline:'nearest'});await new Promise(requestAnimationFrame);
    const aim=()=>{const r=node.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;
      const hit=document.elementFromPoint(x,y);
      return {x,y,reachable:x>=0&&x<innerWidth&&y>=0&&y<innerHeight&&node.contains(hit),
        obstruction:hit?.outerHTML.slice(0,180)};};
    const first=aim();
    if(first.reachable||!node.closest('.rail,.g1-mingpu__body'))return first;
    node.scrollIntoView({block:'center',inline:'nearest'});await new Promise(requestAnimationFrame);return aim();`);
  assert(point.reachable, selector + ' is pointer reachable: ' + JSON.stringify(point));
  await browser.click(point.x,point.y);
  run.controls.push(selector);
}
async function maybeClick(selector) { if(await visible(selector)) await click(selector); }
async function clickText(scope, text) {
  const found=await page(`const nodes=[...document.querySelectorAll(${JSON.stringify(scope)}+' button')];
    const target=nodes.find(node=>node.getClientRects().length&&node.textContent===${JSON.stringify(text)});
    if(!target)return false;target.dataset.v03TestButton='current';return true;`);
  assert(found,'Visible button ' + text + ' in ' + scope);
  await click('[data-v03-test-button="current"]');
  await page('document.querySelector("[data-v03-test-button]")?.removeAttribute("data-v03-test-button");return true;');
}
async function selectValue(selector,value) {
  await wait('return !!document.querySelector('+JSON.stringify(selector)+')?.getClientRects().length;','select control becomes visible '+selector);
  await page(`const node=document.querySelector(${JSON.stringify(selector)});
    if(!node?.getClientRects().length)throw Error('Unavailable select');node.value=${JSON.stringify(value)};
    if(node.value!==${JSON.stringify(value)})throw Error('Unknown option');node.dispatchEvent(new Event('change',{bubbles:true}));return true;`);
}
function pass(name, facts) { run.checks.push({name, facts}); console.log(run.id + ' PASS ' + name); write(); }
async function shot(name) {
  const file = await browser.screenshot(path.join(out,run.id + '-' + name + '.png'),{timeoutMs:60000});
  run.screenshots.push(file);
}
async function importFixture() {
  await page('inkbox.creationMenu.close();inkbox.setSpeed(0);window.__v03Prior=inkbox.world;return true;');
  await browser.cdp.send('Page.setInterceptFileChooserDialog',{enabled:true});
  await click('#inkBtnImport');
  await maybeClick('#inkConfirmOk');
  await wait('return !!inkbox.importRequest;','formal file chooser opened');
  const {root} = await browser.cdp.send('DOM.getDocument',{depth:0});
  const {nodeId} = await browser.cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'#inkImportFile'});
  await browser.cdp.send('DOM.setFileInputFiles',{nodeId,files:[input]});
  await wait('return inkbox.world!==window.__v03Prior&&!inkbox.qol.isBusy("inkBtnImport");','formal file import completed',90000);
  await page('inkbox.setSpeed(0);return true;');
  const facts = await page('const w=inkbox.world;return {day:w.day,w:w.w,h:w.h,seed:w.seed,upper:!!w.upper,nether:!!w.nether,people:w.entities.length};');
  assert.equal(facts.day,fixture.day); assert.equal(facts.w,fixture.w); assert.equal(facts.h,fixture.h);
  assert.equal(facts.seed,fixture.seed); assert(facts.upper && facts.nether);
  pass('official exact mature import',facts);
}
async function creationViewport() {
  await click('[data-action="open-create"]');
  await wait('return !!document.querySelector("#inkCreationMenu .g2-creation__page:not([hidden]) button[type=submit]")?.getClientRects().length;','creation form visible');
  const selector='#inkCreationMenu .g2-creation__page:not([hidden]) button[type=submit]';
  const bounds=await page('const n=document.querySelector('+JSON.stringify(selector)+'),r=n.getBoundingClientRect();return {top:r.top,bottom:r.bottom,height:innerHeight,reachable:n.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};');
  assert(bounds.top>=0 && bounds.bottom<=bounds.height && bounds.reachable,'complete creation action visible on form entry');
  await shot('creation-action');
  await click(selector);
  await maybeClick('#inkConfirmOk');
  await wait('return document.querySelector("#inkCreationMenu").hidden;','native creation submit closes menu');
  pass('creation action visible and pointer clickable',bounds);
}
async function newWorldPath() {
  if(!await visible('[data-action="open-create"]')) await click('#inkBtnMenu');
  await click('[data-action="open-create"]');
  await selectValue('#inkCreationMenu [data-creation-scenario]','living-land');
  await selectValue('#inkCreationMenu select:has(option[value="expanse"])','small');
  const progressive='#inkCreationMenu .g2-creation__toggle input[type="checkbox"]';
  if(await page('return document.querySelector(' + JSON.stringify(progressive) + ').checked;')) await click(progressive);
  await page(`const field=document.querySelector('#inkCreationMenu input[aria-label="世界种子"]');
    field.value='123456';field.dispatchEvent(new Event('input',{bubbles:true}));
    window.__v03Prior=inkbox.world;return true;`);
  await click('#inkCreationMenu .g2-creation__page:not([hidden]) button[type="submit"]');
  await maybeClick('#inkConfirmOk');
  await wait('return inkbox.world!==window.__v03Prior&&inkbox.world.seed===123456;','creation menu produced requested World');
  await maybeClick('[data-action="close-guide"]');
  if(await page('return inkbox.speedIndex!==0;')) await click('#inkBtnPause');
  const genesis=await page('const w=inkbox.world;return {seed:w.seed,day:w.day,w:w.w,h:w.h,villages:w.villages.length,people:w.entities.length,stage:w.mapProgress?.stage??3};');
  assert(genesis.w < 512 && genesis.villages>=3 && genesis.people>0 && genesis.stage===3,'small fully open living-land scene');
  pass('real living-land creation and pause',genesis);
  await click('#r1VolumeTab-yi');
  await wait('return !!document.querySelector("#r1FirstObservation")?.getClientRects().length;','first observation is available for a real new world');
  const expected=await page('const {findFirstObservation}=await import("./src/inkbox/ui/v03Observation.js");return findFirstObservation(inkbox);');
  assert(expected.available && expected.kind==='settlement','first observation names a real accessible settlement');
  await click('#r1FirstObservation');
  await wait('return document.querySelector("#inkInspect")?.dataset.subjectKind==="settlement";','first observation opened settlement');
  const settlement=await page('const panel=document.querySelector("#inkInspect"),id=Number(panel.dataset.subjectId);const v=inkbox.world.villages.find(row=>row.id===id);return {id,name:v?.name,hp:v?.hp,plane:panel.dataset.plane,volume:document.querySelector("#r1VolumeTab-place").getAttribute("aria-selected")};');
  assert.equal(settlement.id,expected.ref.id); assert(settlement.hp>0 && settlement.plane==='mortal' && settlement.volume==='true');
  await shot('first-settlement');
  const person=await page('const w=inkbox.world,v=w.villages.find(row=>row.id===Number(document.querySelector("#inkInspect").dataset.subjectId));const e=w.entities.find(e=>e.hp>0&&["human","cultivator"].includes(e.sp)&&Math.hypot(e.x-v.x,e.y-v.y)<=8);return e&&{id:e.id,name:e.name,incarnation:e.incarnation??1};');
  assert(person,'formal village has a nearby real resident');
  await clickText('#inkInspect','查看近旁人物');
  await clickText('#inkInspect',person.name);
  await wait('return !!inkbox.g1.current();','nearby-person button opened a person card');
  const identity=await page('return inkbox.g1.current().identity;');
  assert.equal(identity.id,person.id);assert.equal(identity.name,person.name);assert.equal(identity.plane,'mortal');
  await click('#inkPersonDetail [data-g1-action="watch"]');
  await wait('return inkbox.g1.current()?.watched===true;','current real person was remembered');
  const watched=await page('return inkbox.world.watch.some(row=>row.key===' + JSON.stringify('mortal:'+person.id) + ');');
  assert(watched);
  await click('#inkPersonDetail [data-g1-action="expand"]');
  await wait('return !!document.querySelector(".g1-mingpu:not([hidden]) .g1-biography");','one biography is present in the opened book');
  await clickText('.g1-mingpu:not([hidden]) .g1-mingpu__tabs','生平');
  const history=await page('const shell=document.querySelector(".g1-mingpu:not([hidden])");return {title:shell.querySelector("h2").textContent,coverage:shell.querySelector(".g1-biography__coverage").textContent,entries:shell.querySelectorAll(".g1-biography__entries>li").length};');
  assert(history.title.includes(person.name) && history.coverage.includes('保留'));
  await shot('remembered-biography');
  await clickText('.g1-mingpu:not([hidden])','返回速览');
  await click('.r1-observation-back');
  await wait('return document.querySelector("#inkInspect")?.dataset.subjectId===' + JSON.stringify(String(settlement.id)) + '&&document.querySelector("#inkInspect").classList.contains("on");','return restored original settlement');
  await click('#inkInspectClose');
  assert(await page('return document.querySelector("#r1VolumeTab-yi").getAttribute("aria-selected")==="true";'),'return restored the original world volume');
  await click('#r1VolumeTab-gua');
  const remembered=await page('return document.querySelector("#r1Volume-gua").textContent;');
  assert(remembered.includes(person.name),'remembered person remains discoverable');
  await shot('remembered-return');
  const start=await page('return inkbox.world.day;');
  await click('#inkSpeedBar [data-speed="5"]');
  await wait('return inkbox.world.day>=' + (start+15) + ';','world advanced through the real player speed control');
  await click('#inkBtnPause');
  await click('[data-watch=' + JSON.stringify('mortal:'+person.id) + ']');
  const after=await page('return {day:inkbox.world.day,identity:inkbox.g1.current()?.identity};');
  assert(after.day>=start+15 && after.identity?.id===person.id && after.identity?.plane==='mortal','after advancing, the same real person was revisited');
  pass('first settlement, resident identity, watch, biography and bounded return',{settlement,identity,history,start,after});
}
async function shelfAndRealm() {
  if (!await visible('#r1VolumeTab-yi')) await click('#inkExperienceOpen');
  await click('#r1VolumeTab-yi');
  if(await page('return document.body.classList.contains("r1-shelf-folded");')) await click('#r1VolumeTab-yi');
  await click('#r1WorldSummary > summary');
  await wait('return document.querySelector(".r1-realm-totals")?.textContent.includes("幽冥");','committed realm statistics rendered');
  const facts=await page('return {current:document.querySelector(".r1-realm-current").textContent,totals:document.querySelector(".r1-realm-totals").textContent,note:document.querySelector(".r1-realm-stats-note").textContent};');
  assert(facts.current.includes('凡界') && facts.totals.includes('上界') && facts.note.includes('实体'));
  for (const key of ['place','journal','gua','yi']) {
    await click('#r1VolumeTab-' + key);
    assert(await page('return document.querySelector("#r1Volume-' + key + '").hidden===false;'));
  }
  await shot('shelf');
  pass('four volumes and explicit realm scope',facts);
  await maybeClick('#inkExperienceClose');
  if(run.renderer === 'three') {
    for(const plane of ['upper','nether','mortal']) {
      await click('[data-realm-plane="' + plane + '"]');
      await wait('return inkbox.render3d.renderer.activePlane===' + JSON.stringify(plane) + ';','real plane switch');
    }
    pass('read-only three-realm controls');
  }
}
async function naturalAfterlife() {
  await maybeClick('[data-action="close-guide"]');
  await click('#r1VolumeTab-yi');
  await click('#r1Volume-yi > .r1-observation-disclosure > summary');
  if(!await visible('#inkBtnNecroImportance')) await click('[data-sec-key="史册"]');
  await click('#inkBtnNecroImportance');
  const pair=await page(`const {currentGhostOf}=await import('./src/inkbox/sim/watch.js');
    for(const row of document.querySelectorAll('#inkNecrology [data-dead]')){
      const id=Number(row.dataset.dead),dead=inkbox.world.dead.find(entry=>entry.id===id);
      const ghost=currentGhostOf(inkbox.world,'mortal:'+id,dead);
      if(ghost)return {id,deathDay:dead.died,ghostId:ghost.id,route:ghost.ghostOf.route};
    }
    return null;`);
  assert(pair,'natural formal archive offers a proven mortal death and present ghost');
  await click('[data-dead=' + JSON.stringify(String(pair.id)) + ']');
  await wait('return inkbox.g1.current()?.identity.key===' + JSON.stringify('mortal:'+pair.id) + ';','original mortal archive opens');
  await click('#inkPersonDetail [data-g1-action="expand"]');
  const archiveCount=await page('return document.querySelectorAll(".g1-biography__entries>li").length;');
  assert(archiveCount>0,'the original mortal archive actually retains readable life events');
  await shot('original-mortal-biography');
  await clickText('.g1-mingpu:not([hidden])','返回速览');
  const before=await page('return inkbox.render3d.renderer.cameraRig.observationView();');
  await click('#inkPersonDetail [data-g1-afterlife]');
  await wait('return inkbox.render3d.renderer.activePlane==="nether"&&inkbox.g1.current()?.identity.key==='
    + JSON.stringify('nether:'+pair.ghostId) + ';','exact ghost opens in the real Nether render plane');
  const reciprocal=await page('return document.querySelector("#inkPersonDetail [data-g1-afterlife]").textContent;');
  assert.equal(reciprocal,'查看凡界生平');
  await click('#inkPersonDetail [data-g1-action="expand"]');
  await wait('return !!document.querySelector(".g1-mingpu:not([hidden]) .g1-biography");','Nether biography is readable');
  const coverage=await page('return document.querySelector(".g1-biography__coverage").textContent;');
  await shot('natural-nether-biography');
  await clickText('.g1-mingpu:not([hidden])','返回速览');
  await click('.r1-observation-back');
  await wait('return inkbox.render3d.renderer.activePlane==="mortal"&&inkbox.g1.current()?.identity.key==='
    + JSON.stringify('mortal:'+pair.id) + ';','observation return restores the original archive and realm');
  const after=await page('return inkbox.render3d.renderer.cameraRig.observationView();');
  assert.equal(after.zoom,before.zoom);
  for(const key of ['position','target']) after[key].forEach((value,index)=>assert(Math.abs(value-before[key][index])<1e-5));
  await click('.r1-observation-back');
  assert(await page('return !document.querySelector("#r1Volume-yi").hidden&&document.querySelector("#r1Volume-yi .r1-observation-disclosure").open;'));
  pass('natural mortal death, exact Nether identity, biography and camera return',{...pair,archiveCount,coverage,before,after});
}
async function realOwnedCoverage() {
  await maybeClick('[data-action="close-guide"]');
  await click('#inkGroups [data-group="dao"]');
  await click('#inkTools [data-tool="heaven-law"]');
  await selectValue('[data-law-field="radius"]','8');
  await click('#r1CanvasArts .r1-arts-close');
  const line=await page(`const k=inkbox,w=k.world,{accessBounds}=await import('./src/inkbox/core/mapAccess.js'),bounds=accessBounds(w);
    const l=w.leylines.find(l=>l.strength>0&&w.factions.some(f=>f.leylines.includes(l.id))
      && l.x>=bounds.x0+8&&l.y>=bounds.y0+8&&l.x<=bounds.x1-8&&l.y<=bounds.y1-8);
    if(!l)throw Error('No productive real owned line');
    window.__v03Line={id:l.id,x:l.x,y:l.y};
    k.camera.focusOn(l.x,l.y,{zoom:8,duration:.15});return window.__v03Line;`);
  await wait('return !inkbox.camera.transition;','Canvas focus transition completed');
  const center=await page(`const k=inkbox,w=k.world,l=window.__v03Line;
    const r=k.canvas.getBoundingClientRect(), [sx,sy]=k.camera.tileScreen(l.x,l.y,w.height[w.idx(Math.floor(l.x),Math.floor(l.y))]);
    for(const dy of [0,-4,4,-8,8,-16,16,-32,32]) {
      const x=r.x+sx,y=r.y+sy+dy,picked=k.camera.pick(sx,sy+dy,w);
      if(Math.hypot(picked.x-l.x,picked.y-l.y)<=4 && document.elementFromPoint(x,y)===k.canvas)
        return {x,y,picked,usable:true};
    }
    return {usable:false};`);
  assert(center.usable,'actual productive location is available for native Canvas input');
  await browser.mouseMove(center.x,center.y);
  await wait('return /有主可收益 [1-9]/.test(document.querySelector("#inkHeavenLawPreview")?.textContent);','advice reports observed owned leyline');
  const facts=await page('return {text:document.querySelector("#inkHeavenLawPreview").textContent,records:inkbox.world.heavenLaws?.entries.length??0};');
  assert(facts.text.includes('关联宗门')&&/关联宗门 [1-9]/.test(facts.text)&&facts.records===0);
  await shot('owned-leyline-preview');
  await browser.click(center.x,center.y);
  await wait('return inkbox.world.heavenLaws?.entries.length===1;','real map click applies exactly one law');
  const result=await page('return {record:inkbox.world.heavenLaws.entries.at(-1),receipt:inkbox.lastCommandReceipt?.ok};');
  assert(result.receipt&&result.record.observations[0].sectCount>0,'formal sample independently confirms an associated sect');
  pass('owned leyline and beneficiary sect are verified by formal placement',{line,facts,result});
}
async function safetyPanel() {
  await click('.ink-storage-panel > summary');
  await wait('return document.querySelector("#inkStorageStatus").textContent.includes("当前站点");','storage capability status available');
  const facts=await page('return document.querySelector("#inkStorageStatus").textContent;');
  assert(facts.includes('大世界') && facts.includes('导出'));
  const bounds=await page(`const pane=document.querySelector('#inkStorageStatus'), backup=document.querySelector('#inkStorageFileBackup');
    const {left,right,top,bottom}=pane.getBoundingClientRect(), r=backup.getBoundingClientRect();
    const backupReachable=backup.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
    return {left,right,top,bottom,width:innerWidth,height:innerHeight,backupReachable};`);
  assert(bounds.left>=0 && bounds.right<=bounds.width && bounds.top>=0 && bounds.bottom<=bounds.height
    && bounds.backupReachable,'complete backup guidance and button fit inside the actual viewport');
  await shot('storage');
  await click('.ink-storage-panel > summary');
  pass('large-world storage guidance is reachable',{text:facts,bounds});
}
async function saveAndExport() {
  const phase = name => { run.phase=name; console.log(run.id + ' PHASE ' + name); write(); };
  phase('capture exact pre-save fingerprint');
  await page(`const {serializeWorld}=await import('./src/inkbox/io/save.js');
    window.__v03SnapshotFingerprint=async()=>{
      const encoded=new TextEncoder().encode(JSON.stringify(serializeWorld(inkbox.world,{}, {runtime:inkbox.captureRuntime()})));
      const digest=await crypto.subtle.digest('SHA-256',encoded);
      return {sha256:[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,'0')).join(''),bytes:encoded.byteLength};
    };return true;`);
  const expected = await page('return await window.__v03SnapshotFingerprint();');
  run.storageExpected=expected; write();
  const prior = await page('return inkbox.qol.slotMeta().slot1?.savedAt ?? null;');
  await page('const el=document.querySelector("#inkSlotSelect");el.value="slot1";el.dispatchEvent(new Event("change",{bubbles:true}));return true;');
  phase('submit official slot save');
  await click('#inkBtnSave'); await maybeClick('#inkConfirmOk');
  await wait('return !inkbox.qol.isBusy("inkBtnSave")&&inkbox.qol.slotMeta().slot1?.savedAt!==' + JSON.stringify(prior) + '&&!document.querySelector("#inkBtnLoad").disabled;','formal slot save',90000);
  phase('submit official slot restore');
  await page('window.__v03Prior=inkbox.world;return true;');
  await click('#inkBtnLoad'); await maybeClick('#inkConfirmOk');
  await wait('return inkbox.world!==window.__v03Prior;','formal slot restore',90000);
  await page('inkbox.setSpeed(0);return true;');
  phase('verify restored exact fingerprint');
  const restored = await page('return await window.__v03SnapshotFingerprint();');
  assert.deepEqual(restored,expected,'complete serialized World and G8 runtime survives slot round trip');
  const downloadPath=fs.mkdtempSync(path.join(out,run.id+'-downloads-'));
  await browser.cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath});
  phase('download official JSON export');
  await click('#inkBtnExport');
  let file;
  for(let attempt=0;attempt<100;attempt++) {
    file=fs.readdirSync(downloadPath).find(name=>name.endsWith('.json'));
    if(file) break;
    await sleep(150);
  }
  assert(file,'formal export produced a downloaded file');
  phase('verify downloaded exact fingerprint');
  const exported=fs.readFileSync(path.join(downloadPath,file));
  const downloaded={sha256:createHash('sha256').update(exported).digest('hex'),bytes:exported.length};
  assert.deepEqual(downloaded,expected,'download matches every serialized byte of complete World and G8 runtime');
  const parsed=JSON.parse(exported.toString('utf8'));
  assert.equal(parsed.v,11); assert.equal(parsed.runtime?.exact,true);
  pass('slot round trip and downloaded exact JSON',{filename:file,expected,restored,downloaded});
}
async function quotaProtection() {
  await page(`const el=document.querySelector('#inkSlotSelect');
    el.value='slot1';el.dispatchEvent(new Event('change',{bubbles:true}));return true;`);
  await click('#inkBtnSave');await maybeClick('#inkConfirmOk');
  await wait('return !inkbox.qol.isBusy("inkBtnSave")&&!document.querySelector("#inkBtnLoad").disabled;','previous slot copy saved',90000);
  await page(`const {readSlot}=await import('./src/inkbox/io/slotBackend.js');
    const before=await readSlot('slot1');if(!before)throw Error('Previous slot absent');
    window.__v03Quota={world:inkbox.world,prior:before,put:IDBObjectStore.prototype.put};
    IDBObjectStore.prototype.put=function(...args){
      if(this.name==='slots')throw new DOMException('Injected isolated slot quota failure','QuotaExceededError');
      return window.__v03Quota.put.apply(this,args);
    };return true;`);
  try {
    await click('#inkBtnSave');await maybeClick('#inkConfirmOk');
    await wait('return !inkbox.qol.isBusy("inkBtnSave")&&document.querySelector("#inkStorageStatus").textContent.includes("浏览器保存失败");','player sees the actual failed write',90000);
    const check=await page(`const {readSlot}=await import('./src/inkbox/io/slotBackend.js'), saved=await readSlot('slot1');
      return {sameWorld:inkbox.world===window.__v03Quota.world,oldCopy:saved===window.__v03Quota.prior,
        priorBytes:typeof saved==='string'?saved.length:null,
        status:document.querySelector('#inkStorageStatus').textContent,
        opened:document.querySelector('.ink-storage-panel').open};`);
    assert(check.sameWorld&&check.oldCopy&&check.opened&&check.priorBytes>0);
    await shot('quota-failure-preserves-slot');
    const downloadPath=fs.mkdtempSync(path.join(out,'quota-backup-'));
    await browser.cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath});
    await click('#inkStorageFileBackup');
    let name;
    for(let i=0;i<100&&!name;i++){name=fs.readdirSync(downloadPath).find(x=>x.endsWith('.json'));if(!name)await sleep(150);}
    assert(name,'a real backup file downloads despite the injected slot failure');
    const exported=JSON.parse(fs.readFileSync(path.join(downloadPath,name),'utf8'));
    assert.equal(exported.day,fixture.day);assert.equal(exported.seed,fixture.seed);assert.equal(exported.runtime?.exact,true);
    pass('actual quota message, previous slot retained, file backup reachable',{...check,name});
  } finally {
    await page('IDBObjectStore.prototype.put=window.__v03Quota.put;delete window.__v03Quota;return true;');
  }
}
try {
  server=await launchOwnedServer({root:process.cwd()}); report.server=server.identity;
  for(const id of selected) {
    run={id,...cases.get(id),checks:[],controls:[],screenshots:[]};report.runs.push(run);write();
    browser=await launch({browser:findEdge(),gpu:true,width:run.width,height:run.height,
      url:server.url+'/inkbox.html'+(run.renderer==='three'?'?renderer=3d':'')});
    await wait('return !!window.inkbox?.v02;','official page boot',60000);
    if(run.renderer==='three') await wait('return !!inkbox.render3d?.active;','Three runtime active',60000);
    if(run.creation) { await creationViewport(); }
    else if(run.newWorld) await newWorldPath();
    else await importFixture();
    run.engine=await page('const gpu=inkbox.render3d?.renderer?.gpu,gl=gpu?.getContext(),ext=gl?.getExtension("WEBGL_debug_renderer_info");return {userAgent:navigator.userAgent,gpu:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)};');
    if(run.renderer==='three') assert(run.engine.gpu&&!/swiftshader|software|basic render/i.test(run.engine.gpu),'hardware WebGL renderer');
    if(!run.creation) {
      if(run.history) await naturalAfterlife();
      else if(run.coverage) await realOwnedCoverage();
      else if(!run.newWorld) { await shelfAndRealm(); await safetyPanel(); }
    }
    if(run.storage) await saveAndExport();
    if(run.quota) await quotaProtection();
    const layout=await page('return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth};');
    assert(layout.scrollWidth <= layout.width+1,'no document horizontal overflow');
    run.errors=browser.errors(); assert.deepEqual(run.errors,[]);
    run.cleanup=await browser.close();browser=null;assert(run.cleanup.complete,'owned browser cleanup');
    run.pass=true;write();
  }
  report.pass=true;
} catch(error) {
  report.error=error.stack;process.exitCode=1;
  if(browser){run.errors=browser.errors();await shot('failure').catch(()=>{});}
} finally {
  if(browser) { run.cleanup=await browser.close();browser=null; }
  if(server?.child.exitCode===null&&server.child.signalCode===null) {
    const exited=new Promise(resolve=>server.child.once('exit',resolve));server.child.kill();await exited;
  }
  report.finished=new Date().toISOString();write();
  console.log(JSON.stringify({pass:report.pass,out,error:report.error}));
}
