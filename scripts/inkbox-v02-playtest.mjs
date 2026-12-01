import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { findEdge, launch, sleep } from './cdp.mjs';
import { launchOwnedServer } from './inkbox-owned-server.mjs';

const out = path.resolve(process.env.INKBOX_V02_REPORT_DIR || 'reports/local/v02/browser');
const requested = new Set(process.argv.slice(2));
const matureFiles = (process.env.INKBOX_V02_MATURE || '').split(';').filter(Boolean).map(file => path.resolve(file));
const sampleRoot = process.env.INKBOX_OBSERVATION_SAMPLES && path.resolve(process.env.INKBOX_OBSERVATION_SAMPLES);
const matrix = [[1366, 900], [960, 800], [680, 720], [390, 844]]
  .flatMap(([width, height]) => ['canvas', 'three'].map(renderer => ({ width, height, renderer, label: `${width}-${renderer}` })));
matrix.push({ width: 1366, height: 900, renderer: 'canvas', label: 'origins' });
if (matureFiles.length) matrix.push({ width: 1366, height: 900, renderer: 'three', label: 'mature' });
if (sampleRoot) matrix.push({width:1366,height:900,renderer:'canvas',label:'natural-observation'});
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
    function aim(){const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2,hit=document.elementFromPoint(x,y);
      return {x,y,covered:!e.contains(hit),target:hit?.outerHTML.slice(0,160)};}
    e.scrollIntoView({block:'nearest'});await new Promise(requestAnimationFrame);
    const point=aim();
    if(point.covered&&e.closest('.rail.right')){e.scrollIntoView({block:'center'});await new Promise(requestAnimationFrame);return aim();}
    return point;`);
  assert(!point.covered, `${selector} covered by ${point.target}`);
  await browser.click(point.x, point.y);
}
async function optionallyClick(selector) { if (await visible(selector)) await click(selector); }
async function select(selector, value) {
  await page(`const e=document.querySelector(${JSON.stringify(selector)});
    if(!e?.getClientRects().length)throw Error('Unavailable select');
    e.value=${JSON.stringify(String(value))};
    if(!e.value)throw Error('Unknown option');
    e.dispatchEvent(new Event('change',{bubbles:true}));return true;`);
}
function pass(name, facts = {}) { run.checks.push({ name, facts }); console.log(`${run.label} · ${name}`); }
async function screenshot(name) { return browser.screenshot(path.join(out, `${run.label}-${name}.png`)); }
async function recordReading(name, runReading) {
  if (process.env.INKBOX_OBSERVATION_RECORD !== '1') return runReading();
  const frames = [];
  let pending = null;
  const sample = () => {
    if (pending || frames.length >= 100) return;
    pending = browser.cdp.send('Page.captureScreenshot',{format:'jpeg',quality:67})
      .then(({data})=>frames.push(data)).finally(()=>{pending=null;});
  };
  const timer = setInterval(sample,210);
  try { await runReading(); await sleep(520); }
  finally { clearInterval(timer); await pending; }
  assert(frames.length >= 6, 'actual browser transitions were captured');
  const video = await page(`const frames=${JSON.stringify(frames)};
    const get=async data=>{const image=new Image();image.src='data:image/jpeg;base64,'+data;await image.decode();return image;};
    const first=await get(frames[0]),canvas=document.createElement('canvas');
    canvas.width=first.width;canvas.height=first.height;
    const ctx=canvas.getContext('2d'),stream=canvas.captureStream(5),chunks=[];
    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});
    const finished=new Promise(resolve=>recorder.onstop=resolve);
    recorder.ondataavailable=e=>chunks.push(e.data);
    recorder.start();
    for(const frame of frames){ctx.drawImage(await get(frame),0,0);await new Promise(resolve=>setTimeout(resolve,210));}
    recorder.stop();await finished;for(const track of stream.getTracks())track.stop();
    const reader=new FileReader(),loaded=new Promise(resolve=>reader.onload=resolve);
    reader.readAsDataURL(new Blob(chunks,{type:'video/webm'}));await loaded;return reader.result.split(',')[1];`);
  fs.writeFileSync(path.join(out,name+'.webm'),Buffer.from(video,'base64'));
}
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
    const viable=p=>p.x>=b.x0+13&&p.x<=b.x1-13&&p.y>=b.y0+13&&p.y<=b.y1-13&&w.isWalkable(w.idx(p.x,p.y));
    const local=p=>w.entities.some(e=>e.hp>0&&['human','cultivator'].includes(e.sp)&&Math.hypot(e.x-p.x,e.y-p.y)<=8);
    const resident=w.entities.map(e=>({x:Math.floor(e.x),y:Math.floor(e.y)})).find(p=>viable(p)&&local(p));
    const p=w.leylines.find(p=>viable(p)&&local(p))||resident||w.leylines.find(viable)||{x:cx,y:cy};window.__v02Point={x:p.x,y:p.y};
    k.camera.focusOn(p.x,p.y,{duration:.12,zoom:8});return window.__v02Point;`);
  await sleep(520);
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
  await select('#inkEyeMode', layer);
  await waitFor(`return inkbox.v02.mode===${JSON.stringify(layer)}&&document.querySelector('#inkEyeLayer').hidden===${layer === 'scenery'};`, 'map layer was painted');
}
async function openShelf() {
  if (!await visible('#r1VolumeTab-yi')) await click('#inkExperienceOpen');
  await click('#r1VolumeTab-yi');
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
  const slotChars = await page(`const {APP}=await import('./src/inkbox/core/config.js');
    return localStorage.getItem(APP.saveKey+':slot1').length;`);
  await page('window.__v02Prior=inkbox.world;return true;');
  await click('#inkBtnLoad'); await optionallyClick('#inkConfirmOk');
  await waitFor('return inkbox.world!==window.__v02Prior;', 'real slot load replaced world');
  await pause();
  assert.deepEqual(await page('return {day:inkbox.world.day,seed:inkbox.world.seed};'), expected);
  return { slotChars };
}
async function activeLaw(type) {
  await chooseLaw(type);
  const point = await plotMap();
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
async function verifyReadOnly() {
  await page(`const s=await import('./src/inkbox/io/save.js');window.__v02Snapshot=()=>JSON.stringify(s.serializeWorld(inkbox.world,{}, {runtime:inkbox.captureRuntime()}));window.__v02Before=window.__v02Snapshot();return true;`);
  for (const mode of ['factions', 'qi', 'scenery', 'qi']) await selectObservation(mode);
  assert(await page('return window.__v02Before===window.__v02Snapshot();'), 'actual eye changes preserve complete saved World and G8 runtime');
  pass('实机切图层保持权威和 RNG 一致');
}
async function playObservation(law) {
  if (run.width === 1366) await saveReload();
  assert(await page(`return inkbox.world.heavenLaws?.entries.some(row=>row.id===${law.id}&&row.status==='active');`));
  await openShelf();
  await waitFor('return !!document.querySelector("[data-news-inspect]");', 'heaven law is discoverable in world news');
  const news = '[data-news-inspect^="law:"]';
  const currentLaw = `#inkLawJournal [data-law-id="${law.id}"]`;
  await click(news);
  await waitFor('return document.querySelector("#inkLawJournal details[open]")?.textContent.includes("有效修炼");', 'handbook revisit is readable');
  await screenshot('law-journal');
  if (await visible(currentLaw+' [data-law-person]')) {
    const start = await page(`const e=document.querySelector(${JSON.stringify(currentLaw+' [data-law-person]')});
      e.scrollIntoView({block:'nearest'});e.focus({preventScroll:true});return {key:e.dataset.lawPerson,scroll:document.getElementById('inkExperienceRail').scrollTop};`);
    await click(currentLaw+' [data-law-person]');
    await click('#inkPersonDetail [data-g1-action="expand"]');
    await waitFor('return !!document.querySelector(".g1-mingpu:not([hidden]) .g1-biography");','biography is the default reading');
    const mutations = await page(`const b=document.querySelector('.g1-mingpu__body'), observer=new MutationObserver(()=>{});
      observer.observe(b,{subtree:true,attributes:true,childList:true,characterData:true});
      for(let i=0;i<5;i++)inkbox.g1.refresh();
      const result=observer.takeRecords().length;observer.disconnect();return result;`);
    assert.equal(mutations,0,'unchanged active biography and hidden pages do not write to DOM');
    await screenshot('local-biography');
    await browser.key('escape');
    await click('.r1-observation-back');
    const returned = await page(`return {key:document.activeElement.dataset.lawPerson,
      open:document.querySelector(${JSON.stringify(currentLaw)})?.open,scroll:document.getElementById('inkExperienceRail').scrollTop};`);
    assert.equal(returned.key,start.key,'return restores the exact law/person link focus');
    assert(returned.open);
    assert(Math.abs(returned.scroll-start.scroll)<=6, 'return restores the scroll position of the law entry');
    pass('手札到本地人物，再回到原来的按钮和滚动',returned);
  }
  if (run.width === 1366 && await visible(currentLaw+' [data-law-locate]')) {
    await click(currentLaw+' [data-law-locate]');
    assert(await page('return inkbox.observationNavigation.keepsSource("journal");'),
      'the place retains its journal source after a native button click');
    const point=await page(`const canvas=inkbox.render3d?.active?inkbox.render3d.canvas:inkbox.canvas;
      const rect=canvas.getBoundingClientRect(),x=rect.left+rect.width*.45,y=rect.top+rect.height*.4;
      return {x,y,clear:document.elementFromPoint(x,y)===canvas};`);
    assert(point.clear,'the map remains reachable beside the desktop shelf');
    await browser.mouseDown(point.x,point.y,'right');
    const cameraX = await page('return inkbox.camera.x;');
    await browser.cdp.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:point.x+24,y:point.y,buttons:2});
    await browser.mouseUp(point.x+24,point.y,'right');
    if (run.renderer === 'canvas') assert.notEqual(await page('return inkbox.camera.x;'),cameraX,'right drag pans the Canvas map');
    assert(await page('return document.querySelector("#r1VolumeTab-place").getAttribute("aria-selected")==="true";'),
      'right drag stays in place inspection');
    await browser.click(point.x,point.y,'right');
    assert(await page('return document.querySelector("#r1VolumeTab-journal").getAttribute("aria-selected")==="true";'),
      'short right click returns to the law');
    assert(await page('return !!document.activeElement.dataset.lawLocate;'),'return restores the place link focus');
    pass('右键拖动保留此处，短右键返回手札');
  }
  await click(currentLaw+' [data-law-end]');
  assert(await page(`return inkbox.world.heavenLaws.entries.find(item=>item.id===${law.id})?.status==='ended';`));
  await browser.key('escape');
  assert(await page('return document.querySelector("#r1VolumeTab-yi").getAttribute("aria-selected")==="true";'));
  assert(await page('return !!document.activeElement.dataset.newsInspect;'),'news source focus was restored');
  pass('从天下进入同一条手札、解除并返回');
}
async function loadMature(file) {
  await page('window.__v02Prior=inkbox.world;return true;');
  const { root } = await browser.cdp.send('DOM.getDocument', { depth: 0 });
  const { nodeId } = await browser.cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#inkImportFile' });
  await browser.cdp.send('DOM.setFileInputFiles', { nodeId, files: [file] });
  await sleep(450);
  await optionallyClick('#inkConfirmOk');
  await waitFor('return inkbox.world!==window.__v02Prior&&!inkbox.qol.isBusy("inkBtnImport");', 'formal mature exact checkpoint import', 45000);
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
async function playNaturalObservation() {
  await optionallyClick('#inkCreationMenu.on .g2-creation__close');
  for (const age of [10,30]) {
    const file = path.join(sampleRoot,`two-sects-tide-${age}y-v11.json`);
    await loadMature(file);
    const inspect = async () => {
      await openShelf();
      await click('[data-news-inspect^="law:"]');
      await waitFor('return document.querySelector("#inkLawJournal details[open] li")!==null;', 'nav opens exact original law');
      const facts = await page(`const law=inkbox.world.heavenLaws.entries[0],card=document.querySelector('[data-law-id="1"]');
        return {status:law.status,observations:law.observations,visible:card.innerText,focused:document.activeElement.tagName};`);
      assert.equal(facts.focused,'SUMMARY');
      assert.deepEqual(facts.observations.map(row=>row.label),age===10?['start','10y']:['start','10y','30y','ended']);
      assert.match(facts.visible,/各期为同期观测/);
      await screenshot('law-'+age+'y');
      await sleep(700);
      await browser.key('escape');
      pass('真推进存档复核 '+age+' 年天宪',facts);
    };
    if (age === 30) await recordReading('天宪-三十年回访',inspect);
    else await inspect();
  }
  await loadMature(path.join(sampleRoot,'100y-natural-v11.json'));
  await recordReading('江沧云-原物回访',async () => {
    const facts = await page(`const w=inkbox.world,p=w.dead.find(row=>row.id===193);
      const s=await import('./src/inkbox/io/save.js');
      window.__readingSnapshot=()=>JSON.stringify(s.serializeWorld(w,{},{runtime:inkbox.captureRuntime()}));
      window.__readingBefore=window.__readingSnapshot();
      const a=p.relicRefs.find(a=>a.name==='荒兽契骨');
      const holder=w.entities.find(e=>e.artifacts?.some(item=>item.id===a.id));
      const opened=inkbox.g1.open('mortal:'+p.id);
      return {id:p.id,name:p.name,item:a.id,owner:holder?.id,opened:opened.ok};`);
    assert(facts.opened);
    assert.equal(facts.name,'江沧云');
    await click('#inkPersonDetail [data-g1-action="expand"]');
    await select('.g1-biography select','artifact');
    await screenshot('relic-life');
    await sleep(520);
    await click(`[data-biography-link$="death-relic:${facts.item}"]`);
    assert.equal(await page('return document.getElementById("inkInspect").dataset.subjectId;'),String(facts.item));
    await click('#inkInspect .ink-object-stories > button');
    await waitFor('return !!document.querySelector("#inkInspect [data-story-key]");','real artifact provenance');
    await screenshot('relic-trail');
    await sleep(520);
    if(facts.owner){
      await click('#inkInspect [data-inspect-related]');
      assert.equal(await page('return inkbox.g1.current().identity.id;'),facts.owner);
      await browser.key('escape');
      assert.equal(await page('return document.getElementById("inkInspect").dataset.subjectId;'),String(facts.item));
    }
    await browser.key('escape');
    const returned = await page(`return {filter:document.querySelector('.g1-biography select').value,
      link:document.activeElement.dataset.biographyLink,pure:window.__readingBefore===window.__readingSnapshot()};`);
    assert.equal(returned.filter,'artifact');
    assert(returned.link?.endsWith('death-relic:'+facts.item));
    assert(returned.pure);
    pass('自然百年档原物回到同一条生平，世界与 G8 完全相同',{...facts,...returned});
  });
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
  if (!(await page('return !!inkbox.g1.current();'))) {
    await optionallyClick('#inkInspect.on [data-inspect-related]');
  }
  await waitFor('return !!document.querySelector("#inkPersonDetail.on [data-eye-anchor]");', 'official person card can launch the relationship map');
  const actual = await page('return inkbox.g1.current()?.identity;');
  await measureView('暂停，真实人物命簿打开');
  await optionallyClick('#inkPersonDetail [data-g1-action="watch"]');
  await click('#inkPersonDetail .g1-character__more > summary');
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
    else if (run.label === 'natural-observation') await playNaturalObservation();
    else if (run.label === 'origins') await playOrigins();
    else if (run.label.startsWith('expanse-')) await playExpanse();
    else {
      await create();
      const { law } = await activeLaw(run.renderer === 'three' ? 'wane' : 'tide');
      await selectObservation('factions'); await screenshot('factions');
      await selectObservation('qi'); await screenshot('qi');
      if (run.width === 1366) await verifyReadOnly();
      await playObservation(law);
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
