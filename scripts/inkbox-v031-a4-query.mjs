import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { manageCommittedWorlds, beginCompleteStep, publishCompleteStep, publishAfterCommand,
  getCommittedFrame, getCommittedQuery, disposeCommittedWorlds } from '../src/inkbox/presentation/readView/committedStore.js';
import { configureFrameBreakdown, snapshotFrameBreakdown } from '../src/inkbox/dev/frameBreakdown.js';
import { noteTerrainCell } from '../src/inkbox/world/terrainChanges.js';

function world(plane = 'mortal', count = 1000) {
  const w = 16, h = 12, size = w * h;
  return { plane, w, h, size, seed: 123, day: 100, reliefScale: 10,
    height: new Float32Array(size).fill(.3), water: new Float32Array(size),
    veg: new Float32Array(size), fire: new Float32Array(size), type: new Uint8Array(size),
    entities: Array.from({ length: count }, (_, i) => ({ id: i + 1, name: 'person-' + i,
      x: 3, y: 4, hp: 5, maxHp: 10, sp: 'human', level: 0, state: 'idle' })),
    factions: [], villages: [], settlementRuins: [], wanling: { units: [] }, wraiths: [] };
}
const root = world(); root.upper = world('upper', 2); root.nether = world('nether', 3);
configureFrameBreakdown({ enabled: true });
manageCommittedWorlds(root);
for (let i = 0; i < 20; i++) {
  beginCompleteStep(root); root.day += 3; publishCompleteStep(root);
}
const builds = () => snapshotFrameBreakdown().samples.filter(row => row.name === 'readView.queryBuild');
assert.equal(builds().length, 0, 'unqueried publications build zero query records');
const currentFrame = getCommittedFrame(root);
const firstStart = performance.now();
const oldQuery = getCommittedQuery(root);
const firstReadMs = performance.now() - firstStart;
assert.equal(builds().length, 1);
assert.equal(builds()[0].entityCopies, 1000);
const repeatStart = performance.now();
for (let i = 0; i < 100; i++) assert.equal(getCommittedQuery(root), oldQuery);
const repeatReadMs = performance.now() - repeatStart;
assert.equal(builds().length, 1, 'repeated readers reuse the frame query');
assert(Object.isFrozen(oldQuery) && Object.isFrozen(oldQuery.entities) && Object.isFrozen(oldQuery.entities[0]));
const oldBytes = JSON.stringify(oldQuery);
beginCompleteStep(root);
root.entities[0].x = 9; root.entities[0].hp = 2; root.day += 3;
assert.equal(getCommittedQuery(root), oldQuery, 'incomplete draft remains unpublished');
publishCompleteStep(root);
assert.equal(builds().length, 1, 'a new frame stays unqueried until requested');
const next = getCommittedQuery(root);
assert.notEqual(next, oldQuery);
assert.equal(next.entities[0].entityId, 1); assert.equal(next.entities[0].x, 9);
assert.equal(next.entities[0].hpRatio, .2);
assert.equal(next.commitSequence, oldQuery.commitSequence + 1);
assert.equal(next.committedDay, oldQuery.committedDay + 3);
assert.equal(currentFrame.entities[0].x, 3);
assert.equal(JSON.stringify(oldQuery), oldBytes);
assert.equal(getCommittedQuery(root, 'upper'), getCommittedQuery(root.upper));
assert.equal(getCommittedQuery(root.upper, 'nether'), null);
assert.deepEqual(getCommittedQuery(root, 'nether').entities.map(e => e.entityId), [1, 2, 3]);
assert.equal(getCommittedQuery(root, 'missing'), null);
for (let i = 0; i < 8; i++) {
  root.height[i] = .5; noteTerrainCell(root, 'height', i); publishAfterCommand(root);
}
const commandQuery = getCommittedQuery(root);
assert.equal(commandQuery.commitSequence, next.commitSequence + 8);
assert.equal(commandQuery.entities[0].x, 9);
assert.equal(JSON.stringify(oldQuery), oldBytes);
const previousGeneration = commandQuery.worldGeneration;
disposeCommittedWorlds(root);
assert.equal(getCommittedQuery(root), null);
assert.equal(JSON.stringify(oldQuery), oldBytes, 'held query survives disposed session');
manageCommittedWorlds(root);
assert.notEqual(getCommittedQuery(root).worldGeneration, previousGeneration);
const replacement = world(); manageCommittedWorlds(replacement);
assert.notEqual(getCommittedQuery(replacement).worldGeneration, previousGeneration);
const report = { pass: true, publicationsWithoutQuery: 21, unconsumedQueryBuilds: 0,
  firstReadEntityCount: oldQuery.entities.length, firstReadMs, cachedReads: 100, repeatReadMs,
  initialIdentity: { worldGeneration: oldQuery.worldGeneration, sequence: oldQuery.commitSequence,
    day: oldQuery.committedDay, entityId: oldQuery.entities[0].entityId },
  finalSequence: commandQuery.commitSequence, scope: 'Targeted immutable query fixture; wall time is not whole-game CPU' };
disposeCommittedWorlds(root); disposeCommittedWorlds(replacement);
configureFrameBreakdown({ enabled: false });
console.log(JSON.stringify(report, null, 2));
