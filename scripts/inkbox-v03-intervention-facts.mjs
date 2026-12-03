import assert from 'node:assert/strict';
import { settlementInterventionRows, sectInterventionRows, leylineInterventionRows, personCarriedRows } from '../src/inkbox/ui/v03InterventionFacts.js';
import { heavenLawFactorAt } from '../src/inkbox/sim/heavenLaws.js';
const world = { w: 8, h: 8, day: 5, heavenLaws: { revision: 0, entries: [
  { type: 'tide', level: 2, status: 'active', x: 2, y: 2, radius: 2, endDay: 3600 },
  { type: 'wane', level: 1, status: 'active', x: 2, y: 2, radius: 2, endDay: 3600 },
] } };
const line = { id: 1, name: '原脉', x: 2, y: 2, strength: .5 };
let reads = 0;
world.leylineById = () => { reads++; return line; };
Object.defineProperty(world, 'entities', { get() { throw Error('must not scan entities'); } });
const village = { lastDamageDay: 2, lastDamageReason: '焚林', history: Array.from({ length: 30 }, (_, day) => ({ day, type: 'aid', text: `实录 ${day}` })) };
const before = JSON.stringify(village);
const rows = settlementInterventionRows(world, village);
assert.equal(rows.filter(row => row[0] === '恢复留痕').length, 4);
assert.ok(rows.some(row => row[1].includes('低于 60')));
assert.equal(JSON.stringify(village), before);
assert.ok(settlementInterventionRows(world, {}).some(row => row[1].includes('不能据此认定')));
assert.ok(!settlementInterventionRows(world, village, true).some(row => row[0] === '自然恢复条件'));
assert.ok(sectInterventionRows(world, { leylines: Array.from({ length: 100 }, (_, i) => i) }).length <= 7);
assert.equal(reads, 4);
const facts = leylineInterventionRows(world, line);
assert.ok(facts[0][1].startsWith(String(Number(heavenLawFactorAt(world, 2, 2).toFixed(3)))));
assert.ok(facts.some(row => row[1].includes('不会回滚')));
for (let tide = 0; tide <= 3; tide++) for (let wane = 0; wane <= 3; wane++) {
  const sample = { w: 8, h: 8, heavenLaws: { revision: 0, entries: [
    ...(tide ? [{ type: 'tide', level: tide, status: 'active', x: 2, y: 2, radius: 2 }] : []),
    ...(wane ? [{ type: 'wane', level: wane, status: 'active', x: 2, y: 2, radius: 2 }] : []),
  ] } };
  for (const [x, y] of [[2, 2], [4, 2], [7, 7]]) {
    const expected = String(Number(heavenLawFactorAt(sample, x, y).toFixed(3)));
    assert.ok(leylineInterventionRows(sample, { x, y })[0][1].startsWith(`${expected} 倍`));
  }
}
assert.equal(personCarriedRows({ carried: .2 })[0][0], '进食积累');
assert.deepEqual(personCarriedRows({}), []);
console.log('V0.3 intervention facts: bounded factual rows and consumer parity passed');
