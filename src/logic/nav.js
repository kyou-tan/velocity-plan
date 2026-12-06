// 下のタブ: 今日・記録・予定・成長の4つ。設定は右上の歯車から
export const TABS = ['home', 'record', 'calendar', 'graph'];

/**
 * 今の画面(#名前/サブ)で光らせる下のタブ。
 * 計画の「診断」は成長、ほかの計画(目標・マイルストーン・メニュー)は予定の中。設定はどのタブでもない。
 */
export function activeTab(name, sub = '') {
  if (name === 'plan') return sub === 'diagnoses' ? 'graph' : 'calendar';
  return TABS.includes(name) ? name : null;
}
