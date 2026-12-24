import { test } from 'node:test';
import assert from 'node:assert/strict';
import { speedCandidates } from '../src/logic/formAnalyzer.js';

const today = '2026-12-24';
// 端末のローカル時刻で作る(どのタイムゾーンでも同じ結果になる)
const at = (y, m, d, hh = 12) => new Date(y, m - 1, d, hh).toISOString();
const a = (recordedAt, speedKmh, extra = {}) => ({ motion: 'pitching', createdAt: at(2026, 12, 23), recordedAt, speedKmh, ...extra });

test('球速を入れた投球だけを、新しい順に出す', () => {
  const analyses = [
    a(at(2026, 12, 12), 112.5),
    a(at(2026, 12, 19), 113.4),
    a(at(2026, 12, 20), null),
    a(at(2026, 12, 20), 95, { motion: 'batting' }),
  ];
  assert.deepEqual(speedCandidates({ analyses, today }), [
    { date: '2026-12-19', kmh: 113.4 },
    { date: '2026-12-12', kmh: 112.5 },
  ]);
});

test('同じ日に何本もあれば、その日の最高だけ', () => {
  const analyses = [a(at(2026, 12, 19, 9), 111), a(at(2026, 12, 19, 10), 114), a(at(2026, 12, 19, 11), 112)];
  assert.deepEqual(speedCandidates({ analyses, today }), [{ date: '2026-12-19', kmh: 114 }]);
});

test('日付は端末のローカル時刻で決める(朝早くても前の日にならない)', () => {
  assert.equal(speedCandidates({ analyses: [a(at(2026, 12, 19, 0), 113)], today })[0].date, '2026-12-19');
  assert.equal(speedCandidates({ analyses: [a(at(2026, 12, 19, 23), 113)], today })[0].date, '2026-12-19');
});

test('その日に同じか速い記録があれば出さない。遅い記録だけなら出す', () => {
  const analyses = [a(at(2026, 12, 19), 113)];
  const one = (kmh, date = '2026-12-19') => speedCandidates({ analyses, speeds: [{ date, kmh }], today }).length;
  assert.equal(one(113), 0);
  assert.equal(one(114), 0);
  assert.equal(one(112), 1);
  assert.equal(one(114, '2026-12-18'), 1);
});

test('取り込んだ・取り込まないと決めたものは出さない。あとから速い球速が入れば、また出す', () => {
  const handled = { '2026-12-19': 113 };
  assert.deepEqual(speedCandidates({ analyses: [a(at(2026, 12, 19), 113)], handled, today }), []);
  assert.deepEqual(speedCandidates({ analyses: [a(at(2026, 12, 19), 115)], handled, today }), [{ date: '2026-12-19', kmh: 115 }]);
});

test('撮影日時がなければ作成日時、motion がなければ投球とみなす', () => {
  assert.deepEqual(speedCandidates({ analyses: [a(null, 112, { motion: undefined })], today }), [{ date: '2026-12-23', kmh: 112 }]);
});

test('今日より後の日付・範囲の外の球速・壊れた日時は出さない', () => {
  const analyses = [a(at(2026, 12, 25), 113), a(at(2026, 12, 19), 1130), a('不明', 113), null];
  assert.deepEqual(speedCandidates({ analyses, today }), []);
  assert.deepEqual(speedCandidates({ analyses: undefined, today }), []);
});
