// 成長: 球速・体重と除脂肪体重・メディシンボール・フォームの推移(F8)と、いちばん新しい診断(F9)
import { exportAll, PITCHER_ID } from '../db.js';
import { h, helpHeading } from '../ui.js';
import { chart, legend } from '../chart.js';
import { PERIODS, rangeFor, speedChart, bodyChart, medballChart } from '../logic/graph.js';
import { shortDate, sortRecent } from '../logic/records.js';
import { PRIORITY_LABELS } from '../logic/plan.js';
import { ANALYZER_URL, readAnalyses } from '../formAnalyzer.js';
import { formDays, formChart, signed, KNEE_EXTENSION } from '../logic/formAnalyzer.js';

const PRIORITY_CLASS = { high: 'bad', mid: 'warn', low: 'ok' };
const BAND_DASH = { cautious: '2 3', standard: '6 3', optimistic: '12 3 2 3' };
// 色は系列ごとに固定(期間を変えても同じ系列は同じ色)
const BODY_CLASS = { 'home-weight': 's1', 'home-lean': 's2', 'gym-weight': 's3', 'gym-lean': 's4' };
const f1 = (v) => (Math.round(v * 10) / 10).toFixed(1);

export async function render(root, ctx) {
  const period = PERIODS.some(([id]) => id === ctx.sub) ? ctx.sub : 'all';
  const all = await exportAll();
  const goal = all.goals.find((g) => g.pitcherId === PITCHER_ID) ?? all.goals[0] ?? null;
  const milestones = [...all.milestones].sort((a, b) => (a.date < b.date ? -1 : 1));

  root.append(
    h('h1', {}, '成長'),
    h('nav', { class: 'subtabs', 'aria-label': '期間' },
      PERIODS.map(([id, label]) => h('a', { href: `#graph/${id}`, 'aria-current': id === period ? 'page' : null }, label))),
  );

  const dates = (list) => list.map((r) => r.date);
  // 体重・メディシンボールは、目標(マイルストーン)がなければ全期間でも今日までにする
  const untilToday = goal ? { ...goal, targetDate: ctx.today } : null;
  const goalFor = (key) => (milestones.some((m) => m[key] != null) ? goal : untilToday);
  root.append(
    speedCard(goal, all.bands, milestones, all.speeds, rangeFor(period, ctx.today, goal, dates(all.speeds)), ctx, period),
    bodyCard(all.bodies, milestones, rangeFor(period, ctx.today, goalFor('weightKg'), dates(all.bodies)), ctx),
    medballCard(all.medballs, milestones, rangeFor(period, ctx.today, goalFor('medballM'), dates(all.medballs)), ctx),
    formSlot(period, untilToday, ctx),
    diagnosisCard(all.diagnoses, ctx),
  );
}

/** フォーム解析の結果の推移。使っていなければ何も出さない。読むのを待たずに、ほかのグラフを先に出す */
function formSlot(period, goal, ctx) {
  const slot = h('div');
  readAnalyses().then((analyses) => {
    const days = formDays(analyses, ctx.today).filter((d) => d.features[KNEE_EXTENSION]);
    if (days.length) slot.append(formCard(days, rangeFor(period, ctx.today, goal, days.map((d) => d.date)), ctx));
  }).catch((e) => console.warn('フォーム解析の結果を読めませんでした', e));
  return slot;
}

function formCard(days, range, ctx) {
  const points = formChart(days, KNEE_EXTENSION, range);
  const value = (p) => `${signed(p.y)}°${p.sd == null ? '' : ` ± ${f1(p.sd)}`}(${p.n}球)`;
  const card = h('section', { class: 'card form-card' },
    helpHeading('h2', '前足の膝の伸び(度)', '着地からリリースまでに、前足(踏み出した足)の膝が何度伸びたかです。0より上なら伸びて体を止めていて、0より下なら曲がって前に流れています。フォーム解析アプリの結果を、撮った日ごとに平均しています。縦の線は球ごとのばらつきで、線が長いうちは少しの上がり下がりは偶然のこともあります。動画からの推定なので目安です。シャドーピッチングの動画も一緒に数えます。'));
  if (points.length) {
    card.append(chart({
      range,
      ariaLabel: '前足の膝の伸びの推移(度)',
      layers: [
        { kind: 'hline', y: 0, cls: 'target', label: '0' },
        { kind: 'bars', points, cls: 's1' },
        { kind: 'dots', points, cls: 's1', hover: value },
      ],
    }));
  } else card.append(h('p', { class: 'hint' }, 'この期間の解析はありません。'));
  card.append(
    h('p', { class: 'hint' }, '0より上: 膝が伸びて止まる / 0より下: 膝が曲がって流れる'),
    legend([{ shape: 'dot', cls: 's1', label: 'その日の平均' }, { shape: 'bar', cls: 's1', label: '球ごとのばらつき' }]),
    tableView('前足の膝の伸び', ['日付', '平均 ± ばらつき'], [...points].reverse().map((p) => [shortDate(p.date, ctx.today), value(p)])));
  return card;
}

