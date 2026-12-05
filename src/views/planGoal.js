// 計画 > 目標(F1)と無理がないかの判定(F2)
import { getAll, put, replaceStore, PITCHER_ID } from '../db.js';
import { h, field, numberInput, showErrors, toast, readForm } from '../ui.js';
import { assessGoal, DEFAULT_BANDS } from '../logic/feasibility.js';
import { generateMilestones } from '../logic/milestones.js';
import { validateGoal, goalToInput } from '../logic/plan.js';
import { shortDate } from '../logic/records.js';

const LEVEL_CLASS = { realistic: 'ok', tight: 'warn', unrealistic: 'bad' };
const f2 = (v) => (Math.round(v * 100) / 100).toFixed(2);
const longDate = (d) => {
  if (!d) return '—';
  const [y, m, day] = d.split('-').map(Number);
  return `${y}年${m}月${day}日`;
};

let editing = false;
let preset = null; // 提案の日付を選んだとき、編集欄に入れておく値

export async function render(root, ctx) {
  const [goals, bandsRaw, milestones] = await Promise.all([getAll('goals'), getAll('bands'), getAll('milestones')]);
  const goal = goals.find((g) => g.pitcherId === PITCHER_ID) ?? goals[0];
  const bands = bandsRaw.length === 3 ? bandsRaw : DEFAULT_BANDS;
  if (!goal) {
    root.append(h('p', { class: 'error' }, '目標がありません。'));
    return;
  }
  if (editing) {
    root.append(goalForm(goal, bands, milestones, ctx));
    return;
  }
  root.append(goalCard(goal, ctx), judgmentCard(goal, bands, ctx));
}

function goalCard(goal, ctx) {
  const rows = [
    ['開始', `${longDate(goal.startDate)} ${goal.startKmh} km/h`],
    ['目標', `${longDate(goal.targetDate)} ${goal.targetKmh} km/h`],
    ['練習が止まる期間', goal.pauses?.length
      ? goal.pauses.map((p) => `${shortDate(p.from, ctx.today)}〜${shortDate(p.to, ctx.today)}`).join('、')
      : 'なし'],
    ['体重の目標', goal.weightTarget ? `${goal.weightTarget.start} → ${goal.weightTarget.target} kg` : '未設定'],
    ['メディシンボールの目標', goal.medballTarget ? `${goal.medballTarget.start} → ${goal.medballTarget.target} m` : '未設定'],
  ];
  return h('section', { class: 'card' },
    h('h2', {}, '目標'),
    h('dl', { class: 'facts' }, rows.flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)])),
    h('div', { class: 'actions' },
      h('button', { type: 'button', class: 'btn primary', onclick: () => { editing = true; preset = null; ctx.refresh(); } }, '目標を変える')));
}

/** 判定の中身(編集中のプレビューでも使う) */
function judgment(goal, bands, { onPick } = {}) {
  const a = assessGoal(goal, bands);
  const pace = (name) => bands.find((b) => b.name === name)?.kmhPerMonth;
  const box = h('div', { class: 'judgment' },
    h('div', { class: 'status-head' },
      h('h2', {}, '無理がないか'),
      h('span', { class: `pill ${LEVEL_CLASS[a.level]}` }, a.label)),
    h('p', {}, `必要なペース: 月 ${f2(a.pace)} km/h(練習できる期間 ${f2(a.months)}か月)`),
    h('p', { class: 'muted small' }, `比べる帯: 慎重 ${pace('cautious')}・標準 ${pace('standard')}・楽観 ${pace('optimistic')} km/h/月`),
  );
  if (a.level === 'unrealistic') {
    box.append(h('p', { class: 'warn-text' }, '⚠ 楽観の帯よりも速いペースが必要です。期限を延ばすことを考えてください。'));
  }
  if (a.level !== 'realistic') {
    const sug = [['standard', '標準'], ['optimistic', '楽観']].filter(([k]) => a.suggestions[k]);
    box.append(
      h('p', {}, '届く日の目安:'),
      h('ul', { class: 'suggest' }, sug.map(([k, label]) => h('li', {},
        `${label}のペースなら ${longDate(a.suggestions[k])}`,
        onPick && a.suggestions[k] !== goal.targetDate
          ? h('button', { type: 'button', class: 'btn small', onclick: () => onPick(a.suggestions[k]) }, 'この日にする')
          : null))),
      h('p', { class: 'muted small' }, '採用するかはあなたが決めます。元の期限のままでも進められます。'),
    );
  }
  return box;
}

function judgmentCard(goal, bands, ctx) {
  return h('section', { class: 'card' }, judgment(goal, bands, {
    onPick: (date) => { editing = true; preset = { targetDate: date }; ctx.refresh(); },
  }));
}

