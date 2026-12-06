// 今日: その日にやることのチェックリストと、次の目標
import { exportAll, get, put, remove, PITCHER_ID } from '../db.js';
import { h, help, toast } from '../ui.js';
import { syncHevy } from '../hevy.js';
import { homeSummary, toggleItem, toggleHeavy } from '../logic/home.js';
import { shortDate } from '../logic/records.js';

const STATUS_CLASS = { onTrack: 'ok', behind: 'bad', unmeasured: 'warn' };
const fmt1 = (v) => (Math.round(v * 10) / 10).toFixed(1);
const monthDay = (d) => `${Number(d.slice(5, 7))}/${Number(d.slice(8))}`;
const opened = new Set(); // ねらいを開いている種目(チェックで描き直しても開いたまま)
let saving = Promise.resolve(); // 続けてタップしても1つずつ保存する
const AUTO_SYNC_MS = 60 * 1000; // 今日を開いたときに Hevy を読む間隔(描き直すたびには読まない)
let lastAutoSync = 0;
let hevyError = null; // 最後に読めなかった理由(つぎに読めたら消す)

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
    diagnoses: all.diagnoses,
    phases: all.phases,
    menuItems: all.menuItems,
    lastExportAt: meta.lastExportAt,
  }, ctx.today);

  root.append(...[
    header(s),
    s.menu.length ? todoCard(s, ctx) : offCard(s),
    meta.hevyApiKey ? hevyLine(meta.hevySyncedAt, ctx) : null,
    goalCard(s),
    s.backupReminder ? backupNotice(meta.lastExportAt) : null,
  ].filter(Boolean));

  if (meta.hevyApiKey && Date.now() - lastAutoSync > AUTO_SYNC_MS) {
    lastAutoSync = Date.now();
    readHevy(ctx, false);
  }
}

/** Hevy から読む。新しくチェックをつけたら描き直す。manual なら結果を必ず知らせる */
async function readHevy(ctx, manual) {
  try {
    const r = await syncHevy({ today: ctx.today });
    hevyError = null;
    if (r?.message) toast(r.message, 4000);
    else if (manual) toast('Hevy から読みました(新しくつけるチェックはありません)');
  } catch (e) {
    hevyError = e.message;
    if (manual) toast(e.message, 5000);
  }
  if (location.hash === '' || location.hash.startsWith('#home')) await ctx.refresh();
}

const clock = (iso) => new Date(iso).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' });

function hevyLine(syncedAt, ctx) {
  const text = hevyError ? `Hevy: ${hevyError}`
    : syncedAt ? `Hevy: ${new Date(syncedAt).toDateString() === new Date().toDateString() ? '' : `${new Date(syncedAt).toLocaleDateString('ja-JP', { month: 'numeric', day: 'numeric' })} `}${clock(syncedAt)} に読みました`
      : 'Hevy: まだ読んでいません';
  return h('div', { class: 'hevy-line' },
    h('span', { class: hevyError ? 'error small' : 'muted small' }, text),
    h('button', {
      type: 'button',
      class: 'btn small',
      onclick: (e) => {
        e.currentTarget.disabled = true;
        lastAutoSync = Date.now();
        readHevy(ctx, true);
      },
    }, '今すぐ読む'));
}

function header(s) {
  const n = s.menu.length;
  const title = !s.phase ? '今日'
    : n ? `今日は ${n}種目`
      : s.phaseEmpty ? '今日のメニューは未定' : '今日は休み';
  const out = h('header', { class: 'today-head' },
    h('p', { class: 'muted small' },
      shortDate(s.today, s.today),
      s.daysLeft != null && s.daysLeft >= 0 ? `・本番まで あと${s.daysLeft}日` : ''),
    h('div', { class: 'today-title' },
      h('h1', {}, title),
      n ? h('span', { class: s.allDone ? 'pill ok' : 'today-count' }, s.allDone ? '✓ 全部やった' : `${s.doneIds.length} / ${n}`) : null));
  if (n) {
    const fill = h('span');
    fill.style.width = `${Math.round((s.doneIds.length / n) * 100)}%`;
    out.append(h('div', {
      class: `progress${s.allDone ? ' full' : ''}`,
      role: 'progressbar',
      'aria-label': 'やった種目',
      'aria-valuemin': '0',
      'aria-valuemax': String(n),
      'aria-valuenow': String(s.doneIds.length),
    }, fill));
  }
  if (s.phase) out.append(h('p', { class: 'muted small phase-line' }, `${s.phase.name}(〜${monthDay(s.phase.to)})`));
  return out;
}

