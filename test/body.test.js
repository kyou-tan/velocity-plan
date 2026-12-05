import { test } from 'node:test';
import assert from 'node:assert/strict';
import { leanMass, rollingAverage, averageSeries, splitByDevice, FIELDS } from '../src/logic/body.js';
import { addDays } from '../src/logic/dates.js';

const b = (date, weightKg, fatPct, device = 'home') => ({ pitcherId: 'me', date, weightKg, fatPct, device });

test('除脂肪体重', () => {
  assert.ok(Math.abs(leanMass(70, 15) - 59.5) < 1e-9);
  assert.equal(leanMass(70, null), null);
  assert.equal(leanMass(70, undefined), null);
});

test('7日平均: 5日以上で平均、未満はデータ不足', () => {
  const five = [0, 1, 2, 3, 4].map((i) => b(addDays('2026-12-01', i), 70 + i));
  const r = rollingAverage(five, '2026-12-07');
  assert.equal(r.insufficient, false);
  assert.equal(r.days, 5);
  assert.equal(r.value, 72);
  // 12-08 から見ると直近7日(12-02〜12-08)は4日分 → データ不足
  const r2 = rollingAverage(five, '2026-12-08');
  assert.equal(r2.insufficient, true);
  assert.equal(r2.value, null);
});

test('同じ日の複数記録は1日分として平均', () => {
  const recs = [0, 1, 2, 3, 4].map((i) => b(addDays('2026-12-01', i), 70));
  recs.push(b('2026-12-01', 72));
  const r = rollingAverage(recs, '2026-12-05');
  assert.equal(r.days, 5);
  assert.ok(Math.abs(r.value - (71 + 70 * 4) / 5) < 1e-9);
});

test('除脂肪体重の7日平均(体脂肪率なしの日は数えない)', () => {
  const recs = [0, 1, 2, 3, 4].map((i) => b(addDays('2026-12-01', i), 70, 10));
  recs.push(b('2026-12-06', 70, null));
  const r = rollingAverage(recs, '2026-12-06', FIELDS.lean);
  assert.equal(r.days, 5);
  assert.ok(Math.abs(r.value - 63) < 1e-9);
});

test('家とジムは混ぜない', () => {
  const recs = [b('2026-12-01', 70, null, 'home'), b('2026-12-01', 72, null, 'gym')];
  const { home, gym } = splitByDevice(recs);
  assert.equal(home.length, 1);
  assert.equal(gym.length, 1);
  assert.equal(home[0].weightKg, 70);
});

test('グラフ用の系列', () => {
  const recs = [0, 1, 2, 3, 4, 5].map((i) => b(addDays('2026-12-01', i), 70));
  const s = averageSeries(recs);
  assert.equal(s.length, 6);
  assert.equal(s[3].value, null);
  assert.equal(s[4].value, 70);
});
