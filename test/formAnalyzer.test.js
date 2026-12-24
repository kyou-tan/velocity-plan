import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planFormSpeeds, formDays, formChart, diagnosisText, bigDifferences, planFormDiagnoses, signed, KNEE_EXTENSION as EXT } from '../src/logic/formAnalyzer.js';
import { toDay } from '../src/logic/dates.js';

const today = '2026-12-24';
// 端末のローカル時刻で作る(どのタイムゾーンでも同じ結果になる)
const at = (y, m, d, hh = 12) => new Date(y, m - 1, d, hh).toISOString();
const a = (recordedAt, speedKmh, extra = {}) => ({ motion: 'pitching', createdAt: at(2026, 12, 23), recordedAt, speedKmh, ...extra });

const speedPlan = (o) => planFormSpeeds({ speeds: [], today, ...o });
const added = (o) => speedPlan(o).create;

test('球速を入れた投球だけを、古い順に入れる', () => {
  const analyses = [
    a(at(2026, 12, 12), 112.5),
    a(at(2026, 12, 19), 113.4),
    a(at(2026, 12, 20), null),
    a(at(2026, 12, 20), 95, { motion: 'batting' }),
  ];
  assert.deepEqual(added({ analyses }), [
    { date: '2026-12-12', kmh: 112.5 },
    { date: '2026-12-19', kmh: 113.4 },
  ]);
});

test('同じ日に何本もあれば、その日の最高だけ', () => {
  const analyses = [a(at(2026, 12, 19, 9), 111), a(at(2026, 12, 19, 10), 114), a(at(2026, 12, 19, 11), 112)];
  assert.deepEqual(added({ analyses }), [{ date: '2026-12-19', kmh: 114 }]);
});

test('日付は端末のローカル時刻で決める(朝早くても前の日にならない)', () => {
  assert.equal(added({ analyses: [a(at(2026, 12, 19, 0), 113)] })[0].date, '2026-12-19');
  assert.equal(added({ analyses: [a(at(2026, 12, 19, 23), 113)] })[0].date, '2026-12-19');
});

test('その日に同じか速い記録があれば入れない。遅い記録だけなら入れる', () => {
  const analyses = [a(at(2026, 12, 19), 113)];
  const one = (kmh, date = '2026-12-19') => added({ analyses, speeds: [{ date, kmh }] }).length;
  assert.equal(one(113), 0);
  assert.equal(one(114), 0);
  assert.equal(one(112), 1);
  assert.equal(one(114, '2026-12-18'), 1);
});

test('前の版で取り込んだ・取り込まないと決めたものは入れない。あとから速い球速が入れば入れる', () => {
  const handled = { '2026-12-19': 113 };
  assert.deepEqual(added({ analyses: [a(at(2026, 12, 19), 113)], handled }), []);
  assert.deepEqual(added({ analyses: [a(at(2026, 12, 19), 115)], handled }), [{ date: '2026-12-19', kmh: 115 }]);
});

test('撮影日時がなければ作成日時、motion がなければ投球とみなす', () => {
  assert.deepEqual(added({ analyses: [a(null, 112, { motion: undefined })] }), [{ date: '2026-12-23', kmh: 112 }]);
});

test('今日より後の日付・範囲の外の球速・壊れた日時は入れない', () => {
  const analyses = [a(at(2026, 12, 25), 113), a(at(2026, 12, 19), 1130), a('不明', 113), null];
  assert.deepEqual(added({ analyses }), []);
  assert.deepEqual(added({ analyses: undefined }), []);
});

test('自動で入れた球速: 解析の球速が変わったら直す。ユーザーが直したもの・削除したものには何もしない', () => {
  const analyses = [a(at(2026, 12, 19), 115)];
  const done = { '2026-12-19': { id: 3, kmh: 113 } };
  const s = { id: 3, date: '2026-12-18', kmh: 113, isOfficial: true, note: 'メモ' }; // 日付は直してある
  assert.deepEqual(speedPlan({ analyses, speeds: [s], done }), { create: [], update: [{ date: '2026-12-19', record: { ...s, kmh: 115 } }] });
  const none = { create: [], update: [] };
  assert.deepEqual(speedPlan({ analyses, speeds: [{ ...s, kmh: 112 }], done }), none);
  assert.deepEqual(speedPlan({ analyses, speeds: [], done }), none);
  assert.deepEqual(speedPlan({ analyses, speeds: [{ ...s, kmh: 115 }], done: { '2026-12-19': { id: 3, kmh: 115 } } }), none);
  assert.deepEqual(speedPlan({ analyses: [], speeds: [s], done }), none); // 解析を消しても記録は残す
});

