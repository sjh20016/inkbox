import assert from 'node:assert/strict';
import fs from 'node:fs';
import { gzipSync } from 'node:zlib';
import { nativeApi } from './inkbox-wx-e0-replay.mjs';

const api = await nativeApi();
function firstDiff(a, b, at = '$') {
  if (Object.is(a, b)) return null;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return { path:at, a, b };
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const d = firstDiff(a[key], b[key], `${at}.${key}`);
    if (d) return d;
  }
  return null;
}
const facts = value => { const { terrain, ...rest } = value; return rest; };
function intakeAtSplit(run) {
  const { world } = run, entity = world.entities[0];
  const cell = world.idx(Math.floor(entity.x), Math.floor(entity.y));
  return { id: entity.id, name: entity.name, x: entity.x, y: entity.y, cell,
    fertility: world.fertility(cell), carried: entity.carried };
}
const results = [];
for (const seed of [20260914, 73101, 61003]) {
  const a = api.fresh(seed);
  api.advance(a, 3);
  const saved = api.capture(a);
  const oldShape = structuredClone(saved); delete oldShape.terrain.exact;
  const oldJson = JSON.stringify(oldShape), exactJson = JSON.stringify(saved);
  const b = api.restore(oldShape);
  const c = api.restore(oldShape);
  const restored = api.restore(saved);
  const beforeIntake = { continuous: intakeAtSplit(a), legacy: intakeAtSplit(b), exact: intakeAtSplit(restored) };
  for (const key of ['height', 'water', 'temp', 'moist', 'veg', 'fire', 'riverBase', 'qi']) c.world[key].set(a.world[key]);
  const splitNonTerrainDifference = firstDiff(facts(saved), facts(api.capture(b)));
  const rawTerrainDelta = {};
  for (const key of ['height', 'water', 'temp', 'moist', 'veg', 'fire', 'riverBase']) {
    let changed = 0, maxAbsDelta = 0;
    for (let i = 0; i < a.world[key].length; i++) {
      const delta = Math.abs(a.world[key][i] - b.world[key][i]);
      if (delta) { changed++; maxAbsDelta = Math.max(maxAbsDelta, delta); }
    }
    rawTerrainDelta[key] = { changed, maxAbsDelta };
  }
  api.advance(a, 3); api.advance(b, 3); api.advance(c, 3); api.advance(restored, 3);
  const x = api.capture(a), y = api.capture(b), z = api.capture(c), exact = api.capture(restored);
  results.push({ seed, splitDay: 3, afterDay: 6, rawTerrainDelta, beforeIntake,
    lifeRng: { atSplit: saved.runtime.life.rng, continuous: x.runtime.life.rng, legacy: y.runtime.life.rng, exact: exact.runtime.life.rng },
    saveSize:{oldJson:Buffer.byteLength(oldJson),oldGzip:gzipSync(oldJson).length,exactJson:Buffer.byteLength(exactJson),exactGzip:gzipSync(exactJson).length},
    encodedTerrainEqual: JSON.stringify(x.terrain) === JSON.stringify(y.terrain),
    splitNonTerrainDifference,
    firstNonTerrainDifference: firstDiff(facts(x), facts(y)),
    rawTerrainRestoredDifference: firstDiff(facts(x), facts(z)),
    exactWorldDifference: firstDiff(x, exact),
    entities: [a.world.entities.length, b.world.entities.length] });
  assert.equal(saved.v, 11);
  assert.equal(results.at(-1).exactWorldDifference, null);
}
fs.mkdirSync('reports/local/v02/restore', { recursive: true });
fs.writeFileSync('reports/local/v02/restore/three-seeds-short.json', JSON.stringify({ source:'current worktree', results }, null, 2) + '\n');
console.log(JSON.stringify(results));
