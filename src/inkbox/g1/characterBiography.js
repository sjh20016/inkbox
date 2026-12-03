import { currentGhostOf } from '../sim/watch.js';
import { personIdentitySince, personRef, validStoryDay } from '../wanxiang/storyFacts.js';
import { factTitle } from '../ui/g1/presentation/mingpuFacts.js';

const BIOGRAPHY_TITLES = {
  birth:'出生', sect:'宗门转折', relation:'因缘', site:'探访', artifact:'原物',
  breakthrough:'破境', duel:'交手', war:'战事', reincarn:'宿缘', tribulation:'渡劫',
  'thunder-ascend':'渡劫飞升', 'possess-cross':'异魂换身', ascend:'飞升', death:'离世',
};
const JOURNAL = '人物日志';
const EXPERIENCE = '经历回执';
const RECORD = '命途记录';
const REGISTER = '正式名录';

export function createLatestTurnReader() {
  let before = [], latest = null;
  return (world,resolved) => {
    const entity=resolved.entity;
    // The log writer inserts and removes rows but never modifies an existing
    // one. Wanxiang records and in-place paid changes advance the profile revision.
    const stamp=[world,entity,resolved.status,resolved.arrival,entity?.wanxiang?.revision,entity?.soulRoute,
      entity?.incarnation,entity?.possessedBy?.day,...(entity?.log || [])];
    if (before.length !== stamp.length || !stamp.every((value,i) => value === before[i])) {
      before=stamp;
      latest=latestCharacterTurn(world,resolved);
    }
    return latest;
  };
}

function group(type, key) {
  if (type === 'site' || type?.startsWith('site-')) return 'site';
  if (type === 'artifact' || type === 'artifact-found') return 'artifact';
  if (type === 'relation' || type === 'reincarn' || key?.startsWith('blood-feud') ||
      ['healed','aid-bond','gate-aid'].includes(type)) return 'people';
  return 'life';
}

function sourceRows(world, resolved, includeRelics = false) {
  const e = resolved.entity;
  if (!e) return [];
  const start = personIdentitySince(e);
  const migrated = resolved.currentPlane && resolved.currentPlane !== resolved.plane;
  const arrivalDay = resolved.arrival?.day;
  const entryDay = !migrated && resolved.plane === 'upper'
    ? resolved.sourceWorld?.arrivedLog?.find(row => row.id === e.id)?.day : null;
  const keepsDay = day => (!validStoryDay(start) || (validStoryDay(day) && day > start))
    && (!validStoryDay(arrivalDay) || !migrated || (validStoryDay(day) && day <= arrivalDay))
    && (!validStoryDay(entryDay) || (validStoryDay(day) && day >= entryDay));
  const log = (e.log || []).slice(-32).filter(row => row?.text && keepsDay(row.day));
  const experience = (e.wanxiang?.experienceLedger?.records || []).slice(-24)
    .filter(row => row?.id && validStoryDay(row.day) && keepsDay(row.day)
      && (!migrated || row.day < arrivalDay) && (!validStoryDay(entryDay) || row.day > entryDay));
  const history = (e.wanxiang?.history || []).slice(-128).filter(row => row && !row.pastLife &&
    validStoryDay(row.day) && keepsDay(row.day) && (row.actorKey || row.key) === resolved.key &&
    (row.kind !== 'natural-choice' || row.status === 'committed' || typeof row.result === 'string'));
  const boundaries = [];
  const boundary = (id, day, type, text, ref) => {
    if (validStoryDay(day)) boundaries.push({id,day,type,text,ref});
  };
  if (validStoryDay(start)) boundary('new-identity',start,'possess-cross','此身自此有了新的本世身份。');
  if (validStoryDay(arrivalDay)) {
    const arrival = resolved.sourceWorld?.entities?.find(actor => actor === e && actor.id === resolved.arrival.id);
    boundary('arrived',arrivalDay,'ascend','上界来客名录记有此次飞升。',personRef('upper',arrival));
  } else if (validStoryDay(entryDay)) {
    boundary('entry',entryDay,'ascend','上界来客名录自此记载。');
  } else if (resolved.fateRecord) {
    boundary('ascended',e.died,'ascend','逝者名录记有飞升，现址失考。');
  }
  if (resolved.status === 'dead') {
    const ghost = resolved.plane === 'mortal' && !migrated ? currentGhostOf(world,resolved.key,e) : null;
    boundary('died',e.died,'death',[e.cause || '已离世',e.place,e.soulRoute && '魂路：'+e.soulRoute].filter(Boolean).join(' · '),
      personRef('nether',ghost));
    if (includeRelics && validStoryDay(e.died)) {
      const plane=resolved.sourceWorld?.plane || resolved.plane;
      const refs=Array.isArray(e.relicRefs) ? e.relicRefs.slice(0,3) : [];
      for (const relic of refs) {
        if (Number.isSafeInteger(relic?.id) && relic.id>0) boundaries.push({
          id:'death-relic:'+relic.id,day:e.died,type:'artifact',text:'离世时随身原物 · '+(relic.name || '无名原物'),
          ref:{kind:'artifact',plane,id:relic.id},boundary:false,
        });
      }
      if (!refs.length && Array.isArray(e.relics) && e.relics.length) boundaries.push({
        id:'death-old-relics',day:e.died,type:'artifact',
        text:'名录所载原物 · '+e.relics.slice(0,3).join('、')+' · 原物身份失考',boundary:false,
      });
    }
  } else if (resolved.status === 'nether') {
    boundary('fell',e.ghostOf?.deathDay,'possess-cross','原身经裂缝落入幽冥。',personRef('nether',e));
  }
  return [log,experience,history,boundaries];
}

