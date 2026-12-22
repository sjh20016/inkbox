// 水墨沙盒 · 视界「穿透检视」（D8-F）—— 从另一界的世界对象里挑出窗内之物，摊成卡片行。
//
// ───────────────────────────────────────────────────────────────────────
// 这个模块负责什么
// ───────────────────────────────────────────────────────────────────────
//
// 视界（`ui/realmView.js` / `render/realmViewLayer.js`）是「看」。D8-F 让玩家
// **点开窗里的东西**看它是什么——但**仍然是看**：本模块**只读**，不写世界、
// 不抽 RNG、不进存档。这条契约是**结构性**的：模块里没有任何 `world.xxx =`
// 赋值、没有任何 `rng()` 调用，也没有 import 任何会写的 sim 函数。
//
// ⚠️ **为什么另起一个模块，不复用 `main.js` 的 `inspectAt()`**（蓝图 §D8-F 原话）：
//    凡间检视卡里塞着**凡间专有**的一整套——记挂按钮、人物传记、关系图、
//    家世谱系、地上无主之物、附身/养伤的行为锁解释。直接拿它来检查一只鬼修，
//    会制造一串 `if (plane === 'nether')`，把两套完全不同的语义搅在一起。
//    所以本模块**只服务视界**，行集按位面分派，与凡间那套零重叠。
//
// ⚠️ **本模块 import 的都是纯函数**（`realmLabel` / `ghostTierOf` /
//    `GHOST_TIER_NAMES`），它们的顶层不碰 DOM ⇒ node 能直接 import ⇒
//    `scripts/inkbox-view.mjs` 的 V8 组可以写成**运行时**断言，而不是只扫源码。
//    （`ui/tools.js` 同样 import 了 `sim/*`，所以这不是破例。）
//
// ⚠️ **窗内不许做的事**（蓝图 §D8-F 末段）：改属性 / 传功 / 记挂幽冥鬼 /
//    施神力 / 操控上界单位。本模块只产出**字符串行**，连一个能改状态的接口
//    都不暴露——「D8 仍然是观察」这句话因此不是靠自觉，是靠结构。

import { realmLabel } from '../core/cultivation.js';
import { ghostTierOf, GHOST_TIER_NAMES } from '../sim/netherLife.js';
import { STRUCT } from '../core/config.js';
import { EQUIP_TIERS,EQUIP_QUALITIES,SECRET_REALMS } from '../core/lore.js';
import { visibleRift } from '../render3d/readers/riftViewModel.js';
import { settlementRuinForMarker } from '../world/settlementIdentity.js';
import { getSettlementInspection } from '../presentation/readView/query.js';
import { liveSettlementHouseType } from '../world/settlementState.js';
import { personLifeRows } from './personLifeFacts.js';
import { wanlingById } from '../world/wanlingState.js';
import { wanlingInspectCard } from './wanlingFacts.js';
import { readBiyiPairs } from '../world/wanlingRelations.js';
import { siteExplorationSnapshot, siteHasContent } from '../sim/sites.js';
import { wanlingResonanceAt } from '../world/wanlingInfluence.js';
import { personRef, storyRefKey } from '../wanxiang/storyFacts.js';
import { sectSupplyFacts } from './sectSupplyFacts.js';
import { leylineInterventionRows, sectInterventionRows } from './v03InterventionFacts.js';

function sectFounderRef(world, sect) {
  const milestone = world.milestones?.find(event => event.kind === 'sect'
    && event.ref?.kind === 'faction' && event.ref.id === sect.id && event.day === sect.foundedDay);
  if (milestone?.actorRef) return milestone.actorRef;
  const person = world.entities?.find(entity => entity.id === sect.founderId && entity.foundedSect === sect.id
    && entity.hp > 0 && (entity.possessedBy?.day ?? -1) <= sect.foundedDay);
  return person ? personRef('mortal', person) : null;
}

/** 检视半径（格）：与凡间 `inspectAt` 的「近处」同量级，玩家点在东西附近即可命中。 */
export const REALM_INSPECT_RADIUS = 4;

