// Small read-only additions to the existing settlement/sect inspectors. These
// are present conditions and retained evidence, never a causal attribution.
const number = value => Number.isFinite(value) ? Number(value.toFixed(3)).toString() : '不可考';
const day = value => Number.isFinite(value) && value >= 0 ? `第 ${Math.floor(value)} 日` : '不可考';
const LIMIT = 4;

export function settlementInterventionRows(world, village, isRuin = false) {
  if (!village) return [];
  const rows = [];
  if (Number.isFinite(village.lastDamageDay) && village.lastDamageDay >= 0) rows.push(['最近受损', `${day(village.lastDamageDay)} · ${village.lastDamageReason || '原因未记明'}`]);
  if (!isRuin) {
    rows.push(['自然恢复条件', '村址可居、灾祸已平、仍有居民、存粮至少 10；恢复需要世界推进']);
    rows.push(['宗门援助次序', '每月检查；存粮不足 40 时可耗宗门粮草 4 补村粮 12；完整度不足 90 时可耗灵石 2 修复']);
    rows.push(['危急修复', '灵脉收益承压时可暂缓完整度 60 至不足 90 的修复；低于 60 不受该缓修规则限制，仍须满足援助条件']);
    rows.push(['援助前提', '须有存续宗门和归属登记、稳定度至少 25、有宗门人口和村民、未交战且村址可居；资源不足也会阻止援助']);
  }
  const history = (village.history || []).slice(-16).filter(event => ['disaster', 'aid', 'recovered', 'abandoned', 'maintenance-pressure'].includes(event?.type) && event.text);
  for (const event of history.slice(-LIMIT)) rows.push(['恢复留痕', `${day(event.day)} · ${event.text}`]);
  if (!history.length) rows.push(['恢复留痕', '暂无留存的灾后恢复记录；不能据此认定从未受灾或受援']);
  rows.push(['关联边界', '甘霖、抽水等只直接改变各自作用条件；其后恢复、人口和援助变化不等于由该次操作造成']);
  return rows;
}

// The same strongest-tide/strongest-wane rule used by heavenLaws.js, evaluated
// at just this point. Avoid creating the simulation's whole-map factor index.
function localFactor(world, x, y) {
  if ((world.plane != null && world.plane !== 'mortal') || !Number.isFinite(x) || !Number.isFinite(y)
    || x < 0 || y < 0 || x >= world.w || y >= world.h) return 1;
  let tide = 0, wane = 0;
  for (const law of (world.heavenLaws?.entries || []).slice(-32)) {
    if (law.status !== 'active' || (Math.floor(x) - law.x) ** 2 + (Math.floor(y) - law.y) ** 2 > law.radius ** 2) continue;
    if (law.type === 'tide') tide = Math.max(tide, law.level);
    if (law.type === 'wane') wane = Math.max(wane, law.level);
  }
  const factors = [0, .12, .25, .4];
  return Math.max(.5, Math.min(1.5, (1 + factors[tide]) * (1 - factors[wane])));
}

export function leylineInterventionRows(world, line) {
  if (!line) return [];
  const factor = localFactor(world, line.x, line.y);
  const rows = [['当地天宪系数', `${number(factor)} 倍（当前读取）`],
    ['作用路径', '所属宗门登记的灵脉按脉势与当地天宪系数产生灵石；原始灵气读数不代表天宪后的修行收益']];
  const matches = (world.heavenLaws?.entries || []).slice(-32).filter(law =>
    (Math.floor(line.x) - law.x) ** 2 + (Math.floor(line.y) - law.y) ** 2 <= law.radius ** 2);
  for (const law of matches.slice(-LIMIT)) rows.push(['覆盖天宪', `${law.type === 'tide' ? '灵潮' : '灵衰'} · ${law.status === 'active' ? `生效登记 · 到期 ${day(law.endDay)}` : `已结束 · ${day(law.endedDay)}`}`]);
  rows.push(['到期回访', '天宪到期由世界推进结算，临时系数撤去；已经获得的修为、库存与人口不会回滚']);
  return rows;
}

export function sectInterventionRows(world, sect) {
  if (!sect) return [];
  const rows = [['经营取舍', '地方粮草供养后继；灵石亦用于村落援助。灵脉收益承压时可能留石缓修，危急修复仍受资源与援助前提约束']];
  for (const id of (sect.leylines || []).slice(0, LIMIT)) {
    const line = world.leylineById?.(id);
    rows.push(['登记灵脉', line ? `${line.name || `灵脉 ${id}`} · 脉势 ${number(line.strength)} · 当地天宪 ${number(localFactor(world, line.x, line.y))} 倍` : `灵脉 ${id} · 当前失考`]);
  }
  if ((sect.leylines?.length || 0) > LIMIT) rows.push(['展示范围', `仅列前 ${LIMIT} 条登记灵脉，共 ${sect.leylines.length} 条；此处不汇总全宗收益`]);
  rows.push(['修行变化边界', '在册修士与粮草收支见当前实账；没有区域修士前后样本时，不能推断新增修士或天宪净收益']);
  return rows;
}

export function personCarriedRows(entity) {
  return entity && Number.isFinite(entity.carried)
    ? [['进食积累', `${number(entity.carried)}（内部进食积累，不是携粮、宗门粮草或原物背包）`]] : [];
}
