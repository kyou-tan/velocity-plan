// Hevy の公開API(https://api.hevyapp.com)から読むだけ。書き込みはしない。
// API キー(Hevy Pro で作る)は、この端末の IndexedDB だけに置く。
import { getAll, getMeta, setMeta, putMany } from './db.js';
import {
  applyWorkouts, syncSince, recentExercises, addedMessage,
} from './logic/hevy.js';

export const HEVY_BASE = 'https://api.hevyapp.com';
const MAX_PAGES = 30; // 念のための上限(1ページ10件 × 30 = 300件)

export class HevyError extends Error {
  constructor(message, kind) {
    super(message);
    this.kind = kind; // 'network' | 'auth' | 'limit' | 'server'
  }
}

async function getJson(path, apiKey, params, fetchImpl) {
  const url = new URL(path, HEVY_BASE);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  let res;
  try {
    res = await fetchImpl(url.toString(), { headers: { 'api-key': apiKey, accept: 'application/json' }, cache: 'no-store' });
  } catch {
    throw new HevyError('Hevy につながりません。電波を確かめてください。', 'network');
  }
  if (res.status === 401 || res.status === 403) {
    throw new HevyError('API キーが使えません。Hevy Pro のキーを入れ直してください。', 'auth');
  }
  if (res.status === 429) throw new HevyError('Hevy への問い合わせが多すぎます。少し待ってからもう一度。', 'limit');
  if (res.status === 404) return null; // ページの終わり
  if (!res.ok) throw new HevyError(`Hevy から読めませんでした(${res.status})。`, 'server');
  try {
    return await res.json();
  } catch {
    throw new HevyError('Hevy の返事が読めませんでした。', 'server');
  }
}

async function allPages(path, apiKey, listKey, params, fetchImpl) {
  const out = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const body = await getJson(path, apiKey, { ...params, page }, fetchImpl);
    if (!body) break;
    out.push(...(body[listKey] ?? []));
    if (page >= (body.page_count ?? 1)) break;
  }
  return out;
}

/** キーが使えるか確かめる。{ name } を返す */
export async function fetchUser(apiKey, fetchImpl = fetch) {
  const body = await getJson('/v1/user/info', apiKey, {}, fetchImpl);
  if (!body) throw new HevyError('Hevy のアカウントが見つかりません。', 'auth');
  const data = body.data ?? body;
  return { name: data.name ?? '' };
}

/** Hevy の種目の一覧(自分で作った種目も入る) */
export async function fetchTemplates(apiKey, fetchImpl = fetch) {
  const list = await allPages('/v1/exercise_templates', apiKey, 'exercise_templates', { pageSize: 100 }, fetchImpl);
  return list.map((t) => ({ id: t.id, title: t.title, is_custom: !!t.is_custom }));
}

/** since 以降に記録・修正したトレーニング(消したものは入れない) */
export async function fetchChangedWorkouts(apiKey, since, fetchImpl = fetch) {
  const events = await allPages('/v1/workouts/events', apiKey, 'events', { pageSize: 10, since }, fetchImpl);
  return events.filter((e) => e?.type === 'updated' && e.workout).map((e) => e.workout);
}

let running = null;

/**
 * Hevy から読んで、チェックを足す。キーがなければ null。
 * 返り値: { added, message }(message はチェックをつけたときだけ)
 */
export function syncHevy({ today, now = new Date(), fetchImpl = fetch } = {}) {
  running ??= (async () => {
    const apiKey = await getMeta('hevyApiKey');
    if (!apiKey) return null;
    const since = syncSince(await getMeta('hevySyncedAt'), now);
    const workouts = await fetchChangedWorkouts(apiKey, since, fetchImpl);
    // 通信のあいだに手でチェックしたかもしれないので、ここで読み直す
    const [links, previousRecent, phases, menuItems, checks] = await Promise.all([
      getMeta('hevyLinks'), getMeta('hevyRecent'), getAll('phases'), getAll('menuItems'), getAll('checks'),
    ]);
    const { updates, added } = applyWorkouts({ workouts, links: links ?? {}, phases, menuItems, checks, today });
    if (updates.length) await putMany('checks', updates);
    if (workouts.length) await setMeta('hevyRecent', recentExercises(workouts, previousRecent ?? []));
    await setMeta('hevySyncedAt', now.toISOString());
    return { added, message: addedMessage(added) };
  })().finally(() => { running = null; });
  return running;
}
