import { readObjectStories, resolveStoryRef } from '../wanxiang/storyReading.js';
import { settlementRuinMarkerId } from '../world/settlementIdentity.js';
import { renderStoryCards } from './storyCardsView.js';
import { canAccess } from '../core/mapAccess.js';
import { storyRefKey, personRef } from '../wanxiang/storyFacts.js';
import { assertLegacyReadAllowed } from '../presentation/readView/committedStore.js';

// One displayed object per inspector. HUD rebuilds can reattach this snapshot,
// without querying facts again or growing a history of previously opened cards.
const objectReaders = new WeakMap();
function readableWorld(world) {
  if (!world) return null;
  try { assertLegacyReadAllowed(world); return world; } catch { return null; }
}

export function nearbyPeople(world,place,radius,limit=2) {
  const result=[];
  for (const actor of world?.entities || []) {
    if (!(actor.hp > 0) || !['human','cultivator'].includes(actor.sp) ||
      Math.hypot(actor.x-place.x,actor.y-place.y)>radius || !canAccess(world,actor.x,actor.y)) continue;
    const ref=personRef('mortal',actor);
    if (ref) result.push({ref,name:actor.name || '无名者'});
    if (result.length === limit) break;
  }
  return result;
}

/** Uses existing inspectors. Every click rechecks identity and map access. */
export function navigateStoryRef(sb, ref) {
  const run = () => openStoryRef(sb,ref);
  return sb.observationNavigation ? sb.observationNavigation.follow(run) : run();
}
export function navigateDeceasedRef(sb, {plane = 'mortal',id,day}) {
  const run = () => {
    const key = plane + ':' + id, resolved = sb.g1?.resolve(key);
    if (resolved?.status === 'dead' && resolved.entity?.died === day) return sb.g1.open(key);
    const reason = '这位逝者的身份已失考。';
    sb.notify?.(reason);
    return {ok:false,reason};
  };
  return sb.observationNavigation ? sb.observationNavigation.follow(run) : run();
}
function openStoryRef(sb, ref) {
  const world = readableWorld(sb.world);
  if (!world) return { ok: false, reason: '世界正在结算，请稍后再看。' };
  const resolved = resolveStoryRef(world,ref);
  if (!resolved.available) { sb.notify?.(resolved.reason || '原对象已不可追',2400); return {ok:false,reason:resolved.reason}; }
  if (ref.kind === 'person') {
    const current = resolved.currentRef || ref;
    return sb.g1.open(`${current.plane}:${current.id}`,{focus:true});
  }
  if (ref.kind === 'place') {
    if (!focusStoryLocation(sb,ref.plane,resolved)) return {ok:false,reason:'所在位面当前不可显示'};
    sb.inspectPlaneAt(ref.plane,resolved.x,resolved.y);
    return {ok:true};
  }
  if (ref.kind === 'faction') {
    if (sb.inspectSect) sb.inspectSect(ref.id);
    else if (focusStoryLocation(sb,ref.plane,resolved)) sb.focusedSectId=ref.id;
    return {ok:true};
  }
  // A carried original is inspected through its actual holder's inventory.
  if (ref.kind === 'artifact' && resolved.currentRef) {
    const current = resolved.currentRef;
    return sb.g1.open(`${current.plane}:${current.id}`,{focus:true});
  }
  const pick = ref.kind === 'artifact' ? {kind:'artifact',artifactId:ref.id}
    : ref.kind === 'settlement' ? {kind:'settlement',settlementId:ref.id}
    : ref.kind === 'settlement-ruin' ? {kind:'site',siteId:settlementRuinMarkerId(ref.id)}
    : {kind:'site',siteId:ref.id};
  if (!focusStoryLocation(sb,ref.plane,resolved)) return {ok:false,reason:'所在位面当前不可显示'};
  return {ok:!!sb.inspectPlaneSubject(ref.plane,pick)};
}

function focusStoryLocation(sb, plane, {x,y}) {
  if (sb.render3d?.active) {
    const adapter = sb.render3d, window = sb.getRealmViewState?.();
    const withinWindow = window?.open && window.targetPlane === plane && window.region?.contains(x,y);
    if (adapter.renderer.activePlane !== plane && !withinWindow && !adapter.setDisplayPlane(plane)) return false;
    adapter.renderer.focusOn(x,y,{duration:.75},plane);
  } else sb.camera?.focusOn(x,y,{zoom:Math.max(sb.camera.zoom,7),duration:.75});
  sb.dirty = true;
  return true;
}

/** Installation is cheap; compiling facts occurs only inside the click handler. */
export function appendObjectStoryReader(sb, panel, ref) {
  if (!ref || !['artifact','site','settlement','settlement-ruin'].includes(ref.kind)) return;
  const world = readableWorld(sb.world); if (!world) return;
  const doc=panel.ownerDocument;
  const key=storyRefKey(ref),previous=objectReaders.get(panel);
  if (previous?.world === world && previous.key === key) { panel.append(previous.section); return; }
  const section=doc.createElement('section');section.className='ink-object-stories';
  const read=doc.createElement('button');read.type='button';read.className='inspect-link';read.textContent='因果拾章 · 旧闻';
  const content=doc.createElement('div');
  read.addEventListener('click',() => {
    if (!readableWorld(world)) return;
    if (sb.world !== world || !section.isConnected) return;
    const projection=readObjectStories(world,ref);
    renderStoryCards(content,projection,{onNavigate:target => {
      if (!readableWorld(world)) return {ok:false,reason:'世界正在结算，请稍后再看。'};
      if (sb.world !== world || !section.isConnected) return {ok:false,reason:'世界或检视已切换'};
      return navigateStoryRef(sb,target);
    }});
    content.scrollIntoView?.({block:'start',behavior:'instant'});
  });
  section.append(read,content);panel.append(section);
  objectReaders.set(panel,{world,key,section});
}
