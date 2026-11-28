// 定期パターン・訪問の種類の表示の文（ADR-0012。画面の純粋関数）
import type { Pattern, VisitType } from '../contracts/documents';
import { addDays } from '../domain/time';
import { timesOn } from '../patterns';
import { WEEKDAY_LABELS } from './common';
import { mdText } from './dateText';

/** 間隔の呼び方（1〜4週ごと） */
export const EVERY_WEEKS_LABELS: Record<number, string> = { 1: '毎週', 2: '隔週', 3: '3週ごと', 4: '4週ごと' };

/** 曜日の並び（例：「月・木」）。日曜はじまりの順 */
function weekdaysText(weekdays: readonly number[]): string {
  return [...new Set(weekdays)]
    .sort((a, b) => a - b)
    .map((w) => WEEKDAY_LABELS[w] ?? '?')
    .join('・');
}

/** 時刻の文（ちょうど＝「10:00」、幅＝「10:00〜11:00の間」） */
export function startText(x: Pick<Pattern, 'windowKind' | 'earliestStart' | 'latestStart'>): string {
  return x.windowKind === 'fixed' ? x.earliestStart : `${x.earliestStart}〜${x.latestStart}の間`;
}

/** 毎月の第N週の文（[3, 4] → 「第3・第4」。ADR-0013） */
function monthWeeksLabel(weeks: readonly number[]): string {
  return [...new Set(weeks)]
    .sort((a, b) => a - b)
    .map((n) => `第${n}`)
    .join('・');
}

/** 繰り返し方の文（毎週は空、「隔週」「毎月 第3・第4」） */
export function repeatText(p: Pick<Pattern, 'everyWeeks' | 'repeat' | 'monthWeeks'>): string {
  if (p.repeat === 'monthly') return `毎月 ${monthWeeksLabel(p.monthWeeks)}`;
  return p.everyWeeks === 1 ? '' : (EVERY_WEEKS_LABELS[p.everyWeeks] ?? `${p.everyWeeks}週ごと`);
}

/**
 * パターンの短い文（例：「月・木 10:00」、隔週なら「隔週 月 10:00」、毎月なら「毎月 第3・第4 木 10:00」）。
 * 曜日ごとの時刻があれば曜日ごとに時刻を並べる（「月 9:30・木 15:00」。ADR-0013）
 */
export function patternWhenText(
  p: Pick<
    Pattern,
    'weekdays' | 'everyWeeks' | 'repeat' | 'monthWeeks' | 'dayTimes' | 'windowKind' | 'earliestStart' | 'latestStart'
  >,
): string {
  const head = repeatText(p);
  const pre = head ? `${head} ` : '';
  if (p.dayTimes.length === 0) return `${pre}${weekdaysText(p.weekdays)} ${startText(p)}`;
  const days = [...new Set(p.weekdays)].sort((a, b) => a - b);
  return `${pre}${days
    .map((w) => `${WEEKDAY_LABELS[w] ?? '?'} ${startText({ windowKind: p.windowKind, ...timesOn(p, w) })}`)
    .join('・')}`;
}

/** 期間の文（「11/1から」「11/1〜12/31」） */
export function periodText(p: Pick<Pattern, 'from' | 'to'>): string {
  const y = (d: string) => (d.slice(0, 4) === p.from.slice(0, 4) ? mdText(d) : `${d.slice(0, 4)}/${mdText(d)}`);
  return p.to ? `${p.from.slice(0, 4)}/${mdText(p.from)}〜${y(p.to)}` : `${p.from.slice(0, 4)}/${mdText(p.from)}から`;
}

/** 種類の名前（いない種類・種類なしは null） */
export function typeOf(types: readonly VisitType[], typeId: string | null | undefined): VisitType | null {
  return typeId ? (types.find((t) => t.id === typeId) ?? null) : null;
}

/** 標準の開始の文（「標準の開始：月 10:00・水 11:00」。無ければ空。ADR-0062） */
export const usualStartsLabel = (p: Pick<Pattern, 'usualStarts'>): string => {
  const us = [...(p.usualStarts ?? [])].sort((a, b) => a.weekday - b.weekday);
  return us.length === 0 ? '' : `標準の開始：${us.map((u) => `${WEEKDAY_LABELS[u.weekday]} ${u.start}`).join('・')}`;
};

/** 終わった繰り返し（最後の日が今日より前）。消した・終わらせた繰り返しは今日より前の回のために残る（removePattern・ADR-0053） */
const patternEnded = (p: Pick<Pattern, 'to'>, today: string): boolean => p.to !== null && p.to < today;

/** 一覧の並び：今日からも続く繰り返し（直す・終わらせるを出す）と、終わった繰り返し（畳んで読むだけ）に分ける。順は渡した順 */
export function splitEndedPatterns<P extends Pick<Pattern, 'to'>>(
  patterns: readonly P[],
  today: string,
): { current: P[]; ended: P[] } {
  const current: P[] = [];
  const ended: P[] = [];
  for (const p of patterns) (patternEnded(p, today) ? ended : current).push(p);
  return { current, ended };
}

/**
 * 今の繰り返しの一覧の行に添える札（PRD D465。ADR-0122）：まだ始まっていない繰り返しは「11/23から」、
 * 終わりの決まった繰り返しは「11/22まで」。終わりの翌日に始まる同じ〈利用者さん〉の繰り返し（「いつから」で直して分けた後ろ）が
 * あれば「11/23から変わります」。始まっていて終わりの無い繰り返し・終わった繰り返しは null（札なし）
 */
export function patternPhaseText(
  p: Pick<Pattern, 'id' | 'clientId' | 'from' | 'to'>,
  all: readonly Pick<Pattern, 'id' | 'clientId' | 'from'>[],
  today: string,
): string | null {
  if (p.from > today) return `${mdText(p.from)}から`;
  if (p.to === null || p.to < today) return null;
  const next = addDays(p.to, 1);
  const changes = all.some((x) => x.id !== p.id && x.clientId === p.clientId && x.from === next);
  return changes ? `${mdText(p.to)}まで（${mdText(next)}から変わります）` : `${mdText(p.to)}まで`;
}
