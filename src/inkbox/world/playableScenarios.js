import { SPECIES, STRUCT } from '../core/config.js';
import { DAO_BY_KEY } from '../core/cultivation.js';
import { lifespanForEntity, maxHpFor } from '../sim/cultivation.js';
import { foundSect } from '../sim/sects.js';
import { plantSite } from '../sim/sites.js';

export const PLAYABLE_SCENARIOS = Object.freeze([
  { id: 'classic', label: '寻常天地', detail: '由天地自行演化' },
  { id: 'two-sects', label: '两宗争脉', detail: '两座山门邻近灵脉，各自生息' },
  { id: 'living-land', label: '山河生息', detail: '村落、屋舍与山野生灵一同开篇' },
  { id: 'mountain-sea', label: '山海机缘', detail: '修士与洞府秘境同处山河' },
]);

/** Add only day-zero facts through the regular Life, World and site APIs. */
export function initializePlayableScenario(world, life, scenario = 'classic') {
  if (scenario === 'classic') return;
  if (!PLAYABLE_SCENARIOS.some(item => item.id === scenario)) throw new RangeError('未知初始世界');
  life.processPendingSpawns();
  const rng = life.rng;
  const anchors = world.leylines.map(line => [line.x, line.y]);
  // Pending genesis groups were consumed above; living people provide reliable
  // fallback anchors on maps where leylines lie on unbuildable mountain tiles.
  for (const person of world.entities) if (person.sp === SPECIES.HUMAN) anchors.push([person.x, person.y]);
  const used = [];
  function spot(minDistance = 12) {
    for (const [x, y] of anchors) {
      const found = life.findSpawnSpot(x, y, 8);
      if (found && used.every(p => Math.hypot(found[0] - p[0], found[1] - p[1]) >= minDistance)) {
        used.push(found); return found;
      }
    }
    return null;
  }
  function villageAt(position, factionId = 0) {
    if (!position) return null;
    const [x, y] = position;
    const village = life.foundVillage(x, y, factionId);
    if (!village) return null;
    const residentsBefore = world.entities.length;
    life.spawn(x, y, SPECIES.HUMAN, 9, factionId, { genesis: true, village: village.id });
    village.pop = world.entities.length - residentsBefore;
    village.food = 36;
    const index = world.idx(x, y);
    if (world.struct[index] === STRUCT.NONE) {
      world.struct[index] = STRUCT.HALL;
      village.houses.push({ x, y, type: STRUCT.HALL });
    }
    return village;
  }
  function cultivatorAt(position, level, path = null) {
    const [x, y] = position;
    const before = world.entities.length;
    life.spawn(x, y, SPECIES.CULTIVATOR, 1, 0, { genesis: true });
    const founder = world.entities[before];
    if (!founder) return null;
    // Listed scenarios include existing cultivators at day zero. Native
    // cultivation owns every change after the scene opens.
    founder.level = level;
    if (path) founder.dao = { path: DAO_BY_KEY[path], stage: 0, progress: 0 };
    founder.maxHp = maxHpFor(founder, world.day, world);
    founder.hp = founder.maxHp;
    founder.lifespan = lifespanForEntity(founder, level);
    return founder;
  }
  if (scenario === 'two-sects') {
    for (let n = 0; n < 2; n++) {
      let position = null;
      if (n === 1 && used[0]) {
        const [cx, cy] = used[0];
        for (const [dx, dy] of [[24, 0], [-24, 0], [0, 24], [0, -24], [18, 18], [-18, -18]]) {
          const candidate = life.findSpawnSpot(cx + dx, cy + dy, 8);
          if (candidate && Math.hypot(candidate[0] - cx, candidate[1] - cy) >= 15) {
            position = candidate; used.push(candidate); break;
          }
        }
      }
      position ||= spot(15); if (!position) break;
      const [x, y] = position;
      // Scenario founders are real Life entities with the normal cultivation
      // profile; foundSect applies its ordinary founder eligibility checks.
      const founder = cultivatorAt(position, 10 + n, n === 0 ? 'sword' : 'formation');
      const sect = founder && foundSect(world, x, y, founder, rng);
      villageAt(position, sect?.id || 0);
    }
  } else if (scenario === 'living-land') {
    const first = spot(12);
    if (first) {
      const founder = cultivatorAt(first, 10, 'alchemy');
      const sect = founder && foundSect(world, first[0], first[1], founder, rng);
      villageAt(first, sect?.id || 0);
    }
    for (let n = 1; n < 3; n++) villageAt(spot(12));
    for (let n = 0; n < 3; n++) { const p = spot(5); if (p) life.spawn(p[0], p[1], SPECIES.BEAST, 2); }
  } else if (scenario === 'mountain-sea') {
    for (const [level, path] of [[6, 'sword'], [5, 'alchemy'], [4, 'body'], [3, 'formation'], [1, null]]) {
      const position = spot(7);
      if (position) cultivatorAt(position, level, path);
    }
    if (used[0]) plantSite(world, rng, 'cave', used[0][0], used[0][1]);
    if (used[1]) plantSite(world, rng, 'secret', used[1][0], used[1][1]);
  }
  world.touch({ terrain: false });
}
