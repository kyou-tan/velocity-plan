import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  compareSpeed, compareWeight, compareMedball, nextMilestone, lastPassedMilestone, speedStatus,
} from '../src/logic/compare.js';
import { addDays } from '../src/logic/dates.js';

const MS = { pitcherId: 'me', date: '2026-12-31', kmh: 113.8, weightKg: 71, medballM: 8.5, manual: false };
const sp = (date, kmh) => ({ pitcherId: 'me', date, kmh });

test('球速: 区切りの日を含む直前7日以内の最高球速で判定', () => {
  assert.equal(compareSpeed(MS, [sp('2026-12-26', 114)]).status, 'achieved');
  assert.equal(compareSpeed(MS, [sp('2026-12-25', 114), sp('2026-12-31', 113)]).status, 'achieved');
  assert.equal(compareSpeed(MS, [sp('2026-12-31', 113.7)]).status, 'behind');
  // 7日より前・区切りの後は使わない
  assert.equal(compareSpeed(MS, [sp('2026-12-24', 115), sp('2027-01-01', 115)]).status, 'unmeasured');
});

test('体重: 7日平均で判定(データ不足は未計測)', () => {
  const recs = [0, 1, 2, 3, 4].map((i) => ({ date: addDays('2026-12-27', i), weightKg: 71.2, device: 'home' }));
  assert.equal(compareWeight(MS, recs).status, 'achieved');
  assert.equal(compareWeight(MS, recs, 'down').status, 'behind');
  assert.equal(compareWeight(MS, recs.slice(0, 4)).status, 'unmeasured');
  assert.equal(compareWeight({ ...MS, weightKg: undefined }, recs), null);
});

test('メディシンボール', () => {
  assert.equal(compareMedball(MS, [{ date: '2026-12-26', distanceM: 8.6 }]).status, 'achieved');
  assert.equal(compareMedball(MS, [{ date: '2026-12-26', distanceM: 8.4 }]).status, 'behind');
  assert.equal(compareMedball(MS, []).status, 'unmeasured');
});

test('次のマイルストーン・過ぎたマイルストーン', () => {
  const list = [{ date: '2027-01-31' }, { date: '2026-12-31' }];
  assert.equal(nextMilestone(list, '2026-12-31').date, '2026-12-31');
  assert.equal(nextMilestone(list, '2027-01-01').date, '2027-01-31');
  assert.equal(nextMilestone(list, '2027-02-01'), null);
  assert.equal(lastPassedMilestone(list, '2026-12-31'), null);
  assert.equal(lastPassedMilestone(list, '2027-01-01').date, '2026-12-31');
});

test('ホームの判定: 順調 / 遅れ / 未計測', () => {
  const list = [MS];
  assert.equal(speedStatus(list, [], '2026-12-20').status, 'onTrack'); // まだ区切り前
  assert.equal(speedStatus(list, [sp('2026-12-30', 114)], '2027-01-01').status, 'onTrack');
  assert.equal(speedStatus(list, [sp('2026-12-30', 113)], '2027-01-01').status, 'behind');
  assert.equal(speedStatus(list, [], '2027-01-01').status, 'unmeasured');
});
