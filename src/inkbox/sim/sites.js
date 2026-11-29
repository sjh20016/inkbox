import { opportunityCounter } from '../wanxiang/opportunities.js';
import { worldStream } from './worldStreams.js';
import { grantBloodResource } from '../wanxiang/bloodPhysique.js';
// 水墨沙盒 · 地图上的地点
//
// 秘境、洞府、上古阵法、灵脉——这些东西让地图本身有「值得去的地方」，
// 修士会朝它们走，宗门会为灵脉开战，玩家也能亲手往地图上埋一处机缘。
//
// 来源：
//   secretRealmSystem.js  5 类秘境（剑冢/丹阁/阵眼/古战场/仙府废墟），
//                         3-7 重考验，奖励 +0.08~0.15 修炼加成
//   immortalCaveSystem.js 5 类洞府，60-120 年出世间隔，胜者得传承
//   ancientFormationSystem.js 5 种阵法，100 年冷却，70% 得exp / 30% 损血

import { SECRET_REALMS, CAVE_TYPES, CAVE_SITES, FORMATIONS, MANUALS, narrate, pickFrom } from '../core/lore.js';
import { claimGroundArtifact, ownerLine } from './artifacts.js';
import { clamp } from '../core/noise.js';
import { canAccess } from '../core/mapAccess.js';

import { emitCommittedFact } from '../wanxiang/experiences.js';
import { learnPractice, techniqueId } from '../wanxiang/practice.js';
import { initializeProfile } from '../wanxiang/profile.js';
import { stepEncounters } from '../wanxiang/encounters.js';
import { personRef } from '../wanxiang/storyFacts.js';
import { canReachOpportunity } from '../wanxiang/opportunityGeography.js';
import { startWorkMetric, endWorkMetric, workMetricsEnabled, countWorkMetric } from './workMetrics.js';

export function siteContentState(site, world = null) {
  return { inheritance: !!site?.inheritanceManual && !site.inheritanceExhausted && !site.inheritanceClaimedBy,
    dragonBone: (site?.dragonBoneCharges || 0) > 0, phoenixFeather: (site?.phoenixFeatherCharges || 0) > 0,
    godFragment: (site?.godFragmentCharges || 0) > 0,
    artifact: !!site?.artifactId && (!world || world.artifacts?.some(a => a.id === site.artifactId && !a.ownerId)) };
}
export function siteHasContent(site, world = null) { return Object.values(siteContentState(site, world)).some(Boolean); }
export const PLAYER_OPPORTUNITY_LIMIT = 8;
export function playerOpportunityLimitReached(world) {
  return (world.sites || []).filter(site => site.playerPlanted &&
    (site.kind === 'secret' ? site.explorationRemaining > 0 : siteHasContent(site,world))).length >= PLAYER_OPPORTUNITY_LIMIT;
}

/** Read only view for a selected player site. All lookups are bounded to its participants. */
export function siteExplorationSnapshot(world, siteOrId) {
  const site = typeof siteOrId === 'object' ? siteOrId : world.sites.find(s => s.id === siteOrId);
  if (!site) return { siteId:siteOrId, status:'missing', source:'site-expired-or-unavailable', participants:[], history:[] };
  if (!site.playerPlanted) return null;
  const scene = world.wanxiang?.encounters?.find(s => s.siteId === site.id && s.stage === 'open');
  const participants = (scene?.participants || []).filter(p => p.stage === 'travel' || p.stage === 'arrived').map(p => {
    return { status: p.stage, actor: p.actor ? { ...p.actor } : null };
  });
  return { siteId:site.id, plane:site.plantedPlane || world.plane || 'mortal', name:site.name, kind:site.kind,
    status:(site.kind === 'secret' ? site.explorationRemaining <= 0 : !siteHasContent(site,world)) ? 'dormant' : site.encounterMode ? 'exploring' : 'open',
    resources:{...siteContentState(site,world), ...(site.kind === 'secret' ? { themedExploration:site.explorationRemaining > 0 } : {})},
    explorationRemaining:site.kind === 'secret' ? site.explorationRemaining : null,
    participants, history:(site.explorationHistory || []).map(row => ({ ...row, actor:row.actor ? { ...row.actor } : null })) };
}

