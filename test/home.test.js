import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  currentSpeed, currentWeight, currentMedball, weightDirection, toggleCheck, homeSummary,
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

test('「やった」「重すぎた」の1タップ', () => {
  const d = '2026-12-13';
  const done = toggleCheck(null, 'done', d);
  assert.deepEqual(done, { pitcherId: 'me', date: d, done: true, tooHeavy: false });
  assert.equal(toggleCheck(done, 'done', d), null); // もう一度押すと外れる
  const heavy = toggleCheck(null, 'heavy', d);
  assert.deepEqual(heavy, { pitcherId: 'me', date: d, done: true, tooHeavy: true }); // 重すぎた = やった + 重すぎた
  assert.deepEqual(toggleCheck(heavy, 'heavy', d), { pitcherId: 'me', date: d, done: true, tooHeavy: false });
  assert.equal(toggleCheck(heavy, 'done', d), null);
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
