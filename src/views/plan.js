// 計画(中身は後のPRで作る)
import { h } from '../ui.js';

export async function render(root) {
  root.append(
    h('h1', {}, '計画'),
    h('div', { class: 'card' }, h('p', { class: 'muted' }, '目標・マイルストーン・週メニュー・診断をここに作ります(準備中)。')),
  );
}
