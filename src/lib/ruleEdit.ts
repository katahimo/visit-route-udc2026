// 条件の重みの画面（pages/RulesPage）の条件・乱数の種の編集の純粋関数。データを書き換えるのは store の update(fn) を通した画面だけ。
// ここは新しい DemoData を返す（重みの下書きは lib/weightDraft、プリセットは lib/presets）
import type { DemoData } from '../contracts/data';
import {
  BUILTIN_RULE_TYPES,
  beforeEndOf,
  HARDABLE,
  HOME_NEAR_BEFORE_END_MAX,
  HOME_NEAR_WEIGHT_DEFAULT,
  type Rule,
  type RuleType,
  SAME_CLIENT_WEIGHT_DEFAULT,
} from '../contracts/rules';
import { HOME_NEAR_OLD_LABEL } from './common';

/** 型ごとの既定（design.md §5 の表）。足したときの初期値 */
export const RULE_DEFAULTS: Record<RuleType, { weight: number; hard: boolean }> = {
  clientRequirement: { weight: 3, hard: true },
  clientPreference: { weight: 3, hard: false },
  staffRequirement: { weight: 3, hard: true },
  staffPreference: { weight: 2, hard: false },
  compatibility: { weight: 3, hard: false },
  continuity: { weight: 2, hard: false },
  balance: { weight: 3, hard: false },
  wait: { weight: 3, hard: false },
  sameClient: { weight: SAME_CLIENT_WEIGHT_DEFAULT, hard: false },
  homeNear: { weight: HOME_NEAR_WEIGHT_DEFAULT, hard: false },
};

/** 条件の名前の上限 */
export const RULE_NAME_MAX = 40;

/** 条件の名前を変える */
export function renameRule(d: DemoData, id: string, label: string): DemoData {
  return { ...d, rules: d.rules.map((r) => (r.id === id ? { ...r, label } : r)) };
}
/**
 * 前の名前のままの条件を今の名前にする（帰りの前は自宅に近い人。ADR-0126）：名前が前の既定の名前（HOME_NEAR_OLD_LABEL）の
 * homeNear だけ newLabel にする（利用者が付けた名前は変えない）。変えなければ同じものを返す
 */
export function withCurrentLabel(r: Rule, newLabel: string): Rule {
  return r.type === 'homeNear' && r.label === HOME_NEAR_OLD_LABEL ? { ...r, label: newLabel } : r;
}

/** 打った「勤務の終わりの何分前から」を数にする（0〜上限の整数でなければ null。ADR-0126） */
export function parseBeforeEnd(text: string): number | null {
  const t = text.trim().replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n <= HOME_NEAR_BEFORE_END_MAX ? n : null;
}

/** 条件の「勤務の終わりの何分前から」を書く（帰りの前は自宅に近い人だけ。同じなら元のまま。ADR-0126） */
export function setBeforeEnd(d: DemoData, id: string, minutes: number): DemoData {
  const r = d.rules.find((x) => x.id === id);
  if (!r || r.type !== 'homeNear' || beforeEndOf(r) === minutes) return d;
  return { ...d, rules: d.rules.map((x) => (x.id === id ? { ...x, beforeEndMin: minutes } : x)) };
}

/** 消せる条件か（組み込みの条件（続く訪問）は消さない。切るのは重み0。ADR-0121） */
export const isRemovableRule = (r: Pick<Rule, 'type'>): boolean => !BUILTIN_RULE_TYPES.has(r.type);
/** 足せる条件の型（組み込みの条件はいつも1つあるので足さない。ADR-0121） */
export const addableTypes = (types: readonly RuleType[]): RuleType[] => types.filter((t) => !BUILTIN_RULE_TYPES.has(t));
/** 条件を消す（組み込みの条件は消さない） */
export function removeRule(d: DemoData, id: string): DemoData {
  return { ...d, rules: d.rules.filter((x) => x.id !== id || !isRemovableRule(x)) };
}
/** 保存済みの条件で必須か（消すときの断りに使う。PRD D271） */
export function isSavedHard(savedRules: readonly Rule[], r: Rule): boolean {
  return HARDABLE.has(r.type) && savedRules.find((x) => x.id === r.id)?.hard === true;
}
/**
 * 打った条件の名前から保存する名前を決める（PRD D271）：前後の空白を落として上限まで。空なら型の名前（fallback）に戻す
 * （契約は1文字以上。空のまま保存されると、次に開いたときデータ全体が読めずに初期状態へ戻ってしまう）
 */
export function ruleNameOf(draft: string, fallback: string): string {
  const t = draft.trim();
  return t ? t.slice(0, RULE_NAME_MAX) : fallback;
}
/** 表の行の印：重み0で必須でない行は半透明（無効）、下書きのある行は注意の色（PRD D286） */
export function ruleRowClass(r: { weight: number }, hard: boolean, draft: boolean): string | undefined {
  const cls = [r.weight === 0 && !hard ? 'is-dim' : '', draft ? 'is-draft' : ''].filter(Boolean);
  return cls.join(' ') || undefined;
}

/** 打った乱数の種を数にする（整数で、安全に表せる大きさでなければ null） */
export function parseSeed(text: string): number | null {
  if (!/^-?\d+$/.test(text.trim()) || !Number.isSafeInteger(Number(text))) return null;
  return Number(text);
}
/** 乱数の種を書く（同じなら元のまま） */
export function setSeed(d: DemoData, n: number): DemoData {
  return d.seed === n ? d : { ...d, seed: n };
}
