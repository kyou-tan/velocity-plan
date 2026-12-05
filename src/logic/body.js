// F5・F8: 体組成
import { toDay } from './dates.js';

export const AVG_WINDOW_DAYS = 7;
export const AVG_MIN_DAYS = 5;

/** 除脂肪体重 = 体重 × (1 − 体脂肪率/100)。体脂肪率がなければ null */
export function leanMass(weightKg, fatPct) {
  if (fatPct == null || fatPct === '' || Number.isNaN(Number(fatPct))) return null;
  return weightKg * (1 - Number(fatPct) / 100);
}

/** 記録から値を取り出す関数 */
export const FIELDS = {
  weight: (r) => r.weightKg,
  lean: (r) => leanMass(r.weightKg, r.fatPct),
};

/**
 * その日を含む直近7日の平均。同じ日に複数あればその日の平均を1日分として使う。
 * 記録のある日が5日未満なら { value:null, insufficient:true }。
 * records は同じ機械(家 / ジム)のものだけを渡すこと。
 */
export function rollingAverage(records, dateStr, getValue = FIELDS.weight) {
  const end = toDay(dateStr);
  const start = end - (AVG_WINDOW_DAYS - 1);
  const byDay = new Map();
  for (const r of records) {
    const d = toDay(r.date);
    if (d < start || d > end) continue;
    const v = getValue(r);
    if (v == null || Number.isNaN(v)) continue;
    const cur = byDay.get(d) ?? { sum: 0, n: 0 };
    cur.sum += v; cur.n++;
    byDay.set(d, cur);
  }
  const days = byDay.size;
  if (days < AVG_MIN_DAYS) return { value: null, days, insufficient: true };
  let sum = 0;
  for (const { sum: s, n } of byDay.values()) sum += s / n;
  return { value: sum / days, days, insufficient: false };
}

/** 機械ごとに分ける(家とジムは混ぜない) */
export function splitByDevice(records) {
  return {
    home: records.filter((r) => r.device === 'home'),
    gym: records.filter((r) => r.device === 'gym'),
  };
}

/**
 * グラフ用の7日平均の系列。記録のある日ごとに平均を出す(データ不足の日は value:null)。
 * records は同じ機械のものだけを渡すこと。
 */
export function averageSeries(records, getValue = FIELDS.weight) {
  const dates = [...new Set(records.map((r) => r.date))].sort();
  return dates.map((date) => ({ date, ...rollingAverage(records, date, getValue) }));
}
