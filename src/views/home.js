// ホーム: 今日のメニューと実施チェック、次のマイルストーンとの差、判定、バックアップのお知らせ
import { exportAll, put, remove, PITCHER_ID } from '../db.js';
import { h, toast } from '../ui.js';
import { homeSummary, toggleCheck } from '../logic/home.js';
import { shortDate, DEVICE_LABELS } from '../logic/records.js';

const STATUS_CLASS = { onTrack: 'ok', behind: 'bad', unmeasured: 'warn' };
const fmt1 = (v) => (Math.round(v * 10) / 10).toFixed(1);

export async function render(root, ctx) {
  const all = await exportAll();
  const meta = Object.fromEntries(all.meta.map((m) => [m.key, m.value]));
  const s = homeSummary({
    goal: all.goals.find((g) => g.pitcherId === PITCHER_ID) ?? all.goals[0],
    milestones: all.milestones,
    speeds: all.speeds,
    bodies: all.bodies,
    medballs: all.medballs,
    checks: all.checks,
    phases: all.phases,
    menuItems: all.menuItems,
    lastExportAt: meta.lastExportAt,
  }, ctx.today);

  root.append(
    s.backupReminder ? backupNotice(meta.lastExportAt) : null,
    h('h1', {}, 'ホーム'),
    h('p', { class: 'muted' },
      shortDate(s.today, s.today),
      s.daysLeft != null && s.daysLeft >= 0 ? `・本番(${shortDate(s.goal.date, s.today)})まで あと${s.daysLeft}日` : ''),
    menuCard(s, ctx),
    statusCard(s),
    milestoneCard(s),
  );
}

function backupNotice(lastExportAt) {
  const text = lastExportAt
    ? `最後のバックアップ(${new Date(lastExportAt).toLocaleDateString('ja-JP')})から7日以上たちました。`
    : 'まだバックアップを書き出していません。';
  return h('div', { class: 'card notice-card', role: 'status' },
    h('p', {}, text, 'スマホの不具合に備えて、書き出しておきましょう。'),
    h('a', { class: 'btn', href: '#settings' }, '設定で書き出す'));
}

function statusCard(s) {
  const { status, label, milestone, actual } = s.status;
  const card = h('section', { class: 'card status' },
    h('div', { class: 'status-head' },
      h('h2', {}, '判定'),
      h('span', { class: `pill ${STATUS_CLASS[status]}` }, label)));
  if (!milestone) {
    card.append(h('p', { class: 'muted' }, 'まだ最初の区切りの日の前です。'));
  } else if (status === 'onTrack') {
    card.append(h('p', {}, `${shortDate(milestone.date, s.today)} の目標 ${fmt1(milestone.kmh)} km/h に届いています(直前7日の最高 ${fmt1(actual)} km/h)。`));
  } else if (status === 'unmeasured') {
    card.append(h('p', {}, `${shortDate(milestone.date, s.today)} までの7日間に球速の記録がありません。次の練習で測りましょう。`));
  } else {
    card.append(
      h('p', {}, `${shortDate(milestone.date, s.today)} の目標 ${fmt1(milestone.kmh)} km/h に届いていません(直前7日の最高 ${fmt1(actual)} km/h)。`),
      h('p', { class: 'muted small' }, '見直しの候補:'),
      h('div', { class: 'actions' },
        h('a', { class: 'btn', href: '#plan/goal' }, '期限を延ばす'),
        h('a', { class: 'btn', href: '#plan/menu' }, 'メニューを見直す')),
    );
  }
  return card;
}

function milestoneCard(s) {
  const card = h('section', { class: 'card' });
  if (!s.next) {
    card.append(h('h2', {}, '次のマイルストーン'), h('p', { class: 'muted' }, '残っているマイルストーンはありません。'));
    return card;
  }
  card.append(h('h2', {}, `次のマイルストーン ${shortDate(s.next.date, s.today)}`));
  const rows = s.gaps.map((g) => {
    const now = g.actual == null ? '記録なし' : fmt1(g.actual);
    const gapText = g.gap == null ? '—' : g.reached ? '達成' : `あと${fmt1(g.gap)}`;
    return h('tr', {},
      h('th', { scope: 'row' }, g.label, h('span', { class: 'unit-s' }, g.unit)),
      h('td', {}, fmt1(g.target)),
      h('td', {}, now),
      h('td', { class: g.reached ? 'ok-text' : '' }, gapText));
  });
  card.append(h('table', { class: 'gaps' },
    h('thead', {}, h('tr', {}, h('th', {}, ''), h('th', {}, '目標'), h('th', {}, '今'), h('th', {}, '差'))),
    h('tbody', {}, rows)));

  const notes = [];
  if (s.speedNow && !s.speedNow.recent) notes.push(`球速の「今」は最後の記録(${shortDate(s.speedNow.date, s.today)})の値です。`);
  else if (s.speedNow) notes.push('球速の「今」は直近7日の最高です。');
  if (s.gaps.some((g) => g.label === '体重')) {
    notes.push(s.weightNow.insufficient
      ? '体重は直近7日のうち5日以上の記録で平均します(今はデータ不足)。'
      : `体重の「今」は${DEVICE_LABELS[s.weightNow.device]}の7日平均です。`);
  }
  for (const n of notes) card.append(h('p', { class: 'hint' }, n));
  return card;
}

function menuCard(s, ctx) {
  const card = h('section', { class: 'card' }, h('h2', {}, '今日のメニュー'));
  if (!s.phase) {
    card.append(h('p', { class: 'muted' }, s.upcomingPhase
      ? `「${s.upcomingPhase.name}」は ${shortDate(s.upcomingPhase.from, s.today)} から始まります。`
      : '今日に当てはまる段階がありません。計画の画面で段階を確かめてください。'));
    return card;
  }
  card.append(h('p', { class: 'phase' }, h('strong', {}, s.phase.name), s.phase.aim ? h('span', { class: 'muted small' }, ` ${s.phase.aim}`) : null));
  if (s.menu.length === 0) {
    card.append(h('p', { class: 'muted' }, '今日は休みです。'));
    return card;
  }
  card.append(h('ol', { class: 'menu' }, s.menu.map((m) => h('li', {},
    h('div', { class: 'menu-name' }, m.name),
    h('div', { class: 'menu-rx' }, m.prescription),
    m.aim ? h('div', { class: 'muted small' }, m.aim) : null))));

  const done = !!s.check?.done;
  const heavy = !!s.check?.tooHeavy;
  const press = async (action) => {
    const next = toggleCheck(s.check, action, s.today);
    if (next) await put('checks', next);
    else await remove('checks', [PITCHER_ID, s.today]);
    toast(next == null ? 'チェックを外しました'
      : action === 'heavy' && next.tooHeavy ? '「重すぎた」を記録しました(来週は重さを据え置きます)'
        : action === 'heavy' ? '「重すぎた」を外しました'
          : '「やった」を記録しました');
    await ctx.refresh();
  };
  card.append(h('div', { class: 'checks' },
    h('button', { type: 'button', class: `btn check${done ? ' on' : ''}`, 'aria-pressed': String(done), onclick: () => press('done') },
      done ? '✓ やった' : 'やった'),
    s.hasWeighted
      ? h('button', { type: 'button', class: `btn check heavy${heavy ? ' on' : ''}`, 'aria-pressed': String(heavy), onclick: () => press('heavy') },
        heavy ? '✓ 重すぎた' : '重すぎた')
      : null));
  if (s.hasWeighted) card.append(h('p', { class: 'hint' }, '「重すぎた」をつけると、その種目の来週の重さを増やしません。2週続けると約1割下げます。'));
  return card;
}
