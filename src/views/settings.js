// 設定: 帯の値、バックアップの書き出し・読み込み(F10)、Hevy との連携(#settings/hevy)
import { getAll, getMeta, replaceStore } from '../db.js';
import { h, field, helpHeading, numberInput, showErrors, toast, readForm } from '../ui.js';
import { DEFAULT_BANDS } from '../logic/feasibility.js';
import { validateBands } from '../logic/plan.js';
import { countSummary } from '../logic/backupFormat.js';
import { exportBackup, readBackupFile, restoreBackup } from '../backup.js';
import * as hevy from './settingsHevy.js';

const dateTime = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleString('ja-JP', { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export async function render(root, ctx) {
  if (ctx.sub === 'hevy') {
    await hevy.render(root, ctx);
    return;
  }
  const [bandsRaw, lastExportAt, hevyKey] = await Promise.all([getAll('bands'), getMeta('lastExportAt'), getMeta('hevyApiKey')]);
  const byName = Object.fromEntries(bandsRaw.map((b) => [b.name, b]));
  const bands = DEFAULT_BANDS.map((b) => byName[b.name] ?? b);
  root.append(
    h('h1', {}, '設定'),
    backupCard(lastExportAt, ctx),
    hevyCard(!!hevyKey),
    bandsCard(bands, ctx),
    h('p', { class: 'muted small about' }, 'データはこの端末の中(ブラウザの保存領域)だけにあり、外には送りません(Hevy と連携したときは、Hevy から記録を読むだけです)。機種変更やアプリの削除に備えて、ときどき書き出してください。'),
  );
}

function backupCard(lastExportAt, ctx) {
  const last = dateTime(lastExportAt);
  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', class: 'sr-only', id: 'import-file' });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    fileInput.value = '';
    if (!file) return;
    let parsed;
    try {
      parsed = await readBackupFile(file);
    } catch (e) {
      toast(e.message, 5000);
      return;
    }
    const lines = countSummary(parsed.data).filter((c) => c.count > 0).map((c) => `・${c.label} ${c.count}件`);
    const when = dateTime(parsed.exportedAt);
    const msg = [
      `「${file.name}」${when ? `(${when} に書き出したもの)` : ''}を読み込みます。`,
      ...lines,
      '',
      '今この端末にあるデータはすべて、このファイルの内容に置き換わります。よろしいですか?',
    ].join('\n');
    if (!confirm(msg)) return;
    try {
      await restoreBackup(parsed);
      toast('読み込みました');
      await ctx.refresh();
    } catch (e) {
      toast(`読み込めませんでした(データは変わっていません): ${e.message}`, 6000);
    }
  });

  return h('section', { class: 'card' },
    helpHeading('h2', 'バックアップ', '書き出したファイルは「ファイル」アプリやクラウドに保存しておきましょう。読み込むと、今のデータは置き換わります(先に確認が出ます)。'),
    h('p', {}, '最後の書き出し: ', h('strong', {}, last ?? 'まだありません')),
    h('div', { class: 'actions' },
      h('button', {
        type: 'button',
        class: 'btn primary',
        onclick: async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          try {
            const saved = await exportBackup();
            if (saved) {
              toast('書き出しました');
              await ctx.refresh();
            } else {
              btn.disabled = false;
            }
          } catch (err) {
            btn.disabled = false;
            toast(`書き出せませんでした: ${err.message}`, 5000);
          }
        },
      }, '書き出す(JSONファイル)'),
      h('label', { class: 'btn', for: 'import-file' }, '読み込む'),
      fileInput),
  );
}

function hevyCard(connected) {
  return h('section', { class: 'card' },
    helpHeading('h2', 'Hevy と連携', 'Hevy(筋トレ記録アプリ)で記録した種目に、今日のメニューのチェックを自動でつけます。Hevy Pro の API キーが要ります。'),
    h('p', {}, connected ? h('span', { class: 'pill ok' }, 'つながっています') : h('span', { class: 'muted' }, 'つないでいません')),
    h('div', { class: 'actions' }, h('a', { class: 'btn', href: '#settings/hevy' }, connected ? 'キーと種目の対応' : 'つなぐ')));
}

function bandsCard(bands, ctx) {
  const form = h('form', { class: 'card form', novalidate: true, autocomplete: 'off' },
    helpHeading('h2', '帯(月あたりの伸び)', '「無理がないか」の判定と、グラフの3本の線に使います。'),
    bands.map((b) => field({ label: b.label, key: b.name, unit: 'km/h/月', input: numberInput(String(b.kmhPerMonth)) })),
    h('div', { class: 'actions' },
      h('button', { type: 'submit', class: 'btn primary' }, '保存する'),
      h('button', {
        type: 'button',
        class: 'btn',
        onclick: () => {
          for (const b of DEFAULT_BANDS) form.elements[b.name].value = String(b.kmhPerMonth);
        },
      }, '初期値に戻す')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const { record, errors } = validateBands(readForm(form), bands);
    showErrors(form, errors);
    if (!record) return;
    await replaceStore('bands', record);
    toast('帯を保存しました');
    ctx.refresh();
  });
  return form;
}
