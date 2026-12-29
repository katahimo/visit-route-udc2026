// 実際の便での行き方（PRD D503）：便の選び方・1日の組み立て・時間軸と文への入り方
import { describe, expect, it } from 'vitest';
import type { TransitTable } from '../contracts/documents';
import { client, DATE, makeData, staff, visit } from '../matching/fixtures.testkit';
import ridesKyoto from '../seed/ridesKyoto.json';
import { decodeRides, type RideTable } from '../transit/rides';
import { dayMailRows } from './dayMail';
import { MAILTO_LIMIT } from './mailto';
import { chooseRide, dayRides, lateRides, noRideText, rideCounts, rideHops, rideSourceText } from './rides';
import { type LegSpan, withRides } from './timeline';

const HOME = { lat: 35.0, lng: 135.7 };
const A = { lat: 35.05, lng: 135.75 };
/** 歩けば1時間を超える2地点。行きは 8:02発→8:38着 と 9:02発→9:38着、帰りは 11:02発→11:38着 */
const trip = (leave: number, from: number, to: number) => `${leave},5,8,0,${from},20,${to},3`;
const table: RideTable = {
  feeds: [{ feedId: 'F', feedVersion: '1' }],
  points: [HOME, A],
  routes: ['市バス５'],
  stops: ['自宅前', '青葉前'],
  days: { [DATE]: 0 },
  rides: [['', `${trip(482, 0, 1)};${trip(542, 0, 1)}`, trip(662, 1, 0), '']],
};
const transit = {
  at: 0,
  date: DATE,
  from: '09:00',
  to: '18:00',
  feeds: [
    {
      orgId: 'O',
      feedId: 'F',
      orgName: 'テスト交通',
      feedName: 'バス',
      license: 'L',
      licenseUrl: 'https://example.com',
      publishedAt: '2026-10-01',
      feedVersion: '1',
    },
  ],
  points: [HOME, A],
  near: [[1], [0]],
  seconds: [[2400], [2400]],
} as TransitTable;
const data = (over: { transit?: TransitTable } = {}) =>
  makeData({
    staff: [staff('s1', HOME.lat, HOME.lng, { name: '山田 花', travelMode: 'TRANSIT' })],
    clients: [client('a', A.lat, A.lng, { displayName: '青葉' })],
    visits: [visit('v1', 'a', '10:00', '10:00', { windowKind: 'fixed', staffId: 's1', durationMinutes: 60 })],
    transit: over.transit ?? transit,
  });
const trips = decodeRides(table, table.rides[0]![1]!);
const stops = (d: ReturnType<typeof data>) => [{ start: 600, end: 660, clientId: 'a', place: d.clients[0]!.place }];

describe('decodeRides', () => {
  it('徒歩・乗る便・降りたあとの徒歩を、時刻に戻す', () => {
    expect(trips[0]).toEqual({
      leave: 482,
      legs: [{ walk: 5, route: '市バス５', from: '自宅前', to: '青葉前', dep: 490, arr: 510 }],
      egress: 3,
    });
  });
});

describe('chooseRide', () => {
  it('間に合う便のうち、いちばん遅く出られるものを選び、徒歩・待ち・乗車に分ける', () => {
    const r = chooseRide(trips, 90, null, 600)!;
    expect([r.leave, r.arrive, r.late]).toEqual([542, 573, 0]);
    expect(r.parts).toEqual([
      { kind: 'walk', start: 542, end: 547 },
      { kind: 'wait', start: 547, end: 550 },
      { kind: 'ride', start: 550, end: 570 },
      { kind: 'walk', start: 570, end: 573 },
    ]);
  });
  it('間に合う便が無ければ、前の訪問のあとでいちばん早く着く便と、遅れる分', () => {
    const r = chooseRide(trips, 90, 500, 560)!;
    expect([r.leave, r.late]).toEqual([542, 13]);
  });
  it('歩くほうが遅く出られれば歩く。帰りはいちばん早く着くもの', () => {
    expect(chooseRide(trips, 10, null, 600)).toMatchObject({ leave: 590, legs: [], arrive: 600 });
    expect(chooseRide(trips, 90, 480, null)).toMatchObject({ leave: 482, late: 0 });
  });
  it('乗れる便も歩ける距離も無ければ null', () => {
    expect(chooseRide([], 90, 480, 600)).toBeNull();
  });
});

