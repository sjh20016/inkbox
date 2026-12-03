import assert from 'node:assert/strict';
import { TERRAIN, SPECIES } from '../src/inkbox/core/config.js';
import { World } from '../src/inkbox/world/World.js';
import { Life } from '../src/inkbox/sim/life.js';
import { mulberry32, rngStateOf } from '../src/inkbox/core/noise.js';
import { placeHeavenLaw, endHeavenLaw } from '../src/inkbox/sim/heavenLaws.js';
import { maintenancePressure, aidSettlement } from '../src/inkbox/sim/settlementResilience.js';
import { readWorldNews } from '../src/inkbox/ui/worldNews.js';

// Compare the normal sampler against the previous formal scoring and RNG state.
for (let seed = 1; seed <= 20; seed++) {
  const world = new World(40, 40, seed);
  const e = { id: 1, x: 20, y: 20, relations: new Map() };
  const a = Object.assign(Object.create(Life.prototype), { world, rng: mulberry32(seed) });
  const b = Object.assign(Object.create(Life.prototype), { world, rng: mulberry32(seed) });
  assert.deepEqual(a.cultivationSpot(e), b.findBestTile(e, 16,
    i => world.qi[i] + (world.struct[i] ? -0.4 : 0)));
  assert.equal(rngStateOf(a.rng), rngStateOf(b.rng));
  assert.equal(e.log, undefined);
}
const world = new World(24, 24, 42);
world.day = 30; world.qi.fill(.5); world.struct.fill(0);
const actor = { id: 1, name: '试修', x: 12, y: 12, hp: 100, relations: new Map(), log: [] };
world.entities = [actor];
const law = placeHeavenLaw(world, { type: 'tide', x: 17, y: 12, radius: 3, level: 3, durationYears: 30 });
assert(law.ok);
const local = Object.assign(Object.create(Life.prototype), { world });
local.findBestTile = (_e, _radius, score) => {
  const candidates = [[7,12],[17,12]];
  let best = null; let bestScore = -Infinity;
  for (const point of candidates) {
    const value = score(world.idx(...point));
    if (value > bestScore) { best = point; bestScore = value; }
  }
  return best;
};
assert.deepEqual(local.cultivationSpot(actor), [17,12]);
assert.equal(actor.log[0].kind, 'environment-choice');
assert.deepEqual(readWorldNews(world).find(row => row.kind === 'cultivation')?.ref,
  { type: 'position', plane: 'mortal', x: 17, y: 12 }, 'news can revisit the chosen destination');
local.cultivationSpot(actor);
assert.equal(actor.log.filter(row => row.kind === 'environment-choice').length, 1, 'annual response feedback is bounded');
actor.clan = 1;
assert.deepEqual(local.cultivationSpot(actor), [17,12], 'large enough actual gain can overcome ties');
endHeavenLaw(world, law.law.id);
assert.deepEqual(local.cultivationSpot(actor), [7,12]);
const line = world.addLeyline({ x: 12, y: 12, strength: 1 });
const sect = { id: 1, name: '试宗', destroyedDay: -1, stability: 80, pop: 3,
  villages: [1], leylines: [line.id], resources: {spiritStone: 3, provisions: 20} };
const village = { id: 1, name: '试村', faction: 1, x: 12, y: 12,
  hp: 70, food: 100, houses: [], pop: 3, foundedDay: 0, history: [] };
world.villages = [village]; world.factions = [sect];
world.height.fill(.4); world.type.fill(TERRAIN.GRASS); world.water.fill(0); world.fire.fill(0);
assert.equal(maintenancePressure(world, sect), false);
const wane = placeHeavenLaw(world, {type:'wane', x:12,y:12,radius:3,level:2,durationYears:30});
assert(wane.ok);
assert.equal(maintenancePressure(world, sect), true);
aidSettlement(world, village, 30);
assert.equal(village.hp, 70);
assert.equal(sect.resources.spiritStone, 3);
assert(village.history.some(entry => entry.type === 'maintenance-pressure'));
world.day = 60; village.hp = 50;
aidSettlement(world, village, 30);
assert.equal(village.hp, 57, 'urgent repair is still funded');
assert.equal(sect.resources.spiritStone, 1);
sect.resources.spiritStone = 20;
assert.equal(maintenancePressure(world, sect), false, 'reserves prevent forced austerity');
endHeavenLaw(world, wane.law.id);
sect.resources.spiritStone = 3;
assert.equal(maintenancePressure(world, sect), false);
console.log('V021 response: neutral sampler/RNG, local yield selection, bounded facts, real maintenance budget and urgent aid passed');

// R6 is a separate intentional gameplay rule, requiring a current restored
// positive relationship and a directly walkable route to a nearby known body.
world.day = 90;
Object.assign(actor, {sp: SPECIES.CULTIVATOR, age: 10000, lifespan: 100000,
  maxHp: 100, hp: 100, pastLife: {remembered:true, choice:'accept', bonds:[[2,'peer']], met:[]}, log: []});
const friend = {id:2, name:'旧友', x:17,y:12,sp:SPECIES.CULTIVATOR,hp:100,age:10000,lifespan:100000};
world.entities = [actor, friend];
actor.relations = new Map([[2,{type:'peer',score:80}]]);
local.grid = new Map(); local.cellSize = 8; local.rebuildGrid();
assert.deepEqual(local.pastFriendPlan(actor), {x:17,y:12,state:'wander',duration:8});
assert.equal(actor.pastLife.met.length, 0, 'a seek is not a meeting');
assert.equal(local.pastFriendPlan(actor), null, 'annual seek bound');
actor.log = []; friend.possessedBy = {soul:1};
assert.equal(local.pastFriendPlan(actor), null, 'changed body identity is excluded');
friend.possessedBy = null; actor.pastLife.choice = 'refuse';
assert.equal(local.pastFriendPlan(actor), null, 'refused memories confer no seek');
actor.pastLife.choice = 'accept'; world.type[world.idx(15,12)] = TERRAIN.OCEAN;
assert.equal(local.pastFriendPlan(actor), null, 'unwalkable route is excluded');
world.type[world.idx(15,12)] = TERRAIN.GRASS;
actor.relations.get(2).score = -10;
assert.equal(local.pastFriendPlan(actor), null, 'broken relationship is excluded');
console.log('V021 past friend: local known original identity, accepted memory, direct route, annual bound and no synthetic meeting passed');
