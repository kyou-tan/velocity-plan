// Hevy 連携の計算(通信はしない): Hevy で記録した種目から、その日のメニューにチェックをつける
import { localDateStr } from './dates.js';
import { menuFor } from './menu.js';
import { checkedIds, addItems } from './home.js';

/** 最初に読むとき(または種目の対応を変えたあと)にさかのぼる日数 */
export const FIRST_SYNC_DAYS = 7;
/** 前回読んだ時刻より少し前から読み直す(時計のずれで取りこぼさないため) */
export const SYNC_OVERLAP_MS = 5 * 60 * 1000;
/** 「最近 Hevy でやった種目」に出す数 */
export const RECENT_LIMIT = 30;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** 入力された API キーを確かめる。{ key } か { error } */
export function normalizeApiKey(text) {
  const key = String(text ?? '').trim();
  if (!key) return { error: 'API キーを入れてください。' };
  if (!UUID.test(key)) return { error: 'キーの形が違います。Hevy で作ったキー(xxxxxxxx-xxxx-… の形)をそのまま貼り付けてください。' };
  return { key: key.toLowerCase() };
}

/** トレーニングの日付(端末のローカル時刻で、始めた日) */
export function workoutDate(workout) {
  const t = new Date(workout?.start_time);
  return Number.isNaN(t.getTime()) ? null : localDateStr(t);
}

/** そのトレーニングでやった種目(ウォームアップだけの種目は数えない)の id */
export function doneTemplateIds(workout) {
  const ids = new Set();
  for (const ex of workout?.exercises ?? []) {
    if (!ex?.exercise_template_id) continue;
    if ((ex.sets ?? []).some((s) => s?.type !== 'warmup')) ids.add(ex.exercise_template_id);
  }
  return ids;
}

/** 日付ごとにまとめる: Map(日付 → 種目 id の集合) */
export function templatesByDate(workouts) {
  const out = new Map();
  for (const w of workouts) {
    const date = workoutDate(w);
    if (!date) continue;
    const set = out.get(date) ?? new Set();
    for (const id of doneTemplateIds(w)) set.add(id);
    out.set(date, set);
  }
  return out;
}

/**
 * Hevy のトレーニングをチェックに足す。手でつけたチェックは消さない(Hevy 側で消しても外さない)。
 * links: { メニューの種目名: { id, title } }
 * 返り値: { updates: その日の新しい記録[], added: [{ date, names }] }(日付順)
 */
export function applyWorkouts({ workouts, links = {}, phases = [], menuItems = [], checks = [], today }) {
  const updates = [];
  const added = [];
  const byDate = [...templatesByDate(workouts)].sort(([a], [b]) => (a < b ? -1 : 1));
  for (const [date, templateIds] of byDate) {
    if (today && date > today) continue;
    const { items } = menuFor(date, phases, menuItems);
    if (!items.length) continue;
    const itemIds = items.map((m) => m.id);
    const existing = checks.find((c) => c.date === date) ?? null;
    const before = new Set(checkedIds(existing, itemIds));
    const hits = items.filter((m) => !before.has(m.id) && links[m.name]?.id && templateIds.has(links[m.name].id));
    if (!hits.length) continue;
    updates.push(addItems(existing, hits.map((m) => m.id), itemIds, date));
    added.push({ date, names: hits.map((m) => m.name) });
  }
  return { updates, added };
}

/** 何時以降に変わったトレーニングを読むか(ISO の文字列) */
export function syncSince(lastSyncedAt, now = new Date()) {
  const last = lastSyncedAt ? new Date(lastSyncedAt).getTime() : NaN;
  if (!Number.isNaN(last)) return new Date(last - SYNC_OVERLAP_MS).toISOString();
  return new Date(now.getTime() - FIRST_SYNC_DAYS * 86400000).toISOString();
}

/** 最近やった種目(新しい順・重なりなし)。previous は前に覚えていた一覧 */
export function recentExercises(workouts, previous = []) {
  const sorted = [...workouts].sort((a, b) => (String(a.start_time) < String(b.start_time) ? 1 : -1));
  const out = [];
  const seen = new Set();
  const push = (id, title) => {
    if (!id || seen.has(id)) return;
    seen.add(id);
    out.push({ id, title: title ?? id });
  };
  for (const w of sorted) for (const ex of w.exercises ?? []) push(ex.exercise_template_id, ex.title);
  for (const r of previous) push(r.id, r.title);
  return out.slice(0, RECENT_LIMIT);
}

/** メニューにある種目名(重なりなし)。段階の順 → 曜日(月曜から) → 並び順 */
export function menuNames(phases, menuItems) {
  const phaseOrder = new Map([...phases].sort((a, b) => (a.from < b.from ? -1 : 1)).map((p, i) => [p.id, i]));
  const rank = (m) => [phaseOrder.get(m.phaseId) ?? 99, (m.weekday + 6) % 7, m.order ?? 0];
  const sorted = [...menuItems].sort((a, b) => {
    const [x, y] = [rank(a), rank(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  return [...new Set(sorted.map((m) => m.name))];
}

/** 種目を名前で探す(空白で区切った言葉をすべて含むもの)。自分で作った種目を先に */
export function searchTemplates(templates, query, limit = 40) {
  const words = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return templates
    .filter((t) => words.every((w) => String(t.title).toLowerCase().includes(w)))
    .sort((a, b) => Number(!!b.is_custom) - Number(!!a.is_custom) || String(a.title).localeCompare(String(b.title)))
    .slice(0, limit);
}

/** チェックをつけたことのお知らせ(つけていなければ null) */
export function addedMessage(added) {
  const n = added.reduce((sum, a) => sum + a.names.length, 0);
  if (!n) return null;
  return `Hevy の記録から ${n}種目にチェックしました`;
}
