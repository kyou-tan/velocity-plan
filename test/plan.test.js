import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  validateGoal, goalToInput, validateMilestone, validatePhase, validateMenuItem,
  nextOrder, moveItem, validateDiagnosis,
} from '../src/logic/plan.js';
import { INITIAL_GOAL } from './helpers/fixtures.mjs';
import { SEED_PHASES } from '../src/seed.js';

const goalInput = (over = {}) => ({ ...goalToInput({ ...INITIAL_GOAL, weightTarget: null, medballTarget: null }), ...over });

test('目標: 入力欄に戻して、そのまま保存すると同じ目標になる', () => {
  const { record, errors } = validateGoal(goalInput());
  assert.deepEqual(errors, {});
  assert.deepEqual(record, { ...INITIAL_GOAL, weightTarget: null, medballTarget: null });
});

test('目標: 日付と球速のチェック', () => {
  assert.match(validateGoal(goalInput({ targetDate: '2026-12-01' })).errors.targetDate, /開始日より後/);
  assert.match(validateGoal(goalInput({ targetKmh: '111' })).errors.targetKmh, /大きく/);
  assert.match(validateGoal(goalInput({ startKmh: '' })).errors.startKmh, /入れて/);
});

test('目標: 練習が止まる期間(空の行は無視、逆順はエラー、日付順に並べる)', () => {
  const r = validateGoal(goalInput({
    pauses: [{ from: '2027-04-29', to: '2027-05-09' }, { from: '', to: '' }, { from: '2027-01-01', to: '2027-01-03' }],
  }));
  assert.deepEqual(r.record.pauses, [{ from: '2027-01-01', to: '2027-01-03' }, { from: '2027-04-29', to: '2027-05-09' }]);
  const bad = validateGoal(goalInput({ pauses: [{ from: '2027-05-09', to: '2027-04-29' }] }));
  assert.match(bad.errors.pause0, /期間1.*以降/);
});

test('目標: 体重・メディシンボールの目標は開始時と目標の組', () => {
  const r = validateGoal(goalInput({ weightStart: '70', weightTarget: '73.5', medballStart: '', medballTarget: '' }));
  assert.deepEqual(r.record.weightTarget, { start: 70, target: 73.5 });
  assert.equal(r.record.medballTarget, null);
  assert.match(validateGoal(goalInput({ weightStart: '70', weightTarget: '' })).errors.weightTarget, /入れて/);
});

test('マイルストーンの手修正は「手動」になる', () => {
  const { record } = validateMilestone({ date: '2026-12-31', kmh: '114', weightKg: '', medballM: '8.5' });
  assert.deepEqual(record, { pitcherId: 'me', date: '2026-12-31', kmh: 114, medballM: 8.5, manual: true });
});

test('段階: 期間の重なりはエラー', () => {
  const p1 = SEED_PHASES[0];
  assert.deepEqual(validatePhase({ ...p1, to: '2027-01-30' }, SEED_PHASES).errors, {});
  assert.match(validatePhase({ ...p1, to: '2027-02-05' }, SEED_PHASES).errors.to, /「2. パワー」と期間が重なっています/);
  assert.match(validatePhase({ ...p1, name: ' ' }, SEED_PHASES).errors.name, /名前/);
});

test('種目: 重さあり・なし、回数は数字か文字', () => {
  const a = validateMenuItem({
    phaseId: 'p2', weekday: '0', order: 1, name: 'ボックスジャンプ', reps: '5', sets: '3', baseKg: '', stepKg: '', stepEveryWeeks: '', maxKg: '', aim: '', perSide: false, note: '',
  });
  assert.deepEqual(a.record, { phaseId: 'p2', weekday: 0, order: 1, name: 'ボックスジャンプ', reps: 5, sets: 3, aim: '', perSide: false });
  const b = validateMenuItem({ phaseId: 'p2', weekday: '2', order: 2, name: 'モビリティ', reps: '10分', sets: '' });
  assert.equal(b.record.reps, '10分');
  const c = validateMenuItem({ id: 7, phaseId: 'p2', weekday: '0', order: 3, name: 'スクワット', reps: '5', sets: '3', baseKg: '90', stepKg: '2.5', stepEveryWeeks: '2', maxKg: '120' });
  assert.equal(c.record.id, 7);
  assert.equal(c.record.stepEveryWeeks, 2);
});

test('種目: 重さがないのに増分や上限はエラー、上限は基準以上', () => {
  assert.match(validateMenuItem({ phaseId: 'p1', weekday: '0', name: 'x', reps: '5', stepKg: '2' }).errors.stepKg, /基準の重さ/);
  assert.match(validateMenuItem({ phaseId: 'p1', weekday: '0', name: 'x', reps: '5', baseKg: '80', maxKg: '70' }).errors.maxKg, /上限/);
  assert.match(validateMenuItem({ phaseId: 'p1', weekday: '0', name: 'x', reps: '' }).errors.reps, /回数/);
});

test('種目の順番: 追加は最後、上下に動かすと 1 から振り直す', () => {
  const items = [
    { id: 1, phaseId: 'p1', weekday: 0, order: 1 },
    { id: 2, phaseId: 'p1', weekday: 0, order: 2 },
    { id: 3, phaseId: 'p1', weekday: 0, order: 5 },
    { id: 4, phaseId: 'p1', weekday: 2, order: 1 },
  ];
  assert.equal(nextOrder(items, 'p1', 0), 6);
  assert.equal(nextOrder(items, 'p2', 0), 1);
  assert.deepEqual(moveItem(items, 3, -1).map((m) => [m.id, m.order]), [[1, 1], [3, 2], [2, 3]]);
  assert.equal(moveItem(items, 1, -1), null);
  assert.equal(moveItem(items, 4, 1), null);
});

test('診断の記録', () => {
  const { record } = validateDiagnosis({ date: '2026-12-12', observation: ' 前足が開く ', hypothesis: '', priority: 'high', videoNote: '' }, '2026-12-12');
  assert.deepEqual(record, { pitcherId: 'me', date: '2026-12-12', observation: '前足が開く', hypothesis: '', priority: 'high' });
  const bad = validateDiagnosis({ date: '2026-12-13', observation: '', priority: 'x' }, '2026-12-12');
  assert.deepEqual(Object.keys(bad.errors).sort(), ['date', 'observation', 'priority']);
});

test('帯: 慎重 < 標準 < 楽観 の順', async () => {
  const { validateBands } = await import('../src/logic/plan.js');
  const { DEFAULT_BANDS } = await import('../src/logic/feasibility.js');
  const ok = validateBands({ cautious: '0.5', standard: '0.9', optimistic: '1.8' }, DEFAULT_BANDS);
  assert.deepEqual(ok.record.map((b) => [b.name, b.label, b.kmhPerMonth]),
    [['cautious', '慎重', 0.5], ['standard', '標準', 0.9], ['optimistic', '楽観', 1.8]]);
  assert.match(validateBands({ cautious: '1', standard: '0.9', optimistic: '1.8' }).errors.standard, /慎重より大きく/);
  assert.match(validateBands({ cautious: '0.5', standard: '2', optimistic: '1.8' }).errors.optimistic, /標準より大きく/);
  assert.match(validateBands({ cautious: '', standard: '0.9', optimistic: '1.8' }).errors.cautious, /入れて/);
  assert.match(validateBands({ cautious: '0', standard: '0.9', optimistic: '1.8' }).errors.cautious, /範囲/);
});
