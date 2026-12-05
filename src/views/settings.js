// 設定(中身は後のPRで作る)
import { h } from '../ui.js';

export async function render(root) {
  root.append(
    h('h1', {}, '設定'),
    h('div', { class: 'card' }, h('p', { class: 'muted' }, '帯の値とバックアップの書き出し・読み込みをここに作ります(準備中)。')),
  );
}
