#!/usr/bin/env node
// Independent V0.3.1 reproduction. The named original QA harness was not supplied.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { launch, findEdge, sleep } from './cdp.mjs';
import { launchOwnedServer } from './inkbox-owned-server.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map(arg => {
  const i = arg.indexOf('='); return [arg.slice(2, i), arg.slice(i + 1)];
}));
const source = path.resolve(args['source-root'] || root);
const output = path.resolve(args.out || path.join(root, 'reports/local/v031/multitab'));
const port = Number(args.port || 4268);
let url;
const expectStale = args['expect-stale'] === '1';
const report = { source, sourceSha: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: source, encoding: 'utf8' }).trim(),
  evidenceOrigin: 'Independent deterministic reproduction; original harness/multi-tab-save.mjs and harness/autosave-order.mjs absent from supplied QA bundle',
  startedAt: new Date().toISOString(), expectStale, checks: [], pass: false };
let browser, server;
const tabs = [];
async function page(tab, body) {
  const result = await tab.send('Runtime.evaluate', {
    expression: `(async()=>{${body}})()`, awaitPromise: true, returnByValue: true,
  });
  if (result.exceptionDetails) throw Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
  return result.result?.value;
}
async function wait(tab, body, label, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { if (await page(tab, body)) return; } catch {}
    await sleep(70);
  }
  throw Error(`Timeout waiting for ${label}`);
}
async function newTab({ targetUrl = url, initialize = true } = {}) {
  const { targetId } = await browser.cdp.send('Target.createTarget', { url: targetUrl });
  const targets = await (await fetch(`http://127.0.0.1:${browser.meta.debugPort}/json/list`)).json();
  const target = targets.find(row => row.id === targetId);
  assert(target?.webSocketDebuggerUrl, 'owned browser created target');
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let id = 0;
  const pending = new Map();
  const tab = { targetId, socket, errors: [], events: [], send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const request = ++id;
      const timer = setTimeout(() => { pending.delete(request); reject(Error(`CDP timeout ${method}`)); }, 45000);
      pending.set(request, { resolve, reject, timer });
      socket.send(JSON.stringify({ id: request, method, params }));
    });
  }};
  socket.addEventListener('message', event => {
    const data = JSON.parse(event.data);
    const entry = pending.get(data.id);
    if (entry) { clearTimeout(entry.timer); pending.delete(data.id); data.error ? entry.reject(Error(data.error.message)) : entry.resolve(data.result); }
    if (data.method === 'Runtime.exceptionThrown') tab.errors.push(data.params.exceptionDetails);
    if (data.method === 'Page.fileChooserOpened') tab.events.push(data);
    if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') tab.errors.push({ console: data.params.args.map(arg => arg.value || arg.description) });
  });
  tabs.push(tab);
  await tab.send('Runtime.enable');
  await tab.send('Page.enable');
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
  if (!initialize) {
    await wait(tab, `return location.href===${JSON.stringify(targetUrl)}`, 'owned origin bootstrap');
    return tab;
  }
  await wait(tab, 'return !!window.inkbox?.creationMenu', 'game boot');
  await page(tab, `const k=window.inkbox;k.creationMenu.close();k.setSpeed(0);k.newWorld('small',20260914,{progressive:false});k.setSpeed(0);await (await import('./src/inkbox/io/save.js')).prepareSlotStorage();return true;`);
  return tab;
}
async function click(tab, selector) {
  const r = await page(tab, `const e=document.querySelector(${JSON.stringify(selector)});if(!e||e.disabled)throw Error('Unavailable control '+${JSON.stringify(selector)});e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();if(!r.width||!r.height)throw Error('Invisible control');const x=r.x+r.width/2,y=r.y+r.height/2;if(!e.contains(document.elementFromPoint(x,y)))throw Error('Obstructed control '+${JSON.stringify(selector)});return {x,y};`);
  await tab.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', clickCount: 1 });
  await tab.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', clickCount: 1 });
}
async function submitManual(tab, slot, { cancel = false, expected = 'success' } = {}) {
  await page(tab, `const k=window.inkbox;k.refreshSlots();document.querySelector('#inkSlotSelect').value=${JSON.stringify(slot)};document.querySelector('#inkSlotSelect').dispatchEvent(new Event('change',{bubbles:true}));window.__saveNotifications=[];window.__originalNotify=k.notify;k.notify=function(message,...rest){window.__saveNotifications.push(message);return window.__originalNotify.call(this,message,...rest);};return true;`);
  try {
    await click(tab, '#inkBtnSave');
    await wait(tab, 'return inkbox.qol.confirmOpen()||window.__saveNotifications.some(text=>/已存档到|存档失败|无法确认槽位|请求已被|请求已取消/.test(text))', 'overwrite confirmation or new save outcome');
    const confirmed = await page(tab, 'return inkbox.qol.confirmOpen()');
    if (cancel) {
      assert(confirmed, 'fresh shared occupancy requires explicit confirmation');
      const text = await page(tab, 'return document.querySelector("#inkConfirmText").textContent');
      await click(tab, '#inkConfirmCancel');
      assert.equal(await page(tab, 'return inkbox.qol.confirmOpen()'), false);
      assert.equal(await page(tab, 'return window.__saveNotifications.some(text=>/已存档到/.test(text))'), false);
      return { cancelled: true, text };
    }
    if (confirmed) await click(tab, '#inkConfirmOk');
    const pattern = expected === 'success' ? '已存档到' : '存档失败';
    await wait(tab, `return !inkbox.qol.isBusy('inkBtnSave')&&window.__saveNotifications.some(text=>text.includes(${JSON.stringify(pattern)}))`, 'new truthful manual save outcome');
    return await page(tab, `return window.__saveNotifications.find(text=>text.includes(${JSON.stringify(pattern)}));`);
  } finally { await page(tab, 'inkbox.notify=window.__originalNotify;return true;'); }
}
async function manual(tab, slot) {
  const toast = await submitManual(tab, slot);
  assert.match(toast, /已存档到/, 'manual save truthful success');
  return toast;
}
async function importFile(tab, filename) {
  await page(tab, 'inkbox.qol.resetDirty();window.__beforeImport=inkbox.world;return true;');
  tab.events.length = 0;
  await tab.send('Page.setInterceptFileChooserDialog', { enabled: true });
  try {
    await click(tab, '#inkBtnImport');
    await wait(tab, 'return inkbox.qol.confirmOpen()||!!inkbox.importRequest', 'formal import confirmation or request');
    if (await page(tab, 'return inkbox.qol.confirmOpen()')) await click(tab, '#inkConfirmOk');
    await wait(tab, 'return !!inkbox.importRequest', 'formal file chooser request');
    const deadline = Date.now() + 10000;
    while (!tab.events.some(event => event.method === 'Page.fileChooserOpened') && Date.now() < deadline) await sleep(30);
    assert(tab.events.some(event => event.method === 'Page.fileChooserOpened'), 'actual native file chooser intercepted');
    const doc = await tab.send('DOM.getDocument');
    const { nodeId } = await tab.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#inkImportFile' });
    await tab.send('DOM.setFileInputFiles', { nodeId, files: [filename] });
    await wait(tab, 'return !inkbox.qol.isBusy("inkBtnImport")&&inkbox.world!==window.__beforeImport', 'formal file import');
    assert.equal(await page(tab, 'return inkbox.importRequest'), null);
  } finally { await tab.send('Page.setInterceptFileChooserDialog', { enabled: false }); }
}
async function check(name, run) {
  report.phase = name;
  const evidence = await run();
  report.checks.push({ name, evidence, pass: true });
  fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify(report, null, 2));
  console.log(`PASS ${name}`);
}
async function gate(tab) {
  await page(tab, `window.__nativeCompression=CompressionStream;window.__gateEntered=false;window.__gatePromise=new Promise(resolve=>window.__releaseGate=resolve);window.CompressionStream=class{constructor(format){const original=new window.__nativeCompression(format);const delay=new TransformStream({async transform(chunk,controller){window.__gateEntered=true;await window.__gatePromise;controller.enqueue(chunk);}});this.writable=delay.writable;this.readable=delay.readable.pipeThrough(original);}};return true;`);
}
async function release(tab) {
  await page(tab, 'window.__releaseGate();window.CompressionStream=window.__nativeCompression;return true;');
}
async function deferred(tab, slot, value) {
  await page(tab, `window.__entered=false;window.__settled=false;window.__hold=new Promise((resolve,reject)=>{window.__release=resolve;window.__reject=reject;});const slots=await import('./src/inkbox/io/slotBackend.js');window.__pending=slots.writeSlot(${JSON.stringify(slot)},()=>{window.__entered=true;return window.__hold;},{}).then(value=>{window.__settled=true;return {value};},error=>{window.__settled=true;return {error:error.message};});return true;`);
  await wait(tab, 'return window.__entered', `request registered for ${slot}`);
  return () => page(tab, `window.__release(${JSON.stringify(value)});return window.__pending;`);
}
async function write(tab, slot, text) {
  return page(tab, `const slots=await import('./src/inkbox/io/slotBackend.js');return slots.writeSlot(${JSON.stringify(slot)},()=>${JSON.stringify(text)},{});`);
}
async function read(tab, slot) {
  return page(tab, `return (await import('./src/inkbox/io/slotBackend.js')).readSlot(${JSON.stringify(slot)});`);
}

