// 初期データのいつもの担当（seed/usualAssign の withUsualStaff）：計算と同じ移動（その人の手段の行列・公共交通の所要の表・
// 公共交通で行けない組。ADR-0116）で回れる人だけが持つ。初期データ（京都市営バスの表）には公共交通で行けない組が無いので、その組は表を作って確かめる
import { describe, expect, it } from 'vitest';
import type { TransitTable } from '../contracts/documents';
import { addDays } from '../domain/time';
import { compile, scheduleRoute } from '../matching';
import { encodeMarks } from '../transit/marks';
import { createDemoData, seedPatternStart } from './index';
import { seedPatterns } from './patterns';
import { withUsualStaff } from './usualAssign';

describe('初期データのいつもの担当（withUsualStaff）', () => {
  it.each(['2026-10-12', '2026-11-02', '2027-03-15'])(
    '今日が %s：どの曜日も、いつもの担当の回をその人が開始の順に回れる（可否・時刻の規則・公共交通で行けない組）',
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

  it('初期データ（京都市）は公共交通オープンデータセンターの京都市営バスと、京都市オープンデータの地下鉄の表を持つ。公共交通の人の補助の手段は 自転車2・車1・なし1', () => {
    const d = createDemoData('2026-11-02');
    expect(d.transit?.feeds.map((f) => [f.orgName, f.feedName, f.source])).toEqual([
      ['京都市交通局', '京都市営バス', 'odpt'],
      ['京都市', '京都市営地下鉄時刻表（令和8年3月14日近鉄ダイヤ変更）を加工', 'kyotoCity'],
    ]);
    const fallbacks = d.staff
      .filter((s) => s.travelMode === 'TRANSIT')
      .map((s) => s.transitFallback ?? 'NONE')
      .sort();
    expect(fallbacks).toEqual(['BICYCLE', 'BICYCLE', 'DRIVE', 'NONE']);
  });

  it('公共交通の所要の表で「公共交通で行けない」地点は、補助の手段の無い s3 のいつもの担当にならず、自転車のある s1 が持つ', () => {
    const today = '2026-11-02';
    const d = createDemoData(today);
    // 地点は〈スタッフ〉の自宅と〈利用者さん〉の訪問先（初期データはどれも位置がある）。北白川の c13 とのあいだを、
    // どの地点からも行きも帰りも「公共交通で行けない」にする
    const places = [...d.staff.map((s) => s.home), ...d.clients.map((c) => c.place)];
    const points = places.map(({ lat, lng }) => ({ lat: lat ?? 0, lng: lng ?? 0 }));
    const far = d.staff.length + d.clients.findIndex((c) => c.id === 'c13');
    const n = points.length;
    const transit: TransitTable = {
      at: 0,
      date: today,
      from: '08:00',
      to: '17:00',
      feeds: [],
      points,
      near: points.map(() => []),
      seconds: points.map(() => []),
      unreachable: points.map((_, i) => encodeMarks(i === far ? points.keys() : [far], n)),
    };
    // 繰り返しの担当を決める前の繰り返し（リハビリだけ担当あり）。手作業らしい割当では c13 を s3 が多く、s1 が少し担当した
    const data = { ...d, transit, patterns: seedPatterns(seedPatternStart(today)) };
    const owners = new Map<string, { clientId: string; staffId: string }>([
      ['a', { clientId: 'c13', staffId: 's3' }],
      ['b', { clientId: 'c13', staffId: 's3' }],
      ['c', { clientId: 'c13', staffId: 's3' }],
      ['d', { clientId: 'c13', staffId: 's1' }],
    ]);
    const usual = withUsualStaff(data, today, owners);
    expect(usual.find((p) => p.id === 'c13')?.usualStaffId).toBe('s1');
    // 表が無ければ s3 が持てる（多く担当した人から決める）
    const plain = withUsualStaff({ ...data, transit: undefined }, today, owners);
    expect(plain.find((p) => p.id === 'c13')?.usualStaffId).toBe('s3');
  });
});
