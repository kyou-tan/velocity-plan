// F9: マイルストーンとの比較
import { toDay } from './dates.js';
import { rollingAverage, FIELDS } from './body.js';

export const STATUS_LABELS = {
  achieved: '達成',
  behind: '遅れ',
  unmeasured: '未計測',
  onTrack: '順調',
};

/** 区切りの日を含む直前7日以内の記録 */
function within7(records, dateStr) {
  const end = toDay(dateStr);
  return records.filter((r) => {
    const d = toDay(r.date);
    return d <= end && d > end - 7;
  });
}

/** 球速: 直前7日以内の最高球速が目標以上なら達成 */
export function compareSpeed(milestone, speeds) {
  const recs = within7(speeds, milestone.date);
  if (recs.length === 0) return { status: 'unmeasured', actual: null };
  const best = Math.max(...recs.map((r) => r.kmh));
  return { status: best >= milestone.kmh ? 'achieved' : 'behind', actual: best };
}

/**
 * 体重: 区切りの日の7日平均と比べる(データ不足は未計測)。
 * 体重を増やす目標なら平均 ≥ 目標、減らす目標なら平均 ≤ 目標で達成。
 * bodies は同じ機械のものだけを渡すこと。
 */
export function compareWeight(milestone, bodies, direction = 'up') {
  if (milestone.weightKg == null) return null;
  const avg = rollingAverage(bodies, milestone.date, FIELDS.weight);
  if (avg.insufficient) return { status: 'unmeasured', actual: null };
  const ok = direction === 'down' ? avg.value <= milestone.weightKg : avg.value >= milestone.weightKg;
  return { status: ok ? 'achieved' : 'behind', actual: avg.value };
}

/** メディシンボール: 直前7日以内の最長距離が目標以上なら達成 */
export function compareMedball(milestone, medballs) {
  if (milestone.medballM == null) return null;
  const recs = within7(medballs, milestone.date);
  if (recs.length === 0) return { status: 'unmeasured', actual: null };
  const best = Math.max(...recs.map((r) => r.distanceM));
  return { status: best >= milestone.medballM ? 'achieved' : 'behind', actual: best };
}

function sortByDate(list) {
  return [...list].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** 今日以降で最初のマイルストーン(なければ null) */
export function nextMilestone(milestones, todayStr) {
  return sortByDate(milestones).find((m) => m.date >= todayStr) ?? null;
}

/** 今日より前で最後のマイルストーン(なければ null) */
export function lastPassedMilestone(milestones, todayStr) {
  const past = sortByDate(milestones).filter((m) => m.date < todayStr);
  return past.length ? past[past.length - 1] : null;
}

/**
 * ホームに出す球速の判定。
 * 過ぎたマイルストーンがなければ「順調」。過ぎた最後のマイルストーンが
 * 達成なら「順調」、未達なら「遅れ」、記録なしなら「未計測」。
 */
export function speedStatus(milestones, speeds, todayStr) {
  const last = lastPassedMilestone(milestones, todayStr);
  if (!last) return { status: 'onTrack', milestone: null, actual: null };
  const r = compareSpeed(last, speeds);
  return {
    status: r.status === 'achieved' ? 'onTrack' : r.status,
    milestone: last,
    actual: r.actual,
  };
}
