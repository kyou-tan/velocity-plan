// 計画 > マイルストーン(F3)と、過ぎた区切りの比較(F9)
import { getAll, put, replaceStore, PITCHER_ID } from '../db.js';
import { h, field, numberInput, showErrors, toast, readForm } from '../ui.js';
import { generateMilestones } from '../logic/milestones.js';
import { compareSpeed, compareWeight, compareMedball, STATUS_LABELS } from '../logic/compare.js';
import { splitByDevice } from '../logic/body.js';
import { weightDirection } from '../logic/home.js';
import { validateMilestone } from '../logic/plan.js';
import { shortDate, numberText } from '../logic/records.js';

const STATUS_CLASS = { achieved: 'ok', behind: 'bad', unmeasured: 'warn' };
const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);

let editingId = null;

export async function render(root, ctx) {
  const [goals, milestonesRaw, speeds, bodies, medballs] = await Promise.all(
    ['goals', 'milestones', 'speeds', 'bodies', 'medballs'].map((s) => getAll(s)));
  const goal = goals.find((g) => g.pitcherId === PITCHER_ID) ?? goals[0];
  const milestones = [...milestonesRaw].sort((a, b) => (a.date < b.date ? -1 : 1));
  const current = milestones.find((m) => m.id === editingId) ?? null;
  if (!current) editingId = null;

  if (current) root.append(editForm(current, ctx));

  const hasWeight = milestones.some((m) => m.weightKg != null);
  const hasMedball = milestones.some((m) => m.medballM != null);
  // 体重は家の記録を優先(家とジムは混ぜない)
  const { home, gym } = splitByDevice(bodies);
  const weightRecs = home.length ? home : gym;

  const list = h('ul', { class: 'list' }, milestones.map((m) => {
    const past = m.date < ctx.today;
    const results = past ? [
      ['球速', compareSpeed(m, speeds)],
      ['体重', compareWeight(m, weightRecs, weightDirection(goal))],
      ['メディシンボール', compareMedball(m, medballs)],
    ].filter(([, r]) => r) : [];
    return h('li', {}, h('button', {
      type: 'button',
      class: `row ms-row${m.id === editingId ? ' selected' : ''}`,
      onclick: () => { editingId = m.id; ctx.refresh().then(() => window.scrollTo({ top: 0, behavior: 'smooth' })); },
    },
    h('span', {}, shortDate(m.date, ctx.today)),
    h('span', {}, `${f1(m.kmh)} km/h`),
    hasWeight && m.weightKg != null ? h('span', { class: 'muted' }, `${f1(m.weightKg)} kg`) : null,
    hasMedball && m.medballM != null ? h('span', { class: 'muted' }, `${f1(m.medballM)} m`) : null,
    m.manual ? h('span', { class: 'badge' }, '手動') : null,
    results.length ? h('span', { class: 'ms-results' }, results.map(([label, r]) =>
      h('span', { class: `pill small ${STATUS_CLASS[r.status]}` }, `${label} ${STATUS_LABELS[r.status]}`))) : null));
  }));

  root.append(h('section', { class: 'card' },
    h('h2', {}, 'マイルストーン'),
    h('p', { class: 'hint' }, '月末ごとの中間目標です。タップすると日付と値を直せます(直したものには「手動」の印がつきます)。過ぎた区切りには、直前7日の記録で達成/遅れ/未計測を出します。'),
    milestones.length ? list : h('p', { class: 'muted' }, 'マイルストーンがありません。'),
    h('div', { class: 'actions' },
      h('button', {
        type: 'button',
        class: 'btn',
        onclick: async () => {
          const manual = milestones.filter((m) => m.manual).length;
          const msg = `マイルストーンを今の目標から作り直します。${manual ? `手で直した ${manual} 件も自動の値に戻ります。` : ''}よろしいですか?`;
          if (!confirm(msg)) return;
          await replaceStore('milestones', generateMilestones(goal, PITCHER_ID));
          editingId = null;
          toast('マイルストーンを作り直しました');
          ctx.refresh();
        },
      }, '作り直す'))));
}

function editForm(m, ctx) {
  const form = h('form', { class: 'card form', novalidate: true, autocomplete: 'off' },
    h('h2', {}, `${shortDate(m.date, ctx.today)} のマイルストーンを直す`),
    field({ label: '日付', key: 'date', input: h('input', { type: 'date', value: m.date }) }),
    field({ label: '球速', key: 'kmh', unit: 'km/h', input: numberInput(numberText(m.kmh)) }),
    field({ label: '体重(なくても可)', key: 'weightKg', unit: 'kg', input: numberInput(numberText(m.weightKg)) }),
    field({ label: 'メディシンボール(なくても可)', key: 'medballM', unit: 'm', input: numberInput(numberText(m.medballM)) }),
    h('div', { class: 'actions' },
      h('button', { type: 'submit', class: 'btn primary' }, '保存する(手動にする)'),
      h('button', { type: 'button', class: 'btn', onclick: () => { editingId = null; ctx.refresh(); } }, 'やめる')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { record, errors } = validateMilestone(readForm(form));
    showErrors(form, errors);
    if (!record) return;
    await put('milestones', { ...record, id: m.id });
    editingId = null;
    toast('マイルストーンを直しました');
    ctx.refresh();
  });
  return form;
}
