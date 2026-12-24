// 自前の SVG 折れ線・点グラフ(外部ライブラリなし)。タップ/なぞると値が出る。
import { niceTicks, dateTicks } from './logic/graph.js';
import { fromDay } from './logic/dates.js';

const NS = 'http://www.w3.org/2000/svg';
const M = { l: 36, r: 56, t: 12, b: 24 };
let chartSeq = 0;
const H = 210;

function s(tag, attrs = {}, ...children) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) el.setAttribute(k, v);
  for (const c of children.flat()) if (c != null) el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return el;
}

/** null で線を切る折れ線のパス */
function path(points, sx, sy) {
  let d = '';
  let pen = false;
  for (const p of points) {
    if (p.y == null) { pen = false; continue; }
    d += `${pen ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`;
    pen = true;
  }
  return d;
}

const fmtNum = (v, digits = 1) => (Math.round(v * 10 ** digits) / 10 ** digits).toFixed(digits);

/**
 * グラフを作る。
 * layers: 描く順に
 *   { kind: 'line', points, cls, dash, label, hover: (p) => 文言 }
 *   { kind: 'dots', points, cls, faint, hover }
 *   { kind: 'bars', points, cls }  縦の幅(points の lo〜hi。どちらかが null なら描かない)
 *   { kind: 'diamonds', points, cls, hover }
 *   { kind: 'hline', y, cls, label, fit }  fit:false なら縦軸の範囲を広げない(範囲内のときだけ描く)
 */
