// 日付は 'YYYY-MM-DD' 文字列で扱う。計算は「日番号」(1970-01-01 からの日数, UTC)で行う。

const MS_PER_DAY = 86400000;

/** 'YYYY-MM-DD' → 日番号 */
export function toDay(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / MS_PER_DAY);
}

/** 日番号 → 'YYYY-MM-DD' */
export function fromDay(day) {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

export function addDays(dateStr, n) {
  return fromDay(toDay(dateStr) + n);
}

/** b − a(日数) */
export function diffDays(a, b) {
  return toDay(b) - toDay(a);
}

/** 0=日 … 6=土 */
export function weekdayOf(dateStr) {
  return new Date(toDay(dateStr) * MS_PER_DAY).getUTCDay();
}

/** 端末のローカル時刻での日付文字列 */
export function localDateStr(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 練習が止まる期間に含まれる日か(両端を含む) */
export function isPausedDay(day, pauses = []) {
  return pauses.some((p) => day >= toDay(p.from) && day <= toDay(p.to));
}

/** (fromExclusive, toInclusive] のうち練習が止まる日数。期間の重なりは二重に数えない */
export function pausedDaysBetween(fromExclusive, toInclusive, pauses = []) {
  const a = toDay(fromExclusive);
  const b = toDay(toInclusive);
  let n = 0;
  for (let d = a + 1; d <= b; d++) if (isPausedDay(d, pauses)) n++;
  return n;
}

/** 月末の日付('YYYY-MM-DD') */
export function monthEndOf(dateStr) {
  const [y, m] = dateStr.split('-').map(Number);
  return fromDay(Math.round(Date.UTC(y, m, 0) / MS_PER_DAY));
}

/** start より後・target より前の各月末 + target(昇順) */
export function monthEndsUntil(startStr, targetStr) {
  const s = toDay(startStr);
  const t = toDay(targetStr);
  const out = [];
  let cursor = startStr;
  for (;;) {
    const end = monthEndOf(cursor);
    const e = toDay(end);
    if (e >= t) break;
    if (e > s) out.push(end);
    cursor = fromDay(e + 1);
  }
  out.push(targetStr);
  return out;
}
