// 日付は日本時間で数える(スマホと同じ)
process.env.TZ = 'Asia/Tokyo';

const { test } = await import('node:test');
const assert = (await import('node:assert/strict')).default;
const {
  normalizeApiKey, workoutDate, doneTemplateIds, templatesByDate, applyWorkouts, syncSince,
  recentExercises, menuNames, searchTemplates, addedMessage, FIRST_SYNC_DAYS,
} = await import('../src/logic/hevy.js');
const { fetchUser, fetchTemplates, fetchChangedWorkouts, HevyError } = await import('../src/hevy.js');
const { exportableMeta, mergeDeviceMeta } = await import('../src/logic/backupFormat.js');
const { buildSeed } = await import('../src/seed.js');

const seed = buildSeed(new Date('2026-12-05T00:00:00Z'));
const KEY = '0f8fad5b-d9cb-469f-a165-70867728950e';
const SQUAT = 'D04AC939';
const BULGARIAN = 'B5D3A742';

const set = (type = 'normal') => ({ index: 0, type, weight_kg: 85, reps: 5 });
const workout = (start, exercises) => ({
  id: `w-${start}`,
  title: 'Leg day',
  start_time: start,
  exercises: exercises.map(([id, sets, title = id], i) => ({ index: i, title, exercise_template_id: id, sets })),
});
// 2026-12-06(日)は第1段階の日曜メニュー
const sunday = seed.menuItems.filter((m) => m.phaseId === 'p1' && m.weekday === 0).sort((a, b) => a.order - b.order);
const byName = (part) => sunday.find((m) => m.name.includes(part));
const links = {
  [byName('バックスクワット').name]: { id: SQUAT, title: 'Squat (Barbell)' },
  [byName('ブルガリアン').name]: { id: BULGARIAN, title: 'Bulgarian Split Squat' },
};
const base = { links, phases: seed.phases, menuItems: seed.menuItems, today: '2026-12-08' };

test('API キー: 前後の空白を取り、UUID の形だけ受け付ける', () => {
  assert.deepEqual(normalizeApiKey(`  ${KEY.toUpperCase()}\n`), { key: KEY });
  assert.ok(normalizeApiKey('').error);
  assert.ok(normalizeApiKey('abc').error);
});

test('トレーニングの日付は端末の時刻で数える(UTC で前の日でも日本の日付)', () => {
  assert.equal(workoutDate({ start_time: '2026-12-05T16:30:00Z' }), '2026-12-06'); // 日本時間 12/6 1:30
  assert.equal(workoutDate({ start_time: '2026-12-06T14:59:00Z' }), '2026-12-06');
  assert.equal(workoutDate({ start_time: 'おかしな値' }), null);
});

test('ウォームアップだけの種目はやったことにしない', () => {
  const ids = doneTemplateIds(workout('2026-12-06T01:00:00Z', [
    [SQUAT, [set('warmup'), set()]],
    [BULGARIAN, [set('warmup')]],
    ['NOSETS', []],
  ]));
  assert.deepEqual([...ids], [SQUAT]);
});

test('同じ日の2つのトレーニングはまとめる', () => {
  const map = templatesByDate([
    workout('2026-12-06T01:00:00Z', [[SQUAT, [set()]]]),
    workout('2026-12-06T09:00:00Z', [[BULGARIAN, [set()]]]),
  ]);
  assert.deepEqual([...map.get('2026-12-06')].sort(), [BULGARIAN, SQUAT].sort());
});

test('対応づけた種目にチェックがつき、手でつけたチェックと「重すぎた」は残る', () => {
  const rdl = byName('シングルレッグRDL');
  const existing = { pitcherId: 'me', date: '2026-12-06', done: false, tooHeavy: true, items: [rdl.id] };
  const { updates, added } = applyWorkouts({
    ...base,
    checks: [existing],
    workouts: [workout('2026-12-06T01:00:00Z', [[SQUAT, [set()]], [BULGARIAN, [set()]], ['OTHER', [set()]]])],
  });
  assert.equal(updates.length, 1);
  const u = updates[0];
  assert.equal(u.date, '2026-12-06');
  assert.equal(u.tooHeavy, true);
  assert.deepEqual(u.items, [byName('バックスクワット').id, byName('ブルガリアン').id, rdl.id]);
  assert.equal(u.done, false);
  assert.deepEqual(added, [{ date: '2026-12-06', names: [byName('バックスクワット').name, byName('ブルガリアン').name] }]);
});

