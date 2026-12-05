// 計画画面の入力チェックと並べ替え(F1・F3・F7・F9)
import { parseNumber, dateError, LIMITS, PITCHER_ID } from './records.js';

const round = (x, digits) => Math.round(x * 10 ** digits) / 10 ** digits;

function text(s) {
  const t = String(s ?? '').trim();
  return t === '' ? undefined : t;
}

function num(raw, key, label, { required = false, min, max, unit = '', digits = 2, integer = false }, errors) {
  const v = parseNumber(raw);
  if (v === null) {
    if (required) errors[key] = `${label}を入れてください`;
    return undefined;
  }
  if (Number.isNaN(v)) { errors[key] = `${label}は数字で入れてください`; return undefined; }
  if (integer && !Number.isInteger(v)) { errors[key] = `${label}は整数で入れてください`; return undefined; }
  if ((min != null && v < min) || (max != null && v > max)) {
    errors[key] = `${label}は${min}〜${max}${unit}の範囲で入れてください`;
    return undefined;
  }
  return round(v, digits);
}

function done(record, errors) {
  for (const k of Object.keys(record)) if (record[k] === undefined) delete record[k];
  return Object.keys(errors).length ? { record: null, errors } : { record, errors };
}

/** 「開始時の値」と「目標値」の組(どちらも空なら null、片方だけはエラー) */
function pair(startRaw, targetRaw, key, label, limits, unit, errors) {
  const empty = (x) => String(x ?? '').trim() === '';
  if (empty(startRaw) && empty(targetRaw)) return null;
  const [min, max] = limits;
  const start = num(startRaw, `${key}Start`, `${label}の開始時`, { required: true, min, max, unit }, errors);
  const target = num(targetRaw, `${key}Target`, `${label}の目標`, { required: true, min, max, unit }, errors);
  if (start === undefined || target === undefined) return undefined;
  return { start, target };
}

/**
 * 目標(F1)。input: { startDate, startKmh, targetDate, targetKmh, pauses: [{from,to}],
 *   weightStart, weightTarget, medballStart, medballTarget }
 */
export function validateGoal(input) {
  const errors = {};
  for (const k of ['startDate', 'targetDate']) {
    const e = dateError(input[k]);
    if (e) errors[k] = e;
  }
  if (!errors.startDate && !errors.targetDate && input.targetDate <= input.startDate) {
    errors.targetDate = '目標日は開始日より後にしてください';
  }
  const [kmin, kmax] = LIMITS.kmh;
  const startKmh = num(input.startKmh, 'startKmh', '開始時の球速', { required: true, min: kmin, max: kmax, unit: 'km/h', digits: 1 }, errors);
  const targetKmh = num(input.targetKmh, 'targetKmh', '目標球速', { required: true, min: kmin, max: kmax, unit: 'km/h', digits: 1 }, errors);
  if (startKmh !== undefined && targetKmh !== undefined && targetKmh <= startKmh) {
    errors.targetKmh = '目標球速は開始時の球速より大きくしてください';
  }
  const pauses = [];
  (input.pauses ?? []).forEach((p, i) => {
    if (!text(p.from) && !text(p.to)) return; // 空の行は無視
    const ef = dateError(p.from);
    const et = dateError(p.to);
    if (ef || et) { errors[`pause${i}`] = `練習が止まる期間${i + 1}: ${ef ?? et}`; return; }
    if (p.to < p.from) { errors[`pause${i}`] = `練習が止まる期間${i + 1}: 終わりの日は始まりの日以降にしてください`; return; }
    pauses.push({ from: p.from, to: p.to });
  });
  pauses.sort((a, b) => (a.from < b.from ? -1 : 1));
  const weightTarget = pair(input.weightStart, input.weightTarget, 'weight', '体重', LIMITS.weightKg, 'kg', errors);
  const medballTarget = pair(input.medballStart, input.medballTarget, 'medball', 'メディシンボール', LIMITS.distanceM, 'm', errors);
  return done({
    pitcherId: PITCHER_ID,
    startDate: input.startDate,
    startKmh,
    targetDate: input.targetDate,
    targetKmh,
    pauses,
    weightTarget,
    medballTarget,
  }, errors);
}

