// 計画 > 段階と週メニュー(F7)の編集
import { getAll, put, putMany, remove } from '../db.js';
import { h, field, numberInput, textInput, showErrors, toast, readForm } from '../ui.js';
import { phaseFor, WEEKDAY_LABELS, formatPrescription, hasWeight } from '../logic/menu.js';
import { weekdayOf } from '../logic/dates.js';
import { validatePhase, validateMenuItem, nextOrder, moveItem } from '../logic/plan.js';
import { shortDate, numberText } from '../logic/records.js';

// 画面を描き直しても残す選択
let phaseId = null;
let weekday = null;
let editing = null; // { type: 'phase' } | { type: 'item', id } | { type: 'new' }

export async function render(root, ctx) {
  const [phasesRaw, items] = await Promise.all([getAll('phases'), getAll('menuItems')]);
  const phases = [...phasesRaw].sort((a, b) => (a.from < b.from ? -1 : 1));
  if (!phases.length) {
    root.append(h('p', { class: 'muted' }, '段階がありません。'));
    return;
  }
  if (!phases.some((p) => p.id === phaseId)) {
    phaseId = (phaseFor(ctx.today, phases) ?? phases.find((p) => p.from > ctx.today) ?? phases[0]).id;
  }
  weekday ??= weekdayOf(ctx.today);
  const phase = phases.find((p) => p.id === phaseId);
  const dayItems = items.filter((m) => m.phaseId === phaseId && m.weekday === weekday).sort((a, b) => a.order - b.order);

  const select = (fn) => () => { fn(); editing = null; ctx.refresh(); };

  root.append(
    h('div', { class: 'chips', role: 'group', 'aria-label': '段階' },
      phases.map((p) => h('button', {
        type: 'button', class: 'chip', 'aria-pressed': String(p.id === phaseId), onclick: select(() => { phaseId = p.id; }),
      }, p.name))),
    editing?.type === 'phase' ? phaseForm(phase, phases, ctx) : phaseCard(phase, ctx),
    h('div', { class: 'chips week', role: 'group', 'aria-label': '曜日' },
      WEEKDAY_LABELS.map((label, i) => {
        const n = items.filter((m) => m.phaseId === phaseId && m.weekday === i).length;
        return h('button', {
          type: 'button', class: 'chip', 'aria-pressed': String(i === weekday), onclick: select(() => { weekday = i; }),
        }, label, n ? h('span', { class: 'chip-count' }, String(n)) : null);
      })),
    itemsCard(phase, dayItems, items, ctx),
  );
}

function phaseCard(phase, ctx) {
  return h('section', { class: 'card' },
    h('h2', {}, phase.name),
    h('p', {}, `${shortDate(phase.from, ctx.today)} 〜 ${shortDate(phase.to, ctx.today)}`),
    phase.aim ? h('p', { class: 'muted' }, phase.aim) : null,
    h('button', { type: 'button', class: 'btn small', onclick: () => { editing = { type: 'phase' }; ctx.refresh(); } }, '段階を直す'));
}

function phaseForm(phase, phases, ctx) {
  const form = h('form', { class: 'card form', novalidate: true, autocomplete: 'off' },
    h('h2', {}, '段階を直す'),
    field({ label: '名前', key: 'name', input: textInput(phase.name) }),
    h('div', { class: 'grid2' },
      field({ label: '始まり', key: 'from', input: h('input', { type: 'date', value: phase.from }) }),
      field({ label: '終わり', key: 'to', input: h('input', { type: 'date', value: phase.to }) })),
    field({ label: 'ねらい', key: 'aim', input: h('textarea', { rows: 2 }, phase.aim ?? '') }),
    h('p', { class: 'hint' }, '目標の重さは、段階の始まりの日から週を数えます。'),
    h('div', { class: 'actions' },
      h('button', { type: 'submit', class: 'btn primary' }, '保存する'),
      h('button', { type: 'button', class: 'btn', onclick: () => { editing = null; ctx.refresh(); } }, 'やめる')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { record, errors } = validatePhase({ ...readForm(form), id: phase.id }, phases);
    showErrors(form, errors);
    if (!record) return;
    await put('phases', record);
    editing = null;
    toast('段階を保存しました');
    ctx.refresh();
  });
  return form;
}

/** 「基準85kg・+2.5kg/週・上限140kg」のような重さの説明 */
function weightRule(m) {
  if (!hasWeight(m)) return '';
  const parts = [`基準${m.baseKg}kg`];
  if (m.stepKg) parts.push(`+${m.stepKg}kg/${(m.stepEveryWeeks ?? 1) > 1 ? `${m.stepEveryWeeks}週` : '週'}`);
  if (m.maxKg != null) parts.push(`上限${m.maxKg}kg`);
  return parts.join('・');
}

