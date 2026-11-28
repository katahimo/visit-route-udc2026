// デモの初期データ（京都市）は、最初の2問のあとの自動の組み（今日〜翌月末の担当なし）で担当なしを残さない（重い計算なので autoArrange.test.ts と分ける）
import { describe, expect, it } from 'vitest';
import { addDays } from '../domain/time';
import { visitsOn } from '../patterns';
import { createDemoData } from '../seed';
import { solve } from '../solver';
import { autoDayPlan, autoSolveOptions } from './autoArrange';

/** today から days 日の、担当なしの訪問を自動の組みと同じ問題で解いて、残った訪問の ID */
function leftOver(today: string, days: number): string[] {
  const d = createDemoData(today);
  const left: string[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const ids = visitsOn(d, date)
      .filter((v) => !v.cancelled && v.staffId === null)
      .map((v) => v.id);
    const plan = autoDayPlan(d, date, ids);
    if (!plan) continue;
    const r = solve(plan.problem, autoSolveOptions(d, plan));
    left.push(...r.unassigned.filter((id) => plan.targetIds.includes(id)));
  }
  return left;
}

describe('デモの初期データの自動の組み', () => {
  // 日曜 16:00 の東山 やすら（女性が必須）は、日曜に働く女性のうち植物園 すみれ（勤務 17:30 まで）だけが入れる
  it.each(['2026-11-28', '2026-12-15', '2027-01-06'])('%s から9週、担当なしが残らない', (today) => {
    expect(leftOver(today, 63)).toEqual([]);
  });
});
