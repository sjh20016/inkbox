import { assertCommittedLegacyReadAllowed, committedFrameOf } from '../../presentation/readView/committedRegistry.js';
import { accessBounds } from '../../core/mapAccess.js';

const freeze = Object.freeze;
const inside = (p, circle) => (Math.floor(p.x) - circle.x) ** 2 + (Math.floor(p.y) - circle.y) ** 2 <= circle.radius ** 2;
const BUCKET = 16;

// Called synchronously at a complete committed boundary. Only detached primitive
// facts leave this function. The legacy read is deliberately limited to this slice.
function snapshot(world) {
  assertCommittedLegacyReadAllowed(world);
  if (!world) return null;
  const frame = committedFrameOf(world);
  const buckets = new Map();
  function add(kind, p, extra = {}) {
    if (!Number.isFinite(p?.x) || !Number.isFinite(p?.y)) return;
    const key = `${Math.floor(p.x / BUCKET)},${Math.floor(p.y / BUCKET)}`;
    const row = freeze({ kind, x: p.x, y: p.y, ...extra });
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(row);
  }
  for (const e of frame?.entities || world.entities || []) if (e.hp > 0) add('entity', e, { cultivator: e.level > 0 });
  for (const v of world.villages || []) add('village', v);
  const owners = new Map();
  for (const sect of world.factions || []) {
    add('gate', { x: sect.capitalX, y: sect.capitalY });
    for (const id of sect.leylines || []) {
      if (!owners.has(id)) owners.set(id, []);
      owners.get(id).push(sect.id);
    }
  }
  for (const line of world.leylines || []) add('line', line, {
    owners: freeze([...(owners.get(line.id) || [])]), productive: Number(line.strength) > 0,
  });
  const laws = (frame?.heavenLaws || world.heavenLaws?.entries || []).map(law => freeze({
    id: law.id, type: law.type, x: law.x, y: law.y, radius: law.radius,
    status: law.status, endDay: law.endDay,
  }));
  return { buckets, laws, w: world.w, h: world.h, plane: world.plane || 'mortal',
    day: frame?.committedDay ?? world.day, bounds: accessBounds(world),
    generation: frame?.worldGeneration ?? null, sequence: frame?.commitSequence ?? null,
    limited: !!world.mapProgress && world.mapProgress.stage < 3,
    nextId: world.heavenLaws?.nextId ?? 1 };
}

function permission(data, o) {
  if (data.plane !== 'mortal') return { ok: false, reason: 'wrong-plane' };
  if (!Number.isFinite(data.day) || data.day < 0 || !Number.isSafeInteger(data.w) || !Number.isSafeInteger(data.h)
    || data.w < 1 || data.h < 1) return { ok: false, reason: 'invalid-world' };
  if (!['tide', 'wane'].includes(o.type) || !Number.isInteger(o.x) || !Number.isInteger(o.y)
    || o.x < 0 || o.y < 0 || o.x >= data.w || o.y >= data.h
    || !Number.isInteger(o.radius) || o.radius < 1 || o.radius > 32
    || !Number.isInteger(o.level) || o.level < 1 || o.level > 3
    || ![10,30,60,100].includes(o.durationYears)) return { ok: false, reason: 'invalid-law' };
  const b = data.bounds;
  if (o.x - o.radius < b.x0 || o.y - o.radius < b.y0 || o.x + o.radius > b.x1 || o.y + o.radius > b.y1) {
    // A fully open map permits circles to extend beyond its outer edge.
    if (data.limited)
      return { ok: false, reason: 'locked-region' };
  }
  if (!Number.isSafeInteger(data.nextId) || data.nextId >= Number.MAX_SAFE_INTEGER) return { ok: false, reason: 'id-exhausted' };
  const active = data.laws.filter(row => row.status === 'active');
  if (active.some(l => l.type === o.type && l.x === o.x && l.y === o.y && l.radius === o.radius))
    return { ok: false, reason: 'duplicate-law' };
  if (active.length >= 8) return { ok: false, reason: 'active-limit' };
  return { ok: true, reason: null };
}

