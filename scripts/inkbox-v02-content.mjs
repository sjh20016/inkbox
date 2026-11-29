import assert from 'node:assert/strict';
import { World } from '../src/inkbox/world/World.js';
import { placeHeavenLaw, heavenLawFactorAt } from '../src/inkbox/sim/heavenLaws.js';
import { LAW_NAMES } from '../src/inkbox/ui/v02/heavenControls.js';
import { EYE_MODES, readEyeField, readEyeObjects } from '../src/inkbox/ui/v02/eyeFacts.js';
import { interpretNews, readWorldNews } from '../src/inkbox/ui/worldNews.js';
import { powerCategory, TOOL_BY_ID } from '../src/inkbox/ui/tools.js';

const world = new World(48, 32, 170);
world.qi.fill(.71);
world.leylines = [{ id: 1, x: 15, y: 14, radius: 5, baseStrength: .6, strength: .4 }];
world.territory = new Int16Array(world.size).fill(1);
world.factions = [
  { id: 1, name: '甲宗', capitalX: 13, capitalY: 12, war: new Set([2]), leylines: [] },
  { id: 2, name: '乙宗', capitalX: 28, capitalY: 18, war: new Set([1]), leylines: [] },
];
world.transit = { journeys: [
  { id: 6, kind: 'cargo', cargo: { food: 24 }, status: 'active', position: { x: 21, y: 16 } },
  { id: 7, kind: 'cargo', cargo: { food: 0 }, status: 'arrived', position: { x: 22, y: 16 } },
] };
assert.equal(new Set(Object.values(LAW_NAMES)).size, 2);
assert.equal(new Set(Object.values(EYE_MODES).map(item => item.name)).size, 4);
assert.equal(powerCategory(TOOL_BY_ID['heaven-law']), '天宪');
for (const [type, x, scale] of [['tide', 12, 1.25], ['wane', 34, .75]]) {
  assert(LAW_NAMES[type]);
  assert(placeHeavenLaw(world, { type, x, y: 18, radius: 8, level: 2, durationYears: 30 }).ok);
  assert.equal(heavenLawFactorAt(world, x, 18), scale);
}
const before = JSON.stringify(world);
assert.equal(readEyeField(world, 'qi').cells[0].value, world.qi[0]);
assert.equal(readEyeField(world, 'factions').cells[0].value, world.territory[0]);
const qi = readEyeObjects(world, 'qi');
assert(qi.marks.some(row => row.name.includes('40% · 衰')));
assert.deepEqual(qi.marks.filter(row => row.type === 'law').map(row => row.name), Object.values(LAW_NAMES));
const factions = readEyeObjects(world, 'factions');
assert.equal(factions.links.length, 1);
assert.equal(factions.links[0].label, '交战');
assert.deepEqual(factions.marks.filter(row => row.type === 'journey').map(row => row.id), [6]);
const news = readWorldNews(world);
assert.equal(news.length, 2);
assert(news.every(row => row.ref.type === 'law' && Number.isFinite(row.day) && interpretNews(row)));
assert.equal(JSON.stringify(world), before, 'observation and content projection do not write authority');
console.log('V0.2 content IDs, formal map facts, news, real conditions and read purity passed');
