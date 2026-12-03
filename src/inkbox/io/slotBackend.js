// Slot payloads live in one IndexedDB transaction. Legacy originals remain available
// for rollback. Tombstones prevent a deleted slot from being migrated again.
import { APP } from '../core/config.js';

let database;
let initialization;
let tail = Promise.resolve();
const metadata = new Map();
let backend = 'localStorage';
let failure = null;

function checksum(text) {
  let value = 2166136261;
  for (let i = 0; i < text.length; i += 1) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
  return (value >>> 0).toString(16);
}

function legacyEntries() {
  const rows = [];
  if (typeof localStorage === 'undefined') return rows;
  for (let i = 0; i < localStorage.length; i += 1) {
    const key = localStorage.key(i);
    if (key?.startsWith(`${APP.saveKey}:`)) {
      const slot = key.slice(APP.saveKey.length + 1);
      const encoded = localStorage.getItem(key);
      if (encoded) rows.push({ slot, encoded });
    }
  }
  return rows;
}

function info(row) {
  return { slot: row.slot, bytes: row.encoded?.length || 0,
    compressed: row.encoded?.startsWith('INKGZ') || false, backend,
    writtenAt: row.writtenAt, meta: row.meta };
}

function transact(mode, perform) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('slots', mode);
    let result;
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = transaction.onabort = () => reject(transaction.error || new Error('存档事务中止'));
    try { perform(transaction.objectStore('slots'), value => { result = value; }, transaction); }
    catch (error) { transaction.abort(); reject(error); }
  });
}

async function readRecord(slot) {
  return transact('readonly', (store, done) => {
    const request = store.get(slot);
    request.onsuccess = () => done(request.result);
  });
}

function enqueue(operation) {
  const pending = tail.then(operation);
  tail = pending.catch(() => {});
  return pending;
}

export function initializeSlots(validate) {
  if (initialization) return initialization;
  initialization = (async () => {
    let legacy = [];
    try { legacy = legacyEntries(); }
    catch (error) { failure = `旧存档目录不可读：${error.message}`; }
    for (const row of legacy) metadata.set(row.slot, info(row));
    if (typeof indexedDB === 'undefined') return;
    try {
      database = await new Promise((resolve, reject) => {
        let abandoned = false;
        const request = indexedDB.open(`${APP.saveKey}-worlds`, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('slots', { keyPath: 'slot' });
        request.onsuccess = () => {
          if (abandoned) request.result.close();
          else resolve(request.result);
        };
        request.onerror = () => reject(request.error);
        request.onblocked = () => { abandoned = true; reject(new Error('存档数据库升级被其他游戏窗口阻挡')); };
      });
      database.onversionchange = () => { database.close(); failure = '存档数据库版本已变化，请刷新游戏'; };
      backend = 'IndexedDB';
      const rows = await transact('readonly', (store, done) => {
        const request = store.getAll();
        request.onsuccess = () => done(request.result);
      });
      for (const row of rows) {
        if (row.deleted) metadata.delete(row.slot);
        else metadata.set(row.slot, info(row));
      }
      // Validate by constructing a real World before publishing the migrated copy.
      for (const row of legacy) {
        const existing = await readRecord(row.slot);
        if (existing) {
          if (existing.deleted) metadata.delete(row.slot);
          else metadata.set(row.slot, info(existing));
          continue;
        }
        try {
          await validate(row.encoded);
          await transact('readwrite', (store) => {
            const request = store.get(row.slot);
            request.onsuccess = () => {
              if (!request.result) store.put({ ...row, writtenAt: Date.now(), migrated: true, checksum: checksum(row.encoded), version: 11 });
            };
          });
          const copy = await readRecord(row.slot);
          if (copy?.deleted) { metadata.delete(row.slot); continue; }
          if (copy?.encoded !== row.encoded) {
            if (copy) metadata.set(row.slot, info(copy));
            throw new Error('迁移期间槽位已有较新副本，已保留较新副本');
          }
          await validate(copy.encoded);
          metadata.set(row.slot, info(copy));
        } catch (error) {
          // Keep the source visible and readable. A failed migration never deletes it.
          failure = `旧槽位「${row.slot}」迁移失败：${error.message}`;
        }
      }
    } catch (error) {
      database?.close();
      database = null;
      backend = 'localStorage';
      failure = `IndexedDB 不可用：${error.message}`;
    }
  })();
  return initialization;
}

export function storageCapabilities() { return { backend, error: failure, origin: globalThis.location?.origin || null }; }

export function slotMetadata() {
  if (database) return [...metadata.values()].sort((a, b) => a.slot.localeCompare(b.slot));
  try { return legacyEntries().map(info).sort((a, b) => a.slot.localeCompare(b.slot)); }
  catch { return [...metadata.values()]; }
}

export function writeSlot(slot, encodedPromise, meta) {
  // Capture rejection now even while an earlier request is still pending.
  const encoding = Promise.resolve(encodedPromise).then(value => ({ value }), error => ({ error }));
  return enqueue(async () => {
    const encodedResult = await encoding;
    if ('error' in encodedResult) throw encodedResult.error;
    const encoded = encodedResult.value;
    await initialization;
    if (database) {
      if (failure?.includes('版本已变化')) throw new Error(failure);
      const row = { slot, encoded, meta, writtenAt: Date.now(), checksum: checksum(encoded), version: 11 };
      await transact('readwrite', (store, done, transaction) => {
        store.put(row);
        const request = store.get(slot);
        request.onsuccess = () => {
          if (request.result?.encoded !== encoded) transaction.abort();
        };
      });
      metadata.set(slot, info(row));
    } else {
      localStorage.setItem(`${APP.saveKey}:${slot}`, encoded);
    }
    return encoded;
  });
}

export function readSlot(slot) {
  return enqueue(async () => {
    await initialization;
    if (database) {
      const row = await readRecord(slot);
      if (row?.deleted) return null;
      if (row) {
        if (row.checksum && checksum(row.encoded) !== row.checksum) throw new Error('存档内容校验失败');
        return row.encoded;
      }
    }
    return localStorage.getItem(`${APP.saveKey}:${slot}`);
  });
}

export function removeSlot(slot) {
  return enqueue(async () => {
    await initialization;
    if (database) {
      await transact('readwrite', store => store.put({ slot, deleted: true, writtenAt: Date.now() }));
      metadata.delete(slot);
    } else localStorage.removeItem(`${APP.saveKey}:${slot}`);
  });
}
