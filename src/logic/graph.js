// F8: グラフに描くデータを作る(SVG を描く前の計算。すべて純粋関数)
import { toDay, fromDay, pausedDaysBetween } from './dates.js';
import { DAYS_PER_MONTH } from './feasibility.js';
import { forecast } from './forecast.js';
import { averageSeries, splitByDevice, FIELDS } from './body.js';

export const PERIODS = [
  ['1m', '1か月', 30],
  ['3m', '3か月', 91],
  ['all', '全期間', null],
];

/**
 * 表示する期間(日番号)。1か月・3か月は今日までの直近、
 * 全期間は開始日(より前の記録があればそこ)から目標日(より後の記録があればそこ)まで。
 */
export function rangeFor(period, today, goal, recordDates = []) {
  const p = PERIODS.find(([id]) => id === period) ?? PERIODS[2];
  if (p[2] != null) return { from: toDay(today) - p[2], to: toDay(today) };
  const days = recordDates.map(toDay);
  const from = Math.min(goal ? toDay(goal.startDate) : toDay(today), ...days);
  const to = Math.max(goal ? toDay(goal.targetDate) : toDay(today), toDay(today), ...days);
  return { from, to };
}

/** 目盛り: 1・2・2.5・5 × 10^n の切りのよい間隔 */
export function niceTicks(min, max, count = 5) {
  if (!Number.isFinite(min) || !Number.isFinite(max)) return { min: 0, max: 1, step: 1, ticks: [0, 1] };
  if (min === max) { min -= 1; max += 1; }
  const raw = (max - min) / Math.max(1, count - 1);
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw - 1e-12);
  const lo = Math.floor(min / step + 1e-9) * step;
  const hi = Math.ceil(max / step - 1e-9) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Math.round(v * 1e6) / 1e6);
  return { min: lo, max: hi, step, ticks };
}

/** 日付の目盛り(日番号と表示)。短い期間は1〜2週ごと、長い期間は月はじめ */
export function dateTicks(fromDayN, toDayN) {
  const span = toDayN - fromDayN;
  const out = [];
  if (span <= 100) {
    const step = span <= 14 ? 2 : span <= 45 ? 7 : 14;
    for (let d = fromDayN; d <= toDayN; d += step) out.push({ day: d, label: md(fromDay(d)) });
    return out;
  }
  const every = span > 400 ? 3 : span > 200 ? 2 : 1; // 何か月おきに出すか
  let [y, m] = fromDay(fromDayN).split('-').map(Number);
  for (let i = 0; i < 40; i++) {
    const first = `${y}-${String(m).padStart(2, '0')}-01`;
    const d = toDay(first);
    if (d > toDayN) break;
    if (d >= fromDayN && (m - 1) % every === 0) out.push({ day: d, label: m === 1 ? `${y}年1月` : `${m}月` });
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return out;
}

function md(dateStr) {
  const [, m, d] = dateStr.split('-').map(Number);
  return `${m}/${d}`;
}

/** 練習が止まる日を除いた、開始日からの経過月数 */
export function activeMonths(goal, dateStr) {
  if (dateStr <= goal.startDate) return 0;
  const days = toDay(dateStr) - toDay(goal.startDate) - pausedDaysBetween(goal.startDate, dateStr, goal.pauses);
  return days / DAYS_PER_MONTH;
}

/** 帯の線: 開始日から目標日まで、その帯のペースで伸びた場合の球速(練習が止まる期間は横ばい) */
export function bandLine(goal, band, range) {
  const s = Math.max(toDay(goal.startDate), range.from);
  const e = Math.min(toDay(goal.targetDate), range.to);
  const pts = [];
  for (let d = s; d <= e; d++) {
    const date = fromDay(d);
    pts.push({ x: d, y: goal.startKmh + band.kmhPerMonth * activeMonths(goal, date) });
  }
  return pts;
}

/** 予測線を期間の中に切り取る */
export function forecastLine(fc, range) {
  if (!fc) return null;
  const a = toDay(fc.from.date);
  const b = toDay(fc.to.date);
  const s = Math.max(a, range.from);
  const e = Math.min(b, range.to);
  if (s > e) return null;
  const at = (d) => fc.from.kmh + fc.slope * (d - a);
  return [{ x: s, y: at(s) }, { x: e, y: at(e) }];
}

/** 予測の文言 */
export function forecastText(fc, speeds, goal) {
  if (!fc) return `予測線には球速の記録が3件以上必要です(今 ${speeds.length}件)。`;
  const best = Math.max(...speeds.map((s) => s.kmh));
  if (best >= goal.targetKmh) return `すでに目標の ${goal.targetKmh} km/h に届いています。`;
  if (!fc.reachDate) return 'このペースでは届かない(直近の記録が伸びていません)。';
  const [y, m, d] = fc.reachDate.split('-').map(Number);
  const late = fc.reachDate > goal.targetDate ? '(本番より後)' : '';
  return `このペースだと ${y}年${m}月${d}日に到達${late}`;
}

const inRange = (range) => (r) => {
  const d = toDay(r.date);
  return d >= range.from && d <= range.to;
};

/** 球速のグラフ */
export function speedChart({ goal, bands, milestones, speeds }, range) {
  const fc = goal ? forecast(speeds, goal.targetDate, goal.targetKmh) : null;
  return {
    range,
    points: speeds.filter(inRange(range)).map((s) => ({ x: toDay(s.date), y: s.kmh, date: s.date, official: !!s.isOfficial })),
    milestones: milestones.filter(inRange(range)).map((m) => ({ x: toDay(m.date), y: m.kmh, date: m.date })),
    bands: goal ? bands.map((b) => ({ name: b.name, label: b.label, points: bandLine(goal, b, range) })).filter((b) => b.points.length) : [],
    forecast: forecastLine(fc, range),
    target: goal ? goal.targetKmh : null,
    text: goal ? forecastText(fc, speeds, goal) : '',
  };
}

/** 体重・除脂肪体重のグラフ(家とジムは別の系列) */
export function bodyChart({ bodies, milestones }, range) {
  const { home, gym } = splitByDevice(bodies);
  const series = [];
  for (const [device, recs, devLabel] of [['home', home, '家'], ['gym', gym, 'ジム']]) {
    if (recs.length === 0) continue;
    for (const [field, label] of [['weight', '体重'], ['lean', '除脂肪']]) {
      const getValue = FIELDS[field];
      if (field === 'lean' && !recs.some((r) => getValue(r) != null)) continue;
      const avg = averageSeries(recs, getValue).filter(inRange(range));
      series.push({
        id: `${device}-${field}`,
        label: `${label}(${devLabel})`,
        line: avg.map((p) => ({ x: toDay(p.date), y: p.value, date: p.date })),
        raw: recs.filter(inRange(range)).map((r) => ({ x: toDay(r.date), y: getValue(r), date: r.date })).filter((p) => p.y != null),
      });
    }
  }
  return {
    range,
    series,
    milestones: milestones.filter((m) => m.weightKg != null).filter(inRange(range)).map((m) => ({ x: toDay(m.date), y: m.weightKg, date: m.date })),
    insufficient: series.length > 0 && series.every((s) => s.line.every((p) => p.y == null)),
  };
}

/** メディシンボールのグラフ */
export function medballChart({ medballs, milestones }, range) {
  return {
    range,
    points: medballs.filter(inRange(range)).map((r) => ({ x: toDay(r.date), y: r.distanceM, date: r.date })),
    milestones: milestones.filter((m) => m.medballM != null).filter(inRange(range)).map((m) => ({ x: toDay(m.date), y: m.medballM, date: m.date })),
  };
}
