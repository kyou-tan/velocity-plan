// 予定(カレンダー): 月ごとの日付の並び、その日にやること、段階の色
import { toDay, weekdayOf, monthEndOf, isPausedDay } from './dates.js';
import { menuFor, formatPrescription, hasWeight, WEEKDAY_LABELS } from './menu.js';
import { targetKg } from './weights.js';

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

/** 'YYYY-MM-DD' → 'YYYY-MM' */
export const monthOf = (dateStr) => dateStr.slice(0, 7);

/** 'YYYY-MM' を n か月ずらす */
export function shiftMonth(month, n) {
  const [y, m] = month.split('-').map(Number);
  const t = y * 12 + (m - 1) + n;
  return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}`;
}

/** 見られる月の範囲: 目標の開始日〜目標日(今日がその外なら今日も含める) */
export function monthBounds(goal, today) {
  const dates = [today, goal?.startDate, goal?.targetDate].filter(Boolean).sort();
  return { first: monthOf(dates[0]), last: monthOf(dates[dates.length - 1]) };
}

/** 表示する月。指定がおかしいときは今日の月、範囲の外なら端の月 */
export function pickMonth(requested, bounds, today) {
  const m = MONTH_RE.test(requested ?? '') ? requested : monthOf(today);
  if (m < bounds.first) return bounds.first;
  if (m > bounds.last) return bounds.last;
  return m;
}

/** 日曜はじまりの週ごとの日付。月の外は null */
export function monthWeeks(month) {
  const first = `${month}-01`;
  const days = Number(monthEndOf(first).slice(8));
  const cells = Array(weekdayOf(first)).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${month}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/**
 * 段階ごとの色の番号(1〜4)。日付順に振る。
 * 期間がまるごと「練習が止まる期間」に入る段階(GW など)と、5つ目以降は 0(色なし)。
 */
export function phaseTones(phases, pauses = []) {
  const tones = {};
  let next = 1;
  for (const p of [...phases].sort((a, b) => (a.from < b.from ? -1 : 1))) {
    let allPaused = true;
    for (let d = toDay(p.from); d <= toDay(p.to); d++) {
      if (!isPausedDay(d, pauses)) { allPaused = false; break; }
    }
    tones[p.id] = !allPaused && next <= 4 ? next++ : 0;
  }
  return tones;
}

/**
 * その日にやること。
 * 重さは「重すぎた」の記録まで入れて計算する(先の週は「重すぎた」がない前提の予定)。
 */
export function dayPlan(dateStr, data, today) {
  const { goal = null, phases = [], menuItems = [], milestones = [], checks = [] } = data;
  const { phase, items } = menuFor(dateStr, phases, menuItems);
  return {
    date: dateStr,
    weekday: weekdayOf(dateStr),
    isToday: dateStr === today,
    past: dateStr < today,
    phase,
    phaseEmpty: !!phase && !menuItems.some((m) => m.phaseId === phase.id),
    items: items.map((item) => ({
      name: item.name,
      text: formatPrescription(item, phase ? targetKg(item, phase, dateStr, checks) : null),
      aim: item.aim ?? '',
      weighted: hasWeight(item),
    })),
    paused: isPausedDay(toDay(dateStr), goal?.pauses ?? []),
    milestone: milestones.find((m) => m.date === dateStr) ?? null,
    isTarget: goal?.targetDate === dateStr,
    check: checks.find((c) => c.date === dateStr) ?? null,
  };
}

/** カレンダーの1マスに出す短い言葉 */
export function cellLabel(plan) {
  if (plan.isTarget) return '本番';
  if (plan.items.length) return `${plan.items.length}種目`;
  if (plan.paused) return '休止';
  if (!plan.phase) return '';
  if (plan.phaseEmpty) return '未定';
  return '休み';
}

/** 段階の1週間(曜日ごとの種目名)。日曜から */
export function weekPattern(phase, menuItems) {
  return WEEKDAY_LABELS.map((label, weekday) => ({
    weekday,
    label,
    names: menuItems
      .filter((m) => m.phaseId === phase.id && m.weekday === weekday)
      .sort((a, b) => a.order - b.order)
      .map((m) => m.name),
  }));
}
