import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed, SEED_PHASES } from '../src/seed.js';
import { STORE_DEFS, PITCHER_STORES } from '../src/db.js';
import { STORE_NAMES, countSummary } from '../src/logic/backupFormat.js';
import { assessGoal } from '../src/logic/feasibility.js';
import { menuFor, formatPrescription, hasWeight } from '../src/logic/menu.js';
import { targetKg } from '../src/logic/weights.js';
import { addDays } from '../src/logic/dates.js';

const seed = buildSeed(new Date('2026-12-05T00:00:00Z'));

test('全ストアに初期データの入れ物がある', () => {
  assert.deepEqual(Object.keys(seed), STORE_NAMES);
  assert.deepEqual(Object.keys(STORE_DEFS), STORE_NAMES);
});

test('pitcherId を持つストアの記録はすべて "me"', () => {
  for (const name of PITCHER_STORES) {
    for (const r of seed[name]) assert.equal(r.pitcherId, 'me', name);
  }
});

test('初期目標は「きつめ」、マイルストーンは検証値どおり', () => {
  const goal = seed.goals[0];
  assert.equal(assessGoal(goal, seed.bands).label, 'きつめ');
  assert.equal(goal.weightTarget, null);
  assert.equal(goal.medballTarget, null);
  assert.deepEqual(
    seed.milestones.map((m) => [m.date, m.kmh, m.manual]),
    [
      ['2026-12-31', 113.8, false], ['2027-01-31', 115.8, false], ['2027-02-28', 117.3, false],
      ['2027-03-31', 118.6, false], ['2027-04-30', 119.7, false], ['2027-05-22', 120, false],
    ],
  );
});

test('段階はすきまなく続き、本番計測の日で終わる', () => {
  assert.equal(SEED_PHASES[0].from, '2026-12-06');
  assert.equal(SEED_PHASES.at(-1).to, '2027-05-22');
  for (let i = 1; i < SEED_PHASES.length; i++) {
    assert.equal(SEED_PHASES[i].from, addDays(SEED_PHASES[i - 1].to, 1));
  }
});

test('第1段階の曜日ごとのメニュー', () => {
  // 2026-12-06(日)〜12-12(土)
  const names = (d) => menuFor(d, seed.phases, seed.menuItems).items;
  const counts = [0, 1, 2, 3, 4, 5, 6].map((i) => names(addDays('2026-12-06', i)).length);
  assert.deepEqual(counts, [6, 1, 6, 0, 5, 1, 3]); // 日月火水木金土
  for (let i = 0; i < 7; i++) {
    const items = names(addDays('2026-12-06', i));
    assert.deepEqual(items.map((m) => m.order), items.map((_, j) => j + 1));
  }
  assert.equal(menuFor('2027-02-07', seed.phases, seed.menuItems).items.length, 0); // 第2段階は空
});

test('初期メニューの表示と目標の重さ', () => {
  const byName = (n) => seed.menuItems.find((m) => m.name.startsWith(n));
  const phase = seed.phases[0];
  const squat = byName('バックスクワット');
  assert.equal(targetKg(squat, phase, '2026-12-06'), 85);
  assert.equal(targetKg(squat, phase, '2026-12-13'), 87.5);
  const bench = byName('ベンチプレス');
  assert.equal(targetKg(bench, phase, '2026-12-15'), 56.25);
  const bulgarian = byName('ブルガリアンスクワット');
  assert.equal(formatPrescription(bulgarian, targetKg(bulgarian, phase, '2026-12-06')), '12kg・8×3 左右(左から)');
  assert.equal(formatPrescription(byName('前足ブレーキ・ドリル(踏み出して止まる)')), '5×3 左脚で着地');
  assert.equal(formatPrescription(byName('コペンハーゲンプランク')), '20秒×3 左右(左から)');
  assert.equal(formatPrescription(byName('チューブ外旋')), '15×2 投げる側');
  assert.equal(formatPrescription(byName('股関節のモビリティ')), '8分');
  // 増分のない重さはそのまま
  assert.equal(targetKg(byName('ゴブレットスクワット'), phase, '2027-01-28'), 20);
  // ジャンプ・ドリル・体幹は重さを持たない
  for (const n of ['その場ジャンプ', '片脚着地ホールド', 'デッドバグ', 'パロフプレス']) {
    assert.equal(hasWeight(byName(n)), false, n);
  }
});

test('呼ぶたびに新しいデータを返す(書き換えても次に影響しない)', () => {
  const a = buildSeed();
  a.goals[0].pauses.push({ from: '2027-01-01', to: '2027-01-02' });
  a.menuItems[0].name = 'x';
  const b = buildSeed();
  assert.equal(b.goals[0].pauses.length, 1);
  assert.notEqual(b.menuItems[0].name, 'x');
});

test('読み込み前の件数の一覧', () => {
  const s = countSummary(seed);
  assert.equal(s.find((x) => x.name === 'menuItems').count, 22);
  assert.equal(s.find((x) => x.name === 'speeds').count, 0);
  assert.equal(s.some((x) => x.name === 'meta'), false);
});
