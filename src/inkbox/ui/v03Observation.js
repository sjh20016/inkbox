import { getCommittedFrame, assertLegacyReadAllowed } from '../presentation/readView/committedStore.js';
import { worldGeneration } from '../presentation/readView/index.js';
import { canAccess } from '../core/mapAccess.js';
import { personRef } from '../wanxiang/storyFacts.js';

const labels = { mortal: '凡界', upper: '上界', nether: '幽冥' };
const planes = Object.keys(labels);
const sourceFor = (world, plane) => plane === 'mortal' ? world : world?.[plane];
function context(sb) {
  const view = sb?.getRealmViewState?.();
  const three = !!sb?.render3d?.active;
  const active = three ? sb.render3d.renderer?.activePlane : 'mortal';
  const window = !three && view?.open && labels[view.targetPlane];
  return { plane: window ? view.targetPlane : active, view, three,
    scope: window ? 'canvas-window' : three ? 'three-plane' : 'mortal' };
}

/** Constant-size realm totals. Entity totals are engine counts, not population. */
export function readObservationRealmStats(sandbox) {
  const world = sandbox?.world, ctx = context(sandbox);
  let readable = false;
  if (world) { try { assertLegacyReadAllowed(world); readable = true; } catch {} }
  const realms = planes.map(plane => {
    const frame = world && getCommittedFrame(world, plane);
    // With no installed frame, a complete boundary may provide cheap lengths.
    const source = readable ? sourceFor(world, plane) : null;
    return { plane, label: labels[plane], available: !!(frame || source),
      day: frame?.committedDay ?? source?.day ?? null,
      entities: frame?.entityCount ?? source?.entities?.length ?? null };
  });
  const mortal = realms[0], current = realms.find(row => row.plane === ctx.plane) || null;
  return { available: !!current?.available, currentPlane: ctx.plane || null,
    currentLabel: labels[ctx.plane] || '当前界域不可考', scope: ctx.scope, realms, mortal, current,
    note: `${ctx.scope === 'canvas-window' ? 'Canvas 界窗仅观察局部；当前界域数量为该界全域实体数。' : '数量为各界全域实体数。'}凡界统计单列；实体数不等于凡人人口。${!readable ? '仅展示最近已提交快照；当前世界尚不可读取。' : ''}` };
}

/** Explicit user action only: one pass through current-realm candidates, no polling. */
export function findFirstObservation(sandbox) {
  const world = sandbox?.world, ctx = context(sandbox), plane = ctx.plane;
  const unavailable = reason => ({ available: false, reason, plane: plane || null });
  if (!world || !labels[plane]) return unavailable('当前世界或界域不可考');
  try { assertLegacyReadAllowed(world); } catch { return unavailable('世界正在结算或快照已失效，请稍后再看'); }
  const source = sourceFor(world, plane);
  if (!source) return unavailable('当前界域尚不可观察');
  const frame = getCommittedFrame(world, plane);
  const visible = e => {
    if (!Number.isFinite(e?.x) || !Number.isFinite(e?.y)) return false;
    const x = Math.floor(e.x), y = Math.floor(e.y);
    if (x < 0 || y < 0 || x >= source.w || y >= source.h || !canAccess(world, x, y)) return false;
    const inWindow = !!(ctx.view?.open && ctx.view.region?.contains(x + .5, y + .5));
    return ctx.three && plane !== 'mortal' ? true : plane === 'mortal' ? !inWindow : inWindow;
  };
  const origin = sandbox.camera;
  const distance = e => Number.isFinite(origin?.x) && Number.isFinite(origin?.y)
    ? Math.hypot(e.x - origin.x, e.y - origin.y) : 0;
  const nearest = (rows, accept) => {
    let found = null, best = Infinity;
    for (const row of rows || []) if (accept(row)) {
      const d = distance(row); if (d < best) { found = row; best = d; }
    }
    return found;
  };
  const settlement = nearest(source.villages, e => e?.hp > 0 && Number.isSafeInteger(e.id) && e.id > 0 && visible(e));
  const person = settlement ? null : nearest(source.entities, e => e?.hp > 0 && !e._ascended
    && ['human', 'cultivator'].includes(e.sp) && visible(e) && !!personRef(plane, e));
  const entity = settlement || person;
  if (!entity) return unavailable('当前可观察范围内尚无可定位的聚落或在世人物');
  return { available: true, worldGeneration: frame?.worldGeneration ?? worldGeneration(world),
    observedDay: frame?.committedDay ?? source.day, plane,
    kind: settlement ? 'settlement' : 'person', name: entity.name || (settlement ? '无名聚落' : '无名者'),
    ref: settlement ? { kind: 'settlement', plane, id: entity.id } : personRef(plane, entity),
    x: entity.x, y: entity.y };
}
