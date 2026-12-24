// 記録: 球速(F4)・体組成(F5)・メディシンボール投げ(F6)の入力・修正・削除
import { getAll, getMeta, put, remove, setMeta } from '../db.js';
import { h, field, helpHeading, numberInput, segmented, showErrors, toast, readForm } from '../ui.js';
import {
  validateSpeed, validateBody, validateMedball, sortRecent, shortDate, numberText,
  DEVICE_LABELS, METHOD_LABELS, DEFAULT_BALL_KG,
} from '../logic/records.js';
import { leanMass } from '../logic/body.js';
import { readAnalyses } from '../formAnalyzer.js';
import { speedCandidates } from '../logic/formAnalyzer.js';

const PAGE = 10;

export const MEDBALL_PROCEDURE =
  '3kgのボールを、横向きに立って腕を伸ばしたまま体を回して投げる。3投し、スタートラインから最初に着地した跡までの一番長い距離を記録する。土のグラウンドで、0mの端をペグで留めた巻尺を跡まで伸ばして測る。';

const fmt1 = (v) => (Math.round(v * 10) / 10).toFixed(1);

/** 種類ごとの設定 */
const KINDS = {
  speed: {
    label: '球速',
    store: 'speeds',
    validate: validateSpeed,
    fields: speedFields,
    describe: (r, today) => [shortDate(r.date, today), `${fmt1(r.kmh)} km/h`, r.isOfficial ? badge('本番') : null],
    deleteText: (r, today) => `${shortDate(r.date, today)} ${fmt1(r.kmh)} km/h`,
  },
  body: {
    label: '体組成',
    store: 'bodies',
    validate: validateBody,
    fields: bodyFields,
    describe: (r, today) => {
      const lean = leanMass(r.weightKg, r.fatPct);
      return [
        shortDate(r.date, today),
        `${r.weightKg} kg`,
        r.fatPct != null ? h('span', { class: 'muted' }, `体脂肪 ${fmt1(r.fatPct)}%・除脂肪 ${fmt1(lean)} kg`) : null,
        badge(DEVICE_LABELS[r.device] ?? r.device),
      ];
    },
    deleteText: (r, today) => `${shortDate(r.date, today)} ${r.weightKg} kg(${DEVICE_LABELS[r.device] ?? ''})`,
  },
  medball: {
    label: 'メディシンボール',
    store: 'medballs',
    validate: validateMedball,
    fields: medballFields,
    describe: (r, today) => [
      shortDate(r.date, today),
      `${r.distanceM} m`,
      h('span', { class: 'muted' }, [
        r.speedKmh != null ? `${fmt1(r.speedKmh)} km/h・` : '',
        `${METHOD_LABELS[r.method] ?? r.method}・${r.ballKg}kg`,
      ].join('')),
    ],
    deleteText: (r, today) => `${shortDate(r.date, today)} ${r.distanceM} m`,
  },
};

const badge = (text) => h('span', { class: 'badge' }, text);

// 画面を描き直しても残しておく状態
let editing = null; // { kind, id }
const shownCount = { speed: PAGE, body: PAGE, medball: PAGE };

export async function render(root, ctx) {
  const kind = Object.hasOwn(KINDS, ctx.sub) ? ctx.sub : 'speed';
  const conf = KINDS[kind];
  if (editing && editing.kind !== kind) editing = null;
  const records = sortRecent(await getAll(conf.store));
  const current = editing ? records.find((r) => r.id === editing.id) ?? null : null;
  if (!current) editing = null;

  root.append(
    h('h1', {}, '記録'),
    h('nav', { class: 'subtabs', 'aria-label': '記録の種類' },
      Object.entries(KINDS).map(([k, c]) => h('a', {
        href: `#record/${k}`, 'aria-current': k === kind ? 'page' : null,
      }, c.label))),
    ...(kind === 'speed' && !current ? [analyzerSlot(records, ctx)] : []),
    buildForm(kind, conf, current, records, ctx),
    buildList(kind, conf, records, ctx),
  );
}

