import { getCommittedFrame, assertLegacyReadAllowed } from '../presentation/readView/committedStore.js';
// 天机近讯：低频、只读的正式世界事实摘要。没有模拟时钟、写入或随机数。
import { watchRows, latestWatchChange } from '../sim/watch.js';
import { opportunityParticipantLabel, readOpportunityObservation } from './realmInspector.js';
const esc = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
const when = day => `第 ${Math.floor(Math.max(0, day) / 360) + 1} 年 ${Math.floor((Math.max(0, day) % 360) / 30) + 1} 月`;
const kindNames = { breakthrough: '破境', war: '战事', tribulation: '天劫', death: '陨落', ascend: '飞升', 'thunder-ascend':'天雷飞升', sect: '宗门', crisis: '山河异动', reincarn: '轮回', artifact: '法宝', 'artifact-found': '遗物现世', 'site-success': '机缘有主', cultivation: '择地修行', awaken: '灵根觉醒' };
const rank = kind => ['death','war','tribulation','crisis'].includes(kind) ? '山河警讯' : ['breakthrough','ascend','artifact-found','site-success'].includes(kind) ? '命数转折' : '世间近事';
const STORAGE_KEY = 'inkbox.v02.worldNews.enabled';
const DISPLAY_LIMIT = 3;
const DISMISSED_LIMIT = 24;
const directPosition = row => Number.isFinite(row.x) && Number.isFinite(row.y)
  ? { type: 'position', x: row.x, y: row.y, plane: row.plane || 'mortal' } : null;
function safeGet(doc) { try { return doc.defaultView?.localStorage?.getItem(STORAGE_KEY) !== 'false'; } catch { return true; } }
function safeSet(doc, value) { try { doc.defaultView?.localStorage?.setItem(STORAGE_KEY, String(value)); } catch {} }

function opportunityReceiptNews(world, receipt, site) {
  const place = receipt.kind === 'cave' ? '洞府' : '秘境';
  const ref = site ? {type:'site',id:site.id,x:site.x,y:site.y}
    : {type:'position',x:receipt.x,y:receipt.y,plane:'mortal'};
  if (!site) return {
    day: receipt.day, ref,
    text: `已记下在（${receipt.x}, ${receipt.y}）投放${place}，原地点已失考。`,
  };
  const title = `${place}「${site.name || receipt.name || '无名'}」`;
  const view = readOpportunityObservation(world, site);
  if (!view) return { day: receipt.day, ref, text: `${title}仍在原处，探索详录未留存。` };

  const recent = view.results.slice(-2);
  const last = view.history.at(-1);
  if (last && last !== recent.at(-1)) recent.push(last);
  const details = recent.map(({ day, actor, text }) => `第 ${Math.floor(day)} 日 · ${actor?.name || '身份失考'}：${text}。`);
  for (const { status, actor } of view.participants) details.push(`${actor?.name || '人物失考'}${opportunityParticipantLabel(status)}。`);
  const day = Math.max(receipt.day, last?.day ?? receipt.day, Number.isFinite(view.sceneDay) ? view.sceneDay : receipt.day);
  const actor = recent.length === 1 ? recent[0].actor : null;
  const watchRef = actor?.kind === 'person' && Number.isSafeInteger(actor.incarnation) && Object.hasOwn(actor, 'identitySince')
    ? actor : null;
  return { day, ref, watchRef, text: `${title} · ${view.summary}。${details.join('')}`,
    noticeKey: JSON.stringify(['opportunity', receipt.id, view.sceneId, view.participants, recent]) };
}

