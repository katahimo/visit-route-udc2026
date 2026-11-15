// 時刻表の所要（乗継・待ち・歩き・24時超え・運行日の追加と除外）と、近い順 K 件の表
import { describe, expect, it } from 'vitest';
import { TRANSIT_NEAR_K } from '../contracts/documents';
import { distanceMeters } from '../domain/geo';
import { parseGtfs } from './gtfs';
import { gtfsFeed, gtfsFiles, north, type TestTrip } from './gtfs.testkit';
import { walkSeconds } from './network';
import { buildTransitTable, feedNearPoints, transitSeconds } from './table';

const WED = '2026-11-18';
const A = { lat: 35, lng: 135 };
const B = north(A, 11_000);
const C = north(A, 22_000);
const STOPS = [
  { id: 'a', at: A },
  { id: 'b', at: B },
  { id: 'c', at: C },
];
const walk = (p: typeof A, q: typeof A) => walkSeconds(distanceMeters(p, q), 1.3);
/** 毎時 hh:mm に a → b（20分） */
const ab = (hours: number[], mm = '00'): TestTrip[] =>
  hours.map((h) => ({
    service: 'WK',
    stops: [
      ['a', `${h}:${mm}`],
      ['b', `${h}:${Number(mm) + 20}`],
    ],
  }));

