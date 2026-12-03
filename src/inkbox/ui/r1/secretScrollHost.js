import { OPUS_SYMBOLS } from './secretScrollSymbols.js';
import { blockingInputLayer } from '../inputLayers.js';
import { enterRender3D } from '../../render3d/entry.js';
import { powerCategory, TOOL_BY_ID } from '../tools.js';
import { createHeavenControls } from '../v02/heavenControls.js';
import { findFirstObservation, readObservationRealmStats } from '../v03Observation.js';
import { navigateStoryRef } from '../storyNavigation.js';

// Opus 玄门秘卷 presentation. Existing controls, handlers and G1 cards remain
// the owners of game actions; this module arranges and decorates their DOM.
const mounted = new WeakMap();
const glyphs = { terrain: 'shan', water: 'shui', nature: 'sheng', disaster: 'zai', life: 'sheng', dao: 'xian', view: 'guan' };
const frames = { terrain: 'sq', water: 'broken', nature: 'sq', disaster: 'broken', life: 'round', dao: 'tall', view: 'round' };
const crown = '<svg class="r1-crown" viewBox="0 0 34 12" aria-hidden="true"><path d="M3 10 Q6 2 9 10 M14 10 Q17 1 20 10 M25 10 Q28 2 31 10 M1 11 H33"/></svg>';
const ring = '<svg class="r1-ring" viewBox="0 0 52 46" aria-hidden="true"><path d="M40 6 C22 -2 2 8 4 26 C6 42 34 46 46 32 C52 24 48 12 36 8"/></svg>';

function seal(glyph, frame = 'sq') {
  return `<svg class="r1-seal-icon" viewBox="0 0 48 48" aria-hidden="true"><use class="r1-fr" href="#r1-f-${frame}"/><use class="r1-gu" href="#r1-g-${glyph}"/></svg>`;
}
function foot(index) {
  // Fixed ornamental strokes, unrelated to world or simulation randomness.
  const x = 8 + index % 4 * 3;
  return `<svg class="r1-sigil" viewBox="0 0 30 54" aria-hidden="true"><path d="M15 2V9H${x}V17H23V24H7V32H${30-x}V40H15V46Q15 51 21 49"/><circle cx="${x}" cy="17" r="1.8"/><circle cx="15" cy="40" r="1.8"/></svg>`;
}

