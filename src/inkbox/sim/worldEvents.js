// 地点机缘与聚落灾祸由凡界共用的世界时钟推进。
import { CRISES, narrate } from '../core/lore.js';
import { spawnSecretRealm, spawnCave, spawnFormation } from './sites.js';
import { placeOf } from './sects.js';
import { damageSettlement, settlementHistory } from './settlementResilience.js';

const HISTORY_LIMIT = 120;

// Saved event data is JSON. Freeze each nested value before sharing history across snapshots.
function freezeHistoryData(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freezeHistoryData(child);
  }
  return value;
}

export class WorldEvents {
  #history;

  get history() {
    return this.#history;
  }

  constructor(world, rng, savedState = null) {
    this.world = world;
    this.rng = rng;
    if (savedState && savedState.version === 1) this.restore(savedState);
    else this.reset();
  }

  reset() {
    const rng = this.rng;
    // 保留旧档字段与新世界的初始抽签顺序。退役计时器不再推进。
    this.envoyIn = 150 * 360 + rng() * 100 * 360;
    this.alchemyIn = 30 * 360 + rng() * 20 * 360;
    this.secretIn = 80 * 360 + rng() * 70 * 360;
    this.caveIn = 60 * 360 + rng() * 60 * 360;
    this.formationIn = 100 * 360;
    this.crisisIn = 45 * 360;
    this.nextEventId = 1;
    this.activeCrises = [];
    this.#history = Object.freeze([]);
    this.syncState();
  }

  restore(state) {
    const timer = (key, fallback) => Number.isFinite(state[key]) ? Math.max(0, state[key]) : fallback;
    this.envoyIn = timer('envoyIn', 150 * 360);
    this.alchemyIn = timer('alchemyIn', 30 * 360);
    this.secretIn = timer('secretIn', 80 * 360);
    this.caveIn = timer('caveIn', 60 * 360);
    this.formationIn = timer('formationIn', 100 * 360);
    this.crisisIn = timer('crisisIn', 45 * 360);
    this.nextEventId = Number.isInteger(state.nextEventId) && state.nextEventId > 0
      ? state.nextEventId : 1;
    this.activeCrises = Array.isArray(state.activeCrises)
      ? structuredClone(state.activeCrises).map((entry) => this.normalizeCrisis(entry, 'active'))
      : [];
    this.#history = Array.isArray(state.history)
      ? freezeHistoryData(structuredClone(state.history.slice(-HISTORY_LIMIT))
        .map((entry) => this.normalizeCrisis(entry, entry?.status || 'resolved')))
      : Object.freeze([]);
    const largestId = [...this.activeCrises, ...this.history]
      .reduce((largest, entry) => Math.max(largest, entry.id || 0), 0);
    this.nextEventId = Math.max(this.nextEventId, largestId + 1);
    this.syncState();
  }

  normalizeCrisis(entry, fallbackStatus) {
    const id = Number.isInteger(entry?.id) && entry.id > 0 ? entry.id : this.nextEventId++;
    const status = ['active', 'resolved', 'failed', 'expired', 'cancelled'].includes(entry?.status)
      ? entry.status : fallbackStatus;
    return {
      ...entry,
      id,
      status,
      startedDay: Number.isFinite(entry?.startedDay) ? entry.startedDay : this.world.day,
      durationDays: Number.isFinite(entry?.durationDays) ? Math.max(0, entry.durationDays) : 0,
      endedDay: Number.isFinite(entry?.endedDay) ? entry.endedDay : null,
      outcome: typeof entry?.outcome === 'string' ? entry.outcome : null,
      resolved: status !== 'active',
      byPlayer: !!entry?.byPlayer,
    };
  }

  snapshot() {
    return {
      version: 1,
      nextEventId: this.nextEventId,
      envoyIn: this.envoyIn,
      alchemyIn: this.alchemyIn,
      secretIn: this.secretIn,
      caveIn: this.caveIn,
      formationIn: this.formationIn,
      crisisIn: this.crisisIn,
      activeCrises: this.activeCrises.length ? structuredClone(this.activeCrises) : [],
      history: this.history,
    };
  }

  syncState() {
    this.world.worldEventState = this.snapshot();
  }

  remember(entry) {
    const finished = freezeHistoryData(structuredClone(entry));
    this.#history = Object.freeze([...this.history.slice(1 - HISTORY_LIMIT), finished]);
  }

