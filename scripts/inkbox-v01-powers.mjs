import assert from 'node:assert/strict';
import { rngStream } from '../src/inkbox/core/noise.js';
import { World } from '../src/inkbox/world/World.js';
import { canAccess } from '../src/inkbox/core/mapAccess.js';
import { recomputeAll } from '../src/inkbox/world/terrain.js';
import { transitGeographyVersion } from '../src/inkbox/world/transitGeography.js';
import { wanlingResonanceAt } from '../src/inkbox/world/wanlingInfluence.js';
import { requestWanling } from '../src/inkbox/sim/wanling.js';
import { Life } from '../src/inkbox/sim/life.js';
import { foundSect, stepSects } from '../src/inkbox/sim/sects.js';
import { deserializeWorld, serializeWorld } from '../src/inkbox/io/save.js';
import { History } from '../src/inkbox/sim/powers.js';
import { normalizeJournal, receiptRevisit } from '../src/inkbox/sim/journal.js';
import { observeToolAfter, observeToolBefore } from '../src/inkbox/sim/toolPresentation.js';
import { TOOL_BY_ID } from '../src/inkbox/ui/tools.js';
import { initializePlayableScenario } from '../src/inkbox/world/playableScenarios.js';
import { generateWorld } from '../src/inkbox/world/worldgen.js';
import { enableWanxiang } from '../src/inkbox/wanxiang/runtime.js';
import { WORLD_PRESETS } from '../src/inkbox/core/config.js';

const world = new World(48, 40, 914);
world.height.fill(.5);
world.moist.fill(.5);
world.temp.fill(.6);
recomputeAll(world);
const rng = rngStream(914);
const history = new History();
const life = new Life(world, rng);

function power(id, leylineMode, x = 20, y = 20, targetLeylineId) {
  const tool = TOOL_BY_ID[id];
  const ctx = { world, life, events: life.events, x: x + .5, y: y + .5, radius: 4, history, rng, leylineMode, targetLeylineId };
  history.begin();
  const before = observeToolBefore(ctx, tool);
  ctx.result = tool.apply(ctx);
  const impact = observeToolAfter(ctx, before);
  history.queueToolReceipt(ctx, before, impact);
  assert.equal(history.end(tool.name), false, 'one-shot object powers do not enter terrain undo');
  return history.lastJournalReceipt;
}

const geography = transitGeographyVersion(world);
const initialQi = world.qiAt(world.idx(20, 20));
const creation = power('leyline', 'create');
assert(creation && creation.mode === 'create');
const line = world.leylineById(creation.objectId);
assert(world.qiAt(world.idx(20, 20)) > initialQi);
assert.equal(power('leyline', 'create'), null, 'repeated placement on the same tile creates no duplicate');
const original = line.strength;
const rngBefore = rng.getState();
const decline = power('leyline', 'weaken', 20, 20, line.id);
assert(decline && decline.strength < original && decline.beforeStrength === original);
assert.equal(power('leyline', 'weaken', 20, 20, -1), null, 'stale exact targets never fall back to another vein');
assert.equal(power('leyline', 'restore').strength, original);
assert.equal(power('leyline', 'restore'), null, 'restoring a healthy vein produces no receipt');
for (let i = 0; i < 12; i++) power('leyline', 'weaken');
assert.equal(line.strength, .1);
assert.equal(power('leyline', 'weaken'), null);
for (let i = 0; i < 12; i++) power('leyline', 'strengthen');
assert.equal(line.strength, 1);
assert.deepEqual(rng.getState(), rngBefore, 'adjustments have no player RNG draw');
assert.equal(transitGeographyVersion(world), geography, 'qi-only edit does not invalidate land routes');
assert(requestWanling(world, 'dijiang', 20, 20).ok);
assert.equal(wanlingResonanceAt(world, 20, 20), .08, 'Dijiang still sees the original vein');

life.spawn(20, 20, 'cultivator', 1, 0, { genesis: true });
const sect = foundSect(world, 20, 20, world.entities.find(e => e.sp === 'cultivator'), rng);
assert(sect);
sect.leylines = [line.id]; line.owner = sect.id;
const census = sect.resources.spiritStone;
world.day = 1; stepSects(world, life, 1, rng);
assert(sect.resources.spiritStone > census, 'real sect consumes the authoritative vein strength');
assert.equal(line.owner, sect.id);

const cave = power('cave', null, 32, 27);
assert(cave && world.siteById(cave.objectId));
const saved = serializeWorld(world);
assert.equal(saved.v, 11);
assert.equal(saved.journal.receipts.length, 0, 'legacy receipt array excludes new kinds');
const restored = deserializeWorld(JSON.parse(JSON.stringify(saved)));
assert.deepEqual(restored.journal.objectReceipts, world.journal.objectReceipts);
assert.equal(restored.leylineById(line.id).baseStrength, original);
assert(receiptRevisit(restored, decline).targets.some(t => t.type === 'leyline' && t.id === line.id));
const copy = restored.siteById(cave.objectId);
restored.removeSite(copy);
assert(receiptRevisit(restored, cave).uncertain.some(line => line.includes('不可考')));
const damaged = JSON.parse(JSON.stringify(saved.journal));
damaged.objectReceipts.receipts[0].objectId = -1;
assert.throws(() => normalizeJournal(damaged), /手札数据损坏/);

for (const scenario of ['two-sects', 'living-land', 'mountain-sea']) {
  const seed = 123456;
  const scene = generateWorld({ preset: WORLD_PRESETS.small, seed });
  enableWanxiang(scene, { fresh: true });
  initializePlayableScenario(scene, new Life(scene, rngStream(seed)), scenario);
  if (scenario === 'two-sects') assert(scene.factions.length >= 2 && scene.villages.length >= 2);
  if (scenario === 'living-land') assert(scene.villages.filter(v => v.pop > 0 && v.food > 0 && v.houses.length).length >= 3);
  if (scenario === 'mountain-sea') assert(scene.sites.filter(s => s.playerPlanted && canAccess(scene, s.x, s.y)).length >= 2);
}
console.log('V0.1 power transactions, v11 preservation and three genesis scenarios passed');