export function bindSecretScrollUi(sandbox, doc = document, win = window) {
  if (!sandbox || mounted.has(doc)) return mounted.get(doc) || (() => {});
  const $ = id => doc.getElementById(id);
  const body = doc.body, app = doc.querySelector('.app'), left = $('inkToolsRail'), right = $('inkExperienceRail');
  if (!app || !left || !right) return () => {};
  const listeners = [], observers = [], generated = [], moves = [], decorations = [];
  let disposed = false, activeGroup = 'terrain', activeVolume = 'yi', bookOpen = false, enteringThree = false;
  const listen = (el, event, fn, options) => {
    if (!el) return;
    el.addEventListener(event, fn, options); listeners.push(() => el.removeEventListener(event, fn, options));
  };
  const observe = (el, fn, options) => {
    if (!el) return;
    const observer = new win.MutationObserver(fn); observer.observe(el, options); observers.push(observer);
  };
  const el = (tag, className, text) => {
    const node = doc.createElement(tag); if (className) node.className = className;
    if (text != null) node.textContent = text; return node;
  };
  const add = (parent, node) => { parent.append(node); generated.push(node); return node; };
  const move = (node, parent) => {
    if (!node || !parent) return;
    moves.push({ node, parent: node.parentNode, next: node.nextSibling }); parent.append(node);
  };
  const button = (label, className, fn) => {
    const node = el('button', className, label); node.type = 'button'; listen(node, 'click', fn); return node;
  };
  const sprite = add(body, el('div', 'r1-symbols')); sprite.innerHTML = OPUS_SYMBOLS;
  body.classList.add('r1-scroll-ui'); body.dataset.r1Arts = 'closed';

  const brand = doc.querySelector('.brand'), brandName = brand?.querySelector('h1'), brandSeal = brand?.querySelector('.seal');
  if (brandName) { const text = brandName.textContent; decorations.push(() => { brandName.textContent = text; }); brandName.textContent = '坐天观井'; }
  if (brandSeal) { const nodes = [...brandSeal.childNodes]; decorations.push(() => brandSeal.replaceChildren(...nodes)); brandSeal.innerHTML = seal('jing'); }

  function openArts(group = activeGroup) {
    activeGroup = group; body.dataset.r1Arts = 'open';
    const label = $('inkGroups')?.querySelector(`[data-group="${group}"] .r1-seal-label`)?.textContent || '天道术式';
    canvasTitle.textContent = label; nativeTitle.textContent = label;
    sandbox.render3d?.clearCameraKeys?.(); sync();
  }
  function closeArts() {
    body.dataset.r1Arts = 'closed';
    if (sandbox.render3d?.active) sandbox.render3d.canvas?.focus({ preventScroll: true });
  }
  function head(title) {
    const header = el('header', 'r1-arts-head'), heading = el('h2', '', title);
    header.append(heading, button('收', 'r1-jue r1-arts-close', closeArts)); return { header, heading };
  }
  const canvasArts = add(left, el('section', 'r1-arts-sheet')); canvasArts.id = 'r1CanvasArts'; canvasArts.setAttribute('aria-label', '神力符匣');
  const ch = head('山形'); canvasArts.append(ch.header); const canvasTitle = ch.heading;
  const daoOptions = $('inkOpportunityOptions');
  move($('inkTools'), canvasArts); move($('inkWanlingQuick'), canvasArts); move(daoOptions, canvasArts);
  const footerClusters = [...doc.querySelectorAll('.bottom > .cluster')];
  move(footerClusters[1], canvasArts); move($('inkToolHint'), canvasArts); move($('inkToolState'), canvasArts);
  let nativeTitle = el('h2', '', '山形');
  const threeRack = add(app, el('nav', 'r1-three-rack')); threeRack.id = 'r1ThreeRack'; threeRack.setAttribute('aria-label', '天道印令');

  function decorateGroups() {
    for (const b of $('inkGroups').querySelectorAll('[data-group]')) {
      if (b.dataset.r1Decorated) continue;
      const label = b.textContent, nodes = [...b.childNodes]; decorations.push(() => { b.replaceChildren(...nodes); delete b.dataset.r1Decorated; });
      b.dataset.r1Decorated = 'true'; b.setAttribute('aria-label', label);
      const stone = el('span', 'r1-stone'); stone.innerHTML = seal(glyphs[b.dataset.group] || 'jing', frames[b.dataset.group]);
      b.replaceChildren(stone, el('span', 'r1-seal-label', label));
      const proxy = button('', 'group', () => openArts(b.dataset.group));
      proxy.dataset.r1Group = b.dataset.group; proxy.setAttribute('aria-label', label);
      proxy.innerHTML = stone.outerHTML; proxy.append(el('span', 'r1-seal-label', label)); threeRack.append(proxy);
    }
  }
  function decorateTools() {
    for (const [i, b] of [...$('inkTools').querySelectorAll('[data-tool]')].entries()) {
      if (b.dataset.r1Decorated) continue;
      const nodes = [...b.childNodes], name = b.querySelector('.ink-tool-name')?.textContent || b.textContent;
      decorations.push(() => { b.replaceChildren(...nodes); delete b.dataset.r1Decorated; }); b.dataset.r1Decorated = 'true';
      const tool = TOOL_BY_ID[b.dataset.tool];
      b.setAttribute('aria-label', tool ? `${powerCategory(tool)} · ${b.title || name}` : b.title || name);
      b.replaceChildren();
      const symbols = el('span', 'r1-tool-symbols'); symbols.innerHTML = crown + ring;
      b.append(symbols, el('span', 'r1-tool-glyph', name.slice(0, 1)), el('span', 'ink-tool-name', name));
      const sigil = el('span', 'r1-tool-foot'); sigil.innerHTML = foot(i); b.append(sigil);
    }
  }
  decorateGroups(); decorateTools();
  observe($('inkTools'), decorateTools, { childList: true });
  listen($('inkGroups'), 'click', event => { const b = event.target.closest('[data-group]'); if (b) openArts(b.dataset.group); });

  // Original top-level controls remain the same DOM nodes with the same listeners.
  const system = add(app, el('div', 'r1-system')); system.id = 'r1System';
  const systemRow = el('div', 'r1-system-row'); system.append(systemRow);
  move($('inkBtnMenu'), systemRow); move($('inkBtnHelp'), systemRow);
  move($('inkStorageStatus')?.closest('details'), systemRow);
  const settings = add(app, el('section', 'r1-settings')); settings.id = 'r1Settings'; settings.hidden = true; settings.setAttribute('aria-label', '天地卷匣');
  const settingsHead = el('header', 'r1-arts-head'); settingsHead.append(el('h2', '', '天地卷匣'), button('合匣', 'r1-jue', () => showSettings(false))); settings.append(settingsHead);
  const settingsToggle = button('世设', 'r1-jue', () => showSettings(settings.hidden)); settingsToggle.setAttribute('aria-controls', settings.id); settingsToggle.setAttribute('aria-expanded', 'false'); systemRow.append(settingsToggle);
  function showSettings(open) {
    settings.hidden = !open; settingsToggle.setAttribute('aria-expanded', String(open));
    if (open) { sandbox.render3d?.clearCameraKeys?.(); settingsHead.querySelector('button').focus({ preventScroll: true }); }
    else if (sandbox.render3d?.active) sandbox.render3d.canvas?.focus({ preventScroll: true });
    else settingsToggle.focus({ preventScroll: true });
  }
  move(footerClusters[3], settings); move($('inkFpsPill'), settings); move($('inkCombatFx')?.closest('label'), settings); move($('inkSpeedPill'), settings);
  move(footerClusters[4], system); move($('inkWorldInfo'), system);
  const clock = footerClusters[0]; clock.id = 'r1Clock';
  const date = el('div', 'r1-date'); generated.push(date); const dial = el('span', 'r1-dial');
  dial.innerHTML = '<svg viewBox="-24 -24 48 48" aria-hidden="true"><circle r="20"/><path d="M0-20V-15M20 0H15M0 20V15M-20 0H-15M14-14L11-11M14 14L11 11M-14 14L-11 11M-14-14L-11-11"/><path class="r1-hand" d="M0 0L5-16"/><circle r="2"/></svg>';
  date.append(dial); move($('inkTimePill'), date); clock.insertBefore(date, $('inkSpeedBar'));
  const canvasView = add(app, el('nav', 'r1-canvas-view')); canvasView.id = 'r1CanvasView'; canvasView.setAttribute('aria-label', '舆图视图');
  move(footerClusters[2], canvasView);
  const canvasToggle = button('立体沙盘', 'r1-jue', async () => {
    if (enteringThree) return;
    enteringThree = true; canvasToggle.setAttribute('aria-busy', 'true'); sync();
    try { await enterRender3D(sandbox); }
    catch (error) { sandbox.notify('三维沙盘暂未载入，请稍后重试。'); console.warn('Render3D entry:', error); }
    finally { enteringThree = false; canvasToggle.removeAttribute('aria-busy'); sync(); }
  });
  canvasToggle.title = '进入立体沙盘，保留当前世界';
  canvasView.prepend(canvasToggle);

  const realmBar = add(app, el('nav', 'r1-realm-bar')); realmBar.setAttribute('aria-label', '三界视界');
  const realmButtons = [];
  for (const [plane, label, glyph] of [['mortal', '凡界', 'shan'], ['upper', '上界', 'xian'], ['nether', '幽冥', 'you']]) {
    const b = button('', 'r1-realm', async () => {
      try {
        if (!sandbox.render3d?.active) await enterRender3D(sandbox);
        if (!sandbox.render3d?.setDisplayPlane?.(plane)) sandbox.notify(`暂不能进入${label}`, 2400);
      } catch (error) {
        sandbox.notify(`暂不能进入${label}，请稍后重试。`, 2400);
        console.warn('Realm entry:', error);
      }
      sync();
    });
    b.title = `直接进入${label}整界；局部划窗请用视界符匣`;
    const icon = el('span'); icon.innerHTML = seal(glyph, 'round'); b.append(icon, el('span', '', label)); b.dataset.realmPlane = plane; realmBar.append(b); realmButtons.push(b);
  }

  let nativePanel = null;
  function mountNativePanel() {
    const panel = $('inkRender3DTools'); if (!panel || panel === nativePanel) return;
    nativePanel = panel; panel.classList.add('r1-native-panel');
    const original = [...panel.childNodes];
    const view = el('nav', 'r1-native-view'); view.setAttribute('aria-label', '沙盘视图');
    const sheet = el('section', 'r1-arts-sheet r1-native-arts'); sheet.id = 'r1NativeArts'; sheet.setAttribute('aria-label', '沙盘符匣');
    const h = head('山形'); nativeTitle = h.heading; sheet.append(h.header);
    const strips = el('div', 'r1-native-strips'); sheet.append(strips);
    for (const node of original) {
      const action = node.dataset?.action;
      if (['fit', 'scenic', 'focus', 'toggle'].includes(action)) view.append(node);
      else sheet.append(node);
    }
    panel.append(view, sheet);
    decorations.push(() => { panel.replaceChildren(...original); panel.classList.remove('r1-native-panel'); });
    const select = panel.querySelector('select[aria-label="沙盘工具"]');
    for (const [i, option] of [...select.options].entries()) {
      const b = button('', 'ink-tool', () => { select.value = option.value; select.dispatchEvent(new win.Event('change', { bubbles: true })); sync(); });
      b.dataset.nativeMode = option.value;
      b.dataset.nativeGroup = TOOL_BY_ID[option.value]?.group || (option.value.startsWith('view') ? 'view' : 'terrain');
      const tool = TOOL_BY_ID[option.value];
      b.title = tool ? `${powerCategory(tool)} · ${tool.hint}` : option.textContent;
      const symbols = el('span', 'r1-tool-symbols'); symbols.innerHTML = crown + ring;
      const sigil = el('span', 'r1-tool-foot'); sigil.innerHTML = foot(i);
      b.append(symbols, el('span', 'r1-tool-glyph', option.textContent[0]), el('span', 'ink-tool-name', option.textContent), sigil); strips.append(b);
    }
    listen(select, 'change', sync); sync();
  }


  const summary = add(right, el('details', 'r1-world-summary'));
  summary.id = 'r1WorldSummary';
  summary.append(el('summary', '', '界域统计'));
  const currentRealm = el('p', 'r1-realm-current');
  const realmTotals = el('p', 'r1-realm-totals');
  const statsNote = el('p', 'r1-realm-stats-note');
  summary.append(currentRealm, realmTotals, statsNote);
  const shelfHead = add(right, el('header', 'r1-shelf-head'));
  const shelfTitle = el('h2', '', '天下');
  const backButton = button('返回', 'r1-jue r1-observation-back', () => navigation.back());
  const foldButton = button('收卷', 'r1-jue r1-observation-fold', () => {
    if (narrow()) $('inkExperienceClose').click();
    else body.classList.toggle('r1-shelf-folded');
  });
  backButton.hidden = true;
  shelfHead.append(shelfTitle, backButton, foldButton);
  const narrow = () => win.matchMedia('(max-width:1080px)').matches;
  const volumes = new Map();
  const volumeNames = { yi:'天下', place:'此处', journal:'手札', gua:'记挂' };
  const tabs = add(app, el('nav', 'r1-volume-tabs'));
  tabs.id = 'r1VolumeTabs';
  tabs.setAttribute('role', 'tablist');
  tabs.setAttribute('aria-label', '观察书架');
  tabs.setAttribute('aria-orientation', 'vertical');
  const sectionTitles = [...right.children].filter(node => node.classList.contains('sec-title'));
  for (const [key,name] of Object.entries(volumeNames)) {
    const volume = add(right, el('section', 'r1-volume'));
    volume.id = 'r1Volume-' + key;
    volume.setAttribute('role', 'tabpanel');
    volumes.set(key, volume);
    const tab = button(name, 'r1-volume-tab', () => switchVolume(key));
    tab.id = 'r1VolumeTab-' + key;
    tab.dataset.volume = key;
    tab.setAttribute('role', 'tab');
    tab.setAttribute('aria-controls', volume.id);
    volume.setAttribute('aria-labelledby', tab.id);
    tabs.append(tab);
  }
  const news = volumes.get('yi'), place = volumes.get('place'), journal = volumes.get('journal'), watch = volumes.get('gua');
  const first = add(news, el('div', 'r1-first-observation'));
  const firstButton = button('找一处聚落或人物', 'r1-jue', () => {
    const fact = findFirstObservation(sandbox);
    if (!fact.available) {
      firstStatus.textContent = fact.reason;
      return;
    }
    firstStatus.textContent = '';
    const result = navigateStoryRef(sandbox, fact.ref);
    if (!result?.ok) firstStatus.textContent = result?.reason || '此处暂不可观察。';
  });
  firstButton.id = 'r1FirstObservation';
  const firstStatus = el('p', 'r1-first-status');
  firstStatus.setAttribute('role', 'status');
  const firstIntro = el('p', '', '你是俯瞰此界的天道。');
  first.append(firstIntro, firstButton, firstStatus);
  const disclosures = (parent,label) => {
    const detail = add(parent,el('details','r1-observation-disclosure'));
    detail.append(el('summary','',label));
    return detail;
  };
  const oldNews = disclosures(news,'查旧闻');
  const help = disclosures(news,'帮助');
  const directory = disclosures(place,'分类名录');
  const placeEvents = disclosures(place,'此处的灾迹与交战');
  const subject = el('div','r1-place-subject');
  const emptyPlace = el('p','r1-place-empty','在地图上选择人物、村镇、灵脉或遗物。');
  subject.append(emptyPlace);
  place.prepend(subject);
  for (const title of sectionTitles) {
    const content = title.nextElementSibling, name = title.dataset.secKey || title.textContent.replace(/[▾▸]/g, '').trim();
    let destination = oldNews;
    if (name === '世界') {
      destination = summary;
      const label = [...title.childNodes].find(node => node.nodeType === 3 && node.textContent.includes('世界'));
      if (label) {
        const original = label.textContent;
        label.textContent = original.replace('世界','凡界概况');
        decorations.push(() => { label.textContent = original; });
      }
    }
    else if (['门道','图例','操作'].includes(name)) destination = help;
    else if (['势力','仙道','三界'].includes(name)) destination = directory;
    else if (title.id === 'inkCombatTitle' || title.id === 'inkEnvironmentTitle') destination = placeEvents;
    else if (title.id === 'inkWatchTitle' || title.id === 'inkRecentTitle' || name === '值得关注') destination = watch;
    move(title,destination);
    if (content?.classList.contains('sec-body')) move(content,destination);
  }
  move($('inkWanling'),directory);
  move($('inkTransitPanel'),directory);
  move($('inkStatWraiths')?.closest('.stat'), directory);
  move($('inkJournal'),journal);
  move($('inkObserveEcho'),$('inkJournalEchoDetail'));
  news.append(summary);
  const shortcuts = doc.querySelector('.p1-observe-nav');
  move(shortcuts,placeEvents);
  move($('inkExperienceClose'),shelfHead);
  const collapse = $('inkBtnCollapseAll');
  if (collapse) move(collapse,settings);
  right.prepend(shelfHead);
  const backdrop = add(body,el('div','r1-book-backdrop'));
  backdrop.id = 'r1BookBackdrop';
  backdrop.hidden = true;
  const card = $('inkPersonDetail'), inspector = $('inkInspect');
  move(card,subject);
  move(inspector,subject);

  let world = sandbox.world, detail = null, origin = null, restoring = false;
  const trail = [], positions = new Map();
  function syncObservationWorld() {
    if (world === sandbox.world) return false;
    world = sandbox.world;
    detail = origin = null;
    trail.length = 0;
    positions.clear();
    firstStatus.textContent = '';
    inspector.classList.remove('on');
    emptyPlace.hidden = false;
    selectVolume('yi',false);
    return true;
  }
  function setBackButton() {
    backButton.hidden = !trail.length && (activeVolume !== 'place' || !detail);
    emptyPlace.hidden = !!detail;
  }
  function selectVolume(key,reveal = true) {
    if (!volumes.has(key)) return;
    activeVolume = key;
    if (reveal) body.classList.remove('r1-shelf-folded');
    shelfTitle.textContent = volumeNames[key];
    for (const [id,volume] of volumes) volume.hidden = id !== key;
    for (const tab of tabs.children) {
      const selected = tab.dataset.volume === key;
      tab.setAttribute('aria-selected',String(selected));
      tab.tabIndex = selected ? 0 : -1;
    }
    if (key === 'journal' && reveal) sandbox.journal?.open();
    if (reveal && narrow() && $('inkExperienceOpen').getAttribute('aria-expanded') !== 'true') $('inkExperienceOpen').click();
    setBackButton();
    refreshRealmStats();
  }
  function refreshRealmStats() {
    if (!summary.open || activeVolume !== 'yi' || body.classList.contains('r1-shelf-folded')
      || (narrow() && !right.classList.contains('p1-open'))) return;
    const { current, currentLabel, scope, realms, note } = readObservationRealmStats(sandbox);
    const scopeLabel = scope === 'canvas-window' ? '局部界窗' : '整界';
    const date = current?.day == null ? '' : ' · 第 ' + Math.floor(current.day) + ' 日';
    const next = ['当前观察 · ' + currentLabel + '（' + scopeLabel + '）' + date,
      realms.map(row => row.label + ' ' + (row.available ? row.entities + ' 实体' : '不可考')).join(' · '), note];
    [currentRealm,realmTotals,statsNote].forEach((node,index) => {
      if (node.textContent !== next[index]) node.textContent = next[index];
    });
  }
  listen(summary,'toggle',refreshRealmStats);
  function captureMap() {
    const adapter = sandbox.render3d, camera = sandbox.camera;
    const windowTool = sandbox.getRealmViewState?.().open ? sandbox.toolId : null;
    return { canvas:{x:camera.x,y:camera.y,zoom:camera.zoom},
      plane:adapter?.active ? adapter.renderer.activePlane : null,
      three:adapter?.active ? adapter.renderer.cameraRig.observationView() : null,
      windowTool, region:windowTool ? sandbox.selection : null };
  }
  function restoreMap(location) {
    const adapter = sandbox.render3d;
    if (adapter?.active && location.plane) {
      if (adapter.renderer.activePlane !== location.plane && !adapter.setDisplayPlane(location.plane)) return;
      adapter.renderer.cameraRig.restoreObservationView(location.three);
    } else if (!adapter?.active) {
      const { x, y, zoom } = location.canvas;
      sandbox.camera.focusOn(x,y,{zoom,duration:0});
    }
    if (location.windowTool && sandbox.selection !== location.region) {
      if (sandbox.toolId !== location.windowTool) sandbox.selectTool(location.windowTool);
      sandbox.selection = location.region;
    } else if (!location.windowTool && sandbox.getRealmViewState?.().open) sandbox.closeRealmView('navigation');
  }
  function capture(source = doc.activeElement) {
    const focus = source?.closest?.('button,summary,select,[tabindex]') || source;
    const canRestoreFocus = !!focus && (right.contains(focus) || card.contains(focus));
    const selector = canRestoreFocus ? {
      id:focus.id,tag:focus.tagName,attributes:Object.entries(focus.dataset),
      parentKey:focus.closest('details')?.dataset.lawId || focus.closest('details')?.dataset.journalDetail,
    } : null;
    const selected = activeVolume === 'place' ? detail : null;
    return { volume:activeVolume,scroll:right.scrollTop,focus:canRestoreFocus ? focus : null,selector,map:captureMap(),
      detail:selected?.kind === 'person' ? {kind:'person',location:sandbox.g1?.location?.(),
        reading:selected.view.readingState?.()} : selected };
  }
  function restoreFocus(location) {
    if (location.focus?.isConnected && location.focus.getClientRects().length) {
      location.focus.focus({preventScroll:true});
      return;
    }
    const match = location.selector;
    const next = match && (match.id ? $(match.id) : [...right.querySelectorAll(match.tag)].find(node =>
      (match.attributes.length || match.parentKey) && match.attributes.every(([name,value])=>node.dataset[name]===value) &&
      (!match.parentKey || [node.closest('details')?.dataset.lawId,node.closest('details')?.dataset.journalDetail].includes(match.parentKey))));
    (next || $('r1VolumeTab-'+location.volume))?.focus({preventScroll:true});
  }
  function switchVolume(key) {
    syncObservationWorld();
    positions.set(activeVolume,capture());
    trail.length = 0;
    selectVolume(key);
    right.scrollTop = positions.get(key)?.scroll || 0;
  }
  function takeOrigin() {
    if (restoring) return;
    if (origin) {
      trail.push(origin);
      if (trail.length > 24) trail.shift();
      origin = null;
    } else trail.length = 0;
  }
  function clearDetail() {
    sandbox.g1?.close();
    sandbox.liveInspection = null;
    inspector.classList.remove('on');
    detail = null;
  }
  function closeToMap() {
    if (narrow() && right.classList.contains('p1-open')) $('inkExperienceClose').click();
    else selectVolume('yi',false);
    setBackButton();
  }
  function back() {
    if (syncObservationWorld()) return false;
    if (!trail.length && activeVolume !== 'place') return false;
    if (detail?.kind === 'person' && detail.view.closeReading?.(true)) return true;
    const previous = trail.pop();
    if (!previous && !detail) return false;
    clearDetail();
    if (!previous) { closeToMap(); return true; }
    restoring = true;
    try {
      restoreMap(previous.map);
      if (previous.detail?.kind === 'person' && sandbox.g1?.restoreLocation?.(previous.detail.location)) {
        const reading = previous.detail.reading;
        if (reading?.open) detail?.view?.openReading(reading.active,reading);
      } else if (previous.detail?.kind === 'object') {
        const {plane,ref} = previous.detail;
        if (ref.kind === 'cell') sandbox.inspectPlaneAt?.(plane,ref.x,ref.y);
        else sandbox.inspectPlaneSubject?.(plane,ref);
      } else if (previous.detail?.kind === 'choices') previous.detail.restore();
      selectVolume(previous.volume);
      right.scrollTop = previous.scroll;
      restoreFocus(previous);
    } finally { restoring = false; }
    return true;
  }
  const navigation = {
    syncWorld:syncObservationWorld,
    refreshRealmStats,
    keepsSource: volume => trail.some(location => location.volume === volume),
    revealMap() {
      if (narrow() && right.classList.contains('p1-open')) $('inkExperienceClose').click();
    },
    back,
    follow(run) {
      syncObservationWorld();
      if (origin || restoring) return run();
      const location = capture();
      origin = location;
      try { return run(); }
      finally { if (location === origin) origin = null; }
    },
    showPerson(view) {
      syncObservationWorld();
      takeOrigin();
      sandbox.liveInspection = null;
      inspector.classList.remove('on');
      detail = {kind:'person',view};
      selectVolume('place');
      if (!restoring) {
        right.scrollTop = 0;
        card.querySelector('[data-g1-action="expand"]')?.focus({preventScroll:true});
      }
    },
    showObject(plane,ref) {
      syncObservationWorld();
      if (detail?.kind === 'person') sandbox.g1?.close();
      takeOrigin();
      detail = {kind:'object',plane,ref:{...ref}};
      selectVolume('place');
      if (!restoring) right.scrollTop = 0;
    },
    showChoices(restore) {
      syncObservationWorld();
      clearDetail();
      takeOrigin();
      detail = {kind:'choices',restore};
      selectVolume('place');
      if (!restoring) right.scrollTop = 0;
    },
    openJournal(openRow) {
      syncObservationWorld();
      if (activeVolume !== 'journal') takeOrigin();
      selectVolume('journal');
      openRow?.();
    },
  };
  sandbox.observationNavigation = navigation;
  selectVolume('yi',false);
  listen(right,'click',event => {
    if (!event.target.closest('button,summary,[data-watch],[data-dead],[data-recent],[data-live]') || origin || restoring) return;
    const location = capture(event.target);
    origin = location;
    // An actual browser click may run microtasks between capture and the target handler.
    win.setTimeout(() => { if (origin === location) origin = null; }, 0);
  },true);
  const mainStage = doc.querySelector('.stage'), lawJournal = $('inkJournal');
  const heaven = lawJournal && mainStage ? createHeavenControls(sandbox,{app,stage:mainStage,shelf:news,journal:lawJournal,doc,
    showFirst: visible => { firstIntro.hidden = !visible; }}) : null;
  sandbox.v02 = heaven;
  listen(tabs,'keydown',event => {
    const order = [...tabs.children], index = order.indexOf(doc.activeElement);
    if (index < 0) return;
    const next = event.key === 'ArrowDown' ? (index+1)%order.length : event.key === 'ArrowUp'
      ? (index+order.length-1)%order.length : event.key === 'Home' ? 0 : event.key === 'End' ? order.length-1 : -1;
    if (next < 0) return;
    event.preventDefault();
    switchVolume(order[next].dataset.volume);
    order[next].focus();
  });
  listen(right,'click',event => {
    const target = event.target.closest('[data-experience-target]')?.dataset.experienceTarget;
    if (!target) return;
    if (target === 'combat' || target === 'environment') placeEvents.open = true;
    selectVolume(target === 'watch' ? 'gua' : target === 'journal' ? 'journal' : 'place',false);
  },true);
  const illustration = $('inkBusanziPortrait')?.querySelector('img');
  if (illustration) {
    const old = illustration.getAttribute('src'); illustration.src = './assets/characters/busanzi/materials/busanzi_illustration.png';
    illustration.closest('button').classList.add('r1-illustrated');
    decorations.push(() => { illustration.src = old; illustration.closest('button')?.classList.remove('r1-illustrated'); });
  }

  listen(backdrop,'click',back);
  function syncBook() {
    const open = card.classList.contains('on') && card.classList.contains('g1-mingpu-host');
    if (open === bookOpen) return;
    bookOpen = open;
    backdrop.hidden = !open;
    body.classList.toggle('r1-reading',open);
    const focus = card.contains(doc.activeElement) ? doc.activeElement : null;
    if (open) {
      body.append(card);
      card.setAttribute('role','dialog');
      card.setAttribute('aria-modal','true');
      card.setAttribute('aria-label','人物命簿');
      sandbox.render3d?.clearCameraKeys?.();
    } else {
      subject.prepend(card);
      card.removeAttribute('role');
      card.removeAttribute('aria-modal');
      card.removeAttribute('aria-label');
    }
    if (focus?.isConnected) focus.focus({preventScroll:true});
  }
  observe(card,syncBook,{attributes:true,attributeFilter:['class']});
  observe(inspector,() => {
    if (inspector.classList.contains('on') && !detail) {
      detail = {kind:'untracked'};
      selectVolume('place');
    }
  },{attributes:true,attributeFilter:['class']});
  listen(win,'keydown',event => {
    const layer = blockingInputLayer(doc);
    if (event.key === 'Escape' && layer === card && navigation.back()) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (layer && layer !== card) {
      if (layer.id === 'inkHelp' && event.key === 'Tab') {
        const nodes = [...layer.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),[tabindex="0"]')].filter(n => n.tabIndex >= 0 && n.getClientRects().length);
        const first = nodes[0], last = nodes.at(-1);
        if (event.shiftKey && (doc.activeElement === first || !layer.contains(doc.activeElement))) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && (doc.activeElement === last || !layer.contains(doc.activeElement))) { event.preventDefault(); first?.focus(); }
      }
      return;
    }
    if (!bookOpen && !settings.hidden && event.key === 'Escape') { showSettings(false); event.preventDefault(); event.stopImmediatePropagation(); return; }
    if (!bookOpen || layer !== card) return;
    if (event.key === 'Tab') {
      const nodes = [...card.querySelectorAll('button:not(:disabled),input:not(:disabled),select:not(:disabled),summary,[tabindex="0"]')]
        .filter(n => n.tabIndex >= 0 && n.getClientRects().length && !n.closest('[hidden]'));
      const first = nodes[0], last = nodes.at(-1);
      if (event.shiftKey && (doc.activeElement === first || !card.contains(doc.activeElement))) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && (doc.activeElement === last || !card.contains(doc.activeElement))) { event.preventDefault(); first?.focus(); }
    } else if (!event.ctrlKey && !event.metaKey && !event.altKey && /^[wasdqefr]$/i.test(event.key) && !event.target.closest('input,textarea,select,[contenteditable="true"]')) {
      event.preventDefault(); event.stopImmediatePropagation();
    }
  },true);

  function sync() {
    if (disposed) return;
    syncObservationWorld();
    const three = !!sandbox.render3d?.active; body.dataset.r1Mode = three ? '3d' : 'canvas';
    body.dataset.r1Realm = three ? sandbox.render3d.renderer.activePlane : 'mortal';
    const quick = $('inkWanlingQuick'), sheet = three ? $('r1NativeArts') : canvasArts;
    if (quick && sheet && quick.parentNode !== sheet) sheet.insertBefore(quick, (three ? sheet.querySelector('.r1-native-strips') : $('inkTools'))?.nextSibling || null);
    if (daoOptions && sheet && daoOptions.parentNode !== sheet) {
      if (quick?.parentNode === sheet) quick.after(daoOptions);
      else sheet.append(daoOptions);
    }
    heaven?.sync(sheet);
    refreshRealmStats();
    sandbox.wanlingSelection?.refresh();
    const mode = three ? sandbox.render3d.mode : sandbox.toolId;
    body.dataset.r1Tool = mode;
    for (const b of realmButtons) b.setAttribute('aria-pressed', String(b.dataset.realmPlane === body.dataset.r1Realm));
    for (const b of threeRack.children) b.classList.toggle('on', b.dataset.r1Group === activeGroup && body.dataset.r1Arts === 'open');
    for (const b of nativePanel?.querySelectorAll('[data-native-mode]') || []) { b.hidden = b.dataset.nativeGroup !== activeGroup; b.classList.toggle('on', b.dataset.nativeMode === mode); }
    const pause = $('inkBtnPause'); pause.setAttribute('aria-label', pause.classList.contains('on') ? '继续岁月' : '暂停岁月');
    canvasToggle.disabled = enteringThree;
  }
  observe(left, sync, { attributes: true, attributeFilter: ['inert'] });
  observe($('inkBtnPause'), sync, { attributes: true, attributeFilter: ['class'] });
  observe(doc.querySelector('.stage'), mountNativePanel, { childList: true });
  listen(doc, 'change', sync);
  listen(doc, 'pointerup', () => win.requestAnimationFrame(sync));
  listen(win, 'resize', () => { if (!settings.hidden) settings.hidden = true; sync(); });
  mountNativePanel(); syncBook(); sync();

  const dispose = () => {
    if (disposed) return; disposed = true; observers.forEach(o => o.disconnect()); listeners.forEach(remove => remove());
    heaven?.dispose();
    if (sandbox.v02 === heaven) sandbox.v02 = null;
    if (sandbox.observationNavigation === navigation) sandbox.observationNavigation = null;
    for (const { node, parent, next } of moves.reverse()) if (parent) parent.insertBefore(node, next?.parentNode === parent ? next : null);
    decorations.reverse().forEach(restore => restore()); generated.reverse().forEach(n => n.remove());
    body.classList.remove('r1-scroll-ui', 'r1-shelf-folded');
    for (const key of ['r1Arts', 'r1Mode', 'r1Realm', 'r1Tool']) delete body.dataset[key]; mounted.delete(doc);
  };
  mounted.set(doc, dispose); return dispose;
}

if (typeof window !== 'undefined' && typeof document !== 'undefined') {
  window.addEventListener('load', () => bindSecretScrollUi(window.inkbox), { once: true });
}
