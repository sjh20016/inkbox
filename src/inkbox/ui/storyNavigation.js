import { readObjectStories, resolveStoryRef } from '../wanxiang/storyReading.js';
import { settlementRuinMarkerId } from '../world/settlementIdentity.js';
import { renderStoryCards } from './storyCardsView.js';
import { personRef, storyRefKey } from '../wanxiang/storyFacts.js';
import { assertLegacyReadAllowed } from '../presentation/readView/committedStore.js';
import { canAccess } from '../core/mapAccess.js';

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

function openStoryRef(sb, ref) {
  const world = readableWorld(sb.world);
  if (!world) return { ok: false, reason: '世界正在结算，请稍后再看。' };
  const resolved = resolveStoryRef(world,ref);
  if (!resolved.available) { sb.notify?.(resolved.reason || '原对象已不可追',2400); return {ok:false,reason:resolved.reason}; }
  if (ref.kind === 'person') {
    const current = resolved.currentRef || ref;
    return sb.g1.open(`${current.plane}:${current.id}`,{focus:true});
  }
  if (ref.kind === 'faction') {
    sb.inspectSect(ref.id);
    return {ok:true};
  }
  const pick = ref.kind === 'artifact' ? {kind:'artifact',artifactId:ref.id,includeCarried:true}
    : ref.kind === 'settlement' ? {kind:'settlement',settlementId:ref.id}
    : ref.kind === 'settlement-ruin' ? {kind:'site',siteId:settlementRuinMarkerId(ref.id)}
    : {kind:'site',siteId:ref.id};
  const picked = sb.inspectPlaneSubject(ref.plane,pick);
  if (picked && ref.kind === 'artifact') {
    if (sb.render3d?.active) sb.render3d.renderer.focusOn(resolved.x,resolved.y,{duration:.75},ref.plane);
    else if (ref.plane === 'mortal') sb.camera?.focusOn(resolved.x,resolved.y,{zoom:Math.max(sb.camera.zoom,7),duration:.75});
  }
  return {ok:!!picked};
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
