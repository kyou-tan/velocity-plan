import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  shiftMonth, monthBounds, pickMonth, monthWeeks, phaseTones, dayPlan, cellLabel, weekPattern,
} from '../src/logic/calendar.js';
import { buildSeed, SEED_PHASES, SEED_GOAL } from '../src/seed.js';

const seed = buildSeed(new Date('2026-12-05T12:00:00Z'));
const data = { goal: seed.goals[0], phases: seed.phases, menuItems: seed.menuItems, milestones: seed.milestones, checks: [] };
const TODAY = '2026-12-06';

test('月をずらす(年をまたぐ)', () => {
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(shiftMonth('2027-01', -1), '2026-12');
  assert.equal(shiftMonth('2027-05', -5), '2026-12');
});

test('見られる月は開始〜本番の月、範囲の外や変な指定は端か今月', () => {
  const b = monthBounds(SEED_GOAL, TODAY);
  assert.deepEqual(b, { first: '2026-12', last: '2027-05' });
  assert.equal(pickMonth('2027-02', b, TODAY), '2027-02');
  assert.equal(pickMonth('', b, TODAY), '2026-12');
  assert.equal(pickMonth('abc', b, TODAY), '2026-12');
  assert.equal(pickMonth('2027-09', b, TODAY), '2027-05');
  assert.equal(pickMonth('2025-01', b, TODAY), '2026-12');
  assert.deepEqual(monthBounds(SEED_GOAL, '2027-06-01'), { first: '2026-12', last: '2027-06' });
});

test('月の日付は日曜はじまりで7日ずつ', () => {
  const w = monthWeeks('2026-12'); // 12/1 は火曜
  assert.equal(w.length, 5);
  assert.deepEqual(w[0], [null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
  assert.deepEqual(w[4], ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', null, null]);
  assert.equal(monthWeeks('2027-02').flat().filter(Boolean).length, 28);
});

test('段階の色: 日付順に1〜4、練習が止まる期間だけの段階は色なし', () => {
  assert.deepEqual(phaseTones(SEED_PHASES, SEED_GOAL.pauses), { p1: 1, p2: 2, p3: 3, gw: 0, p4: 4 });
});

test('その日にやること: 種目・休み・休止・未定・本番・マイルストーン', () => {
  const sun = dayPlan('2026-12-06', data, TODAY);
  assert.equal(sun.phase.id, 'p1');
  assert.equal(sun.items.length, 6);
  assert.equal(sun.items[1].text, '85kg・5×3');
  assert.equal(cellLabel(sun), '6種目');
  assert.equal(sun.isToday, true);

  assert.equal(cellLabel(dayPlan('2026-12-09', data, TODAY)), '休み'); // 水曜
  assert.equal(cellLabel(dayPlan('2027-02-07', data, TODAY)), '未定'); // 2. パワーはまだメニューなし
  assert.equal(cellLabel(dayPlan('2027-05-01', data, TODAY)), '休止'); // GW
  const last = dayPlan('2027-05-22', data, TODAY);
  assert.equal(last.isTarget, true);
  assert.equal(cellLabel(last), '本番');
  assert.equal(last.milestone.kmh, 120);
  assert.equal(dayPlan('2026-12-31', data, TODAY).milestone.kmh, 113.8);
  assert.equal(cellLabel(dayPlan('2026-12-05', data, TODAY)), ''); // 段階が始まる前
});

test('先の週の重さは増えていき、「重すぎた」の翌週は据え置き', () => {
  assert.equal(dayPlan('2026-12-13', data, TODAY).items[1].text, '87.5kg・5×3');
  const heavy = { ...data, checks: [{ pitcherId: 'me', date: '2026-12-06', done: true, tooHeavy: true }] };
  const p = dayPlan('2026-12-13', heavy, TODAY);
  assert.equal(p.items[1].text, '85kg・5×3');
  assert.equal(dayPlan('2026-12-06', heavy, TODAY).check.tooHeavy, true);
});

test('段階の1週間', () => {
  const w = weekPattern(SEED_PHASES[0], seed.menuItems);
  assert.equal(w[0].label, '日');
  assert.equal(w[0].names.length, 6);
  assert.deepEqual(w[3].names, []); // 水曜は休み
  assert.deepEqual(w[6].names, ['前足ブレーキ・ドリル(シャドー)', '投球', 'メディシンボール投げ']);
});
