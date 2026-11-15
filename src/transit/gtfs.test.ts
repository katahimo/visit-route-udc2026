// GTFS の読み取りと運行日（calendar・calendar_dates）・代表日の選び方
import { describe, expect, it } from 'vitest';
import { representativeDate, servicesOn } from './calendar';
import { GtfsError, gtfsSeconds, parseGtfs, readGtfsZip } from './gtfs';
import { gtfsFeed, gtfsFiles, makeZip } from './gtfs.testkit';

const A = { lat: 35, lng: 135 };
const B = { lat: 35.01, lng: 135 };
const STOPS = [
  { id: 'a', at: A },
  { id: 'b', at: B },
];

describe('parseGtfs・readGtfsZip', () => {
  it('24時を超える時刻を秒で読む', () => {
    expect(gtfsSeconds('25:10:00')).toBe(25 * 3600 + 600);
    expect(gtfsSeconds('9:05:30')).toBe(9 * 3600 + 330);
    expect(Number.isNaN(gtfsSeconds(''))).toBe(true);
  });

  it('zip から読む：停車は stop_sequence の順、停留所の名前は引用符を外す、feed_info の版', async () => {
    const files = {
      ...gtfsFiles(STOPS, [
        {
          service: 'WK',
          stops: [
            ['a', '23:55'],
            ['b', '24:20'],
          ],
        },
      ]),
      'feed_info.txt': 'feed_publisher_name,feed_lang,feed_version\n"市, 交通",ja,2026年4月改正\n',
    };
    const f = await readGtfsZip(makeZip(files));
    expect(f.stops.map((s) => s.name)).toEqual(['停留所 a', '停留所 b']);
    expect(f.trips).toHaveLength(1);
    expect(f.trips[0]!.times.map((x) => [f.stops[x.stop]!.id, x.dep])).toEqual([
      ['a', 23 * 3600 + 55 * 60],
      ['b', 24 * 3600 + 20 * 60],
    ]);
    expect(f.version).toBe('2026年4月改正');
  });

  it('拡張子が .csv のファイルも読む（.txt があればそちら）', async () => {
    const { 'calendar.txt': cal, ...rest } = gtfsFiles(STOPS, [
      {
        service: 'WK',
        stops: [
          ['a', '9:00'],
          ['b', '9:10'],
        ],
      },
    ]);
    const f = await readGtfsZip(makeZip({ ...rest, 'calendar.csv': cal! }));
    expect(f.calendar.map((c) => c.serviceId)).toEqual(['WK']);
    const both = await readGtfsZip(makeZip({ ...rest, 'calendar.txt': cal!, 'calendar.csv': 'service_id\nX\n' }));
    expect(both.calendar.map((c) => c.serviceId)).toEqual(['WK']);
  });

  it('親の駅（location_type=1）・知らない停留所は除く。乗れない・降りられない停車を読む', () => {
    const f = parseGtfs(
      new Map(
        Object.entries({
          'stops.txt':
            'stop_id,stop_name,stop_lat,stop_lon,location_type\nS,駅,35,135,1\na,a,35,135,0\nb,b,35.01,135,\n',
          'trips.txt': 'route_id,service_id,trip_id\nR,WK,T\n',
          'stop_times.txt':
            'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type\nT,09:00:00,09:00:00,a,1,0,1\nT,09:05:00,09:05:00,x,2,0,0\nT,09:10:00,09:10:00,b,3,1,0\n',
          'calendar_dates.txt': 'service_id,date,exception_type\nWK,20261118,1\n',
        }),
      ),
    );
    expect(f.stops.map((s) => s.id)).toEqual(['a', 'b']);
    expect(f.trips[0]!.times).toEqual([
      { stop: 0, arr: 32400, dep: 32400, board: true, alight: false },
      { stop: 1, arr: 33000, dep: 33000, board: false, alight: true },
    ]);
  });

  it('デマンド型（pickup_type・drop_off_type が 2 電話予約・3 運転手に伝える）の停車は乗れない・降りられない。0・空は乗り降りできる', () => {
    const f = parseGtfs(
      new Map(
        Object.entries({
          'stops.txt': 'stop_id,stop_name,stop_lat,stop_lon\na,a,35,135\nb,b,35.01,135\nc,c,35.02,135\nd,d,35.03,135\n',
          'trips.txt': 'route_id,service_id,trip_id\nR,WK,T\n',
          'stop_times.txt':
            'trip_id,arrival_time,departure_time,stop_id,stop_sequence,pickup_type,drop_off_type\nT,09:00:00,09:00:00,a,1,2,2\nT,09:05:00,09:05:00,b,2,3,3\nT,09:10:00,09:10:00,c,3,,\nT,09:15:00,09:15:00,d,4,0,0\n',
          'calendar_dates.txt': 'service_id,date,exception_type\nWK,20261118,1\n',
        }),
      ),
    );
    expect(f.trips[0]!.times.map((x) => [x.board, x.alight])).toEqual([
      [false, false],
      [false, false],
      [true, true],
      [true, true],
    ]);
  });

  it('要るファイルが無ければ GtfsError', () => {
    const files = gtfsFiles(STOPS, []);
    const without = (name: string) => new Map(Object.entries(files).filter(([n]) => n !== name));
    expect(() => parseGtfs(without('stop_times.txt'))).toThrow(GtfsError);
    const noCal = new Map([...without('calendar.txt')].filter(([n]) => n !== 'calendar_dates.txt'));
    expect(() => parseGtfs(noCal)).toThrow(GtfsError);
  });
});

