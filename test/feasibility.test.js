import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BANDS, effectiveMonths, requiredPace, judgeLevel, reachDate, assessGoal,
} from '../src/logic/feasibility.js';
import { diffDays } from '../src/logic/dates.js';
import { INITIAL_GOAL } from './helpers/fixtures.mjs';

test('初期目標の有効期間と必要ペース', () => {
  // (168 − 11) ÷ 30.44
  assert.ok(Math.abs(effectiveMonths(INITIAL_GOAL) - 157 / 30.44) < 1e-9);
  assert.ok(Math.abs(requiredPace(INITIAL_GOAL) - 8 / (157 / 30.44)) < 1e-9);
});

test('受け入れ条件: 初期目標は「きつめ」', () => {
  const r = assessGoal(INITIAL_GOAL);
  assert.equal(r.level, 'tight');
  assert.equal(r.label, 'きつめ');
});

test('判定の境界', () => {
  assert.equal(judgeLevel(0.83, DEFAULT_BANDS), 'realistic');
  assert.equal(judgeLevel(0.84, DEFAULT_BANDS), 'tight');
  assert.equal(judgeLevel(1.75, DEFAULT_BANDS), 'tight');
  assert.equal(judgeLevel(1.76, DEFAULT_BANDS), 'unrealistic');
});

test('帯を変えると判定も変わる', () => {
  const bands = DEFAULT_BANDS.map((b) => (b.name === 'optimistic' ? { ...b, kmhPerMonth: 1.2 } : b));
  assert.equal(assessGoal(INITIAL_GOAL, bands).level, 'unrealistic');
});

test('提案日: 止まる期間を飛ばして届く日', () => {
  // 楽観 1.75: 8 ÷ 1.75 × 30.44 = 139.15…日 → 140日目。止まる期間より前に届く
  const opt = reachDate(INITIAL_GOAL, 1.75);
  assert.equal(diffDays(INITIAL_GOAL.startDate, opt), 140);
  // 標準 0.83: 293.4…日 → 294日分の練習日 + 止まる11日
  const std = reachDate(INITIAL_GOAL, 0.83);
  assert.equal(diffDays(INITIAL_GOAL.startDate, std), 294 + 11);
  assert.equal(std, '2027-10-06');
});

test('非現実的なら標準・楽観の提案日が目標日より後になる', () => {
  const goal = { ...INITIAL_GOAL, targetKmh: 125 };
  const r = assessGoal(goal);
  assert.equal(r.level, 'unrealistic');
  assert.ok(r.suggestions.optimistic > goal.targetDate);
  assert.ok(r.suggestions.standard > r.suggestions.optimistic);
});

test('すでに届いている / ペース0', () => {
  assert.equal(reachDate({ ...INITIAL_GOAL, targetKmh: 112 }, 1), INITIAL_GOAL.startDate);
  assert.equal(reachDate(INITIAL_GOAL, 0), null);
});
