import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phaseFor, menuFor, formatPrescription, hasWeight } from '../src/logic/menu.js';
import {
  buildExport, parseImport, exportFileName, needsBackupReminder, STORE_NAMES, SCHEMA_VERSION,
} from '../src/logic/backupFormat.js';

const PHASES = [
  { id: 'p1', name: '1. 基礎', from: '2026-12-06', to: '2027-01-31', aim: '' },
  { id: 'p2', name: '2. パワー', from: '2027-02-01', to: '2027-03-28', aim: '' },
];
const ITEMS = [
  { phaseId: 'p1', weekday: 0, order: 2, name: 'バックスクワット', baseKg: 85, reps: 5, sets: 3, perSide: false },
  { phaseId: 'p1', weekday: 0, order: 1, name: '股関節のモビリティ', reps: '8分', perSide: false },
  { phaseId: 'p1', weekday: 2, order: 1, name: 'ベンチプレス', baseKg: 55, reps: 5, sets: 3, perSide: false },
];

test('今日の段階', () => {
  assert.equal(phaseFor('2026-12-05', PHASES), null);
  assert.equal(phaseFor('2026-12-06', PHASES).id, 'p1');
  assert.equal(phaseFor('2027-01-31', PHASES).id, 'p1');
  assert.equal(phaseFor('2027-02-01', PHASES).id, 'p2');
});

test('今日のメニューは段階と曜日で決まり、順番に並ぶ', () => {
  const sun = menuFor('2026-12-06', PHASES, ITEMS);
  assert.deepEqual(sun.items.map((i) => i.name), ['股関節のモビリティ', 'バックスクワット']);
  assert.deepEqual(menuFor('2026-12-08', PHASES, ITEMS).items.map((i) => i.name), ['ベンチプレス']);
  assert.equal(menuFor('2026-12-09', PHASES, ITEMS).items.length, 0);
  assert.equal(menuFor('2027-02-07', PHASES, ITEMS).items.length, 0);
});

test('メニューの表示', () => {
  assert.equal(formatPrescription(ITEMS[0], 85), '85kg・5×3');
  assert.equal(formatPrescription({ reps: 8, sets: 3, perSide: true }, 12), '12kg・8×3 左右(左から)');
  assert.equal(formatPrescription({ reps: '8分' }), '8分');
  assert.equal(hasWeight(ITEMS[0]), true);
  assert.equal(hasWeight(ITEMS[1]), false);
});

test('書き出し → 読み込みで同じデータに戻る', () => {
  const data = {
    goals: [{ pitcherId: 'me', startDate: '2026-12-05', startKmh: 112, pauses: [] }],
    speeds: [{ id: 1, pitcherId: 'me', date: '2026-12-05', kmh: 112, isOfficial: false }],
    meta: [{ key: 'lastExportAt', value: null }],
  };
  const exp = buildExport(data, new Date('2026-12-05T00:00:00Z'));
  assert.equal(exp.schemaVersion, SCHEMA_VERSION);
  assert.equal(exp.exportedAt, '2026-12-05T00:00:00.000Z');
  assert.deepEqual(Object.keys(exp.data), STORE_NAMES);
  const back = parseImport(JSON.stringify(exp));
  for (const name of STORE_NAMES) assert.deepEqual(back.data[name], data[name] ?? []);
});

test('読み込みの検証', () => {
  assert.throws(() => parseImport('not json'), /JSONとして読めません/);
  assert.throws(() => parseImport('{}'), /バックアップではありません/);
  assert.throws(() => parseImport(JSON.stringify({ schemaVersion: 99, data: {} })), /対応していない形式/);
  assert.throws(() => parseImport(JSON.stringify({ schemaVersion: 1, data: { speeds: {} } })), /形が正しくありません/);
});

test('ファイル名に日時', () => {
  assert.equal(exportFileName(new Date(2026, 11, 5, 9, 3)), 'velocity-plan-20261205-0903.json');
});

test('最後の書き出しから7日でお知らせ', () => {
  const now = new Date('2026-12-12T09:00:00Z');
  assert.equal(needsBackupReminder(null, now), true);
  assert.equal(needsBackupReminder('2026-12-05T09:00:01Z', now), false);
  assert.equal(needsBackupReminder('2026-12-05T09:00:00Z', now), true);
});
