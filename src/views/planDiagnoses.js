// 計画 > 診断の記録(F9)
import { getAll, put, remove } from '../db.js';
import { h, field, textInput, segmented, showErrors, toast, readForm } from '../ui.js';
import { validateDiagnosis, PRIORITY_LABELS } from '../logic/plan.js';
import { shortDate, sortRecent } from '../logic/records.js';
import { readAnalyses, readTarget } from '../formAnalyzer.js';
import { formDays, diagnosisText } from '../logic/formAnalyzer.js';

const PRIORITY_CLASS = { high: 'bad', mid: 'warn', low: 'ok' };

let editingId = null;

export async function render(root, ctx) {
  const list = sortRecent(await getAll('diagnoses'));
  const current = list.find((d) => d.id === editingId) ?? null;
  if (!current) editingId = null;

  root.append(diagnosisForm(current, ctx));
  const section = h('section', { class: 'recent' }, h('h2', {}, 'これまでの診断'));
  if (!list.length) {
    section.append(h('p', { class: 'muted' }, 'まだ診断の記録はありません。'));
  } else {
    section.append(h('ul', { class: 'list' }, list.map((d) => h('li', {},
      h('button', {
        type: 'button',
        class: `row diag-row${d.id === editingId ? ' selected' : ''}`,
        onclick: () => { editingId = d.id; ctx.refresh().then(() => window.scrollTo({ top: 0, behavior: 'smooth' })); },
      },
      h('span', {}, shortDate(d.date, ctx.today)),
      h('span', { class: `pill small ${PRIORITY_CLASS[d.priority]}` }, `優先 ${PRIORITY_LABELS[d.priority] ?? d.priority}`),
      h('span', { class: 'diag-text' }, d.observation),
      d.hypothesis ? h('span', { class: 'muted diag-text' }, `仮説: ${d.hypothesis}`) : null,
      d.videoNote ? h('span', { class: 'muted small diag-text' }, `動画: ${d.videoNote}`) : null)))));
  }
  root.append(section);
}

/** フォーム解析のいちばん新しい日の数値と、お手本との差を「観察したこと」に入れるボタン。使っていなければ何も出さない */
function analyzerSlot(ctx) {
  const slot = h('div');
  Promise.all([readAnalyses(), readTarget()]).then(([analyses, target]) => {
    const day = formDays(analyses, ctx.today).at(-1);
    const text = diagnosisText(day, target);
    if (!text) return;
    slot.append(h('button', {
      type: 'button',
      class: 'btn analyzer-fill',
      onclick: () => {
        const { observation, videoNote } = slot.closest('form').elements;
        if (!observation.value.includes(text)) observation.value = [observation.value.trim(), text].filter(Boolean).join('\n');
        observation.rows = Math.max(observation.rows, observation.value.split('\n').length + 1);
        if (!videoNote.value.trim()) videoNote.value = day.files.join('、');
        toast('「観察したこと」に入れました');
      },
    }, `フォーム解析の${target ? '結果' : '数値'}を入れる(${shortDate(day.date, ctx.today)})`));
    if (target) slot.append(h('p', { class: 'hint' }, `お手本は体格の近い選手${target.players}人の平均(OpenBiomechanics Project)。測り方が違うので、差は目安です。`));
  }).catch((e) => console.warn('フォーム解析の結果を読めませんでした', e));
  return slot;
}

function diagnosisForm(d, ctx) {
  const form = h('form', { class: 'card form', novalidate: true, autocomplete: 'off' },
    h('h2', {}, d ? `${shortDate(d.date, ctx.today)} の診断を直す` : '診断を記録する'),
    field({ label: '日付', key: 'date', input: h('input', { type: 'date', value: d?.date ?? ctx.today, max: ctx.today }) }),
    analyzerSlot(ctx),
    field({ label: '観察したこと', key: 'observation', input: h('textarea', { rows: 3, placeholder: '例: 踏み出した足が着地のあと開いている' }, d?.observation ?? '') }),
    field({ label: '仮説(なぜそうなるか)', key: 'hypothesis', input: h('textarea', { rows: 3, placeholder: '例: 左のお尻で受け止められていない' }, d?.hypothesis ?? '') }),
    segmented('priority', Object.entries(PRIORITY_LABELS), d?.priority ?? 'mid', '優先順位'),
    field({ label: '動画の場所(なくても可)', key: 'videoNote', input: textInput(d?.videoNote ?? '', { placeholder: '例: 写真アプリ 12/12 の2本目' }) }),
  );
  const actions = h('div', { class: 'actions' },
    h('button', { type: 'submit', class: 'btn primary' }, d ? '更新する' : '保存する'));
  if (d) {
    actions.append(
      h('button', { type: 'button', class: 'btn', onclick: () => { editingId = null; ctx.refresh(); } }, 'やめる'),
      h('button', {
        type: 'button',
        class: 'btn danger',
        onclick: async () => {
          if (!confirm(`${shortDate(d.date, ctx.today)} の診断を削除しますか?`)) return;
          await remove('diagnoses', d.id);
          editingId = null;
          toast('削除しました');
          ctx.refresh();
        },
      }, '削除'));
  }
  form.append(actions);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { record, errors } = validateDiagnosis({ ...readForm(form), id: d?.id }, ctx.today);
    showErrors(form, errors);
    if (!record) return;
    await put('diagnoses', record);
    editingId = null;
    toast(d ? '更新しました' : '保存しました');
    ctx.refresh();
  });
  return form;
}
