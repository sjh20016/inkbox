import { prepareSlotStorage, saveToStorage, storageCapabilities, beginSlotWrite, inspectSlot } from '../io/save.js';

export async function persistStorageSnapshot(sandbox, world, slot, meta, write = saveToStorage) {
  prepareSlotStorage();
  const reservation = beginSlotWrite(slot);
  const ticket = sandbox.storageSafety?.beforeSave(world);
  let result;
  try { result = await write(world, slot, meta, sandbox.captureRuntime(), { isCurrent: () => sandbox.world === world, reservation }); }
  catch (error) { result = { ok: false, error: String(error?.message || error), stage: 'snapshot' }; }
  sandbox.storageSafety?.reportSave(result, ticket);
  return result;
}

export function storageSafetyFacts({ world, capabilities, estimate, outcome } = {}) {
  const wide = Number(world?.w) >= 512 || Number(world?.h) >= 320;
  const mature = Number(world?.day) >= 36000;
  const usage = Number(estimate?.usage), quota = Number(estimate?.quota);
  const estimateKnown = Number.isFinite(usage) && usage >= 0 && Number.isFinite(quota) && quota > 0;
  const pressure = estimateKnown && usage / quota >= 0.8;
  const risk = wide || mature || pressure || capabilities?.backend === 'localStorage' || !!capabilities?.error;
  const interrupted = outcome?.status === 'superseded' || outcome?.status === 'cancelled';
  const failed = outcome?.ok === false && !interrupted;
  return {
    status: interrupted ? outcome.error : failed ? '浏览器保存失败' : risk ? '容量风险 · 建议导出文件' : '可尝试保存',
    location: `当前站点 ${capabilities?.origin || '地址不可确定'} · ${capabilities?.backend || '正在读取存档后端'}`,
    capacity: estimateKnown
      ? `浏览器提供的是整个站点的空间估计${pressure ? '，当前用量较高' : ''}，无法保证下一次写入成功。`
      : '浏览器未提供可用容量估计，无法保证下一次写入成功。',
    guidance: failed
      ? '本次未保存成功。当前世界仍在运行，请立即导出文件备份，再重试浏览器槽位。'
      : wide || mature
        ? '大世界长期游玩可能超出浏览器容量。槽位用于快速保存，请定期导出独立文件备份。'
        : '浏览器数据可能随站点数据清理而丢失。文件备份可通过正式导入入口恢复。',
  };
}

export function createStorageSafety(sandbox, { mount } = {}) {
  const doc = globalThis.document;
  const anchor = mount || doc.getElementById('inkSlotSelect')?.parentElement;
  if (!anchor) return { refresh() {}, beforeSave() {}, reportSave() {} };
  const root = doc.createElement('div');
  root.className = 'ink-storage-safety';
  root.style.cssText = 'display:grid;gap:6px;overflow-wrap:anywhere;max-width:100%;font-size:12px';
  const location = doc.createElement('div');
  const status = doc.createElement('div');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const capacity = doc.createElement('div');
  const guidance = doc.createElement('div');
  const backup = doc.createElement('button');
  backup.type = 'button';
  backup.id = 'inkStorageFileBackup';
  backup.textContent = '导出文件备份';
  backup.addEventListener('click', () => doc.getElementById('inkBtnExport')?.click());
  root.append(location, status, capacity, guidance, backup);
  anchor.append(root);
  let estimate;
  let outcome;
  let latest;
  let pending = false;
  let ready = false;

  function refresh() {
    const current = latest?.world === sandbox.world;
    const relevant = current ? outcome : undefined;
    const facts = storageSafetyFacts({ world: sandbox.world, capabilities: ready ? storageCapabilities() : undefined, estimate, outcome: relevant });
    location.textContent = facts.location;
    capacity.textContent = facts.capacity;
    guidance.textContent = facts.guidance;
    status.textContent = current && pending ? '正在保存浏览器槽位，请等待结果'
      : relevant?.ok ? '该次快照已保存到浏览器槽位' : facts.status;
    backup.disabled = !sandbox.world;
  }
  function beforeSave(world) {
    latest = { world };
    pending = true;
    outcome = undefined;
    refresh();
    return latest;
  }
  function reportSave(result, ticket) {
    if (!ticket || latest !== ticket || ticket.world !== sandbox.world) return;
    pending = false;
    outcome = result;
    refresh();
    const panel = anchor.closest?.('details');
    if (!result.ok && panel) panel.open = true;
  }
  refresh();
  void prepareSlotStorage().then(() => { ready = true; refresh(); }).catch(() => { ready = true; refresh(); });
  if (globalThis.navigator?.storage?.estimate) {
    void navigator.storage.estimate().then(value => { estimate = value; refresh(); }).catch(() => {});
  }
  return { refresh, beforeSave, reportSave };
}

// Inspect shared storage at the player's action, rather than trusting the
// module's cache populated when this tab first opened.
export async function confirmSlotOverwrite(sandbox, slot, world, persist) {
  const inspected = await sandbox.qol.runOnce('inkBtnSave', async () => {
    try { return { saved: await inspectSlot(slot) }; }
    catch (error) { sandbox.notify(`无法确认槽位状态 · ${error.message} · 请重试或导出文件备份`, 8000); return null; }
  });
  if (!inspected) return;
  if (sandbox.world !== world) { sandbox.notify('世界已切换，请重新选择存档槽。', 3000); return; }
  const prior = inspected.saved?.meta;
  if (inspected.saved?.bytes > 0) {
    const identity = prior ? `种子 ${Number.isFinite(prior.seed) ? prior.seed : '未知'} · ${Number.isFinite(prior.day) ? `仙历 ${Math.floor(prior.day / 360) + 1} 年` : '年代未知'}` : '身份详录未知的旧存档';
    sandbox.qol.confirm({ text: `「${sandbox.qol.slotLabel(slot)}」已有${identity}，要用当前世界覆盖吗？`,
      okLabel: '覆盖此槽', cancelLabel: '保留旧档', onOk: persist });
  } else return persist();
}
