// ホーム画面に出す内容をまとめる(画面から切り離して テストする)
import { toDay, diffDays, addDays } from './dates.js';
import { menuFor, formatPrescription, hasWeight } from './menu.js';
import { targetKg } from './weights.js';
import { rollingAverage, splitByDevice, FIELDS } from './body.js';
import { nextMilestone, speedStatus, STATUS_LABELS } from './compare.js';
import { needsBackupReminder } from './backupFormat.js';
import { PITCHER_ID } from './records.js';

const round1 = (x) => Math.round(x * 10) / 10;

/** 今の球速: 今日を含む直近7日の最高。なければ最後に記録した日の最高 */
export function currentSpeed(speeds, today) {
  const past = speeds.filter((s) => s.date <= today);
  if (past.length === 0) return null;
  const end = toDay(today);
  const recent = past.filter((s) => toDay(s.date) > end - 7);
  if (recent.length) {
    return { value: Math.max(...recent.map((s) => s.kmh)), date: null, recent: true };
  }
  const lastDate = past.reduce((m, s) => (s.date > m ? s.date : m), past[0].date);
  const sameDay = past.filter((s) => s.date === lastDate);
  return { value: Math.max(...sameDay.map((s) => s.kmh)), date: lastDate, recent: false };
}

/** 今の体重: 7日平均(家を優先、足りなければジム)。どちらも足りなければ insufficient */
export function currentWeight(bodies, today) {
  const { home, gym } = splitByDevice(bodies.filter((b) => b.date <= today));
  for (const [device, recs] of [['home', home], ['gym', gym]]) {
    const avg = rollingAverage(recs, today, FIELDS.weight);
    if (!avg.insufficient) return { value: avg.value, device, insufficient: false };
  }
  return { value: null, device: null, insufficient: true };
}

/** 今のメディシンボール: 最後に記録した日の最長距離 */
export function currentMedball(medballs, today) {
  const past = medballs.filter((m) => m.date <= today);
  if (past.length === 0) return null;
  const lastDate = past.reduce((m, r) => (r.date > m ? r.date : m), past[0].date);
  return { value: Math.max(...past.filter((r) => r.date === lastDate).map((r) => r.distanceM)), date: lastDate };
}

/** 体重を増やす目標か減らす目標か */
export function weightDirection(goal) {
  const t = goal?.weightTarget;
  if (!t || t.start == null || t.target == null) return 'up';
  return Number(t.target) >= Number(t.start) ? 'up' : 'down';
}

/**
 * その日にチェック済みの種目の id(今日のメニューの順)。
 * 種目ごとのチェックがない古い記録で「やった」がついていれば、全部済み扱い。
 */
export function checkedIds(check, itemIds) {
  if (!check) return [];
  if (Array.isArray(check.items)) return itemIds.filter((id) => check.items.includes(id));
  return check.done ? [...itemIds] : [];
}

function dayCheck(date, items, itemIds, tooHeavy) {
  if (!items.length && !tooHeavy) return null; // 何もついていなければ記録を消す
  return { pitcherId: PITCHER_ID, date, done: itemIds.length > 0 && items.length === itemIds.length, tooHeavy, items };
}

/** 種目にチェックを足したあとのその日の記録(すでについているものはそのまま)。Hevy から読んだときに使う */
export function addItems(existing, addIds, itemIds, date) {
  const set = new Set([...checkedIds(existing, itemIds), ...addIds]);
  return dayCheck(date, itemIds.filter((id) => set.has(id)), itemIds, !!existing?.tooHeavy);
}

/** 種目のチェックを切り替えたあとのその日の記録。全部ついたら「やった」。null なら記録を消す */
export function toggleItem(existing, itemId, itemIds, date) {
  const set = new Set(checkedIds(existing, itemIds));
  if (set.has(itemId)) set.delete(itemId);
  else set.add(itemId);
  return dayCheck(date, itemIds.filter((id) => set.has(id)), itemIds, !!existing?.tooHeavy);
}

/** 「重すぎた」を切り替えたあとのその日の記録(種目のチェックはそのまま)。null なら記録を消す */
export function toggleHeavy(existing, itemIds, date) {
  return dayCheck(date, checkedIds(existing, itemIds), itemIds, !existing?.tooHeavy);
}

/** 今日より後で、いちばん近い種目のある日(2週間先まで) */
export function nextTrainingDay(today, phases, menuItems) {
  for (let i = 1; i <= 14; i++) {
    const date = addDays(today, i);
    const { items } = menuFor(date, phases, menuItems);
    if (items.length) return { date, days: i, names: items.map((m) => m.name) };
  }
  return null;
}

/** マイルストーンとの差の1行 */
function gapRow(label, unit, target, actual, direction = 'up') {
  if (target == null) return null;
  if (actual == null) return { label, unit, target, actual: null, gap: null, reached: false };
  const gap = round1(direction === 'down' ? actual - target : target - actual);
  return { label, unit, target, actual: round1(actual), gap, reached: gap <= 0 };
}

/**
 * ホームの中身。
 * data: { goal, milestones, speeds, bodies, medballs, checks, diagnoses, phases, menuItems, lastExportAt }
 */
export function homeSummary(data, today, now = new Date()) {
  const {
    goal, milestones = [], speeds = [], bodies = [], medballs = [], checks = [], diagnoses = [], phases = [], menuItems = [],
  } = data;

  // 今日のメニュー
  const { phase, items } = menuFor(today, phases, menuItems);
  const check = checks.find((c) => c.date === today) ?? null;
  const menu = items.map((item) => {
    const kg = phase ? targetKg(item, phase, today, checks) : null;
    return { id: item.id, name: item.name, prescription: formatPrescription(item, kg), aim: item.aim ?? '', weighted: hasWeight(item) };
  });
  const doneIds = checkedIds(check, menu.map((m) => m.id));
  const upcomingPhase = phase ? null : [...phases].sort((a, b) => (a.from < b.from ? -1 : 1)).find((p) => p.from > today) ?? null;

  // 次のマイルストーンと今の差
  const next = nextMilestone(milestones, today);
  const speedNow = currentSpeed(speeds, today);
  const weightNow = currentWeight(bodies, today);
  const medballNow = currentMedball(medballs, today);
  const gaps = next ? [
    gapRow('球速', 'km/h', next.kmh, speedNow?.value ?? null),
    gapRow('体重', 'kg', next.weightKg ?? null, weightNow.value, weightDirection(goal)),
    gapRow('メディシンボール', 'm', next.medballM ?? null, medballNow?.value ?? null),
  ].filter(Boolean) : [];

  const status = speedStatus(milestones, speeds, today);

  return {
    today,
    daysLeft: goal ? diffDays(today, goal.targetDate) : null,
    goal: goal ? { date: goal.targetDate, kmh: goal.targetKmh } : null,
    phase,
    upcomingPhase,
    phaseEmpty: !!phase && !menuItems.some((m) => m.phaseId === phase.id),
    menu,
    doneIds,
    allDone: menu.length > 0 && doneIds.length === menu.length,
    nextDay: menu.length ? null : nextTrainingDay(today, phases, menuItems),
    hasWeighted: menu.some((m) => m.weighted),
    check,
    next,
    speedNow,
    weightNow,
    medballNow,
    gaps,
    status: { ...status, label: STATUS_LABELS[status.status] },
    // 記録が1件もないうちは、バックアップのお知らせを出さない
    backupReminder: [speeds, bodies, medballs, checks, diagnoses].some((a) => a.length > 0)
      && needsBackupReminder(data.lastExportAt ?? null, now),
  };
}
