import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateMilestones, dayWeight } from '../src/logic/milestones.js';
import { toDay } from '../src/logic/dates.js';
import { INITIAL_GOAL } from './helpers/fixtures.mjs';

test('受け入れ条件: 検証用マイルストーン値が一致する', () => {
  const ms = generateMilestones(INITIAL_GOAL);
  assert.deepEqual(
    ms.map((m) => [m.date, m.kmh]),
    [
      ['2026-12-31', 113.8],
      ['2027-01-31', 115.8],
      ['2027-02-28', 117.3],
      ['2027-03-31', 118.6],
      ['2027-04-30', 119.7],
      ['2027-05-22', 120.0],
    ],
  );
  for (const m of ms) {
    assert.equal(m.pitcherId, 'me');
    assert.equal(m.manual, false);
    assert.equal('weightKg' in m, false);
    assert.equal('medballM' in m, false);
  }
});

test('重み: 開始日1.5 → 目標日0.5、止まる日は0', () => {
  const s = toDay('2026-12-05');
  const t = toDay('2027-05-22');
  const p = INITIAL_GOAL.pauses;
  assert.equal(dayWeight(s, s, t, p), 1.5);
  assert.equal(dayWeight(t, s, t, p), 0.5);
  assert.equal(dayWeight(toDay('2027-05-01'), s, t, p), 0);
});

test('体重・メディシンボールの目標があれば同じ配分で並べる', () => {
  const goal = {
    ...INITIAL_GOAL,
    weightTarget: { start: 70, target: 74 },
    medballTarget: { start: 8, target: 10 },
  };
  const ms = generateMilestones(goal);
  // 球速の進み具合 (113.8−112)/8 とほぼ同じ割合
  assert.equal(ms[0].weightKg, 70.9);
  assert.equal(ms[0].medballM, 8.5);
  assert.equal(ms.at(-1).weightKg, 74);
  assert.equal(ms.at(-1).medballM, 10);
});

test('止まる期間がなくても最後は目標値', () => {
  const ms = generateMilestones({ ...INITIAL_GOAL, pauses: [] });
  assert.equal(ms.at(-1).kmh, 120);
  // 前半ほど伸びる配分なので、最初の月は直線配分より大きい
  assert.ok(ms[0].kmh > 112 + 8 * (26 / 168));
});