function itemsCard(phase, dayItems, allItems, ctx) {
  const card = h('section', { class: 'card' }, h('h2', {}, `${WEEKDAY_LABELS[weekday]}曜のメニュー`));
  if (editing?.type === 'new') card.append(itemForm(null, phase, allItems, ctx));
  if (!dayItems.length && editing?.type !== 'new') card.append(h('p', { class: 'muted' }, '種目はありません(休み)。'));
  const ol = h('ol', { class: 'edit-list' });
  dayItems.forEach((m, i) => {
    if (editing?.type === 'item' && editing.id === m.id) {
      ol.append(h('li', {}, itemForm(m, phase, allItems, ctx)));
      return;
    }
    const move = (dir) => async () => {
      const moved = moveItem(allItems, m.id, dir);
      if (!moved) return;
      await putMany('menuItems', moved);
      ctx.refresh();
    };
    ol.append(h('li', { class: 'edit-item' },
      h('button', {
        type: 'button', class: 'edit-main', onclick: () => { editing = { type: 'item', id: m.id }; ctx.refresh(); },
      },
      h('span', { class: 'menu-name' }, m.name),
      h('span', { class: 'menu-rx' }, formatPrescription(m)),
      weightRule(m) ? h('span', { class: 'muted small' }, weightRule(m)) : null),
      h('div', { class: 'move' },
        h('button', { type: 'button', class: 'btn small', 'aria-label': `${m.name}を上へ`, disabled: i === 0, onclick: move(-1) }, '↑'),
        h('button', { type: 'button', class: 'btn small', 'aria-label': `${m.name}を下へ`, disabled: i === dayItems.length - 1, onclick: move(1) }, '↓'))));
  });
  card.append(ol);
  if (editing?.type !== 'new') {
    card.append(h('button', { type: 'button', class: 'btn more', onclick: () => { editing = { type: 'new' }; ctx.refresh(); } }, '種目を追加'));
  }
  return card;
}

function itemForm(m, phase, allItems, ctx) {
  const v = (k) => numberText(m?.[k]);
  const perSide = h('input', { type: 'checkbox', name: 'perSide', checked: !!m?.perSide });
  const form = h('form', { class: 'form item-form', novalidate: true, autocomplete: 'off' },
    h('h3', {}, m ? '種目を直す' : '種目を追加'),
    field({ label: '種目', key: 'name', input: textInput(m?.name ?? '') }),
    h('div', { class: 'grid2' },
      field({ label: '回数(または量)', key: 'reps', input: textInput(v('reps'), { placeholder: '例: 5、8分、20秒' }) }),
      field({ label: 'セット数', key: 'sets', input: numberInput(v('sets'), { inputmode: 'numeric', placeholder: 'なしも可' }) })),
    h('label', { class: 'toggle' }, perSide, h('span', {}, '左右(左から)')),
    field({ label: '補足(なくても可)', key: 'note', input: textInput(m?.note ?? '', { placeholder: '例: 左脚で着地' }) }),
    h('fieldset', { class: 'weights' },
      h('legend', {}, '重さ(ジャンプ・ドリル・体幹は空のまま)'),
      h('div', { class: 'grid2' },
        field({ label: '基準の重さ', key: 'baseKg', unit: 'kg', input: numberInput(v('baseKg')) }),
        field({ label: '上限', key: 'maxKg', unit: 'kg', input: numberInput(v('maxKg')) })),
      h('div', { class: 'grid2' },
        field({ label: '増分', key: 'stepKg', unit: 'kg', input: numberInput(v('stepKg')) }),
        field({ label: '増やす間隔', key: 'stepEveryWeeks', unit: '週', input: numberInput(v('stepEveryWeeks'), { inputmode: 'numeric' }) }))),
    field({ label: 'ねらい', key: 'aim', input: textInput(m?.aim ?? '') }),
  );
  const actions = h('div', { class: 'actions' },
    h('button', { type: 'submit', class: 'btn primary' }, '保存する'),
    h('button', { type: 'button', class: 'btn', onclick: () => { editing = null; ctx.refresh(); } }, 'やめる'));
  if (m) {
    actions.append(h('button', {
      type: 'button',
      class: 'btn danger',
      onclick: async () => {
        if (!confirm(`「${m.name}」を${WEEKDAY_LABELS[m.weekday]}曜のメニューから削除しますか?`)) return;
        await remove('menuItems', m.id);
        // 残りの順番を詰める
        const rest = allItems.filter((x) => x.phaseId === m.phaseId && x.weekday === m.weekday && x.id !== m.id)
          .sort((a, b) => a.order - b.order).map((x, i) => ({ ...x, order: i + 1 }));
        if (rest.length) await putMany('menuItems', rest);
        editing = null;
        toast('種目を削除しました');
        ctx.refresh();
      },
    }, '削除'));
  }
  form.append(actions);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = {
      ...readForm(form),
      id: m?.id,
      phaseId: phase.id,
      weekday: String(weekday),
      order: m?.order ?? nextOrder(allItems, phase.id, weekday),
    };
    const { record, errors } = validateMenuItem(input);
    showErrors(form, errors);
    if (!record) return;
    await put('menuItems', record);
    editing = null;
    toast(m ? '種目を保存しました' : '種目を追加しました');
    ctx.refresh();
  });
  return form;
}
