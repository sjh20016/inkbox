import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { findEdge, launch, sleep } from './cdp.mjs';
import { launchOwnedServer } from './inkbox-owned-server.mjs';

const out = path.resolve(process.env.INKBOX_V02_REPORT_DIR || 'reports/local/v02/browser');
const requested = new Set(process.argv.slice(2));
const matureFiles = (process.env.INKBOX_V02_MATURE || '').split(';').filter(Boolean).map(file => path.resolve(file));
const matrix = [[1366, 900], [960, 800], [680, 720], [390, 844]]
  .flatMap(([width, height]) => ['canvas', 'three'].map(renderer => ({ width, height, renderer, label: `${width}-${renderer}` })));
matrix.push({ width: 1366, height: 900, renderer: 'canvas', label: 'origins' });
if (matureFiles.length) matrix.push({ width: 1366, height: 900, renderer: 'three', label: 'mature' });
if (requested.has('expanse')) for (const renderer of ['canvas', 'three']) {
  matrix.push({ width: 1366, height: 900, renderer, label: `expanse-${renderer}` });
}
fs.mkdirSync(out, { recursive: true });
const report = { started: new Date().toISOString(), passed: false, runs: [], gpuRequested: process.env.INKBOX_V02_GPU !== '0' };
const server = await launchOwnedServer({ root: process.cwd() });
let browser, run;