function pauseRow(p, i, onRemove) {
  return h('div', { class: 'pause-row' },
    h('div', { class: 'pause-dates' },
      h('input', { type: 'date', value: p.from ?? '', 'aria-label': `止まる期間${i + 1}の始まり`, dataset: { part: 'from' } }),
      h('span', {}, '〜'),
      h('input', { type: 'date', value: p.to ?? '', 'aria-label': `止まる期間${i + 1}の終わり`, dataset: { part: 'to' } }),
      h('button', { type: 'button', class: 'btn small', onclick: onRemove, 'aria-label': `止まる期間${i + 1}を消す` }, '消す')),
    h('p', { class: 'field-error', dataset: { for: `pause${i}` } }));
}

function goalForm(goal, bands, milestones, ctx) {
  const v = { ...goalToInput(goal), ...(preset ?? {}) };
  const form = h('form', { class: 'card form', novalidate: true, autocomplete: 'off' });
  const pausesBox = h('div', { class: 'pauses' });
  let pauses = v.pauses.length ? v.pauses : [];

  const readPauses = () => [...pausesBox.querySelectorAll('.pause-row')].map((row) => ({
    from: row.querySelector('[data-part=from]').value,
    to: row.querySelector('[data-part=to]').value,
  }));
  const drawPauses = () => {
    pausesBox.replaceChildren(...pauses.map((p, i) => pauseRow(p, i, () => {
      pauses = readPauses();
      pauses.splice(i, 1);
      drawPauses();
      updatePreview();
    })));
  };

  const preview = h('div', { class: 'preview' });
  const collect = () => ({ ...readForm(form), pauses: readPauses() });
  const updatePreview = () => {
    const { record } = validateGoal(collect());
    preview.replaceChildren(record
      ? judgment(record, bands, { onPick: (date) => { form.elements.targetDate.value = date; updatePreview(); } })
      : h('p', { class: 'muted small' }, '入力がそろうと、ここに判定が出ます。'));
  };

  form.append(
    h('h2', {}, '目標を変える'),
    h('div', { class: 'grid2' },
      field({ label: '開始日', key: 'startDate', input: h('input', { type: 'date', value: v.startDate }) }),
      field({ label: '開始時の球速', key: 'startKmh', unit: 'km/h', input: numberInput(v.startKmh) })),
    h('div', { class: 'grid2' },
      field({ label: '目標日', key: 'targetDate', input: h('input', { type: 'date', value: v.targetDate }) }),
      field({ label: '目標球速', key: 'targetKmh', unit: 'km/h', input: numberInput(v.targetKmh) })),
    h('h3', {}, '練習が止まる期間'),
    pausesBox,
    h('button', {
      type: 'button',
      class: 'btn small',
      onclick: () => { pauses = [...readPauses(), { from: '', to: '' }]; drawPauses(); },
    }, '期間を追加'),
    h('h3', {}, '体重の目標(なくても可)'),
    h('div', { class: 'grid2' },
      field({ label: '開始時', key: 'weightStart', unit: 'kg', input: numberInput(v.weightStart) }),
      field({ label: '目標', key: 'weightTarget', unit: 'kg', input: numberInput(v.weightTarget) })),
    h('h3', {}, 'メディシンボールの目標(なくても可)'),
    h('div', { class: 'grid2' },
      field({ label: '開始時', key: 'medballStart', unit: 'm', input: numberInput(v.medballStart) }),
      field({ label: '目標', key: 'medballTarget', unit: 'm', input: numberInput(v.medballTarget) })),
    preview,
    h('div', { class: 'actions' },
      h('button', { type: 'submit', class: 'btn primary' }, '保存する'),
      h('button', { type: 'button', class: 'btn', onclick: () => { editing = false; preset = null; ctx.refresh(); } }, 'やめる')),
  );
  drawPauses();
  updatePreview();
  form.addEventListener('input', updatePreview);
  form.addEventListener('change', updatePreview);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { record, errors } = validateGoal(collect());
    showErrors(form, errors);
    if (!record) return;
    await put('goals', record);
    editing = false;
    preset = null;
    const manual = milestones.filter((m) => m.manual).length;
    const msg = `目標を保存しました。マイルストーンを新しい目標から作り直しますか?${manual ? `\n(手で直した ${manual} 件も自動の値に戻ります)` : ''}`;
    if (confirm(msg)) {
      await replaceStore('milestones', generateMilestones(record, PITCHER_ID));
      toast('目標を保存し、マイルストーンを作り直しました');
    } else {
      toast('目標を保存しました(マイルストーンはそのまま)');
    }
    await ctx.refresh();
    window.scrollTo(0, 0);
  });
  return form;
}
