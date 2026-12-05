// 計画: 目標と判定・マイルストーン・段階と週メニュー・診断
import { h, subtabs } from '../ui.js';
import * as goal from './planGoal.js';
import * as milestones from './planMilestones.js';
import * as menu from './planMenu.js';
import * as diagnoses from './planDiagnoses.js';

const SECTIONS = [
  ['goal', '目標', goal],
  ['milestones', 'マイルストーン', milestones],
  ['menu', 'メニュー', menu],
  ['diagnoses', '診断', diagnoses],
];

export async function render(root, ctx) {
  const current = SECTIONS.find(([id]) => id === ctx.sub) ?? SECTIONS[0];
  root.append(
    h('h1', {}, '計画'),
    subtabs('計画の項目', SECTIONS.map(([id, label]) => [id, label, `#plan/${id}`]), current[0]),
  );
  await current[2].render(root, ctx);
}
