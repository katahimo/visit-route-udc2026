// 京都市営地下鉄の時刻表（京都市オープンデータの CSV。CC BY 4.0。ADR-0134）を、GTFS のフィードと同じ形にする。
// build-seed-transit.ts・build-seed-rides.ts とテスト（src/transit/kyotoSubway.test.ts）が使う。画面では使わない。
// CSV は1行が1本の列車で、列が駅。途中の駅は発時刻、終着駅は着時刻（停車の時間は無いので、着＝発とみる）
import { readFileSync } from 'node:fs';
import type { LatLng, TransitFeed } from '../../src/contracts/documents';
import { cellOf, parseCsvRows } from '../../src/transit/csv';
import { type GtfsFeedData, type GtfsTrip, gtfsSeconds } from '../../src/transit/gtfs';

/** 時刻表の版：烏丸線は 2026-03-14（近鉄ダイヤ変更）、東西線は 2025-02-22 から変更なし */
const VERSION = '2026-03-14';

/** 出典（画面の帰属表示に出す。CC BY 4.0 の表示の義務） */
export const SUBWAY_META: TransitFeed = {
  orgId: 'KyotoCityOpenData',
  feedId: 'Kyoto_City_Subway_00692',
  orgName: '京都市',
  feedName: '京都市営地下鉄時刻表（令和8年3月14日近鉄ダイヤ変更）を加工',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/deed.ja',
  feedVersion: VERSION,
  publishedAt: '2026-03-13',
  source: 'kyotoCity',
};

type Service = 'subway:weekday' | 'subway:holiday';
type Sheet = { file: string; route: string; service: Service };
const SHEETS: readonly Sheet[] = [
  { file: 'tn020100.csv', route: '地下鉄烏丸線', service: 'subway:weekday' },
  { file: 'tn020101.csv', route: '地下鉄烏丸線', service: 'subway:weekday' },
  { file: 'tn020200.csv', route: '地下鉄烏丸線', service: 'subway:holiday' },
  { file: 'tn020201.csv', route: '地下鉄烏丸線', service: 'subway:holiday' },
  { file: 'tn010100.csv', route: '地下鉄東西線', service: 'subway:weekday' },
  { file: 'tn010101.csv', route: '地下鉄東西線', service: 'subway:weekday' },
  { file: 'tn010200.csv', route: '地下鉄東西線', service: 'subway:holiday' },
  { file: 'tn010201.csv', route: '地下鉄東西線', service: 'subway:holiday' },
];

/** 時刻表を使う期間（市バスの版の有効期間に合わせる） */
const PERIOD = { start: '2026-12-01', end: '2027-03-31' };
/**
 * 平日なのに土曜・休日ダイヤで走る日：祝日・振替休日と年末年始（12月30日〜1月3日）。
 * 12月29日は、市バスは休日ダイヤ、地下鉄は平日ダイヤ（交通局の発表 https://www.city.kyoto.lg.jp/kotsu/page/0000359731.html）
 */
const HOLIDAY_WEEKDAYS = [
  '2026-12-30',
  '2026-12-31',
  '2027-01-01',
  '2027-01-11',
  '2027-02-11',
  '2027-02-23',
  '2027-03-22',
];

/** 始発より前の時刻（0時台など）は、前の日の運行の続き（24時を超える時刻）とみる */
const DAY_START_SEC = 4 * 3600;
const LINE_NAME_COLS = 2;