async function advanceToDay(tab, targetDay) {
  const actual = await page(tab, `const k=inkbox;for(let step=0;step<8&&k.world.day<${targetDay};step+=1)k.advanceDays(Math.min(3,${targetDay}-k.world.day));return k.world.day;`);
  assert.equal(actual, targetDay, 'the production clock reached the requested save day');
}
try {
  fs.mkdirSync(output, { recursive: true });
  server = await launchOwnedServer({ root: source, port });
  url = `${server.url}/inkbox.html`;
  report.server = server.identity;
  browser = await launch({ url: 'about:blank', browser: findEdge(), gpu: false, width: 1366, height: 768 });
  report.browser = browser.meta;
  const a = await newTab(), b = await newTab();
  await check('Day 21 delayed autosave versus day 22 formal manual save and formal reload', async () => {
    await advanceToDay(a, 21);
    await advanceToDay(b, 22);
    await gate(a);
    await page(a, 'window.__auto=inkbox.autoSave();return true;');
    await wait(a, 'return window.__gateEntered', 'old autosave encoding gate');
    const successToast = await manual(b, 'auto');
    await release(a);
    const oldRequestToast = await page(a, 'await window.__auto;return inkbox.toast;');
    if (!expectStale) assert.match(oldRequestToast, /保存请求已被较新的请求取代/, 'superseded autosave reports its actual outcome');
    await page(b, 'inkbox.qol.resetDirty();window.__beforeLoad=inkbox.world;return true;');
    await click(b, '#inkBtnLoad');
    await wait(b, 'return !inkbox.qol.isBusy("inkBtnLoad")&&inkbox.world!==window.__beforeLoad', 'formal reload');
    const result = await page(b, 'return {day:inkbox.world.day,toast:inkbox.toast};');
    assert.equal(result.day, expectStale ? 21 : 22);
    const image = await b.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(output, 'formal-reload.png'), Buffer.from(image.data, 'base64'));
    return { ...result, successToast, oldRequestToast, staleOverwrite: result.day === 21, setup: 'Production world advancement to days 21/22, controlled codec delay and actual save/reload handlers' };
  });
  if (!expectStale) {
    const c = await newTab();
    await check('Real IndexedDB v1 slot upgrades to v2 without losing original bytes', async () => {
      const original = await read(b, 'auto');
      assert(original?.length > 100, 'valid production encoded slot available');
      const legacyUrl = url.replace('127.0.0.1', 'localhost');
      const legacy = await newTab({ targetUrl: new URL('/src/inkbox/core/config.js', legacyUrl).href, initialize: false });
      const seeded = await page(legacy, `const {APP}=await import('/src/inkbox/core/config.js');const request=indexedDB.open(APP.saveKey+'-worlds',1);request.onupgradeneeded=()=>request.result.createObjectStore('slots',{keyPath:'slot'});const db=await new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});const version=db.version;await new Promise((resolve,reject)=>{const tx=db.transaction('slots','readwrite');tx.objectStore('slots').put({slot:'slot7',encoded:${JSON.stringify(original)},version:11,writtenAt:1,meta:{name:'preserved-v1'}});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});db.close();return {version};`);
      assert.equal(seeded.version, 1);
      await legacy.send('Page.navigate', { url: legacyUrl });
      await wait(legacy, 'return !!window.inkbox?.creationMenu', 'upgraded game boot');
      await page(legacy, `inkbox.creationMenu.close();inkbox.setSpeed(0);await (await import('./src/inkbox/io/save.js')).prepareSlotStorage();inkbox.refreshSlots();return true;`);
      assert.equal(await read(legacy, 'slot7'), original, 'exact old encoded payload retained');
      const upgraded = await page(legacy, `const {APP}=await import('./src/inkbox/core/config.js');const request=indexedDB.open(APP.saveKey+'-worlds');const db=await new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});const result={version:db.version,stores:[...db.objectStoreNames]};db.close();return result;`);
      assert.equal(upgraded.version, 2); assert(upgraded.stores.includes('requests'));
      await page(legacy, `inkbox.qol.resetDirty();document.querySelector('#inkSlotSelect').value='slot7';document.querySelector('#inkSlotSelect').dispatchEvent(new Event('change',{bubbles:true}));window.__beforeLoad=inkbox.world;return true;`);
      await click(legacy, '#inkBtnLoad');
      await wait(legacy, 'return !inkbox.qol.isBusy("inkBtnLoad")&&inkbox.world!==window.__beforeLoad', 'old schema slot formal load');
      assert.equal(await page(legacy, 'return inkbox.world.day'), 22);
      await manual(legacy, 'slot8');
      assert.equal(await read(legacy, 'slot7'), original, 'saving another slot preserves migrated original');
      return { beforeVersion: seeded.version, ...upgraded, oldSlotLoadedDay: 22, unchangedBytes: original.length };
    });
    await check('Same tab interleaved requests supersede slow auto and preserve newer earlier world date', async () => {
      const finish = await deferred(a, 'ordering', 'day22-old');
      await write(a, 'ordering', 'day21-new');
      const result = await finish();
      assert.equal(result.value.status, 'superseded'); assert.equal(await read(b, 'ordering'), 'day21-new');
      return result;
    });
    await check('A tab opened before another tab saves asks permission and cancellation preserves the newer slot', async () => {
      await manual(b, 'slot6');
      const original = await read(b, 'slot6');
      const cancelled = await submitManual(a, 'slot6', { cancel: true });
      assert.equal(await read(c, 'slot6'), original);
      return { ...cancelled, newerSlotPreserved: true };
    });
    await check('Unrelated slots commit without waiting for delayed encoding', async () => {
      const finish = await deferred(a, 'slow-independent', 'slow');
      await write(b, 'fast-independent', 'fast');
      assert.equal(await read(c, 'fast-independent'), 'fast');
      assert.equal(await page(a, 'return window.__settled'), false);
      await finish(); return { independent: true };
    });
    await check('Three tabs commit latest request and reject both older completions', async () => {
      const first = await deferred(a, 'three', 'first');
      const second = await deferred(b, 'three', 'second');
      await write(c, 'three', 'third');
      assert.equal((await second()).value.status, 'superseded');
      assert.equal((await first()).value.status, 'superseded');
      assert.equal(await read(c, 'three'), 'third'); return { latest: 'third' };
    });
    await check('New encoding failure invalidates older request and preserves successful slot', async () => {
      await write(c, 'failure', 'stable');
      const first = await deferred(a, 'failure', 'stale');
      const result = await page(b, `const s=await import('./src/inkbox/io/slotBackend.js');try{await s.writeSlot('failure',()=>Promise.reject(Error('injected encoding failure')),{});return false;}catch(e){return e.message;}`);
      assert.match(result, /injected encoding/); assert.equal((await first()).value.status, 'superseded');
      assert.equal(await read(c, 'failure'), 'stable'); return { result, stable: true };
    });
    await check('Snapshot failure at request entry invalidates older pending writer', async () => {
      await write(c, 'snapshot-failure', 'stable');
      const finish = await deferred(a, 'snapshot-failure', 'stale');
      const result = await page(b, `const io=await import('./src/inkbox/io/save.js'),original=JSON.stringify;JSON.stringify=function(){throw Error('injected synchronous snapshot failure');};try{return await io.saveToStorage(inkbox.world,'snapshot-failure');}finally{JSON.stringify=original;}`);
      assert.equal(result.ok, false); assert.equal(result.stage, 'snapshot');
      assert.equal((await finish()).value.status, 'superseded');
      assert.equal(await read(c, 'snapshot-failure'), 'stable');
      return { result, priorSuccessfulSlotPreserved: true };
    });
    await check('Shared request transaction starts before synchronous world serialization', async () => {
      const result = await page(b, `const io=await import('./src/inkbox/io/save.js');await io.prepareSlotStorage();const originalTransaction=IDBDatabase.prototype.transaction,originalStringify=JSON.stringify;let registered=false,snapshotSawRegistration=false;IDBDatabase.prototype.transaction=function(stores,mode,...rest){const tx=originalTransaction.call(this,stores,mode,...rest);if(mode==='readwrite'&&(typeof stores==='string'?stores==='requests':Array.from(stores).includes('requests')))registered=true;return tx;};JSON.stringify=function(...values){snapshotSawRegistration=registered;return originalStringify.apply(this,values);};let saved;try{saved=await io.saveToStorage(inkbox.world,'entry-order');}finally{IDBDatabase.prototype.transaction=originalTransaction;JSON.stringify=originalStringify;}return {saved,registered,snapshotSawRegistration};`);
      assert.equal(result.saved.ok, true); assert.equal(result.registered, true);
      assert.equal(result.snapshotSawRegistration, true, 'reservation transaction begins before live snapshot work');
      return result;
    });
    await check('Quota and transaction abort preserve old payload and invalidate pending writer', async () => {
      const results = [];
      for (const mode of ['quota', 'abort']) {
        const slot = `fault-${mode}`;
        await write(c, slot, 'stable'); const finish = await deferred(a, slot, 'stale');
        const result = await page(b, `const s=await import('./src/inkbox/io/slotBackend.js'),original=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(row,...rest){if(this.name==='slots'&&row?.slot===${JSON.stringify(slot)}){${mode === 'quota' ? "throw new DOMException('injected quota','QuotaExceededError');" : 'this.transaction.abort();return original.call(this,row,...rest);'}}return original.call(this,row,...rest);};try{await s.writeSlot(${JSON.stringify(slot)},()=> 'new',{});return {failed:false};}catch(e){return {failed:true,name:e.name};}finally{IDBObjectStore.prototype.put=original;}`);
        assert(result.failed); assert.equal((await finish()).value.status, 'superseded'); assert.equal(await read(c, slot), 'stable'); results.push({ mode, ...result });
      }
      return results;
    });
    await check('Closing and refreshing old tab cannot overwrite newer save', async () => {
      const results = [];
      for (const action of ['refresh', 'close']) {
        const old = await newTab(), slot = `lifecycle-${action}`;
        await write(c, slot, 'stable'); await deferred(old, slot, 'stale'); await write(b, slot, 'new');
        if (action === 'close') await browser.cdp.send('Target.closeTarget', { targetId: old.targetId });
        else { await old.send('Page.reload'); await wait(old, 'return !!window.inkbox?.creationMenu', 'refresh boot'); }
        assert.equal(await read(c, slot), 'new'); results.push({ action, preserved: true });
      }
      return results;
    });
    await check('World replacement cancels in-flight real autosave', async () => {
      const before = await read(b, 'auto');
      await gate(a); await page(a, 'window.__auto=inkbox.autoSave();return true;');
      await wait(a, 'return window.__gateEntered', 'autosave gate');
      await page(a, "inkbox.newWorld('small',99,{progressive:false});inkbox.setSpeed(0);return true;");
      await release(a); await page(a, 'await window.__auto;return true;');
      assert.equal(await read(b, 'auto'), before); return { preserved: true };
    });
    await check('Quota failure through formal save button reports failure and retains successful slot', async () => {
      const before = await read(c, 'auto');
      await page(b, `window.__originalPut=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(row,...rest){if(this.name==='slots'&&row?.slot==='auto')throw new DOMException('injected quota','QuotaExceededError');return window.__originalPut.call(this,row,...rest);};inkbox.refreshSlots();document.querySelector('#inkSlotSelect').value='auto';return true;`);
      try {
        const toast = await submitManual(b, 'auto', { expected: 'failure' });
        assert.equal(await read(c, 'auto'), before);
        return { toast, preserved: true };
      } finally { await page(b, 'IDBObjectStore.prototype.put=window.__originalPut;return true;'); }
    });
    await check('Consecutive production autosaves and formal export/import followed by legal save', async () => {
      await page(b, 'await inkbox.autoSave();inkbox.advanceDays(1);await inkbox.autoSave();return true;');
      const downloads = path.join(output, 'downloads'); fs.mkdirSync(downloads, { recursive: true });
      await browser.cdp.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: downloads });
      const prior = new Set(fs.readdirSync(downloads)); await click(b, '#inkBtnExport');
      let file;
      for (let i = 0; i < 150; i++) { file = fs.readdirSync(downloads).find(name => name.endsWith('.json') && !prior.has(name)); if (file) break; await sleep(100); }
      assert(file, 'formal file download'); const full = path.join(downloads, file);
      const payload = JSON.parse(fs.readFileSync(full, 'utf8'));
      await importFile(b, full);
      await manual(b, 'slot1');
      assert.equal(await page(b, 'return inkbox.world.day'), payload.day);
      const legacy = { ...payload }; delete legacy.runtime;
      const legacyPath = path.join(downloads, 'old-without-runtime.json');
      fs.writeFileSync(legacyPath, JSON.stringify(legacy));
      await importFile(b, legacyPath);
      await manual(b, 'slot2');
      assert.equal(await page(b, 'return inkbox.world.day'), payload.day);
      return { file, bytes: fs.statSync(full).size, day: payload.day, oldWithoutRuntime: true };
    });
  }
  assert.deepEqual(tabs.flatMap(tab => tab.errors), [], 'no unexpected page exceptions or console.error');
  report.pass = true;
} catch (error) {
  report.error = error.stack; console.error(error); process.exitCode = 1;
} finally {
  report.finishedAt = new Date().toISOString();
  report.consoleErrors = tabs.map(tab => tab.errors);
  for (const tab of tabs) tab.socket.close();
  if (browser) {
    report.cleanup = await browser.close();
    if (!report.cleanup.complete) { report.pass = false; process.exitCode = 1; }
  }
  if (server) {
    const child = server.child;
    if (child.exitCode === null && child.signalCode === null) child.kill();
    for (let i = 0; i < 60 && child.exitCode === null && child.signalCode === null; i++) await sleep(50);
    report.serverCleanup = { pid: child.pid, exited: child.exitCode !== null || child.signalCode !== null };
    if (!report.serverCleanup.exited) { report.pass = false; process.exitCode = 1; }
  }
  fs.mkdirSync(output, { recursive: true });
  fs.writeFileSync(path.join(output, 'result.json'), JSON.stringify(report, null, 2));
}
