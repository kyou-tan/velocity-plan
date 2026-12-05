// F8: 予測線(直近最大8件に最小二乗法で直線を当てはめる)
import { toDay, fromDay } from './dates.js';

export const FORECAST_MAX_POINTS = 8;
export const FORECAST_MIN_POINTS = 3;

/** 最小二乗法。x がすべて同じなど当てはめられないときは null */
export function linearFit(points) {
  const n = points.length;
  if (n < 2) return null;
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const { x, y } of points) {
    sx += x; sy += y; sxx += x * x; sxy += x * y;
  }
  const den = n * sxx - sx * sx;
  if (den === 0) return null;
  const slope = (n * sxy - sx * sy) / den;
  const intercept = (sy - slope * sx) / n;
  return { slope, intercept };
}

/**
 * 球速の記録から予測線を作る。
 * @param speeds {date, kmh}[]
 * @returns null(3件未満)または
 *   { slope(km/h/日), from:{date,kmh}, to:{date,kmh}, reachDate: string|null }
 *   reachDate が null なら「このペースでは届かない」
 */
export function forecast(speeds, targetDate, targetKmh) {
  const recent = [...speeds]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .slice(-FORECAST_MAX_POINTS);
  if (recent.length < FORECAST_MIN_POINTS) return null;
  // 数値を小さく保つため最初の記録の日を0にする
  const origin = toDay(recent[0].date);
  const fit = linearFit(recent.map((s) => ({ x: toDay(s.date) - origin, y: s.kmh })));
  if (!fit) return null;
  const at = (day) => fit.intercept + fit.slope * (day - origin);
  const endDay = Math.max(toDay(targetDate), toDay(recent[recent.length - 1].date));
  let reachDate = null;
  if (fit.slope > 0) {
    const x = (targetKmh - fit.intercept) / fit.slope;
    reachDate = fromDay(origin + Math.ceil(x - 1e-9));
  }
  return {
    slope: fit.slope,
    from: { date: recent[0].date, kmh: at(origin) },
    to: { date: fromDay(endDay), kmh: at(endDay) },
    reachDate,
  };
}
