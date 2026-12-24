// オフライン用: 全ファイルを端末にしまい、電波がなくても起動できるようにする。
// __BUILD__ は公開時にコミットの番号に置き換わる(版が変わると新しい版のお知らせが出る)。
const VERSION = '__BUILD__';
const CACHE = `velocity-plan-${VERSION}`;

// ファイルを足したらここにも足す(test/sw.test.js が漏れを見つける)
const ASSETS = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './src/styles.css',
  './src/app.js',
  './src/ui.js',
  './src/db.js',
  './src/seed.js',
  './src/backup.js',
  './src/views/home.js',
  './src/views/record.js',
  './src/views/graph.js',
  './src/views/calendar.js',
  './src/views/plan.js',
  './src/views/planGoal.js',
  './src/views/planMilestones.js',
  './src/views/planMenu.js',
  './src/views/planDiagnoses.js',
  './src/views/settings.js',
  './src/views/settingsHevy.js',
  './src/hevy.js',
  './src/formAnalyzer.js',
  './src/logic/dates.js',
  './src/logic/feasibility.js',
  './src/logic/milestones.js',
  './src/logic/nav.js',
  './src/logic/forecast.js',
  './src/logic/body.js',
  './src/logic/menu.js',
  './src/logic/weights.js',
  './src/logic/compare.js',
  './src/logic/backupFormat.js',
  './src/logic/records.js',
  './src/logic/home.js',
  './src/logic/calendar.js',
  './src/logic/graph.js',
  './src/logic/plan.js',
  './src/logic/hevy.js',
  './src/logic/formAnalyzer.js',
  './src/chart.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // ブラウザのHTTPキャッシュを通さず、必ず最新を取ってくる
      cache.addAll(ASSETS.map((url) => new Request(url, { cache: 'reload' })))),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((k) => k.startsWith('velocity-plan-') && k !== CACHE)
      .map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

// 画面の「更新する」から呼ばれる
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    if (req.mode === 'navigate') {
      const page = await cache.match('./index.html');
      if (page) return page;
    }
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    return fetch(req);
  })());
});
