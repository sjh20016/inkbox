import { canAccess } from '../../core/mapAccess.js';
import { placeHeavenLaw, endHeavenLaw, heavenLawFactorAt } from '../../sim/heavenLaws.js';
import { createWorldNews } from '../worldNews.js';
import { navigateStoryRef } from '../storyNavigation.js';
import { settlementRuinMarkerId } from '../../world/settlementIdentity.js';
import { personIdentitySince, personRef } from '../../wanxiang/storyFacts.js';
import { EYE_MODES, readEyeStrands } from './eyeFacts.js';
import { createEyeLayer } from './eyeLayer.js';

export const LAW_NAMES = Object.freeze({ tide: '灵潮复苏', wane: '灵机衰世' });
const levels = ['微', '中', '盛'];
const lawStatus = { active: '生效中', expired: '已届期', ended: '已解除' };
const observations = { start: '施行时', '10y': '十年回访', '30y': '三十年回访', ended: '届期回访', lifted: '解除时' };
const refusal = {
  'wrong-plane': '请返回凡界施行天宪。',
  'invalid-law': '此处或法则参数无效。',
  'locked-region': '法则范围越过已开放山河，请缩小范围或另择落点。',
  'duplicate-law': '此处已有同类同范围天宪。',
  'active-limit': '已有八条天宪生效，可待其届期或先解除一条。',
  'not-active': '此天宪已结束或失考。',
};
const when = day => `世界日 ${Math.floor(day)}`;
const esc = value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function inspectNews(sandbox, row, locate) {
  const ref = row.ref;
  if (row.watchKey) { sandbox.openWatchRow?.(row.watchKey); return; }
  if (ref?.type === 'person' || ref?.kind === 'person') {
    if (ref.kind === 'person') navigateStoryRef(sandbox, ref);
    else if (ref.key) sandbox.g1?.open(ref.key, { focus: true });
    return;
  }
  const place = row.place, pos = ref || (place && typeof place === 'object' ? place : null);
  const plane = pos?.plane || row.plane || 'mortal';
  if (plane !== 'mortal') {
    if (sandbox.render3d?.active && Number.isFinite(pos?.x) && Number.isFinite(pos?.y) && canAccess(sandbox.world, pos.x, pos.y)) {
      sandbox.render3d.setDisplayPlane(plane);
      sandbox.render3d.renderer.focusOn(pos.x, pos.y, { duration: .6 }, plane);
    } else sandbox.notify?.('请进入对应界域，查阅可定位的旧闻。', 2600);
    return;
  }
  if (plane === 'mortal' && !locate(pos) && !['site', 'settlement', 'leyline'].includes(ref?.type)) {
    sandbox.notify?.('此事的原位置已失考。', 2600); return;
  }
  if (!ref || !['site', 'settlement', 'leyline'].includes(ref.type)) return;
  const w = sandbox.world;
  const pick = ref.type === 'site' ? { kind: 'site', siteId: ref.id }
    : ref.type === 'leyline' ? { kind: 'leyline', leylineId: ref.id }
      : w.villageById?.(ref.id) ? { kind: 'settlement', settlementId: ref.id }
        : { kind: 'site', siteId: settlementRuinMarkerId(ref.id) };
  if (!sandbox.inspectPlaneSubject?.(plane, pick)) sandbox.notify?.('原对象已失考，保留其旧闻。', 2600);
}