export function readWorldNews(world, hidden = new Set(), limit = DISPLAY_LIMIT) {
  if (world) { try { assertLegacyReadAllowed(world); } catch { return []; } }
  const all = [];
  for (const row of [...(world?.milestones || []).slice(-72), ...(world?.chronicle || []).slice(-72)]) {
    if (!row || !Number.isFinite(row.day)) continue;
    const kind = String(row.kind || '');
    if (!kindNames[kind]) continue;
    const text = String(row.text || row.message || row.title || '').trim();
    if (!text) continue;
    const id = String(row.id ?? row.eventId ?? `${kind}:${row.day}:${text}:${row.ref?.kind || ''}:${row.ref?.plane || ''}:${row.ref?.id || ''}:${row.ref?.incarnation || ''}:${row.ref?.identitySince ?? ''}`);
    const ref = kind === 'death' && row.ref?.kind === 'person'
      ? {type:'deceased',id:row.ref.id,day:row.day,plane:row.ref.plane}
      : row.ref || directPosition(row);
    all.push({ id: `${kind}:${id}`, day: row.day, kind, text, place: row.place || row.location || '', plane: row.plane || 'mortal', severity: rank(kind), ref });
  }
  const unique = new Map();
  for (const row of all) if (!unique.has(row.id) || row.ref?.kind === 'person' || row.ref?.kind === 'faction') unique.set(row.id,row);
  const rows = [...unique.values()].sort((a,b) => b.day-a.day || a.id.localeCompare(b.id));
  // Formal heaven-law lifecycle records; observations are evidence, not causal attribution.
  for (const law of (getCommittedFrame(world)?.heavenLaws || world?.heavenLaws?.entries || []).slice(-8).reverse()) {
    const sample = law.observations?.at(-1);
    const day = law.endedDay ?? sample?.day ?? law.startedDay; if (!Number.isFinite(day)) continue;
    const state = law.status === 'expired' ? '已届期' : law.status === 'ended' ? '已收回'
      : sample?.label === '10y' ? '十年观察已记' : sample?.label === '30y' ? '三十年观察已记' : '已施行';
    rows.push({ id:`law:${law.id}`, noticeKey:`law:${law.id}:${law.status}:${sample?.label || 'start'}`, day, kind:'law', severity:'天宪', text:`${state} · ${law.type === 'tide' ? '灵潮复苏' : '灵机衰世'}（${law.x}, ${law.y}）`, ref:{type:'law',id:law.id,x:law.x,y:law.y} });
  }
  // Hand-written receipts have durable IDs and explicit target identities.
  const journal = world?.journal;
  const receipts = [...(journal?.receipts || []), ...(journal?.objectReceipts?.receipts || [])].slice(-12).reverse();
  const receiptSites = new Set();
  for (const receipt of receipts) {
    if (!Number.isSafeInteger(receipt.id) || !Number.isFinite(receipt.day)) continue;
    let text = (receipt.direct || []).join(' ') || '手札留存了这次干预。';
    let day = receipt.day, watchRef = null;
    let ref = {type:'position',x:receipt.x,y:receipt.y,plane:'mortal'};
    if (receipt.kind === 'cave' || receipt.kind === 'secret') {
      const siteKey = `${receipt.kind}:${receipt.objectId}`;
      if (receiptSites.has(siteKey)) continue;
      receiptSites.add(siteKey);
      const site = world.siteById?.(receipt.objectId);
      const state = opportunityReceiptNews(world, receipt, site?.kind === receipt.kind ? site : null);
      rows.push({id:`receipt:${receipt.id}:${state.day}`,kind:'receipt',severity:'天道落笔',receiptId:receipt.id,...state});
      continue;
    } else if (receipt.kind === 'crisis') {
      const event=[...(world.worldEventState?.activeCrises||[]),...(world.worldEventState?.history||[])].find(e=>e.id===receipt.eventId&&e.villageId===receipt.villageId);
      text=event ? `所降灾祸${event.status==='active'?'仍在持续':`已于${event.endedDay ?? world.day}日结算`}：${event.outcome || event.status}。` : '所降灾祸详录已失考，保留原始落笔位置。';
      if (Number.isFinite(event?.endedDay)) day = event.endedDay;
      ref={type:'settlement',id:receipt.villageId,x:receipt.x,y:receipt.y};
    } else if (receipt.kind === 'leyline') {
      const line=world.leylineById?.(receipt.objectId); text=line ? `灵脉同一对象现存，强度 ${Number(line.strength).toFixed(2)}。` : '所调灵脉已失考。';
      if (line) ref={type:'leyline',id:line.id,x:line.x,y:line.y};
    }
    rows.push({id:`receipt:${receipt.id}:${day}`,day,kind:'receipt',severity:'天道落笔',text,ref,receiptId:receipt.id,watchRef});
  }
  // Watch facts are resolved by the official identity resolver; never match names.
  const watchedDeaths = new Set();
  for (const row of (Array.isArray(world?.watch) ? watchRows(world) : []).slice(0, 12)) {
    const entity=row.entity || row.dead || row.upper || row.ghost, key=row.entry?.key;
    if (!entity || !key) continue;
    const since = row.entry.lastReadDay ?? row.entry.addedDay ?? -1;
    const fact = latestWatchChange(row);
    if (!fact || fact.day <= since) continue;
    if (fact.terminal) {
      rows.push({id:`watch-state:${key}:${row.state}:${fact.day}`,day:fact.day,kind:'watch-state',severity:'记挂有变',text:`记挂的${entity.name || '人物'}：${row.label}。`,ref:{type:'person',key,id:entity.id,name:entity.name},watchKey:key});
      if (row.dead) watchedDeaths.add(row.dead.id);
    } else {
      rows.push({id:`watch:${key}:${fact.key || fact.kind}:${fact.day}`,day:fact.day,kind:fact.kind,severity:'记挂有变',
        text:fact.text || `${entity.name}：${kindNames[fact.kind] || fact.kind}。`,ref:{type:'person',key},watchKey:key});
    }
  }
  const namedDeaths = new Set(rows.filter(row => row.ref?.type==='deceased')
    .map(row => `${row.ref.plane}:${row.ref.id}:${row.ref.day}`));
  for (const record of (world?.dead || []).slice(-12)) {
    if (record.fate !== 'dead' || !Number.isSafeInteger(record.id) || !Number.isFinite(record.died) ||
      record.died < world.day-1080 || watchedDeaths.has(record.id) || namedDeaths.has(`mortal:${record.id}:${record.died}`)) continue;
    rows.push({id:`death-record:${record.id}:${record.died}`,day:record.died,kind:'death',severity:'人物转折',
      text:`${record.name || '无名者'}离世${record.place ? ' · '+record.place : ''}`,
      ref:{type:'deceased',id:record.id,day:record.died,plane:'mortal'}});
  }
  const deduped=new Map(); for(const item of rows) deduped.set(item.id,item);
  const priority = item => item.watchKey ? 0 : item.receiptId ? 1 : item.severity === '天宪' ? 2 : 3;
  const seen = new Set();
  return [...deduped.values()].filter(row => !hidden.has(row.noticeKey || row.id))
    .sort((a,b)=>b.day-a.day||priority(a)-priority(b)||a.id.localeCompare(b.id))
    .filter(row => {
      const key = JSON.stringify([row.kind,row.day,row.text,row.plane || 'mortal',row.ref?.kind,row.ref?.id,row.ref?.key,row.ref?.incarnation,row.ref?.identitySince]);
      if (seen.has(key)) return false;
      seen.add(key); return true;
    }).slice(0,limit);
}