export function recordSiteExploration(world, site, actor, status, text) {
  if (!site?.playerPlanted) return;
  const ref = actor?.kind === 'person' ? (Object.hasOwn(actor,'identitySince') ? actor : null)
    : personRef(site.plantedPlane || world.plane || 'mortal', actor);
  const subject = ref && { ...ref, name: actor.name || ref.name || '无名' };
  (site.explorationHistory ||= []).push({ day:world.day, status, actor:subject, text });
  if (site.explorationHistory.length > 24) site.explorationHistory.shift();
}

const THEMED_REWARD = 'theme-v1';
const CAVE_MANUAL_KINDS = ['sword', 'alchemy', 'formation', 'talisman', null];

function siteLocation(world, site) {
  return { plane: ['mortal', 'upper', 'nether'].includes(world.plane) ? world.plane : 'mortal', x: site.x, y: site.y };
}

/**
 * 地点自然消亡的年限（游戏年），秘境与阵法是「机缘有时」，会自己散去。
 *
 * 遗蜕也要设年限：它原本是「永不消失」，于是六百年下来地图上堆了四百多处
 * 旧战场与遗蜕，把真正的机缘淹没了。三百年正好是一代人的时间——
 * 前人留下的东西还在，但不会积成一座垃圾场。
 */
export const SITE_LIFESPAN_YEARS = Object.freeze({
  secret: 160,
  cave: 400,
  formation: 120,
  ruin: 220,
});

