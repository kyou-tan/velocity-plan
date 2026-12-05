// F3: マイルストーンの自動生成
import { toDay, isPausedDay, monthEndsUntil } from './dates.js';

export function round1(x) {
  return Math.round(x * 10) / 10;
}

/** 日ごとの配分の重み。開始日1.5 → 目標日0.5 へ直線で減る。止まる日は0 */
export function dayWeight(day, startDay, targetDay, pauses = []) {
  if (isPausedDay(day, pauses)) return 0;
  return 1.5 - (day - startDay) / (targetDay - startDay);
}

/**
 * 各区切りまでの進み具合(0〜1)。
 * 重みは「開始日の翌日〜区切りの日」の合計 ÷「開始日の翌日〜目標日」の合計。
 * @returns {{date:string, ratio:number}[]}
 */
export function milestoneRatios(goal) {
  const s = toDay(goal.startDate);
  const t = toDay(goal.targetDate);
  if (t <= s) return [{ date: goal.targetDate, ratio: 1 }];
  const cum = new Map();
  let acc = 0;
  for (let d = s + 1; d <= t; d++) {
    acc += dayWeight(d, s, t, goal.pauses);
    cum.set(d, acc);
  }
  const total = acc;
  return monthEndsUntil(goal.startDate, goal.targetDate).map((date) => ({
    date,
    ratio: total > 0 ? cum.get(toDay(date)) / total : 1,
  }));
}

function interp(target, ratio) {
  if (!target || target.start == null || target.target == null) return undefined;
  return round1(target.start + (target.target - target.start) * ratio);
}

/**
 * 目標からマイルストーンを作る(すべて manual:false)。
 * goal.weightTarget / goal.medballTarget は {start, target} の形(未設定可)。
 */
export function generateMilestones(goal, pitcherId = goal.pitcherId ?? 'me') {
  return milestoneRatios(goal).map(({ date, ratio }) => {
    const m = {
      pitcherId,
      date,
      kmh: round1(goal.startKmh + (goal.targetKmh - goal.startKmh) * ratio),
      manual: false,
    };
    const w = interp(goal.weightTarget, ratio);
    if (w !== undefined) m.weightKg = w;
    const mb = interp(goal.medballTarget, ratio);
    if (mb !== undefined) m.medballM = mb;
    return m;
  });
}
