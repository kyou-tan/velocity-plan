// IndexedDB の薄いラッパー。端末の中だけに保存し、外には送らない。
import { STORE_NAMES, SCHEMA_VERSION } from './logic/backupFormat.js';

export const DB_NAME = 'velocity-plan';
export const DB_VERSION = 1;
export const PITCHER_ID = 'me';

/** ストアごとのキー。autoIncrement のストアは id が自動で振られる */
export const STORE_DEFS = {
  goals: { keyPath: 'pitcherId' },
  milestones: { keyPath: 'id', autoIncrement: true },
  bands: { keyPath: 'name' },
  speeds: { keyPath: 'id', autoIncrement: true },
  bodies: { keyPath: 'id', autoIncrement: true },
  medballs: { keyPath: 'id', autoIncrement: true },
  phases: { keyPath: 'id' },
  menuItems: { keyPath: 'id', autoIncrement: true },
  checks: { keyPath: ['pitcherId', 'date'] }, // 1日に1件
  diagnoses: { keyPath: 'id', autoIncrement: true },
  meta: { keyPath: 'key' },
};

/** pitcherId を持つストア(保存時に入っていなければ "me" を入れる) */
export const PITCHER_STORES = new Set([
  'goals', 'milestones', 'speeds', 'bodies', 'medballs', 'checks', 'diagnoses',
]);

let dbPromise = null;

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const name of STORE_NAMES) {
        if (db.objectStoreNames.contains(name)) continue;
        const def = STORE_DEFS[name];
        db.createObjectStore(name, { keyPath: def.keyPath, autoIncrement: !!def.autoIncrement });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      // 別のタブで新しい版が開かれたら閉じる
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error);
    };
    req.onblocked = () => {
      dbPromise = null;
      reject(new Error('別のタブでアプリが開いています。閉じてから開き直してください。'));
    };
  });
  return dbPromise;
}

function promisify(req) {
  const p = new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  // 取り消されたトランザクションの個々の要求は、トランザクション側のエラーとして伝える
  p.catch(() => {});
  return p;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('保存を中止しました。'));
  });
}

/** トランザクションを開き、fn(tx) の結果をトランザクション完了後に返す */
async function withTx(storeNames, mode, fn) {
  const db = await openDB();
  const tx = db.transaction(storeNames, mode);
  const done = txDone(tx);
  let pending;
  try {
    pending = fn(tx);
  } catch (e) {
    // キーのない記録などで同期的に失敗したら、途中までの変更も取り消す
    done.catch(() => {});
    try { tx.abort(); } catch { /* すでに終わっている */ }
    throw e;
  }
  const [result] = await Promise.all([pending, done]);
  return result;
}

function withPitcher(store, record) {
  if (PITCHER_STORES.has(store) && record.pitcherId == null) {
    return { ...record, pitcherId: PITCHER_ID };
  }
  return record;
}

export function getAll(store) {
  return withTx(store, 'readonly', (tx) => promisify(tx.objectStore(store).getAll()));
}

export function get(store, key) {
  return withTx(store, 'readonly', (tx) => promisify(tx.objectStore(store).get(key)));
}

/** 追加または上書き。キーを返す */
export function put(store, record) {
  return withTx(store, 'readwrite', (tx) => promisify(tx.objectStore(store).put(withPitcher(store, record))));
}

/** まとめて追加または上書き(1つのトランザクション) */
export function putMany(store, records) {
  return withTx(store, 'readwrite', (tx) => {
    const os = tx.objectStore(store);
    return Promise.all(records.map((r) => promisify(os.put(withPitcher(store, r)))));
  });
}

export function remove(store, key) {
  return withTx(store, 'readwrite', (tx) => promisify(tx.objectStore(store).delete(key)));
}

/** ストアの中身を records に入れ替える(1つのトランザクション) */
export function replaceStore(store, records) {
  return withTx(store, 'readwrite', (tx) => {
    const os = tx.objectStore(store);
    os.clear();
    return Promise.all(records.map((r) => promisify(os.put(withPitcher(store, r)))));
  });
}

export async function getMeta(key) {
  const rec = await get('meta', key);
  return rec ? rec.value : undefined;
}

export function setMeta(key, value) {
  return put('meta', { key, value });
}

/** 全ストアの中身 { ストア名: [...] } */
export function exportAll() {
  return withTx(STORE_NAMES, 'readonly', async (tx) => {
    const lists = await Promise.all(STORE_NAMES.map((n) => promisify(tx.objectStore(n).getAll())));
    return Object.fromEntries(STORE_NAMES.map((n, i) => [n, lists[i]]));
  });
}

/** 全ストアを data で置き換える(途中で失敗したら何も変わらない) */
export function replaceAll(data) {
  return withTx(STORE_NAMES, 'readwrite', (tx) => {
    const reqs = [];
    for (const name of STORE_NAMES) {
      const os = tx.objectStore(name);
      os.clear();
      for (const r of data[name] ?? []) reqs.push(promisify(os.put(withPitcher(name, r))));
    }
    // 古いバックアップに meta がなくても、初期データで上書きされないようにする
    const meta = tx.objectStore('meta');
    const hasKey = (k) => (data.meta ?? []).some((m) => m.key === k);
    if (!hasKey('seededAt')) reqs.push(promisify(meta.put({ key: 'seededAt', value: new Date().toISOString() })));
    if (!hasKey('schemaVersion')) reqs.push(promisify(meta.put({ key: 'schemaVersion', value: SCHEMA_VERSION })));
    return Promise.all(reqs);
  });
}

/**
 * 初回起動なら初期データを入れる。入れたら true。
 * 目標が1件でもある、または seededAt があれば何もしない。
 */
export function ensureSeeded(buildSeed) {
  return withTx(STORE_NAMES, 'readwrite', (tx) => new Promise((resolve, reject) => {
    const seededReq = tx.objectStore('meta').get('seededAt');
    const countReq = tx.objectStore('goals').count();
    countReq.onerror = () => reject(countReq.error);
    countReq.onsuccess = () => {
      if (seededReq.result || countReq.result > 0) {
        resolve(false);
        return;
      }
      const data = buildSeed();
      for (const name of STORE_NAMES) {
        const os = tx.objectStore(name);
        for (const r of data[name] ?? []) os.put(withPitcher(name, r));
      }
      resolve(true);
    };
  }));
}

