// フォーム解析アプリの保存データを読むだけ。書き込みはしない。
// 同じ kyou-tan.github.io で公開しているので、同じ端末・同じブラウザなら IndexedDB を読める。
export const ANALYZER_URL = '../baseball-form-analyzer/';
const DB_NAME = 'bfa';

/** 1つのストアを読む。フォーム解析を使っていない・読めないときは fallback */
function read(store, request, fallback) {
  return new Promise((resolve) => {
    const req = indexedDB.open(DB_NAME);
    // まだないときは作らずにやめる(空のまま作ると、フォーム解析が自分の保存場所を用意できなくなる)
    req.onupgradeneeded = () => req.transaction.abort();
    req.onerror = (e) => {
      e.preventDefault();
      resolve(fallback);
    };
    req.onsuccess = () => {
      const db = req.result;
      const finish = (value) => {
        db.close();
        resolve(value ?? fallback);
      };
      if (!db.objectStoreNames.contains(store)) {
        finish(fallback);
        return;
      }
      const r = request(db.transaction(store, 'readonly').objectStore(store));
      r.onsuccess = () => finish(r.result);
      r.onerror = () => finish(fallback);
    };
  });
}

/** 解析の見出しの一覧 */
export const readAnalyses = () => read('analyses', (s) => s.getAll(), []);

/** 投球のお手本の目安(身長・体重の近い選手の平均と幅)。まだなければ null */
export const readTarget = () => read('profile', (s) => s.get('target:pitching'), null);
