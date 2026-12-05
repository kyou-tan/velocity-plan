// F7: その週の目標の重さ
//
// 週は段階の開始日から7日ずつ数える(第0週, 第1週, …)。
// - 増やす間隔(週)ごとに 増分 を足す。上限で頭打ち。
// - 前の週に「重すぎた」がついていたら、その週は増やさない(据え置き。間隔の数えも進めない)。
// - 2週連続で「重すぎた」なら、約10%下げて2.5kg単位で切り下げ、そこを新しい基準にする
//   (間隔の数えと連続の数えは0に戻す)。
import { toDay, weekdayOf } from './dates.js';
import { hasWeight } from './menu.js';

export const DROP_RATIO = 0.9;
export const DROP_UNIT_KG = 2.5;

/** 約10%下げて2.5kg単位で切り下げ(2.5kg未満にはしない。元が2.5kg以下ならそのまま) */
export function reducedKg(kg) {
  if (kg <= DROP_UNIT_KG) return kg;
  const v = Math.floor((kg * DROP_RATIO) / DROP_UNIT_KG + 1e-9) * DROP_UNIT_KG;
  return Math.max(DROP_UNIT_KG, v);
}

/** 日付が段階の第何週か(段階より前なら負) */
export function weekIndex(phaseFrom, dateStr) {
  return Math.floor((toDay(dateStr) - toDay(phaseFrom)) / 7);
}

/**
 * 週ごとに「重すぎた」がついていたかを調べる関数を作る。
 * その種目の曜日に「重すぎた」のチェックがあれば、その週は重すぎた扱い。
 */
export function tooHeavyWeeks(item, phase, checks) {
  const set = new Set();
  for (const c of checks) {
    if (!c.tooHeavy) continue;
    if (c.date < phase.from || c.date > phase.to) continue;
    if (weekdayOf(c.date) !== item.weekday) continue;
    set.add(weekIndex(phase.from, c.date));
  }
  return set;
}

function capped(kg, item) {
  return item.maxKg != null && item.maxKg !== '' ? Math.min(kg, Number(item.maxKg)) : kg;
}

function roundKg(kg) {
  return Math.round(kg * 100) / 100;
}

/**
 * その日(が含まれる週)の目標の重さ。重さを持たない種目は null。
 * @param item  menuItem
 * @param phase {from, to}
 * @param dateStr 対象日
 * @param checks {date, done, tooHeavy}[]
 */
export function targetKg(item, phase, dateStr, checks = []) {
  if (!hasWeight(item)) return null;
  const base0 = Number(item.baseKg);
  const step = Number(item.stepKg) || 0;
  const every = Math.max(1, Number(item.stepEveryWeeks) || 1);
  const K = weekIndex(phase.from, dateStr);
  if (K <= 0) return roundKg(capped(base0, item));

  const heavy = tooHeavyWeeks(item, phase, checks);
  let current = capped(base0, item);
  let counter = 0; // 増やすまでの週の数え
  let streak = 0; // 「重すぎた」の連続週数
  for (let k = 1; k <= K; k++) {
    const prevHeavy = heavy.has(k - 1);
    streak = prevHeavy ? streak + 1 : 0;
    if (streak >= 2) {
      current = reducedKg(current);
      counter = 0;
      streak = 0;
      continue;
    }
    if (prevHeavy) continue; // 据え置き
    counter++;
    if (counter >= every) {
      counter = 0;
      current = capped(current + step, item);
    }
  }
  return roundKg(current);
}
