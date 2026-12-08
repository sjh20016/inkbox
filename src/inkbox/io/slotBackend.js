// Slot payloads live in one IndexedDB transaction. Legacy originals remain available
// for rollback. Tombstones prevent a deleted slot from being migrated again.
import { APP } from '../core/config.js';

let database;
let initialization;
let connectionReady;
const reservations = new WeakMap();
const localGenerations = new Map();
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

function abortTransaction(transaction, error) {
  if (error) transaction.inkboxFailure = error;
  try { transaction.abort(); }
  catch (abortError) {
    // A failed IndexedDB operation may have already aborted the transaction.
    if (abortError.name !== 'InvalidStateError') throw abortError;
  }
}

function transact(mode, perform, stores = ['slots']) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(stores, mode);
    let result;
    transaction.oncomplete = () => resolve(result);
    transaction.onerror = transaction.onabort = () => reject(transaction.inkboxFailure || transaction.error || new Error('存档事务中止'));
    try { perform(transaction.objectStore('slots'), value => { result = value; }, transaction); }
    catch (error) { abortTransaction(transaction, error); reject(error); }
  });
}

async function readRecord(slot) {
  return transact('readonly', (store, done) => {
    const request = store.get(slot);
    request.onsuccess = () => done(request.result);
  });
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
      connectionReady = new Promise((resolve, reject) => {
        let abandoned = false;
        const request = indexedDB.open(`${APP.saveKey}-worlds`, 2);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains('slots')) request.result.createObjectStore('slots', { keyPath: 'slot' });
          if (!request.result.objectStoreNames.contains('requests')) request.result.createObjectStore('requests', { keyPath: 'slot' });
        };
        request.onsuccess = () => {
          if (abandoned) request.result.close();
          else resolve(request.result);
        };
        request.onerror = () => reject(request.error);
        request.onblocked = () => { abandoned = true; reject(new Error('存档数据库升级被其他游戏窗口阻挡')); };
      });
      database = await connectionReady;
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

// Registration and publication use short transactions. Encoding never holds a
// transaction or a cross-tab lock, including while another slot is saving.
function nextGeneration(value) {
  const next = (value || 0) + 1;
  if (!Number.isSafeInteger(next)) throw new Error('存档请求版本已耗尽，请导出文件备份');
  return next;
}

function localRequest(slot, operation) {
  const key = `${APP.saveKey}-requests:${slot}`;
  const run = () => operation(key);
  if (globalThis.navigator?.locks?.request) {
    return navigator.locks.request(key, { mode: 'exclusive' }, run);
  }
  // Node regression checks have no tabs. Browsers must provide a shared lock.
  if (typeof window === 'undefined') return Promise.resolve().then(run);
  return Promise.reject(new Error('浏览器不支持跨窗口存档协调，请使用文件导出备份'));
}

function localGeneration(key) {
  return Number(localStorage.getItem(key) || localGenerations.get(key) || 0);
}

function reserveRequest(slot) {
  // A ready connection must enqueue the registration transaction in this call,
  // before the caller starts synchronous work capturing its live snapshot.
  // Legacy validation may await decoding. It must never delay registration
  // behind a newer request in a tab whose migration has already finished.
  if (!database && connectionReady) return connectionReady.then(() => reserveReadyRequest(slot));
  return reserveReadyRequest(slot);
}

function reserveReadyRequest(slot) {
  if (typeof indexedDB !== 'undefined' && !database) throw new Error(failure || '存档数据库不可用，请刷新后重试');
  if (failure?.includes('版本已变化')) throw new Error(failure);
  if (database) {
    return transact('readwrite', (store, done, transaction) => {
      const requests = transaction.objectStore('requests');
      const request = requests.get(slot);
      request.onsuccess = () => {
        try {
          const generation = nextGeneration(request.result?.generation);
          requests.put({ slot, generation });
          done(generation);
        } catch (error) { abortTransaction(transaction, error); }
      };
    }, ['requests', 'slots']);
  }
  return localRequest(slot, key => {
    const generation = nextGeneration(localGeneration(key));
    localStorage.setItem(key, String(generation));
    localGenerations.set(key, generation);
    return generation;
  });
}

function publishRecord(row, generation, isCurrent) {
  const status = () => isCurrent && !isCurrent() ? 'cancelled' : 'saved';
  if (database) {
    return transact('readwrite', (store, done, transaction) => {
      const request = transaction.objectStore('requests').get(row.slot);
      request.onsuccess = () => {
        try {
          if (request.result?.generation !== generation) { done('superseded'); return; }
          const current = status();
          if (current !== 'saved') { done(current); return; }
          store.put(row);
          const verification = store.get(row.slot);
          verification.onsuccess = () => {
            if (verification.result?.generation !== generation || verification.result?.encoded !== row.encoded
              || !!verification.result?.deleted !== !!row.deleted) abortTransaction(transaction);
            else done('saved');
          };
        } catch (error) { abortTransaction(transaction, error); }
      };
    }, ['slots', 'requests']);
  }
  return localRequest(row.slot, key => {
    if (localGeneration(key) !== generation) return 'superseded';
    const current = status();
    if (current !== 'saved') return current;
    if (row.deleted) localStorage.removeItem(`${APP.saveKey}:${row.slot}`);
    else localStorage.setItem(`${APP.saveKey}:${row.slot}`, row.encoded);
    return 'saved';
  });
}

export function beginSlotWrite(slot) {
  const token = {};
  let request;
  try { request = reserveRequest(slot); }
  catch (error) { request = Promise.reject(error); }
  // Snapshot/capture may fail synchronously before writeSlot is reached. Keep
  // that reservation handled, and leave its generation in shared storage.
  reservations.set(token, { slot, result: Promise.resolve(request).then(
    value => ({ value }), error => ({ error })) });
  return token;
}

export async function writeSlot(slot, encodedSource, meta, { isCurrent, reservation = beginSlotWrite(slot) } = {}) {
  // Attach a handler immediately for callers that supply an already running task.
  const encoding = typeof encodedSource === 'function' ? null
    : Promise.resolve(encodedSource).then(value => ({ value }), error => ({ error }));
  const registered = reservations.get(reservation);
  if (!registered || registered.slot !== slot) throw new Error('存档请求与槽位不匹配');
  reservations.delete(reservation);
  const request = await registered.result;
  if ('error' in request) throw request.error;
  const generation = request.value;
  const encodedResult = encoding ? await encoding : { value: await encodedSource() };
  if ('error' in encodedResult) throw encodedResult.error;
  const encoded = encodedResult.value;
  const row = { slot, encoded, meta, generation, writtenAt: Date.now(), checksum: checksum(encoded), version: 11 };
  const status = await publishRecord(row, generation, isCurrent);
  if (status !== 'saved') return { status };
  metadata.set(slot, info(row));
  return encoded;
}

export async function readSlot(slot) {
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
}

export async function refreshSlotMetadata(slot) {
  await initialization;
  if (typeof indexedDB !== 'undefined' && !database) throw new Error(failure || '存档数据库不可用');
  const row = database ? await readRecord(slot) : { slot, encoded: localStorage.getItem(`${APP.saveKey}:${slot}`) };
  if (!row || row.deleted || !row.encoded) { metadata.delete(slot); return null; }
  const current = info(row);
  metadata.set(slot, current);
  return current;
}

export async function removeSlot(slot) {
  const generation = await reserveRequest(slot);
  const status = await publishRecord({ slot, generation, deleted: true, writtenAt: Date.now() }, generation);
  if (status === 'saved') metadata.delete(slot);
  return { status };
}
