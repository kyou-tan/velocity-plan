// 予定: 月ごとのカレンダーで「この日にこれをやる」を見る。日付をタップするとその日の種目と重さ
import { exportAll, PITCHER_ID } from '../db.js';
import { h, help, helpHeading } from '../ui.js';
import { shortDate } from '../logic/records.js';
import { WEEKDAY_LABELS } from '../logic/menu.js';
import { diffDays } from '../logic/dates.js';
import {
  monthOf, shiftMonth, monthBounds, pickMonth, monthWeeks, phaseTones, dayPlan, cellLabel, weekPattern,
} from '../logic/calendar.js';

let selected = null; // タップした日(画面を切り替えても覚えておく)

const fmt1 = (v) => (Math.round(v * 10) / 10).toFixed(1);

export async function render(root, ctx) {
  const all = await exportAll();
  const goal = all.goals.find((g) => g.pitcherId === PITCHER_ID) ?? all.goals[0] ?? null;
  const data = { goal, phases: all.phases, menuItems: all.menuItems, milestones: all.milestones, checks: all.checks };
  const { today } = ctx;
  const bounds = monthBounds(goal, today);
  const month = pickMonth(ctx.sub || (selected ? monthOf(selected) : ''), bounds, today);
  if (!selected || monthOf(selected) !== month) {
    selected = monthOf(today) === month ? today : `${month}-01`;
  }
  const tones = phaseTones(all.phases, goal?.pauses ?? []);
  const plans = new Map();
  const planOf = (d) => {
    if (!plans.has(d)) plans.set(d, dayPlan(d, data, today));
    return plans.get(d);
  };

  const detail = h('section', { class: 'card day-detail', 'aria-live': 'polite' });
  const weekCard = h('section', { class: 'card week-card' });
  const showDay = (d) => {
    selected = d;
    for (const b of root.querySelectorAll('.day')) b.setAttribute('aria-pressed', String(b.dataset.date === d));
    detail.replaceChildren(...dayDetail(planOf(d), goal, today));
    weekCard.replaceChildren(...weekView(planOf(d).phase ?? monthPhase(all.phases, month), all.menuItems));
  };

  const daysLeft = goal ? diffDays(today, goal.targetDate) : null;
  root.append(
    ...helpHeading('h1', '予定', '日付をタップすると、その日の種目と重さが出ます。◆=マイルストーン ✓=やった 斜線=練習が止まる期間 下の線の色=段階'),
    h('div', { class: 'page-sub' },
      goal && daysLeft >= 0 ? h('p', { class: 'muted' }, `本番(${shortDate(goal.targetDate, today)})まで あと${daysLeft}日`) : h('span'),
      h('a', { class: 'btn small', href: '#plan/goal' }, '計画を直す')),
    monthNav(month, bounds, today),
    phaseLegend(all.phases, month, tones, today),
    calendarTable(month, planOf, tones, showDay, detail),
    detail,
    weekCard,
  );
  showDay(selected);
}

function monthNav(month, bounds, today) {
  const [y, m] = month.split('-').map(Number);
  const link = (target, text, label) => (target < bounds.first || target > bounds.last
    ? h('span', { class: 'btn', 'aria-disabled': 'true', 'aria-label': label }, text)
    : h('a', { class: 'btn', href: `#calendar/${target}`, 'aria-label': label }, text));
  return h('div', { class: 'cal-nav' },
    link(shiftMonth(month, -1), '‹', '前の月'),
    h('h2', {}, `${y}年${m}月`),
    monthOf(today) !== month ? h('a', { class: 'btn', href: `#calendar/${monthOf(today)}` }, '今月') : null,
    link(shiftMonth(month, 1), '›', '次の月'));
}

/** この月にかかる段階(色・名前・期間) */
function phaseLegend(phases, month, tones, today) {
  const from = `${month}-01`;
  const to = `${month}-31`;
  const list = [...phases].filter((p) => p.from <= to && p.to >= from).sort((a, b) => (a.from < b.from ? -1 : 1));
  if (!list.length) return h('p', { class: 'muted small' }, 'この月にかかる段階はありません。');
  return h('ul', { class: 'legend phase-legend' }, list.map((p) => h('li', {},
    h('span', { class: `sw tone-${tones[p.id] ?? 0}`, 'aria-hidden': 'true' }),
    h('strong', {}, p.name),
    h('span', { class: 'muted' }, ` ${shortDate(p.from, today)}〜${shortDate(p.to, today)}`))));
}

