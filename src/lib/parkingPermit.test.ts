import { describe, expect, it } from 'vitest';
import type { DemoData } from '../contracts/data';
import type { TransitTable } from '../contracts/documents';
import { createDemoData } from '../seed';
import { encodeMarks } from '../transit/marks';
import { parkingPermitPlan, permitPeriodText, policeStationOf, weekdaysText } from './parkingPermit';

describe('policeStationOf（PRD D456）', () => {
  it('京都市の区は「〈区〉警察署」（左京区は左京警察署）', () => {
    expect(policeStationOf('京都市中京区寺町通御池上る（京都市役所）')).toEqual({ station: '中京警察署', known: true });
    expect(policeStationOf('京都府京都市左京区下鴨半木町')).toEqual({ station: '左京警察署', known: true });
    expect(policeStationOf('京都市伏見区深草')).toEqual({ station: '伏見警察署', known: true });
  });
  it('京都市の外は決めない（市区町村を出す）', () => {
    expect(policeStationOf('宇治市宇治琵琶')).toEqual({ station: '宇治市を管轄する警察署', known: false });
    expect(policeStationOf('')).toEqual({ station: '住所から市区町村が分からない', known: false });
  });
});

describe('日付と曜日の文', () => {
  it('和暦・期間・曜日', () => {
    expect(permitPeriodText('2019-04-30', '2019-05-01', '12:00', '12:00')).toBe(
      '2019年4月30日から令和元年5月1日まで（午後0時から午後0時まで）',
    );
    expect(permitPeriodText('2026-12-01', '2026-12-31', '09:00', '13:30')).toBe(
      '令和8年12月1日から令和8年12月31日まで（午前9時から午後1時30分まで）',
    );
    expect(weekdaysText([0, 1, 3])).toBe('月・水・日');
  });
});

/** 単発の訪問だけのデータ：s1 は車、s2 は公共交通（公共交通で行けないときは車）、s3 は自転車 */
function smallData(transit?: TransitTable): DemoData {
  const base = createDemoData('2026-11-16');
  const [c1, c2] = base.clients;
  const clients = [
    { ...c1!, active: true, place: { ...c1!.place, address: '京都市中京区A町', lat: 35.01, lng: 135.76 } },
    { ...c2!, active: true, place: { ...c2!.place, address: '京都市東山区B町', lat: 35.0, lng: 135.78 } },
  ];
  const home = { address: '京都市北区C町', lat: 35.04, lng: 135.75 };
  const staff = [
    { ...base.staff[0]!, id: 's1', name: 'あ 車', active: true, travelMode: 'DRIVE' as const, home },
    {
      ...base.staff[1]!,
      id: 's2',
      name: 'い バス',
      active: true,
      travelMode: 'TRANSIT' as const,
      transitFallback: 'DRIVE' as const,
      home,
    },
    { ...base.staff[2]!, id: 's3', name: 'う 自転車', active: true, travelMode: 'BICYCLE' as const, home },
  ];
  const v = (id: string, date: string, clientId: string, staffId: string, start: string) => ({
    id,
    date,
    clientId,
    windowKind: 'fixed' as const,
    earliestStart: start,
    latestStart: start,
    durationMinutes: 60,
    staffId,
    start,
    pinned: false,
    cancelled: false,
    note: '',
    typeId: null,
    pattern: null,
    cancelKind: null,
  });
  return {
    ...base,
    clients,
    staff,
    patterns: [],
    clientLeaves: [],
    transit,
    visits: [
      v('v1', '2026-12-01', clients[0]!.id, 's1', '09:00'),
      v('v2', '2026-12-03', clients[0]!.id, 's1', '13:00'),
      v('v3', '2026-12-01', clients[1]!.id, 's1', '11:00'),
      v('v4', '2026-12-01', clients[0]!.id, 's2', '10:00'),
      v('v5', '2026-12-01', clients[1]!.id, 's2', '14:00'),
      v('v6', '2026-12-02', clients[1]!.id, 's3', '10:00'),
      { ...v('v7', '2026-12-02', clients[1]!.id, 's1', '15:00'), cancelled: true },
    ],
  };
}

/** 自宅・A・B の表：自宅 → B と A → B は公共交通で行けない */
function table(): TransitTable {
  return {
    at: 0,
    date: '2026-11-18',
    from: '09:00',
    to: '17:00',
    feeds: [],
    points: [
      { lat: 35.04, lng: 135.75 },
      { lat: 35.01, lng: 135.76 },
      { lat: 35.0, lng: 135.78 },
    ],
    near: [[1], [0], []],
    seconds: [[900], [900], []],
    unreachable: [encodeMarks([2], 3), encodeMarks([2], 3), encodeMarks([0, 1], 3)],
  };
}

describe('parkingPermitPlan（PRD D456）', () => {
  it('車の人の訪問を、警察署 → 訪問先にまとめる（取り消しは除く・自転車の人は出ない）', () => {
    const plan = parkingPermitPlan(smallData(), '2026-12-01', '2026-12-31');
    expect(plan.staff.map((s) => s.staffId)).toEqual(['s1']);
    const s1 = plan.staff[0]!;
    expect(s1.via).toBe('drive');
    expect(s1.stations.map((g) => g.station)).toEqual(['中京警察署', '東山警察署']);
    const a = s1.stations[0]!.places[0]!;
    expect(a).toMatchObject({ address: '京都市中京区A町', weekdays: [2, 4], from: '09:00', to: '14:00', visits: 2 });
    expect(s1.from).toBe('09:00');
    expect(s1.to).toBe('14:00');
  });
  it('公共交通で行けないときに車の人は、来る区間が公共交通で行けない訪問だけ（表が無ければ数えず、そのことを知らせる）', () => {
    const none = parkingPermitPlan(smallData(), '2026-12-01', '2026-12-31');
    expect(none.fallbackWithoutTable).toBe(true);
    const plan = parkingPermitPlan(smallData(table()), '2026-12-01', '2026-12-31');
    expect(plan.fallbackWithoutTable).toBe(false);
    const s2 = plan.staff.find((s) => s.staffId === 's2')!;
    expect(s2.via).toBe('fallback');
    // 自宅 → A（10:00）は公共交通で行ける、A → B（14:00）は公共交通で行けない
    expect(s2.stations.map((g) => g.station)).toEqual(['東山警察署']);
    expect(s2.stations[0]!.places.map((p) => p.address)).toEqual(['京都市東山区B町']);
  });
  it('期間の外の訪問は入れない', () => {
    const plan = parkingPermitPlan(smallData(), '2026-12-02', '2026-12-02');
    expect(plan.staff).toEqual([]);
  });
  it('京都市のデモデータで、車の人の一覧が京都市の警察署ごとに出る', () => {
    const data = createDemoData('2026-11-16');
    const plan = parkingPermitPlan(data, '2026-12-01', '2026-12-31');
    expect(plan.staff.length).toBeGreaterThan(0);
    for (const s of plan.staff) for (const g of s.stations) expect(g.known).toBe(true);
  });
});
