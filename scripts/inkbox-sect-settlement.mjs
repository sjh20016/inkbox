import assert from 'node:assert/strict';
import { SPECIES, TERRAIN } from '../src/inkbox/core/config.js';
import { sectSupplyStatus } from '../src/inkbox/sim/sectEconomy.js';
import { foundSect, stepSects } from '../src/inkbox/sim/sects.js';
import { World } from '../src/inkbox/world/World.js';

const world = new World(32, 32, 2201);
world.day = 10000;
world.height.fill(0.48);
world.type.fill(TERRAIN.GRASS);
const sect = foundSect(world, 12, 12, null, () => 0.99, { fixture: true });
sect.resources.provisions = 1;

const village = { id: 7, x: 12, y: 12, faction: sect.id, food: 50.046875, hp: 100, fieldTiles: [] };
sect.villages.push(village.id);
world.villages.push(village);
function person(id, level = 0, changes = {}) {
  return { id, name: `人${id}`, sp: level ? SPECIES.CULTIVATOR : SPECIES.HUMAN,
    hp: 100, age: 30 * 360, lifespan: 100 * 360, level, faction: sect.id,
    x: 12, y: 12, village: village.id, ...changes };
}
for (let i = 1; i <= 20; i += 1) world.entities.push(person(i));
const disciple = person(21, 5);
world.entities.push(disciple, person(22, 5), person(23, 5, { hp: 0 }),
  person(24, 5, { age: 100 * 360 }), person(25, 5, { _ascended: true }));

const initialReputation = sect.reputation;
assert.equal(sectSupplyStatus(world, sect).canRecruit, true);
let centerChecks = 0;
const isWalkable = world.isWalkable.bind(world);
world.isWalkable = (index) => {
  if (index === world.idx(12, 12)) centerChecks += 1;
  return isWalkable(index);
};
function step() {
  stepSects(world, {}, 3, () => { assert.fail('This settlement has no random decision'); });
}

step();
assert.equal(centerChecks, 1, 'settlement and reputation share one village assessment');
assert.equal(village.food, 50);
assert.equal(sect.economy.lastSupplied, 0.015625);
assert.equal(sect.economy.lastConsumed, 2 * 0.0025 * 3);
assert.equal(sectSupplyStatus(world, sect).canRecruit, false);
const normalChange = (2 / 17 - 0.45) * 3 * 0.012;
assert.equal(sect.reputation, initialReputation + (normalChange - 3 * 0.001),
  'reputation uses recruitment after food is drawn down to the reserve');

world.day += 3;
disciple.faction = 0;
village.food += 10;
step();
assert.equal(sect.pop, 1);
assert.equal(sect.economy.lastConsumed, 0.0025 * 3, 'upkeep sees the new membership on the next step');
assert.equal(sectSupplyStatus(world, sect).canRecruit, true);

console.log('Sect settlement: one village assessment, post-tribute recruitment, and live upkeep passed');
