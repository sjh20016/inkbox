import { canAccess } from '../core/mapAccess.js';
import { spawnFocusPulse } from '../render/overlayLayer.js';

const THEMES = Object.freeze({
  random: '随机机缘：剑冢、丹阁等各有际遇，修士仍须自行寻访。',
  sword: '剑冢：偏重剑道传承。能否取得，仍取决于探索结果与人物已有功法。',
  alchemy: '丹阁：偏重修为与养元。探索可能失败，也可能被别人抢先。',
});
const LEYLINE_HINTS = Object.freeze({
  create: '在已开放的陆地引出一道灵脉。',
  strengthen: '点选已有灵脉，提高周边灵气和归属宗门的灵石收入。',
  weaken: '点选已有灵脉，降低脉势。脉位与归属沿用现有规则。',
  restore: '点选已有灵脉，将衰弱的脉势恢复至原有强度。',
});
const shown = new WeakMap();
const element = id => globalThis.document?.getElementById(id);

export function syncOpportunityOptions(sb) {
  const root = element('inkOpportunityOptions');
  if (!root) return;
  root.hidden = !['secret', 'cave', 'leyline'].includes(sb.toolId);
  const select = element('inkOpportunityTheme');
  const mode = element('inkLeylineMode');
  const label = element('inkOpportunityLabel');
  const note = element('inkOpportunityNote');
  const leyline = sb.toolId === 'leyline', cave = sb.toolId === 'cave';
  if (!Object.hasOwn(THEMES, sb.opportunityTheme)) sb.opportunityTheme = 'random';
  if (!Object.hasOwn(LEYLINE_HINTS, sb.leylineMode)) sb.leylineMode = 'create';
  if (select) { select.value = sb.opportunityTheme; select.hidden = sb.toolId !== 'secret'; }
  if (mode) { mode.value = sb.leylineMode; mode.hidden = !leyline; }
  if (label) {
    label.htmlFor = leyline ? 'inkLeylineMode' : 'inkOpportunityTheme';
    label.textContent = leyline ? '灵脉权柄' : cave ? '前人遗泽 · 功法传承' : '秘境主题';
  }
  if (note) note.textContent = leyline ? LEYLINE_HINTS[sb.leylineMode] : cave
    ? '洞府留有一份前人传承。修士须自行探索；先取得的人将带走遗泽。'
    : THEMES[sb.opportunityTheme];
  const previous = shown.get(sb);
  if (previous?.world !== sb.world || previous?.tool !== sb.toolId || previous?.mode !== sb.leylineMode) {
    shown.set(sb, { world: sb.world, tool: sb.toolId, mode: sb.leylineMode });
    const status = element('inkOpportunityStatus');
    if (status) status.textContent = '';
  }
}

export function bindOpportunityOptions(sb) {
  const select = element('inkOpportunityTheme');
  if (select) select.onchange = () => {
    sb.opportunityTheme = Object.hasOwn(THEMES, select.value) ? select.value : 'random';
    syncOpportunityOptions(sb);
  };
  const mode = element('inkLeylineMode');
  if (mode) mode.onchange = () => {
    sb.leylineMode = mode.value;
    syncOpportunityOptions(sb);
  };
  syncOpportunityOptions(sb);
}

/** UI follows the actual site returned through the world's official site list. */
export function showOpportunityPlacement(sb, site, message) {
  const status = element('inkOpportunityStatus');
  if (status) status.textContent = message || '此次未能安置机缘';
  if (!site || !canAccess(sb.world, site.x, site.y)) return;
  sb.selected = { x: site.x, y: site.y };
  sb.environmentObservation?.select({ plane: 'mortal', x: site.x, y: site.y });
  sb.inspectPlaneSubject('mortal', { kind: 'site', siteId: site.id });
  if (sb.render3d?.active) sb.render3d.renderer.focusOn(site.x, site.y, { duration: .6 }, 'mortal');
  else sb.camera?.focusOn(site.x, site.y, { zoom: Math.max(sb.camera.zoom, 5), duration: .6 });
  spawnFocusPulse(sb.focusPulses, site.x, site.y);
  sb.refreshChronicle?.();
}

export function showLeylineChange(sb, line, message) {
  const status = element('inkOpportunityStatus');
  if (status) status.textContent = message;
  if (line) sb.inspectPlaneSubject('mortal', { kind: 'leyline', leylineId: line.id });
}