export function createHeavenControls(sandbox, { app, stage, shelf, journal, doc = document }) {
  const bar = doc.createElement('div'); bar.id = 'inkHeavenEye'; bar.className = 'v02-eye-controls';
  bar.innerHTML = '<label for="inkEyeMode">天眼</label><select id="inkEyeMode" aria-label="天眼图层">'
    + Object.entries(EYE_MODES).map(([id, mode]) => `<option value="${id}">${mode.name}</option>`).join('')
    + '</select><small id="inkEyeLegend" hidden></small><details id="inkEyeBonds" hidden><summary>因缘</summary><div></div></details>';
  app.append(bar);
  const modeSelect = bar.querySelector('select'), legend = bar.querySelector('small');
  const kin = bar.querySelector('details'), kinList = kin.querySelector('div');
  const options = doc.createElement('div'); options.id = 'inkHeavenLawOptions'; options.className = 'v02-law-options'; options.hidden = true;
  options.innerHTML = `<label>天宪<select aria-label="法则" data-law-field="type">${Object.entries(LAW_NAMES).map(([id, name]) => `<option value="${id}">${name}</option>`).join('')}</select></label>
    <label>半径<select aria-label="作用半径" data-law-field="radius"><option value="8">8 格</option><option value="14">14 格</option><option value="22">22 格</option></select></label>
    <label>强度<select aria-label="法则强度" data-law-field="level"><option value="1">微</option><option value="2" selected>中</option><option value="3">盛</option></select></label>
    <label>持续<select aria-label="持续年限" data-law-field="durationYears"><option value="10">10 年</option><option value="30" selected>30 年</option><option value="60">60 年</option><option value="100">100 年</option></select></label>
    <small>单击凡界落笔。临时修炼与灵石条件将在届期后解除。</small>`;
  const entries = doc.createElement('section'); entries.id = 'inkLawJournal'; entries.className = 'v02-law-journal'; entries.hidden = true;
  journal.append(entries);
  const eye = createEyeLayer(sandbox, stage, doc);
  function locate(place) {
    const world = sandbox.world, x = place?.x, y = place?.y;
    if (!world || !canAccess(world, x, y)) return false;
    if (sandbox.render3d?.active) sandbox.render3d.focusMortal?.(x, y, { duration: .6 });
    else sandbox.camera?.focusOn(x, y, { duration: .6, zoom: Math.max(sandbox.camera.zoom, 5) });
    sandbox.environmentObservation?.select({ plane: 'mortal', x, y });
    return true;
  }
  const news = createWorldNews(sandbox, doc, {
    onInspect: row => inspectNews(sandbox, row, locate),
    onWatch: row => {
      if (row.watchKey) { sandbox.openWatchRow?.(row.watchKey); return; }
      if (!row.watchRef) return;
      const result = navigateStoryRef(sandbox, row.watchRef), vm = sandbox.g1?.current();
      if (result?.ok && vm?.identity?.status === 'alive' && vm.identity.plane === 'mortal' && !vm.watched)
        sandbox.g1.dispatch({ type: 'watch', targetKey: vm.identity.key });
    },
  });
  shelf.prepend(news.element);
  let mode = 'scenery', knownWorld = sandbox.world, journalSignature = '', lastJournal = -Infinity;
  let anchor = null, plottedPerson = null, kinSignature = '', lastBonds = -Infinity;
  function setMode(value) {
    if (!Object.hasOwn(EYE_MODES, value)) value = 'scenery';
    mode = value; modeSelect.value = value;
    const pane = sandbox.render3d?.active ? sandbox.render3d.renderer.activePlane : 'mortal';
    const help = pane !== 'mortal' ? '此图层适用于凡界。' : value === 'bonds' && plottedPerson == null
      ? anchor ? '原人物已离开此界或身份失考。' : '从凡界人物卡打开因缘法眼。' : EYE_MODES[value].legend;
    if (legend.textContent !== help) legend.textContent = help;
    legend.hidden = value === 'scenery';
    kin.hidden = value !== 'bonds' || plottedPerson == null || pane !== 'mortal';
  }
  function syncWorld() {
    if (knownWorld === sandbox.world) return;
    knownWorld = sandbox.world;
    journalSignature = ''; anchor = null; plottedPerson = null; kinSignature = '';
    lastJournal = lastBonds = -Infinity;
    entries.hidden = true; entries.replaceChildren();
    kin.open = false; kinList.replaceChildren();
    setMode('scenery'); news.reset();
  }
  modeSelect.addEventListener('change', () => {
    const chosen = modeSelect.value;
    syncWorld(); setMode(chosen);
  });
  function commandOptions() {
    const value = key => options.querySelector(`[data-law-field="${key}"]`).value;
    return { type: value('type'), radius: Number(value('radius')), level: Number(value('level')), durationYears: Number(value('durationYears')) };
  }
  function sync(sheet) {
    if (sheet && options.parentNode !== sheet) sheet.append(options);
    options.hidden = sandbox.toolId !== 'heaven-law';
  }
  function refreshBonds(force = false) {
    const now = performance.now();
    if (mode !== 'bonds' && !force) return;
    if (!force && now - lastBonds < 800) return;
    lastBonds = now;
    const w = sandbox.world;
    const p = anchor && sandbox.g1?.resolve(anchor.key);
    plottedPerson = p?.ok && p.status === 'alive' && (p.currentPlane ?? p.plane) === 'mortal'
      && (p.entity.incarnation ?? 1) === anchor.incarnation && personIdentitySince(p.entity) === anchor.identitySince
      ? p.entity.id : null;
    if (!kin.open || plottedPerson == null) return;
    const bonds = readEyeStrands(w, plottedPerson);
    const known = (bonds.links || []).map(row => [row.to.id, row.to.name, row.label]);
    const former = (bonds.pastLife || []).slice(0, 8).map(row => [row.id, row.other?.name, row.status]);
    const sig = JSON.stringify([known, bonds.missing, former]);
    if (kinSignature === sig || kinList.contains(doc.activeElement)) return;
    kinSignature = sig;
    const personButton = (id, name) => `<button type="button" data-eye-person="${id}">${esc(name)}</button>`;
    kinList.innerHTML = known.map(([id, name, label]) => `<div>${esc(label)} · ${personButton(id, name)}</div>`).join('')
      + former.map(([id, name, status]) => `<div>前世故人 · ${status === 'met' ? '已重逢' : status === 'lost' ? '失考' : '尚未重逢'}${name ? ' · ' + personButton(id, name) : ''}</div>`).join('')
      + (bonds.missing.length ? `<div>${bonds.missing.length} 段因缘去向待考。</div>` : '')
      || '<div>此人暂无可见因缘。</div>';
  }
  kin.addEventListener('toggle', () => refreshBonds(true));
  kinList.addEventListener('click', event => {
    const item = event.target.closest('[data-eye-person]');
    if (!item || knownWorld !== sandbox.world) return;
    const id = Number(item.dataset.eyePerson), bonds = readEyeStrands(sandbox.world, plottedPerson);
    if (!bonds.links.some(row => row.to.id === id) && !bonds.pastLife?.some(row => row.id === id && row.other)) {
      sandbox.notify?.('此人去向已不可考。'); return;
    }
    const entity = sandbox.world.entities.find(row => row.id === id);
    if (entity) navigateStoryRef(sandbox, personRef('mortal', entity));
  });
  function appendPersonLink(panel, identity) {
    const previous = panel.querySelector('[data-eye-anchor]');
    const eligible = identity.status === 'alive' && identity.currentPlane === 'mortal';
    if (!eligible) { previous?.remove(); return; }
    const key = `${identity.key}:${identity.incarnation}:${identity.identitySince}`;
    if (previous?.dataset.eyeAnchor === key) return;
    previous?.remove();
    const button = doc.createElement('button'); button.type = 'button'; button.className = 'g1-character__tool v02-eye-anchor';
    button.dataset.eyeAnchor = key; button.textContent = '因缘'; button.title = '在图中观因缘';
    const world = sandbox.world;
    button.addEventListener('click', () => {
      if (sandbox.world !== world || !button.isConnected) return;
      const entity = sandbox.world.entities.find(row => row.id === identity.id && row.hp > 0);
      if (!entity || (identity.incarnation ?? 1) !== (entity.incarnation ?? 1) || identity.identitySince !== personIdentitySince(entity)) return;
      syncWorld();
      anchor = { key: identity.key, incarnation: identity.incarnation ?? 1, identitySince: identity.identitySince };
      plottedPerson = identity.id; kinSignature = '';
      locate(entity); sandbox.g1.close(); setMode('bonds');
    });
    (panel.querySelector('[data-g1-action="focus"]')?.parentElement || panel).append(button);
  }
  function report(result) {
    if (!result?.ok) {
      sandbox.notify?.(refusal[result?.reason] || '这道天宪暂未改动世界。', 3200);
      return false;
    }
    const law = result.law;
    sandbox.qol?.markDirty('intervention');
    sandbox.notify?.(law.status === 'active'
      ? `${LAW_NAMES[law.type]}已施行 · 半径 ${law.radius} 格 · ${when(law.endDay)}届期 · 可在手札回访`
      : `${LAW_NAMES[law.type]}已解除 · 回访记录留于手札`, 4600);
    return true;
  }
  function placeAt(x, y) {
    if (!sandbox.commandBridge?.executing) return false;
    syncWorld();
    const result = placeHeavenLaw(sandbox.world, { ...commandOptions(), x, y });
    if (report(result)) {
      setMode('qi');
      return result;
    }
    return false;
  }
  function writeJournal(force = false) {
    const now = performance.now(), w = sandbox.world;
    if (!w || !journal.open || (!force && now - lastJournal < 850)) return;
    lastJournal = now;
    const laws = w.heavenLaws?.entries || [];
    entries.hidden = !laws.length;
    const opened = new Set([...entries.querySelectorAll('details[open]')].map(node => Number(node.dataset.lawId)));
    const signatures = laws.map(law => [law.id, law.status, law.observations.length, heavenLawFactorAt(w, law.x, law.y)]);
    const signature = JSON.stringify(signatures);
    if (signature === journalSignature || (!force && entries.contains(doc.activeElement))) return;
    journalSignature = signature;
    const rail = entries.closest('.rail'), scroll = rail?.scrollTop;
    entries.innerHTML = laws.length ? '<h4>天宪回访</h4>' + laws.slice().reverse().map(law => {
      const modifier = heavenLawFactorAt(w, law.x, law.y);
      const here = w.qi?.[w.idx(law.x, law.y)];
      const summary = law.observations.map(o => `<li>${observations[o.label]} · ${when(o.day)} · 生灵 ${o.people} · 修为合计 ${o.expTotal.toFixed(1)} · 相关宗门 ${o.sectCount} · 灵石库存 ${o.spiritStoneTotal.toFixed(1)}</li>`).join('');
      return `<details data-law-id="${law.id}" ${opened.has(law.id) ? 'open' : ''}><summary>${LAW_NAMES[law.type]} · ${levels[law.level - 1]} · ${lawStatus[law.status]}</summary>
        <p>直接条件（${law.x}, ${law.y}）· 半径 ${law.radius} 格 · ${when(law.startedDay)}施行 · ${when(law.endedDay ?? law.endDay)}${law.endedDay == null ? '届期' : '结束'}。</p>
        <p>当前此格地气 ${Number.isFinite(here) ? Math.round(here * 100) + '%' : '失考'} · 有效修炼与灵脉收入系数 ×${modifier.toFixed(2)}。</p>
        <ul aria-label="区域实际观察">${summary}</ul><p>上列为当时的区域观察，供回访对照。</p>
        <button type="button" data-law-locate="${law.id}">回到施法处</button>
        ${law.status === 'active' ? `<button type="button" data-law-end="${law.id}">解除此宪</button>` : ''}</details>`;
    }).join('') : '';
    if (rail && scroll != null) rail.scrollTop = scroll;
  }
  entries.addEventListener('click', event => {
    const button = event.target.closest('[data-law-locate],[data-law-end]');
    if (!button || knownWorld !== sandbox.world || sandbox.committedAuthorityAvailable?.() === false) return;
    const id = Number(button.dataset.lawLocate ?? button.dataset.lawEnd);
    const law = sandbox.world.heavenLaws?.entries.find(item => item.id === id);
    if (button.dataset.lawLocate) {
      if (locate(law)) setMode('qi');
      else sandbox.notify?.('此处暂不能回访。', 2400);
      return;
    }
    const bridge = sandbox.commandBridge;
    const receipt = bridge.dispatch(bridge.create('heaven-law-end', { lawId: id }), () => endHeavenLaw(sandbox.world, id));
    sandbox.lastCommandReceipt = receipt;
    report(receipt.ok ? receipt.value : receipt);
    writeJournal(true); news.update(true);
  });
  const onJournalToggle = () => writeJournal(true);
  journal.addEventListener('toggle', onJournalToggle);
  return {
    sync, commandOptions, placeAt, setMode, appendPersonLink, get mode() { return mode; },
    frame(now) { syncWorld(); eye.frame(now, mode, plottedPerson); },
    update() {
      if (sandbox.committedAuthorityAvailable?.() === false) return;
      syncWorld(); refreshBonds(); setMode(mode); writeJournal(); news.update();
    },
    dispose() { news.dispose(); eye.dispose(); bar.remove(); options.remove(); entries.remove(); journal.removeEventListener('toggle', onJournalToggle); },
  };
}
