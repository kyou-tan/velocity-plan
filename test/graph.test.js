import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  rangeFor, niceTicks, dateTicks, activeMonths, bandLine, forecastLine, forecastText,
  speedChart, bodyChart, medballChart,
} from '../src/logic/graph.js';
import { toDay, fromDay, addDays } from '../src/logic/dates.js';
import { DEFAULT_BANDS } from '../src/logic/feasibility.js';
import { forecast } from '../src/logic/forecast.js';
import { INITIAL_GOAL as GOAL } from './helpers/fixtures.mjs';

const sp = (date, kmh) => ({ pitcherId: 'me', date, kmh, isOfficial: false });

test('期間: 1か月・3か月は今日までの直近、全期間は開始日〜目標日', () => {
  const r1 = rangeFor('1m', '2027-01-15', GOAL);
  assert.equal(fromDay(r1.from), '2026-12-16');
  assert.equal(fromDay(r1.to), '2027-01-15');
  assert.equal(fromDay(rangeFor('3m', '2027-01-15', GOAL).from), '2026-10-16');
  const all = rangeFor('all', '2027-01-15', GOAL, ['2026-11-30']);
  assert.equal(fromDay(all.from), '2026-11-30'); // 開始日より前の記録も入れる
  assert.equal(fromDay(all.to), '2027-05-22');
});

test('切りのよい目盛り', () => {
  assert.deepEqual(niceTicks(111.2, 120, 5).ticks, [110, 112.5, 115, 117.5, 120]);
  assert.deepEqual(niceTicks(68.4, 71.9, 5).ticks, [68, 69, 70, 71, 72]);
  assert.deepEqual(niceTicks(8, 8, 5).ticks, [7, 7.5, 8, 8.5, 9]);
});

test('日付の目盛り: 長い期間は月はじめ、短い期間は週ごと', () => {
  const long = dateTicks(toDay('2026-12-05'), toDay('2027-05-22'));
  assert.deepEqual(long.map((t) => t.label), ['2027年1月', '2月', '3月', '4月', '5月']);
  const short = dateTicks(toDay('2026-12-01'), toDay('2026-12-31'));
  assert.deepEqual(short.map((t) => t.label), ['12/1', '12/8', '12/15', '12/22', '12/29']);
  const mid = dateTicks(toDay('2026-12-05'), toDay('2027-01-20'));
  assert.deepEqual(mid.map((t) => t.label), ['12/5', '12/19', '1/2', '1/16']);
});

test('帯の線: 開始時の球速から伸び、練習が止まる期間は横ばい', () => {
  assert.equal(activeMonths(GOAL, '2026-12-05'), 0);
  const std = DEFAULT_BANDS[1];
  const line = bandLine(GOAL, std, { from: toDay('2026-12-01'), to: toDay('2027-06-30') });
  assert.equal(fromDay(line[0].x), '2026-12-05');
  assert.equal(line[0].y, 112);
  assert.equal(fromDay(line.at(-1).x), '2027-05-22');
  const at = (d) => line.find((p) => p.x === toDay(d)).y;
  assert.ok(Math.abs(at('2027-01-04') - (112 + 0.83 * 30 / 30.44)) < 1e-9);
  assert.equal(at('2027-04-28') < at('2027-04-29') || at('2027-04-28') === at('2027-04-29'), true);
  assert.equal(at('2027-04-29'), at('2027-05-09')); // 止まる期間は伸びない
  // 楽観の線は目標日に 120 を超える(初期目標は「きつめ」)
  const opt = bandLine(GOAL, DEFAULT_BANDS[2], { from: toDay('2026-12-01'), to: toDay('2027-06-30') });
  assert.ok(opt.at(-1).y > 120);
});

test('予測線と文言', () => {
  const speeds = [sp('2026-12-05', 112), sp('2026-12-12', 112.5), sp('2026-12-19', 113)];
  const fc = forecast(speeds, GOAL.targetDate, GOAL.targetKmh);
  const line = forecastLine(fc, { from: toDay('2026-12-10'), to: toDay('2026-12-31') });
  assert.equal(fromDay(line[0].x), '2026-12-10');
  assert.equal(fromDay(line[1].x), '2026-12-31');
  assert.match(forecastText(fc, speeds, GOAL), /このペースだと 2027年\d+月\d+日に到達/);
  assert.match(forecastText(null, speeds.slice(0, 2), GOAL), /3件以上.*今 2件/);
  const flat = [sp('2026-12-05', 113), sp('2026-12-12', 112), sp('2026-12-19', 111)];
  assert.match(forecastText(forecast(flat, GOAL.targetDate, 120), flat, GOAL), /届かない/);
  const done = [sp('2026-12-05', 119), sp('2026-12-12', 120), sp('2026-12-19', 121)];
  assert.match(forecastText(forecast(done, GOAL.targetDate, 120), done, GOAL), /すでに/);
  const slow = [sp('2026-12-05', 112), sp('2026-12-12', 112.1), sp('2026-12-19', 112.2)];
  assert.match(forecastText(forecast(slow, GOAL.targetDate, 120), slow, GOAL), /本番より後/);
});

test('球速のグラフのデータ', () => {
  const ms = [{ date: '2026-12-31', kmh: 113.8 }, { date: '2027-01-31', kmh: 115.8 }];
  const c = speedChart({ goal: GOAL, bands: DEFAULT_BANDS, milestones: ms, speeds: [sp('2026-12-20', 112.6)] },
    rangeFor('1m', '2027-01-10', GOAL));
  assert.deepEqual(c.points.map((p) => p.y), [112.6]);
  assert.deepEqual(c.milestones.map((m) => m.date), ['2026-12-31']); // 期間外の 1/31 は出さない
  assert.equal(c.bands.length, 3);
  assert.equal(c.forecast, null);
});

test('体重のグラフ: 家とジムは別の系列、7日平均はデータ不足を null に', () => {
  const home = [0, 1, 2, 3, 4, 5].map((i) => ({ date: addDays('2026-12-01', i), weightKg: 70, fatPct: 15, device: 'home' }));
  const gym = [{ date: '2026-12-03', weightKg: 71, device: 'gym' }];
  const c = bodyChart({ bodies: [...home, ...gym], milestones: [] }, rangeFor('all', '2026-12-06', GOAL, home.map((r) => r.date)));
  assert.deepEqual(c.series.map((s) => s.id), ['home-weight', 'home-lean', 'gym-weight']); // ジムは体脂肪なし
  const hw = c.series[0];
  assert.deepEqual(hw.line.map((p) => p.y), [null, null, null, null, 70, 70]);
  assert.equal(c.series[1].line.at(-1).y, 59.5);
  assert.equal(hw.raw.length, 6);
  assert.equal(c.insufficient, false);
  const few = bodyChart({ bodies: home.slice(0, 3), milestones: [] }, rangeFor('all', '2026-12-06', GOAL, ['2026-12-01']));
  assert.equal(few.insufficient, true);
});

test('メディシンボールのグラフ', () => {
  const c = medballChart({
    medballs: [{ date: '2026-12-12', distanceM: 8.6 }],
    milestones: [{ date: '2026-12-31', kmh: 113.8 }, { date: '2027-01-31', kmh: 115.8, medballM: 9 }],
  }, rangeFor('all', '2026-12-12', GOAL));
  assert.deepEqual(c.points.map((p) => p.y), [8.6]);
  assert.deepEqual(c.milestones.map((m) => m.y), [9]);
});