/** いちばん新しい診断と、診断の画面へのボタン */
function diagnosisCard(diagnoses, ctx) {
  const list = sortRecent(diagnoses);
  const d = list[0];
  const card = h('section', { class: 'card diag-card' }, h('h2', {}, '診断'));
  if (!d) {
    card.append(h('p', { class: 'muted' }, 'まだ診断の記録はありません。'));
  } else {
    card.append(
      h('p', { class: 'muted small' }, shortDate(d.date, ctx.today), ' ',
        h('span', { class: `pill small ${PRIORITY_CLASS[d.priority] ?? ''}` }, `優先 ${PRIORITY_LABELS[d.priority] ?? d.priority}`)),
      h('p', {}, d.observation),
      ...(d.hypothesis ? [h('p', { class: 'muted small' }, `仮説: ${d.hypothesis}`)] : []), // null を渡すと文字で出てしまう
    );
  }
  card.append(h('div', { class: 'actions' },
    h('a', { class: 'btn', href: '#plan/diagnoses' }, d ? `診断を記録・見る(${list.length}件)` : '診断を記録する'),
    h('a', { class: 'btn', href: ANALYZER_URL, target: '_blank', rel: 'noopener' }, 'フォーム解析を開く')));
  return card;
}

function tableView(caption, head, rows) {
  if (!rows.length) return document.createDocumentFragment(); // 記録がなければ何も出さない(null だと文字で出てしまう)
  return h('details', { class: 'table-view' },
    h('summary', {}, '表で見る'),
    h('table', {},
      h('caption', { class: 'sr-only' }, caption),
      h('thead', {}, h('tr', {}, head.map((t) => h('th', {}, t)))),
      h('tbody', {}, rows.map((r) => h('tr', {}, r.map((c) => h('td', {}, c)))))));
}

function speedCard(goal, bands, milestones, speeds, range, ctx, period) {
  const c = speedChart({ goal, bands, milestones, speeds }, range);
  const card = h('section', { class: 'card' }, h('h2', {}, '球速', h('span', { class: 'h-unit' }, 'km/h')));
  const layers = [
    ...c.bands.map((b) => ({ kind: 'line', points: b.points, cls: 'band', dash: BAND_DASH[b.name], label: b.label, labelCls: 'lbl-muted' })),
  ];
  if (c.target != null) layers.push({ kind: 'hline', y: c.target, cls: 'target', label: `目標${c.target}`, fit: period === 'all' });
  if (c.forecast) layers.push({ kind: 'line', points: c.forecast, cls: 's2', dash: '5 4', label: '予測' });
  layers.push(
    { kind: 'diamonds', points: c.milestones, cls: 'ms', hover: (p) => `マイルストーン ${f1(p.y)} km/h` },
    { kind: 'dots', points: c.points, cls: 's1', hover: (p) => `記録 ${f1(p.y)} km/h${p.official ? '(本番)' : ''}` },
  );
  card.append(chart({ range: c.range, layers, ariaLabel: '球速の推移(km/h)' }));
  if (c.points.length === 0) card.append(h('p', { class: 'hint' }, 'この期間の球速の記録はありません。'));
  card.append(
    h('p', { class: 'forecast' }, c.text),
    legend([
      { shape: 'dot', cls: 's1', label: '記録' },
      { shape: 'diamond', cls: 'ms', label: 'マイルストーン' },
      { shape: 'line', cls: 's2', dash: '5 4', label: '予測線' },
      { shape: 'line', cls: 'band', dash: '6 3', label: '帯(慎重・標準・楽観)' },
    ]),
    tableView('球速の記録', ['日付', '球速', ''],
      [...c.points].reverse().map((p) => [shortDate(p.date, ctx.today), `${f1(p.y)} km/h`, p.official ? '本番' : ''])),
  );
  return card;
}