/** 1枚の CSV → 列車ごとの停車（駅の名前と秒）。見出しは「行先（終着）」で始まる行 */
export function subwayRuns(text: string): { station: string; sec: number }[][] {
  const rows = parseCsvRows(text);
  const head = rows.findIndex((r) => cellOf(r, 0) === '行先（終着）');
  if (head < 0) throw new Error('地下鉄の時刻表に見出しの行がありません');
  const names = rows[head]!.map((_, i) => cellOf(rows[head]!, i));
  return rows.slice(head + 1).map((r) =>
    names
      .flatMap((station, i) => {
        const v = cellOf(r, i);
        if (i < LINE_NAME_COLS || v === '') return [];
        const sec = gtfsSeconds(`${v}:00`);
        if (Number.isNaN(sec)) throw new Error(`地下鉄の時刻表の時刻を読めません（${station}：${v}）`);
        return [{ station, sec: sec < DAY_START_SEC ? sec + 24 * 3600 : sec }];
      })
      // 京津線からの直通は、先に停まる駅の列が後ろにある
      .sort((a, b) => a.sec - b.sec),
  );
}

export type Subway = { feed: GtfsFeedData; routeOf: ReadonlyMap<string, string> };

/**
 * CSV（ファイル名 → 文字）と駅の位置 → フィード。位置の無い駅（近鉄線・京津線の区間）の停車は除く。
 * 駅は路線ごとに分けず名前で1つ（烏丸御池は両方の路線の乗換駅）
 */
export function subwayFeed(sheets: ReadonlyMap<string, string>, stations: Readonly<Record<string, LatLng>>): Subway {
  const names = Object.keys(stations);
  const index = new Map(names.map((n, i) => [n, i]));
  const trips: GtfsTrip[] = [];
  const routeOf = new Map<string, string>();
  for (const { file, route, service } of SHEETS) {
    const text = sheets.get(file);
    if (text === undefined) throw new Error(`地下鉄の時刻表 ${file} がありません`);
    subwayRuns(text).forEach((run, i) => {
      const times = run.flatMap(({ station, sec }) => {
        const stop = index.get(station);
        return stop === undefined ? [] : [{ stop, arr: sec, dep: sec, board: true, alight: true }];
      });
      if (times.length < 2) return;
      const id = `subway:${file}:${i}`;
      trips.push({ id, serviceId: service, times });
      routeOf.set(id, route);
    });
  }
  const days = (on: (d: number) => boolean) => Array.from({ length: 7 }, (_, d) => on(d));
  return {
    routeOf,
    feed: {
      stops: names.map((n) => ({ id: `subway:${n}`, name: `${n}駅`.replace(/駅駅$/, '駅'), ...stations[n]! })),
      trips,
      calendar: [
        { serviceId: 'subway:weekday', days: days((d) => d >= 1 && d <= 5), ...PERIOD },
        { serviceId: 'subway:holiday', days: days((d) => d === 0 || d === 6), ...PERIOD },
      ],
      calendarDates: HOLIDAY_WEEKDAYS.flatMap((date) => [
        { serviceId: 'subway:weekday', date, added: false },
        { serviceId: 'subway:holiday', date, added: true },
      ]),
      version: VERSION,
    },
  };
}

const DIR = 'scripts/data/kyoto-subway';

const read = (name: string) => readFileSync(`${DIR}/${name}`, 'utf8');

/** 駅の名前（「駅」を付けない）→ 位置 */
export const readSubwayStations = (): Readonly<Record<string, LatLng>> => JSON.parse(read('stations.json'));

/** リポジトリに置いた CSV と駅の位置から読む */
export function readKyotoSubway(): Subway {
  return subwayFeed(new Map(SHEETS.map((s) => [s.file, read(s.file)])), readSubwayStations());
}

/** 2つのフィードを1つにまとめる（便・運行の ID は重ならない前提。版は base のもの） */
export function mergeFeeds(base: GtfsFeedData, add: GtfsFeedData): GtfsFeedData {
  const shift = base.stops.length;
  return {
    ...base,
    stops: [...base.stops, ...add.stops],
    trips: [
      ...base.trips,
      ...add.trips.map((t) => ({ ...t, times: t.times.map((x) => ({ ...x, stop: x.stop + shift })) })),
    ],
    calendar: [...base.calendar, ...add.calendar],
    calendarDates: [...base.calendarDates, ...add.calendarDates],
  };
}