const stat = (values) => {
  const n = values.length;
  const mean = values.reduce((s, v) => s + v, 0) / n;
  return { mean, sd: n > 1 ? Math.sqrt(values.reduce((s, v) => s + (v - mean) ** 2, 0) / (n - 1)) : null, n };
};
const sum = (recordedAt, features, extra = {}) => a(recordedAt, null, { videoFileName: 'v.mp4', summary: { version: 1, reps: 1, features }, ...extra });
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-9, `${x} ≠ ${y}`);

test('同じ日の解析は、全部の球をまとめて計算したのと同じ平均・ばらつきになる', () => {
  const [p, q, r] = [[-10, 4, 7], [20], [1, 2]];
  const days = formDays([p, q, r].map((v, i) => sum(at(2026, 12, 19, 9 + i), { [EXT]: stat(v) })), today);
  assert.equal(days.length, 1);
  const want = stat([...p, ...q, ...r]);
  near(days[0].features[EXT].mean, want.mean);
  near(days[0].features[EXT].sd, want.sd);
  assert.equal(days[0].features[EXT].n, 6);
  assert.equal(days[0].files.length, 3);
});

test('日ごとに古い順。要約がない・打撃・今日より後・壊れた値は入れない', () => {
  const days = formDays([
    sum(at(2026, 12, 19), { [EXT]: stat([5, 6]) }),
    sum(at(2026, 12, 12), { [EXT]: stat([1]) }),
    a(at(2026, 12, 18), 113),
    sum(at(2026, 12, 17), { [EXT]: stat([9]) }, { motion: 'batting' }),
    sum(at(2026, 12, 25), { [EXT]: stat([9]) }),
    sum(at(2026, 12, 16), { [EXT]: { mean: NaN, sd: null, n: 0 } }),
    null,
  ], today);
  assert.deepEqual(days.map((d) => d.date), ['2026-12-12', '2026-12-19']);
  assert.deepEqual(formDays(undefined, today), []);
});

test('推移の点: ばらつきの幅は平均 ± 標準偏差、1球だけなら幅なし、期間の外は出さない', () => {
  const days = formDays([sum(at(2026, 12, 1), { [EXT]: stat([3]) }), sum(at(2026, 12, 12), { [EXT]: stat([1]) }), sum(at(2026, 12, 19), { [EXT]: { mean: -4, sd: 20, n: 5 } })], today);
  const pts = formChart(days, EXT, { from: toDay('2026-12-10'), to: toDay(today) });
  assert.deepEqual(pts.map((p) => [p.date, p.lo, p.y, p.hi]), [['2026-12-12', null, 1, null], ['2026-12-19', -24, -4, 16]]);
  assert.deepEqual(formChart(days, 'ない指標', { from: 0, to: 99999 }), []);
});

test('符号つきの数字', () => {
  assert.deepEqual([3.24, -4.449, -0.04, 0].map((v) => signed(v)), ['+3.2', '−4.4', '0.0', '0.0']);
});

test('診断に入れる文', () => {
  const [day] = formDays([sum(at(2026, 12, 19), {
    [EXT]: { mean: -4.449, sd: 20.837, n: 5 },
    'front_knee_angle@foot_plant': { mean: 148.1, sd: 2.4, n: 5 },
    'trunk_tilt@ball_release': { mean: 13.49, sd: 2.18, n: 4 },
    'pelvis_rotation@foot_plant': { mean: 20, sd: 1, n: 5 },
  })], today);
  assert.equal(diagnosisText(day), [
    'フォーム解析 12/19(5球の平均 ± ばらつき)',
    '・前足の膝の伸び(着地→リリース): −4.4 ± 20.8°',
    '・前足の膝の角度(着地): 148 ± 2°',
    '・体の前傾(リリース): 13.5 ± 2.2°',
  ].join('\n'));
  assert.equal(diagnosisText(undefined), null);
  const [one] = formDays([sum(at(2026, 12, 19), { [EXT]: stat([6]) })], today);
  assert.match(diagnosisText(one), /12\/19\(1球\)\n.*: \+6\.0°$/);
});

const ref = (mean, sd, r, label = '') => ({ label, unit: '度', mean, sd, r });
const target = (features) => ({ version: 1, players: 5, noDiffZ: 1, topN: 3, features });
const dayOf = (means) => ({ date: '2026-12-19', files: [], features: Object.fromEntries(Object.entries(means).map(([id, mean]) => [id, { mean, sd: 2, n: 5 }])) });