function todoCard(s, ctx) {
  const ids = s.menu.map((m) => m.id);
  // 保存の直前に今の記録を読み直す(描き直す前に続けて押しても取りこぼさない)
  const save = (change, message) => {
    saving = saving.then(async () => {
      const key = [PITCHER_ID, s.today];
      const cur = (await get('checks', key)) ?? null;
      const next = change(cur);
      if (next) await put('checks', next);
      else await remove('checks', key);
      const text = message(cur, next);
      if (text) toast(text);
      await ctx.refresh();
    }).catch((e) => toast(`保存できませんでした: ${e.message}`));
  };

  const rows = s.menu.map((m) => {
    const done = s.doneIds.includes(m.id);
    const aimId = `aim-${m.id}`;
    const aim = m.aim ? h('p', { class: 'todo-aim', id: aimId, hidden: !opened.has(m.id) }, m.aim) : null;
    const text = [h('span', { class: 'todo-name' }, m.name), h('span', { class: 'todo-rx' }, m.prescription)];
    return h('li', { class: `todo-row${done ? ' done' : ''}` },
      h('button', {
        type: 'button',
        class: 'todo-check',
        'aria-pressed': String(done),
        'aria-label': `${m.name}をやった`,
        onclick: () => save(
          (cur) => toggleItem(cur, m.id, ids, s.today),
          (cur, next) => (next?.done && !cur?.done ? '全部やりました。おつかれさま!' : null),
        ),
      }, h('span', { class: 'box', 'aria-hidden': 'true' })),
      aim
        ? h('button', {
          type: 'button',
          class: 'todo-body',
          'aria-expanded': String(opened.has(m.id)),
          'aria-controls': aimId,
          onclick: (e) => {
            const open = !opened.has(m.id);
            if (open) opened.add(m.id);
            else opened.delete(m.id);
            e.currentTarget.setAttribute('aria-expanded', String(open));
            aim.hidden = !open;
          },
        }, text)
        : h('div', { class: 'todo-body' }, text),
      aim);
  });

  const card = h('section', { class: 'card todo-card', 'aria-label': '今日のメニュー' },
    h('ul', { class: 'todo' }, rows));

  if (s.hasWeighted) {
    const heavy = !!s.check?.tooHeavy;
    card.append(h('div', { class: 'heavy-row' },
      h('button', {
        type: 'button',
        class: `btn small check heavy${heavy ? ' on' : ''}`,
        'aria-pressed': String(heavy),
        onclick: () => save(
          (cur) => toggleHeavy(cur, ids, s.today),
          (cur, next) => (next?.tooHeavy ? '「重すぎた」を記録しました(来週は重さを据え置きます)' : '「重すぎた」を外しました'),
        ),
      }, heavy ? '✓ 重すぎた' : '重すぎた'),
      help('きつかった日につけると、来週の重さを据え置きます。', '重すぎた')));
  }
  return card;
}

/** 種目がない日: 休み・メニュー未定・段階の前 */
function offCard(s) {
  if (!s.phase) {
    return h('section', { class: 'card' }, h('p', { class: 'muted' }, s.upcomingPhase
      ? `「${s.upcomingPhase.name}」は ${shortDate(s.upcomingPhase.from, s.today)} から始まります。`
      : '今日に当てはまる段階がありません。予定の「計画を直す」で段階を確かめてください。'));
  }
  if (s.phaseEmpty) {
    return h('section', { class: 'card' },
      h('p', { class: 'muted' }, 'この段階のメニューはまだ作っていません。'),
      h('a', { class: 'btn', href: '#plan/menu' }, 'メニューを作る'));
  }
  if (!s.nextDay) return h('section', { class: 'card' }, h('p', { class: 'muted' }, 'しっかり休みましょう。'));
  const when = s.nextDay.days === 1 ? `明日 ${shortDate(s.nextDay.date, s.today)}` : shortDate(s.nextDay.date, s.today);
  return h('section', { class: 'card next-day' },
    h('h2', {}, `次は ${when}・${s.nextDay.names.length}種目`),
    h('p', { class: 'muted small' }, s.nextDay.names.join('、')),
    h('a', { class: 'btn', href: '#calendar' }, '予定を見る'));
}

function goalCard(s) {
  if (!s.next) return null;
  const { status, label, milestone, actual } = s.status;
  const card = h('section', { class: 'card next-goal' },
    h('div', { class: 'goal-head' },
      h('h2', {}, `次の目標 ${shortDate(s.next.date, s.today)}`),
      // 最初の区切りの日より前は、判定するものがないので出さない
      milestone ? h('span', { class: `pill small ${STATUS_CLASS[status]}` }, label) : null));

  card.append(h('ul', { class: 'goal-rows' }, s.gaps.map((g) => {
    const now = g.actual != null ? `今 ${fmt1(g.actual)}`
      : g.label === '体重' && s.weightNow.insufficient ? '今 データ不足' : '今 記録なし';
    const gap = g.gap == null ? null : g.reached ? '達成' : `あと${fmt1(g.gap)}`;
    return h('li', {},
      h('span', { class: 'goal-label' }, g.label),
      h('strong', {}, `${fmt1(g.target)} ${g.unit}`),
      h('span', { class: 'muted small' }, now, gap ? h('span', { class: g.reached ? 'ok-text' : '' }, `・${gap}`) : null));
  })));

  if (status === 'behind') {
    card.append(
      h('p', { class: 'small' }, `${shortDate(milestone.date, s.today)} の目標 ${fmt1(milestone.kmh)} km/h に届きませんでした(直前7日の最高 ${fmt1(actual)})。`),
      h('div', { class: 'actions' },
        h('a', { class: 'btn', href: '#plan/goal' }, '期限を延ばす'),
        h('a', { class: 'btn', href: '#plan/menu' }, 'メニューを見直す')));
  } else if (status === 'unmeasured') {
    card.append(h('p', { class: 'small' }, `${shortDate(milestone.date, s.today)} までの7日間に球速の記録がありません。`));
  }
  card.append(h('a', { class: 'btn record-link', href: '#record' }, '球速を記録する'));
  return card;
}

function backupNotice(lastExportAt) {
  const text = lastExportAt
    ? `最後のバックアップ(${new Date(lastExportAt).toLocaleDateString('ja-JP')})から7日以上たちました。`
    : 'まだバックアップしていません。';
  return h('p', { class: 'notice-line', role: 'status' },
    text, h('a', { href: '#settings' }, '設定で書き出す'));
}
