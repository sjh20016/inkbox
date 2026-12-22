// Formal G1 gameplay shell: Canvas/PlanePicker input, biography and commands.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { launch, findEdge, sleep } from './cdp.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.env.INKBOX_PORT || 4197);
const base = process.env.INKBOX_URL || `http://127.0.0.1:${port}`;
const output = path.resolve(process.env.INKBOX_REPORT_DIR || path.join(root, 'reports/local/g1/browser'));
const url = new URL('inkbox.html', base.endsWith('/') ? base : base + '/');
const report = { startedAt: new Date().toISOString(), purpose: 'formal G1 gameplay shell integration',
  gpuPerformanceClaim: false, checks: [], screenshots: [], pass: false };
let server, browser;
const page = body => browser.js(`return (async () => { ${body} })();`, { timeoutMs: 45000 });
const check = async (name, fn) => {
  report.phase = name; const evidence = await fn();
  report.checks.push({ name, pass: true, evidence }); console.log('PASS ' + name);
};
async function startServer() {
  if (process.env.INKBOX_URL) return;
  server = spawn(process.execPath, ['scripts/inkbox-server.mjs', '--port', String(port)],
    { cwd: root, stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 80; i++) {
    if (server.exitCode !== null) throw new Error('Server exited: ' + server.exitCode);
    try { if ((await fetch(url)).ok) return; } catch {}
    await sleep(150);
  }
  throw new Error('Server did not become ready');
}
async function clickControl(selector) {
  const point = await page(`const el=document.querySelector(${JSON.stringify(selector)});
    if(!el?.getClientRects().length||el.disabled)throw Error('Unavailable control '+${JSON.stringify(selector)});
    // Scroll only the owning side rail or card page; absolute overlays must not scroll the playfield.
    const scroller=el.closest('.rail,.g1-mingpu__body');
    if(scroller)el.scrollIntoView({block:'nearest'});
    await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);
    function aim(){const r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
      return {x,y,hit:el.contains(document.elementFromPoint(x,y))};}
    const p=aim();if(!p.hit&&scroller){el.scrollIntoView({block:'center'});await new Promise(requestAnimationFrame);return aim();}
    return p;`);
  assert(point.hit,selector+' is reachable by pointer');
  await browser.click(point.x, point.y);
}
async function clickBookControl(label) {
  const found=await page(`const target=[...document.querySelectorAll('.g1-mingpu:not([hidden]) button')].find(node=>
    node.getClientRects().length&&node.textContent===${JSON.stringify(label)});
    if(!target)return false;target.dataset.g1TestControl='current';return true;`);
  assert(found,label+' is available in the active book');
  await clickControl('[data-g1-test-control="current"]');
  await page(`document.querySelector('[data-g1-test-control="current"]')?.removeAttribute('data-g1-test-control');return true;`);
}
async function screenshot(name) {
  const file = await browser.screenshot(path.join(output, name + '.png'), { timeoutMs: 30000 });
  report.screenshots.push(file);
  return file;
}
const projectedCanvas = `const k=window.inkbox,e=window.__g1Entity,w=k.world,
  {UnitsLayer}=await import('./src/inkbox/render/unitsLayer.js');
  const p=UnitsLayer.project(k.camera,e.x,e.y,w.height[w.idx(Math.floor(e.x),Math.floor(e.y))]||0),
  rect=k.canvas.getBoundingClientRect();return {x:rect.left+p[0],y:rect.top+p[1],id:e.id};`;
async function geometryPoint(plane, id) {
  return page(`const k=window.inkbox,r=k.render3d.renderer,s=r.stages.get(${JSON.stringify(plane)}),
    e=s.world.entities.find(e=>e.id===${id}),THREE=await import('./vendor/three/build/three.module.js'),
    rect=k.render3d.canvas.getBoundingClientRect();
    r.scene.updateMatrixWorld(true);r.cameraRig.camera.updateMatrixWorld(true);
    const points=[],diag={meshes:0,instances:0,samples:0,offscreen:0,hits:{}};
    // Sample actual submitted instance geometry, including asset-specific anchors and scales.
    s.entities.group.traverse(mesh=>{
      if(!mesh.isInstancedMesh||!mesh.visible||!mesh.count)return;
      for(let parent=mesh.parent;parent;parent=parent.parent)if(!parent.visible)return;
      const records=mesh.userData.renderEntities||[];diag.meshes++;
      for(let index=0;index<mesh.count;index++) {
        if(records[index]?.id!==e.id)continue;diag.instances++;
        mesh.geometry.computeBoundingBox();const box=mesh.geometry.boundingBox,matrix=new THREE.Matrix4();
        mesh.getMatrixAt(index,matrix);
        for(const fx of [.25,.5,.75])for(const fy of [.2,.5,.8])for(const fz of [.25,.5,.75]) {
          const point=new THREE.Vector3(box.min.x+(box.max.x-box.min.x)*fx,
            box.min.y+(box.max.y-box.min.y)*fy,box.min.z+(box.max.z-box.min.z)*fz);
          points.push(mesh.localToWorld(point.applyMatrix4(matrix)).project(r.cameraRig.camera));
        }
      }
    });
    for(const v of points)for(const dx of [0,-2,2])for(const dy of [0,-2,2]) {
      const x=(v.x+1)*rect.width/2+dx,y=(1-v.y)*rect.height/2+dy;
      if(x<12||x>rect.width-12||y<80||y>rect.height-30){diag.offscreen++;continue;}
      const hit=r.pick(x,y);diag.samples++;
      const kind=hit?.plane+':'+hit?.kind;diag.hits[kind]=(diag.hits[kind]||0)+1;
      if(hit?.kind==='entity'&&hit.plane===${JSON.stringify(plane)}&&hit.entityId===e.id)
        return {x:rect.left+x,y:rect.top+y,id:e.id,plane:hit.plane,kind:hit.kind,diag};
    }
    window.__g1GeometryDiagnostic=diag;return null;`);
}
try {
  fs.mkdirSync(output, { recursive: true });
  await startServer();
  browser = await launch({ url: url.toString(), browser: findEdge(), width: 1440, height: 1000, gpu: process.env.INKBOX_GPU !== '0' });
  report.browser = browser.meta;
  assert(await browser.waitFor('return !!window.inkbox?.g1', { timeoutMs: 30000 }));
  await check('Canvas pointer chooses real overlapping people by ID', async () => {
    const setup = await page(`const k=window.inkbox;k.creationMenu.close();k.setSpeed(0);
      k.newWorld('small',0,{progressive:false,terrainPreset:'standard'});k.selectTool('inspect');
      // Initial scatter need not contain cultivators; use the formal spawn path for this fixture.
      let people=k.world.entities.filter(e=>e.sp==='cultivator'&&e.hp>0);
      const tiles=Array.from({length:k.world.size},(_,i)=>i).filter(i=>k.world.isWalkable(i)&&!k.world.struct[i])
        .sort((a,b)=>Math.hypot(a%k.world.w-k.world.w/2,Math.floor(a/k.world.w)-k.world.h/2)
          -Math.hypot(b%k.world.w-k.world.w/2,Math.floor(b/k.world.w)-k.world.h/2));
      for(const i of tiles) {
        if(people.length>=2)break;
        k.life.spawn(i%k.world.w,Math.floor(i/k.world.w),'cultivator',2-people.length);
        people=k.world.entities.filter(e=>e.sp==='cultivator'&&e.hp>0);
      }
      if(people.length<2)throw Error('Formal Life.spawn did not supply fixture participants');
      const e=people[0],other=people[1];other.x=e.x;other.y=e.y;other.name=e.name;
      e.level=4;e.exp=0;e.fortune=60;e.mind=60;window.__g1Entity=e;window.__g1Other=other;
      const h=k.world.height[k.world.idx(Math.floor(e.x),Math.floor(e.y))]||0;
      k.camera.focusOn(e.x,e.y-(k.camera.relief?h*k.camera.reliefScale:0),{zoom:20,duration:0});
      k.dirty=true;return {seed:k.world.seed,id:e.id,otherId:other.id,name:e.name};`);
    const point = await page(projectedCanvas); await browser.click(point.x, point.y);
    const options = await page(`return [...(document.querySelector('#inkG1Candidates')?.options || [])].map(o=>({value:o.value,text:o.text}));`);
    assert(options.some(o => o.text.includes('#' + setup.id)));
    assert(options.some(o => o.text.includes('#' + setup.otherId)));
    const chosen = options.find(o => o.text.endsWith('#' + setup.id));
    await page(`document.querySelector('#inkG1Candidates').value=${JSON.stringify(chosen.value)};return true;`);
    await clickControl('#inkG1OpenCandidate');
    const actual = await page(`return {identity:window.inkbox.g1.current()?.identity,
      key:document.querySelector('#inkPersonDetail').dataset.characterKey,
      choicesOpen:document.querySelector('#inkInspect').classList.contains('on')};`);
    assert.equal(actual.identity.id, setup.id); assert.equal(actual.key, 'mortal:' + setup.id);
    assert.equal(actual.choicesOpen, false);
    await screenshot('canvas-person');
    await browser.key('escape');
    assert(await page(`return document.activeElement.id==='inkG1OpenCandidate'&&document.querySelector('#inkG1Candidates').value===${JSON.stringify(chosen.value)};`));
    await clickControl('#inkG1OpenCandidate');
    return { ...setup, options, actual };
  });
  await check('Watch and legacy edict fixtures mark unsaved state while the formal book stays read-only', async () => {
    await page(`window.inkbox.qol.markPersisted();return true;`);
    await clickControl('[data-g1-action="watch"]');
    await clickControl('[data-g1-action="expand"]');
    const actual = await page(`const k=window.inkbox,e=window.__g1Entity,
      {expToNext}=await import('./src/inkbox/core/cultivation.js'),
      {buildCharacterViewModel}=await import('./src/inkbox/g1/characterRuntime.js');
      const book = document.querySelector('.g1-mingpu:not([hidden])');
      const retiredControls = [...book.querySelectorAll('button')].filter(button =>
        button.dataset.g1Action === 'edict' || /改命|草稿/.test(button.textContent)).length;
      window.__g1OldToken=k.g1.location().token;
      for (const edictId of ['cultivation', 'fortune', 'mind']) {
        const result=k.g1.dispatch({type:'edict',targetKey:'mortal:'+e.id,edictId});
        if(!result.ok)throw Error(result.reason);
      }
      return {retiredControls,exp:e.exp,required:expToNext(e.level),fortune:e.fortune,mind:e.mind,
        watched:k.world.watch.some(w=>w.key==='mortal:'+e.id),dirty:k.qol.isDirty(),
        ledger:k.world.chronicle.filter(r=>r.kind==='intervention').slice(-3),
        model:buildCharacterViewModel(k.world,'mortal:'+e.id)};`);
    assert.equal(actual.retiredControls, 0); assert.equal(actual.exp, actual.required * .25);
    assert.equal(actual.fortune, 68); assert.equal(actual.mind, 68);
    assert(actual.watched && actual.dirty); assert.equal(actual.ledger.length, 3);
    assert(actual.ledger.every(row => row.text.includes('天道敕令')));
    assert.equal(actual.model.cultivation.exp, actual.exp);
    await screenshot('canvas-biography');
    return { exp:actual.exp, required:actual.required, fortune:actual.fortune, mind:actual.mind,
      watched:actual.watched, dirty:actual.dirty, ledger:actual.ledger };
  });
  await check('A single biography opens retained history, with distinct archive, practice and relationship pages', async () => {
    const initial=await page(`const k=window.inkbox;
      return {tabs:[...document.querySelectorAll('#inkPersonDetail [role="tab"]')].map(el=>el.textContent),
        cardCount:document.querySelectorAll('#inkPersonDetail .g1-character').length};`);
    assert.deepEqual(initial.tabs,['生平','档案','修持','因缘']);assert.equal(initial.cardCount,1);
    await clickBookControl('修持');
    const cultivation=await page(`const k=window.inkbox,{buildCharacterViewModel}=await import('./src/inkbox/g1/characterRuntime.js');
      return {text:document.querySelector('#inkPersonDetail [role="tabpanel"]:not([hidden])').textContent,
        rate:buildCharacterViewModel(k.world,k.g1.current().identity.key).cultivation.rate.toFixed(3)};`);
    assert(cultivation.text.includes(String(Number(cultivation.rate))));
    await clickBookControl('生平');
    const history=await page(`return document.querySelector('#inkPersonDetail [role="tabpanel"]:not([hidden])').textContent;`);
    assert(/保留.*人物日志/.test(history));
    assert(history.includes('天道敕令'));
    await clickBookControl('因缘');
    assert(await page(`return document.querySelector('#inkPersonDetail [role="tabpanel"]:not([hidden])').getAttribute('aria-label') === '因缘';`));
    await page(`const k=window.inkbox;
      window.__g1Exports=[];const original=k.downloadText;
      k.downloadText=function(filename,text){window.__g1Exports.push({filename,text});return original.call(this,filename,text);};
      return true;`);
    await browser.cdp.send('Browser.setDownloadBehavior',{behavior:'allow',downloadPath:path.join(output,'downloads')});
    await clickBookControl('档案');
    await clickBookControl('导出生平');
    const exports=await page(`return window.__g1Exports;`);assert.equal(exports.length,1);
    assert(exports[0].text.length>100);
    await clickBookControl('返回速览');
    return { ...initial,cultivation,historyCoverage:true,relationsOpened:true,
      exportFilename:exports[0].filename,exportBytes:exports[0].text.length };
  });
  await check('Product save/load restores compatible edits and rejects the pre-load selection', async () => {
    await page(`window.__g1BeforeLoad=window.inkbox.world;return true;`);
    await clickControl('#inkBtnSave');
    assert(await browser.waitFor('return !window.inkbox.qol.isDirty()', { timeoutMs: 15000 }));
    await clickControl('#inkBtnLoad');
    assert(await browser.waitFor('return window.inkbox.world!==window.__g1BeforeLoad', { timeoutMs: 15000 }));
    const result = await page(`const k=window.inkbox,w=k.world,io=await import('./src/inkbox/io/save.js'),
      key='mortal:'+window.__g1Entity.id,e=w.entities.find(e=>e.id===window.__g1Entity.id),
      before=JSON.stringify(io.serializeWorld(w));
      const stale=k.g1.dispatch({type:'edict',targetKey:key,edictId:'mind'},window.__g1OldToken);
      const unchanged=before===JSON.stringify(io.serializeWorld(w)),cleared=k.g1.current()===null;
      const opened=k.g1.open(key).ok;return {stale:!stale.ok,unchanged,cleared,opened,exp:e.exp,fortune:e.fortune,mind:e.mind,
        watched:w.watch.some(row=>row.key===key)};`);
    assert(result.stale && result.unchanged && result.cleared && result.opened && result.watched);
    assert.equal(result.fortune, 68); assert.equal(result.mind, 68);
    return result;
  });
  await check('Canvas nether-window pointer reaches the ghost instead of the mortal at the same cell', async () => {
    const setup = await page(`const k=window.inkbox,w=k.world,e=w.entities.find(e=>e.id===window.__g1Entity.id),
      {spawnNetherGhost}=await import('./src/inkbox/sim/netherLife.js');
      const ghost=spawnNetherGhost(w.nether,{kind:'ghost'});if(!ghost)throw Error('No ghost');
      ghost.x=e.x;ghost.y=e.y;window.__g1Ghost=ghost;window.__g1Entity=e;
      k.g1.close();k.selectTool('viewNether');
      const x=e.x,y=e.y;k.selection={x0:x-6,y0:y-6,x1:x+6,y1:y+6,area:144,
        path:[[x-6,y-6],[x+6,y-6],[x+6,y+6],[x-6,y+6]]};
      k.camera.relief=false;k.camera.focusOn(x,y,{zoom:20,duration:0});k.dirty=true;
      return {id:ghost.id,mortalId:e.id};`);
    const point = await page(projectedCanvas); await browser.click(point.x, point.y);
    const actual = await page(`return window.inkbox.g1.current()?.identity;`);
    assert.equal(actual?.plane, 'nether'); assert.equal(actual.id, setup.id);
    const facts=await page(`return {realm:window.inkbox.g1.current().header.realm,
      text:document.querySelector('#inkPersonDetail').textContent};`);
    assert.equal(facts.realm,'普通鬼魂');assert(!/炼气|Lv1|散修/.test(facts.text));
    await screenshot('canvas-nether');
    return { ...setup, actual, realm:facts.realm, noInventedCultivation:true };
  });

  await check('Seed zero, real map-progress adapter, unsaved guard and help close/reopen', async () => {
    const prepare = async () => {
      await clickControl('#inkBtnMenu');
      await clickControl('#inkCreationMenu [data-action="open-create"]');
      await page(`const form=document.querySelector('#inkCreationMenu form');
        form.querySelector('select:has(option[value="expanse"])').value='small';
        form.querySelector('select:has(option[value="mountains"])').value='mountains';
        form.querySelector('input[aria-label="世界种子"]').value='0';
        form.querySelector('input[type="checkbox"]').checked=true;return true;`);
      await clickControl('#inkCreationMenu button[type="submit"]');
    };
    await page(`window.inkbox.qol.markPersisted();window.__beforeProgressWorld=inkbox.world;return true;`);
    await prepare();
    assert(await browser.waitFor('return inkbox.world!==window.__beforeProgressWorld&&inkbox.world.seed===0&&inkbox.world.mapProgress?.stage===0'));
    const initial=await page(`const k=window.inkbox;return {seed:k.world.seed,w:k.world.w,h:k.world.h,
      terrain:k.world.generation.terrainPreset,stage:k.world.mapProgress.stage,
      creation:document.querySelector('#inkG1WorldCreationInfo').textContent,
      percent:document.querySelector('#inkG1WorldProgress [role="progressbar"]').getAttribute('aria-valuenow'),
      cardClosed:k.g1.current()===null};`);
    assert.equal(initial.terrain,'mountains');assert.equal(Number(initial.percent),40);
    assert(initial.creation.includes('0')&&initial.creation.includes('200 × 128')&&initial.cardClosed);
    await clickControl('#r1WorldSummary > summary');
    await clickControl('#inkG1WorldDetails summary');
    await clickControl('#inkG1WorldProgress button');
    const expanded=await page(`return {stage:window.inkbox.world.mapProgress.stage,
      percent:document.querySelector('#inkG1WorldProgress [role="progressbar"]').getAttribute('aria-valuenow'),
      dirty:window.inkbox.qol.isDirty()};`);
    assert.equal(expanded.stage,1);assert.equal(Number(expanded.percent),60);assert(expanded.dirty);
    await prepare();
    assert(await page(`return !document.querySelector('#inkConfirm').hidden;`));
    await clickControl('#inkConfirmCancel');
    assert.equal(await page(`return window.inkbox.world.mapProgress.stage;`),1);
    await clickControl('#inkBusanziToggle');
    assert(await page(`return document.querySelector('#inkBusanzi').classList.contains('is-collapsed');`));
    await clickControl('#inkBusanziToggle');
    assert(await page(`return !document.querySelector('#inkBusanzi').classList.contains('is-collapsed');`));
    await clickControl('#inkBusanziToggle');
    await clickControl('#inkBtnHelp');assert(await page(`return !document.querySelector('#inkHelp').hidden;`));
    await clickControl('#inkHelpClose');assert(await page(`return document.querySelector('#inkHelp').hidden;`));
    await clickControl('#inkBtnHelp');assert(await page(`return !document.querySelector('#inkHelp').hidden;`));
    await browser.key('escape');assert(await page(`return document.querySelector('#inkHelp').hidden;`));
    await screenshot('canvas-world-progress');
    return {initial,expanded,unsavedGuard:true,helpReopened:true};
  });

  url.searchParams.set('renderer', '3d'); url.searchParams.set('assets', 'on');
  await browser.cdp.send('Page.navigate', { url: url.toString() });
  assert(await browser.waitFor('return !!window.inkbox?.render3d?.active', { timeoutMs: 45000 }));
  await page(`const k=window.inkbox;k.creationMenu.close();k.setSpeed(0);k.newWorld('small',0,{progressive:false,terrainPreset:'standard'});
    if(!k.world.entities.some(e=>e.sp==='cultivator'&&e.hp>0)) {
      const tiles=Array.from({length:k.world.size},(_,i)=>i).filter(i=>k.world.isWalkable(i)&&!k.world.struct[i])
        .sort((a,b)=>Math.hypot(a%k.world.w-k.world.w/2,Math.floor(a/k.world.w)-k.world.h/2)
          -Math.hypot(b%k.world.w-k.world.w/2,Math.floor(b/k.world.w)-k.world.h/2));
      k.life.spawn(tiles[0]%k.world.w,Math.floor(tiles[0]/k.world.w),'cultivator',2);
    }
    k.publishCommittedEdit();
    await k.render3d.renderer.characterLoadPromise;await k.render3d.renderer.environmentLoadPromise;
    await k.render3d.renderer.art.comparisonReady;return true;`);
  assert(await browser.waitFor('return window.inkbox.render3d.renderer.world===window.inkbox.world', { timeoutMs: 30000 }));
  await check('3D visible PlanePicker hit and actual mouse route call main.inspectPlaneSubject', async () => {
    const targets = await page(`const k=window.inkbox,original=k.inspectPlaneSubject;
      window.__g1Inspections=[];k.inspectPlaneSubject=function(plane,ref){
        window.__g1Inspections.push({plane,id:ref.entityId,kind:ref.kind});return original.call(this,plane,ref);};
      return k.world.entities.filter(e=>e.sp==='cultivator'&&e.hp>0).slice(0,12).map(e=>e.id);`);
    let point = null;
    for (const id of targets) {
      await page(`const k=window.inkbox,r=k.render3d.renderer,e=k.world.entities.find(e=>e.id===${id});
        const p=r.coordinates.worldToRender(e.x,e.y,r.stages.get('mortal').elevation.at(e.x,e.y)),rig=r.cameraRig;
        rig.cancelFocus();rig.controls.target.set(p.x,p.y,p.z);rig.camera.position.set(p.x,p.y+220,p.z+65);
        rig.camera.zoom=6;rig.camera.updateProjectionMatrix();rig.controls.update();
        r.focusOn(e.x,e.y,{duration:.05},'mortal');
        for(let i=0;i<12;i++)await new Promise(requestAnimationFrame);return true;`);
      point = await geometryPoint('mortal', id);
      if (point) break;
    }
    assert(point, 'No actual visible cultivar geometry found: '+JSON.stringify(await page('return window.__g1GeometryDiagnostic;')));
    await browser.click(point.x, point.y);
    const actual = await page(`const k=window.inkbox,r=k.render3d.renderer,gl=r.gpu.getContext(),
      ext=gl.getExtension('WEBGL_debug_renderer_info');
      return {identity:k.g1.current()?.identity,inspections:window.__g1Inspections,
        webglRenderer:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)};`);
    assert.equal(actual.identity?.plane, 'mortal'); assert.equal(actual.identity.id, point.id);
    assert(actual.inspections.some(row => row.id === point.id && row.kind === 'entity' && row.plane === 'mortal'));
    report.webglRenderer = actual.webglRenderer;
    await screenshot('3d-person');
    return { point, actual };
  });
  await check('3D nether-window visible ghost retains its plane through the main host', async () => {
    const id = await page(`const k=window.inkbox,w=k.world,e=w.entities.find(e=>e.id===k.g1.current().identity.id),
      {spawnNetherGhost}=await import('./src/inkbox/sim/netherLife.js'),g=spawnNetherGhost(w.nether,{kind:'ghost'});
      g.x=e.x;g.y=e.y;k.g1.close();k.selectTool('viewNether');
      k.publishCommittedEdit();
      const x=e.x,y=e.y;k.selection={x0:x-7,y0:y-7,x1:x+7,y1:y+7,area:196,
        path:[[x-7,y-7],[x+7,y-7],[x+7,y+7],[x-7,y+7]]};
      k.render3d.renderer.focusOn(x,y,{duration:.05},'nether');
      for(let i=0;i<15;i++)await new Promise(requestAnimationFrame);return g.id;`);
    const point = await geometryPoint('nether', id);
    assert(point, 'Ghost must have a real submitted and visible geometry hit: '+JSON.stringify(await page('return window.__g1GeometryDiagnostic;')));
    await browser.click(point.x, point.y);
    const actual = await page(`return {identity:window.inkbox.g1.current()?.identity,
      inspections:window.__g1Inspections.slice(-1)};`);
    assert.equal(actual.identity?.plane, 'nether'); assert.equal(actual.identity.id, id);
    assert.equal(actual.inspections[0]?.plane, 'nether');
    const facts=await page(`return {realm:window.inkbox.g1.current().header.realm,
      text:document.querySelector('#inkPersonDetail').textContent};`);
    assert.equal(facts.realm,'普通鬼魂');assert(!/炼气|Lv1|散修/.test(facts.text));
    actual.realm=facts.realm;actual.noInventedCultivation=true;
    await screenshot('3d-nether');
    return { point, actual };
  });
  await check('Actual file import clears stale card and Canvas/3D toggles retain fresh identity', async () => {
    const save=await page(`const k=window.inkbox,io=await import('./src/inkbox/io/save.js');
      k.g1.open('mortal:'+k.world.entities.find(e=>e.sp==='cultivator'&&e.hp>0).id);
      window.__g1ImportWorld=k.world;window.__g1ImportButton=document.querySelector('[data-g1-action="watch"]');
      k.qol.markPersisted();return io.serializeWorld(k.world,{},{runtime:k.captureRuntime()});`);
    const importFile=path.join(output,'import-fixture.json');fs.writeFileSync(importFile,JSON.stringify(save));
    const dom=await browser.cdp.send('DOM.getDocument',{depth:0});
    const input=await browser.cdp.send('DOM.querySelector',{nodeId:dom.root.nodeId,selector:'#inkImportFile'});
    await browser.cdp.send('DOM.setFileInputFiles',{nodeId:input.nodeId,files:[importFile]});
    assert(await browser.waitFor('return window.inkbox.world!==window.__g1ImportWorld',{timeoutMs:20000}));
    const result=await page(`const k=window.inkbox,io=await import('./src/inkbox/io/save.js'),
      before=JSON.stringify(io.serializeWorld(k.world));window.__g1ImportButton.click();
      return {seed:k.world.seed,cleared:k.g1.current()===null,dirty:k.qol.isDirty(),
        unchanged:before===JSON.stringify(io.serializeWorld(k.world))};`);
    assert(result.cleared&&result.unchanged&&!result.dirty);assert.equal(result.seed,save.seed);
    await page(`const k=window.inkbox;k.closeRealmView();k.g1.open('mortal:'+k.world.entities.find(e=>e.sp==='cultivator'&&e.hp>0).id);
      window.__g1ToggleKey=k.g1.current().identity.key;return true;`);
    await clickControl('#inkRender3DTools [data-action="toggle"]');
    assert(await page(`return !window.inkbox.render3d.active&&window.inkbox.g1.current().identity.key===window.__g1ToggleKey;`));
    await clickControl('#r1CanvasView button[title^="进入立体沙盘"]');
    assert(await browser.waitFor(`return window.inkbox.render3d.active&&window.inkbox.g1.current().identity.key===window.__g1ToggleKey;`));
    return {...result,actualFileInput:true,rendererToggles:2};
  });
  await check('The person eye plots a one-sided grudge and the contact radius', async () => {
    await page(`const k=window.inkbox;k.setSpeed(0);const a=k.world.entities.find(e=>e.id===k.g1.current().identity.id);
      const b=k.world.entities.find(e=>e!==a&&e.hp>0&&['human','cultivator'].includes(e.sp));
      b.x=a.x+(a.x+5<k.world.w?5:-5);b.y=a.y;
      a.relations=new Map();b.relations=new Map([[a.id,{type:'enmity',score:-60,since:0}]]);
      k.dirty=true;return true;`);
    await clickControl('[data-eye-anchor]');
    assert(await browser.waitFor(`return document.querySelector('#inkEyeMode').value==='bonds' &&
      /9格/.test(document.querySelector('#inkEyeLegend').textContent) && !document.querySelector('#inkEyeLayer').hidden;`));
    await clickControl('#inkEyeBonds > summary');
    assert(await browser.waitFor(`return document.querySelector('#inkEyeBonds').innerText.includes('圈内');`));
    await sleep(650);
    await screenshot('3d-feud-eye');
    const rendered = async () => page(`const layer=document.querySelector('#inkEyeLayer');
      if(layer.hidden)return 0;
      const {data}=layer.getContext('2d').getImageData(0,0,layer.width,layer.height);
      let marks=0;
      for(let i=0;i<data.length;i+=4) if(data[i+3]>64&&data[i]>data[i+1]*1.7)marks++;
      return marks;`);
    const threePixels=await rendered();
    assert(threePixels>100,'visible vermilion ring and link on Three');
    await clickControl('#inkRender3DTools [data-action="toggle"]');
    assert(await browser.waitFor('return !window.inkbox.render3d.active;'));
    await sleep(650);
    const canvasPixels=await rendered();
    assert(canvasPixels>100,'visible vermilion ring and link on Canvas');
    await screenshot('canvas-feud-eye');
    return {range:9,incoming:true,threePixels,canvasPixels};
  });
  report.runtimeErrors = browser.errors();
  report.consoleErrors = browser.cdp.events.filter(e => e.method === 'Runtime.consoleAPICalled'
    && e.params.type === 'error').map(e => e.params.args.map(a => a.value || a.description || '').join(' '));
  assert.deepEqual(report.runtimeErrors, []);
  assert.deepEqual(report.consoleErrors, []);
  report.pass = true;
} catch (error) {
  report.error = error.stack;
  console.error(error);
  if (browser) { try { await screenshot('failure'); } catch {} }
  process.exitCode = 1;
} finally {
  report.finishedAt = new Date().toISOString();
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'g1-browser.json'), JSON.stringify(report, null, 2) + '\n');
  if (browser) await browser.close();
  if (server) server.kill();
}
console.log('G1 browser host: ' + report.checks.length + ' checks; pass=' + report.pass);