const page = code => browser.js(`return (async()=>{${code}})();`, { timeoutMs: 90000 });
const waitFor = async (code, label, timeoutMs = 22000) => {
  assert(await browser.waitFor(code, { timeoutMs }), label);
};
const visible = selector => page(`const e=document.querySelector(${JSON.stringify(selector)});return !!e?.getClientRects().length;`);
async function click(selector) {
  const point = await page(`const e=document.querySelector(${JSON.stringify(selector)});
    if(!e?.getClientRects().length||e.disabled)throw Error('Unavailable: '+${JSON.stringify(selector)});
    e.scrollIntoView({block:'nearest'});await new Promise(requestAnimationFrame);
    const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);
    return {x,y,covered:!e.contains(hit),target:hit?.outerHTML.slice(0,160)};`);
  assert(!point.covered, `${selector} covered by ${point.target}`);
  await browser.click(point.x, point.y);
  (run.controls ||= []).push(selector);
}
async function optionallyClick(selector) { if (await visible(selector)) await click(selector); }
async function select(selector, value) {
  await waitFor('return !!document.querySelector('+JSON.stringify(selector)+')?.getClientRects().length;','select control becomes visible '+selector);
  await page(`const e=document.querySelector(${JSON.stringify(selector)});
    if(!e?.getClientRects().length)throw Error('Unavailable select '+${JSON.stringify(selector)});
    e.value=${JSON.stringify(String(value))};
    if(!e.value)throw Error('Unknown option');
    e.dispatchEvent(new Event('change',{bubbles:true}));return true;`);
}
function pass(name, facts = {}) { run.checks.push({ name, facts }); console.log(`${run.label} · ${name}`); }
async function screenshot(name) { return browser.screenshot(path.join(out, `${run.label}-${name}.png`)); }
async function pause() {
  if (await page('return inkbox.speedIndex!==0;')) await click('#inkBtnPause');
}
async function measureView(label, windowMs = 1600) {
  const before = await browser.cdp.send('Runtime.getHeapUsage');
  const result = await page(`const k=inkbox,times=[],js=[],startDay=k.world.day,original=k.frame;
    const start=performance.now();k.frame=function(t){const at=performance.now();
      try{return original.call(this,t);}finally{times.push(t);js.push(performance.now()-at);}};
    try{await new Promise(resolve=>setTimeout(resolve,${windowMs}));}finally{k.frame=original;}
    const elapsed=performance.now()-start,gpu=k.render3d?.renderer?.gpu;
    return {elapsed,startDay,endDay:k.world.day,intervals:times.slice(1).map((t,i)=>t-times[i]),js,
      gpu:gpu?.info&&{geometries:gpu.info.memory.geometries,textures:gpu.info.memory.textures,calls:gpu.info.render.calls},
      gpuTimerAvailable:!!gpu?.getContext().getExtension('EXT_disjoint_timer_query_webgl2')};`);
  const after = await browser.cdp.send('Runtime.getHeapUsage');
  assert(result.intervals.length > 0, `${label} sampled real frames`);
  pass(label, { ...result, heapBytes: [before.usedSize, after.usedSize] });
}
async function create(scenario = 'two-sects', preset = 'medium') {
  if (!await visible('[data-action="open-create"]')) await click('#inkBtnMenu');
  await click('[data-action="open-create"]');
  await select('#inkCreationMenu [data-creation-scenario]', scenario);
  await select('#inkCreationMenu select:has(option[value="expanse"])', preset);
  await page(`const e=document.querySelector('#inkCreationMenu input[aria-label="世界种子"]');
    e.value='123456';e.dispatchEvent(new Event('input',{bubbles:true}));window.__v02Prior=inkbox.world;return true;`);
  await click('#inkCreationMenu .g2-creation__page:not([hidden]) button[type="submit"]');
  await optionallyClick('#inkConfirmOk');
  await waitFor('return inkbox.world!==window.__v02Prior&&inkbox.world.seed===123456;', 'real creation replaced World');
  await pause();
  await optionallyClick('[data-action="close-guide"]');
}
async function chooseLaw(type = 'tide') {
  const three = await page('return !!inkbox.render3d?.active;');
  await click(three ? '[data-r1-group="dao"]' : '#inkGroups [data-group="dao"]');
  await click(three ? '[data-native-mode="heaven-law"]' : '#inkTools [data-tool="heaven-law"]');
  await select('[data-law-field="type"]', type);
  await select('[data-law-field="radius"]', 8);
  await select('[data-law-field="level"]', 2);
  await select('[data-law-field="durationYears"]', 30);
  await screenshot('law-chooser');
  await click(three ? '#r1NativeArts .r1-arts-close' : '#r1CanvasArts .r1-arts-close');
}
async function plotMap() {
  const location = await page(`const k=inkbox,w=k.world,{accessBounds}=await import('./src/inkbox/core/mapAccess.js');
    const b=accessBounds(w), cx=Math.floor((b.x0+b.x1)/2), cy=Math.floor((b.y0+b.y1)/2);
    const viable=p=>p.x>=b.x0+9&&p.x<=b.x1-9&&p.y>=b.y0+9&&p.y<=b.y1-9;
    let p;
    for(const person of w.entities){
      if(p||!(person.hp>0&&person.level>0))continue;
      const line=w.leylines.find(line=>Math.hypot(person.x-line.x,person.y-line.y)<=12
        && viable({x:(person.x+line.x)/2,y:(person.y+line.y)/2}));
      if(line)p={x:Math.round((line.x+person.x)/2),y:Math.round((line.y+person.y)/2)};
    }
    p ||= w.leylines.find(viable)||{x:cx,y:cy};
    window.__v02Point={x:p.x,y:p.y};
    if(k.render3d?.active)k.render3d.renderer.focusOn(p.x,p.y,{duration:.12},'mortal');
    else k.camera.focusOn(p.x,p.y,{duration:.12,zoom:8});
    return window.__v02Point;`);
  await waitFor('return inkbox.render3d?.active ? !inkbox.render3d.renderer.cameraRig.focus : !inkbox.camera.transition;','map focus transition completed');
  const point = await page(`const k=inkbox,w=k.world,p=window.__v02Point;let x,y,canvas=k.canvas;
    if(k.render3d?.active){const c=k.render3d.projectSettlementAnchor(p);x=c.x;y=c.y;canvas=k.render3d.canvas;}
    else [x,y]=k.camera.tileScreen(p.x,p.y,w.height[w.idx(Math.floor(p.x),Math.floor(p.y))]);
    const r=canvas.getBoundingClientRect();x+=r.left;y+=r.top;
    const hit=document.elementFromPoint(x,y);return {x,y,target:hit?.id||hit?.className,hit:hit===canvas};
  `);
  assert(point.hit, `official map hit obstruction: ${point.target} at ${JSON.stringify(location)}`);
  return point;
}
async function selectObservation(layer) {
  const control = await page('const r=document.querySelector("#inkEyeMode").getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};');
  await browser.mouseMove(control.x,control.y);
  await select('#inkEyeMode', layer);
  await waitFor(`return inkbox.v02.mode===${JSON.stringify(layer)}&&document.querySelector('#inkEyeLayer').hidden===${layer === 'scenery'};`, 'map layer was painted');
}
async function openShelf(volume = 'yi') {
  if (!await visible('#r1VolumeTab-yi')) await click('#inkExperienceOpen');
  await click('#r1VolumeTab-' + volume);
}
async function saveReload() {
  const expected = await page('return {day:inkbox.world.day,seed:inkbox.world.seed};');
  const previousWrite = await page('return inkbox.qol.slotMeta().slot1?.savedAt ?? null;');
  await select('#inkSlotSelect', 'slot1');
  await click('#inkBtnSave');
  if (await page('return inkbox.qol.confirmOpen();')) await click('#inkConfirmOk');
  await waitFor(`const meta=inkbox.qol.slotMeta().slot1;return !inkbox.qol.isBusy('inkBtnSave')
    && !document.querySelector('#inkBtnLoad').disabled
    && meta?.day===${Math.floor(expected.day)}&&meta?.seed===${expected.seed}
    && meta?.savedAt!==${previousWrite};`, 'formal save slot has the current world');
  const storage = await page(`const {readSlot,storageCapabilities}=await import('./src/inkbox/io/slotBackend.js');
    const encoded=await readSlot('slot1');
    return {backend:storageCapabilities().backend,slotBytes:typeof encoded==='string'?new TextEncoder().encode(encoded).length:encoded?.byteLength};`);
  assert(storage.slotBytes > 0);
  await page('window.__v02Prior=inkbox.world;return true;');
  await click('#inkBtnLoad'); await optionallyClick('#inkConfirmOk');
  await waitFor('return inkbox.world!==window.__v02Prior;', 'real slot load replaced world');
  await pause();
  assert.deepEqual(await page('return {day:inkbox.world.day,seed:inkbox.world.seed};'), expected);
  return storage;
}
async function activeLaw(type) {
  await chooseLaw(type);
  const point = await plotMap();
  if (await page('return !!document.querySelector("#inkHeavenLawPreview");')) {
    await browser.mouseMove(point.x,point.y);
    await waitFor('const preview=document.querySelector("#inkHeavenLawPreview");return preview.getClientRects().length&&preview.textContent.includes("关联宗门");','formal map overlay reports coverage');
    assert(await page('return !inkbox.world.heavenLaws;'),'hover preview leaves authority unchanged');
    const coverage=await page('return document.querySelector("#inkHeavenLawPreview").textContent;');
    assert(/生灵 [1-9]|灵脉 [1-9]/.test(coverage),'two-sect world targets actual local objects');
    pass('天宪落笔预览 · 实际覆盖对象', coverage);
    await screenshot('law-preview');
  }
  await browser.mouseDown(point.x, point.y); await browser.mouseMove(point.x + 32, point.y);
  await browser.mouseUp(point.x + 32, point.y);
  assert(await page('return !inkbox.world.heavenLaws;'), 'short-click power cancels after a drag');
  await browser.click(point.x, point.y);
  const result = await page(`const w=inkbox.world,{heavenLawFactorAt}=await import('./src/inkbox/sim/heavenLaws.js');
    const law=w.heavenLaws?.entries.at(-1);return law&&{law,factor:heavenLawFactorAt(w,law.x,law.y),receipt:inkbox.lastCommandReceipt?.ok};`);
  assert(result?.receipt && result.law.type === type && result.law.status === 'active', 'map click committed correct law');
  assert.equal(result.factor, type === 'tide' ? 1.25 : .75);
  pass('短点击施行真实天宪，拖动取消', result);
  return result;
}
async function verifyFoundingNews() {
  if (!await page('return !!document.querySelector("#r1FirstObservation");')) return;
  await openShelf();
  const records = await page(`return inkbox.world.milestones.filter(row=>row.kind==='sect'&&row.ref?.kind==='faction')
    .map(row=>({id:row.ref.id,founder:row.actorRef?.id}));`);
  assert.equal(records.length,2,'both real founding events are recorded');
  const found = [];
  for (let index=0; index<2; index++) {
    const selector = '[data-news-inspect^="sect:"]';
    await page(`const buttons=document.querySelectorAll('${selector}');buttons[${index}].id='v03CurrentFounding';return true;`);
    await click('#v03CurrentFounding');
    const id = await page('const p=document.querySelector("#inkInspect.on");return p?.dataset.subjectKind==="faction" ? Number(p.dataset.subjectId) : 0;');
    const record = records.find(row=>row.id===id);
    assert(record&&!found.includes(id), 'news opens its distinct exact sect');
    await click('#inkInspect.on [data-inspect-related]');
    const actor=await page('return inkbox.g1.current()?.identity.id;');
    assert.equal(actor,record.founder,'inspected founder matches the formal actor');
    await click('.r1-observation-back');
    assert(await page('return document.querySelector("#inkInspect.on")?.dataset.subjectKind==="faction";'));
    await click('.r1-observation-back');
    assert(await page('return !document.querySelector("#r1Volume-yi").hidden;'));
    await page('document.querySelector("#v03CurrentFounding")?.removeAttribute("id");return true;');
    found.push(id);
  }
  pass('两条真实创宗近讯 · 原宗门、开宗者和两次返回', {records});
}
async function verifyReadOnly() {
  await page(`const s=await import('./src/inkbox/io/save.js');window.__v02Snapshot=()=>JSON.stringify(s.serializeWorld(inkbox.world,{}, {runtime:inkbox.captureRuntime()}));window.__v02Before=window.__v02Snapshot();return true;`);
  for (const mode of ['factions', 'qi', 'scenery', 'qi']) await selectObservation(mode);
  assert(await page('return window.__v02Before===window.__v02Snapshot();'), 'actual eye changes preserve complete saved World and G8 runtime');
  pass('实机切图层保持权威和 RNG 一致');
}
async function verifyUndo() {
  const three = await page('return !!inkbox.render3d?.active;');
  await click(three ? '[data-r1-group="terrain"]' : '#inkGroups [data-group="terrain"]');
  await click(three ? '[data-native-mode="raise"]' : '#inkTools [data-tool="raise"]');
  await click(three ? '#r1NativeArts .r1-arts-close' : '#r1CanvasArts .r1-arts-close');
  const point = await plotMap();
  await page('window.__v021Height=inkbox.world.height.slice();return true;');
  await browser.mouseDown(point.x, point.y);
  await browser.mouseMove(point.x+18, point.y);
  await browser.mouseUp(point.x+18, point.y);
  await waitFor('return inkbox.world.height.some((v,i)=>v!==window.__v021Height[i]);','normal terrain stroke commits');
  await page('window.__v021AfterStroke=inkbox.world.height.slice();return true;');
  await browser.key('z',2);
  assert(await page('return inkbox.world.height.every((v,i)=>v===window.__v021AfterStroke[i]);'),
    'product keeps its established Ctrl+Z policy for committed strokes');
  pass('真实抬山及已提交笔画的 Ctrl+Z 保留策略');
}
async function playDesktop(law) {
  const storage = await saveReload();
  assert(await page(`return inkbox.world.heavenLaws?.entries.some(row=>row.id===${law.id}&&row.status==='active');`));
  await openShelf();
  await waitFor('return !!document.querySelector("[data-news-inspect]");', 'heaven law is discoverable in world news');
  await click('[data-news-inspect^="law:"]');
  await optionallyClick('#inkInspectClose');
  await optionallyClick('#inkExperienceClose');
  const startDay = await page('return inkbox.world.day;');
  await click('#inkSpeedBar [data-speed="5"]');
  await waitFor(`return inkbox.world.day>=${startDay+360};`, 'flight speed reaches the one-year revisit boundary', 300000);
  await pause();
  await openShelf('journal');
  if (!await page('return document.querySelector("#inkJournal").open;')) await click('#inkJournalTitle');
  if (!await page(`return !!document.querySelector('#inkLawJournal details[data-law-id="${law.id}"][open]');`))
    await click(`#inkLawJournal [data-law-id="${law.id}"] summary`);
  await waitFor('return document.querySelector("#inkLawJournal details[open]")?.textContent.includes("有效修炼");', 'handbook revisit is readable');
  await screenshot('law-journal');
  await click(`#inkLawJournal [data-law-end="${law.id}"]`);
  assert(await page(`return inkbox.world.heavenLaws.entries.find(item=>item.id===${law.id})?.status==='ended';`));
  pass('活动态存读，真实近讯定位，游戏内加速一年，手札解除和留档', storage);
  await optionallyClick('#inkExperienceClose');
  await saveReload();
  assert(await page(`return inkbox.world.heavenLaws.entries.find(item=>item.id===${law.id})?.status==='ended';`));
  await click('#inkBtnDeleteSlot');
  await click('#inkConfirmOk');
  await waitFor('return document.querySelector("#inkBtnLoad").disabled&&document.querySelector("#inkBtnDeleteSlot").disabled;',
    'deleted slot actions are disabled');
  pass('已结束法则存读，实际删槽确认与空槽反馈');
}
async function loadMature(file) {
  await page('window.__v02Prior=inkbox.world;return true;');
  await browser.cdp.send('Page.setInterceptFileChooserDialog', { enabled: true });
  await click('#inkBtnImport');
  await optionallyClick('#inkConfirmOk');
  await waitFor('return !!inkbox.importRequest;', 'formal import picker opened');
  const { root } = await browser.cdp.send('DOM.getDocument', { depth: 0 });
  const { nodeId } = await browser.cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#inkImportFile' });
  await browser.cdp.send('DOM.setFileInputFiles', { nodeId, files: [file] });
  const loaded = await browser.waitFor('return inkbox.world!==window.__v02Prior&&!inkbox.qol.isBusy("inkBtnImport");', { timeoutMs: 25000 });
  assert(loaded, `formal mature exact checkpoint import: ${JSON.stringify(await page('return {toast:inkbox.toast,files:document.querySelector("#inkImportFile").files.length,requested:!!inkbox.importRequest,day:inkbox.world.day};'))}`);
  await pause();
}
async function playMature() {
  await optionallyClick('#inkCreationMenu.on .g2-creation__close');
  await pause();
  for (const file of matureFiles) {
    await loadMature(file);
    const facts=await page('const w=inkbox.world;return {day:w.day,people:w.entities.length,history:w.milestones.length,upper:!!w.upper,nether:!!w.nether};');
    assert(facts.day>=36000 && facts.history>0 && facts.upper && facts.nether);
    await selectObservation('factions');
    await screenshot(`mortal-${Math.floor(facts.day / 360)}y`);
    for (const plane of ['upper', 'nether', 'mortal']) {
      await click(`[data-realm-plane="${plane}"]`);
      await waitFor(`return inkbox.render3d.renderer.activePlane===${JSON.stringify(plane)};`, 'real read-only realm switch');
    }
    await click('#inkRender3DTools [data-action="toggle"]');
    await waitFor('return !inkbox.render3d.active;', 'mature Three to Canvas');
    await click('#r1CanvasView > button');
    await waitFor('return inkbox.render3d.active;', 'mature Canvas to Three');
    await activeLaw('tide');
    const saved = await saveReload();
    await click('#inkSpeedBar [data-speed="5"]');
    await waitFor(`return inkbox.world.day>${facts.day+1};`, 'mature reload resumes time', 45000);
    await pause();
    pass('成熟三界旧卷眼图、切界、天宪、存读和续玩', { ...facts, ...saved });
  }
}
async function openObservedPerson() {
  await click('#inkGroups [data-group="view"]'); await click('#inkTools [data-tool="inspect"]');
  await click('#r1CanvasArts .r1-arts-close');
  const person = await page(`const k=inkbox,w=k.world;
    const eligible=e=>e.hp>0&&['human','cultivator'].includes(e.sp)&&k.camera.canAccess(e.x,e.y)
      && !w.villages.some(v=>Math.hypot(v.x-e.x,v.y-e.y)<2.5);
    const p=w.entities.find(e=>eligible(e)&&e.relations?.size)||w.entities.find(eligible);
    if(!p)throw Error('No natural subject');window.__v02Observed=p;
    k.camera.focusOn(p.x,p.y,{duration:.12,zoom:9});return {id:p.id,name:p.name,relations:p.relations?.size||0};`);
  await sleep(450);
  const point = await page(`const k=inkbox,w=k.world,p=window.__v02Observed,r=k.canvas.getBoundingClientRect(),i=w.idx(Math.floor(p.x),Math.floor(p.y));
    const [x,y]=k.camera.tileScreen(p.x,p.y,w.height[i]);return {x:r.x+x,y:r.y+y};`);
  await browser.click(point.x, point.y);
  if (await visible('#inkG1Candidates')) {
    const option = await page(`const e=document.querySelector('#inkG1Candidates');return [...e.options].find(o=>o.text.includes(${JSON.stringify(person.name)}))?.value||e.value;`);
    await select('#inkG1Candidates', option);
    await click('#inkG1OpenCandidate');
  }
  if (!(await visible('#inkPersonDetail.on [data-eye-anchor]'))) {
    await optionallyClick('#inkInspect.on [data-inspect-related]');
  }
  await waitFor('return !!document.querySelector("#inkPersonDetail.on [data-eye-anchor]");', 'official person card can launch the relationship map');
  const actual = await page('return inkbox.g1.current()?.identity;');
  await measureView('暂停，真实人物命簿打开');
  await optionallyClick('#inkPersonDetail [data-g1-action="watch"]');
  await click('#inkPersonDetail [data-eye-anchor]');
  await waitFor('return inkbox.v02.mode==="bonds"&&!document.querySelector("#inkEyeBonds").hidden;', 'pin the observed identity after closing the book');
  await click('#inkEyeBonds summary');
  await screenshot('bonds');
  pass('记挂与因缘法眼沿现有真实人物命簿进入', { selected: actual, intended: person });
}
async function playOrigins() {
  for (const scenario of ['classic', 'living-land', 'mountain-sea']) {
    await create(scenario);
    const facts = await page(`const w=inkbox.world;return {day:w.day,w:w.w,h:w.h,entities:w.entities.length,
      villages:w.villages.length,sites:w.sites.length};`);
    if (scenario === 'living-land') assert(facts.villages >= 3);
    if (scenario === 'mountain-sea') assert(facts.sites >= 2);
    pass(`正式菜单创世 ${scenario}`, facts);
  }
  await page('for(let i=0;i<32;i++)inkbox.advanceDays(30);return true;');
  await openObservedPerson();
}