test('お手本との差が大きい項目: |r| × |差 ÷ 幅| の順に、差なし・球速と関係の弱い指標を除いて3つまで', () => {
  const day = dayOf({ a: 10, b: 10, c: 10, d: 10, e: 10, f: 10 });
  const t = target({
    a: ref(15, 5, 0.9, 'ちょうど幅'), b: ref(0, 5, 0.2, 'b'), c: ref(30, 5, 0.25, 'c'), d: ref(100, 5, null, '関係が弱い'),
    e: ref(-5, 5, -0.3, 'e'), f: ref(4, 5, 0.2, 'f'), x: ref(0, 1, 0.9, '測れていない'),
  });
  assert.deepEqual(bigDifferences(day, t), [
    { id: 'c', label: 'c', higher: false }, { id: 'e', label: 'e', higher: true }, { id: 'b', label: 'b', higher: true },
  ]);
  assert.deepEqual(bigDifferences(day, null), []);
});

test('お手本の目安があれば、診断の文にお手本の値と差が大きい項目が入る', () => {
  const day = dayOf({ [EXT]: -4.449, 'trunk_tilt@ball_release': 13.49, 'stride_length@foot_plant': 2.18 });
  const t = target({ [EXT]: ref(1.2, 16.6, 0.28), 'trunk_tilt@ball_release': ref(34.2, 7, 0.26), 'stride_length@foot_plant': ref(2.4, 0.2, null) });
  assert.equal(diagnosisText(day, t), [
    'フォーム解析 12/19(5球の平均 ± ばらつき)',
    'お手本との差が大きい項目:',
    '1. 体の前傾(リリース)がお手本より小さい',
    '・前足の膝の伸び(着地→リリース): −4.4 ± 2.0° / お手本 +1.2°',
    '・体の前傾(リリース): 13.5 ± 2.0° / お手本 34.2°',
    '・踏み出し幅(体幹の長さとの比): 2.2 ± 2.0倍 / お手本 2.4倍',
  ].join('\n'));
  assert.match(diagnosisText(dayOf({ [EXT]: 1 }), t), /\)\nお手本との差が大きい項目: なし\n・/);
});

const formDay = (date, mean, files = ['v.mp4']) => ({ date, files, features: { [EXT]: { mean, sd: 2, n: 5 } } });
const plan = (days, diagnoses = [], done = undefined) => planFormDiagnoses({ days, target: null, diagnoses, done });

test('自動の診断: まだの日だけを作る。手で入れてあった日は作らない', () => {
  const days = [formDay('2026-12-12', 1), formDay('2026-12-19', 2)];
  const r = plan(days, [{ id: 7, date: '2026-12-20', observation: '左足で止まれていない\nフォーム解析 12/12(5球の平均 ± ばらつき)\n・…' }]);
  assert.deepEqual(r.create.map((c) => [c.date, c.text, c.video]), [['2026-12-19', diagnosisText(days[1]), 'v.mp4']]);
  assert.deepEqual(r.done, { '2026-12-12': { id: null } });
  assert.deepEqual(plan([days[0]], [], r.done).create, []); // 手で入れたものを消しても作らない
  // 1年前の同じ月日の診断とは取り違えない
  assert.equal(plan([formDay('2027-12-12', 1)], [{ id: 7, date: '2026-12-20', observation: 'フォーム解析 12/12(5球' }]).create.length, 1);
});

test('自動の診断: 解析が増えたら文と動画だけ直し、同じなら何もしない', () => {
  const [a, b] = [formDay('2026-12-19', 2), formDay('2026-12-19', 3, ['v.mp4', 'w.mp4'])];
  const done = { '2026-12-19': { id: 4, text: diagnosisText(a), video: 'v.mp4' } };
  const d = { id: 4, date: '2026-12-19', observation: diagnosisText(a), hypothesis: '自分で書いた仮説', priority: 'high', videoNote: 'v.mp4' };
  assert.deepEqual(plan([a], [d], done), { create: [], update: [], done });
  const r = plan([b], [d], done);
  assert.deepEqual(r.update, [{ ...d, observation: diagnosisText(b), videoNote: 'v.mp4、w.mp4' }]);
  assert.deepEqual(plan([b], r.update, r.done), { create: [], update: [], done: r.done });
});

test('自動の診断: 書き直した文は変えない。削除したものは作り直さない', () => {
  const [a, b] = [formDay('2026-12-19', 2), formDay('2026-12-19', 3)];
  const done = { '2026-12-19': { id: 4, text: diagnosisText(a), video: 'v.mp4' } };
  const edited = { id: 4, date: '2026-12-19', observation: `${diagnosisText(a)}\n自分のメモ`, videoNote: 'v.mp4' };
  assert.deepEqual(plan([b], [edited], done), { create: [], update: [], done });
  assert.deepEqual(plan([b], [], done), { create: [], update: [], done });
});
