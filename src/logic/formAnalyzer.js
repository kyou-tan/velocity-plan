// フォーム解析アプリ(baseball-form-analyzer)との連携の計算(読み込みはしない): 解析に入れた球速を、記録の候補にする
import { localDateStr } from './dates.js';
import { validateSpeed } from './records.js';

/**
 * まだ記録していない、フォーム解析の球速(1日に1つ・その日の最高・新しい順)。
 * analyses: フォーム解析の見出し(motion・recordedAt・createdAt・speedKmh)
 * handled: { 日付: km/h } 取り込んだか「取り込まない」を選んだもの。同じか遅い球速は、もう出さない
 */
export function speedCandidates({ analyses, speeds = [], handled = {}, today }) {
  const best = new Map();
  for (const a of analyses ?? []) {
    if ((a?.motion ?? 'pitching') !== 'pitching' || a?.speedKmh == null) continue; // motion がない古い解析は投球
    const shot = new Date(a.recordedAt ?? a.createdAt);
    if (Number.isNaN(shot.getTime())) continue;
    const { record } = validateSpeed({ date: localDateStr(shot), kmh: a.speedKmh }, today);
    if (record && record.kmh > (best.get(record.date) ?? 0)) best.set(record.date, record.kmh);
  }
  for (const s of speeds) if (s.kmh >= best.get(s.date)) best.delete(s.date);
  return [...best]
    .filter(([date, kmh]) => !(handled[date] >= kmh))
    .map(([date, kmh]) => ({ date, kmh }))
    .sort((a, b) => (a.date < b.date ? 1 : -1));
}
