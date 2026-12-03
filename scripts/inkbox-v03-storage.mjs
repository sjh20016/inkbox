import assert from 'node:assert/strict';
import fs from 'node:fs';
import { nativeApi, digest } from './inkbox-wx-e0-replay.mjs';
import { saveToStorage, loadFromStorage, exportFile, importFile, storageCapabilities } from '../src/inkbox/io/save.js';
import { createStorageSafety, storageSafetyFacts } from '../src/inkbox/ui/v03Storage.js';

const slots = new Map();
let deny = false;
globalThis.localStorage = {
  get length() { return slots.size; }, key(index) { return [...slots.keys()][index]; },
  getItem(key) { return slots.get(key) ?? null; }, removeItem(key) { slots.delete(key); },
  setItem(key, value) { if (deny) throw new DOMException('空间不足', 'QuotaExceededError'); slots.set(key, value); },
};
globalThis.location = { origin: 'http://127.0.0.1:4180' };
const api = await nativeApi();
const run = api.fresh(73100);
const before = digest(api.capture(run));
const runtime = api.capture(run).runtime;
assert((await saveToStorage(run.world, 'old', {}, runtime)).ok);
const prior = [...slots];
deny = true;
for (const slot of ['new', 'old']) {
  const result = await saveToStorage(run.world, slot, {}, runtime);
  assert.equal(result.ok, false);
  assert.equal(result.errorName, 'QuotaExceededError');
  assert.deepEqual([...slots], prior);
}
assert.equal(digest(api.capture(run)), before, 'failed save preserves World and RNG');
assert.equal((await loadFromStorage('old')).seed, run.world.seed);
const bad = await saveToStorage(null, 'bad');
assert.equal(bad.ok, false); assert.equal(bad.stage, 'snapshot');
assert.deepEqual([...slots], prior);

let blob;
const createUrl = URL.createObjectURL, revokeUrl = URL.revokeObjectURL;
URL.createObjectURL = value => { blob = value; return 'blob:test'; };
URL.revokeObjectURL = () => {};
globalThis.document = { createElement() { return { click() {} }; } };
try {
  exportFile(run.world, 'backup.json', runtime);
  const restored = await importFile(blob);
  assert.equal(restored.seed, run.world.seed);
  assert.deepEqual(restored.height, run.world.height);
  await assert.rejects(importFile(new Blob(['{broken'])), SyntaxError);
  assert.equal(digest(api.capture(run)), before, 'failed import preserves live state');
} finally { URL.createObjectURL = createUrl; URL.revokeObjectURL = revokeUrl; }

const caps = storageCapabilities();
assert.equal(caps.origin, 'http://127.0.0.1:4180');
assert.equal(storageSafetyFacts({ world: { w:512 }, capabilities: caps }).status, '容量风险 · 建议导出文件');
assert.match(storageSafetyFacts({ capabilities: caps }).capacity, /未提供/);
assert.match(storageSafetyFacts({ estimate:{usage:1,quota:100} }).capacity, /整个站点/);
assert.match(storageSafetyFacts({ estimate:{usage:90,quota:100} }).capacity, /用量较高/);
assert.match(storageSafetyFacts({ estimate:{usage:NaN,quota:100} }).capacity, /未提供/);
assert.match(storageSafetyFacts({ outcome:{ok:false} }).guidance, /未保存成功.*导出文件/);
assert.equal(storageSafetyFacts({ capabilities:{backend:'IndexedDB'} }).status, '可尝试保存');
assert.equal(storageSafetyFacts({ world:{day:36000}, capabilities:{backend:'IndexedDB'} }).status, '容量风险 · 建议导出文件');
const elements = new Map();
function element() {
  return { children: [], textContent: '', style:{}, attributes:{}, listeners:{},
    setAttribute(k,v) { this.attributes[k]=v; },
    addEventListener(type, fn) { this.listeners[type]=fn; },
    append(...children) { this.children.push(...children); },
    click() { this.listeners.click?.(); },
  };
}
const mount=element(); let exported=0;
elements.set('inkBtnExport',{click(){exported++;}});
globalThis.document={ createElement:element, getElementById:id=>elements.get(id) };
const sandbox={world:run.world};
const safety=createStorageSafety(sandbox,{mount});
const panel=mount.children[0], status=panel.children[1], backup=panel.children[4];
const priorRequest=safety.beforeSave(run.world);assert.match(status.textContent,/正在保存/);
safety.reportSave({ok:false},priorRequest);assert.match(status.textContent,/保存失败/);
backup.click();assert.equal(exported,1,'visible backup forwards to formal export command');
sandbox.world={w:512,h:320,day:0};
safety.refresh();assert.doesNotMatch(status.textContent,/保存失败/,'old outcome cleared on world identity change');
safety.reportSave({ok:true},priorRequest);assert.doesNotMatch(status.textContent,/已保存/,'late save cannot mark new world saved');
const first=safety.beforeSave(sandbox.world), latest=safety.beforeSave(sandbox.world);
safety.reportSave({ok:true},first);assert.match(status.textContent,/正在保存/,'earlier same-world result cannot replace newer pending status');
safety.reportSave({ok:true},latest);assert.match(status.textContent,/已保存/);
console.log('V03 storage UI fixture passed: pending, failure, export command, switched world and late result');
console.log('V03 storage safety passed: quota, overwrite, snapshot/import protection, exact file backup, origin and capacity facts');

for (const file of (process.env.INKBOX_V03_STORAGE_SAVES || '').split(';').filter(Boolean)) {
  const text = fs.readFileSync(file, 'utf8');
  const restored = await importFile(new Blob([text]));
  const source = JSON.parse(text);
  assert.equal(restored.seed, source.seed); assert.equal(restored.day, source.day);
  URL.createObjectURL = value => { blob = value; return 'blob:test'; };
  URL.revokeObjectURL = () => {};
  try {
    exportFile(restored, 'mature-backup.json', source.runtime || null);
    const recovered = await importFile(blob);
    assert.equal(recovered.seed, restored.seed); assert.equal(recovered.day, restored.day);
    assert.deepEqual(recovered.height, restored.height);
    assert.equal(recovered.entities.length, restored.entities.length);
  } finally { URL.createObjectURL = createUrl; URL.revokeObjectURL = revokeUrl; }
  console.log(`Imported formal file backup ${file} day=${restored.day}`);
}
