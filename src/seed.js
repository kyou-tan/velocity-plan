// 初回起動時に入れる初期データ(実装指示 第6章)。あとから画面で編集できる。
import { DEFAULT_BANDS } from './logic/feasibility.js';
import { generateMilestones } from './logic/milestones.js';
import { SCHEMA_VERSION } from './logic/backupFormat.js';

const ME = 'me';

export const SEED_GOAL = {
  pitcherId: ME,
  startDate: '2026-12-05',
  startKmh: 112,
  targetDate: '2027-05-22',
  targetKmh: 120,
  pauses: [{ from: '2027-04-29', to: '2027-05-09' }],
  weightTarget: null,
  medballTarget: null,
};

export const SEED_PHASES = [
  { id: 'p1', name: '1. 基礎', from: '2026-12-06', to: '2027-01-31', aim: '左脚の片脚の強さ、前足で止めるドリル、股関節の可動域' },
  { id: 'p2', name: '2. パワー', from: '2027-02-01', to: '2027-03-28', aim: 'ジャンプ系とメディシンボール投げ、重さは維持' },
  { id: 'p3', name: '3. 移行', from: '2027-03-29', to: '2027-04-28', aim: '量を2割減、全力投球を増やす' },
  { id: 'gw', name: 'GW', from: '2027-04-29', to: '2027-05-09', aim: '自重とモビリティのみ' },
  { id: 'p4', name: '4. 仕上げ', from: '2027-05-10', to: '2027-05-22', aim: '量を半分に、5/22本番計測' },
];

// [曜日, 種目, 回数, セット, 重さの設定, 左右, ねらい, 補足]
const SUN = 0, MON = 1, TUE = 2, THU = 4, FRI = 5, SAT = 6;
const w = (baseKg, stepKg, stepEveryWeeks, maxKg) => ({ baseKg, stepKg, stepEveryWeeks, maxKg });

const PHASE1_ROWS = [
  // 日曜(下半身・75分以内)
  [SUN, '股関節のモビリティ(90/90、ワールドグレイテストストレッチ)', '8分', null, null, false, '動ける範囲を広げる'],
  [SUN, 'バックスクワット', 5, 3, w(85, 2.5, 1, 140), false, '今の筋力を保つ'],
  [SUN, 'ブルガリアンスクワット(片手ダンベル)', 8, 3, w(12, 2, 2), true, '左脚の強さ'],
  [SUN, 'シングルレッグRDL(ダンベル)', 8, 3, w(16, 2, 2), true, '前足で体を受け止める裏もも・お尻'],
  [SUN, '前足ブレーキ・ドリル(踏み出して止まる)', 5, 3, null, false, '踏み出した足で体をピタッと止める', '左脚で着地'],
  [SUN, 'コペンハーゲンプランク', '20秒', 3, null, true, '内もも・股関節の安定'],
  // 火曜(上半身+体幹・60分以内)
  [TUE, '肩のウォームアップ(チューブ外旋、Y・T)', '6分', null, null, false, '肩の準備'],
  [TUE, 'ベンチプレス', 5, 3, w(55, 1.25, 1), false, '本人の希望'],
  [TUE, 'ラットプルダウン(懸垂ができれば懸垂)', 8, 3, w(45, 2.5, 2), false, '背中'],
  [TUE, '片手ダンベルロウ', 10, 3, w(20, 2.5, 2), true, '背中と左右差'],
  [TUE, 'チューブ外旋(肘を体側につけて外へ開く)', 15, 2, null, false, '腕を減速させる筋肉', '投げる側'],
  [TUE, 'パロフプレス(チューブ)', 10, 3, null, true, '体の回旋に耐える力'],
  // 木曜(全身・軽め+ジャンプ・45分以内)
  [THU, 'その場ジャンプ(真上に全力で跳び、静かに着地)', 3, 4, null, false, '速く力を出す'],
  [THU, '片脚着地ホールド(左脚で着地して2秒止まる)', 4, 3, null, false, '前足のブレーキ'],
  [THU, 'ダンベル・ウッドチョップ(斜め上から斜め下へ速く振る)', 6, 3, w(6), true, '回旋のスピード'],
  [THU, 'ゴブレットスクワット', 8, 2, w(20), false, '軽く脚を動かす'],
  [THU, 'デッドバグ', 10, 3, null, false, '体幹'],
  // 土曜(投球)
  [SAT, '前足ブレーキ・ドリル(シャドー)', '10回', null, null, false, '投球前に'],
  [SAT, '投球', '最高球速を入力', null, null, false, '球速を測ったら最高球速を記録する'],
  [SAT, 'メディシンボール投げ', '月1回', null, null, false, '月1回測って記録する'],
  // 月曜・金曜(家で)
  [MON, 'タオルのシャドーピッチング', '5分', null, null, false, '家で。チェックだけ'],
  [FRI, 'タオルのシャドーピッチング', '5分', null, null, false, '家で。チェックだけ'],
];

function toMenuItems(phaseId, rows) {
  const orderByDay = {};
  return rows.map(([weekday, name, reps, sets, weight, perSide, aim, note], i) => {
    orderByDay[weekday] = (orderByDay[weekday] ?? 0) + 1;
    const item = { id: i + 1, phaseId, weekday, order: orderByDay[weekday], name, reps, aim, perSide };
    if (sets != null) item.sets = sets;
    if (note) item.note = note;
    if (weight) {
      for (const [k, v] of Object.entries(weight)) if (v != null) item[k] = v;
    }
    return item;
  });
}

export const SEED_MENU_ITEMS = toMenuItems('p1', PHASE1_ROWS);

/** 初期データ { ストア名: [...] } */
export function buildSeed(now = new Date()) {
  return {
    goals: [{ ...SEED_GOAL, pauses: SEED_GOAL.pauses.map((p) => ({ ...p })) }],
    milestones: generateMilestones(SEED_GOAL, ME),
    bands: DEFAULT_BANDS.map((b) => ({ ...b })),
    speeds: [],
    bodies: [],
    medballs: [],
    phases: SEED_PHASES.map((p) => ({ ...p })),
    menuItems: SEED_MENU_ITEMS.map((m) => ({ ...m })),
    checks: [],
    diagnoses: [],
    meta: [
      { key: 'schemaVersion', value: SCHEMA_VERSION },
      { key: 'lastExportAt', value: null },
      { key: 'seededAt', value: now.toISOString() },
    ],
  };
}
