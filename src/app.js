// アプリの入口: 初期データの用意、タブの切り替え、オフライン用の Service Worker
import { ensureSeeded } from './db.js';
import { buildSeed } from './seed.js';
import { localDateStr } from './logic/dates.js';
import { h, toast } from './ui.js';
import { syncAnalyzer } from './formAnalyzer.js';
import { activeTab } from './logic/nav.js';
import * as home from './views/home.js';
import * as record from './views/record.js';
import * as graph from './views/graph.js';
import * as calendar from './views/calendar.js';
import * as plan from './views/plan.js';
import * as settings from './views/settings.js';

const VIEWS = { home, record, graph, calendar, plan, settings };
const viewEl = document.getElementById('view');

const ready = ensureSeeded(buildSeed).then(() => {
  // 端末の空きが少なくてもデータが消されにくくする(対応していれば)
  navigator.storage?.persist?.().catch(() => {});
});

/** '#record/body' → { tab: 'record', sub: 'body' } */
function currentRoute() {
  const [name, sub = ''] = location.hash.slice(1).split('/');
  return { tab: Object.hasOwn(VIEWS, name) ? name : 'home', sub };
}

let renderToken = 0;
let synced = false;

/** 右上の歯車(設定へ) */
function gear(current) {
  const a = h('a', { class: 'gear', href: '#settings', 'aria-label': '設定', 'aria-current': current ? 'page' : null });
  a.innerHTML = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="6.5"/><path class="teeth" d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/></svg>';
  return a;
}

/** フォーム解析の球速と結果を入れる。読めなくても画面は出す */
async function syncForm(today) {
  try {
    const r = await Promise.race([syncAnalyzer(today), new Promise((res) => { setTimeout(res, 2000); })]);
    if (r?.message) toast(r.message, 4000);
    return r;
  } catch (e) {
    console.warn('フォーム解析の結果を入れられませんでした', e);
    return null;
  }
}

/** 今のタブを描き直す */
export async function show() {
  const { tab, sub } = currentRoute();
  const token = ++renderToken;
  const lit = activeTab(tab, sub);
  for (const a of document.querySelectorAll('.tabs a')) {
    if (a.dataset.tab === lit) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  const box = document.createElement('div');
  box.append(gear(tab === 'settings'));
  try {
    await ready;
    const today = localDateStr(new Date());
    // 起動したときと、記録・診断を出す画面の前(チェックを押すたびには読まない)
    if (!synced || tab === 'record' || lit === 'graph') await syncForm(today);
    synced = true;
    await VIEWS[tab].render(box, { today, sub, refresh: show });
  } catch (e) {
    console.error(e);
    box.replaceChildren(
      gear(tab === 'settings'),
      h('h1', {}, 'うまく表示できませんでした'),
      h('p', { class: 'error' }, String(e?.message ?? e)),
      h('p', { class: 'muted small' }, 'プライベートブラウズでは保存できないことがあります。通常の画面かホーム画面のアイコンから開いてください。'),
    );
  }
  if (token !== renderToken) return; // 途中で別のタブに切り替わった
  viewEl.replaceChildren(box);
}

window.addEventListener('hashchange', () => {
  show();
  window.scrollTo(0, 0);
});
show();

// フォーム解析から戻ってきたとき。入力欄のある画面は、書きかけを消さないよう描き直さない(次に開いたときに出る)
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible') return;
  await ready;
  const r = await syncForm(localDateStr(new Date()));
  if (r?.changed && ['home', 'graph'].includes(currentRoute().tab)) show();
});

// --- オフライン用 Service Worker と更新のお知らせ ---
if ('serviceWorker' in navigator) {
  const banner = document.getElementById('update');
  const button = document.getElementById('update-btn');
  let updateRequested = false;

  const offerUpdate = (worker) => {
    banner.hidden = false;
    button.onclick = () => {
      updateRequested = true;
      button.disabled = true;
      worker.postMessage('skipWaiting');
    };
  };

  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (updateRequested) location.reload();
  });

  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('./sw.js');
      if (reg.waiting && navigator.serviceWorker.controller) offerUpdate(reg.waiting);
      reg.addEventListener('updatefound', () => {
        const worker = reg.installing;
        worker?.addEventListener('statechange', () => {
          if (worker.state === 'installed' && navigator.serviceWorker.controller) offerUpdate(worker);
        });
      });
      // アプリに戻ってきたときに新しい版を確かめる
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') reg.update().catch(() => {});
      });
    } catch (e) {
      console.warn('Service Worker を登録できませんでした', e);
    }
  });
}
