// フォーム解析アプリ(baseball-form-analyzer)との連携の計算(読み込みはしない):
// 解析に入れた球速を記録に入れる計画を作る・解析の要約を日ごとにまとめて、推移と診断に使う
import { localDateStr, toDay } from './dates.js';
import { validateSpeed } from './records.js';

const isPitching = (a) => (a?.motion ?? 'pitching') === 'pitching'; // motion がない古い解析は投球

/** 撮った日(端末のローカル時刻)。分からなければ null */
function shotDate(a) {
  const shot = new Date(a.recordedAt ?? a.createdAt);
  return Number.isNaN(shot.getTime()) ? null : localDateStr(shot);
}

/**
 * フォーム解析の球速を記録に入れる計画(1日に1つ・その日の最高)。
 * analyses: フォーム解析の見出し(motion・recordedAt・createdAt・speedKmh)
 * handled: { 日付: km/h } 前の版で「記録に入れる」「取り込まない」を押したもの。同じか遅い球速は入れない
 * done: { 日付: { id, kmh } } 自動で入れたもの
 * 返り値: { create: [{ date, kmh }], update: [{ date(解析の日), record }] }(古い順)
 * - その日に同じか速い記録があれば作らない
 * - 解析の球速が変わったら直す(日付や本番計測は変えない)。ユーザーが直した球速は変えない。削除したものは作り直さない
 */
export function planFormSpeeds({ analyses, speeds, handled = {}, done = {}, today }) {
  const best = new Map();
  for (const a of analyses ?? []) {
    if (!isPitching(a) || a?.speedKmh == null) continue;
    const { record } = validateSpeed({ date: shotDate(a), kmh: a.speedKmh }, today);
    if (record && record.kmh > (best.get(record.date) ?? 0)) best.set(record.date, record.kmh);
  }
  const create = [];
  const update = [];
  for (const [date, kmh] of [...best].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    const old = done[date];
    if (old) {
      const s = speeds.find((x) => x.id === old.id);
      if (s && s.kmh === old.kmh && kmh !== old.kmh) update.push({ date, record: { ...s, kmh } });
    } else if (!(handled[date] >= kmh) && !speeds.some((s) => s.date === date && s.kmh >= kmh)) {
      create.push({ date, kmh });
    }
  }
  return { create, update };
}

/** 推移を見る指標: 着地からリリースまでに、前足の膝が何度伸びたか(マイナスは曲がった) */
export const KNEE_EXTENSION = 'front_knee_extension';

/** 2組の平均・ばらつき(不偏の標準偏差)・数を、全部の球をまとめて計算したのと同じ値に合わせる */
function pool(a, b) {
  const n = a.n + b.n;
  const mean = (a.mean * a.n + b.mean * b.n) / n;
  const ss = (x) => (x.sd ?? 0) ** 2 * (x.n - 1) + x.n * (x.mean - mean) ** 2;
  return { mean, sd: Math.sqrt((ss(a) + ss(b)) / (n - 1)), n };
}

/** 投球の解析の要約を日ごとにまとめる(古い順)。[{ date, features: { 指標: { mean, sd, n } }, files }] */
export function formDays(analyses, today) {
  const days = new Map();
  for (const a of analyses ?? []) {
    if (!isPitching(a) || !a?.summary?.features) continue;
    const date = shotDate(a);
    if (!date || date > today) continue;
    const valid = Object.entries(a.summary.features).filter(([, v]) => Number.isFinite(v?.mean) && v.n > 0);
    if (!valid.length) continue;
    const day = days.get(date) ?? { date, features: {}, files: [] };
    for (const [id, v] of valid) day.features[id] = day.features[id] ? pool(day.features[id], v) : { mean: v.mean, sd: v.sd ?? null, n: v.n };
    if (a.videoFileName) day.files.push(a.videoFileName);
    days.set(date, day);
  }
  return [...days.values()].sort((a, b) => (a.date < b.date ? -1 : 1));
}

/** 1つの指標の推移。lo・hi は平均 ± ばらつき(1球だけの日は null) */
export function formChart(days, id, range) {
  return days.filter((d) => d.features[id]).map((d) => {
    const { mean, sd, n } = d.features[id];
    return { x: toDay(d.date), y: mean, date: d.date, sd, n, lo: sd == null ? null : mean - sd, hi: sd == null ? null : mean + sd };
  }).filter((p) => p.x >= range.from && p.x <= range.to);
}

const fixed = (v, digits) => (Math.round(Math.abs(v) * 10 ** digits) / 10 ** digits).toFixed(digits);

/** 符号つきの数字(+3.2 / −4.4 / 0.0) */
export function signed(v, digits = 1) {
  const t = fixed(v, digits);
  return Number(t) === 0 ? t : `${v < 0 ? '−' : '+'}${t}`;
}

const plain = (v, digits) => signed(v, digits).replace('+', '');

