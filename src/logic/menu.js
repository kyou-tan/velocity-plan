// F7: 今日の段階とメニュー
import { weekdayOf } from './dates.js';

export const WEEKDAY_LABELS = ['日', '月', '火', '水', '木', '金', '土'];

/** その日が含まれる段階(なければ null) */
export function phaseFor(dateStr, phases) {
  return phases.find((p) => p.from <= dateStr && dateStr <= p.to) ?? null;
}

/** その日のメニュー(順番どおり) */
export function menuFor(dateStr, phases, menuItems) {
  const phase = phaseFor(dateStr, phases);
  if (!phase) return { phase: null, items: [] };
  const wd = weekdayOf(dateStr);
  const items = menuItems
    .filter((m) => m.phaseId === phase.id && m.weekday === wd)
    .sort((a, b) => a.order - b.order);
  return { phase, items };
}

/** 重さを持つ種目か(ジャンプ・ドリル・体幹は持たない) */
export function hasWeight(item) {
  return item.baseKg != null && item.baseKg !== '';
}

/** 「8×3 左右(左から)」のような表示 */
export function formatPrescription(item, targetKg = null) {
  const parts = [];
  if (targetKg != null) parts.push(`${targetKg}kg`);
  const vol = item.sets ? `${item.reps}×${item.sets}` : `${item.reps}`;
  parts.push(vol);
  let s = parts.join('・');
  if (item.perSide) s += ' 左右(左から)';
  if (item.note) s += ` ${item.note}`;
  return s;
}
