import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  currentSpeed, currentWeight, currentMedball, weightDirection, checkedIds, toggleItem, toggleHeavy, nextTrainingDay, homeSummary,
} from '../src/logic/home.js';
import { buildSeed } from '../src/seed.js';
import { addDays } from '../src/logic/dates.js';

const sp = (date, kmh) => ({ pitcherId: 'me', date, kmh, isOfficial: false });
const seed = buildSeed(new Date('2026-12-05T00:00:00Z'));
const data = (extra = {}) => ({
  goal: seed.goals[0], milestones: seed.milestones, phases: seed.phases, menuItems: seed.menuItems,
  speeds: [], bodies: [], medballs: [], checks: [], lastExportAt: '2026-12-05T00:00:00Z', ...extra,
});

test('今の球速: 直近7日の最高、なければ最後の記録', () => {
  assert.equal(currentSpeed([], '2026-12-12'), null);
  assert.deepEqual(currentSpeed([sp('2026-12-06', 112), sp('2026-12-12', 113), sp('2026-12-10', 114)], '2026-12-12'),
    { value: 114, date: null, recent: true });
  assert.deepEqual(currentSpeed([sp('2026-12-01', 112), sp('2026-12-01', 112.6), sp('2026-11-20', 115)], '2026-12-12'),
    { value: 112.6, date: '2026-12-01', recent: false });
  // 未来の記録は数えない
  assert.equal(currentSpeed([sp('2026-12-13', 120)], '2026-12-12'), null);
});

test('今の体重: 家を優先、足りなければジム', () => {
  const days = (device, kg) => [0, 1, 2, 3, 4].map((i) => ({ date: addDays('2026-12-08', i), weightKg: kg, device }));
  assert.deepEqual(currentWeight([...days('home', 70), ...days('gym', 72)], '2026-12-12'), { value: 70, device: 'home', insufficient: false });
  assert.deepEqual(currentWeight([...days('home', 70).slice(0, 4), ...days('gym', 72)], '2026-12-12'), { value: 72, device: 'gym', insufficient: false });
  assert.equal(currentWeight(days('home', 70).slice(0, 4), '2026-12-12').insufficient, true);
});

test('今のメディシンボール: 最後の日の最長', () => {
  assert.deepEqual(currentMedball([{ date: '2026-12-05', distanceM: 8 }, { date: '2026-12-12', distanceM: 8.4 }, { date: '2026-12-12', distanceM: 8.7 }], '2026-12-12'),
    { value: 8.7, date: '2026-12-12' });
});

test('体重の目標の向き', () => {
  assert.equal(weightDirection({ weightTarget: { start: 70, target: 73 } }), 'up');
  assert.equal(weightDirection({ weightTarget: { start: 75, target: 72 } }), 'down');
  assert.equal(weightDirection({ weightTarget: null }), 'up');
});

test('種目ごとのチェック: 全部ついたら「やった」、全部外すと記録を消す', () => {
  const d = '2026-12-13';
  const ids = [1, 2, 3];
  const one = toggleItem(null, 2, ids, d);
  assert.deepEqual(one, { pitcherId: 'me', date: d, done: false, tooHeavy: false, items: [2] });
  const two = toggleItem(one, 3, ids, d);
  const all = toggleItem(two, 1, ids, d);
  assert.deepEqual(all, { pitcherId: 'me', date: d, done: true, tooHeavy: false, items: [1, 2, 3] }); // メニュー順
  assert.deepEqual(toggleItem(all, 2, ids, d).done, false); // 1つ外すと「やった」も外れる
  assert.equal(toggleItem(one, 2, ids, d), null);
});

test('「重すぎた」は種目のチェックと別に切り替わる', () => {
  const d = '2026-12-13';
  const ids = [1, 2];
  const heavy = toggleHeavy(null, ids, d);
  assert.deepEqual(heavy, { pitcherId: 'me', date: d, done: false, tooHeavy: true, items: [] });
  assert.equal(toggleHeavy(heavy, ids, d), null);
  const withItem = toggleItem(heavy, 1, ids, d);
  assert.deepEqual(withItem, { pitcherId: 'me', date: d, done: false, tooHeavy: true, items: [1] });
  assert.deepEqual(toggleHeavy(withItem, ids, d), { pitcherId: 'me', date: d, done: false, tooHeavy: false, items: [1] });
  assert.deepEqual(toggleItem(withItem, 1, ids, d), { pitcherId: 'me', date: d, done: false, tooHeavy: true, items: [] });
});

test('種目ごとのチェックがない古い「やった」は全部済み扱い', () => {
  const old = { pitcherId: 'me', date: '2026-12-13', done: true, tooHeavy: false };
  assert.deepEqual(checkedIds(old, [1, 2]), [1, 2]);
  assert.deepEqual(checkedIds({ ...old, done: false }, [1, 2]), []);
  assert.deepEqual(toggleItem(old, 1, [1, 2], old.date).items, [2]);
  const h = homeSummary(data({ checks: [old] }), '2026-12-13');
  assert.equal(h.allDone, true);
  assert.equal(h.doneIds.length, 6);
});

