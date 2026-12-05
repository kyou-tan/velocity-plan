import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  toDay, fromDay, addDays, diffDays, weekdayOf, pausedDaysBetween, monthEndOf, monthEndsUntil, localDateStr,
} from '../src/logic/dates.js';

test('日番号との相互変換', () => {
  assert.equal(fromDay(toDay('2026-12-05')), '2026-12-05');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2027-03-01', -1), '2027-02-28');
  assert.equal(diffDays('2026-12-05', '2027-05-22'), 168);
});

test('曜日(0=日)', () => {
  assert.equal(weekdayOf('2026-12-05'), 6); // 土
  assert.equal(weekdayOf('2026-12-06'), 0); // 日
  assert.equal(weekdayOf('2027-05-22'), 6); // 土
});

test('練習が止まる日数は両端を含み、重なりを二重に数えない', () => {
  const pauses = [{ from: '2027-04-29', to: '2027-05-09' }];
  assert.equal(pausedDaysBetween('2026-12-05', '2027-05-22', pauses), 11);
  const overlap = [...pauses, { from: '2027-05-08', to: '2027-05-10' }];
  assert.equal(pausedDaysBetween('2026-12-05', '2027-05-22', overlap), 12);
  assert.equal(pausedDaysBetween('2026-12-05', '2027-05-01', pauses), 3);
});

test('月末と区切り', () => {
  assert.equal(monthEndOf('2027-02-10'), '2027-02-28');
  assert.equal(monthEndOf('2028-02-10'), '2028-02-29');
  assert.deepEqual(monthEndsUntil('2026-12-05', '2027-05-22'), [
    '2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30', '2027-05-22',
  ]);
  // 目標日が月末なら重複させない / 開始日が月末ならその日は入れない
  assert.deepEqual(monthEndsUntil('2026-12-31', '2027-02-28'), ['2027-01-31', '2027-02-28']);
});

test('ローカル日付の文字列', () => {
  assert.equal(localDateStr(new Date(2026, 11, 5, 23, 59)), '2026-12-05');
});