  finishCrisis(entry, status, outcome, endedDay = this.world.day) {
    const world = this.world;
    entry.status = status;
    entry.resolved = true;
    entry.endedDay = endedDay;
    entry.outcome = outcome;
    // 先写清结局和历史，再从活动列表移除；数组移除不是事件的终点。
    this.remember(entry);
    if (entry.byPlayer) {
      // The opening and outcome are phases of the same player-created crisis.
      // Keep both in the short chronicle, but one evolving entry in milestones.
      const legacyOpening = `事件 #${entry.id}：`;
      const existing = world.milestones.findLast((row) => row.kind === 'crisis'
        && (row.crisisEventId === entry.id
          || (row.crisisEventId == null && row.day === entry.startedDay
            && row.text.startsWith(legacyOpening))));
      if (existing) {
        world.record(outcome, 'crisis');
        existing.crisisEventId = entry.id;
        if (!existing.outcome) {
          existing.text = `${existing.text} ${outcome}`;
          existing.outcome = outcome;
        }
      }
      else {
        world.milestone(outcome, 'crisis');
        world.milestones.at(-1).crisisEventId = entry.id;
      }
    } else world.record(outcome, 'crisis');
    this.activeCrises = this.activeCrises.filter((active) => active.id !== entry.id);
  }

  step(dtDays) {
    const world = this.world;
    const rng = this.rng;

    this.secretIn -= dtDays;
    this.caveIn -= dtDays;
    this.formationIn -= dtDays;
    this.crisisIn -= dtDays;

    if (this.secretIn <= 0) {
      this.secretIn = 80 * 360 + rng() * 70 * 360;
      spawnSecretRealm(world, rng);
    }
    if (this.caveIn <= 0) {
      this.caveIn = 60 * 360 + rng() * 60 * 360;
      spawnCave(world, rng);
    }
    if (this.formationIn <= 0) {
      this.formationIn = 100 * 360;
      if (rng() < 0.6) spawnFormation(world, rng);
    }
    if (this.crisisIn <= 0) {
      this.crisisIn = 360;
      this.maybeStartCrisis();
    }

    this.stepCrises(dtDays);
  }

  // ── 世界危机 ────────────────────────────────────────────
  maybeStartCrisis() {
    const world = this.world;
    const rng = this.rng;
    if (world.day < 45 * 360) return;
    if (this.activeCrises.length >= 2) return;
    if (rng() >= 0.5) return;
    if (!world.villages.length) return;

    const village = world.villages[Math.floor(rng() * world.villages.length)];
    const crisis = CRISES[Math.floor(rng() * CRISES.length)];
    const entry = {
      id: this.nextEventId++,
      key: crisis.key,
      name: crisis.name,
      note: crisis.note,
      villageName: village.name,
      villageId: village.id,
      x: village.x,
      y: village.y,
      startedDay: world.day,
      durationDays: 360 * (2 + rng() * 4),
      endedDay: null,
      status: 'active',
      outcome: null,
      resolved: false,
      byPlayer: false,
    };
    this.activeCrises.push(entry);
    damageSettlement(world, village, { hp: 8, food: 5, reason: crisis.name,
      ruinHouse: crisis.key === 'beast' || crisis.key === 'leyline' });
    // 村落级天灾，无单一当事人
    world.record(
      narrate(rng, 'crisis', { place: village.name, disaster: crisis.name, note: crisis.note }),
      'crisis',
    );
    this.syncState();
  }

  stepCrises(dtDays) {
    const world = this.world;
    for (let i = this.activeCrises.length - 1; i >= 0; i -= 1) {
      const c = this.activeCrises[i];
      const village = world.villageById(c.villageId);
      if (!village) {
        this.finishCrisis(c, 'failed', `事件 #${c.id}「${c.name}」提前结束：受灾聚落已不在，灾祸未能继续。`);
        continue;
      }
      if (c.durationDays <= 0) {
        this.finishCrisis(c, 'expired', `事件 #${c.id}「${c.name}」期限已失效，灾祸提前结束。`);
        continue;
      }
      // 只结算本次时间段与危机有效期限的交集，起始日不追扣此前时间。
      const end = Math.min(world.day, c.startedDay + c.durationDays);
      const start = Math.max(world.day - dtDays, c.startedDay);
      const exposedDays = Math.max(0, end - start);
      if (exposedDays) damageSettlement(world, village,
        { hp: exposedDays * 0.05, food: exposedDays * 0.02, reason: c.name });

      if (world.day - c.startedDay >= c.durationDays) {
        const survived = village.hp > 30;
        const ending = survived
          ? `事件 #${c.id}：${village.name} 熬过了${c.name}，仍需修复灾损。`
          : `事件 #${c.id}：${village.name} 未能阻止${c.name}，聚落受损严重。`;
        settlementHistory(world, village, survived ? 'survived' : 'failed', ending);
        this.finishCrisis(c, survived ? 'resolved' : 'failed', ending,
          Math.min(world.day, c.startedDay + c.durationDays));
      }
    }
    this.syncState();
  }