/** 一名修士进入秘境后的结算 */
export function enterSite(world, entity, site, rng) {
  if (site.encounterMode && (!(site.kind === 'secret' && site.playerPlanted ? site.explorationRemaining > 0 : siteHasContent(site, world)) || Math.hypot(entity.x-site.x,entity.y-site.y)>1.5)) return null;
  if(site.encounterMode && !world.wanxiang?.encounters?.some(s=>s.siteId===site.id&&s.stage==='open'&&s.participants.some(p=>p.actorId===entity.id&&p.stage==='arrived'&&!p.settled)))return null;
  const arrival=site.encounterMode===true;
  const participant=arrival?world.wanxiang.encounters.find(s=>s.siteId===site.id&&s.stage==='open').participants.find(p=>p.actorId===entity.id):null;
  const factId = `site:${site.id}:${entity.id}:${site.visits}:${world.day}`;
  const level = entity.level || 0;
  if (level < 3) return null;
  const measuring=workMetricsEnabled(world);
  if(measuring){countWorkMetric(world,'sites.attempts');if(arrival)countWorkMetric(world,'sites.arrival-attempts');}
  if(participant)participant.settled=true;

  const fortune = entity.fortune || 50;
  const roll = rng();
  // 境界越高、气运越好，越容易走到底
  const successChance = clamp(0.28 + level * 0.022 + (fortune - 50) / 260, 0.1, 0.92);

  if (roll < successChance) {
    let learnedInheritance=false;
    if(arrival&&site.inheritanceManual&&!site.inheritanceExhausted&&!entity.techniques.some(t=>t.name===site.inheritanceManual)){
      const manual=MANUALS.find(m=>m.name===site.inheritanceManual);
      if(manual){if(participant.lastStudyDay===world.day)return {ok:false,studying:true};participant.lastStudyDay=world.day;
        const learned=learnPractice(entity,techniqueId(manual),{acquired:true,day:world.day,studyDays:1,world});
        if(!learned.ok){participant.settled=false;return {ok:false,studying:learned.reason==='studying'};}learnedInheritance=true;}
    }
    let gain = site.reward || '感悟';
    const baseExp = (entity.level || 1) * 12 + rng() * 40;
    const isAlchemy = site.kind === 'secret' && site.rewardMode === THEMED_REWARD && site.sub === 'alchemy';
    const expGain = isAlchemy ? baseExp * 1.6 : baseExp;
    entity.exp += expGain;
    entity.fortune = clamp(entity.fortune + 4, 0, 100);
    let healed = 0;
    if (isAlchemy) {
      const beforeHp = entity.hp;
      entity.hp = Math.min(entity.maxHp, entity.hp + entity.maxHp * 0.12);
      healed = entity.hp - beforeHp;
      gain = `丹道感悟，修为增进 ${expGain.toFixed(1)}，${healed > 0 ? `养元恢复气血 ${healed.toFixed(1)}` : '气血已满'}`;
    }
    // 新生洞府只留一部有主传承；满槽或已学不会消耗它，失败亦不会。
    if (site.kind === 'cave' && Object.hasOwn(site, 'inheritanceManual')) {
      const manual = MANUALS.find((item) => item.name === site.inheritanceManual);
      gain = '修为感悟';
      if (!site.inheritanceExhausted && !site.inheritanceClaimedBy && manual && (learnedInheritance || entity.techniques.length < 3
        && !entity.techniques.some((item) => item.name === manual.name))) {
        if(!learnedInheritance)entity.techniques.push(manual);
        opportunityCounter(world,'claimed');
        site.inheritanceClaimedBy = entity.id;
        site.inheritanceExhausted = true;
        if(measuring)countWorkMetric(world,'sites.inheritances');
        site.reward = '传承已被取走';
        gain = `修为感悟及《${manual.name}》传承`;
        world.record(`【${entity.name}】自${site.name}取走前人传承《${manual.name}》。`, 'site', entity, siteLocation(world, site));
      } else if (site.inheritanceExhausted || site.inheritanceClaimedBy) {
        gain = '修为感悟；前人传承已被取走';
      } else if (entity.techniques.length >= 3) {
        gain = '修为感悟；功法已满，未能取走传承';
      } else if (manual && entity.techniques.some((item) => item.name === manual.name)) {
        gain = '修为感悟；已习此法，未能取走传承';
      }
    // 旧洞府与秘境仍保留原抽签；新剑冢发书时优先正式剑诀。
    } else if (rng() < 0.45 && entity.techniques.length < 3) {
      const manual = pickFrom(rng, MANUALS);
      const sword = MANUALS.find((item) => item.kind === 'sword');
      const preferred = site.kind === 'secret' && site.rewardMode === THEMED_REWARD
        && site.sub === 'sword' && sword && !entity.techniques.some((item) => item.name === sword.name)
        ? sword : manual;
      if (!entity.techniques.some((t) => t.name === preferred.name)) {
        entity.techniques.push(preferred);
        world.record(`【${entity.name}】自${site.name}带出《${preferred.name}》。`, 'site', entity, siteLocation(world, site));
      }
    }
    // 遗蜕里那件法宝：走这一条，不是「路过捡到」（见 sim/artifacts.js）。
    // 取不到是正常的——东西可能已经先被人捡走、或者朽掉了，那就只是白跑一趟。
    if (site.artifactId) {
      const got = claimGroundArtifact(world, entity, site.artifactId, rng, 'found');
      if (got) {
        if(measuring)countWorkMetric(world,'sites.artifacts-claimed');
        world.record(
          `【${entity.name}】入${site.name}，取走了那件${got.name}。${ownerLine(got).text}`,
          'artifact',
          entity,
          siteLocation(world, site),
        );
      } else {
        world.record(`【${entity.name}】入${site.name}，里面已空无一物。`, 'site', entity, siteLocation(world, site));
      }
      site.artifactId = 0;
    }
    world.record(`【${entity.name}】入${site.name}，得${gain}。`, 'site', entity, siteLocation(world, site));
    if(arrival)resolveDragonBone(world,entity,site);
    if(world.wanxiang?.enabled && site.godFragmentCharges>0 && grantBloodResource(world,entity,'god-fragment',site.id)) site.godFragmentCharges--;
    if(world.wanxiang?.enabled && site.phoenixFeatherCharges>0 && grantBloodResource(world,entity,'phoenix-feather',site.id)) site.phoenixFeatherCharges--;
    if(arrival){const before=JSON.stringify([entity.wanxiang?.traits,entity.wanxiang?.states]);emitCommittedFact(world,entity,{id:factId,type:'site-success',siteId:site.id,arrived:true});if(before!==JSON.stringify([entity.wanxiang?.traits,entity.wanxiang?.states]))opportunityCounter(world,'experience');recordSiteExploration(world,site,entity,'success',`入${site.name}，得${gain}`);if(site.kind==='secret')site.explorationRemaining=Math.max(0,site.explorationRemaining-1);}
    if(measuring){countWorkMetric(world,'sites.success');countWorkMetric(world,'sites.reward-events');}
    return { ok: true, gain };
  }

  // 失败：受伤或心境受损
  // 死因标记：秘境重伤致死 ⇒ `deathOther`（不是寿终）。
  entity.diedOf = 'site';
  entity.hp -= entity.maxHp * (0.15 + rng() * 0.3);
  entity.mind = clamp(entity.mind - 6, 0, 100);
  entity.heartDemon = clamp(entity.heartDemon + 4, 0, 100);
  world.record(`【${entity.name}】入${site.name}，重伤而出。`, 'site', entity, siteLocation(world, site));
  if(arrival){const before=JSON.stringify([entity.wanxiang?.traits,entity.wanxiang?.states]);emitCommittedFact(world,entity,{id:factId,type:'site-failure',siteId:site.id,arrived:true});if(before!==JSON.stringify([entity.wanxiang?.traits,entity.wanxiang?.states]))opportunityCounter(world,'experience');recordSiteExploration(world,site,entity,'failure',`入${site.name}，重伤而出`);if(site.kind==='secret')site.explorationRemaining=Math.max(0,site.explorationRemaining-1);}
  if(measuring)countWorkMetric(world,'sites.failure');
  return { ok: false };
}

