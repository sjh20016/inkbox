import { planeLabel } from './realmView.js';
import { planeSubjectInspectRows, resolvePlaneSubject } from './realmInspector.js';
import { appendObjectStoryReader, navigateStoryRef } from './storyNavigation.js';
import { settlementRuinMarkerId } from '../world/settlementIdentity.js';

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
    sandbox.inspectPlaneSubject(inspection.planeId, ref);
  }
}

export function inspectPlaneSubjectPanel(sandbox, planeId, ref) {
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
  const settlement = ['settlement', 'settlement-ruin', 'house'].includes(picked?.kind);
  const live = settlement || ['leyline', 'site', 'rift', 'faction'].includes(picked?.kind);
  sandbox.liveInspection = live ? { world, planeId, ref: { ...ref } } : null;
  panel.classList.toggle('settlement-card', settlement);
  const signature = live ? JSON.stringify([planeId, ref, card, settlement ? sandbox.observeEcho?.focusId() : null]) : null;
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
      navigateStoryRef(sandbox, card.links[Number(button.dataset.inspectRelated)].ref);
    }
  });
  for (const button of panel.querySelectorAll('[data-inspect-ruin]')) button.addEventListener('click', () => {
    const ruin = sandbox.world.settlementRuins?.find(item => String(item.id) === button.dataset.inspectRuin);
    if (ruin) sandbox.inspectPlaneSubject('mortal', { kind: 'site', siteId: settlementRuinMarkerId(ruin.id) });
  });
  panel.querySelector('#inkInspectClose').addEventListener('click', () => panel.classList.remove('on'));
  return picked;
}
