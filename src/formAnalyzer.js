// フォーム解析アプリの保存データを読む(あちらには書き込まない)。解析した日の結果を、こちらの診断に入れる。
// 同じ kyou-tan.github.io で公開しているので、同じ端末・同じブラウザなら IndexedDB を読める。
import { getAll, getMeta, put, putMany, setMeta } from './db.js';
import { formDays, planFormDiagnoses } from './logic/formAnalyzer.js';
import { validateDiagnosis } from './logic/plan.js';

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

let running = null;

/** 解析した日の結果を診断に入れる。返り値: { added, updated }(件数) */
export function syncFormDiagnoses(today) {
  running ??= (async () => {
    const days = formDays(await readAnalyses(), today);
    if (!days.length) return { added: 0, updated: 0 };
    const [target, diagnoses, before] = await Promise.all([readTarget(), getAll('diagnoses'), getMeta('formDiagnoses')]);
    const { create, update, done } = planFormDiagnoses({ days, target, diagnoses, done: before });
    if (update.length) await putMany('diagnoses', update);
    for (const { date, text, video } of create) {
      const { record } = validateDiagnosis({ date, observation: text, priority: 'mid', videoNote: video }, today);
      if (record) done[date] = { id: await put('diagnoses', record), text, video };
    }
    if (JSON.stringify(done) !== JSON.stringify(before ?? {})) await setMeta('formDiagnoses', done);
    return { added: create.length, updated: update.length };
  })().finally(() => { running = null; });
  return running;
}