/** 在一处合适的位置落下一个秘境 */
export function spawnSecretRealm(world, rng, near = null, theme = 'random') {
  const spot = findSiteSpot(world, rng, near, 0.35);
  if (!spot) return null;
  const drawn = SECRET_REALMS[Math.floor(rng() * SECRET_REALMS.length)];
  const kind = theme === 'random' ? drawn : (SECRET_REALMS.find((item) => item.key === theme) || drawn);
  const site = world.addSite({
    kind: 'secret',
    sub: kind.key,
    x: spot.x,
    y: spot.y,
    name: kind.name,
    omen: kind.omen,
    reward: kind.reward,
    note: kind.note,
    rewardMode: THEMED_REWARD,
    age: 0,
    visits: 0,
  });
  // 文案刻意不点名，没有单一当事人
  world.record(
    narrate(rng, 'secretRealm', { place: placeLabel(world, spot.x, spot.y), omen: kind.omen, name: '数名修士' }),
    'site', null, siteLocation(world, site),
  );
  return site;
}

/** 落下一座洞府 */
export function spawnCave(world, rng, near = null) {
  const spot = findSiteSpot(world, rng, near, 0.3);
  if (!spot) return null;
  const cave = CAVE_TYPES[Math.floor(rng() * CAVE_TYPES.length)];
  const siteName = CAVE_SITES[Math.floor(rng() * CAVE_SITES.length)];
  const caveIndex = CAVE_TYPES.indexOf(cave);
  const manualPool = MANUALS.filter((manual) => manual.kind === CAVE_MANUAL_KINDS[caveIndex]);
  const inheritanceManual = pickFrom(rng, manualPool.length ? manualPool : MANUALS).name;
  const site = world.addSite({
    kind: 'cave',
    x: spot.x,
    y: spot.y,
    name: `${siteName}·${cave.name}`,
    reward: `《${inheritanceManual}》`,
    element: cave.element,
    ...(world.wanxiang?.enabled===true&&caveIndex===3?{dragonBoneCharges:1,phoenixFeatherCharges:1,godFragmentCharges:1}:{}),
    inheritanceManual,
    inheritanceClaimedBy: null,
    inheritanceExhausted: false,
    age: 0,
    visits: 0,
  });
  if(!near||near.wxSupply)opportunityCounter(world,'generated');
  // 洞府自行开启，无当事人
  world.record(
    narrate(rng, 'caveOpen', { place: siteName, cave: cave.name, reward: `《${inheritanceManual}》` }),
    'site', null, siteLocation(world, site),
  );
  return site;
}