function calendarTable(month, planOf, tones, showDay, detail) {
  const head = h('tr', {}, WEEKDAY_LABELS.map((w, i) => h('th', { scope: 'col', class: i === 0 ? 'sun' : i === 6 ? 'sat' : '' }, w)));
  const rows = monthWeeks(month).map((week) => h('tr', {}, week.map((d) => {
    if (!d) return h('td', {});
    const p = planOf(d);
    const label = cellLabel(p);
    const marks = `${p.milestone && !p.isTarget ? '◆' : ''}${p.check?.done ? '✓' : ''}`;
    const cls = ['day', `tone-${p.phase ? tones[p.phase.id] ?? 0 : 'none'}`];
    if (p.paused) cls.push('paused');
    if (p.isToday) cls.push('today');
    if (p.past) cls.push('past');
    if (p.isTarget) cls.push('target');
    const spoken = [
      `${Number(d.slice(5, 7))}月${Number(d.slice(8))}日(${WEEKDAY_LABELS[p.weekday]})`,
      p.isToday ? '今日' : '',
      p.phase?.name ?? '',
      label,
      p.milestone && !p.isTarget ? 'マイルストーン' : '',
      p.check?.done ? 'やった' : '',
    ].filter(Boolean).join(' ');
    return h('td', {}, h('button', {
      type: 'button',
      class: cls.join(' '),
      'data-date': d,
      'aria-pressed': 'false',
      'aria-label': spoken,
      onclick: () => {
        showDay(d);
        // 下の「その日の予定」が見えるところまで動かす
        detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
      },
    },
    h('span', { class: 'dn' }, String(Number(d.slice(8)))),
    h('span', { class: 'lb' }, label || ' '),
    marks ? h('span', { class: 'mk', 'aria-hidden': 'true' }, marks) : null));
  })));
  return h('table', { class: 'cal' }, h('thead', {}, head), h('tbody', {}, rows));
}

function dayDetail(p, goal, today) {
  const title = h('h2', {}, shortDate(p.date, today), p.isToday ? h('span', { class: 'h-unit' }, '今日') : null);
  const out = [title];
  // 先の日の重さは「重すぎた」で変わることを、知りたいときだけ見られるように
  if (!p.past && !p.isToday && p.items.some((m) => m.weighted)) {
    const [btn, body] = help('先の重さは「重すぎた」がない場合の予定です。「重すぎた」をつけると変わります。', '先の重さ');
    out.splice(0, 1, h('div', { class: 'help-head' }, title, btn), body);
  }
  const tags = [];
  if (p.isTarget) tags.push(h('span', { class: 'pill bad' }, '本番'));
  else if (p.milestone) tags.push(h('span', { class: 'pill accent' }, 'マイルストーン'));
  if (p.paused) tags.push(h('span', { class: 'pill neutral' }, '練習が止まる期間'));
  if (p.check?.done) tags.push(h('span', { class: 'pill ok' }, '✓ やった'));
  if (p.check?.tooHeavy) tags.push(h('span', { class: 'pill warn' }, '重すぎた'));
  if (tags.length) out.push(h('div', { class: 'tags' }, tags));

  if (p.milestone) {
    const parts = [`球速 ${fmt1(p.milestone.kmh)} km/h`];
    if (p.milestone.weightKg != null) parts.push(`体重 ${fmt1(p.milestone.weightKg)} kg`);
    if (p.milestone.medballM != null) parts.push(`メディシンボール ${fmt1(p.milestone.medballM)} m`);
    out.push(h('p', {}, p.isTarget ? '本番の計測日。目標 ' : 'この日の目標: ', h('strong', {}, parts.join('・'))));
  } else if (p.isTarget && goal) {
    out.push(h('p', {}, '本番の計測日。目標 ', h('strong', {}, `球速 ${fmt1(goal.targetKmh)} km/h`)));
  }

  if (p.phase) {
    out.push(h('p', { class: 'phase' }, h('strong', {}, p.phase.name), p.phase.aim ? h('span', { class: 'muted small' }, ` ${p.phase.aim}`) : null));
  }
  if (p.items.length) {
    out.push(h('ol', { class: 'menu' }, p.items.map((m) => h('li', {},
      h('div', { class: 'menu-name' }, m.name),
      h('div', { class: 'menu-rx' }, m.text),
      m.aim ? h('div', { class: 'muted small' }, m.aim) : null))));
  } else if (!p.phase) {
    out.push(h('p', { class: 'muted' }, p.paused ? '練習が止まる期間です。' : 'どの段階にも入っていない日です。'));
  } else if (p.phaseEmpty) {
    out.push(
      h('p', { class: 'muted' }, 'この段階のメニューはまだ作っていません。'),
      h('a', { class: 'btn', href: '#plan/menu' }, 'メニューを作る'));
  } else {
    out.push(h('p', { class: 'muted' }, p.paused ? '練習が止まる期間です。' : '休みの日です。'));
  }
  return out;
}

/** 月の初めにかかる段階(選んだ日が段階の外のとき用) */
function monthPhase(phases, month) {
  const from = `${month}-01`;
  return [...phases].sort((a, b) => (a.from < b.from ? -1 : 1)).find((p) => p.to >= from) ?? null;
}

function weekView(phase, menuItems) {
  if (!phase) return [h('h2', {}, '1週間の流れ'), h('p', { class: 'muted' }, '段階がありません。')];
  const rows = weekPattern(phase, menuItems);
  if (rows.every((r) => !r.names.length)) {
    return [h('h2', {}, `「${phase.name}」の1週間`), h('p', { class: 'muted' }, 'メニューはまだありません。')];
  }
  return [
    h('h2', {}, `「${phase.name}」の1週間`),
    h('dl', { class: 'week-pattern' }, rows.flatMap((r) => [
      h('dt', { class: r.weekday === 0 ? 'sun' : r.weekday === 6 ? 'sat' : '' }, r.label),
      h('dd', { class: r.names.length ? '' : 'muted' }, r.names.length ? r.names.join('、') : '休み'),
    ])),
  ];
}
