// フォーム解析アプリの保存データを読むだけ。書き込みはしない。
// 同じ kyou-tan.github.io で公開しているので、同じ端末・同じブラウザなら IndexedDB を読める。
export const ANALYZER_URL = '../baseball-form-analyzer/';
const DB_NAME = 'bfa';
const STORE = 'analyses';

/** 解析の見出しの一覧。フォーム解析を使っていない・読めないときは空 */
export function readAnalyses() {
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME);
    // まだないときは作らずにやめる(空のまま作ると、フォーム解析が自分の保存場所を用意できなくなる)
    req.onupgradeneeded = () => req.transaction.abort();
    req.onerror = (e) => {
      e.preventDefault();
      resolve([]);
    };
    req.onsuccess = () => {
      const db = req.result;
      const finish = (list) => {
        db.close();
        resolve(list);
      };
      if (!db.objectStoreNames.contains(STORE)) {
        finish([]);
        return;
      }
      const all = db.transaction(STORE, 'readonly').objectStore(STORE).getAll();
      all.onsuccess = () => finish(all.result);
      all.onerror = () => finish([]);
    };
  });
}
