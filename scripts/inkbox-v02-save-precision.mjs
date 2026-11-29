import assert from 'node:assert/strict';
import { nativeApi } from './inkbox-wx-e0-replay.mjs';
import { serializeWorld, deserializeWorld, saveToStorage } from '../src/inkbox/io/save.js';
import { placeHeavenLaw } from '../src/inkbox/sim/heavenLaws.js';
import { APP } from '../src/inkbox/core/config.js';

const api = await nativeApi();
const a = api.fresh(20260914);
api.advance(a, 3);
const saved = api.capture(a);
assert.equal(saved.v, 11);
assert.equal(saved.runtime.exact, true);
assert(saved.terrain.exact?.layers.height);
const restored = api.restore(saved);
for (const key of ['height','water','temp','moist','veg','fire','riverBase'])
  assert.deepEqual(restored.world[key], a.world[key], `exact ${key}`);
api.advance(a, 3); api.advance(restored, 3);
const facts = value => { const { terrain, ...rest } = value; return rest; };
assert.deepEqual(facts(api.capture(restored)), facts(api.capture(a)), 'first post-load world/runtime fact');

const legacy = structuredClone(saved); delete legacy.terrain.exact;
const old = deserializeWorld(legacy);
assert.notDeepEqual(old.height, a.world.height, 'old v11 quantization remains accepted');
const corrupt = structuredClone(saved);
corrupt.terrain.exact.layers.height = corrupt.terrain.exact.layers.height.slice(0,-4);
assert.throws(() => deserializeWorld(corrupt), /Invalid exact terrain/);
const conflict = structuredClone(saved);
conflict.terrain.exact.layers.height = conflict.terrain.exact.layers.water;
assert.throws(() => deserializeWorld(conflict), /Exact terrain conflicts/);

assert.equal(serializeWorld(a.world).heavenLaws, undefined, 'absent old block stays absent');
const law = placeHeavenLaw(a.world,{type:'tide',x:8,y:8,radius:3,level:1,durationYears:10});
assert.equal(law.ok,true);
const withLaw = serializeWorld(a.world);
assert.deepEqual(deserializeWorld(withLaw).heavenLaws, a.world.heavenLaws);
const badLaw = structuredClone(withLaw); badLaw.heavenLaws.entries[0].radius = -1;
assert.throws(() => deserializeWorld(badLaw), /invalid-heaven-laws/);
const nullLaw = structuredClone(withLaw); nullLaw.heavenLaws = null;
assert.throws(() => deserializeWorld(nullLaw), /Invalid heaven laws block/);

const slotKey = `${APP.saveKey}:old`;
const slots = new Map([[slotKey,'keep']]);
globalThis.localStorage = {
  setItem(key, value) { if (value.length > 100) throw new Error('QuotaExceeded'); slots.set(key,value); },
  getItem(key) { return slots.get(key) || null; },
};
const denied = await saveToStorage(a.world, 'old', {}, api.capture(a).runtime);
assert.equal(denied.ok,false);
assert.match(denied.error,/QuotaExceeded/);
assert.equal(slots.get(slotKey),'keep','failed quota write preserves prior slot');
console.log('v11 exact terrain, old v11 compatibility, corrupt block rejection, heaven laws and quota gate passed');
