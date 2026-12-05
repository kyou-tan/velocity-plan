// 記録(中身は後のPRで作る)
import { h } from '../ui.js';

export async function render(root) {
  root.append(
    h('h1', {}, '記録'),
    h('div', { class: 'card' }, h('p', { class: 'muted' }, '球速・体組成・メディシンボールの入力をここに作ります(準備中)。')),
  );
}
