// フォーム解析アプリの保存データを読む(あちらには書き込まない)。球速をこちらの記録に、解析した日の結果を診断に入れる。
// 同じ kyou-tan.github.io で公開しているので、同じ端末・同じブラウザなら IndexedDB を読める。
import { getAll, getMeta, put, putMany, setMeta } from './db.js';
import { formDays, planFormDiagnoses, planFormSpeeds } from './logic/formAnalyzer.js';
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

/** 球速を記録に入れる。返り値: { added: [km/h], updated: 件数 } */
async function syncSpeeds(analyses, today) {
  const [speeds, handled, before] = await Promise.all([getAll('speeds'), getMeta('formSpeedHandled'), getMeta('formSpeeds')]);
  const done = { ...before };
  const { create, update } = planFormSpeeds({ analyses, speeds, handled, done, today });
  for (const { date, record } of update) {
    await put('speeds', record);
    done[date] = { id: record.id, kmh: record.kmh };
  }
  for (const { date, kmh } of create) done[date] = { id: await put('speeds', { date, kmh, isOfficial: false }), kmh };
  if (create.length || update.length) await setMeta('formSpeeds', done);
  return { added: create.map((c) => c.kmh), updated: update.length };
}

/** 解析した日の結果を診断に入れる。返り値: { added, updated }(件数) */
async function syncDiagnoses(analyses, today) {
  const days = formDays(analyses, today);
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
}

let running = null;

/** フォーム解析の球速と結果を入れる。返り値: { changed, message }(message は新しく入れたときだけ) */
export function syncAnalyzer(today) {
  running ??= (async () => {
    const analyses = await readAnalyses();
    if (!analyses.length) return { changed: false, message: null };
    const s = await syncSpeeds(analyses, today);
    const d = await syncDiagnoses(analyses, today);
    const names = [
      s.added.length === 1 ? `球速 ${s.added[0].toFixed(1)} km/h` : s.added.length ? `球速${s.added.length}件` : null,
      d.added ? '診断' : null,
    ].filter(Boolean);
    return {
      changed: !!(names.length || s.updated || d.updated),
      message: names.length ? `フォーム解析から入れました: ${names.join('・')}` : null,
    };
  })().finally(() => { running = null; });
  return running;
}
