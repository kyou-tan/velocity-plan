// F10: バックアップの形式
export const SCHEMA_VERSION = 1;

export const STORE_NAMES = [
  'goals', 'milestones', 'bands', 'speeds', 'bodies', 'medballs',
  'phases', 'menuItems', 'checks', 'diagnoses', 'meta',
];

export const REMIND_AFTER_DAYS = 7;

/**
 * この端末だけに置き、書き出しに入れない meta のキー。
 * Hevy の API キーはアカウントの鍵なので、ファイルに残さない。読み込んでも、この端末の値をそのまま残す。
 */
export const DEVICE_ONLY_META = ['hevyApiKey', 'hevyUserName', 'hevySyncedAt', 'hevyTemplates', 'hevyRecent'];

/** 書き出す meta(この端末だけのものを除く) */
export function exportableMeta(meta) {
  return meta.filter((m) => !DEVICE_ONLY_META.includes(m.key));
}

/** 読み込む meta: ファイルの meta から端末だけのものを除き、この端末の値を足す */
export function mergeDeviceMeta(incoming, current) {
  return [...exportableMeta(incoming), ...current.filter((m) => DEVICE_ONLY_META.includes(m.key))];
}

/** 読み込み前の確認に出す名前(meta は出さない) */
export const STORE_LABELS = {
  goals: '目標', milestones: 'マイルストーン', bands: '帯', speeds: '球速', bodies: '体組成',
  medballs: 'メディシンボール', phases: '段階', menuItems: 'メニュー', checks: '実施チェック', diagnoses: '診断',
};

/** 「球速 12件、体組成 30件、…」のような件数の一覧 */
export function countSummary(data) {
  return Object.entries(STORE_LABELS).map(([name, label]) => ({
    name, label, count: (data[name] ?? []).length,
  }));
}

/** 書き出すJSONのオブジェクト */
export function buildExport(data, now = new Date()) {
  const out = {};
  for (const name of STORE_NAMES) out[name] = Array.isArray(data[name]) ? data[name] : [];
  return { schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), data: out };
}

/** 例: velocity-plan-20261205-0930.json(端末のローカル時刻) */
export function exportFileName(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}`;
  return `velocity-plan-${stamp}.json`;
}

/**
 * 読み込んだテキストを検証して data を返す。おかしければ日本語のメッセージで Error を投げる。
 */
export function parseImport(text) {
  let obj;
  try {
    obj = JSON.parse(text);
  } catch {
    throw new Error('JSONとして読めません。書き出したファイルを選んでください。');
  }
  if (!obj || typeof obj !== 'object' || !obj.data || typeof obj.data !== 'object') {
    throw new Error('このアプリのバックアップではありません。');
  }
  if (obj.schemaVersion !== SCHEMA_VERSION) {
    throw new Error(`対応していない形式です(schemaVersion: ${obj.schemaVersion})。`);
  }
  const data = {};
  for (const name of STORE_NAMES) {
    const v = obj.data[name] ?? [];
    if (!Array.isArray(v)) throw new Error(`「${name}」の形が正しくありません。`);
    data[name] = v;
  }
  return { exportedAt: obj.exportedAt ?? null, data };
}

/** 最後の書き出しから7日たったら(一度も書き出していなければ)お知らせする */
export function needsBackupReminder(lastExportAt, now = new Date()) {
  if (!lastExportAt) return true;
  const last = new Date(lastExportAt).getTime();
  if (Number.isNaN(last)) return true;
  return now.getTime() - last >= REMIND_AFTER_DAYS * 86400000;
}
