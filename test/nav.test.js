import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TABS, activeTab } from '../src/logic/nav.js';

test('下のタブは4つ', () => {
  assert.deepEqual(TABS, ['home', 'record', 'calendar', 'graph']);
});

test('計画は予定の中、診断は成長の中、設定はどのタブでもない', () => {
  assert.equal(activeTab('home'), 'home');
  assert.equal(activeTab('record', 'body'), 'record');
  assert.equal(activeTab('calendar', '2027-01'), 'calendar');
  assert.equal(activeTab('graph', '1m'), 'graph');
  assert.equal(activeTab('plan', ''), 'calendar');
  assert.equal(activeTab('plan', 'goal'), 'calendar');
  assert.equal(activeTab('plan', 'menu'), 'calendar');
  assert.equal(activeTab('plan', 'diagnoses'), 'graph');
  assert.equal(activeTab('settings'), null);
});