/** `arrivedLog.via` → 玩家可见的来路（上界人物「怎么来的」）。 */
const VIA_LABEL = Object.freeze({
  rift: '经裂隙而来',
  ascend: '飞升而来',
  thunder: '天雷飞升',
});

/** 境界显示名。**level 0 要说「凡人」**——`realmLabel(0)` 会落进炼气档，是错的。 */
function realmName(level) {
  const lv = Number.isFinite(level) ? level : 0;
  return lv >= 1 ? realmLabel(lv) : '凡人';
}

/** 世界内 id → 名字（宗门 / 仙门）。查不到返回 `null`，**不抛**。 */
function factionName(world, id) {
  if (!world || !Array.isArray(world.factions) || !id) return null;
  const f = world.factions.find((x) => x && x.id === id);
  return (f && f.name) || null;
}

/**
 * 挑出「窗内 `(x, y)` 附近最值得看的一件东西」。
 *
 * 优先级（**位面决定可选类型**）：
 *   · 上界 ⇒ 只挑**人**（V1 范围；蓝图 §D8-F「上界人物」）；
 *   · 幽冥 ⇒ 先挑**鬼魂 / 鬼修**，没有才挑**幽冥物品**。
 *     （鬼是「活的」，物品是「躺着的」；同格时先看活的更符合直觉。）
 * 同类型多个候选取**最近的一个**（`Math.hypot` 距离，稳定可复现）。
 *
 * @param {object} realmWorld 该位面的 world（`this.upper` 或 `this.nether`）
 * @param {'upper'|'nether'} plane
 * @param {number} x
 * @param {number} y
 * @param {number} [radius]
 * @returns {object|null} `{ kind, plane, x, y, subject, world }`；无命中返回 `null`
 */
