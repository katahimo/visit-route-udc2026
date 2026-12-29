// デモの地点どうしの、実際の便での行き方の表（PRD D503。ADR-0133）を作り、JSON に書く。
// 使い方：npx vite-node scripts/build-seed-rides.ts .odpt/Kyoto_City_Bus_GTFS-20261217.zip（zip の取り方は build-seed-transit.ts）
// 時刻表の全部・大部分は復元できない（基本ライセンス第8条4(1)）：デモの地点の組で乗る停車だけを残し、占める割合を表示して 20% を超えたら止める。
// 京都市営バスの版が変わったら、build-seed-transit.ts と一緒に作り直す（第4条2(4)）
import { readFileSync, writeFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { addDays } from '../src/domain/time';
import { roadPointsOf } from '../src/lib/roadTable';
import { roadPointKey } from '../src/matching/roads';
import { createDemoData } from '../src/seed';
import transitKyoto from '../src/seed/transitKyoto.json';
import { readGtfsZip, readZip, servicesOn } from '../src/transit';
import { cellOf, csvTable } from '../src/transit/csv';
import { decodeRides } from '../src/transit/rides';
import { mergeFeeds, readKyotoSubway, SUBWAY_META } from './lib/kyotoSubway';
import { buildRideTable } from './lib/rideTable';

const OUT = 'src/seed/ridesKyoto.json';
const MAX_SHARE = 0.2;
/** 便の有効期間（データカタログサイト） */
const FROM_DATE = '2026-12-01';
const DAYS = 121;
/** これより便の少ない運行（大学の日だけの便など）は使わない（走らない日が多く、表に入れられる日が減る） */
const MIN_TRIPS = 10;
/** 種類ごとの代表日（平日・土曜・日曜祝日）。その日に走る運行のうち、同じ曜日の日にいつも走るものだけを使う */
const KINDS: readonly { weekdays: readonly number[]; base: string }[] = [
  { weekdays: [1, 2, 3, 4, 5], base: '01001' },
  { weekdays: [6], base: '03001' },
  { weekdays: [0], base: '02001' },
];

async function main() {
  const path = process.argv[2];
  if (!path) throw new Error('時刻表の zip のパスを渡してください');
  const bytes = new Uint8Array(readFileSync(path));
  const bus = await readGtfsZip(bytes);
  const subway = readKyotoSubway();
  const feed = mergeFeeds(bus, subway.feed);
  const feeds = [
    { feedId: 'Kyoto_City_Bus_GTFS', feedVersion: bus.version ?? '' },
    { feedId: SUBWAY_META.feedId, feedVersion: SUBWAY_META.feedVersion ?? '' },
  ];
  const used = transitKyoto.feeds.map((f) => `${f.feedId}@${f.feedVersion}`).join(' ');
  if (used !== feeds.map((f) => `${f.feedId}@${f.feedVersion}`).join(' '))
    throw new Error(`所要の表（${used}）と時刻表が違います。先に build-seed-transit.ts で作り直してください`);

  const files = await readZip(bytes, (n) => n === 'trips.txt' || n === 'routes.txt');
  const read = (name: string, key: string, value: string) => {
    const t = csvTable(new TextDecoder().decode(files.get(name)!));
    const [k, v] = [t.col(key), t.col(value)];
    return new Map(t.rows.map((r) => [cellOf(r, k), cellOf(r, v)]));
  };
  const routeOfTrip = read('trips.txt', 'trip_id', 'route_id');
  const nameOfRoute = read('routes.txt', 'route_id', 'route_short_name');

  const dates = Array.from({ length: DAYS }, (_, i) => addDays(FROM_DATE, i));
  const kindOf = (date: string) => KINDS.findIndex((k) => servicesOn(feed, date).has(k.base));
  const tripsOf = (id: string) => feed.trips.filter((t) => t.serviceId === id).length;
  /** その日に走る運行（便の少ないものを除く） */
  const mainOf = (date: string) => [...servicesOn(feed, date)].filter((id) => tripsOf(id) >= MIN_TRIPS);
  const services = KINDS.map((_, k) => {
    const sets = dates.filter((d) => kindOf(d) === k).map(mainOf);
    return new Set(sets.flat().filter((id) => sets.filter((s) => s.includes(id)).length >= sets.length * 0.8));
  });
  // 年末年始のように、いつもの便の一部が走らない日は、共通の便を減らさず、運行の組ごとに種類を足す（番号と系統・停留所の番号が変わらないよう後ろに足す）
  const special = new Map<string, number>();
  const days = Object.fromEntries(
    dates.flatMap((d) => {
      const k = kindOf(d);
      if (k < 0) return [];
      const main = mainOf(d).sort();
      if ([...services[k]!].every((id) => main.includes(id))) return [[d, k]];
      const key = main.join('+');
      if (!special.has(key)) special.set(key, services.push(new Set(main)) - 1);
      return [[d, special.get(key)!]];
    }),
  );

  const data = createDemoData('2026-12-14');
  const points = roadPointsOf(data, '2026-12-14');
  const keys = points.map(roadPointKey);
  const clients = new Set(data.clients.map((c) => roadPointKey({ lat: c.place.lat!, lng: c.place.lng! })));
  const homes = new Set(
    data.staff
      .filter((s) => s.travelMode === 'TRANSIT')
      .map((s) => roadPointKey({ lat: s.home.lat!, lng: s.home.lng! })),
  );
  const wanted = (a: number, b: number) =>
    (clients.has(keys[a]!) && (clients.has(keys[b]!) || homes.has(keys[b]!))) ||
    (homes.has(keys[a]!) && clients.has(keys[b]!));

  const table = buildRideTable(feed, {
    feeds,
    points,
    wanted,
    services,
    days,
    routeName: (id) => subway.routeOf.get(id) ?? nameOfRoute.get(routeOfTrip.get(id) ?? '') ?? '',
    from: 8 * 60,
    to: 19 * 60 + 30,
    step: 15,
  });

  // 市バスの時刻表に占める割合（地下鉄は CC BY 4.0 で再配布できるので数えない）：種類ごとの、残した停車（系統・停留所・時刻）の数 ÷ 全部の停車の数
  const subwayRoutes = new Set(subway.routeOf.values());
  const kept = new Set<string>();
  let trips = 0;
  table.rides.forEach((cells, k) => {
    for (const cell of cells)
      for (const t of decodeRides(table, cell)) {
        trips++;
        for (const l of t.legs.filter((x) => !subwayRoutes.has(x.route)))
          kept.add(`${k}|${l.route}|${l.from}|${l.dep}`).add(`${k}|${l.route}|${l.to}|${l.arr}`);
      }
  });
  const total = bus.trips.reduce((n, t) => n + t.times.length, 0);
  const share = kept.size / total;
  const json = `${JSON.stringify(table)}\n`;
  console.log(
    `${points.length}地点・行き方 ${trips}・系統 ${table.routes.length}・停留所 ${table.stops.length}・日 ${Object.keys(days).length}/${DAYS}・停車 ${kept.size}/${total}（${(share * 100).toFixed(1)}%）・${(json.length / 1e6).toFixed(2)}MB（gzip ${(gzipSync(json).length / 1e6).toFixed(2)}MB）`,
  );
  console.log(dates.filter((d) => !(d in days)).join(' '), services.map((s) => [...s].join('+')).join(' / '));
  if (share > MAX_SHARE) throw new Error('時刻表に占める割合が大きすぎます');
  writeFileSync(OUT, json);
}

void main();
