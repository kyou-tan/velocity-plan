import { test } from 'node:test';
import assert from 'node:assert/strict';
import { forecast, linearFit } from '../src/logic/forecast.js';
import { addDays } from '../src/logic/dates.js';

const sp = (date, kmh) => ({ pitcherId: 'me', date, kmh });

test('最小二乗法', () => {
  const fit = linearFit([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }]);
  assert.ok(Math.abs(fit.slope - 2) < 1e-12);
  assert.ok(Math.abs(fit.intercept - 1) < 1e-12);
  assert.equal(linearFit([{ x: 1, y: 1 }, { x: 1, y: 2 }]), null);
});

test('3件未満なら表示しない', () => {
  assert.equal(forecast([sp('2026-12-05', 112), sp('2026-12-12', 113)], '2027-05-22', 120), null);
});

test('届く日を出す', () => {
  // 7日ごとに +0.5 → 1日あたり 1/14
  const speeds = [sp('2026-12-05', 112), sp('2026-12-12', 112.5), sp('2026-12-19', 113)];
  const f = forecast(speeds, '2027-05-22', 120);
  assert.ok(Math.abs(f.slope - 1 / 14) < 1e-9);
  // 8km/h 伸びるのに 112日
  assert.equal(f.reachDate, addDays('2026-12-05', 112));
  assert.equal(f.to.date, '2027-05-22');
  assert.ok(Math.abs(f.from.kmh - 112) < 1e-9);
});

test('下向き・横ばいなら届かない', () => {
  const flat = [sp('2026-12-05', 112), sp('2026-12-12', 112), sp('2026-12-19', 112)];
  assert.equal(forecast(flat, '2027-05-22', 120).reachDate, null);
  const down = [sp('2026-12-05', 113), sp('2026-12-12', 112), sp('2026-12-19', 111)];
  assert.equal(forecast(down, '2027-05-22', 120).reachDate, null);
});

test('直近8件だけを使う(順不同でもよい)', () => {
  const old = [sp('2026-10-01', 100), sp('2026-10-02', 100)];
  const recent = Array.from({ length: 8 }, (_, i) => sp(addDays('2026-12-01', i * 7), 112 + i * 0.5));
  const f = forecast([...recent.reverse(), ...old], '2027-05-22', 120);
  assert.ok(Math.abs(f.slope - 0.5 / 7) < 1e-9);
  assert.equal(f.from.date, '2026-12-01');
});