  /**
   * 玩家用神力召来一场灾（「降灾」工具）。
   *
   * ⚠️ 这条路径原本**全库无调用方**——工具面板上没有入口，玩家根本没有
   *    降灾的手段，20 行代码一直是死的。D2 Batch 2 把它接到 `ui/tools.js`。
   *
   * `roll` 由调用方给：`powers.js` 传一个**由落点算出的确定性**值，于是
   * 这个动作**一次 rng 都不抽**。这不是洁癖——`this.rng` 与 `Life.rng`
   * 是同一条流（`life.js` 构造时把它交给 `WorldEvents`），玩家点一下鼠标
   * 就把整个世界线往后挪，等于把既有长测的标定全部作废（铁律 1）。
   * 不传 `roll` 时退回抽签，留给测试与将来的世界自发路径。
   *
   * ⚠️ 并存上限与 `maybeStartCrisis` 同为 2：玩家可以连点，但世界同时承受的
   *    经年灾祸不会无限堆叠（每条每 tick 都在扣村子的 hp / 粮）。
   * 返回 entry（带 `text`），超上限时返回 null。
   */
  triggerCrisis(x, y, roll = null) {
    const world = this.world;
    const rng = this.rng;
    if (this.activeCrises.length >= 2) return null;
    const c = roll ? roll.crisis : rng();
    const d = roll ? roll.duration : rng();
    const crisis = CRISES[Math.min(CRISES.length - 1, Math.floor(c * CRISES.length))];
    const village = world.villages.find((v) => Math.hypot(v.x - x, v.y - y) < 16) || null;
    const entry = {
      id: this.nextEventId++,
      key: crisis.key,
      name: crisis.name,
      note: crisis.note,
      villageName: village ? village.name : null,
      villageId: village ? village.id : 0,
      x,
      y,
      startedDay: world.day,
      durationDays: 360 * (2 + d * 3),
      endedDay: null,
      status: 'active',
      outcome: null,
      resolved: false,
      byPlayer: true,
    };
    const text = village
      ? `${village.name}起${crisis.name}——${crisis.note}。这场灾要熬 ${Math.round(entry.durationDays / 360)} 年。`
      : `${placeOf(world, x, y)}起${crisis.name}——${crisis.note}。此地并无聚落，灾祸空悬。`;
    entry.text = text;
    if (!village) {
      entry.status = 'cancelled';
      entry.resolved = true;
      entry.endedDay = world.day;
      entry.outcome = `事件 #${entry.id}：${text}灾祸未进入活动状态。`;
      this.remember(entry);
      world.record(entry.outcome, 'crisis');
      this.syncState();
      return entry;
    }
    this.activeCrises.push(entry);
    damageSettlement(world, village, { hp: 8, food: 5, reason: crisis.name,
      ruinHouse: crisis.key === 'beast' || crisis.key === 'leyline' });
    // 玩家亲手降下的灾：与 `powers.js` 的即时天灾同一本账。
    //
    // ⚠️ 但「进大事记」有个前提——**落点得真有后果**。大事账本是 600 条**滚动窗口**，
    //    往里面塞无后果的条目会把真正的世界大事挤出去（这条契约由
    //    `powers.js:291-294` 明文写下）。即时天灾守了它（`powers.js:326-327`：
    //    `if (parts.length) world.milestone else world.record`），降灾原来没守：
    //    落点无聚落时文案是「此地并无聚落，灾祸空悬」，照样进了大事记。
    //    改成与即时天灾同一口径：有聚落 → `milestone`；空落 → `record`。
    //
    //    注意**不写大事记 ≠ 静默**——空落那一笔照旧进 chronicle（玩家翻编年史看得到），
    //    而且落笔时仍有即时提示。这条区分让「有后果 / 无后果」两种落笔能被两侧断言分开测。
    world.milestone(`事件 #${entry.id}：${text}`, 'crisis');
    world.milestones.at(-1).crisisEventId = entry.id;
    this.syncState();
    return entry;
  }
}