/** フォーム解析アプリに入れた球速の取り込み。読めなくても記録の画面は出すので、あとから中身を入れる */
function analyzerSlot(speeds, ctx) {
  const slot = h('div');
  Promise.all([readAnalyses(), getMeta('formSpeedHandled')]).then(([analyses, handled = {}]) => {
    const list = speedCandidates({ analyses, speeds, handled, today: ctx.today });
    if (list.length) slot.append(analyzerCard(list, ctx));
  }).catch((e) => console.warn('フォーム解析の球速を読めませんでした', e));
  return slot;
}

function analyzerCard(list, ctx) {
  const settle = async (e, c, add) => {
    for (const b of e.currentTarget.closest('section').querySelectorAll('.actions button')) b.disabled = true; // 二度押しで2件入らないように
    try {
      if (add) await put('speeds', { date: c.date, kmh: c.kmh, isOfficial: false });
      await setMeta('formSpeedHandled', { ...((await getMeta('formSpeedHandled')) ?? {}), [c.date]: c.kmh });
      toast(add ? '記録に入れました' : 'この球速は取り込みません');
    } catch (err) {
      toast(`保存できませんでした: ${err.message}`, 5000);
    }
    await ctx.refresh();
  };
  return h('section', { class: 'card analyzer-card' },
    helpHeading('h2', 'フォーム解析の球速', 'フォーム解析アプリに入れた球速のうち、まだ記録していないものです(1日に1つ、その日の最高)。日付は動画の撮影日です。違っていたら、取り込んだあとに下の「最近の記録」から直せます。'),
    h('ul', { class: 'list' }, list.map((c) => h('li', {},
      h('p', { class: 'analyzer-speed' }, shortDate(c.date, ctx.today), h('strong', {}, `${fmt1(c.kmh)} km/h`)),
      h('div', { class: 'actions' },
        h('button', { type: 'button', class: 'btn', onclick: (e) => settle(e, c, true) }, '記録に入れる'),
        h('button', { type: 'button', class: 'btn', onclick: (e) => settle(e, c, false) }, '取り込まない'))))));
}

function buildForm(kind, conf, current, records, ctx) {
  const form = h('form', { class: 'card form', novalidate: true, autocomplete: 'off' });
  const title = current ? `${shortDate(current.date, ctx.today)} の記録を直す` : `${conf.label}を記録する`;
  form.append(h('h2', {}, title), ...conf.fields(current, records, ctx));

  const actions = h('div', { class: 'actions' },
    h('button', { type: 'submit', class: 'btn primary' }, current ? '更新する' : '保存する'));
  if (current) {
    actions.append(
      h('button', {
        type: 'button', class: 'btn', onclick: () => { editing = null; ctx.refresh(); },
      }, 'やめる'),
      h('button', {
        type: 'button',
        class: 'btn danger',
        onclick: async () => {
          if (!confirm(`${conf.deleteText(current, ctx.today)} を削除しますか?`)) return;
          await remove(conf.store, current.id);
          editing = null;
          toast('削除しました');
          ctx.refresh();
        },
      }, '削除'),
    );
  }
  form.append(actions);

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = readForm(form);
    const { record, errors } = conf.validate(input, ctx.today);
    showErrors(form, errors);
    if (!record) return;
    if (current) record.id = current.id;
    const button = form.querySelector('[type=submit]');
    button.disabled = true;
    try {
      await put(conf.store, record);
      toast(current ? '更新しました' : '保存しました');
      editing = null;
      document.activeElement?.blur?.(); // キーボードを閉じる
      await ctx.refresh();
    } catch (err) {
      button.disabled = false;
      toast(`保存できませんでした: ${err.message}`, 5000);
    }
  });
  return form;
}

function dateField(value, ctx) {
  return field({
    label: '日付',
    key: 'date',
    input: h('input', { type: 'date', value: value ?? ctx.today, max: ctx.today, required: true }),
  });
}

