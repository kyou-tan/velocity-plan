// グラフ(中身は後のPRで作る)
import { h } from '../ui.js';

export async function render(root) {
  root.append(
    h('h1', {}, 'グラフ'),
    h('div', { class: 'card' }, h('p', { class: 'muted' }, '球速・体重・メディシンボールの推移をここに表示します(準備中)。')),
  );
}