function project(data, options, sampleAgeMs = 0) {
  if (!data) return freeze({ available: false, reason: 'missing-world' });
  const o = Object.fromEntries(['type','x','y','radius','level','durationYears'].map(key => [key, options?.[key]]));
  const permit = permission(data, o);
  if (!Number.isInteger(o.x) || !Number.isInteger(o.y) || !Number.isInteger(o.radius) || o.radius < 1 || o.radius > 32
    || permit.reason === 'invalid-law' || permit.reason === 'invalid-world')
    return freeze({ available: false, reason: permit.reason || 'invalid-law', permission: freeze(permit) });
  const counts = { entities: 0, cultivators: 0, villages: 0, mountainGates: 0, leylines: 0, ownedLeylines: 0, beneficiarySects: 0 };
  const sects = new Set();
  for (let y = Math.floor((o.y - o.radius) / BUCKET); y <= Math.floor((o.y + o.radius) / BUCKET); y++) {
    for (let x = Math.floor((o.x - o.radius) / BUCKET); x <= Math.floor((o.x + o.radius) / BUCKET); x++) {
      for (const row of data.buckets.get(`${x},${y}`) || []) if (inside(row, o)) {
        if (row.kind === 'entity') { counts.entities++; if (row.cultivator) counts.cultivators++; }
        if (row.kind === 'village') counts.villages++;
        if (row.kind === 'gate') counts.mountainGates++;
        if (row.kind === 'line') {
          counts.leylines++;
          if (row.productive && row.owners.length) {
            counts.ownedLeylines++;
            row.owners.forEach(id => sects.add(id));
          }
        }
      }
    }
  }
  counts.beneficiarySects = sects.size;
  const overlaps = data.laws.filter(l => l.status === 'active' && data.day < l.endDay
    && (l.x - o.x) ** 2 + (l.y - o.y) ** 2 <= (l.radius + o.radius) ** 2).map(l => l.id);
  return freeze({ available: true, observedDay: data.day, worldGeneration: data.generation,
    commitSequence: data.sequence, sampleAgeMs, circle: freeze(o), counts: freeze(counts),
    permission: freeze(permit), overlaps: freeze(overlaps),
    empty: counts.entities === 0 && counts.ownedLeylines === 0,
    note: '生灵按所在格统计，修士另列。山门与聚落按位置统计，关联宗门按圈内实际正强度灵脉的归属统计。空圈可提前布置。' });
}

export function readHeavenLawPreview(world, options) { return project(snapshot(world), options); }

export function createHeavenLawPreviewReader({ intervalMs = 250, now = () => performance.now() } = {}) {
  let knownWorld, data, sampledAt = -Infinity;
  return { read(world, options) {
    assertCommittedLegacyReadAllowed(world);
    const time = now();
    const generation = committedFrameOf(world)?.worldGeneration ?? null;
    if (world !== knownWorld || generation !== data?.generation || time - sampledAt >= Math.max(100, intervalMs)) {
      data = snapshot(world); knownWorld = world; sampledAt = time;
    }
    return project(data, options, Math.max(0, time - sampledAt));
  } };
}

export function readHeavenLawRevisit(world, id) {
  assertCommittedLegacyReadAllowed(world);
  if (!world) return null;
  const frame = committedFrameOf(world);
  const law = (frame?.heavenLaws || world.heavenLaws?.entries || []).find(row => row.id === id);
  if (!law) return null;
  const observations = freeze((law.observations || []).map(row => freeze(Object.fromEntries(
    ['label','day','people','sectCount','expTotal','spiritStoneTotal'].map(key => [key, row[key]])))));
  const first = observations[0], last = observations.at(-1);
  const difference = {};
  for (const key of ['people','sectCount','expTotal','spiritStoneTotal'])
    difference[key] = Number.isFinite(first?.[key]) && Number.isFinite(last?.[key]) && first !== last ? last[key] - first[key] : null;
  const day = frame?.committedDay ?? world.day;
  return freeze({ id: law.id, type: law.type, status: law.status, expiredByClock: day >= law.endDay,
    startedDay: law.startedDay, endDay: law.endDay, endedDay: law.endedDay,
    region: freeze({ x: law.x, y: law.y, radius: law.radius, plane: 'mortal' }),
    observedDay: day, observations, difference: freeze(difference),
    factorAtCenter: Number.isFinite(law.factor) ? law.factor : null,
    note: '阶段差值描述当时圈内快照。生灵变化包含出生、死亡和出入，修为合计包含人员更替，灵石为库存余额。差值无法单独证明天宪因果。中心倍率只代表中心格。' });
}