describe('transitSeconds', () => {
  it('待ちを含めた平均：9:00・9:10・9:20 に出ると、9:00 と 9:30 の便で 20・40・30 分 → 平均 30 分', () => {
    const f = gtfsFeed(STOPS, [...ab([9]), ...ab([9], '30')]);
    const m = transitSeconds([A, B], [f], { date: WED, from: '09:00', to: '09:20' });
    expect(m[0]![1]).toBeCloseTo(30 * 60, 6);
    // 逆向きの便は無い → 歩き
    expect(m[1]![0]).toBeCloseTo(walk(A, B), 6);
    expect(m[0]![0]).toBe(0);
  });

  it('地点から停留所まで歩く（1km まで）。1km を超える地点は乗れない', () => {
    const f = gtfsFeed(STOPS, ab([9]));
    const near = north(A, -500);
    const far = north(A, -1100);
    const m = transitSeconds([near, far, B], [f], { date: WED, from: '08:50', to: '08:50' });
    // 8:50 に出て 500m（約 8.7分）歩き、9:00 の便で 9:20 着 → 30 分
    expect(m[0]![2]).toBeCloseTo(30 * 60, 6);
    expect(m[1]![2]).toBeCloseTo(walk(far, B), 6);
  });

  it('乗継：b で 9:25 の便に乗り換えて c に 9:45（同じ停留所・300m 以内の別の停留所）。300m を超えると乗り継げない', () => {
    const toC = (stop: string): TestTrip => ({
      service: 'WK',
      stops: [
        [stop, '9:25'],
        ['c', '9:45'],
      ],
    });
    const same = gtfsFeed(STOPS, [...ab([9]), toC('b')]);
    expect(transitSeconds([A, C], [same], { date: WED, from: '09:00', to: '09:00' })[0]![1]).toBeCloseTo(45 * 60, 6);
    const b2 = (m: number) => [...STOPS, { id: 'b2', at: north(B, m) }];
    const walkable = gtfsFeed(b2(200), [...ab([9]), toC('b2')]);
    expect(transitSeconds([A, C], [walkable], { date: WED, from: '09:00', to: '09:00' })[0]![1]).toBeCloseTo(
      45 * 60,
      6,
    );
    const tooFar = gtfsFeed(b2(400), [...ab([9]), toC('b2')]);
    expect(transitSeconds([A, C], [tooFar], { date: WED, from: '09:00', to: '09:00' })[0]![1]).toBeCloseTo(
      walk(A, C),
      6,
    );
  });

  it('別のフィードの便にも乗り継ぐ（同じ停留所 ID でもフィードごとに別のもの）', () => {
    const f1 = gtfsFeed(STOPS, ab([9]));
    // 2つ目のフィードの「a」は c の位置にある
    const f2 = gtfsFeed(
      [
        { id: 'b', at: B },
        { id: 'a', at: C },
      ],
      [
        {
          service: 'WK',
          stops: [
            ['b', '9:30'],
            ['a', '9:50'],
          ],
        },
      ],
    );
    const m = transitSeconds([A, C], [f1, f2], { date: WED, from: '09:00', to: '09:00' });
    expect(m[0]![1]).toBeCloseTo(50 * 60, 6);
  });

  it('歩くほうが早ければ歩き（便を待つより早い出発だけ歩きにして平均する）', () => {
    const P = north(A, 800);
    const f = gtfsFeed(
      [...STOPS, { id: 'p', at: P }],
      [
        {
          service: 'WK',
          stops: [
            ['a', '9:30'],
            ['p', '9:32'],
          ],
        },
      ],
    );
    const w = walk(A, P);
    const m = transitSeconds([A, P], [f], { date: WED, from: '09:00', to: '09:30' });
    // 歩くと約 13.9 分。9:20 に出ると 9:30 の便で 12 分、9:30 に出ると 2 分、9:00・9:10 は歩き
    expect(m[0]![1]).toBeCloseTo((2 * w + 12 * 60 + 120) / 4, 6);
  });

  it('24時を超える便：23:50 に出て 23:55 の便で 24:20 着 → 30 分', () => {
    const f = gtfsFeed(STOPS, [
      {
        service: 'WK',
        stops: [
          ['a', '23:55'],
          ['b', '24:20'],
        ],
      },
    ]);
    expect(transitSeconds([A, B], [f], { date: WED, from: '23:50', to: '23:50' })[0]![1]).toBeCloseTo(30 * 60, 6);
  });

  it('calendar_dates：除外した日は走らない・追加した日は走る', () => {
    const trips: TestTrip[] = [
      {
        service: 'WK',
        stops: [
          ['a', '9:00'],
          ['b', '9:20'],
        ],
      },
      {
        service: 'EX',
        stops: [
          ['a', '9:00'],
          ['b', '9:40'],
        ],
      },
    ];
    const cal = ['WK,1,1,1,1,1,0,0,20260101,20271231'];
    const w = { date: WED, from: '09:00', to: '09:00' };
    expect(transitSeconds([A, B], [gtfsFeed(STOPS, trips, cal)], w)[0]![1]).toBeCloseTo(20 * 60, 6);
    const removed = gtfsFeed(STOPS, trips, cal, ['WK,20261118,2']);
    expect(transitSeconds([A, B], [removed], w)[0]![1]).toBeCloseTo(walk(A, B), 6);
    const added = gtfsFeed(STOPS, trips, cal, ['WK,20261118,2', 'EX,20261118,1']);
    expect(transitSeconds([A, B], [added], w)[0]![1]).toBeCloseTo(40 * 60, 6);
  });

  it('降りられない停留所（drop_off_type=1）では降りず、先の停留所まで乗る。待ちは乗る停留所で数える', () => {
    const files = gtfsFiles(STOPS, []);
    files['trips.txt'] = 'route_id,service_id,trip_id\nR,WK,T\n';
    files['stop_times.txt'] =
      'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type\n' +
      'T,09:00:00,09:00:00,a,1,0,1\nT,09:20:00,09:20:00,b,2,0,1\nT,09:40:00,09:40:00,c,3,1,0\n';
    const f = parseGtfs(new Map(Object.entries(files)));
    const m = transitSeconds([A, B, C], [f], { date: WED, from: '09:00', to: '09:00' });
    expect(m[0]![1]).toBeCloseTo(walk(A, B), 6);
    expect(m[0]![2]).toBeCloseTo(40 * 60, 6);
    expect(m[1]![2]).toBeCloseTo(40 * 60, 6);
  });
});

/** 素朴な答え：出発ごとに前から時刻表を探す（profile 版と同じ決まり：地点から 1km、乗換 300m、自分の停留所の 0 秒） */
function naive(points: (typeof A)[], f: ReturnType<typeof gtfsFeed>, deps: number[]): number[][] {
  const conns = f.trips
    .flatMap((t, ti) => t.times.slice(1).map((b, i) => ({ a: t.times[i]!, b, ti })))
    .sort((x, y) => x.a.dep - y.a.dep);
  const stops = f.stops.map((s) => ({ lat: s.lat, lng: s.lng }));
  const ws = (p: typeof A, q: typeof A, max: number) => (distanceMeters(p, q) <= max ? walk(p, q) : Infinity);
  return points.map((s, si) =>
    points.map((t, ti) => {
      if (si === ti) return 0;
      let sum = 0;
      for (const tau of deps) {
        const boardAt = stops.map((p) => tau + ws(s, p, 1000));
        const inTrip = new Set<number>();
        let best = tau + walk(s, t);
        for (const c of conns) {
          if (!inTrip.has(c.ti) && !(c.a.board && boardAt[c.a.stop]! <= c.a.dep)) continue;
          inTrip.add(c.ti);
          if (!c.b.alight) continue;
          best = Math.min(best, c.b.arr + ws(stops[c.b.stop]!, t, 1000));
          stops.forEach((p, y) => {
            const w = y === c.b.stop ? 0 : ws(stops[c.b.stop]!, p, 300);
            boardAt[y] = Math.min(boardAt[y]!, c.b.arr + w);
          });
        }
        sum += best - tau;
      }
      return sum / deps.length;
    }),
  );
}