/** 目標を入力欄に戻すときの値 */
export function goalToInput(goal) {
  const s = (v) => (v == null ? '' : String(v));
  return {
    startDate: goal.startDate,
    startKmh: s(goal.startKmh),
    targetDate: goal.targetDate,
    targetKmh: s(goal.targetKmh),
    pauses: (goal.pauses ?? []).map((p) => ({ ...p })),
    weightStart: s(goal.weightTarget?.start),
    weightTarget: s(goal.weightTarget?.target),
    medballStart: s(goal.medballTarget?.start),
    medballTarget: s(goal.medballTarget?.target),
  };
}

/** マイルストーンの手修正(F3)。保存すると「手動」の印がつく */
export function validateMilestone(input) {
  const errors = {};
  const de = dateError(input.date);
  if (de) errors.date = de;
  const [kmin, kmax] = LIMITS.kmh;
  return done({
    pitcherId: PITCHER_ID,
    date: input.date,
    kmh: num(input.kmh, 'kmh', '球速', { required: true, min: kmin, max: kmax, unit: 'km/h', digits: 1 }, errors),
    weightKg: num(input.weightKg, 'weightKg', '体重', { min: LIMITS.weightKg[0], max: LIMITS.weightKg[1], unit: 'kg', digits: 1 }, errors),
    medballM: num(input.medballM, 'medballM', 'メディシンボール', { min: LIMITS.distanceM[0], max: LIMITS.distanceM[1], unit: 'm', digits: 1 }, errors),
    manual: true,
  }, errors);
}

/** 期間が重なるか(両端を含む) */
function overlaps(a, b) {
  return a.from <= b.to && b.from <= a.to;
}

/** 段階。ほかの段階と期間が重なるとエラー(その日のメニューが決まらなくなるため) */
export function validatePhase(input, otherPhases = []) {
  const errors = {};
  if (!text(input.name)) errors.name = '名前を入れてください';
  for (const k of ['from', 'to']) {
    const e = dateError(input[k]);
    if (e) errors[k] = e;
  }
  if (!errors.from && !errors.to) {
    if (input.to < input.from) errors.to = '終わりの日は始まりの日以降にしてください';
    else {
      const hit = otherPhases.find((p) => p.id !== input.id && overlaps(input, p));
      if (hit) errors.to = `「${hit.name}」と期間が重なっています`;
    }
  }
  return done({ id: input.id, name: text(input.name), from: input.from, to: input.to, aim: text(input.aim) ?? '' }, errors);
}

/** 回数: 数字なら数として、「8分」などはそのまま文字で持つ */
function repsValue(raw) {
  const t = text(raw);
  if (t === undefined) return undefined;
  const n = parseNumber(t);
  return n === null || Number.isNaN(n) ? t : n;
}

