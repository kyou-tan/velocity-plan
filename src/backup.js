// F10: バックアップの書き出しと読み込み(画面から呼ぶ)
import { exportAll, getAll, replaceAll, setMeta } from './db.js';
import {
  buildExport, exportFileName, parseImport, exportableMeta, mergeDeviceMeta,
} from './logic/backupFormat.js';

function isIOS() {
  const ua = navigator.userAgent;
  return /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
}

async function saveFile(blob, name) {
  // iPhone のホーム画面アプリでは共有シートから「"ファイル"に保存」する
  if (isIOS() && navigator.canShare) {
    const file = new File([blob], name, { type: 'application/json' });
    if (navigator.canShare({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return true;
      } catch (e) {
        if (e.name === 'AbortError') return false; // 共有シートを閉じた
      }
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}

/** 全データを1つのJSONファイルに書き出す。書き出したら true */
export async function exportBackup(now = new Date()) {
  const data = await exportAll();
  // Hevy の API キーなど、この端末だけのものは書き出さない
  const meta = exportableMeta(data.meta).filter((m) => m.key !== 'lastExportAt');
  meta.push({ key: 'lastExportAt', value: now.toISOString() });
  meta.sort((x, y) => (x.key < y.key ? -1 : x.key > y.key ? 1 : 0)); // 端末と同じ順(キー順)
  const json = JSON.stringify(buildExport({ ...data, meta }, now), null, 1);
  const saved = await saveFile(new Blob([json], { type: 'application/json' }), exportFileName(now));
  if (saved) await setMeta('lastExportAt', now.toISOString());
  return saved;
}

/** 選んだファイルを読んで検証する(まだ保存はしない)。おかしければ日本語の Error */
export async function readBackupFile(file) {
  return parseImport(await file.text());
}

/** 検証済みのバックアップで全データを置き換える(Hevy の API キーなど、この端末だけのものは残す) */
export async function restoreBackup(parsed) {
  const current = await getAll('meta');
  return replaceAll({ ...parsed.data, meta: mergeDeviceMeta(parsed.data.meta ?? [], current) });
}