function speedFields(r, _records, ctx) {
  const official = h('input', { type: 'checkbox', name: 'isOfficial', checked: !!r?.isOfficial });
  const extra = h('div', { class: 'extra', hidden: !r?.isOfficial },
    field({ label: 'ウォームアップの内容', key: 'warmup', input: h('input', { type: 'text', value: r?.warmup ?? '' }) }),
    field({ label: 'スピードガンの位置', key: 'gunPosition', input: h('input', { type: 'text', value: r?.gunPosition ?? '' }) }),
    field({ label: '投げた球数', key: 'pitches', unit: '球', input: numberInput(numberText(r?.pitches), { inputmode: 'numeric' }) }),
    field({ label: 'メモ', key: 'note', input: h('textarea', { rows: 3 }, r?.note ?? '') }),
  );
  official.addEventListener('change', () => { extra.hidden = !official.checked; });
  return [
    dateField(r?.date, ctx),
    field({ label: 'その日の最高球速', key: 'kmh', unit: 'km/h', input: numberInput(numberText(r?.kmh), { placeholder: '例: 112.5' }) }),
    h('label', { class: 'toggle' }, official, h('span', {}, '本番計測')),
    extra,
  ];
}

function bodyFields(r, records, ctx) {
  // 機械の初期値は直近の記録と同じもの
  const device = r?.device ?? records[0]?.device ?? 'home';
  const weight = numberInput(numberText(r?.weightKg), { placeholder: '例: 70.2' });
  const fat = numberInput(numberText(r?.fatPct), { placeholder: '例: 15.0(なくても可)' });
  const lean = h('p', { class: 'hint', 'aria-live': 'polite' });
  const updateLean = () => {
    const w = Number(weight.value.replace(',', '.'));
    const f = Number(fat.value.replace(',', '.'));
    lean.textContent = weight.value && fat.value && w > 0 && f > 0 && f < 100
      ? `除脂肪体重: ${fmt1(leanMass(w, f))} kg`
      : '除脂肪体重: 体重と体脂肪率を入れると自動で計算します';
  };
  weight.addEventListener('input', updateLean);
  fat.addEventListener('input', updateLean);
  updateLean();
  return [
    h('p', { class: 'notice' }, '朝起きてトイレのあと、食べる前に測る'),
    dateField(r?.date, ctx),
    field({ label: '体重', key: 'weightKg', unit: 'kg', input: weight }),
    field({ label: '体脂肪率', key: 'fatPct', unit: '%', input: fat }),
    lean,
    segmented('device', Object.entries(DEVICE_LABELS), device, '測った機械'),
  ];
}

function medballFields(r, records, ctx) {
  const method = r?.method ?? records[0]?.method ?? 'mark';
  return [
    h('details', { class: 'notice', open: records.length === 0 },
      h('summary', {}, '測定の手順'),
      h('p', {}, MEDBALL_PROCEDURE)),
    dateField(r?.date, ctx),
    field({ label: '距離(一番長いもの)', key: 'distanceM', unit: 'm', input: numberInput(numberText(r?.distanceM), { placeholder: '例: 8.6' }) }),
    field({ label: '速度(なくても可)', key: 'speedKmh', unit: 'km/h', input: numberInput(numberText(r?.speedKmh)) }),
    segmented('method', Object.entries(METHOD_LABELS), method, '測り方'),
    field({ label: 'ボールの重さ', key: 'ballKg', unit: 'kg', input: numberInput(numberText(r?.ballKg ?? DEFAULT_BALL_KG)) }),
  ];
}

function buildList(kind, conf, records, ctx) {
  const section = h('section', { class: 'recent' }, h('h2', {}, '最近の記録'));
  if (records.length === 0) {
    section.append(h('p', { class: 'muted' }, 'まだ記録がありません。'));
    return section;
  }
  const n = shownCount[kind];
  section.append(
    h('ul', { class: 'list' }, records.slice(0, n).map((r) => h('li', {},
      h('button', {
        type: 'button',
        class: `row${editing?.id === r.id ? ' selected' : ''}`,
        onclick: () => {
          editing = { kind, id: r.id };
          ctx.refresh().then(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
        },
      }, conf.describe(r, ctx.today).filter(Boolean).map((part) =>
        (part instanceof Node ? part : h('span', {}, part))))))),
  );
  if (records.length > n) {
    section.append(h('button', {
      type: 'button',
      class: 'btn more',
      onclick: () => { shownCount[kind] += PAGE; ctx.refresh(); },
    }, `もっと見る(残り ${records.length - n} 件)`));
  }
  return section;
}