test('ホーム: 済んだ種目の数', () => {
  const h0 = homeSummary(data(), '2026-12-13');
  const ids = h0.menu.map((m) => m.id);
  assert.equal(ids.every((id) => id != null), true);
  const check = toggleItem(toggleItem(null, ids[0], ids, '2026-12-13'), ids[4], ids, '2026-12-13');
  const h = homeSummary(data({ checks: [check] }), '2026-12-13');
  assert.deepEqual(h.doneIds, [ids[0], ids[4]]);
  assert.equal(h.allDone, false);
});

test('休みの日は次に種目がある日を出す', () => {
  const wed = homeSummary(data(), '2026-12-09');
  assert.equal(wed.nextDay.date, '2026-12-10');
  assert.equal(wed.nextDay.days, 1);
  assert.ok(wed.nextDay.names.length > 0);
  assert.equal(homeSummary(data(), '2026-12-13').nextDay, null); // 種目がある日は出さない
  assert.equal(nextTrainingDay('2027-01-31', seed.phases, seed.menuItems), null); // 2. パワーはまだメニューなし
  assert.equal(homeSummary(data(), '2027-02-07').phaseEmpty, true);
});

test('記録が1件もないうちはバックアップのお知らせを出さない', () => {
  const now = new Date('2027-01-02T00:00:00Z');
  assert.equal(homeSummary(data({ lastExportAt: null }), '2027-01-02', now).backupReminder, false);
  assert.equal(homeSummary(data({ lastExportAt: null, diagnoses: [{ date: '2027-01-01' }] }), '2027-01-02', now).backupReminder, true);
});

test('ホーム: 日曜のメニューは目標の重さつき', () => {
  const h = homeSummary(data(), '2026-12-13');
  assert.equal(h.phase.id, 'p1');
  assert.equal(h.menu.length, 6);
  assert.equal(h.menu[1].prescription, '87.5kg・5×3');
  assert.equal(h.hasWeighted, true);
  assert.equal(h.daysLeft, 160);
});

test('ホーム: 「重すぎた」の翌週は重さが増えない', () => {
  const checks = [{ pitcherId: 'me', date: '2026-12-13', done: true, tooHeavy: true }];
  const h = homeSummary(data({ checks }), '2026-12-20');
  assert.equal(h.menu[1].prescription, '87.5kg・5×3');
});

test('ホーム: 段階が始まる前・休みの日', () => {
  const before = homeSummary(data(), '2026-12-05');
  assert.equal(before.phase, null);
  assert.equal(before.upcomingPhase.id, 'p1');
  const wed = homeSummary(data(), '2026-12-09');
  assert.equal(wed.menu.length, 0);
  assert.equal(wed.hasWeighted, false);
});

test('ホーム: 次のマイルストーンとの差', () => {
  const h = homeSummary(data({ speeds: [sp('2026-12-10', 112.8)] }), '2026-12-12');
  assert.equal(h.next.date, '2026-12-31');
  assert.deepEqual(h.gaps, [{ label: '球速', unit: 'km/h', target: 113.8, actual: 112.8, gap: 1, reached: false }]);
  const none = homeSummary(data(), '2026-12-12');
  assert.deepEqual(none.gaps[0], { label: '球速', unit: 'km/h', target: 113.8, actual: null, gap: null, reached: false });
});

test('ホーム: 体重目標があれば体重の差も出す(減らす目標は向きを逆に)', () => {
  const milestones = [{ ...seed.milestones[0], weightKg: 71 }];
  const goal = { ...seed.goals[0], weightTarget: { start: 73, target: 70 } };
  const bodies = [0, 1, 2, 3, 4].map((i) => ({ date: addDays('2026-12-08', i), weightKg: 72, device: 'home' }));
  const h = homeSummary(data({ goal, milestones, bodies }), '2026-12-12');
  assert.deepEqual(h.gaps[1], { label: '体重', unit: 'kg', target: 71, actual: 72, gap: 1, reached: false });
});

test('ホーム: 判定とバックアップのお知らせ', () => {
  const behind = homeSummary(data({ speeds: [sp('2026-12-30', 113)] }), '2027-01-02', new Date('2027-01-02T00:00:00Z'));
  assert.equal(behind.status.status, 'behind');
  assert.equal(behind.status.label, '遅れ');
  assert.equal(behind.backupReminder, true);
  const ok = homeSummary(data(), '2026-12-12', new Date('2026-12-06T00:00:00Z'));
  assert.equal(ok.status.label, '順調');
  assert.equal(ok.backupReminder, false);
});