async function playExpanse() {
  await create('two-sects', 'expanse');
  const size = await page('return [inkbox.world.w,inkbox.world.h];');
  assert.deepEqual(size, [512, 320]);
  await measureView('广境暂停，山河本相');
  await selectObservation('qi');
  await measureView('广境暂停，灵机观照');
  await screenshot('qi');
  const saved = await saveReload();
  assert.deepEqual(await page('return [inkbox.world.w,inkbox.world.h];'), size);
  pass('512×320 广境新局、图层与正式槽位完整重载', { size, ...saved });
  await selectObservation('qi');
  await click('#inkSpeedBar [data-speed="2"]');
  await measureView('广境常速，灵机观照');
  await pause();
}

try {
  for (const candidate of matrix) {
    if (requested.size && !requested.has(candidate.label)
      && !(requested.has('expanse') && candidate.label.startsWith('expanse-'))) continue;
    run = { ...candidate, checks: [] }; report.runs.push(run);
    browser = await launch({ browser: findEdge(), width: run.width, height: run.height, gpu: report.gpuRequested,
      url: server.url + '/inkbox.html' + (run.renderer === 'three' ? '?renderer=3d' : '') });
    await waitFor(`return !!window.inkbox?.v02&&(${run.renderer !== 'three'}||!!inkbox.render3d?.active);`, 'official product and renderer started', 55000);
    run.engine = await page(`const gpu=inkbox.render3d?.renderer?.gpu,gl=gpu?.getContext();
      const ext=gl?.getExtension('WEBGL_debug_renderer_info');
      return {browser:navigator.userAgent,renderer:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),calls:gpu?.info.render.calls};`);
    if (run.renderer === 'three') assert(run.engine.calls > 0, 'actual WebGL draw calls');
    if (run.label === 'mature') await playMature();
    else if (run.label === 'origins') await playOrigins();
    else if (run.label.startsWith('expanse-')) await playExpanse();
    else {
      await create();
      if (run.width === 1366) await verifyFoundingNews();
      await selectObservation('qi');
      const { law } = await activeLaw(run.renderer === 'three' ? 'wane' : 'tide');
      await selectObservation('factions'); await screenshot('factions');
      await selectObservation('qi'); await screenshot('qi');
      if (run.width === 1366) { await verifyReadOnly(); await verifyUndo(); await playDesktop(law); }
    }
    run.errors = browser.errors(); assert.deepEqual(run.errors, []);
    run.cleanup = await browser.close(); browser = null;
    assert.equal(run.cleanup.complete, true);
  }
  report.passed = report.runs.length > 0;
} catch (error) {
  report.error = error.stack;
  if (browser) {
    run.errors = browser.errors();
    await screenshot('failed').catch(() => {});
  }
  process.exitCode = 1;
} finally {
  if (browser) await browser.close();
  if (server.child.exitCode === null && server.child.signalCode === null) {
    const exited = new Promise(resolve => server.child.once('exit', resolve));
    server.child.kill(); await exited;
  }
  report.finished = new Date().toISOString();
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, output: out, error: report.error }));
}