/** 落下一处上古阵法 */
export function spawnFormation(world, rng, near = null) {
  const spot = findSiteSpot(world, rng, near, 0.2);
  if (!spot) return null;
  const formation = FORMATIONS[Math.floor(rng() * FORMATIONS.length)];
  const site = world.addSite({
    kind: 'formation',
    x: spot.x,
    y: spot.y,
    name: formation.name,
    note: formation.note,
    age: 0,
    visits: 0,
  });
  // 阵法成形，无当事人
  world.record(
    narrate(rng, 'formation', { place: placeLabel(world, spot.x, spot.y), formation: formation.name, note: formation.note }),
    'site', null, siteLocation(world, site),
  );
  return site;
}

function placeLabel(world, x, y) {
  const i = clamp(Math.floor(y), 0, world.h - 1) * world.w + clamp(Math.floor(x), 0, world.w - 1);
  if (world.height[i] > 0.75) return '山中';
  if (world.veg[i] > 0.6) return '林间';
  if (world.riverBase[i] > 0) return '河畔';
  if (world.water[i] > 0.0015) return '海上';
  return '旷野';
}

/** 找一个可放置地点的位置。minQi 是灵气下限，机缘总落在灵气厚的地方 */
function findSiteSpot(world, rng, near, minQi = 0.3) {
  const cx = near ? near.x : world.w / 2;
  const cy = near ? near.y : world.h / 2;
  const spread = near ? (near.radius || 12) : Math.max(world.w, world.h) * 0.5;
  for (let k = 0; k < 80; k += 1) {
    const x = clamp(Math.floor(cx + (rng() * 2 - 1) * spread), 1, world.w - 2);
    const y = clamp(Math.floor(cy + (rng() * 2 - 1) * spread), 1, world.h - 2);
    if (near?.wxSupply) opportunityCounter(world, 'candidate');
    if (x < 1 || y < 1 || x >= world.w - 1 || y >= world.h - 1) { if (near?.wxSupply) opportunityCounter(world,'invalidGeography'); continue; }
    const i = y * world.w + x;
    if (world.water[i] > 0.0015 || !world.isWalkable(i) || world.struct[i]===3) { if (near?.wxSupply) opportunityCounter(world,'invalidGeography'); continue; }
    if (near?.accessibleOnly && !canAccess(world, x, y)) continue;
    if (near?.wxSupply && !canAccess(world, x, y)) { opportunityCounter(world, 'invalidGeography'); continue; }
    if (world.qi[i] < minQi) continue;
    if (world.sites.some((s) => Math.hypot(s.x - x, s.y - y) < 6)) continue;
    if (near?.wxSupply) {
      if (near.budget.checks >= 32) return null;
      near.budget.checks++;
      if (!near.monks?.some(e => Math.hypot(e.x-x,e.y-y) < 24 && canReachOpportunity(world,e,{x,y}))) {
        opportunityCounter(world,'noRoute'); continue;
      }
    }
    return { x, y };
  }
  return null;
}

/**
 * 地点推进：
 *   1. 让附近的修士进来（秘境/洞府是机缘，阵法是无差别卷入）
 *   2. 地点随年岁淡去
 */
