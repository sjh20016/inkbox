// Official-page player controls and real pointer input. Accelerated windows
// call the same advanceDays used by the running game, with a fixed 3-day dt.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { findEdge, launch, sleep } from './cdp.mjs';
import { launchOwnedServer } from './inkbox-owned-server.mjs';

const out = path.resolve(process.env.INKBOX_V01_REPORT_DIR || 'reports/local/v01/playtest');
const requested = process.argv.slice(2);
const matureSave = process.env.INKBOX_V01_MATURE_SAVE;
const matrix = [['desktop', 1366, 900, false], ['960', 960, 800, false],
  ['680', 680, 720, true], ['mobile', 390, 844, false], ['three', 1366, 900, true]];
if (requested.includes('mature') || matureSave) matrix.push(['mature', 1366, 900, true]);
const report = { runs: [], passed: false, hardwareRequested: process.env.INKBOX_V01_GPU === '1' };
fs.mkdirSync(out, { recursive: true });
const server = await launchOwnedServer({ root: process.cwd() });
let browser, run;
const page = code => browser.js(`return (async () => { ${code} })();`, { timeoutMs: 90000 });
const wait = async (code, message, timeoutMs = 20000) => assert(await browser.waitFor(code, { timeoutMs }), message);
async function click(selector) {
  const point = await page(`const e=document.querySelector(${JSON.stringify(selector)});
    if(!e||!e.getClientRects().length||e.disabled) throw Error('Control not visible: '+${JSON.stringify(selector)});
    e.scrollIntoView({block:'nearest'}); await new Promise(requestAnimationFrame); const r=e.getBoundingClientRect();
    const x=r.x+r.width/2,y=r.y+r.height/2;
    return {x,y,covered:!e.contains(document.elementFromPoint(x,y)),by:document.elementFromPoint(x,y)?.outerHTML.slice(0,210)};`);
  assert(!point.covered, `${selector} covered by ${point.by}`);
  await browser.click(point.x, point.y);
}
const visible = selector => page(`return !!document.querySelector(${JSON.stringify(selector)})?.getClientRects().length;`);
async function maybeClick(selector) { if (await visible(selector)) await click(selector); }
async function select(selector, value) {
  await page(`const e=document.querySelector(${JSON.stringify(selector)});
    if(!e?.getClientRects().length) throw Error('Select is not visible'); e.value=${JSON.stringify(value)};
    if(!e.value) throw Error('Option is missing'); e.dispatchEvent(new Event('change',{bubbles:true})); return e.value;`);
}
function pass(name, facts = {}) { run.steps.push({ name, facts }); console.log(`${run.label} · ${name}`); }
async function chooseTool(group, id, parameter) {
  await click(run.three ? `[data-r1-group="${group}"]` : `#inkGroups [data-group="${group}"]`);
  await click(run.three ? `[data-native-mode="${id}"]` : `#inkTools [data-tool="${id}"]`);
  if (parameter) await select(`#${id === 'leyline' ? 'inkLeylineMode' : 'inkOpportunityTheme'}`, parameter);
  await maybeClick(run.three ? '#r1NativeArts .r1-arts-close' : '#r1CanvasArts .r1-arts-close');
}
async function createWorld(scenario, size = 'small') {
  if (!await visible('[data-action="open-create"]')) await click('#inkBtnMenu');
  await click('[data-action="open-create"]');
  await select('#inkCreationMenu [data-creation-scenario]', scenario);
  await select('#inkCreationMenu .g2-creation__page:not([hidden]) select', size);
  await page(`const seed=document.querySelector('#inkCreationMenu input[aria-label="世界种子"]');
    seed.value='123456'; seed.dispatchEvent(new Event('input',{bubbles:true})); window.__prior=inkbox.world; return true;`);
  await click('#inkCreationMenu .g2-creation__page:not([hidden]) button[type="submit"]');
  await maybeClick('#inkConfirmOk');
  await wait('return inkbox.world!==window.__prior && inkbox.world.seed===123456', 'formal world replaced');
  if (await page('return inkbox.speedIndex!==0;')) await click('#inkBtnPause');
  await maybeClick('[data-action="close-guide"]');
  assert.equal(await page('return inkbox.world.wanxiang.enabled&&!inkbox.world.wanxiang.experimental;'), true);
}
async function mapPoint(expression) {
  await page(`const p=${expression}; if(!p)throw Error('No formal target');
    inkbox.camera.focusOn(p.x,p.y,{zoom:8,duration:.1}); return true;`);
  await sleep(450);
  return page(`const p=${expression},k=inkbox,w=k.world; let x,y,canvas=k.canvas;
    if(k.render3d?.active) { const v=k.render3d.projectSettlementAnchor(p); if(!v.visible) throw Error('Point outside viewport');
      x=v.x;y=v.y;canvas=k.render3d.canvas; }
    else { [x,y]=k.camera.tileScreen(p.x,p.y,w.height[w.idx(Math.floor(p.x),Math.floor(p.y))]); }
    const r=canvas.getBoundingClientRect(); x+=r.left; y+=r.top;
    const hit=document.elementFromPoint(x,y); if(hit!==canvas)throw Error('Map covered by '+hit?.id+' '+hit?.className);return {x,y};`);
}
async function clickMap(expression) { const p = await mapPoint(expression); await browser.click(p.x, p.y); }
async function saveReload(slot = 'slot1') {
  await select('#inkSlotSelect', slot);
  await click('#inkBtnSave');
  await wait('return !document.querySelector("#inkBtnLoad").disabled', 'save reflected in real slot');
  await page('window.__savedWorld=inkbox.world; return inkbox.world.day;');
  await click('#inkBtnLoad'); await maybeClick('#inkConfirmOk');
  await wait('return inkbox.world!==window.__savedWorld', 'load replaced the committed world');
  if (await page('return inkbox.speedIndex!==0;')) await click('#inkBtnPause');
}
async function webglEvidence() {
  return page(`const host=inkbox.render3d.renderer,gpu=host.gpu,gl=gpu.getContext(),info=gpu.info;
    const ext=gl.getExtension('WEBGL_debug_renderer_info');let visibleInstances=0;
    host.scene.traverseVisible(node=>{if(node.isInstancedMesh)visibleInstances+=node.count;});
    return {version:gl.getParameter(gl.VERSION),device:ext&&gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),
      calls:info.render.calls,triangles:info.render.triangles,geometries:info.memory.geometries,
      textures:info.memory.textures,visibleInstances};`);
}
async function playMature() {
  assert(matureSave && fs.existsSync(matureSave), 'INKBOX_V01_MATURE_SAVE must name the original mature v11 checkpoint');
  await maybeClick('#inkCreationMenu.on .g2-creation__close');
  if (await page('return inkbox.speedIndex!==0;')) await click('#inkBtnPause');
  await maybeClick('[data-action="close-guide"]');
  await page('window.__prior=inkbox.world;return true;');
  const doc = await browser.cdp.send('DOM.getDocument', { depth: 0 });
  const input = await browser.cdp.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#inkImportFile' });
  await browser.cdp.send('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [path.resolve(matureSave)] });
  await wait('return inkbox.world!==window.__prior && !inkbox.qol.isBusy("inkBtnImport");', 'original natural checkpoint imports in the official page', 40000);
  if (await page('return inkbox.speedIndex!==0;')) await click('#inkBtnPause');
  const world = await page(`const w=inkbox.world,history=w.milestones.findLast(row=>row.kind==='ascend');
    return {day:w.day,entities:w.entities.length,ruins:w.settlementRuins.length,history:history?.text};`);
  assert(world.day >= 144000 && world.history, 'mature checkpoint carries a real recorded ascension');
  await click('#r1VolumeTab-yi');
  await maybeClick('[data-sec-key="大事记"][aria-expanded="false"]');
  await wait(`const panel=document.querySelector("#inkMilestones");
    return !!panel?.getClientRects().length && panel.innerText.includes(${JSON.stringify(world.history)});`, 'real ascension is readable in the milestone rail');
  assert(await page(`const row=[...document.querySelectorAll('#inkMilestones .ink-log')].find(r=>r.innerText.includes(${JSON.stringify(world.history)}));
    row.scrollIntoView({block:'center'});await new Promise(requestAnimationFrame);const r=row.getBoundingClientRect();
    return row.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));`), 'ascension row scrolled into the visible rail');
  run.webgl = await webglEvidence();
  assert(run.webgl.calls > 0);
  await browser.screenshot(path.join(out, 'mature-ascension.png'));
  await saveReload('slot2');
  await click('#inkSpeedBar [data-speed="5"]');
  await wait(`return inkbox.world.day>${world.day+1};`, 'reloaded natural world advances at live speed');
  await click('#inkBtnPause');
  pass('自然四百年旧卷读入、真实飞升回访、再次存档与恢复推进', world);
}
async function finishRun() {
  run.errors = browser.errors();
  assert.deepEqual(run.errors, []);
  run.cleanup = await browser.close();
  browser = null;
  assert(run.cleanup.complete, 'owned browser cleanup verified');
}
const receipts = 'inkbox.world.journal?.objectReceipts?.receipts || []';
try {
  for (const [label, width, height, three] of matrix) {
    if (requested.length && !requested.includes(label)) continue;
    run = { label, width, height, three, steps: [] }; report.runs.push(run);
    browser = await launch({ browser: findEdge(), url: `${server.url}/inkbox.html${three ? '?renderer=3d' : ''}`,
      width, height, gpu: report.hardwareRequested, timeoutMs: 30000 });
    run.browser = browser.meta.browser;
    await wait(`return !!window.inkbox?.creationMenu && (${!three} || !!inkbox.render3d?.active)`, 'formal renderer booted', 60000);
    if (label === 'mature') { await playMature(); await finishRun(); continue; }
    const small = ['desktop', 'three'].includes(label);
    await createWorld(small ? 'two-sects' : 'living-land', label === '960' ? 'expanse' : 'small');
    const initial = await page('const w=inkbox.world;return {w:w.w,h:w.h,sects:w.factions.length,villages:w.villages.length,day:w.day};');
    assert(small ? initial.sects >= 2 : initial.villages >= 3);
    if (three) {
      run.webgl = await webglEvidence();
      assert(run.webgl.calls > 0);
    }
    pass('正式创世', initial);
    if (!small) {
      await chooseTool('dao', 'leyline', 'weaken');
      const fit = await page(`const ids=['inkBtnPause','inkBtnSave','inkBtnMenu'];
        const covered=ids.filter(id=>{const e=document.getElementById(id),r=e.getBoundingClientRect();
          return !e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
        return {width:innerWidth,body:document.documentElement.scrollWidth,stage:inkbox.canvas.getBoundingClientRect().width,covered};`);
      assert(fit.width >= fit.body && fit.stage > 200);
      assert.deepEqual(fit.covered, [], 'time and save buttons remain reachable');
      pass('窄屏符匣与地图可操作', fit);
      await browser.screenshot(path.join(out, `${label}-layout.png`));
    } else {
      await chooseTool('dao', 'leyline', 'weaken');
      await page(`const w=inkbox.world;window.__line=w.leylines.find(l=>inkbox.camera.canAccess(l.x,l.y));return !!window.__line;`);
      const target = 'window.__line';
      const p = await mapPoint(target);
      await browser.mouseDown(p.x, p.y); await browser.mouseMove(p.x + 35, p.y);
      await browser.mouseUp(p.x + 35, p.y);
      assert(await page(`return (${receipts}).length===0;`));
      await clickMap(target);
      const weakened = await page(`return (${receipts}).at(-1);`);
      assert(weakened && weakened.mode === 'weaken' && weakened.strength < weakened.beforeStrength);
      await maybeClick('#inkInspectClose');
      await chooseTool('dao', 'leyline', 'restore');
      await clickMap(target);
      const restored = await page(`return (${receipts}).at(-1);`);
      assert.equal(restored.mode, 'restore'); assert.equal(restored.strength, weakened.beforeStrength);
      await browser.screenshot(path.join(out, `${label}-leyline.png`));
      await click('#inkInspectClose');
      await click('#inkSpeedBar [data-speed="5"]');
      await wait(`return inkbox.world.day>${initial.day + 1};`, 'high speed advances');
      await click('#inkBtnPause');
      pass('灵脉衰弱、复脉与倍速暂停', { weakened, restored });

      await createWorld('living-land');
      await chooseTool('disaster', 'flood');
      const village = 'inkbox.world.villages[0]';
      await clickMap(village);
      const flood = await page('const w=inkbox.world;return {active:w.nature.floods.size,village:w.villages[0].id};');
      assert(flood.active > 0);
      await saveReload();
      assert.equal(await page('return inkbox.world.nature.floods.size;'), flood.active);
      await page('for(let d=0;d<39;d+=3) inkbox.advanceDays(3);return true;');
      assert.equal(await page('return inkbox.world.nature.floods.size;'), 0);
      await chooseTool('view', 'inspect'); await clickMap(village);
      const local = await page('return document.querySelector("#inkInspect.on")?.textContent;');
      assert(local?.includes('地方沿革'), local);
      pass('真实洪水、活动态存读与退水后地方沿革', { flood, local });
      await maybeClick('#inkInspectClose');

      await createWorld('mountain-sea');
      await chooseTool('dao', 'secret', 'sword');
      const targetFound = await page(`const w=inkbox.world,actors=w.entities.filter(e=>e.level>=3&&e.hp/e.maxHp>.75);
        const {canReachOpportunity}=await import('./src/inkbox/wanxiang/opportunityGeography.js');
        for(const e of actors)for(const radius of [7,9,11,13,15,17,19])for(let d=0;d<16;d++){
          const angle=d*Math.PI/8,x=Math.round(e.x+Math.cos(angle)*radius),y=Math.round(e.y+Math.sin(angle)*radius),i=w.idx(x,y);
          if(!inkbox.camera.canAccess(x,y)||w.sitesNear(x,y,6.5).length||w.qi[i]<.35||!w.isWalkable(i)||w.water[i]>.0015)continue;
          if(canReachOpportunity(w,e,{x,y})){window.__sitePoint={x,y};return true;}}return false;`);
      assert(targetFound, 'seed exposes a reachable placement for the actual cursor');
      await clickMap('window.__sitePoint');
      const placement = await page(`return (${receipts}).find(r=>r.kind==='secret');`);
      assert(placement);
      const active = await page(`const k=inkbox;for(let d=0;d<150;d+=3){k.advanceDays(3);
        const scene=k.world.wanxiang.encounters.find(e=>e.siteId===${placement.objectId}&&e.stage==='open');
        if(scene?.participants.some(p=>p.stage==='travel'))return scene.id;}return null;`);
      assert(active, 'encounter has a real in-flight participant');
      await saveReload('slot2');
      assert(await page(`return inkbox.world.wanxiang.encounters.some(e=>e.id===${JSON.stringify(active)}&&e.stage==='open');`));
      if (!await page('return document.querySelector("#inkJournal").open;')) {
        await click('#inkJournalTitle');
      }
      await click(`[data-journal-detail="receipt-${placement.id}"] > summary`);
      await click(`[data-journal-detail="receipt-${placement.id}"] [data-target-key="site:${placement.objectId}"]`);
      const observed = await page(`const k=inkbox;for(let d=0;d<900;d+=3){k.advanceDays(3);const w=k.world;
        const at=w.siteById(${placement.objectId});if(at?.explorationHistory?.some(h=>h.status==='success'||h.status==='failure'))return {day:w.day,history:at.explorationHistory};}
        return null;`);
      assert(observed, 'an actual autonomous arrival and exploration');
      await wait('return document.querySelector("#inkInspect.on")?.textContent.includes("探索记录");', 'live location history updated');
      await browser.screenshot(path.join(out, `${label}-exploration.png`));
      await click('#inkInspect [data-inspect-related]');
      await wait('return !!document.querySelector("#inkPersonDetail.on");', 'site link opened exact participant');
      await maybeClick('#inkPersonDetail [data-g1-action="close"]');
      await maybeClick('#inkInspectClose');
      await saveReload('slot3');
      assert(await page(`return inkbox.world.siteById(${placement.objectId})?.explorationHistory?.length>0;`));
      pass('投放秘境、原生赴事、在途存档、命簿回访和实档往返', { placement, active, observed });
      if (three) {
        const previous = await page('return inkbox.world.rifts.length;');
        for (const plane of ['upper', 'nether', 'mortal']) {
          await click(`[data-realm-plane="${plane}"]`);
          await wait(`return inkbox.render3d.renderer.activePlane===${JSON.stringify(plane)};`, 'realm switch');
          if (plane === 'nether') await browser.screenshot(path.join(out, `${label}-nether.png`));
        }
        assert.equal(await page('return inkbox.world.rifts.length;'), previous);
        pass('三界整界观察与返回凡界');
        await chooseTool('view', 'viewNether');
        const r = await page(`const q=inkbox.render3d.canvas.getBoundingClientRect();return {x:q.left,y:q.top,w:q.width,h:q.height};`);
        const vertices = [[.36,.34],[.56,.34],[.56,.58],[.36,.58],[.36,.34]].map(([x,y])=>[r.x+x*r.w,r.y+y*r.h]);
        await browser.mouseDown(...vertices[0]);
        for (const vertex of vertices.slice(1)) await browser.mouseMove(...vertex);
        await browser.mouseUp(...vertices.at(-1));
        await wait('return inkbox.getRealmViewState().open && inkbox.getRealmViewState().targetPlane==="nether";', 'actual pointer lasso opens Nether window');
        const rift = await page('return inkbox.world.rifts.find(r=>r.targetPlane==="nether");');
        assert(rift, 'lasso created a formal rift');
        pass('一次真实视界划窗及幽冥裂隙来源', { id: rift.id, target: rift.targetPlane, openedDay: rift.openedDay });
      }
    }
    await finishRun();
  }
  report.passed = report.runs.length > 0;
} catch (error) {
  report.error = error.stack;
  if (browser) {
    run.errors = browser.errors();
    await browser.screenshot(path.join(out, `${run.label}-failure.png`)).catch(() => {});
  }
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  if (server.child.exitCode === null && server.child.signalCode === null) {
    const exited = new Promise(resolve => server.child.once('exit', resolve));
    server.child.kill(); await exited;
  }
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ passed: report.passed, out, error: report.error }));
}
