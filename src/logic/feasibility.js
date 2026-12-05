// F2: 無理がないかの判定
import { toDay, fromDay, diffDays, isPausedDay, pausedDaysBetween } from './dates.js';

export const DAYS_PER_MONTH = 30.44;

/** 帯の初期値(name はキー、label は画面表示) */
export const DEFAULT_BANDS = [
  { name: 'cautious', label: '慎重', kmhPerMonth: 0.5 },
  { name: 'standard', label: '標準', kmhPerMonth: 0.83 },
  { name: 'optimistic', label: '楽観', kmhPerMonth: 1.75 },
];

export const LEVEL_LABELS = {
  realistic: '現実的',
  tight: 'きつめ',
  unrealistic: '非現実的',
};

export function bandPace(bands, name) {
  const b = bands.find((x) => x.name === name);
  if (!b) throw new Error(`帯 ${name} がありません`);
  return b.kmhPerMonth;
}

/** 有効期間(月) = (目標日 − 開始日 − 練習が止まる日数) ÷ 30.44 */
export function effectiveMonths(goal) {
  const days = diffDays(goal.startDate, goal.targetDate) -
    pausedDaysBetween(goal.startDate, goal.targetDate, goal.pauses);
  return days / DAYS_PER_MONTH;
}

/** 必要ペース(km/h/月) */
export function requiredPace(goal) {
  const months = effectiveMonths(goal);
  if (months <= 0) return Infinity;
  return (goal.targetKmh - goal.startKmh) / months;
}

/** 必要ペースを帯と比べて判定する */
export function judgeLevel(pace, bands) {
  if (pace > bandPace(bands, 'optimistic')) return 'unrealistic';
  if (pace > bandPace(bands, 'standard')) return 'tight';
  return 'realistic';
}

/**
 * そのペースで、練習が止まる期間を飛ばしながら目標球速に届く日。
 * ペースが0以下なら null。
 */
export function reachDate(goal, pacePerMonth) {
  const gain = goal.targetKmh - goal.startKmh;
  if (gain <= 0) return goal.startDate;
  if (!(pacePerMonth > 0)) return null;
  const neededDays = (gain / pacePerMonth) * DAYS_PER_MONTH;
  let day = toDay(goal.startDate);
  let counted = 0;
  // 安全のため最大20年で打ち切る
  for (let i = 0; i < 366 * 20; i++) {
    day++;
    if (isPausedDay(day, goal.pauses)) continue;
    counted++;
    if (counted >= neededDays - 1e-9) return fromDay(day);
  }
  return null;
}

/** 判定の結果一式 */
export function assessGoal(goal, bands = DEFAULT_BANDS) {
  const pace = requiredPace(goal);
  const level = judgeLevel(pace, bands);
  return {
    months: effectiveMonths(goal),
    pace,
    level,
    label: LEVEL_LABELS[level],
    suggestions: {
      standard: reachDate(goal, bandPace(bands, 'standard')),
      optimistic: reachDate(goal, bandPace(bands, 'optimistic')),
    },
  };
}
