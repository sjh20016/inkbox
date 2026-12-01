import { canAccess } from '../../core/mapAccess.js';
import { placeHeavenLaw, endHeavenLaw, heavenLawFactorAt, heavenLawOwnFactor } from '../../sim/heavenLaws.js';
import { createWorldNews } from '../worldNews.js';
import { navigateStoryRef, nearbyPeople } from '../storyNavigation.js';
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
  if (ref?.type === 'deceased') {
    const key = 'mortal:' + ref.id;
    const resolved = sandbox.g1?.resolve(key);
    if (resolved?.status === 'dead' && resolved.entity.died === ref.day) sandbox.g1.open(key);
    else sandbox.notify?.('这位逝者的身份已失考。');
    return;
  }
  if (ref?.type === 'person' || ref?.kind === 'person') {
    if (ref.kind === 'person') {
      const key = ref.plane+':'+ref.id, person=sandbox.g1?.resolve(key);
      if (person?.status === 'dead' && person.entity.incarnation === ref.incarnation
        && personIdentitySince(person.entity) === (ref.identitySince ?? null)) sandbox.g1.open(key);
      else navigateStoryRef(sandbox,ref);
    }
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
  if (!ref || !['site', 'settlement', 'leyline'].includes(ref.type)) {
    if (Number.isFinite(pos?.x) && Number.isFinite(pos?.y)) sandbox.inspectPlaneAt?.(plane,pos.x,pos.y);
    return;
  }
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
  journal.querySelector('summary')?.after(entries);
  const lastReceipt = doc.createElement('div');
  lastReceipt.className = 'v02-law-receipt';
  lastReceipt.hidden = true;
  const receiptText = doc.createElement('span');
  receiptText.setAttribute('role','status');
  const revisit = doc.createElement('button');
  revisit.type='button';
  revisit.textContent='回访手札';
  revisit.addEventListener('click', () => {
    if (knownWorld === sandbox.world) openLaw(Number(revisit.dataset.lawReceipt));
  });
  lastReceipt.append(receiptText,revisit);
  bar.append(lastReceipt);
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
    defer: () => sandbox.observationNavigation?.keepsSource('yi'),
    onInspect: row => row.ref?.type === 'law' ? openLaw(row.ref.id) : inspectNews(sandbox, row, locate),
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
  const nearby = new Map();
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
    sandbox.observationNavigation?.syncWorld();
    journalSignature = ''; anchor = null; plottedPerson = null; kinSignature = '';
    lastJournal = lastBonds = -Infinity;
    entries.hidden = true; entries.replaceChildren();
    nearby.clear();
    lastReceipt.hidden = true;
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
      locate(entity); sandbox.g1.close(); sandbox.observationNavigation?.revealMap(); setMode('bonds');
    });
    (panel.querySelector('[data-character-secondary]') || panel).append(button);
  }
  function report(result) {
    if (!result?.ok) {
      sandbox.notify?.(refusal[result?.reason] || '这道天宪暂未改动世界。', 3200);
      return false;
    }
    const law = result.law;
    sandbox.qol?.markDirty('intervention');
    if (law.status === 'active') {
      receiptText.textContent = `${LAW_NAMES[law.type]} · 半径 ${law.radius} 格 · ${when(law.endDay)}届期 · 中心 ×${heavenLawFactorAt(sandbox.world,law.x,law.y).toFixed(2)}`;
      revisit.dataset.lawReceipt = String(law.id);
      lastReceipt.hidden = false;
    } else {
      lastReceipt.hidden = true;
      sandbox.notify?.(`${LAW_NAMES[law.type]}已解除 · 回访记录留于手札`,4600);
    }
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
    const signatures = laws.map(law => [law.id, law.status, law.observations, heavenLawFactorAt(w, law.x, law.y),opened.has(law.id)]);
    const signature = JSON.stringify(signatures);
    if (signature === journalSignature || (!force && (entries.contains(doc.activeElement) ||
      sandbox.observationNavigation?.keepsSource('journal')))) return;
    journalSignature = signature;
    const rail = entries.closest('.rail'), scroll = rail?.scrollTop;
    nearby.clear();
    const groups = [['进行中',laws.filter(law => law.status==='active' && law.observations.length===1)],
      ['已有后续',laws.filter(law => law.status==='active' && law.observations.length>1)],
      ['结束',laws.filter(law => law.status!=='active')]];
    const renderLaw = law => {
      const modifier = heavenLawFactorAt(w, law.x, law.y);
      const here = w.qi?.[w.idx(law.x, law.y)];
      const summary = law.observations.map(o => `<li><strong>${observations[o.label]}</strong> · ${when(o.day)}<br>生灵 ${o.people} · 修为合计 ${o.expTotal.toFixed(1)} · 相关宗门 ${o.sectCount} · 灵石库存 ${o.spiritStoneTotal.toFixed(1)}</li>`).join('');
      const reading = law.observations.at(-1), previous = law.observations.at(-2);
      const difference = previous ? `上次生灵 ${previous.people}，本次 ${reading.people}。` : '';
      const inhabitants=opened.has(law.id) ? nearbyPeople(w,law,law.radius) : [];
      nearby.set(law.id,inhabitants.map(row => row.ref));
      return `<details data-law-id="${law.id}" ${opened.has(law.id) ? 'open' : ''}><summary>${LAW_NAMES[law.type]} · ${levels[law.level - 1]} · ${lawStatus[law.status]}</summary>
        <p>落笔（${law.x}, ${law.y}）· 半径 ${law.radius} 格 · ${when(law.startedDay)}施行 · ${when(law.endedDay ?? law.endDay)}${law.endedDay == null ? '届期' : '结束'}。</p>
        <p>本宪直接调整修炼与灵脉收入 ×${heavenLawOwnFactor(law).toFixed(2)}。中心当前有效修炼与收入 ×${modifier.toFixed(2)} · 地气 ${Number.isFinite(here) ? Math.round(here * 100) + '%' : '失考'}。</p>
        <ul aria-label="区域实际观察">${summary}</ul><p>${difference}各期为同期观测。</p>
        <details class="v02-law-method"><summary>读数口径</summary><p>生灵为范围内存活实体。修为汇总这些实体的修为。灵石为拥有区内灵脉的相关宗门库存。</p></details>
        <button type="button" data-law-locate="${law.id}">回到施法处</button>
        ${inhabitants.length ? '<p>此地现见</p>'+inhabitants.map(({name},i) => `<button type="button" data-law-person="${law.id}:${i}">${esc(name || '无名者')}</button>`).join(' ') : opened.has(law.id) ? '<p>此刻暂未见可回访的人物。</p>' : ''}
        ${law.status === 'active' ? `<button type="button" data-law-end="${law.id}">解除此宪</button>` : ''}</details>`;
    };
    entries.innerHTML = groups.filter(([,values])=>values.length).map(([name,values]) =>
      '<section><h4>'+name+'</h4>'+values.slice().reverse().map(renderLaw).join('')+'</section>').join('');
    if (rail && scroll != null) rail.scrollTop = scroll;
  }
  function openLaw(id) {
    if (!sandbox.world.heavenLaws?.entries.some(law => law.id === id)) {
      sandbox.notify?.('原天宪详录已失考。',2400);
      return;
    }
    lastReceipt.hidden=true;
    const go = () => {
      journal.open = true;
      writeJournal(true);
      let row = entries.querySelector(`[data-law-id="${id}"]`);
      if (row && !row.open) { row.open = true; writeJournal(true); }
      row = entries.querySelector(`[data-law-id="${id}"]`);
      row?.scrollIntoView({block:'nearest'});
      row?.querySelector('summary')?.focus({preventScroll:true});
    };
    const navigation = sandbox.observationNavigation;
    if (navigation) navigation.follow(() => navigation.openJournal(go));
    else go();
  }
  entries.addEventListener('toggle', event => {
    if (event.target.dataset.lawId && event.target.isConnected) writeJournal(true);
  },true);
  entries.addEventListener('click', event => {
    const button = event.target.closest('[data-law-locate],[data-law-end],[data-law-person]');
    if (!button || knownWorld !== sandbox.world || sandbox.committedAuthorityAvailable?.() === false) return;
    if (button.dataset.lawPerson) {
      const [id,index] = button.dataset.lawPerson.split(':').map(Number);
      const ref = nearby.get(id)?.[index];
      if (ref) navigateStoryRef(sandbox,ref);
      return;
    }
    const id = Number(button.dataset.lawLocate ?? button.dataset.lawEnd);
    const law = sandbox.world.heavenLaws?.entries.find(item => item.id === id);
    if (button.dataset.lawLocate) {
      if (locate(law)) {
        setMode('qi');
        const nearbyLine = sandbox.world.leylines?.find(line => line.x === law.x && line.y === law.y);
        if (nearbyLine) sandbox.inspectPlaneSubject('mortal',{kind:'leyline',leylineId:nearbyLine.id});
        else sandbox.inspectAt?.(law.x,law.y);
      }
      else sandbox.notify?.('此处暂不能回访。', 2400);
      return;
    }
    const bridge = sandbox.commandBridge;
    const receipt = bridge.dispatch(bridge.create('heaven-law-end', { lawId: id }), () => endHeavenLaw(sandbox.world, id));
    sandbox.lastCommandReceipt = receipt;
    report(receipt.ok ? receipt.value : receipt);
    writeJournal(true); news.update();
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
