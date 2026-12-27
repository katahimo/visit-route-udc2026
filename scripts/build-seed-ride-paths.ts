// デモの乗り継ぎの道すじの表（PRD D505。ADR-0136）を作り、JSON に書く。便の表（src/seed/ridesKyoto.json）を作り直したら、これも作り直す。
// 使い方：国土数値情報（https://nlftp.mlit.go.jp/ksj/ 。CC BY 4.0）の次の4つを落として .ksj/ に展開し（コミットしない）、
//   npx vite-node scripts/build-seed-ride-paths.ts .ksj
//   バス停留所 P11-22_26_GML.zip・バスルート N07-22_26_GML.zip・鉄道 N02-25_GML.zip・道路 N13-24_5235_GML.zip（中の xml・geojson を使う）
// バスルートには系統の名前が無い。停留所の系統の名前を使い、その系統の停まらない停留所の前を避けるいちばん短い道を、バスの道とみる。
// 便の表で、同じ便が途中に停まると分かる停留所（京都駅前へ寄るなど）は通す
import { createReadStream, globSync, readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { gzipSync } from 'node:zlib';
import type { LatLng } from '../src/contracts/documents';
import rides from '../src/seed/ridesKyoto.json';
import { pointEnd, type RidePathTable, rideKey, stopEnd, walkKey } from '../src/transit/ridePaths';
import { decodeRides, type RideTable, rideWalkMinutes } from '../src/transit/rides';
import { readSubwayStations } from './lib/kyotoSubway';
import { encodeLine, lineMeters, RoadGraph, simplifyLine } from './lib/roadGraph';

const OUT = 'src/seed/ridePathsKyoto.json';
const OPERATOR = '京都市';
/** 線の点を減らすときのずれの上限（m） */
const SIMPLIFY_M = 4;
/** 系統の停まらない停留所の前を通るのを、これだけ遠回りとみる（m） */
const SKIP_STOP_M = 600;
/** 途中の停留所を通すのは、これより遠回りになるときだけ（m。近ければ、もう前を通っている） */
const DETOUR_M = 300;
/** これより速くなる通り方は、途中の停留所の取り違えとみる（km/h） */
const MAX_KMH = 35;
/** 途中の停留所を通した道の全体が、平均でこれより速くなるなら、逆回りの便などの取り違えとみて通さない（km/h。市バスの中央は約14） */
const MAX_MEAN_KMH = 16;
/** 徒歩だけの行き方を作る上限（分。lib/rides の上限と同じ） */
const WALK_ONLY_MAX_MIN = 60;
/** 道路を読む範囲の余白（度。約1.5km） */
const MARGIN = 0.015;
/** 高速自動車国道など（国土数値情報の道路分類）。歩けない */
const MOTORWAY = '4';
/** 停留所の名前が2022年度のデータと違うもの（かっこの中を除いた名前 → データの名前） */
const RENAMED: Readonly<Record<string, string>> = {
  地下鉄九条駅前: '大石橋',
  文化庁前・府庁前: '府庁前',
  旭ヶ丘: '旭ケ丘',
  光華学園前: '光華女子学園前',
  塩小路高倉・京都市立芸術大学前: '塩小路高倉',
};

const table: RideTable = rides;

const latLng = (text: string): LatLng => {
  const [lat, lng] = text.trim().split(/\s+/).map(Number);
  return { lat: lat!, lng: lng! };
};
/** 「北大路バスターミナル《地下鉄北大路駅》」→「北大路バスターミナル」 */
const bareName = (name: string): string => name.normalize('NFKC').replace(/[(《].*$|\s/g, '');
/** 「市バス八条口２０７」「207号系統循環系統」→「207」 */
const routeNumber = (name: string): string | null =>
  /(特|臨)?(東|西|南|北)?M?\d+/.exec(name.normalize('NFKC'))?.[0] ?? null;

const fileOf = (dir: string, pattern: string): string => {
  const [path] = globSync(`${dir}/**/${pattern}`);
  if (!path) throw new Error(`${dir} に ${pattern} がありません`);
  return path;
};

type BusStop = { at: LatLng; routes: Set<string> };

function readBusStops(path: string): Map<string, BusStop> {
  const text = readFileSync(path, 'utf8');
  const at = new Map(
    [...text.matchAll(/<gml:Point gml:id="(\w+)">\s*<gml:pos>([^<]+)/g)].map((m) => [m[1]!, latLng(m[2]!)]),
  );
  const out = new Map<string, BusStop>();
  for (const [body] of text.matchAll(/<ksj:BusStop .*?<\/ksj:BusStop>/gs)) {
    if (/<ksj:boc>([^<]*)/.exec(body)?.[1] !== OPERATOR) continue;
    const name = bareName(/<ksj:bsn>([^<]*)/.exec(body)![1]!);
    const routes = [...body.matchAll(/<ksj:brn>([^<]*)/g)].flatMap((m) => routeNumber(m[1]!) ?? []);
    // 同じ名前が2つある停留所（6つ。150m以内）は先のもの
    if (!out.has(name)) out.set(name, { at: at.get(/#(\w+)/.exec(body)![1]!)!, routes: new Set(routes) });
  }
  return out;
}

function readBusRoads(path: string): LatLng[][] {
  const text = readFileSync(path, 'utf8');
  const own = new Set(
    [...text.matchAll(/<ksj:loc xlink:href="#(\w+)"\/>\s*<ksj:boc>([^<]*)/g)]
      .filter((m) => m[2] === OPERATOR)
      .map((m) => m[1]!),
  );
  return [...text.matchAll(/<gml:Curve gml:id="(\w+)">.*?<gml:posList>(.*?)<\/gml:posList>/gs)]
    .filter((m) => own.has(m[1]!))
    .map((m) => m[2]!.trim().split('\n').map(latLng));
}

/** 範囲の中の、歩ける道（1GB あるので1行ずつ読む） */
async function readRoads(path: string, points: readonly LatLng[]): Promise<LatLng[][]> {
  const [lats, lngs] = [points.map((p) => p.lat), points.map((p) => p.lng)];
  const [south, north] = [Math.min(...lats) - MARGIN, Math.max(...lats) + MARGIN];
  const [west, east] = [Math.min(...lngs) - MARGIN, Math.max(...lngs) + MARGIN];
  const out: LatLng[][] = [];
  let line: LatLng[] | null = null;
  let reading = false;
  for await (const row of createInterface({ input: createReadStream(path) })) {
    if (row.includes('<gml:posList>')) {
      line = [];
      reading = true;
    } else if (row.includes('</gml:posList>')) reading = false;
    else if (reading) line!.push(latLng(row));
    else if (line && row.includes('<ksj:rdCtg>')) {
      const inside = line.some((p) => p.lat > south && p.lat < north && p.lng > west && p.lng < east);
      if (inside && !row.includes(`>${MOTORWAY}<`)) out.push(line);
      line = null;
    }
  }
  return out;
}

function readSubwayTracks(path: string): Map<string, LatLng[][]> {
  const { features } = JSON.parse(readFileSync(path, 'utf8')) as {
    features: { properties: Record<string, string>; geometry: { coordinates: [number, number][] } }[];
  };
  const out = new Map<string, LatLng[][]>();
  for (const f of features) {
    if (f.properties.N02_004 !== OPERATOR) continue;
    const route = `地下鉄${f.properties.N02_003}`;
    const line = f.geometry.coordinates.map(([lng, lat]) => ({ lat, lng }));
    out.set(route, [...(out.get(route) ?? []), line]);
  }
  return out;
}

type Leg = { route: number; from: number; to: number; minutes: number };
/** 途中に停まる停留所と、乗ってからの分 */
type Via = { stop: number; minutes: number };

/** 便の表から、乗る区間ごとに、同じ便（同じ停留所を同じ時刻に出る・着く）が途中に停まる停留所を集める（見つかった回数の多い順） */
function viasOf(): Map<string, Via[]> {
  const found = new Map<string, Map<number, number[]>>();
  const [routeAt, stopAt] = [new Map(table.routes.map((r, i) => [r, i])), new Map(table.stops.map((s, i) => [s, i]))];
  for (const cells of table.rides) {
    const seen = new Map<string, { key: string; from: number; to: number; dep: number; arr: number }>();
    for (const l of cells.flatMap((c) => decodeRides(table, c)).flatMap((t) => t.legs)) {
      const [route, from, to] = [routeAt.get(l.route)!, stopAt.get(l.from)!, stopAt.get(l.to)!];
      const key = rideKey(route, from, to);
      seen.set(`${key},${l.dep},${l.arr}`, { key, from, to, dep: l.dep, arr: l.arr });
    }
    const [boards, alights] = [new Map<string, Via[]>(), new Map<string, Via[]>()];
    const routeOf = (key: string) => key.split(',')[0];
    const add = (m: Map<string, Via[]>, k: string, v: Via) => m.set(k, [...(m.get(k) ?? []), v]);
    for (const x of seen.values()) {
      add(boards, `${routeOf(x.key)},${x.from},${x.dep}`, { stop: x.to, minutes: x.arr });
      add(alights, `${routeOf(x.key)},${x.to},${x.arr}`, { stop: x.from, minutes: x.dep });
    }
    for (const x of seen.values()) {
      const same = [
        ...boards.get(`${routeOf(x.key)},${x.from},${x.dep}`)!,
        ...alights.get(`${routeOf(x.key)},${x.to},${x.arr}`)!,
      ];
      const of = found.get(x.key) ?? new Map<number, number[]>();
      found.set(x.key, of);
      for (const v of same)
        if (v.minutes > x.dep && v.minutes < x.arr) of.set(v.stop, [...(of.get(v.stop) ?? []), v.minutes - x.dep]);
    }
  }
  const middle = (xs: number[]) => xs.sort((a, b) => a - b)[xs.length >> 1]!;
  return new Map(
    [...found].map(([key, of]) => [
      key,
      [...of]
        .filter(([, xs]) => xs.length > 1)
        .sort((a, b) => b[1].length - a[1].length)
        .map(([stop, xs]) => ({ stop, minutes: middle(xs) })),
    ]),
  );
}

/** 便の表に出る、乗る区間（いちばん短い乗車の分つき）と歩く区間 */
function neededOf() {
  const P = table.points.length;
  const [routeAt, stopAt] = [new Map(table.routes.map((r, i) => [r, i])), new Map(table.stops.map((s, i) => [s, i]))];
  const legs = new Map<string, Leg>();
  const walks = new Set<string>();
  for (const cells of table.rides)
    cells.forEach((cell, c) => {
      for (const trip of decodeRides(table, cell)) {
        let end = pointEnd(Math.floor(c / P));
        for (const l of trip.legs) {
          const [route, from, to] = [routeAt.get(l.route)!, stopAt.get(l.from)!, stopAt.get(l.to)!];
          const key = rideKey(route, from, to);
          const minutes = Math.min(l.arr - l.dep, legs.get(key)?.minutes ?? Number.POSITIVE_INFINITY);
          legs.set(key, { route, from, to, minutes });
          if (end !== stopEnd(from)) walks.add(walkKey(end, stopEnd(from)).key);
          end = stopEnd(to);
        }
        walks.add(walkKey(end, pointEnd(c % P)).key);
      }
    });
  table.points.forEach((a, i) => {
    table.points.forEach((b, j) => {
      if (i < j && rideWalkMinutes(a, b) <= WALK_ONLY_MAX_MIN) walks.add(walkKey(pointEnd(i), pointEnd(j)).key);
    });
  });
  return { legs, walks };
}

async function main() {
  const dir = process.argv[2];
  if (!dir) throw new Error('国土数値情報を展開したフォルダーを渡してください');
  const busStops = readBusStops(fileOf(dir, 'P11-*.xml'));
  const bus = new RoadGraph(readBusRoads(fileOf(dir, 'N07-*.xml')));
  const tracks = readSubwayTracks(fileOf(dir, 'N02-*_RailroadSection.geojson'));
  const roads = new RoadGraph(await readRoads(fileOf(dir, 'N13-*.xml'), table.points));
  const stations = readSubwayStations();

  const lines: string[] = [];
  const lineAt = new Map<string, number>();
  const put = (line: LatLng[]): number => {
    const text = encodeLine(simplifyLine(line, SIMPLIFY_M));
    const i = lineAt.get(text) ?? lines.push(text) - 1;
    lineAt.set(text, i);
    return i;
  };

  const { legs, walks } = neededOf();
  const isSubway = (route: number) => tracks.has(table.routes[route]!);
  const stationStops = new Set([...legs.values()].filter((l) => isSubway(l.route)).flatMap((l) => [l.from, l.to]));
  const busStopOf = (i: number): BusStop | undefined => {
    const name = bareName(table.stops[i]!);
    return busStops.get(name) ?? busStops.get(bareName(RENAMED[name] ?? ''));
  };
  const placeOf = (i: number): LatLng | undefined =>
    stationStops.has(i) ? stations[table.stops[i]!.replace(/駅$/, '')] : busStopOf(i)?.at;

  const busNode = new Map([...busStops.values()].map((s) => [s, bus.snap(s.at).node]));
  const vias = viasOf();
  const known = new Map<string, LatLng[] | null>();
  /** その系統の、停留所から停留所までの道 */
  const busPath = (number: string | null, a: BusStop, b: BusStop): LatLng[] | null => {
    const served = number !== null && a.routes.has(number) && b.routes.has(number) ? number : '';
    const key = `${served},${busNode.get(a)},${busNode.get(b)}`;
    const avoid = () =>
      new Map([...busNode].flatMap(([s, node]) => (s.routes.has(served) ? [] : [[node, SKIP_STOP_M] as const])));
    if (!known.has(key)) known.set(key, bus.path(busNode.get(a)!, busNode.get(b)!, served ? avoid() : undefined));
    return known.get(key)!;
  };
  /** 途中に停まる停留所を通す（遠回りになり、速すぎないものだけ） */
  const busLine = (key: string, l: Leg): LatLng[] | null => {
    const number = routeNumber(table.routes[l.route]!);
    type Call = { stop: BusStop; minutes: number };
    const section = (x: Call, y: Call) => busPath(number, x.stop, y.stop);
    const [a, b] = [busStopOf(l.from), busStopOf(l.to)];
    if (!a || !b) return null;
    const calls: Call[] = [
      { stop: a, minutes: 0 },
      { stop: b, minutes: l.minutes },
    ];
    const fits = (x: Call, y: Call, line: LatLng[]) =>
      lineMeters(line) / 1000 <= (MAX_KMH * (y.minutes - x.minutes + 1)) / 60;
    for (const v of vias.get(key) ?? []) {
      const stop = busStopOf(v.stop);
      const i = calls.findIndex((c) => c.minutes > v.minutes);
      if (!stop || i < 1) continue;
      const mid = { stop, minutes: v.minutes };
      const [x, y] = [calls[i - 1]!, calls[i]!];
      const [now, first, second] = [section(x, y), section(x, mid), section(mid, y)];
      if (!now || !first || !second || !fits(x, mid, first) || !fits(mid, y, second)) continue;
      if (lineMeters(first) + lineMeters(second) - lineMeters(now) > DETOUR_M) calls.splice(i, 0, mid);
    }
    const line = calls.slice(1).flatMap((c, i) => section(calls[i]!, c) ?? []);
    const meters = lineMeters(line);
    return calls.length > 2 && meters / 1000 > (MAX_MEAN_KMH * l.minutes) / 60 ? busPath(number, a, b) : line;
  };

  const out: RidePathTable = { feeds: table.feeds, lines, rides: {}, walks: {} };
  const missing = new Set<string>();
  const speeds: { kmh: number; text: string }[] = [];
  const subwayGraph = new Map([...tracks].map(([route, t]) => [route, new RoadGraph(t)]));
  for (const [key, l] of legs) {
    const route = table.routes[l.route]!;
    let line: LatLng[] | null = null;
    if (isSubway(l.route)) {
      const g = subwayGraph.get(route)!;
      line = g.path(g.snap(placeOf(l.from)!).node, g.snap(placeOf(l.to)!).node);
    } else {
      line = busLine(key, l);
      if (!line) for (const i of [l.from, l.to]) if (!busStopOf(i)) missing.add(table.stops[i]!);
    }
    if (!line) continue;
    out.rides[key] = put(line);
    speeds.push({
      kmh: lineMeters(line) / 1000 / (Math.max(1, l.minutes) / 60),
      text: `${route} ${table.stops[l.from]}→${table.stops[l.to]} ${l.minutes}分 ${lineMeters(line).toFixed(0)}m`,
    });
  }

  const endAt = new Map<string, { at: LatLng; node: number }>();
  const nodeOf = (end: string) => {
    const at = end.startsWith('p') ? table.points[Number(end.slice(1))]! : placeOf(Number(end.slice(1)));
    if (!at) return null;
    const known = endAt.get(end) ?? { at, node: roads.snap(at).node };
    endAt.set(end, known);
    return known;
  };
  for (const key of walks) {
    const [a, b] = key.split(',').map(nodeOf);
    const path = a && b ? roads.path(a.node, b.node) : null;
    if (path) out.walks[key] = put([a!.at, ...path, b!.at]);
  }

  speeds.sort((x, y) => x.kmh - y.kmh);
  const at = (q: number) => speeds[Math.floor((speeds.length - 1) * q)]!.kmh.toFixed(1);
  console.log(`時速：最小 ${at(0)}・5% ${at(0.05)}・中央 ${at(0.5)}・95% ${at(0.95)}・最大 ${at(1)}`);
  for (const s of [...speeds.slice(0, 12), ...speeds.slice(-12)]) console.log(`  ${s.kmh.toFixed(1)}km/h ${s.text}`);
  const json = `${JSON.stringify(out)}\n`;
  console.log(
    `乗る区間 ${Object.keys(out.rides).length}/${legs.size}・歩く区間 ${Object.keys(out.walks).length}/${walks.size}・線 ${lines.length}・位置の無い停留所 ${[...missing].join('・') || 'なし'}・${(json.length / 1e6).toFixed(2)}MB（gzip ${(gzipSync(json).length / 1e6).toFixed(2)}MB）`,
  );
  writeFileSync(OUT, json);
}

void main();
