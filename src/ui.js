// 画面づくりの小さな道具

/**
 * 要素を作る。文字列の子はテキストとして入れる(HTMLとして解釈しない)。
 * attrs: class / on〇〇(イベント) / dataset / それ以外は属性またはプロパティ
 */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== 'string') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

let fieldSeq = 0;

/**
 * ラベルつきの入力欄。{ label, input, hint, unit, key } → 要素。
 * key をつけると、エラーの文言を出す場所(.field-error[data-for=key])ができる。
 */
export function field({ label, input, hint, unit, key }) {
  const id = input.id || `f${++fieldSeq}`;
  input.id = id;
  if (key) input.name = key;
  const errId = `${id}-err`;
  if (key) input.setAttribute('aria-describedby', errId);
  return h('div', { class: 'field' },
    h('label', { for: id }, label),
    unit ? h('div', { class: 'with-unit' }, input, h('span', { class: 'unit' }, unit)) : input,
    hint ? h('p', { class: 'hint' }, hint) : null,
    key ? h('p', { class: 'field-error', id: errId, dataset: { for: key } }) : null);
}

/** 数字の入力欄(テンキー) */
export function numberInput(value = '', attrs = {}) {
  return h('input', {
    type: 'text', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'done', value, ...attrs,
  });
}

/**
 * 横並びの選択ボタン(ラジオ)。options: [[value, label], ...]
 * 選んだ値は form の name で読める。
 */
export function segmented(name, options, value, label) {
  return h('fieldset', { class: 'seg' },
    label ? h('legend', {}, label) : null,
    h('div', { class: 'seg-items' },
      options.map(([v, text]) => h('label', { class: 'seg-item' },
        h('input', { type: 'radio', name, value: v, checked: v === value }),
        h('span', {}, text)))),
    h('p', { class: 'field-error', dataset: { for: name } }));
}

/** エラーの文言を出す(errors: { key: 文言 })。最初のエラーの欄にフォーカス */
export function showErrors(form, errors) {
  for (const el of form.querySelectorAll('.field-error')) {
    el.textContent = errors[el.dataset.for] ?? '';
  }
  for (const el of form.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
  let first = null;
  for (const key of Object.keys(errors)) {
    const input = form.elements[key];
    const el = input instanceof RadioNodeList ? input[0] : input;
    if (!el) continue;
    el.setAttribute('aria-invalid', 'true');
    first ??= el;
  }
  first?.focus();
}

/** フォームの値を { name: 文字列 | 真偽 } にする */
export function readForm(form) {
  const out = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') out[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) out[el.name] = el.value; }
    else out[el.name] = el.value;
  }
  return out;
}

/** 文字の入力欄 */
export function textInput(value = '', attrs = {}) {
  return h('input', { type: 'text', autocomplete: 'off', value, ...attrs });
}

/** 画面内の切り替え(href の配列) */
export function subtabs(label, items, current) {
  return h('nav', { class: 'subtabs', 'aria-label': label },
    items.map(([id, text, href]) => h('a', { href, 'aria-current': id === current ? 'page' : null }, text)));
}

let helpSeq = 0;

/**
 * 「?」ボタンと、押すと出る説明。[ボタン, 説明] を返す。
 * 説明はふだん隠しておき、知りたいときだけ開く。
 */
export function help(text, about = '説明') {
  const id = `help-${++helpSeq}`;
  const body = h('p', { class: 'hint help-text', id, hidden: true }, text);
  const btn = h('button', {
    type: 'button',
    class: 'help',
    'aria-expanded': 'false',
    'aria-controls': id,
    'aria-label': `${about}の説明`,
    onclick: () => {
      body.hidden = !body.hidden;
      btn.setAttribute('aria-expanded', String(!body.hidden));
    },
  }, h('span', { 'aria-hidden': 'true' }, '?'));
  return [btn, body];
}

/** 見出しの横に「?」。押すと見出しの下に説明が出る */
export function helpHeading(tag, title, text) {
  const [btn, body] = help(text, title);
  return [h('div', { class: `help-head ${tag}` }, h(tag, {}, title), btn), body];
}

let toastTimer = null;

/** 画面下に短いお知らせを出す */
export function toast(message, ms = 2500) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, ms);
}
