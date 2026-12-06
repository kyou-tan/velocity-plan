// 設定 → Hevy と連携: API キーと、メニューの種目と Hevy の種目の対応
import { getAll, getMeta, setMeta, remove } from '../db.js';
import { h, field, helpHeading, showErrors, toast } from '../ui.js';
import { normalizeApiKey, menuNames, searchTemplates } from '../logic/hevy.js';
import { fetchUser, fetchTemplates, syncHevy } from '../hevy.js';

let picking = null; // 対応を選んでいる種目名(描き直しても開いたまま)

export async function render(root, ctx) {
  const [apiKey, userName, linksRaw, recentRaw, templatesRaw, phases, menuItems] = await Promise.all([
    getMeta('hevyApiKey'), getMeta('hevyUserName'), getMeta('hevyLinks'), getMeta('hevyRecent'), getMeta('hevyTemplates'),
    getAll('phases'), getAll('menuItems'),
  ]);
  const state = {
    apiKey, links: linksRaw ?? {}, recent: recentRaw ?? [], templates: templatesRaw?.list ?? null,
  };
  root.append(
    h('a', { class: 'back', href: '#settings' }, '‹ 設定'),
    h('h1', {}, 'Hevy と連携'),
    keyCard(apiKey, userName, ctx),
    linksCard(menuNames(phases, menuItems), state, ctx),
  );
}

function keyCard(apiKey, userName, ctx) {
  if (apiKey) {
    return h('section', { class: 'card' },
      helpHeading('h2', 'API キー', '今日の画面を開くと、Hevy で記録したトレーニングを読んでチェックをつけます(読むだけで、Hevy には書き込みません)。キーはこの端末の中だけに置き、書き出すファイルにも入れません。'),
      h('p', {}, h('span', { class: 'pill ok' }, 'つながっています'), userName ? ` ${userName}` : ''),
      h('div', { class: 'actions' },
        h('button', {
          type: 'button',
          class: 'btn',
          onclick: async (e) => {
            const btn = e.currentTarget;
            btn.disabled = true;
            try {
              const r = await syncHevy({ today: ctx.today });
              toast(r?.message ?? 'Hevy から読みました(新しくつけるチェックはありません)');
            } catch (err) {
              toast(err.message, 5000);
            }
            btn.disabled = false;
          },
        }, '今すぐ読む'),
        h('button', {
          type: 'button',
          class: 'btn danger',
          onclick: async () => {
            if (!confirm('この端末から Hevy の API キーを外します。種目の対応はそのまま残ります。よろしいですか?')) return;
            await Promise.all(['hevyApiKey', 'hevyUserName', 'hevySyncedAt', 'hevyTemplates'].map((k) => remove('meta', k)));
            toast('API キーを外しました');
            ctx.refresh();
          },
        }, 'キーを外す')));
  }

  const input = h('input', {
    type: 'password', autocomplete: 'off', autocapitalize: 'off', spellcheck: false, enterkeyhint: 'done',
    placeholder: 'xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx',
  });
  const form = h('form', { class: 'card form', novalidate: true, autocomplete: 'off' },
    helpHeading('h2', 'API キー', 'Hevy Pro に入ると、Hevy の開発者向けページ(developers.hevy.com の「API key」)でキーを作れます。それをここに貼り付けます。キーはこの端末の中だけに置き、書き出すファイルにも入れません。'),
    field({ label: 'Hevy の API キー', key: 'apiKey', input }),
    h('div', { class: 'actions' }, h('button', { type: 'submit', class: 'btn primary' }, 'つなぐ')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { key, error } = normalizeApiKey(input.value);
    showErrors(form, error ? { apiKey: error } : {});
    if (!key) return;
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    btn.textContent = '確かめています…';
    try {
      const user = await fetchUser(key);
      await setMeta('hevyApiKey', key);
      await setMeta('hevyUserName', user.name);
      await remove('meta', 'hevySyncedAt'); // 直近7日から読み直す
      toast(`Hevy とつながりました${user.name ? `(${user.name})` : ''}`);
      ctx.refresh();
    } catch (err) {
      btn.disabled = false;
      btn.textContent = 'つなぐ';
      showErrors(form, { apiKey: err.message });
    }
  });
  return form;
}

