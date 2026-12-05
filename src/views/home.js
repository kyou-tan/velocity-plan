// ホーム(中身は後のPRで作る)
import { h } from '../ui.js';

export async function render(root) {
  root.append(
    h('h1', {}, 'ホーム'),
    h('div', { class: 'card' }, h('p', { class: 'muted' }, '今日のメニュー・次のマイルストーン・判定をここに表示します(準備中)。')),
  );
}