export function interpretNews(item) {
  const subject = item.text.replace(/[【】「」]/g, '').slice(0, 42);
  if (item.kind === 'death' || item.kind === 'war') return `天地记录载有此事；可从相关人物经历与地方编年继续核对。${subject ? ` 原记：${subject}` : ''}`;
  if (item.kind === 'breakthrough' || item.kind === 'ascend') return `这是修行命数的一次转折；留意此人此后所至，以及故地是否留下回响。`;
  if (item.kind === 'crisis' || item.kind === 'tribulation') return `记录显示此地发生灾变。回访可查看留存的事件结局与地方现状。`;
  if (item.kind === 'law') return `天宪已有施行或结束记录；样本只反映记录时的人口与资源，不单独证明变化由此造成。`;
  if (item.kind === 'cultivation') return '人物履历记下了实际择地决定；有效环境收益参与此次选择，其余处境仍会影响后续行动。';
  if (item.kind === 'receipt') return `手札保留了落笔日与对象身份；后续只按仍可核实的对象状态陈述。`;
  if (item.watchKey) return `这是记挂对象本世履历中的一条重要记录，可回访此人核对详情。`;
  return `一件已记入世间的机缘。若要追索来处，可由现有手札与人物履历继续查证。`;
}

export function createWorldNews(sandbox, doc = document, options = {}) {
  const element = doc.createElement('section'); element.className = 'v02-world-news'; element.setAttribute('aria-label','天机近讯');
  let world = null, dismissed = new Set(), lastSig = '', enabled=safeGet(doc), lastUpdate=0;
  let expanded=false, visible=[];
  const onClick = event => {
    const button = event.target.closest('[data-news-dismiss], [data-news-inspect], [data-news-watch], [data-news-toggle], [data-news-more], [data-news-refresh]'); if (!button) return;
    if (button.dataset.newsToggle != null) { enabled=!enabled; safeSet(doc,enabled); update(true); return; }
    if (button.dataset.newsMore != null) { expanded=!expanded; update(true); return; }
    if (button.dataset.newsRefresh != null) { update(true); return; }
    if (button.dataset.newsDismiss) {
      if (dismissed.size >= DISMISSED_LIMIT) dismissed.delete(dismissed.values().next().value);
      dismissed.add(button.dataset.newsDismiss); update(true); return;
    }
    if (sandbox?.world !== world || sandbox.committedAuthorityAvailable?.() === false) return;
    const row = visible.find(item => item.id === (button.dataset.newsInspect || button.dataset.newsWatch));
    if (!row) { sandbox.notify?.('此条近讯已移出当前记录。'); return; }
    if (button.dataset.newsInspect) options.onInspect?.(row);
    else if (row.watchKey || row.watchRef) options.onWatch?.(row);
  };
  element.addEventListener('click', onClick);
  function update(force = false) {
    const now=Date.now(); if(!force&&now-lastUpdate<2500)return; lastUpdate=now;
    const nextWorld = sandbox?.world;
    if (nextWorld !== world) { world = nextWorld; dismissed.clear(); lastSig = ''; expanded=false; force=true; }
    const available = enabled ? readWorldNews(world,dismissed,12) : [];
    const news = available.slice(0,expanded ? 12 : DISPLAY_LIMIT);
    const sig = JSON.stringify([enabled,expanded,news,available.length]);
    if (!force && sig === lastSig) return;
    if (!force && ((doc.activeElement && element.contains?.(doc.activeElement)) || options.defer?.())) {
      const refresh=element.querySelector?.('[data-news-refresh]');
      if (refresh) refresh.hidden=false;
      return;
    }
    lastSig = sig;
    visible=news;
    options.onAvailability?.(news.length > 0);
    element.innerHTML = `<header><strong>天机近讯</strong><button type="button" data-news-refresh="1" hidden>有新事</button><button type="button" data-news-toggle="1">${enabled?'关闭近讯':'开启近讯'}</button></header>`
      + (news.length ? news.map(row => `<article data-news-id="${esc(row.id)}"><div><b>${esc(row.severity)}</b><time>${esc(when(row.day))}</time></div><p>${esc(row.text)}</p>
        ${row.ref || (Number.isFinite(row.place?.x) && Number.isFinite(row.place?.y)) ? `<button type="button" data-news-inspect="${esc(row.id)}">${row.ref?.type === 'law' ? '回访手札' : row.ref?.type === 'deceased' ? '读逝者生平' : '循迹检视'}</button>` : '<small>原位置失考</small>'}
        ${row.watchKey || row.watchRef ? `<button type="button" data-news-watch="${esc(row.id)}">${row.watchKey ? '查看记挂' : '记挂此人'}</button>` : ''}
        <button type="button" data-news-dismiss="${esc(row.noticeKey || row.id)}" aria-label="收起此条">收起</button></article>`).join('') : enabled ? '<p class="v02-news-empty">天地暂静，且观其变。</p>' : '')
      + (available.length > DISPLAY_LIMIT ? `<button type="button" data-news-more="1">${expanded ? '只看三条' : '展开更多近讯'}</button>` : '');
  }
  function reset() { dismissed.clear(); lastSig = ''; update(true); }
  function dispose() { element.removeEventListener('click', onClick); element.remove(); world = null; }
  update(true);
  return { element, update, reset, dispose };
}
