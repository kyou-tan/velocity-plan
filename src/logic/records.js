// F4・F5・F6: 記録の入力チェック(画面の入力文字列 → 保存する記録)
import { toDay, fromDay, weekdayOf } from './dates.js';
import { WEEKDAY_LABELS } from './menu.js';

export const PITCHER_ID = 'me';

/** 入力できる範囲(打ち間違いを防ぐため) */
export const LIMITS = {
  kmh: [40, 200],
  weightKg: [30, 200],
  fatPct: [1, 70],
  distanceM: [0.5, 40],
  speedKmh: [5, 150],
  ballKg: [0.5, 20],
  pitches: [0, 500],
};

export const DEVICE_LABELS = { home: '家', gym: 'ジム' };
export const METHOD_LABELS = { mark: '跡', video: '動画', eye: '目視' };
export const DEFAULT_BALL_KG = 3;

/**
 * 数字の入力を読む。空なら null、読めなければ NaN。
 * 全角数字・全角ピリオド・小数点のカンマも受け付ける。
 */
export function parseNumber(text) {
  if (text == null) return null;
  const s = String(text)
    .trim()
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[．。,，]/g, '.')
    .replace(/[ー−－]/g, '-');
  if (s === '') return null;
  if (!/^-?\d+(\.\d+)?$|^-?\.\d+$/.test(s)) return NaN;
  return Number(s);
}

const round = (x, digits) => Math.round(x * 10 ** digits) / 10 ** digits;

/** 日付が正しく、今日より後でないか。エラーの文言か null */
export function dateError(dateStr, today) {
  if (!dateStr) return '日付を入れてください';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr) || fromDay(toDay(dateStr)) !== dateStr) return '日付が正しくありません';
  if (today && dateStr > today) return '今日より後の日付は入れられません';
  return null;
}

/** 数字の項目を読む。required なら空はエラー */
function readNumber(text, key, { required = false, label, unit, digits = 2, integer = false }, errors) {
  const v = parseNumber(text);
  if (v === null) {
    if (required) errors[key] = `${label}を入れてください`;
    return undefined;
  }
  if (Number.isNaN(v)) {
    errors[key] = `${label}は数字で入れてください`;
    return undefined;
  }
  if (integer && !Number.isInteger(v)) {
    errors[key] = `${label}は整数で入れてください`;
    return undefined;
  }
  const [min, max] = LIMITS[key];
  if (v < min || v > max) {
    errors[key] = `${label}は${min}〜${max}${unit}の範囲で入れてください`;
    return undefined;
  }
  return round(v, digits);
}

function text(s) {
  const t = (s ?? '').trim();
  return t === '' ? undefined : t;
}

function finish(record, errors) {
  for (const k of Object.keys(record)) if (record[k] === undefined) delete record[k];
  return Object.keys(errors).length ? { record: null, errors } : { record, errors };
}

/**
 * 球速。input: { date, kmh, isOfficial, warmup, gunPosition, pitches, note }
 * 本番計測でなければ、ウォームアップなどの項目は保存しない。
 */
export function validateSpeed(input, today) {
  const errors = {};
  const de = dateError(input.date, today);
  if (de) errors.date = de;
  const record = {
    pitcherId: PITCHER_ID,
    date: input.date,
    kmh: readNumber(input.kmh, 'kmh', { required: true, label: '球速', unit: 'km/h', digits: 1 }, errors),
    isOfficial: !!input.isOfficial,
  };
  if (record.isOfficial) {
    record.warmup = text(input.warmup);
    record.gunPosition = text(input.gunPosition);
    record.pitches = readNumber(input.pitches, 'pitches', { label: '投げた球数', unit: '球', digits: 0, integer: true }, errors);
    record.note = text(input.note);
  }
  return finish(record, errors);
}

/** 体組成。input: { date, weightKg, fatPct, device } */
export function validateBody(input, today) {
  const errors = {};
  const de = dateError(input.date, today);
  if (de) errors.date = de;
  if (!Object.hasOwn(DEVICE_LABELS, input.device)) errors.device = '測った機械を選んでください';
  const record = {
    pitcherId: PITCHER_ID,
    date: input.date,
    weightKg: readNumber(input.weightKg, 'weightKg', { required: true, label: '体重', unit: 'kg' }, errors),
    fatPct: readNumber(input.fatPct, 'fatPct', { label: '体脂肪率', unit: '%', digits: 1 }, errors),
    device: input.device,
  };
  return finish(record, errors);
}

/** メディシンボール投げ。input: { date, distanceM, speedKmh, method, ballKg } */
export function validateMedball(input, today) {
  const errors = {};
  const de = dateError(input.date, today);
  if (de) errors.date = de;
  if (!Object.hasOwn(METHOD_LABELS, input.method)) errors.method = '測り方を選んでください';
  const record = {
    pitcherId: PITCHER_ID,
    date: input.date,
    distanceM: readNumber(input.distanceM, 'distanceM', { required: true, label: '距離', unit: 'm' }, errors),
    speedKmh: readNumber(input.speedKmh, 'speedKmh', { label: '速度', unit: 'km/h', digits: 1 }, errors),
    method: input.method,
    ballKg: readNumber(input.ballKg, 'ballKg', { required: true, label: 'ボールの重さ', unit: 'kg' }, errors),
  };
  return finish(record, errors);
}

/** 新しい順(同じ日は後から入れたものが先) */
export function sortRecent(records) {
  return [...records].sort((a, b) => (a.date === b.date ? (b.id ?? 0) - (a.id ?? 0) : a.date < b.date ? 1 : -1));
}

/** '2026-12-05' → '12/5(土)'。今年でなければ '2027/1/3(日)' */
export function shortDate(dateStr, today) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const wd = WEEKDAY_LABELS[weekdayOf(dateStr)];
  const sameYear = today && today.slice(0, 4) === dateStr.slice(0, 4);
  return `${sameYear ? '' : `${y}/`}${m}/${d}(${wd})`;
}

/** 数字を入力欄に戻すときの文字列 */
export function numberText(v) {
  return v == null ? '' : String(v);
}