function bodyCard(bodies, milestones, range, ctx) {
  const card = h('section', { class: 'card' }, h('h2', {}, '体重・除脂肪体重(7日平均)', h('span', { class: 'h-unit' }, 'kg')));
  if (bodies.length === 0) {
    card.append(h('p', { class: 'muted' }, '体組成の記録はまだありません。'));
    return card;
  }
  const c = bodyChart({ bodies, milestones }, range);
  const layers = [];
  for (const s of c.series) {
    const cls = BODY_CLASS[s.id];
    layers.push({ kind: 'dots', points: s.raw, cls, faint: true, hover: (p) => `${s.label} その日 ${f1(p.y)} kg` });
  }
  const twoDevices = new Set(c.series.map((s) => s.id.split('-')[0])).size > 1;
  for (const s of c.series) {
    const cls = BODY_CLASS[s.id];
    const [device, field] = s.id.split('-');
    const short = `${twoDevices ? (device === 'home' ? '家' : 'ジム') : ''}${field === 'lean' ? '除脂' : '体重'}`;
    layers.push({ kind: 'line', points: s.line, cls, label: short, hover: (p) => `${s.label} 7日平均 ${f1(p.y)} kg` });
  }
  layers.push({ kind: 'diamonds', points: c.milestones, cls: 'ms', hover: (p) => `マイルストーン ${f1(p.y)} kg` });
  card.append(chart({ range: c.range, layers, ariaLabel: '体重と除脂肪体重の7日平均(kg)' }));
  if (c.insufficient) {
    card.append(h('p', { class: 'hint' }, '記録が少ないので、7日平均の代わりに測った日の値を出しています。'));
  }
  card.append(
    legend([
      ...c.series.map((s) => ({
        shape: 'line',
        cls: BODY_CLASS[s.id],
        label: s.line.every((p) => p.y == null) ? `${s.label}(データ不足)` : s.label,
      })),
      ...(c.milestones.length ? [{ shape: 'diamond', cls: 'ms', label: 'マイルストーン' }] : []),
    ]),
    tableView('体重と除脂肪体重の7日平均', ['日付', ...c.series.map((s) => s.label)], tableRows(c.series, ctx)),
  );
  return card;
}

function tableRows(series, ctx) {
  const byDate = new Map();
  series.forEach((s, i) => {
    for (const p of s.line) {
      if (!byDate.has(p.date)) byDate.set(p.date, series.map(() => '—'));
      byDate.get(p.date)[i] = p.y == null ? '不足' : `${f1(p.y)} kg`;
    }
  });
  return [...byDate.entries()].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, vals]) => [shortDate(d, ctx.today), ...vals]);
}

function medballCard(medballs, milestones, range, ctx) {
  const card = h('section', { class: 'card' }, h('h2', {}, 'メディシンボール投げ', h('span', { class: 'h-unit' }, 'm')));
  if (medballs.length === 0) {
    card.append(h('p', { class: 'muted' }, 'メディシンボール投げの記録はまだありません。'));
    return card;
  }
  const c = medballChart({ medballs, milestones }, range);
  card.append(chart({
    range: c.range,
    ariaLabel: 'メディシンボール投げの距離(m)',
    layers: [
      { kind: 'diamonds', points: c.milestones, cls: 'ms', hover: (p) => `マイルストーン ${f1(p.y)} m` },
      { kind: 'dots', points: c.points, cls: 's1', hover: (p) => `記録 ${f1(p.y)} m` },
    ],
  }));
  if (c.points.length === 0) card.append(h('p', { class: 'hint' }, 'この期間の記録はありません。'));
  card.append(
    legend([
      { shape: 'dot', cls: 's1', label: '記録(距離)' },
      ...(c.milestones.length ? [{ shape: 'diamond', cls: 'ms', label: 'マイルストーン' }] : []),
    ]),
    tableView('メディシンボール投げの記録', ['日付', '距離'], [...c.points].reverse().map((p) => [shortDate(p.date, ctx.today), `${f1(p.y)} m`])),
  );
  return card;
}
