import assert from 'node:assert/strict';
import { SPECIES } from '../src/inkbox/core/config.js';
import { CRISES, FORBIDDEN_TECHNIQUES, MANUALS } from '../src/inkbox/core/lore.js';
import { deserializeWorld, serializeWorld } from '../src/inkbox/io/save.js';
import { grantForbidden } from '../src/inkbox/sim/divine.js';
import { WorldEvents } from '../src/inkbox/sim/worldEvents.js';
import { World } from '../src/inkbox/world/World.js';

function makeCultivator(world, name, x, level, benefits = {}) {
  return world.addEntity({
    sp: SPECIES.HUMAN, name, x, y: 10, level, hp: 100, maxHp: 100, exp: 20,
    karma: 0, pollution: 0, fortune: 11, techniques: [], ...benefits,
  });
}

function pausedLegacyEvents(extra = {}) {
  return {
    version: 1, nextEventId: 1,
    envoyIn: 1, alchemyIn: 2, secretIn: 90, caveIn: 100, formationIn: 110, crisisIn: 120,
    activeCrises: [], history: [], ...extra,
  };
}

{
  const world = new World(64, 64, 1641);
  const student = makeCultivator(world, '受术者', 10, 15, { hp: 20 });
  const distantMaster = makeCultivator(world, '远处修士', 50, 30);
  let draws = 0;
  const result = grantForbidden(world, 10, 10, 2, () => { draws += 1; return 0; });
  const technique = FORBIDDEN_TECHNIQUES[0];
  assert.equal(result, `受术者修得禁术「${technique.name}」`);
  assert.equal(draws, 1, 'only the technique draw is needed');
  assert.equal(student.hp, 20);
  assert.equal(distantMaster.hp, 100);
  assert.equal(student.exp, 290);
  assert.equal(student.pollution, 12);
  assert.equal(student.karma, 6);
  assert.deepEqual(world.chronicle.map(row => row.kind), ['karma', 'forbidden']);
  assert.equal(world.chronicle.at(-1).text, `【受术者】修习${technique.name}，${technique.sign}。`);
  assert.ok(!world.chronicle.some(row => row.text.includes(distantMaster.name)));
}

{
  const world = new World(64, 64, 1642);
  const novice = makeCultivator(world, '清修者', 10, 15);
  const established = makeCultivator(world, '旧卷修士', 50, 30, {
    beast: '玄鹿', lastBeastDay: 360, forbidden: FORBIDDEN_TECHNIQUES[0].name,
    karma: 6, pollution: 12, exp: 560, techniques: [MANUALS[0]],
  });
  world.worldEventState = pausedLegacyEvents();
  const resumed = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world))));
  const noviceAfterLoad = resumed.entities.find(entity => entity.id === novice.id);
  const establishedAfterLoad = resumed.entities.find(entity => entity.id === established.id);
  const events = new WorldEvents(resumed, () => assert.fail('retired events must not draw'), resumed.worldEventState);
  const before = structuredClone(resumed.entities);
  resumed.day = 3;
  events.step(3);
  assert.deepEqual(resumed.entities, before);
  assert.equal(noviceAfterLoad.forbidden, null);
  assert.equal(establishedAfterLoad.beast, established.beast);
  assert.equal(establishedAfterLoad.lastBeastDay, established.lastBeastDay);
  assert.equal(establishedAfterLoad.forbidden, established.forbidden);
  assert.deepEqual(establishedAfterLoad.techniques, established.techniques);
  assert.equal(establishedAfterLoad.pollution, established.pollution);
  assert.equal(establishedAfterLoad.exp, established.exp);
  assert.equal(resumed.chronicle.length, 0);
  assert.equal(resumed.worldEventState.envoyIn, 1);
  assert.equal(resumed.worldEventState.alchemyIn, 2);
  assert.equal(resumed.worldEventState.secretIn, 87);
  assert.equal(resumed.worldEventState.caveIn, 97);
  assert.equal(resumed.worldEventState.formationIn, 107);
  assert.equal(resumed.worldEventState.crisisIn, 117);
}

{
  const world = new World(64, 64, 1643);
  const crisis = CRISES[0];
  const active = {
    id: 121, key: crisis.key, name: crisis.name, note: crisis.note, villageId: 999, status: 'active',
    startedDay: 0, durationDays: 5, outcome: null, provenance: { labels: ['active'] },
  };
  const state = pausedLegacyEvents({
    activeCrises: [active],
    history: Array.from({ length: 120 }, (_, index) => ({
      id: index + 1, key: crisis.key, name: crisis.name, status: 'resolved',
      provenance: { labels: ['legacy'] },
    })),
  });
  const events = new WorldEvents(world, () => assert.fail('timer still has time'), state);
  const before = world.worldEventState;
  state.history[1].provenance.labels.push('source mutation');
  active.provenance.labels.push('source mutation');
  assert.deepEqual(before.history[1].provenance.labels, ['legacy']);
  assert.deepEqual(events.activeCrises[0].provenance.labels, ['active']);
  const liveEntry = events.activeCrises[0];
  events.step(1);
  const after = world.worldEventState;
  assert.notEqual(before.history, after.history);
  assert.equal(before.history[0].id, 1);
  assert.equal(before.activeCrises[0].status, 'active');
  assert.equal(after.history.length, 120);
  assert.equal(after.history[0].id, 2);
  assert.equal(after.history.at(-1).id, 121);
  assert.equal(after.history.at(-1).status, 'failed');
  assert.equal(after.activeCrises.length, 0);
  liveEntry.provenance.labels.push('later mutation');
  assert.deepEqual(after.history.at(-1).provenance.labels, ['active']);
  assert.throws(() => after.history.at(-1).provenance.labels.push('snapshot mutation'), TypeError);
  assert.throws(() => after.history.pop(), TypeError);
  events.step(1);
  assert.equal(world.worldEventState.history, after.history);
  assert.equal(world.worldEventState.nextEventId, 122);
  const resumed = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(world))));
  const restored = new WorldEvents(resumed, () => assert.fail('restore must not draw'), resumed.worldEventState);
  assert.deepEqual(restored.snapshot(), events.snapshot());
}

console.log('world event cleanup passed');