/** 週メニューの種目(F7) */
export function validateMenuItem(input) {
  const errors = {};
  if (!text(input.name)) errors.name = '種目の名前を入れてください';
  const weekday = Number(input.weekday);
  if (!(Number.isInteger(weekday) && weekday >= 0 && weekday <= 6)) errors.weekday = '曜日を選んでください';
  const reps = repsValue(input.reps);
  if (reps === undefined) errors.reps = '回数(または「8分」などの量)を入れてください';
  const kg = { min: 0, max: 400, unit: 'kg' };
  const record = {
    id: input.id,
    phaseId: input.phaseId,
    weekday,
    order: Number(input.order) || 1,
    name: text(input.name),
    reps,
    sets: num(input.sets, 'sets', 'セット数', { min: 1, max: 20, unit: 'セット', integer: true }, errors),
    baseKg: num(input.baseKg, 'baseKg', '基準の重さ', kg, errors),
    stepKg: num(input.stepKg, 'stepKg', '増分', { min: 0, max: 50, unit: 'kg' }, errors),
    stepEveryWeeks: num(input.stepEveryWeeks, 'stepEveryWeeks', '増やす間隔', { min: 1, max: 12, unit: '週', integer: true }, errors),
    maxKg: num(input.maxKg, 'maxKg', '上限', kg, errors),
    aim: text(input.aim) ?? '',
    perSide: !!input.perSide,
    note: text(input.note),
  };
  if (record.baseKg === undefined) {
    // 重さを持たない種目には増分・上限を残さない
    for (const k of ['stepKg', 'stepEveryWeeks', 'maxKg']) {
      if (record[k] !== undefined) errors[k] = '基準の重さを入れたときだけ使えます';
    }
  } else if (record.maxKg !== undefined && record.maxKg < record.baseKg) {
    errors.maxKg = '上限は基準の重さ以上にしてください';
  }
  if (record.id === undefined) delete record.id;
  return done(record, errors);
}

/** その段階・曜日で次に使う順番 */
export function nextOrder(items, phaseId, weekday) {
  const same = items.filter((m) => m.phaseId === phaseId && m.weekday === weekday);
  return same.length ? Math.max(...same.map((m) => m.order)) + 1 : 1;
}

/**
 * 種目を上下に動かす。並べ直した同じ段階・曜日の種目(order を 1 から振り直したもの)を返す。
 * 端でそれ以上動かせなければ null。
 */
export function moveItem(items, id, dir) {
  const target = items.find((m) => m.id === id);
  if (!target) return null;
  const same = items
    .filter((m) => m.phaseId === target.phaseId && m.weekday === target.weekday)
    .sort((a, b) => a.order - b.order);
  const i = same.findIndex((m) => m.id === id);
  const j = i + dir;
  if (j < 0 || j >= same.length) return null;
  [same[i], same[j]] = [same[j], same[i]];
  return same.map((m, k) => ({ ...m, order: k + 1 }));
}

export const PRIORITY_LABELS = { high: '高', mid: '中', low: '低' };

/** 診断の記録(F9) */
export function validateDiagnosis(input, today) {
  const errors = {};
  const de = dateError(input.date, today);
  if (de) errors.date = de;
  if (!text(input.observation)) errors.observation = '観察したことを入れてください';
  if (!Object.hasOwn(PRIORITY_LABELS, input.priority)) errors.priority = '優先順位を選んでください';
  const record = {
    pitcherId: PITCHER_ID,
    date: input.date,
    observation: text(input.observation),
    hypothesis: text(input.hypothesis) ?? '',
    priority: input.priority,
    videoNote: text(input.videoNote),
  };
  if (input.id !== undefined) record.id = input.id;
  return done(record, errors);
}

/**
 * 帯(設定画面)。input: { cautious, standard, optimistic }(km/h/月の文字列)
 * 判定は「慎重 < 標準 < 楽観」の順を前提にするので、その順でないとエラー。
 */
export function validateBands(input, current) {
  const errors = {};
  const labels = { cautious: '慎重', standard: '標準', optimistic: '楽観' };
  const values = {};
  for (const [name, label] of Object.entries(labels)) {
    values[name] = num(input[name], name, `${label}の伸び`, { required: true, min: 0.01, max: 10, unit: 'km/h', digits: 2 }, errors);
  }
  if (!errors.cautious && !errors.standard && values.cautious >= values.standard) {
    errors.standard = '標準は慎重より大きくしてください';
  }
  if (!errors.standard && !errors.optimistic && values.standard >= values.optimistic) {
    errors.optimistic = '楽観は標準より大きくしてください';
  }
  if (Object.keys(errors).length) return { record: null, errors };
  const byName = Object.fromEntries((current ?? []).map((b) => [b.name, b]));
  return {
    record: Object.entries(labels).map(([name, label]) => ({ ...(byName[name] ?? {}), name, label, kmhPerMonth: values[name] })),
    errors,
  };
}
