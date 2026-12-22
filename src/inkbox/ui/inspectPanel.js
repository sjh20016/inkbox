import { planeLabel } from './realmView.js';
import { planeSubjectInspectRows, resolvePlaneSubject } from './realmInspector.js';
import { appendObjectStoryReader, navigateStoryRef, nearbyPeople } from './storyNavigation.js';
import { settlementRuinMarkerId } from '../world/settlementIdentity.js';
import { canAccess } from '../core/mapAccess.js';

export function refreshLiveInspection(sandbox, panel) {
  const inspection = sandbox.liveInspection, world = sandbox.world;
  if (!inspection) return;
  if (inspection.world !== (inspection.planeId === 'mortal' ? world : world[inspection.planeId])) {
    sandbox.liveInspection = null;
    panel?.classList.remove('on', 'settlement-card');
  } else if (panel?.classList.contains('on')) {
    let ref = inspection.ref;
    if (ref.settlementId != null && !resolvePlaneSubject(world, 'mortal', ref)) {
      ref = world.villages.some(village => village.id === ref.settlementId)
        ? { kind: 'settlement', settlementId: ref.settlementId }
        : { kind: 'site', siteId: settlementRuinMarkerId(ref.settlementId) };
    }
    sandbox.inspectPlaneSubject(inspection.planeId, ref, { refresh:true });
  }
}