export function chart({ range, layers, ariaLabel }) {
  const W = Math.round(Math.min(Math.max((document.documentElement.clientWidth || 360) - 66, 280), 600));
  const iw = W - M.l - M.r;
  const ih = H - M.t - M.b;

  // 縦軸の範囲: 描くものすべてが入るように
  const ys = [];
  for (const L of layers) {
    if (L.kind === 'hline') { if (L.fit !== false) ys.push(L.y); }
    else if (L.kind === 'bars') { for (const p of L.points) if (p.lo != null && p.hi != null) ys.push(p.lo, p.hi); }
    else for (const p of L.points) if (p.y != null) ys.push(p.y);
  }
  let lo = Math.min(...ys);
  let hi = Math.max(...ys);
  if (!ys.length) { lo = 0; hi = 1; }
  const pad = Math.max((hi - lo) * 0.08, 0.5);
  const yt = niceTicks(lo - pad, hi + pad, 5);
  const span = Math.max(1, range.to - range.from);
  const sx = (d) => M.l + ((d - range.from) / span) * iw;
  const sy = (v) => M.t + ih - ((v - yt.min) / (yt.max - yt.min)) * ih;

  const svg = s('svg', { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: 'img', 'aria-label': ariaLabel, class: 'chart-svg' });

  // 目盛りと格子(控えめに)
  const grid = s('g', { class: 'grid' });
  for (const v of yt.ticks) {
    grid.append(
      s('line', { x1: M.l, x2: M.l + iw, y1: sy(v), y2: sy(v) }),
      s('text', { x: M.l - 4, y: sy(v) + 3.5, 'text-anchor': 'end' }, fmtNum(v, Number.isInteger(yt.step) ? 0 : 1)));
  }
  for (const t of dateTicks(range.from, range.to)) {
    grid.append(
      s('line', { x1: sx(t.day), x2: sx(t.day), y1: M.t + ih, y2: M.t + ih + 4, class: 'tick' }),
      s('text', { x: sx(t.day), y: H - 6, 'text-anchor': 'middle' }, t.label));
  }
  grid.append(s('line', { x1: M.l, x2: M.l + iw, y1: M.t + ih, y2: M.t + ih, class: 'axis' }));
  svg.append(grid);

  // 線の端につける名前(重ならないように縦にずらす)
  const endLabels = [];
  const hoverIndex = new Map(); // 日番号 → 文言の配列
  const addHover = (p, text) => {
    if (!text) return;
    if (!hoverIndex.has(p.x)) hoverIndex.set(p.x, []);
    hoverIndex.get(p.x).push(text);
  };

  const clipId = `plot${++chartSeq}`;
  const body = s('g', { 'clip-path': `url(#${clipId})` });
  svg.append(s('defs', {}, s('clipPath', { id: clipId }, s('rect', { x: M.l - 6, y: M.t - 6, width: iw + 12, height: ih + 12 }))));
  svg.append(body);
  for (const L of layers) {
    if (L.kind === 'hline') {
      if (L.y < yt.min || L.y > yt.max) continue;
      body.append(s('line', { x1: M.l, x2: M.l + iw, y1: sy(L.y), y2: sy(L.y), class: `hline ${L.cls ?? ''}` }));
      if (L.label) endLabels.push({ y: sy(L.y), text: L.label, cls: 'lbl-strong' });
    } else if (L.kind === 'line') {
      const d = path(L.points, sx, sy);
      if (d) body.append(s('path', { d, class: `line ${L.cls ?? ''}`, 'stroke-dasharray': L.dash }));
      const last = [...L.points].reverse().find((p) => p.y != null);
      if (L.label && last) endLabels.push({ y: sy(last.y), x: sx(last.x), text: L.label, cls: L.labelCls ?? '' });
      if (L.hover) for (const p of L.points) if (p.y != null) addHover(p, L.hover(p));
    } else if (L.kind === 'dots') {
      for (const p of L.points) {
        body.append(s('circle', { cx: sx(p.x), cy: sy(p.y), r: L.faint ? 2.5 : 4, class: `dot ${L.cls ?? ''}${L.faint ? ' faint' : ''}` }));
        if (L.hover) addHover(p, L.hover(p));
      }
    } else if (L.kind === 'bars') {
      for (const p of L.points) {
        if (p.lo == null || p.hi == null) continue;
        const x = sx(p.x);
        body.append(s('path', { d: `M${x - 4},${sy(p.hi)}H${x + 4}M${x},${sy(p.hi)}V${sy(p.lo)}M${x - 4},${sy(p.lo)}H${x + 4}`, class: `bar ${L.cls ?? ''}` }));
      }
    } else if (L.kind === 'diamonds') {
      for (const p of L.points) {
        const x = sx(p.x), y = sy(p.y), r = 5;
        body.append(s('path', { d: `M${x},${y - r}L${x + r},${y}L${x},${y + r}L${x - r},${y}Z`, class: `diamond ${L.cls ?? ''}` }));
        if (L.hover) addHover(p, L.hover(p));
      }
    }
  }

  endLabels.sort((a, b) => a.y - b.y);
  for (let i = 1; i < endLabels.length; i++) {
    if (endLabels[i].y - endLabels[i - 1].y < 11) endLabels[i].y = endLabels[i - 1].y + 11;
  }
  for (const l of endLabels) {
    svg.append(s('text', { x: M.l + iw + 9, y: l.y + 3.5, class: `end-label ${l.cls}` }, l.text));
  }

  // なぞる/タップすると、いちばん近い日の値を出す
  const wrap = document.createElement('div');
  wrap.className = 'chart';
  const tip = document.createElement('div');
  tip.className = 'chart-tip';
  tip.hidden = true;
  const cross = s('line', { y1: M.t, y2: M.t + ih, class: 'crosshair', visibility: 'hidden' });
  svg.append(cross);
  const days = [...hoverIndex.keys()].sort((a, b) => a - b);
  const inspect = (ev) => {
    if (!days.length) return;
    const rect = svg.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * W;
    const day = range.from + ((x - M.l) / iw) * span;
    let best = days[0];
    for (const d of days) if (Math.abs(d - day) < Math.abs(best - day)) best = d;
    if (Math.abs(sx(best) - x) > 40) { hide(); return; }
    cross.setAttribute('x1', sx(best));
    cross.setAttribute('x2', sx(best));
    cross.setAttribute('visibility', 'visible');
    const [, m, d] = fromDay(best).split('-').map(Number);
    tip.replaceChildren(
      Object.assign(document.createElement('strong'), { textContent: `${m}/${d}` }),
      ...hoverIndex.get(best).map((t) => Object.assign(document.createElement('div'), { textContent: t })));
    tip.hidden = false;
    const left = (sx(best) / W) * rect.width;
    tip.style.left = `${Math.min(Math.max(left, 70), rect.width - 70)}px`;
  };
  const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointerdown', inspect);
  svg.addEventListener('pointermove', inspect);
  svg.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hide(); });
  wrap.append(svg, tip);
  return wrap;
}

/** グラフの下の凡例。items: [{ cls, label, shape: 'dot'|'line'|'dash'|'diamond'|'bar'|'band' }] */
export function legend(items) {
  const ul = document.createElement('ul');
  ul.className = 'legend';
  for (const it of items) {
    const li = document.createElement('li');
    const sw = s('svg', { width: 22, height: 12, 'aria-hidden': 'true' });
    if (it.shape === 'dot') sw.append(s('circle', { cx: 11, cy: 6, r: 4, class: `dot ${it.cls ?? ''}` }));
    else if (it.shape === 'bar') sw.append(s('path', { d: 'M7,1H15M11,1V11M7,11H15', class: `bar ${it.cls ?? ''}` }));
    else if (it.shape === 'diamond') sw.append(s('path', { d: 'M11,1L16,6L11,11L6,6Z', class: `diamond ${it.cls ?? ''}` }));
    else sw.append(s('line', { x1: 1, x2: 21, y1: 6, y2: 6, class: `line ${it.cls ?? ''}`, 'stroke-dasharray': it.dash }));
    li.append(sw, document.createTextNode(it.label));
    ul.append(li);
  }
  return ul;
}