function linksCard(names, state, ctx) {
  const list = h('ul', { class: 'list' }, names.map((name) => {
    const link = state.links[name];
    const open = picking === name;
    return h('li', {},
      h('button', {
        type: 'button',
        class: `row${open ? ' selected' : ''}`,
        'aria-expanded': String(open),
        onclick: () => {
          picking = open ? null : name;
          ctx.refresh();
        },
      }, h('span', {}, name), h('span', { class: link ? 'small' : 'muted small' }, link ? `→ ${link.title}` : 'なし')),
      open ? picker(name, state, ctx) : null);
  }));
  return h('section', { class: 'card' },
    helpHeading('h2', '種目の対応', 'メニューの種目ごとに、Hevy のどの種目に当たるかを選びます。Hevy でその種目を記録すると(ウォームアップ以外のセットが1つ以上)、その日のメニューにチェックがつきます。Hevy で記録しない種目は「なし」のままにして、今までどおり手でチェックします。'),
    names.length ? list : h('p', { class: 'muted' }, 'メニューに種目がありません。'));
}

async function saveLink(name, link, ctx) {
  const links = { ...((await getMeta('hevyLinks')) ?? {}) };
  if (link) links[name] = link;
  else delete links[name];
  await setMeta('hevyLinks', links);
  await remove('meta', 'hevySyncedAt'); // 対応を変えたら、直近7日を読み直してチェックをつける
  picking = null;
  toast(link ? `「${name}」を ${link.title} にしました` : `「${name}」の対応を外しました`);
  ctx.refresh();
}

function choiceList(items, name, ctx) {
  return h('ul', { class: 'list pick-list' }, items.map((t) => h('li', {},
    h('button', { type: 'button', class: 'row pick', onclick: () => saveLink(name, { id: t.id, title: t.title }, ctx) },
      h('span', {}, t.title), t.is_custom ? h('span', { class: 'badge' }, '自作') : null))));
}

function picker(name, state, ctx) {
  const box = h('div', { class: 'picker extra' });
  if (!state.apiKey) {
    box.append(h('p', { class: 'muted small' }, '先に上で API キーを入れてください。'));
    return box;
  }
  const results = h('div', { 'aria-live': 'polite' });
  const search = h('input', {
    type: 'search', autocomplete: 'off', autocapitalize: 'off', enterkeyhint: 'search', placeholder: '例: squat',
  });
  const showResults = () => {
    if (!state.templates) {
      results.replaceChildren(h('p', { class: 'muted small' }, '種目の一覧を読み込み中…'));
      return;
    }
    const q = search.value.trim();
    if (!q) {
      results.replaceChildren(state.recent.length
        ? h('div', {}, h('p', { class: 'small picker-label' }, '最近 Hevy でやった種目'), choiceList(state.recent, name, ctx))
        : h('p', { class: 'muted small' }, '名前で探してください。Hevy の種目名は英語のことが多いです(例: Squat、Lunge)。'));
      return;
    }
    const found = searchTemplates(state.templates, q);
    results.replaceChildren(found.length
      ? choiceList(found, name, ctx)
      : h('p', { class: 'muted small' }, '見つかりません。Hevy で自分で作った種目なら「一覧を読み直す」を押してください。'));
  };
  search.addEventListener('input', showResults);

  const loadTemplates = async () => {
    state.templates = null;
    showResults();
    try {
      const list = await fetchTemplates(state.apiKey);
      await setMeta('hevyTemplates', { fetchedAt: new Date().toISOString(), list });
      state.templates = list;
    } catch (err) {
      state.templates = state.templates ?? [];
      toast(err.message, 5000);
    }
    showResults();
  };

  box.append(
    field({ label: `「${name}」に当たる Hevy の種目を探す`, input: search }),
    results,
    h('div', { class: 'actions' },
      state.links[name] ? h('button', { type: 'button', class: 'btn', onclick: () => saveLink(name, null, ctx) }, 'なしにする') : null,
      h('button', { type: 'button', class: 'btn', onclick: loadTemplates }, '一覧を読み直す'),
      h('button', { type: 'button', class: 'btn', onclick: () => { picking = null; ctx.refresh(); } }, 'やめる')));
  if (state.templates) showResults();
  else loadTemplates();
  return box;
}
