// 業種ごとのデモ（最初の2問の問2。ADR-0130）：定期の初期データ（京都市の架空の事業所）を、家事代行・訪問看護の事業所に見えるように
// 事業所名・業種・呼び名・訪問の種類の名前と条件だけ差し替える。人・繰り返し・担当は同じ（データは書き換えない）
import type { DemoData } from '../contracts/data';
import type { VisitType } from '../contracts/documents';
import { DEFAULT_TERMS } from '../domain/terms';
import { VISIT_TYPE_ID } from './patterns';

/** 家事代行の訪問の種類（ID は定期の初期データの種類と同じ。担当に資格は要らない） */
export const HOUSEKEEPING_VISIT_TYPES: readonly VisitType[] = [
  { id: VISIT_TYPE_ID.care, name: '掃除・買い物', color: 0, durationMinutes: 60, requirements: [], note: '' },
  { id: VISIT_TYPE_ID.rehab, name: '料理（作り置き）', color: 3, durationMinutes: 40, requirements: [], note: '' },
];

/** 家事代行のデモの事業所名 */
export const HOUSEKEEPING_DEMO_NAME = '鴨川家事サービス（架空）';
/** 訪問看護のデモの事業所名 */
export const NURSING_DEMO_NAME = '鴨川訪問看護ステーション（架空）';

/** 定期の初期データ → 家事代行のデモ（お客様／スタッフ。種類は 掃除・買い物 と 料理） */
export function asHousekeepingDemo(data: DemoData): DemoData {
  return {
    ...data,
    org: {
      ...data.org,
      name: HOUSEKEEPING_DEMO_NAME,
      industry: 'housekeeping',
      terms: { ...DEFAULT_TERMS.housekeeping },
    },
    visitTypes: HOUSEKEEPING_VISIT_TYPES.map((t) => ({ ...t, requirements: [] })),
  };
}

/** 定期の初期データ → 訪問看護のデモ（種類の「介護」を「看護・介護」と呼ぶ。条件は同じ） */
export function asNursingDemo(data: DemoData): DemoData {
  return {
    ...data,
    org: { ...data.org, name: NURSING_DEMO_NAME, industry: 'nursing' },
    visitTypes: data.visitTypes.map((t) => (t.id === VISIT_TYPE_ID.care ? { ...t, name: '看護・介護' } : t)),
  };
}
