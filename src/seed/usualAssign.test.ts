// 初期データのいつもの担当（seed/usualAssign の withUsualStaff）：計算と同じ移動（その人の手段の行列・公共交通の所要の表・
// バスで行けない組。ADR-0116）で回れる人だけが持つ
import { describe, expect, it } from 'vitest';
import { addDays } from '../domain/time';
import { compile, scheduleRoute } from '../matching';
import { createDemoData } from './index';

describe('初期データのいつもの担当（withUsualStaff）', () => {
  it.each(['2026-10-12', '2026-11-02', '2027-03-15'])(
    '今日が %s：どの曜日も、いつもの担当の回をその人が開始の順に回れる（可否・時刻の規則・バスで行けない組）',
    (today) => {
      const d = createDemoData(today);
      // 勤務の上書きの無い日（上書きで担当できない回は seed/plans が担当なしにする）
      const ref = { ...d, availability: [] };
      const usual = new Map(d.patterns.map((p) => [p.id, p.usualStaffId]));
      for (let i = 0; i < 7; i++) {
        const date = addDays(today, i);
        const problem = compile(ref, date);
        problem.staff.forEach((s, k) => {
          const seq = problem.visits
            .map((v, j) => ({ v, j }))
            .filter(({ v }) => usual.get(v.id.slice(date.length + 1)) === s.id)
            .sort((a, b) => a.v.earliest - b.v.earliest)
            .map(({ j }) => j);
          for (const j of seq) expect(problem.allowed[j]![k], `${date} ${s.id}`).toBe(true);
          expect(scheduleRoute(problem, k, seq, 'strict'), `${date} ${s.id}`).not.toBeNull();
        });
      }
    },
  );

  it('バスだけの s3 は、バスで行けない城崎・港・日高（c13・c14・c15・c20）のいつもの担当にならない。城崎の c14 は自転車の s2', () => {
    const d = createDemoData('2026-11-02');
    const far = new Set(['c13', 'c14', 'c15', 'c20']);
    expect(d.staff.find((s) => s.id === 's3')).toMatchObject({ travelMode: 'TRANSIT' });
    expect(d.staff.find((s) => s.id === 's3')?.transitFallback).toBeUndefined();
    const ofS3 = d.patterns.filter((p) => p.usualStaffId === 's3').map((p) => p.clientId);
    expect(ofS3.length).toBeGreaterThan(0);
    expect(ofS3.filter((c) => far.has(c))).toEqual([]);
    expect(d.patterns.find((p) => p.id === 'c14')?.usualStaffId).toBe('s2');
  });
});