export function stepSites(world, dtDays, rng) {
  const started = startWorkMetric(world);
  const measuring=workMetricsEnabled(world);
  try {
  stepOpportunitySupply(world);
  stepEncounters(world);
  const sites = world.sites;
  if(measuring)countWorkMetric(world,'sites.lifecycle-examined',sites.length);
  if (!sites.length) return;

  for (let si = sites.length - 1; si >= 0; si -= 1) {
    const site = sites[si];
    const lifespan = (SITE_LIFESPAN_YEARS[site.kind] || 200) * 360;
    if (site.kind === 'cave' && !siteHasContent(site, world)) {
      if(measuring)countWorkMetric(world,'sites.dormant-evaluations');
      if (!Number.isFinite(site.lastLifecycleDay)) site.lastLifecycleDay = world.day;
      if (world.day - site.lastLifecycleDay < 360 && site.age + dtDays <= lifespan) continue;
      site.age += Math.max(dtDays, world.day - site.lastLifecycleDay);
      site.lastLifecycleDay = world.day;
    } else site.age += dtDays;

    // 有人路过就进去。
    // 频率压得比较低：地点多起来之后，哪怕每年 0.35 次也足以让
    // 「入某遗蜕，重伤而出」占掉编年史的一半。
    const yearFrac = dtDays / 360;
    if (!site.playerPlanted && !site.encounterMode && !(site.kind === 'cave' && !siteHasContent(site, world)) && rng() < yearFrac * 0.12) {
      const visitor = findVisitor(world, site, rng);
      if (visitor) {
        site.visits += 1;
        if (site.kind === 'formation') {
          resolveFormation(world, visitor, site, rng);
        } else {
          enterSite(world, visitor, site, rng);
        }
        if (site.kind === 'secret' && site.visits >= 2) {
          // 秘境被人探空后自然消失
          // 秘境闭合，无当事人
          world.record(`${site.name} 被人探尽，就此闭合。`, 'site', null, siteLocation(world, site));
          world.removeSite(site);
          continue;
        }
      }
    }

    if (site.age > lifespan) {
      if(measuring)countWorkMetric(world,'sites.naturally-expired');
      // 地点自行尘封 / 异象散去，无当事人
      if (site.kind === 'cave') world.record(`${site.name} 尘封，再无人至。`, 'site', null, siteLocation(world, site));
      else if (site.kind === 'secret') world.record(`${site.name} 的异象散了。`, 'site', null, siteLocation(world, site));
      world.removeSite(site);
    }
  }
  } finally { endWorkMetric(world, 'sites', started); }
}

/** 阵法是无差别卷入：70% 得机缘，30% 吃亏。来源 ancientFormationSystem.js:164,203 */
function resolveFormation(world, entity, site, rng) {
  if (rng() < 0.7) {
    entity.exp += 30 + rng() * 60;
    entity.fortune = clamp(entity.fortune + 3, 0, 100);
    if (site.name === '聚灵阵') entity.exp += 60;
    world.record(`【${entity.name}】误入${site.name}，反得一场造化。`, 'site', entity, siteLocation(world, site));
  } else {
    // 死因标记：误入阵法被伤致死 ⇒ `deathOther`（不是寿终）。
    entity.diedOf = 'site';
    entity.hp -= entity.maxHp * 0.15;
    entity.mind = clamp(entity.mind - 4, 0, 100);
    world.record(`【${entity.name}】被${site.name}所伤，仓皇退出。`, 'site', entity, siteLocation(world, site));
  }
}

function findVisitor(world, site, rng) {
  let best = null;
  let bestDist = Infinity;
  const R = 14;
  for (let i = 0; i < world.entities.length; i += 1) {
    const e = world.entities[i];
    if ((e.level || 0) < 3) continue;
    if (e.hp <= 0) continue;
    const d = Math.hypot(e.x - site.x, e.y - site.y);
    if (d < R && d < bestDist) {
      bestDist = d;
      best = e;
    }
  }
  if (!best) return null;
  // 距离越近越可能真的进去
  return rng() < 1 - bestDist / R ? best : null;
}