const refForSite = (plane, id) => Number.isSafeInteger(id) && id > 0 ? {kind:'site',plane,id} : null;
function experienceText(row) {
  const title = factTitle(row.type);
  if (title === row.type) return null;
  const details = [row.siteId ? `地点 #${row.siteId}` : null,
    row.type.startsWith('breakthrough-') && row.targetLevel > 0 ? `目标阶 ${row.targetLevel}` : null];
  return [title,...details.filter(Boolean)].join(' · ');
}

function visitRows(rows, plane, accept) {
  const [log,experience,history,boundaries] = rows;
  if (!log) return;
  log.forEach((row,index) => accept({day:row.day,type:row.kind,text:row.text,source:JOURNAL,
    id:row.key || `record-${index}`, order:index, factId:row.factId,
    place:Number.isInteger(row.x) && Number.isInteger(row.y) ? `旧址坐标 ${row.x}, ${row.y}` : ''}));
  for (const row of experience) {
    const text = experienceText(row);
    if (text) accept({day:row.day,type:row.type,text,id:row.id,factId:row.id,source:EXPERIENCE,
      ref:refForSite(plane,row.siteId)});
  }
  history.forEach((row,index) => {
    const source = row.kind === 'natural' ? row.source : null;
    const title = row.type ? factTitle(row.type) : row.mode === 'decree' ? '天道敕改' : '常规改命';
    const result = typeof row.result === 'string' ? row.result : '';
    accept({day:row.day,type:row.type,text:result ? `${title} · ${result}` : title,
      source:RECORD,id:row.commandId || `${source || index}:${row.type || row.mode}`,factId:source,
      ref:refForSite(plane,row.siteId ?? row.result?.siteId)});
  });
  for (const row of boundaries) accept({...row,source:REGISTER,boundary:row.boundary !== false});
}

export function latestCharacterTurn(world, resolved, sinceDay = -1) {
  let latest = null;
  const recent = [];
  const scope = sourceRows(world,resolved);
  // The quick card needs a single confirmed turn. Prefer the first documented
  // event for a tied date while the timeline presents distinct sources together.
  visitRows(scope,resolved.plane,row => {
    if (!validStoryDay(row.day) || row.day <= sinceDay) return;
    if (BIOGRAPHY_TITLES[row.type] || ['environment-choice','past-friend-seek'].includes(row.type))
      recent.push({day:row.day,text:row.text,source:row.source});
    if (!latest || row.day > latest.day || (row.day === latest.day && row.boundary)) {
      latest = {day:row.day,text:row.text};
    }
  });
  if (latest) latest.recent = recent.sort((a,b)=>b.day-a.day)
    .filter((row,i,list)=>list.findIndex(other=>other.day===row.day && other.text===row.text)===i).slice(0,3);
  return latest;
}

export function createBiographyReader() {
  let snapshot = null, result = null;
  return (world,resolved) => {
    const sources = sourceRows(world,resolved,true);
    const stamp = [world,resolved.entity,resolved.key,resolved.status,...(sources[0] || []),
      resolved.entity?.wanxiang?.revision,...(sources[1] || []),...(sources[2] || []),
      JSON.stringify(sources[3] || [])];
    if (snapshot && stamp.length === snapshot.length && stamp.every((value,i) => value === snapshot[i])) return result;
    snapshot = stamp;
    const unique = new Map();
    visitRows(sources,resolved.plane,row => {
      const day = validStoryDay(row.day) ? row.day : null;
      const key = row.factId ? `fact:${row.factId}` : `${row.source}:${day}:${row.id}`;
      const prior = unique.get(key);
      const proof = Object.freeze({label:row.source,key:row.id,text:row.text,place:row.place || ''});
      if (prior) {
        // A common formal fact ID can establish that these are views of one event.
        prior.sources.push(proof);
        if (!prior.ref && row.ref) prior.ref = Object.freeze(row.ref);
        return;
      }
      unique.set(key,{key,day,text:row.text,group:group(row.type,row.id),
        title:BIOGRAPHY_TITLES[row.type] || (row.source === EXPERIENCE ? factTitle(row.type) : ''),
        boundary:row.boundary === true,ref:row.ref ? Object.freeze(row.ref) : null,sources:[proof]});
    });
    const entries = [...unique.values()].sort((a,b) => (b.day ?? -1) - (a.day ?? -1))
      .map(entry => Object.freeze({...entry,sources:Object.freeze(entry.sources)}));
    result = Object.freeze({entries:Object.freeze(entries),logCount:sources[0]?.length || 0,
      experienceCount:sources[1]?.length || 0});
    return result;
  };
}