test('全部そろえば「やった」になる', () => {
  const allLinks = Object.fromEntries(sunday.map((m, i) => [m.name, { id: `T${i}`, title: m.name }]));
  const { updates } = applyWorkouts({
    ...base,
    links: allLinks,
    checks: [],
    workouts: [workout('2026-12-06T01:00:00Z', sunday.map((m, i) => [`T${i}`, [set()]]))],
  });
  assert.equal(updates[0].done, true);
  assert.equal(updates[0].items.length, sunday.length);
});

test('つけるものがないとき・メニューのない日・今日より後は何もしない', () => {
  const w = (start) => workout(start, [[SQUAT, [set()]]]);
  // すでにチェック済み
  const done = { pitcherId: 'me', date: '2026-12-06', done: false, tooHeavy: false, items: [byName('バックスクワット').id] };
  assert.equal(applyWorkouts({ ...base, checks: [done], workouts: [w('2026-12-06T01:00:00Z')] }).updates.length, 0);
  // 前からの「やった」(items なし)は全部済み
  const legacy = { pitcherId: 'me', date: '2026-12-06', done: true, tooHeavy: false };
  assert.equal(applyWorkouts({ ...base, checks: [legacy], workouts: [w('2026-12-06T01:00:00Z')] }).updates.length, 0);
  // 水曜はメニューなし
  assert.equal(applyWorkouts({ ...base, checks: [], workouts: [w('2026-12-09T01:00:00Z')], today: '2026-12-10' }).updates.length, 0);
  // 今日より後
  assert.equal(applyWorkouts({ ...base, checks: [], workouts: [w('2026-12-13T01:00:00Z')] }).updates.length, 0);
  // 対応づけていない
  assert.equal(applyWorkouts({ ...base, links: {}, checks: [], workouts: [w('2026-12-06T01:00:00Z')] }).updates.length, 0);
});

test('いつから読むか: 初めては7日前、2回目からは前回の5分前', () => {
  const now = new Date('2026-12-08T03:00:00Z');
  assert.equal(syncSince(null, now), new Date(now.getTime() - FIRST_SYNC_DAYS * 86400000).toISOString());
  assert.equal(syncSince('2026-12-08T02:00:00.000Z', now), '2026-12-08T01:55:00.000Z');
  assert.equal(syncSince('こわれた値', now), syncSince(null, now));
});

test('最近やった種目: 新しい順で、前の一覧とまとめる', () => {
  const list = recentExercises([
    workout('2026-12-05T01:00:00Z', [['A', [set()], 'Old']]),
    workout('2026-12-06T01:00:00Z', [['B', [set()], 'New'], ['A', [set()], 'Old']]),
  ], [{ id: 'C', title: 'Prev' }, { id: 'B', title: 'New' }]);
  assert.deepEqual(list.map((r) => r.id), ['B', 'A', 'C']);
});

test('メニューの種目名は重なりなし、月曜から順に', () => {
  const names = menuNames(seed.phases, seed.menuItems);
  assert.equal(new Set(names).size, names.length);
  assert.equal(names[0], 'タオルのシャドーピッチング'); // 月曜
  assert.ok(names.includes('バックスクワット'));
});

test('種目さがし: 言葉をすべて含むもの、自分で作った種目を先に', () => {
  const t = [
    { id: '1', title: 'Squat (Barbell)', is_custom: false },
    { id: '2', title: 'Front Squat', is_custom: false },
    { id: '3', title: 'Bulgarian Split Squat', is_custom: false },
    { id: '4', title: 'My squat drill', is_custom: true },
  ];
  assert.deepEqual(searchTemplates(t, 'squat').map((x) => x.id), ['4', '3', '2', '1']);
  assert.deepEqual(searchTemplates(t, 'SPLIT squat').map((x) => x.id), ['3']);
  assert.deepEqual(searchTemplates(t, '  '), []);
});

test('お知らせの文', () => {
  assert.equal(addedMessage([]), null);
  assert.equal(addedMessage([{ date: 'a', names: ['x', 'y'] }, { date: 'b', names: ['z'] }]), 'Hevy の記録から 3種目にチェックしました');
});

