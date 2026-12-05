import { test } from 'node:test';
import assert from 'node:assert/strict';
import { targetKg, reducedKg, weekIndex } from '../src/logic/weights.js';

const PHASE = { id: 'p1', from: '2026-12-06', to: '2027-01-31' }; // 日曜はじまり
const SQUAT = { phaseId: 'p1', weekday: 0, name: 'バックスクワット', baseKg: 85, stepKg: 2.5, stepEveryWeeks: 1, maxKg: 140 };
const BULGARIAN = { phaseId: 'p1', weekday: 0, name: 'ブルガリアンスクワット', baseKg: 12, stepKg: 2, stepEveryWeeks: 2 };
const DRILL = { phaseId: 'p1', weekday: 0, name: '前足ブレーキ・ドリル', reps: 5, sets: 3 };

const heavy = (date) => ({ pitcherId: 'me', date, done: true, tooHeavy: true });

test('週の数え方', () => {
  assert.equal(weekIndex(PHASE.from, '2026-12-06'), 0);
  assert.equal(weekIndex(PHASE.from, '2026-12-12'), 0);
  assert.equal(weekIndex(PHASE.from, '2026-12-13'), 1);
});

test('毎週 +2.5kg', () => {
  assert.equal(targetKg(SQUAT, PHASE, '2026-12-06'), 85);
  assert.equal(targetKg(SQUAT, PHASE, '2026-12-13'), 87.5);
  assert.equal(targetKg(SQUAT, PHASE, '2026-12-20'), 90);
});

test('2週ごとに +2kg', () => {
  const at = (d) => targetKg(BULGARIAN, PHASE, d);
  assert.deepEqual(
    ['2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27', '2027-01-03'].map(at),
    [12, 12, 14, 14, 16],
  );
});

test('上限で頭打ち', () => {
  const item = { ...SQUAT, baseKg: 139 };
  assert.equal(targetKg(item, PHASE, '2026-12-13'), 140);
  assert.equal(targetKg(item, PHASE, '2026-12-20'), 140);
});

test('受け入れ条件: 「重すぎた」の翌週は目標の重さが増えない', () => {
  const checks = [heavy('2026-12-13')]; // 第1週(87.5kg)で重すぎた
  assert.equal(targetKg(SQUAT, PHASE, '2026-12-13', checks), 87.5);
  assert.equal(targetKg(SQUAT, PHASE, '2026-12-20', checks), 87.5); // 据え置き
  assert.equal(targetKg(SQUAT, PHASE, '2026-12-27', checks), 90); // その次から再開
});

test('2週ごとの種目でも「重すぎた」の翌週は数えを進めない', () => {
  const checks = [heavy('2026-12-13')];
  const at = (d) => targetKg(BULGARIAN, PHASE, d, checks);
  // 本来は第2週で増えるところ、据え置きで1週遅れて第3週で増える
  assert.deepEqual(['2026-12-20', '2026-12-27', '2027-01-03', '2027-01-10'].map(at), [12, 14, 14, 16]);
});

test('2週連続で「重すぎた」なら約10%下げ(2.5kg単位で切り下げ)、新しい基準にする', () => {
  const checks = [heavy('2026-12-13'), heavy('2026-12-20')];
  assert.equal(targetKg(SQUAT, PHASE, '2026-12-20', checks), 87.5); // 1回目の翌週は据え置き
  assert.equal(targetKg(SQUAT, PHASE, '2026-12-27', checks), 77.5); // 87.5×0.9=78.75 → 77.5
  assert.equal(targetKg(SQUAT, PHASE, '2027-01-03', checks), 80); // 新しい基準から再開
});

test('ほかの曜日の「重すぎた」は関係しない', () => {
  const checks = [heavy('2026-12-15')]; // 火曜
  assert.equal(targetKg(SQUAT, PHASE, '2026-12-20', checks), 90);
});

test('重さを持たない種目は null', () => {
  assert.equal(targetKg(DRILL, PHASE, '2026-12-20'), null);
});

test('約10%下げる計算', () => {
  assert.equal(reducedKg(85), 75); // 76.5
  assert.equal(reducedKg(12), 10); // 10.8
  assert.equal(reducedKg(6), 5); // 5.4
  assert.equal(reducedKg(55), 47.5); // 49.5
  assert.equal(reducedKg(2), 2);
});