export function inspectPlaneSubjectPanel(sandbox, planeId, ref, {refresh = false} = {}) {
  if (!['mortal', 'upper', 'nether'].includes(planeId)) return;
  ref ||= {};
  const world = planeId === 'mortal' ? sandbox.world : sandbox.world?.[planeId];
  if (ref.kind === 'entity' && (ref.entityContainer || 'entities') === 'entities') {
    const entity = world?.entities.find(e => e.id === ref.entityId);
    if (entity && ['human', 'cultivator', 'ghost'].includes(entity.sp)) return sandbox.g1.open({ plane: planeId, entityId: ref.entityId });
  }
  const picked = resolvePlaneSubject(world, planeId, ref);
  const card = planeSubjectInspectRows(picked, {
    day: sandbox.world?.day || 0, watch: sandbox.world?.watch,
    arrivedLog: world?.arrivedLog, planeLabel: planeLabel(planeId),
  });
  const panel = document.getElementById('inkInspect');
  if (!panel) return;
  if (!refresh) sandbox.observationNavigation?.showObject(planeId,ref);
  const settlement = ['settlement', 'settlement-ruin', 'house'].includes(picked?.kind);
  const destinationId = picked?.kind === 'settlement' ? picked.subject.id : picked?.village?.id;
  const legacyJourneys = planeId === 'mortal' && destinationId ? world.transit?.journeys : null;
  let cargo;
  for (const journey of legacyJourneys || []) {
    if (journey.kind !== 'cargo' || journey.toVillageId !== destinationId) continue;
    if (!cargo || journey.updatedDay > cargo.updatedDay
      || (journey.updatedDay === cargo.updatedDay && journey.id > cargo.id)) cargo = journey;
  }
  const live = settlement || ['leyline', 'site', 'rift', 'faction'].includes(picked?.kind);
  sandbox.liveInspection = live ? { world, planeId, ref: { ...ref } } : null;
  panel.classList.toggle('settlement-card', settlement);
  const signature = live ? JSON.stringify([planeId, ref, card, cargo, settlement ? sandbox.observeEcho?.focusId() : null]) : null;
  if (signature && panel.classList.contains('on') && sandbox.liveInspectionSignature === signature) return picked;
  // A low-frequency card refresh must not detach a vow button between its
  // pointerdown and click, or steal keyboard focus from the same subject.
  const subjectId = String(ref.entityId ?? ref.artifactId ?? ref.siteId ?? ref.leylineId ?? ref.riftId ?? ref.houseKey ?? ref.settlementId ?? ref.factionId ?? '');
  const sameSubject = panel.dataset.plane === planeId && panel.dataset.subjectKind === ref.kind && panel.dataset.subjectId === subjectId;
  if (signature && sameSubject && panel.classList.contains('on')
    && panel.contains(document.activeElement)) return picked;
  sandbox.liveInspectionSignature = signature;
  const scrollTop = panel.scrollTop;
  const text = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  const head = card?.head || `${planeLabel(planeId)} · 检视`;
  const rows = card?.rows || [['此处', '所选对象已不在当前世界']];
  panel.dataset.plane = planeId;
  panel.dataset.subjectKind = ref.kind;
  panel.dataset.subjectId = subjectId;
  // Q37：与 `inspectAt` / `inspectPlaneAt` 同一枚短标签（真实位面，不猜窗口）。
  panel.innerHTML = `<div class="inspect-head">${text(head)}`
    + `<span class="plane-tag">${planeLabel(planeId)}</span>`
    + '<button class="ink-x" id="inkInspectClose">×</button></div>'
    + rows.map(([k, v]) => k === '@section' ? `<div class="inspect-section">${text(v)}</div>`
      : k === '@history' ? `<p class="inspect-history">${text(v)}</p>`
      : `<div class="inspect-row"><span>${text(k)}</span><b>${text(v)}</b></div>`).join('')
    + (card?.factionId != null ? `<button class="inspect-link" data-inspect-faction="${text(card.factionId)}">查看关联宗门</button>` : '')
    + (card?.predecessors || []).map(ruin => `<button class="inspect-link" data-inspect-ruin="${text(ruin.id)}">邻近旧址 · ${text(ruin.name)}</button>`).join('')
    + (card?.links || []).map((link, index) => `<button class="inspect-link" data-inspect-related="${index}">${text(link.text)}</button>`).join('');
  if (cargo) {
    const phrase = cargo.status === 'arrived' ? `已交付粮草 ${cargo.cargo.amount ?? '数量失考'}`
      : cargo.status === 'blocked' ? '航路受阻' : ['lost','cancelled'].includes(cargo.status)
        ? '行程中断' : `粮草在途 ${cargo.cargo.food}`;
    panel.insertAdjacentHTML('beforeend', `<div class="inspect-section">来粮 #${cargo.id}</div><p class="inspect-history">第 ${Math.floor(cargo.updatedDay)} 日 · ${phrase}</p>`
      + (cargo.status === 'blocked' ? '<button type="button" class="inspect-link" data-inspect-cargo>查看当前航路</button>' : ''));
    panel.querySelector('[data-inspect-cargo]')?.addEventListener('click',() => {
      const route=world === sandbox.world && world.transit?.journeys?.find(row => row.id===cargo.id && row.status==='blocked');
      if (!route || !canAccess(world,route.position.x,route.position.y)) return;
      const {x,y}=route.position;
      if (sandbox.render3d?.active) sandbox.render3d.focusMortal(x,y,{duration:.6});
      else sandbox.camera?.focusOn(x,y,{zoom:Math.max(sandbox.camera.zoom,6),duration:.6});
      sandbox.inspectPlaneAt?.('mortal',x,y);
    });
  }
  if (['leyline','settlement','settlement-ruin','house'].includes(picked?.kind) && planeId === 'mortal') {
    const local=document.createElement('button');local.type='button';local.className='inspect-link';
    local.textContent='查看近旁人物';
    const links=document.createElement('div');
    local.addEventListener('click',() => {
      if (sandbox.world !== world || !local.isConnected) return;
      const people=nearbyPeople(world,picked,Math.max(5,Math.min(14,picked.subject.radius || 8)));
      links.replaceChildren();
      if (!people.length) links.textContent='近旁暂未见可回访的人物。';
      for (const {ref,name} of people) {
        const button=document.createElement('button');button.type='button';button.className='inspect-link';button.textContent=name;
        button.addEventListener('click',()=>{if(sandbox.world===world && button.isConnected)navigateStoryRef(sandbox,ref);});
        links.append(button);
      }
    });
    panel.append(local,links);
  }
  panel.classList.add('on');
  if (card?.settlementId != null) sandbox.observeEcho?.appendCardActions(panel, card.settlementId);
  if (card?.settlementId != null) sandbox.journal?.appendSettlementActions(panel, card.settlementId, planeId);
  if (picked?.subject?.id && ['artifact','site','settlement','settlement-ruin'].includes(picked.kind))
    appendObjectStoryReader(sandbox,panel,{kind:picked.kind,plane:planeId,id:picked.subject.id});
  panel.scrollTop = scrollTop;
  for (const button of panel.querySelectorAll('[data-inspect-faction]')) button.addEventListener('click', () => {
    sandbox.inspectSect(Number(button.dataset.inspectFaction));
  });
  for (const button of panel.querySelectorAll('[data-inspect-related]')) button.addEventListener('click', () => {
    if (button.isConnected && world === (planeId === 'mortal' ? sandbox.world : sandbox.world?.[planeId])) {
      if (picked?.kind === 'artifact' && picked.holder) {
        const original = resolvePlaneSubject(world,planeId,ref);
        if (original?.holder !== picked.holder) {
          sandbox.notify?.('原物去向已有变化，已更新检视。');
          sandbox.inspectPlaneSubject?.(planeId,ref,{refresh:true});
          return;
        }
      }
      navigateStoryRef(sandbox, card.links[Number(button.dataset.inspectRelated)].ref);
    }
  });
  for (const button of panel.querySelectorAll('[data-inspect-ruin]')) button.addEventListener('click', () => {
    const ruin = sandbox.world.settlementRuins?.find(item => String(item.id) === button.dataset.inspectRuin);
    if (ruin) sandbox.inspectPlaneSubject('mortal', { kind: 'site', siteId: settlementRuinMarkerId(ruin.id) });
  });
  panel.querySelector('#inkInspectClose').addEventListener('click', () => {
    if (!sandbox.observationNavigation?.back()) panel.classList.remove('on');
  });
  return picked;
}