describe('dayRides', () => {
  it('行きと帰りの便を出す', () => {
    const d = data();
    const r = dayRides(table, d, DATE, d.staff[0]!, stops(d));
    expect(r.hops[0]?.leave).toBe(542);
    expect(r.back?.leave).toBe(662);
  });
  it('表に無い日・公共交通でない人・違う版の時刻表では出さない', () => {
    const d = data();
    const none = { hops: [null], back: null };
    expect(dayRides(table, d, '2026-10-13', d.staff[0]!, stops(d))).toEqual(none);
    expect(dayRides(table, d, DATE, { ...d.staff[0]!, travelMode: 'BICYCLE' }, stops(d))).toEqual(none);
    const other = data({ transit: { ...transit, feeds: [{ ...transit.feeds[0]!, feedVersion: '2' }] } });
    expect(dayRides(table, other, DATE, other.staff[0]!, stops(other))).toEqual(none);
    const more = data({ transit: { ...transit, feeds: [...transit.feeds, { ...transit.feeds[0]!, feedId: 'G' }] } });
    expect(dayRides(table, more, DATE, more.staff[0]!, stops(more))).toEqual(none);
    expect(rideSourceText(more.transit)).toBe('バスの時刻表（2026-10-01公開）とバスの時刻表（2026-10-01公開）');
  });
});

describe('rideHops・rideCounts（画面に出す区間）', () => {
  const leg = { walk: 5, route: '市バス５', from: '甲', to: '乙', dep: 545, arr: 565 };
  const ride = (late: number) => ({ leave: 540, arrive: 570, late, legs: [leg], parts: [] });
  const nameOf = (id: string) => `${id}様`;
  it('行き方のある区間だけを訪問の順に並べ、最後に自宅まで。キーは地図の区間と同じ', () => {
    const hops = rideHops(
      's1',
      ['v1', 'v2', 'v3'],
      { hops: [ride(0), null, ride(4)], back: ride(0) },
      nameOf,
      () => 570,
    );
    expect(hops.map((h) => [h.key, h.from, h.to])).toEqual([
      ['v1', '自宅', 'v1様（9:30開始）'],
      ['v3', 'v2様', 'v3様（9:30開始）'],
      ['home:s1', 'v3様', '自宅'],
    ]);
    expect(rideCounts(hops)).toEqual({ boards: 3, late: 1 });
    expect(lateRides(new Map([['s1', hops]])).map((x) => [x.staffId, x.hop.key])).toEqual([['s1', 'v3']]);
  });
  it('開始の時刻が分からない訪問の区間は出さない。帰りが無ければ自宅までを足さない', () => {
    expect(rideHops('s1', ['v1'], { hops: [ride(0)], back: null }, nameOf, () => undefined)).toEqual([]);
  });
});

describe('画面と文', () => {
  it('時間軸の移動の区間を、便の時刻と徒歩・待ち・乗車に置き換える', () => {
    const d = data();
    const legs: LegSpan[] = [
      { kind: 'fromHome', visitId: 'v1', start: 560, end: 600, minutes: 40 },
      { kind: 'toHome', visitId: 'v1', start: 660, end: 700, minutes: 40 },
    ];
    const out = withRides(legs, dayRides(table, d, DATE, d.staff[0]!, stops(d)), ['v1']);
    expect(out.map((l) => [l.start, l.end, l.parts?.length])).toEqual([
      [542, 573, 4],
      [662, 693, 4],
    ]);
  });
  it('日の文に、乗る便の時刻と停留所を入れる。便の表が無ければ平均の目安', () => {
    const text = (rideTable: RideTable | null) =>
      dayMailRows(data(), DATE, {
        notesOn: true,
        mapsOn: true,
        includeKeys: false,
        confirming: false,
        limit: MAILTO_LIMIT,
        rideTable,
      }).rows[0]!.text.full;
    const t = text(table);
    expect(t).toContain('   移動：自宅を9:02に出発 → 9:33着\n     9:10 市バス５ 自宅前 → 9:30 青葉前\n');
    expect(t).toContain('※便の時刻はバスの時刻表（2026-10-01公開）によるもの');
    expect(t).toContain('■帰り\n移動：青葉様を11:02に出発 → 11:33着');
    expect(text(null)).toContain('公共交通で約40分');
  });
});

describe('noRideText', () => {
  const bus = [{ travelMode: 'TRANSIT' as const }];
  it('公共交通で回る人がいて、乗る便が1つも無い日だけ文を返す', () => {
    expect(noRideText({ transit }, bus, false)).toContain('乗る便は出せません');
    expect(noRideText({ transit }, bus, true)).toBeNull();
    expect(noRideText({ transit }, [{ travelMode: 'WALK' }], false)).toBeNull();
  });
  it('時刻表から作った所要が無いデータでは返さない', () => {
    expect(noRideText({}, bus, false)).toBeNull();
  });
});

describe('デモの便の表', () => {
  it('年末年始を含めて、2026年12月〜2027年3月のどの日にも種類がある', () => {
    const { days, rides } = ridesKyoto as RideTable;
    expect(Object.keys(days)).toHaveLength(121);
    for (const d of ['2026-12-29', '2027-01-01', '2027-01-02', '2027-01-03'])
      expect(rides[days[d]!]?.some((x) => x !== '')).toBe(true);
  });
});