test('バックアップ: API キーなど端末だけのものは書き出さず、読み込んでも残す', () => {
  const meta = [
    { key: 'seededAt', value: 'x' }, { key: 'hevyApiKey', value: KEY }, { key: 'hevyLinks', value: links },
    { key: 'hevySyncedAt', value: 't' }, { key: 'hevyTemplates', value: [] },
  ];
  assert.deepEqual(exportableMeta(meta).map((m) => m.key), ['seededAt', 'hevyLinks']);
  const merged = mergeDeviceMeta([{ key: 'seededAt', value: 'y' }, { key: 'hevyApiKey', value: 'ファイルのキー' }], meta);
  assert.deepEqual(merged.find((m) => m.key === 'hevyApiKey').value, KEY);
  assert.equal(merged.find((m) => m.key === 'seededAt').value, 'y');
  assert.equal(merged.filter((m) => m.key === 'hevyApiKey').length, 1);
});

// --- 通信(偽の Hevy で確かめる) ---

function fakeFetch(routes) {
  const calls = [];
  const fn = async (url, init) => {
    const u = new URL(url);
    calls.push({ url: u, headers: init.headers });
    const handler = routes[u.pathname];
    if (!handler) return new Response('Not found', { status: 404 });
    const out = handler(u);
    if (out instanceof Response) return out;
    return new Response(JSON.stringify(out), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  fn.calls = calls;
  return fn;
}

test('通信: キーを api-key ヘッダーで送り、ユーザー名を読む', async () => {
  const f = fakeFetch({ '/v1/user/info': () => ({ data: { id: 'u', name: 'pitcher', url: 'x' } }) });
  assert.deepEqual(await fetchUser(KEY, f), { name: 'pitcher' });
  assert.equal(f.calls[0].headers['api-key'], KEY);
  assert.equal(f.calls[0].url.origin, 'https://api.hevyapp.com');
});

test('通信: 種目の一覧は全ページ読む', async () => {
  const f = fakeFetch({
    '/v1/exercise_templates': (u) => {
      const page = Number(u.searchParams.get('page'));
      assert.equal(u.searchParams.get('pageSize'), '100');
      return { page, page_count: 2, exercise_templates: [{ id: `t${page}`, title: `T${page}`, is_custom: page === 2, type: 'weight_reps' }] };
    },
  });
  assert.deepEqual(await fetchTemplates(KEY, f), [
    { id: 't1', title: 'T1', is_custom: false }, { id: 't2', title: 'T2', is_custom: true },
  ]);
});

test('通信: 変わったトレーニングを読み、消したものは除く', async () => {
  const w1 = workout('2026-12-06T01:00:00Z', [[SQUAT, [set()]]]);
  const f = fakeFetch({
    '/v1/workouts/events': (u) => {
      assert.equal(u.searchParams.get('since'), '2026-12-01T00:00:00.000Z');
      assert.equal(u.searchParams.get('pageSize'), '10');
      const page = Number(u.searchParams.get('page'));
      return page === 1
        ? { page: 1, page_count: 2, events: [{ type: 'updated', workout: w1 }] }
        : { page: 2, page_count: 2, events: [{ type: 'deleted', id: 'gone', deleted_at: 'x' }] };
    },
  });
  assert.deepEqual(await fetchChangedWorkouts(KEY, '2026-12-01T00:00:00.000Z', f), [w1]);
  // トレーニングがないとき(404 でも空の一覧でも)
  assert.deepEqual(await fetchChangedWorkouts(KEY, 'x', fakeFetch({})), []);
  assert.deepEqual(await fetchChangedWorkouts(KEY, 'x', fakeFetch({ '/v1/workouts/events': () => ({ page: 1, page_count: 0, events: [] }) })), []);
});

test('通信: 失敗は日本語のエラーにする', async () => {
  const status = (code) => fakeFetch({ '/v1/user/info': () => new Response('err', { status: code }) });
  await assert.rejects(fetchUser(KEY, status(401)), (e) => e instanceof HevyError && e.kind === 'auth');
  await assert.rejects(fetchUser(KEY, status(429)), (e) => e.kind === 'limit');
  await assert.rejects(fetchUser(KEY, status(500)), (e) => e.kind === 'server' && /500/.test(e.message));
  await assert.rejects(fetchUser(KEY, async () => { throw new TypeError('Failed to fetch'); }), (e) => e.kind === 'network' && /つながりません/.test(e.message));
});
