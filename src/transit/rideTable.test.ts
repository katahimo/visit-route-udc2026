// 実際の便の表の作り方（PRD D503。ADR-0133）：期限ごとのいちばん遅い行き方・乗換・運行日の種類
import { describe, expect, it } from 'vitest';
import { buildRideTable } from '../../scripts/lib/rideTable';
import { gtfsFeed, north, type TestTrip } from './gtfs.testkit';
import { decodeRides, type RideTrip, rideArrival } from './rides';

const O = { lat: 35, lng: 135.7 };
/** 出発地 O、10km 北の行き先 D。停留所 A・D1 は歩いて 0m、途中の M で乗り換えられる */
const MID = north(O, 5000);
const DEST = north(O, 10_000);
const STOPS = [
  { id: 'A', at: O },
  { id: 'M', at: MID },
  { id: 'D', at: DEST },
];
const ridesOf = (trips: TestTrip[], kind = 0): RideTrip[] => {
  const table = buildRideTable(gtfsFeed(STOPS, trips), {
    feeds: [{ feedId: 'F', feedVersion: '1' }],
    points: [O, DEST],
    wanted: (from) => from === 0,
    services: [new Set(['WK']), new Set(['SA'])],
    days: { '2026-10-12': 0 },
    routeName: () => '系統',
    from: 9 * 60,
    to: 10 * 60,
    step: 30,
  });
  expect(table.rides[kind]![1 * 2 + 0]).toBe('');
  return decodeRides(table, table.rides[kind]![0 * 2 + 1]!);
};
const wk = (...stops: [string, string][]): TestTrip => ({ service: 'WK', stops });

describe('buildRideTable', () => {
  it('着く期限ごとに、間に合う便のうちいちばん遅く出るものを、出る時刻の順に1回ずつ残す', () => {
    const r = ridesOf([
      wk(['A', '08:00'], ['D', '08:20']),
      wk(['A', '08:30'], ['D', '08:50']),
      wk(['A', '09:20'], ['D', '09:40']),
    ]);
    // 期限 9:00・9:30 は 8:30 発、10:00 は 9:20 発。停留所には2分前に着いておく
    expect(r.map((t) => [t.leave, t.legs[0]!.dep, rideArrival(t)])).toEqual([
      [508, 510, 530],
      [558, 560, 580],
    ]);
  });
  it('乗換は、乗る2分前までに着ける便だけをつなぐ', () => {
    const first = wk(['A', '08:00'], ['M', '08:10']);
    expect(ridesOf([first, wk(['M', '08:12'], ['D', '08:30'])])[0]?.legs.map((l) => [l.dep, l.arr])).toEqual([
      [480, 490],
      [492, 510],
    ]);
    expect(ridesOf([first, wk(['M', '08:11'], ['D', '08:30'])])).toEqual([]);
  });
  it('数分しか違わなければ直通を選ぶ', () => {
    const r = ridesOf([
      wk(['A', '08:00'], ['D', '08:40']),
      wk(['A', '08:03'], ['M', '08:13']),
      wk(['M', '08:20'], ['D', '08:40']),
    ]);
    expect(r.map((t) => [t.leave, t.legs.length])).toEqual([[478, 1]]);
  });
  it('運行日の種類ごとに、その日に走る便だけを使う', () => {
    expect(ridesOf([wk(['A', '08:00'], ['D', '08:20'])], 1)).toEqual([]);
  });
});
