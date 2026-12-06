// 計画を直す(予定から開く): 目標と判定・マイルストーン・段階と週メニュー。診断は成長から開く
import { h, subtabs } from '../ui.js';
import * as goal from './planGoal.js';
import * as milestones from './planMilestones.js';
import * as menu from './planMenu.js';
import * as diagnoses from './planDiagnoses.js';

const SECTIONS = [
  ['goal', '目標', goal],
  ['milestones', 'マイルストーン', milestones],
  ['menu', 'メニュー', menu],
];

export async function render(root, ctx) {
  if (ctx.sub === 'diagnoses') {
    root.append(h('a', { class: 'back', href: '#graph' }, '‹ 成長'), h('h1', {}, '診断'));
    await diagnoses.render(root, ctx);
    return;
  }
  const current = SECTIONS.find(([id]) => id === ctx.sub) ?? SECTIONS[0];
  root.append(
    h('a', { class: 'back', href: '#calendar' }, '‹ 予定'),
    h('h1', {}, '計画を直す'),
    subtabs('計画の項目', SECTIONS.map(([id, label]) => [id, label, `#plan/${id}`]), current[0]),
  );
  await current[2].render(root, ctx);
}