describe('素朴な探索と同じ答え', () => {
  it('乱数で作った網（停留所 12・便 40）', () => {
    let seed = 7;
    const rnd = () => {
      seed = (seed * 48271) % 2147483647;
      return seed / 2147483647;
    };
    const stops = Array.from({ length: 12 }, (_, i) => ({
      id: `s${i}`,
      at: { lat: 35 + rnd() * 0.04, lng: 135 + rnd() * 0.04 },
    }));
    const trips: TestTrip[] = Array.from({ length: 40 }, () => {
      let m = 8 * 60 + Math.floor(rnd() * 180);
      const n = 2 + Math.floor(rnd() * 4);
      const used = new Set<number>();
      const seq: [string, string][] = [];
      while (seq.length < n) {
        const k = Math.floor(rnd() * stops.length);
        if (used.has(k)) continue;
        used.add(k);
        seq.push([stops[k]!.id, `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`]);
        m += 1 + Math.floor(rnd() * 8);
      }
      return { service: 'WK', stops: seq };
    });
    const f = gtfsFeed(stops, trips);
    const points = Array.from({ length: 15 }, () => ({ lat: 35 + rnd() * 0.04, lng: 135 + rnd() * 0.04 }));
    const deps = Array.from({ length: 13 }, (_, k) => 9 * 3600 + k * 600);
    const got = transitSeconds(points, [f], { date: WED, from: '09:00', to: '11:00' });
    const want = naive(points, f, deps);
    let better = 0;
    points.forEach((_, i) => {
      points.forEach((_, j) => {
        expect(got[i]![j]).toBeCloseTo(want[i]![j]!, 6);
        if (i !== j && got[i]![j]! < walk(points[i]!, points[j]!) - 1) better++;
      });
    });
    // 便が効く組がある（全部歩きの答えでは確かめにならない）
    expect(better).toBeGreaterThan(5);
  });
});

describe('buildTransitTable・feedNearPoints', () => {
  it('地点ごとに所要の近い順 K 件（自分は除く）と、代表日・時間帯・出典', () => {
    const points = Array.from({ length: TRANSIT_NEAR_K + 10 }, (_, i) => north(A, i * 100));
    const meta = { orgId: 'o', feedId: 'f', orgName: '市', feedName: 'バス', license: 'CC BY 4.0' };
    const t = buildTransitTable(points, [{ data: gtfsFeed(STOPS, []), meta }], { date: WED, at: 5 });
    expect(t).toMatchObject({ at: 5, date: WED, from: '09:00', to: '17:00', feeds: [meta] });
    expect(t.near).toHaveLength(points.length);
    expect(t.near[0]).toHaveLength(TRANSIT_NEAR_K);
    expect(t.near[0]!.slice(0, 3)).toEqual([1, 2, 3]);
    expect(t.near[30]!.slice(0, 2).sort()).toEqual([29, 31]);
    expect(t.seconds[0]![0]).toBe(Math.round(walk(A, points[1]!)));
    expect(t.near.every((ns, i) => !ns.includes(i))).toBe(true);
    expect(t.seconds[0]).toEqual([...t.seconds[0]!].sort((a, b) => a - b));
  });

  it('地点から 1km 以内に停留所のあるフィードだけ使う', () => {
    const f = gtfsFeed(STOPS, []);
    expect(feedNearPoints(f, [north(A, -900)])).toBe(true);
    expect(feedNearPoints(f, [north(A, -1200)])).toBe(false);
    expect(feedNearPoints(f, [])).toBe(false);
  });
});