export function pickRealmSubject(realmWorld, plane, x, y, radius = REALM_INSPECT_RADIUS) {
  if (!realmWorld || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const near = (o) => o && Number.isFinite(o.x) && Number.isFinite(o.y)
    && Math.hypot(o.x - x, o.y - y) <= radius;
  const nearest = (list) => {
    let best = null;
    let bestD = Infinity;
    const arr = Array.isArray(list) ? list : [];
    for (let i = 0; i < arr.length; i += 1) {
      const o = arr[i];
      if (!near(o)) continue;
      const d = Math.hypot(o.x - x, o.y - y);
      if (d < bestD) { bestD = d; best = o; }
    }
    return best;
  };

  if (plane === 'nether') {
    const ghost = nearest(realmWorld.entities);
    if (ghost) return { kind: 'ghost', plane, x, y, subject: ghost, world: realmWorld };
    const item = nearest(realmWorld.artifacts);
    if (item) return { kind: 'artifact', plane, x, y, subject: item, world: realmWorld };
    return null;
  }

  // 上界：只挑人。
  const person = nearest(realmWorld.entities);
  if (person) return { kind: 'person', plane, x, y, subject: person, world: realmWorld };
  return null;
}

/** A submitted 3D instance names one current World subject. Never choose a neighbour. */
export function resolvePlaneSubject(world, plane, ref) {
  if (!world || !['mortal', 'upper', 'nether'].includes(plane) || !ref) return null;
  if(ref.kind==='rift'){
    if(plane!=='mortal'||ref.riftId==null)return null;
    const subject=world.rifts?.find(r=>r&&r.id===ref.riftId);
    if(!subject||!Number.isFinite(subject.x)||!Number.isFinite(subject.y)||!visibleRift(subject))return null;
    return {kind:'rift',plane,x:subject.x,y:subject.y,subject,world};
  }
  if (ref.kind === 'site' || ref.kind === 'leyline') {
    const id = ref.kind === 'site' ? ref.siteId : ref.leylineId;
    if(id == null) return null;
    const ruin = ref.kind === 'site' && plane === 'mortal' ? settlementRuinForMarker(world, id) : null;
    if (ruin) return { kind: 'settlement-ruin', plane, x: ruin.x, y: ruin.y, subject: ruin, world };
    const subject = world[ref.kind === 'site' ? 'sites' : 'leylines']?.find(item => item && item.id === id);
    if(!subject || !Number.isFinite(subject.x) || !Number.isFinite(subject.y)) return null;
    return { kind:ref.kind,plane,x:subject.x,y:subject.y,subject,world };
  }
  if (ref.kind === 'entity') {
    if (ref.entityId == null) return null;
    const container = ref.entityContainer || 'entities';
    if (container === 'wanling' || container === 'biyi') {
      if(plane !== 'mortal') return null;
      const subject=container==='wanling'?wanlingById(world,ref.entityId):readBiyiPairs(world).find(p=>p.id===ref.entityId);
      return subject && (subject.hp===undefined || subject.hp>0)
        ? {kind:container,plane,x:subject.x,y:subject.y,subject,world,container}:null;
    }
    if (!['entities', 'wraiths'].includes(container) || (container === 'wraiths' && plane !== 'mortal')) return null;
    const subject = world[container]?.find(e => e && e.id === ref.entityId);
    if (!subject || !Number.isFinite(subject.x) || !Number.isFinite(subject.y)) return null;
    const ghost = plane === 'nether' || container === 'wraiths' || subject.sp === 'ghost';
    return { kind: ghost ? 'ghost' : 'person', plane, x: subject.x, y: subject.y, subject, world, container };
  }
  if (ref.kind === 'artifact') {
    if (ref.artifactId == null) return null;
    const subject = world.artifacts?.find(a => a && a.id === ref.artifactId);
    if (subject && Number.isFinite(subject.x) && Number.isFinite(subject.y))
      return { kind: 'artifact', plane, x: subject.x, y: subject.y, subject, world };
    if (!ref.includeCarried) return null;
    for (const holder of world.entities || []) {
      if (!(holder.hp > 0) || !Number.isFinite(holder.x) || !Number.isFinite(holder.y)) continue;
      const carried = holder.artifacts?.find(item => item?.id === ref.artifactId && item.ownerId === holder.id);
      if (carried) return {kind:'artifact',plane,x:holder.x,y:holder.y,holder,subject:carried,world};
    }
    return null;
  }
  if (ref.kind === 'faction' && plane === 'mortal') {
    const subject = world.factionById(ref.factionId);
    return subject && Number.isFinite(subject.capitalX) && Number.isFinite(subject.capitalY)
      ? { kind: 'faction', plane, x: subject.capitalX, y: subject.capitalY, subject, world } : null;
  }
  if (plane !== 'mortal' || !['house', 'settlement'].includes(ref.kind)) return null;
  const village = world.villages?.find(v => v && v.id === ref.settlementId);
  if (!village) return null;
  if (ref.kind === 'settlement')
    return { kind: 'settlement', plane, x: village.x, y: village.y, subject: village, world };
  const x = ref.houseX, y = ref.houseY;
  if (!Number.isInteger(x) || !Number.isInteger(y) || !world.inside(x, y)
    || ref.houseKey !== `house:${String(village.id)}:${x}:${y}`) return null;
  const subject = village.houses?.find(h => h && h.x === x && h.y === y && liveSettlementHouseType(world, h));
  const structType = world.struct[world.idx(x, y)];
  if (!subject || (structType !== STRUCT.HOUSE && structType !== STRUCT.HALL)) return null;
  return { kind: 'house', plane, x, y, subject, village, structType, world };
}

const siteResources = { inheritance: '前人功法', dragonBone: '龙骨', phoenixFeather: '凤羽', godFragment: '神骨碎片', artifact: '无主法宝' };
const yearAndMonth = day => `第 ${Math.floor(day / 360) + 1} 年 ${Math.floor(day % 360 / 30) + 1} 月`;

export const opportunityParticipantLabel = status => status === 'travel' ? '正在前往' : '已到达';

export function readOpportunityObservation(world, site) {
  const snapshot = siteExplorationSnapshot(world, site);
  if (!snapshot) return null;
  const scene = world.wanxiang?.encounters?.find(row => row.siteId === site.id && row.stage === 'open');
  // A settled arrival can remain in the same open scene while others travel.
  const participants = (scene?.participants || [])
    .filter(row => !row.settled && (row.stage === 'travel' || row.stage === 'arrived'))
    .map(row => ({ status: row.reached ? 'arrived' : row.stage, actor: row.actor ? { ...row.actor } : null }));
  const history = snapshot.history.filter(row => Number.isFinite(row.day) && typeof row.text === 'string' && row.text.trim());
  const results = history.filter(row => row.status === 'success' || row.status === 'failure');
  const summary = participants.length ? '已有修士赴事'
    : snapshot.status === 'dormant' ? '资源耗尽，旧址沉寂'
      : history.length ? '机缘尚存，当前无人赴事' : '机缘尚存，尚无人来赴事';
  return { ...snapshot, participants, history, results, summary,
    sceneId: participants.length ? scene.id : null, sceneDay: participants.length ? scene.startDay : null };
}

function opportunityRows(world, site, rows) {
  const links = new Map();
  const snapshot = readOpportunityObservation(world, site);
  const addActor = actor => {
    const key = storyRefKey(actor);
    if (actor?.kind === 'person' && key && Number.isSafeInteger(actor.incarnation) && Object.hasOwn(actor, 'identitySince')) {
      links.set(key, { ref: actor, text: `查看 ${actor.name || '参与者'} 命簿` });
    }
  };
  if (snapshot) {
    rows.push(['近况', snapshot.summary]);
    const contents = Object.entries(siteResources).filter(([key]) => snapshot.resources[key]).map(([, label]) => label);
    if (contents.length) rows.push(['可取资源', contents.join('、')]);
    if (Number.isFinite(snapshot.explorationRemaining)) rows.push(['余下探索机会', String(snapshot.explorationRemaining)]);
    for (const { status, actor } of snapshot.participants) {
      rows.push([opportunityParticipantLabel(status), actor?.name || '人物失考']);
      addActor(actor);
    }
    const latest = snapshot.history.slice(-4).reverse();
    if (latest.length) rows.push(['@section', '探索记录']);
    for (const { day, actor, text } of latest) {
      rows.push(['@history', `${yearAndMonth(day)} · ${actor?.name || '身份失考'} · ${text}`]);
      addActor(actor);
    }
  } else if (site.kind === 'cave') {
    rows.push(['近况', siteHasContent(site, world) ? '仍有可探索遗泽' : '资源已尽，旧址沉寂']);
  }
  if (Object.hasOwn(site, 'inheritanceManual') && site.inheritanceManual) {
    rows.push(['传承', `《${site.inheritanceManual}》 · ${site.inheritanceExhausted || site.inheritanceClaimedBy ? '已被取走' : '尚待领取'}`]);
  }
  if (site.artifactId && world.artifacts?.some(a => a.id === site.artifactId && !a.ownerId)) {
    const ref = { kind: 'artifact', plane: world.plane || 'mortal', id: site.artifactId };
    links.set(storyRefKey(ref), { ref, text: '查看地点所留法宝' });
  }
  return [...links.values()];
}

/** Exact 3D inspection stays read-only, including mortal house and aggregate cards. */
export function planeSubjectInspectRows(picked, ctx = {}) {
  if (!picked) return null;
  if(picked.kind==='wanling') return wanlingInspectCard(picked.world,picked.subject);
  if(picked.kind==='biyi') return {head:'比翼鸟 · 道侣派生',rows:[['性质','只读双鸟现象，并非独立生灵'],
    ['道侣',picked.subject.partners.map(id=>picked.world.entities.find(e=>e.id===id)?.name||id).join('、')],
    ['条件','双方存活、互为道侣，且相距不超过3格；分离即消失']]};
  if(picked.subject?.sp==='beast' && picked.subject.form) return wanlingInspectCard(picked.world,picked.subject);
  if (picked.kind === 'settlement' || picked.kind === 'settlement-ruin')
    return getSettlementInspection(picked.world, picked.plane, picked.subject.id, picked.kind === 'settlement-ruin');
  if (picked.kind === 'house') {
    const card = getSettlementInspection(picked.world, picked.plane, picked.village.id);
    return card && { ...card, rows: [
      ['建筑', picked.structType === STRUCT.HALL ? '宗祠' : '屋舍'],
      ['屋舍格', `${picked.x}, ${picked.y}`], ...card.rows] };
  }
  if (!['site','leyline','rift'].includes(picked.kind) && picked.plane !== 'mortal' && (picked.kind !== 'artifact' || picked.plane === 'nether'))
    return realmInspectRows(picked, ctx);
  const s = picked.subject, label = ctx.planeLabel || (picked.plane === 'mortal' ? '凡间' : '');
  const head = `${label} · 格 (${Math.floor(picked.x)}, ${Math.floor(picked.y)})`;
  if (picked.kind === 'ghost') return { ...realmInspectRows(picked, ctx), head };
  let rows, links, factionId;
  if(picked.kind==='rift'){
    const target = s.targetPlane || 'upper';
    rows=[['裂隙',String(s.id)],['通向',target==='upper'?'上界':target==='nether'?'幽冥':String(target)]];
    rows.push(['来路','凡界开视界']);
    if (target === 'upper') rows.push(['已发生跨界', `越界 ${s.crossed || 0} · 泄出 ${s.leaked || 0}`]);
    if(Number.isFinite(s.age))rows.push(['存续',`${Math.floor(s.age)} 日`]);
    const radius=visibleRift(s)?.radius;if(Number.isFinite(radius))rows.push(['可见半径',radius.toFixed(2)]);
    if(Number.isFinite(s.openedDay))rows.push(['开启日',String(s.openedDay)]);
  }else if (picked.kind === 'site') {
    rows = [['地点', s.name || '无名地点'], ['类型', {secret:'秘境',cave:'洞府',formation:'阵法',ruin:'遗迹'}[s.kind] || String(s.kind || '未知')]];
    if(Number.isFinite(s.x)&&Number.isFinite(s.y)) rows.push(['落点', `（${s.x}，${s.y}）`]);
    if(Number.isFinite(s.age)) rows.push(['存续', `${Math.floor(s.age/360)} 年`]);
    if(!s.playerPlanted && Number.isFinite(s.visits)) rows.push(['访问', String(s.visits)]);
    for(const [field,label] of [['sub','形态'],['omen','异象'],['element','五行'],['reward','机缘'],['note','记述']])
      if(s[field] != null && s[field] !== '') rows.push([label, field==='sub'
        ? SECRET_REALMS.find(kind=>kind.key===s.sub)?.name || String(s.sub)
        : typeof s[field] === 'object' ? JSON.stringify(s[field]) : String(s[field])]);
    links = opportunityRows(picked.world, s, rows);
  } else if (picked.kind === 'leyline') {
    rows = [['灵脉', s.name || `灵脉 ${s.id}`]];
    if(Number.isFinite(s.strength)) rows.push(['强度',s.strength.toFixed(3)]);
    if(Number.isFinite(s.radius)) rows.push(['范围',String(s.radius)]);
    if(s.element) rows.push(['五行',String(s.element)]);
    if(s.owner != null) rows.push(['归属', factionName(picked.world,s.owner) || (s.owner > 0 ? `宗门 ${s.owner} · 失考` : '无主')]);
    if(s.discovered != null) rows.push(['已发现', s.discovered ? '是' : '否']);
    if (picked.plane === 'mortal') {
      const qi = picked.world.qi?.[picked.world.idx(Math.floor(s.x), Math.floor(s.y))];
      if (Number.isFinite(qi)) rows.push(['脉眼灵气', `${Math.round(qi * 100)}%`]);
      if (Number.isFinite(s.baseStrength)) rows.push(['原有脉势', s.baseStrength.toFixed(3)]);
      const owner = picked.world.factionById(s.owner);
      if (owner?.leylines?.includes(s.id)) {
        rows.push(['灵石贡献', '计入归属宗门的每日灵石收入']);
        factionId = owner.id;
      }
      if (wanlingResonanceAt(picked.world, s.x, s.y) > 0) rows.push(['生灵作用', '附近帝江正在与灵脉共鸣']);
      rows.push(...leylineInterventionRows(picked.world, s));
    }
  } else if (picked.kind === 'faction') {
    const facts = sectSupplyFacts(picked.world, s);
    rows = [['宗门', s.name], ['在册修士', facts.practitioners], ['归属聚落', s.villages.length],
      ['掌握灵脉', s.leylines.length], ['库存', `粮草 ${Math.floor(s.resources?.provisions || 0)} · 灵石 ${Math.floor(s.resources?.spiritStone || 0)}`],
      ['地方供养', facts.ledger], ['后继', facts.succession], ['开宗者', s.founderName || '失考']];
    const founder = sectFounderRef(picked.world, s);
    if (founder) links = [{ text:'查看开宗者 · ' + (s.founderName || '命簿'), ref:founder }];
    else rows.push(['开宗者身份', '现存记录缺少可追踪的身份']);
    rows.push(...sectInterventionRows(picked.world, s));
    for (const event of (s.history || []).slice(-3).reverse()) rows.push(['@history', `${yearAndMonth(event.day)} · ${event.text}`]);
  } else if (picked.kind === 'artifact') {
    rows = [['名字', s.name || '无名之物']];
    if (s.slot) rows.push(['形制', String(s.slot)]);
    if (Number.isFinite(s.tier)) rows.push(['品阶', String(s.tier)]);
    rows.push(['现况',picked.holder ? `现由 ${picked.holder.name || '无名者'} 持有` : '现为无主原物']);
    if (picked.holder) links = [{text:'查看现持有者 · '+picked.holder.name,ref:personRef(picked.plane,picked.holder)}];
  } else {
    rows = [['名字', s.name || '无名'], ['境界', realmName(s.level)], ['势力', factionName(picked.world, s.faction) || '无']];
    const lifeRows = personLifeRows(s);
    rows.push(...lifeRows);
    if (!lifeRows.length && Number.isFinite(s.age)) rows.push(['年龄', `${Math.floor(s.age / 360)} 岁`]);
    if (s.dao?.path?.name) rows.push(['道途', s.dao.path.name]);
  }
  return { head, rows, ...(links?.length ? { links } : {}), ...(factionId != null ? { factionId } : {}) };
}

/** 上界人物一行集。`arrivedLog` 里按 id 找他的来路快照（跨档可查、永不悬垂）。 */
function personRows(picked, ctx) {
  const e = picked.subject;
  const rows = [['姓名', e.name || '无名']];
  rows.push(['境界', realmName(e.level)]);
  const lifeRows = personLifeRows(e);
  rows.push(...lifeRows);
  if (!lifeRows.length && Number.isFinite(e.age)) rows.push(['年龄', `${Math.floor(e.age / 360)} 岁`]);
  rows.push(['仙门', factionName(picked.world, e.faction) || '散修']);

  const log = Array.isArray(ctx.arrivedLog) ? ctx.arrivedLog : [];
  let entry = null;
  for (let i = log.length - 1; i >= 0; i -= 1) {
    if (log[i] && log[i].id === e.id) { entry = log[i]; break; }
  }
  const via = entry ? (VIA_LABEL[entry.via] || '自凡间而来') : null;
  rows.push(['来路', e.fromMortal === true ? (via || '自凡间而来') : '上界原生']);
  if (entry && entry.fromKey) rows.push(['凡间来历', String(entry.fromKey)]);
  if (entry && entry.sect) rows.push(['凡间宗门', String(entry.sect)]);

  // ★ 天道旧识：他正是玩家**在凡间记挂过的那个人**飞升上来的。
  // ⚠️ 只**显示**，**绝不**顺手给他建一条 upper watch（蓝图 §D8-F 明令）。
  const watch = Array.isArray(ctx.watch) ? ctx.watch : [];
  if (entry && entry.fromKey && watch.some((w) => w && w.key === entry.fromKey)) {
    rows.push(['旧识', '★ 天道旧识']);
  }
  return rows;
}

/** 幽冥鬼魂 / 鬼修一行集。 */
function ghostRows(picked, ctx) {
  const g = picked.subject;
  const isCultivator = g.soulKind === 'ghostCultivator';
  const rows = [['名字', g.name || '孤魂']];
  rows.push(['类别', isCultivator ? '鬼修' : '普通鬼魂']);
  if (isCultivator) {
    const tier = ghostTierOf(g.level);
    rows.push(['阶位', GHOST_TIER_NAMES[tier] || '游魂']);
  }
  rows.push(['积怨', `${Math.round(g.ghostRancor || 0)}`]);

  const of = g.ghostOf;
  const anchor = (of && Number.isFinite(of.deathDay)) ? of.deathDay : null;
  if (anchor !== null && Number.isFinite(ctx.day)) {
    rows.push(['滞留', `${Math.max(0, Math.floor((ctx.day - anchor) / 360))} 年`]);
  }
  // 前世身份快照（`ghostOf` 全是值，零 id 引用——铁律三）。
  if (of) {
    rows.push(['前世', `${of.name || '无名'} · ${realmName(of.level)}`]);
    if (of.sectName) rows.push(['前世宗门', String(of.sectName)]);
  }
  // 来路：`route === null` ⇒ 他是**从裂缝跌进去的**（没走五路魂路，见
  // `sim/rifts.js` 的 `fallIntoNether` 与 `reincarnation.js` 的 `ghostSnapshot`）。
  // ⚠️ 不能拿 `fromMortal` 判——`spawnNetherGhost` 从不设它。
  const riftFall = Boolean(of) && of.route === null;
  rows.push(['来路', riftFall ? '自裂缝跌入' : '循魂路而来']);
  return rows;
}

/** 幽冥物品一行集。`technique` 非空 = 幽冥自生（唯一标记，见 `artifacts.js`）。 */
function artifactRows(picked) {
  const a = picked.subject;
  const rows = [['名字', a.name || '无名之物']];
  if(a.slot)rows.push(['形制',String(a.slot)]);
  if(Number.isFinite(a.tier))rows.push(['品阶',EQUIP_TIERS[a.tier]?.name||String(a.tier)]);
  if(Number.isFinite(a.quality))rows.push(['品质',EQUIP_QUALITIES[a.quality]||String(a.quality)]);
  rows.push(['携带功法', (a.technique && a.technique.name) ? a.technique.name : '无']);
  rows.push(['来源', a.technique ? '幽冥自生' : '自凡间跌入带来']);
  return rows;
}

/**
 * 把「挑出来的东西」摊成卡片行（纯格式化）。
 *
 * @param {object|null} picked `pickRealmSubject` 的产物
 * @param {object} [ctx] `{ day, watch, arrivedLog, planeLabel }`
 *   · `day`        凡间 `world.day`（鬼魂「滞留多少年」的锚）；
 *   · `watch`      `world.watch`（判 ★ 天道旧识；**只读**）；
 *   · `arrivedLog` 该位面 world 的来客名录（上界人物来路）；
 *   · `planeLabel` 玩家可见界名（卡片头）。
 * @returns {{head:string, rows:Array}|null} 无命中返回 `null`（由调用方决定怎么提示）
 */
export function realmInspectRows(picked, ctx = {}) {
  if (!picked || !picked.subject) return null;
  const label = ctx.planeLabel || '';
  const head = `${label} · 格 (${picked.x}, ${picked.y})`;
  let rows;
  if (picked.kind === 'person') rows = personRows(picked, ctx);
  else if (picked.kind === 'ghost') rows = ghostRows(picked, ctx);
  else if (picked.kind === 'artifact') rows = artifactRows(picked);
  else rows = [];
  return { head, rows, ...(picked.holder ? {links:[{text:'查看现持有者 · '+picked.holder.name,ref:personRef(picked.plane,picked.holder)}]} : {}) };
}