const DIAGNOSIS_ITEMS = [
  { id: KNEE_EXTENSION, label: '前足の膝の伸び(着地→リリース)', digits: 1, unit: '°', format: signed },
  { id: 'front_knee_angle@foot_plant', label: '前足の膝の角度(着地)', digits: 0, unit: '°', format: plain },
  { id: 'front_knee_angle@ball_release', label: '前足の膝の角度(リリース)', digits: 0, unit: '°', format: plain },
  { id: 'trunk_tilt@foot_plant', label: '体の前傾(着地)', digits: 1, unit: '°', format: plain },
  { id: 'trunk_tilt@ball_release', label: '体の前傾(リリース)', digits: 1, unit: '°', format: plain },
  { id: 'stride_length@foot_plant', label: '踏み出し幅(体幹の長さとの比)', digits: 1, unit: '倍', format: plain },
];

/**
 * お手本との差が大きい項目(大事な順)。[{ id, label, higher }] higher: お手本より大きい
 * 決まりはフォーム解析の比較画面と同じ: 球速と関係のある指標のうち、差がお手本の幅を超えるものを |r| × |差 ÷ 幅| の順に
 */
export function bigDifferences(day, target) {
  if (!target) return [];
  return Object.entries(target.features)
    .filter(([id, f]) => day?.features[id] && f.r != null && f.sd > 0)
    .map(([id, f]) => ({ id, label: DIAGNOSIS_ITEMS.find((i) => i.id === id)?.label ?? f.label, z: (day.features[id].mean - f.mean) / f.sd, r: f.r }))
    .filter((x) => Math.abs(x.z) > target.noDiffZ)
    .sort((a, b) => Math.abs(b.r * b.z) - Math.abs(a.r * a.z))
    .slice(0, target.topN)
    .map(({ id, label, z }) => ({ id, label, higher: z > 0 }));
}

/** 診断の文の1行目の始まり。すでに入れてあるかを見分けるのにも使う */
function heading(date) {
  const [, m, d] = date.split('-').map(Number);
  return `フォーム解析 ${m}/${d}(`;
}

/** 診断の「観察したこと」に入れる文。その日の数値がなければ null。お手本の目安(target)があれば、差も書く */
export function diagnosisText(day, target = null) {
  const items = DIAGNOSIS_ITEMS.filter((i) => day?.features[i.id]);
  if (!items.length) return null;
  const n = Math.max(...items.map((i) => day.features[i.id].n));
  const lines = [`${heading(day.date)}${n === 1 ? '1球' : `${n}球の平均 ± ばらつき`})`];
  if (target) { // 大事なことを先に
    const big = bigDifferences(day, target);
    lines.push(big.length ? 'お手本との差が大きい項目:' : 'お手本との差が大きい項目: なし',
      ...big.map((b, i) => `${i + 1}. ${b.label}がお手本より${b.higher ? '大きい' : '小さい'}`));
  }
  lines.push(...items.map((i) => {
    const { mean, sd } = day.features[i.id];
    const ref = target?.features?.[i.id];
    return `・${i.label}: ${i.format(mean, i.digits)}${sd == null ? '' : ` ± ${fixed(sd, i.digits)}`}${i.unit}${ref ? ` / お手本 ${i.format(ref.mean, i.digits)}${i.unit}` : ''}`;
  }));
  return lines.join('\n');
}

/**
 * 解析した日の結果を診断に入れる計画。
 * done: { 日付: { id, text, video } } 前に入れたもの(id が null なら、手で入れてあったので入れていない)
 * 返り値: { create: [{ date, text, video }], update: [診断], done }
 * - まだの日は新しく作る。その日の結果がすでに手で入れてあれば作らない
 * - 解析が増えて文が変わったら直す。ユーザーが書き直した文は変えない。削除したものは作り直さない
 */
export function planFormDiagnoses({ days, target, diagnoses, done = {} }) {
  const create = [];
  const update = [];
  const next = { ...done };
  for (const day of days) {
    const text = diagnosisText(day, target);
    if (!text) continue;
    const video = day.files.join('、');
    const old = done[day.date];
    if (!old) {
      const byHand = diagnoses.some((d) => d.date >= day.date && d.observation?.includes(heading(day.date)));
      if (byHand) next[day.date] = { id: null };
      else create.push({ date: day.date, text, video });
      continue;
    }
    const d = old.id == null ? null : diagnoses.find((x) => x.id === old.id);
    if (!d) continue;
    const fixed = { ...d };
    if (d.observation === old.text) fixed.observation = text;
    if ((d.videoNote ?? '') === old.video) fixed.videoNote = video || undefined;
    if (fixed.observation === d.observation && (fixed.videoNote ?? '') === (d.videoNote ?? '')) continue;
    update.push(fixed);
    next[day.date] = {
      id: d.id,
      text: d.observation === old.text ? text : old.text,
      video: (d.videoNote ?? '') === old.video ? video : old.video,
    };
  }
  return { create, update, done: next };
}
