import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseNumber, dateError, validateSpeed, validateBody, validateMedball, sortRecent, shortDate,
} from '../src/logic/records.js';

const TODAY = '2026-12-12';

test('数字の読み取り(全角・カンマも可)', () => {
  assert.equal(parseNumber('112.5'), 112.5);
  assert.equal(parseNumber(' １１２．５ '), 112.5);
  assert.equal(parseNumber('112,5'), 112.5);
  assert.equal(parseNumber('.5'), 0.5);
  assert.equal(parseNumber(''), null);
  assert.equal(parseNumber('  '), null);
  assert.ok(Number.isNaN(parseNumber('abc')));
  assert.ok(Number.isNaN(parseNumber('11.2.3')));
});

test('日付のチェック', () => {
  assert.equal(dateError('2026-12-12', TODAY), null);
  assert.match(dateError('', TODAY), /入れて/);
  assert.match(dateError('2026-02-30', TODAY), /正しくありません/);
  assert.match(dateError('2026-12-13', TODAY), /今日より後/);
});

test('球速: 日付と最高球速だけで保存できる', () => {
  const { record, errors } = validateSpeed({ date: TODAY, kmh: '113.46' }, TODAY);
  assert.deepEqual(errors, {});
  assert.deepEqual(record, { pitcherId: 'me', date: TODAY, kmh: 113.5, isOfficial: false });
});

test('球速: 本番計測でなければ追加の項目は保存しない', () => {
  const { record } = validateSpeed({ date: TODAY, kmh: '112', isOfficial: false, warmup: 'x', pitches: '30' }, TODAY);
  assert.equal(record.warmup, undefined);
  assert.equal(record.pitches, undefined);
});

test('球速: 本番計測の項目', () => {
  const { record } = validateSpeed({
    date: TODAY, kmh: '118', isOfficial: true, warmup: ' キャッチボール15分 ', gunPosition: '捕手の後ろ', pitches: '25', note: '',
  }, TODAY);
  assert.deepEqual(record, {
    pitcherId: 'me', date: TODAY, kmh: 118, isOfficial: true, warmup: 'キャッチボール15分', gunPosition: '捕手の後ろ', pitches: 25,
  });
  assert.match(validateSpeed({ date: TODAY, kmh: '118', isOfficial: true, pitches: '2.5' }, TODAY).errors.pitches, /整数/);
});

test('球速: 空・数字でない・範囲外はエラー', () => {
  assert.match(validateSpeed({ date: TODAY, kmh: '' }, TODAY).errors.kmh, /入れて/);
  assert.match(validateSpeed({ date: TODAY, kmh: 'はやい' }, TODAY).errors.kmh, /数字/);
  assert.match(validateSpeed({ date: TODAY, kmh: '1125' }, TODAY).errors.kmh, /40〜200km\/h/);
  assert.equal(validateSpeed({ date: TODAY, kmh: '' }, TODAY).record, null);
});

test('体組成: 体脂肪率は任意、機械は家かジム', () => {
  const a = validateBody({ date: TODAY, weightKg: '70.35', fatPct: '', device: 'home' }, TODAY);
  assert.deepEqual(a.record, { pitcherId: 'me', date: TODAY, weightKg: 70.35, device: 'home' });
  const b = validateBody({ date: TODAY, weightKg: '70', fatPct: '15.25', device: 'gym' }, TODAY);
  assert.equal(b.record.fatPct, 15.3);
  assert.match(validateBody({ date: TODAY, weightKg: '70', device: 'x' }, TODAY).errors.device, /選んで/);
  assert.match(validateBody({ date: TODAY, weightKg: '7', device: 'home' }, TODAY).errors.weightKg, /30〜200kg/);
});

test('メディシンボール: 距離は必須、速度は任意', () => {
  const a = validateMedball({ date: TODAY, distanceM: '8.6', speedKmh: '', method: 'mark', ballKg: '3' }, TODAY);
  assert.deepEqual(a.record, { pitcherId: 'me', date: TODAY, distanceM: 8.6, method: 'mark', ballKg: 3 });
  assert.match(validateMedball({ date: TODAY, distanceM: '', method: 'mark', ballKg: '3' }, TODAY).errors.distanceM, /入れて/);
  assert.match(validateMedball({ date: TODAY, distanceM: '8', method: 'x', ballKg: '3' }, TODAY).errors.method, /選んで/);
  assert.match(validateMedball({ date: TODAY, distanceM: '8', method: 'eye', ballKg: '' }, TODAY).errors.ballKg, /入れて/);
});

test('最近の記録は新しい順', () => {
  const list = [
    { id: 1, date: '2026-12-05' }, { id: 3, date: '2026-12-06' }, { id: 2, date: '2026-12-06' }, { id: 4, date: '2026-12-01' },
  ];
  assert.deepEqual(sortRecent(list).map((r) => r.id), [3, 2, 1, 4]);
});

test('日付の短い表示', () => {
  assert.equal(shortDate('2026-12-05', TODAY), '12/5(土)');
  assert.equal(shortDate('2027-01-03', TODAY), '2027/1/3(日)');
});
