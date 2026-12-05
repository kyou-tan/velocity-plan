// オフラインで動くための確認: 公開するファイルが Service Worker のリストに全部入っているか
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, dirname, relative, posix } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

function walk(dir) {
  return readdirSync(join(ROOT, dir)).flatMap((name) => {
    const p = posix.join(dir, name);
    return statSync(join(ROOT, p)).isDirectory() ? walk(p) : [p];
  });
}

const swAssets = (() => {
  const body = read('sw.js').match(/const ASSETS = \[([\s\S]*?)\];/)[1];
  return [...body.matchAll(/'([^']+)'/g)].map((m) => m[1]);
})();

const shipped = [
  'index.html',
  'manifest.webmanifest',
  ...walk('icons').filter((p) => p.endsWith('.png')),
  ...walk('src').filter((p) => /\.(js|css)$/.test(p)),
];

test('公開するファイルはすべて Service Worker にしまわれる', () => {
  const listed = new Set(swAssets.filter((u) => u !== './').map((u) => u.replace(/^\.\//, '')));
  assert.deepEqual([...shipped].sort(), [...listed].sort());
  assert.ok(swAssets.includes('./'));
});

test('Service Worker のリストのファイルは実在する', () => {
  for (const u of swAssets) {
    if (u === './') continue;
    assert.ok(existsSync(join(ROOT, u)), u);
  }
});

test('index.html と manifest が参照するファイルは実在し、相対パスで書かれている', () => {
  const html = read('index.html');
  const refs = [...html.matchAll(/(?:href|src)="([^"#]+)"/g)].map((m) => m[1]);
  const manifest = JSON.parse(read('manifest.webmanifest'));
  refs.push(...manifest.icons.map((i) => i.src));
  assert.ok(refs.length > 5);
  for (const r of refs) {
    assert.ok(!r.startsWith('/') && !/^https?:/.test(r), `相対パスでない: ${r}`);
    assert.ok(existsSync(join(ROOT, r)), r);
  }
});

test('src の import 先はすべて実在する(オフラインで読み込みに失敗しない)', () => {
  for (const file of shipped.filter((p) => p.endsWith('.js'))) {
    const code = read(file);
    for (const m of code.matchAll(/(?:import|export)\s[^'"]*?from\s+'([^']+)'|import\(\s*'([^']+)'\s*\)/g)) {
      const spec = m[1] ?? m[2];
      assert.ok(spec.startsWith('.'), `${file}: 外部の読み込み ${spec}`);
      const target = posix.normalize(posix.join(posix.dirname(file), spec));
      assert.ok(existsSync(join(ROOT, target)), `${file} → ${spec}`);
      assert.ok(shipped.includes(relative(ROOT, join(ROOT, target)).split('\\').join('/')), target);
    }
  }
});