describe('servicesOn・representativeDate', () => {
  const trip = (service: string) => ({
    service,
    stops: [
      ['a', '09:00'],
      ['b', '09:10'],
    ] as [string, string][],
  });

  it('曜日と期間に、calendar_dates の追加と除外を当てる', () => {
    const f = gtfsFeed(
      STOPS,
      [],
      ['WK,1,1,1,1,1,0,0,20260401,20270331', 'SA,0,0,0,0,0,1,0,20260401,20270331'],
      ['WK,20261118,2', 'SA,20261118,1'],
    );
    expect([...servicesOn(f, '2026-11-17')]).toEqual(['WK']);
    expect([...servicesOn(f, '2026-11-18')]).toEqual(['SA']);
    expect([...servicesOn(f, '2026-11-21')]).toEqual(['SA']);
    expect([...servicesOn(f, '2027-04-01')]).toEqual([]);
  });

  it('今日以降の水曜を選ぶ（土日は選ばない）', () => {
    const f = gtfsFeed(
      STOPS,
      [trip('WK'), trip('ALL')],
      ['WK,1,1,1,1,1,0,0,20260101,20271231', 'ALL,1,1,1,1,1,1,1,20260101,20271231'],
    );
    // 2026-11-15 は日曜 → 2026-11-18（水）
    expect(representativeDate([f], '2026-11-15')).toBe('2026-11-18');
    expect(representativeDate([f], '2026-11-18')).toBe('2026-11-18');
    expect(representativeDate([f], '2026-11-19')).toBe('2026-11-25');
  });

  it('祝日で減便の水曜は避け、便の多い次の水曜にする', () => {
    const f = gtfsFeed(
      STOPS,
      [trip('WK'), trip('ALL')],
      ['WK,1,1,1,1,1,0,0,20260101,20271231', 'ALL,1,1,1,1,1,1,1,20260101,20271231'],
      ['WK,20261118,2'],
    );
    expect(representativeDate([f], '2026-11-15')).toBe('2026-11-25');
  });

  it('始まる前のフィードは始まる日から、終わったフィードは終わる前から探す。走る日が無ければ今日', () => {
    const later = gtfsFeed(STOPS, [trip('WK')], ['WK,1,1,1,1,1,0,0,20270401,20280331']);
    expect(representativeDate([later], '2026-11-15')).toBe('2027-04-07');
    const ended = gtfsFeed(STOPS, [trip('WK')], ['WK,1,1,1,1,1,0,0,20250401,20260331']);
    expect(representativeDate([ended], '2026-11-15') <= '2026-03-31').toBe(true);
    expect(representativeDate([gtfsFeed(STOPS, [])], '2026-11-15')).toBe('2026-11-15');
  });
});