/** 玩家用神力直接往地图上放一处地点 */
export function plantSite(world, rng, kind, x, y, theme = 'random') {
  if (kind === 'secret' || kind === 'cave') {
    if (world.wanxiang?.enabled === true && playerOpportunityLimitReached(world)) return null;
    const site = kind === 'secret' ? spawnSecretRealm(world, rng, { x, y, radius: 3, accessibleOnly: true }, theme)
      : spawnCave(world, rng, { x, y, radius: 3, accessibleOnly: true });
    if (site && world.wanxiang?.enabled === true) Object.assign(site, { playerPlanted:true,
      plantedPlane:world.plane || 'mortal', explorationHistory:[], ...(kind === 'secret' ? { explorationRemaining:2 } : {}) });
    return site;
  }
  if (kind === 'formation') return spawnFormation(world, rng, { x, y, radius: 3, accessibleOnly: true });
  return null;
}

/** Finite cave resource; acquisition and stabilization each consume one real charge. */
export function resolveDragonBone(world,e,site){
 if(world.wanxiang?.enabled!==true||!world.entities.includes(e)||!world.sites.includes(site)||e.hp<=e.maxHp*.5||e.level<3||Math.hypot(e.x-site.x,e.y-site.y)>1.5||!(site.dragonBoneCharges>0))return false;
 const p=initializeProfile(e),b=p.bloodlines.find(b=>b.id==='true_dragon');
 if(b?.stable&&b.inheritable)return false;
 if(!b&&(p.bloodlines.length>=3||p.bloodlines.some(b=>!b.latent)))return false;
 if(b&&world.day-(b.source?.day??world.day)<180)return false;
 site.dragonBoneCharges--;e.hp-=e.maxHp*.15;
 if(b){b.stable=true;b.inheritable=true;b.source={...b.source,stabilizedDay:world.day};}
 else p.bloodlines.push({id:'true_dragon',grade:1,purity:20,latent:false,stable:false,inheritable:false,source:{kind:'dragon-bone',siteId:site.id,day:world.day}});
 p.revision++;return true;
}

/** Annual budget exposes finite stock, never a success or a new cultivator. */
export function stepOpportunitySupply(world) {
 if(world.wanxiang?.enabled!==true||world.wanxiang.wxCEnabled===false||(world.plane&&world.plane!=='mortal'))return;
 opportunityCounter(world,'supplyChecks',0);
 const state=world.wanxiang.opportunities;
 if(world.day-state.lastSupplyDay<360)return;
 opportunityCounter(world,'supplyChecks');
 state.lastSupplyDay=world.day;
 const monks=world.entities.filter(e=>e.hp>0&&!e._ascended&&['human','cultivator'].includes(e.sp)&&e.level>=3);
 const cap=Math.min(8,Math.ceil(monks.length/8));
 const stock=world.sites.filter(s=>s.kind==='cave'&&!s.inheritanceExhausted);
 if(!cap||stock.length>=cap)return;
 const anchors=(world.villages||[]).filter(v=>v.hp>0&&v.food>0&&monks.some(e=>Math.hypot(e.x-v.x,e.y-v.y)<24));
 const stream=worldStream(world,'wanxiang-opportunities',0x77584335);
 const regions=[0,1,2,3].map(r=>({r,anchors:anchors.filter(v=>(v.x>=world.w/2?1:0)+(v.y>=world.h/2?2:0)===r)}));
 const first=Math.floor(world.day/360)%4;
 const budget={checks:0};
 for(let offset=0;offset<4;offset++) {
  const group=regions[(first+offset)%4];
  for(const anchor of group.anchors.slice(0,4)) {
   if(stock.filter(s=>Math.hypot(s.x-anchor.x,s.y-anchor.y)<24).length>=2) { opportunityCounter(world,'budgetBlocked'); continue; }
   const nearby=monks.filter(e=>Math.hypot(e.x-anchor.x,e.y-anchor.y)<44);
   const site=spawnCave(world,stream,{x:anchor.x,y:anchor.y,radius:20,wxSupply:true,monks:nearby,budget});
   if(site){ opportunityCounter(world,'qualified'); opportunityCounter(world,`region${group.r}`); return; }
   if(budget.checks>=32) { opportunityCounter(world,'budgetBlocked'); return; }
  }
 }
}
