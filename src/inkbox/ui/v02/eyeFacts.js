import { getCommittedFrame } from '../../presentation/readView/committedStore.js';
import { accessBounds } from '../../core/mapAccess.js';
import { ACTIVE } from '../../world/transitState.js';
import { feudRecord, RELATION_LABELS } from '../../sim/relations.js';
import { pastLifeConnections } from '../../sim/reincarnation.js';

export const EYE_MODES = Object.freeze({
  scenery: { name: '山河本相', legend: '' },
  qi: { name: '灵机观照', legend: '青色越深，地气越盛。金圈为灵脉，青、朱虚线为生效天宪，标注当前有效收益系数。' },
  factions: { name: '人间势局', legend: '色印为实际占地，朱线相连为交战宗门。点记当前行程及目的地。' },
  bonds: { name: '因缘法眼', legend: '朱为仇怨，金为亲故师承，青为其他因缘。' },
});
const PALETTE = ['#8a4634', '#365d62', '#766230', '#65547a', '#517347', '#925b3e'];
const HOSTILE = new Set(['enmity', 'rival']);
const CLOSE = new Set(['kin', 'lover', 'mentor', 'disciple', 'gratitude', 'benefactor']);
const scope = (world, item) => item && item.x >= 0 && item.x < world.w && item.y >= 0 && item.y < world.h;
const hue = n => PALETTE[(Math.max(1, n) - 1) % PALETTE.length];
const marker = (id, type, p, name, color) => ({ id, type, x: p.x, y: p.y, name, color });

export function readEyeField(world, mode) {
  if (!world || !['qi', 'factions'].includes(mode)) return { step: 0, cells: [] };
  const bounds = accessBounds(world), cells = [];
  const step = Math.max(2, Math.ceil(Math.max((bounds.x1 - bounds.x0 + 1) / 38, (bounds.y1 - bounds.y0 + 1) / 25)));
  // The stamp always represents the measured cell, never a guessed average or owner.
  for (let y = bounds.y0; y <= bounds.y1; y += step) {
    for (let x = bounds.x0; x <= bounds.x1; x += step) {
      const at = world.idx(x, y);
      const value = mode === 'qi' ? world.qi?.[at] : world.territory?.[at];
      if (Number.isFinite(value) && value > 0) cells.push({ x, y, value, color: mode === 'qi' ? '#376e61' : hue(value) });
    }
  }
  return { step, cells };
}

export function readEyeStrands(world, id) {
  if (!Number.isSafeInteger(id)) return { marks: [], links: [], missing: [] };
  const person = world.entities.find(e => e.id === id && e.hp > 0);
  if (!person) return { marks: [], links: [], missing: [] };
  const relations = person.relations instanceof Map ? [...person.relations] : [];
  const rank = row => (HOSTILE.has(row.type) || CLOSE.has(row.type) ? 1000 : 0) + Math.abs(row.score || 0);
  const selected = relations.filter(([, value]) => value?.type).sort((a, b) => rank(b[1]) - rank(a[1]) || a[0] - b[0]).slice(0, 8);
  const origin = marker(person.id, 'person', person, person.name || '命簿人物', '#4c4636');
  const marks = [origin], links = [], missing = [];
  for (const [otherId, relation] of selected) {
    const other = world.entities.find(e => e.id === otherId && e.hp > 0);
    const label = RELATION_LABELS[relation.type] || relation.type;
    if (!scope(world, other) || (relation.bloodFeud && !feudRecord(person, other))) {
      missing.push({ id: otherId, label }); continue;
    }
    const color = HOSTILE.has(relation.type) ? '#9b3827' : CLOSE.has(relation.type) ? '#866120' : '#37695b';
    const target = marker(otherId, 'person', other, other.name || '命簿人物', color);
    marks.push(target); links.push({ from: origin, to: target, color, label });
  }
  return { marks, links, missing, pastLife: pastLifeConnections(world, person) };
}

export function readEyeObjects(world, mode, personId) {
  if (!world || (world.plane && world.plane !== 'mortal')) return { marks: [], rings: [], links: [] };
  if (mode === 'bonds') return { ...readEyeStrands(world, personId), rings: [] };
  const rings = [], marks = [], links = [];
  if (mode === 'qi') {
    for (const line of (world.leylines || []).slice(0, 24)) {
      const trend = line.strength < (line.baseStrength ?? line.strength) - .001 ? ' · 衰'
        : line.strength > (line.baseStrength ?? line.strength) + .001 ? ' · 兴' : '';
      const tag = marker(line.id, 'leyline', line, `灵脉 ${Math.round((line.strength || 0) * 100)}%${trend}`, '#826225');
      rings.push({ ...tag, radius: line.radius, dashed: false }); marks.push(tag);
    }
    const committed = getCommittedFrame(world);
    const laws = committed ? committed.heavenLaws : (world.heavenLaws?.entries || []);
    const observedDay = committed?.committedDay ?? world.day;
    for (const law of laws) if (law.status === 'active' && observedDay < law.endDay) {
      const tag = marker(law.id, 'law', law, `${law.type === 'tide' ? '灵潮复苏' : '灵机衰世'}${Number.isFinite(law.factor) ? ' ×' + law.factor.toFixed(2) : ''}`,
        law.type === 'tide' ? '#2b7163' : '#9b3827');
      rings.push({ ...tag, radius: law.radius, dashed: true }); marks.push(tag);
    }
    for (const encounter of (world.wanxiang?.encounters || []).filter(row => row.stage === 'open').slice(0, 3)) {
      const site = world.siteById?.(encounter.siteId);
      if (site && encounter.participants.some(row => ['travel', 'study'].includes(row.stage)))
        marks.push(marker(site.id, 'site', site, `${site.name} · 赴事中`, '#66517a'));
    }
  } else if (mode === 'factions') {
    const seats = new Map(), factions = (world.factions || []).slice(0, 24);
    for (const faction of factions) {
      const p = { x: faction.capitalX, y: faction.capitalY };
      if (!scope(world, p)) continue;
      const tag = marker(faction.id, 'faction', p, faction.name || '宗门', hue(faction.id));
      marks.push(tag); seats.set(faction.id, tag);
    }
    for (const faction of factions) {
      const from = seats.get(faction.id);
      if (!from || !faction.war?.size) continue;
      for (const otherId of faction.war) {
        const to = seats.get(otherId);
        if (to && otherId > faction.id && links.length < 12) links.push({ from, to, color: '#a84934', label: '交战' });
      }
    }
    for (const village of (world.villages || []).slice(0, 40)) {
      const owner = seats.get(village.factionId ?? village.faction);
      marks.push(marker(village.id, 'settlement', village, owner ? `${village.name} · ${owner.name}` : village.name,
        owner?.color || '#514a3a'));
    }
    for (const journey of (world.transit?.journeys || []).slice(0, 36)) {
      if (!ACTIVE.includes(journey.status) || !scope(world, journey.position)) continue;
      const target = world.villageById?.(journey.toVillageId);
      const kind = journey.kind === 'cargo' ? `粮运 ${journey.cargo?.food ?? 0}` : '御剑';
      const name = `${kind}${journey.status === 'blocked' ? ' · 受阻' : ''}${target ? ` → ${target.name}` : ''}`;
      marks.push(marker(journey.id, 'journey', journey.position, name, '#1b6175'));
    }
  }
  return { marks, rings, links };
}
