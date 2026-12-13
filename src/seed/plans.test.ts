import { describe, expect, it } from 'vitest';
import { demoDataSchema } from '../contracts/data';
import { addDays } from '../domain/time';
import { dayStatus } from '../lib/month';
import { visitsOn } from '../patterns';
import { createDemoData, seedPatternStart } from './index';
import { createInitialData } from './plans';
import { SEED_PLAN_DAYS, withSeedPlans } from './plans.testkit';

const TODAY = '2026-10-21';
const data = createInitialData(TODAY);
const days = Array.from({ length: SEED_PLAN_DAYS }, (_, i) => addDays(TODAY, i));

describe('createInitialData（PRD D322。ADR-0064）', () => {
  it('今日からの日は AI で組まない（繰り返しの担当のまま。保存した回はその日に担当できない回の担当なしだけ）', () => {
    const fromToday = data.visits.filter((v) => v.date >= TODAY);
    expect(fromToday.length).toBeGreaterThan(0);
    expect(fromToday.every((v) => v.staffId === null && v.start === null && !v.pinned)).toBe(true);
    for (const d of days) {
      const placed = visitsOn(data, d).filter((v) => !v.cancelled);
      expect(placed.some((v) => v.staffId !== null)).toBe(true);
      expect(placed.every((v) => !v.pinned)).toBe(true);
    }
  });

  it('withSeedPlans：今日から7日分の担当・開始を訪問に書き、8日目からは書かない（テストのデータを作る部品）', () => {
    const planned = withSeedPlans(data, TODAY);
    expect(SEED_PLAN_DAYS).toBe(7);
    // 8日目からは初期データの担当なしの回（その日に担当できない回）だけ
    const later = planned.visits.filter((v) => v.date > days.at(-1)!);
    expect(
      [...new Set(planned.visits.map((v) => v.date))].filter((d) => d >= TODAY && d <= days.at(-1)!).sort(),
    ).toEqual(days);
    expect(later).toEqual(data.visits.filter((v) => v.date > days.at(-1)!));
    for (const d of days) {
      const placed = visitsOn(planned, d).filter((v) => !v.cancelled);
      expect(placed.every((v) => v.start !== null || v.staffId === null)).toBe(true);
      // AI が組んだ担当にはピンを付けない
      expect(placed.every((v) => !v.pinned)).toBe(true);
    }
    expect(visitsOn(planned, addDays(TODAY, 7)).every((v) => v.start === null)).toBe(true);
  });

  it('過去の日（前の月の1日から昨日）は担当なしを残さず、担当のある回として保存し伝えた状態にする（月の予定に担当なしを並べない）', () => {
    const past = data.visits.filter((v) => v.date < TODAY);
    expect(past.length).toBeGreaterThan(0);
    expect(past.every((v) => v.staffId !== null && v.start === null && !v.pinned)).toBe(true);
    for (let d = seedPatternStart(TODAY); d < TODAY; d = addDays(d, 1)) {
      const placed = visitsOn(data, d).filter((v) => !v.cancelled);
      expect(placed.filter((v) => v.staffId === null).map((v) => v.id)).toEqual([]);
      if (placed.length > 0) expect(data.snapshots[d]?.visits.length).toBe(placed.length);
    }
  });

  it('同じ日付なら同じデータ（種と反復回数で決まる）', () => {
    expect(createInitialData(TODAY)).toEqual(data);
  });

  it('訪問・伝えた内容のほかは createDemoData と同じ（繰り返しの担当も変えない）', () => {
    const base = createDemoData(TODAY);
    expect({ ...data, visits: [], snapshots: {} }).toEqual(base);
  });

  it('繰り返しは前の月の初めから。過去の日（前の月の1日〜昨日）は伝えた状態で、今日からは伝えていない', () => {
    expect(seedPatternStart(TODAY)).toBe('2026-09-01');
    expect(seedPatternStart('2027-01-05')).toBe('2026-12-01');
    expect(data.patterns.every((p) => p.from === '2026-09-01')).toBe(true);
    const told = Object.keys(data.snapshots).sort();
    expect(told[0]).toBe('2026-09-01');
    expect(told.at(-1)).toBe(addDays(TODAY, -1));
    expect(told.every((d) => d < TODAY)).toBe(true);
    for (const d of ['2026-09-01', '2026-10-01', addDays(TODAY, -1)]) {
      const s = dayStatus(data, d);
      expect(s.count).toBeGreaterThan(0);
      expect(s.state).toBe('told');
    }
  });

  it('契約（demoDataSchema）を通る', () => {
    expect(() => demoDataSchema.parse(data)).not.toThrow();
  });

  it('作った直後は「まだ伝えていない」', () => {
    for (const d of days) expect(dayStatus(data, d).state).toBe('none');
  });

  it('同じデータにもう一度反映しても変わらない（担当・開始が同じなら書かない）', () => {
    const planned = withSeedPlans(data, TODAY);
    expect(withSeedPlans(planned, TODAY).visits).toEqual(planned.visits);
  });
});
