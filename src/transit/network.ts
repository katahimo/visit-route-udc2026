// 代表日に走る便から作る乗り継ぎの網（停留所・接続・停留所どうしの乗換の徒歩）。複数のフィードを1つの網にまとめる。純粋な関数
// 停留所はフィードごとに番号を振り直すので、別のフィードの同じ ID が混ざらない（名前空間を分ける）
import type { LatLng } from '../contracts/documents';
import { SPEED_KMH } from '../domain/geo';
import { servicesOn } from './calendar';
import { type PointGrid, pointGrid } from './grid';
import type { GtfsFeedData } from './gtfs';

/** 地点 ⇔ 停留所の徒歩の上限（直線距離 m） */
export const TRANSIT_ACCESS_MAX_M = 1000;
/** 停留所どうしの乗換の徒歩の上限（直線距離 m） */
export const TRANSIT_TRANSFER_MAX_M = 300;

/** 徒歩の所要（秒）：直線距離 × 道なり係数 を歩く速さ（SPEED_KMH.WALK）で割る（domain/geo の estimateLeg と同じ考え方） */
export function walkSeconds(meters: number, detourFactor: number): number {
  return (meters * detourFactor * 3.6) / SPEED_KMH.WALK;
}

/**
 * 乗り継ぎの網。接続（便の隣りあう2つの停車）は出発の遅い順に並べる（後ろから探す。Connection Scan Algorithm の時刻表の探索）。
 * 乗換は停留所ごとの範囲 xStart[s]〜xStart[s+1] に、行き先 xTo と徒歩の秒 xSec（自分自身の 0 秒を含む）
 */
export type TransitNetwork = {
  stops: LatLng[];
  grid: PointGrid;
  trips: number;
  dep: Int32Array;
  arr: Int32Array;
  from: Int32Array;
  to: Int32Array;
  trip: Int32Array;
  board: Uint8Array;
  alight: Uint8Array;
  xStart: Int32Array;
  xTo: Int32Array;
  xSec: Float64Array;
};

type Conn = { dep: number; arr: number; from: number; to: number; trip: number; board: boolean; alight: boolean };

/** 便の停車から接続を作る（出発が fromSec〜untilSec のものだけ。時刻が逆のものは除く） */
function connectionsOf(
  feeds: readonly GtfsFeedData[],
  date: string,
  fromSec: number,
  untilSec: number,
  stopId: (feed: number, stop: number) => number,
): { conns: Conn[]; trips: number } {
  const conns: Conn[] = [];
  let trips = 0;
  feeds.forEach((f, fi) => {
    const on = servicesOn(f, date);
    for (const t of f.trips) {
      if (!on.has(t.serviceId)) continue;
      const tripNo = trips++;
      for (let i = 0; i + 1 < t.times.length; i++) {
        const a = t.times[i]!;
        const b = t.times[i + 1]!;
        if (a.dep < fromSec || a.dep > untilSec || b.arr < a.dep) continue;
        conns.push({
          dep: a.dep,
          arr: b.arr,
          from: stopId(fi, a.stop),
          to: stopId(fi, b.stop),
          trip: tripNo,
          board: a.board,
          alight: b.alight,
        });
      }
    }
  });
  return { conns, trips };
}

/** 停留所どうしの乗換（自分自身の 0 秒と、TRANSIT_TRANSFER_MAX_M 以内の徒歩） */
function transfersOf(stops: readonly LatLng[], grid: PointGrid, detourFactor: number) {
  const xStart = new Int32Array(stops.length + 1);
  const xTo: number[] = [];
  const xSec: number[] = [];
  stops.forEach((p, s) => {
    xStart[s] = xTo.length;
    xTo.push(s);
    xSec.push(0);
    for (const n of grid.near(p, TRANSIT_TRANSFER_MAX_M)) {
      if (n.index === s) continue;
      xTo.push(n.index);
      xSec.push(walkSeconds(n.meters, detourFactor));
    }
  });
  xStart[stops.length] = xTo.length;
  return { xStart, xTo: Int32Array.from(xTo), xSec: Float64Array.from(xSec) };
}

/**
 * 代表日 date に走る便で網を作る。出発が fromSec〜untilSec（その日の 0 時からの秒）の接続だけを入れる。
 * 停留所は接続に出てくるものだけ（番号はここで振り直す）
 */
export function buildNetwork(
  feeds: readonly GtfsFeedData[],
  date: string,
  fromSec: number,
  untilSec: number,
  detourFactor: number,
): TransitNetwork {
  const ids = new Map<string, number>();
  const stops: LatLng[] = [];
  const stopId = (fi: number, s: number): number => {
    const key = `${fi}:${s}`;
    let id = ids.get(key);
    if (id === undefined) {
      id = stops.length;
      ids.set(key, id);
      const st = feeds[fi]!.stops[s]!;
      stops.push({ lat: st.lat, lng: st.lng });
    }
    return id;
  };
  const { conns, trips } = connectionsOf(feeds, date, fromSec, untilSec, stopId);
  // 出発の遅い順。同じ出発なら着くのが遅い順・作った順の逆（同じ便の 0 秒の区間を後ろの区間から見る）
  const order = conns.map((_, i) => i);
  order.sort((x, y) => conns[y]!.dep - conns[x]!.dep || conns[y]!.arr - conns[x]!.arr || y - x);
  const pick = <T extends Int32Array | Uint8Array>(make: (n: number) => T, get: (c: Conn) => number): T => {
    const out = make(order.length);
    order.forEach((ci, k) => {
      out[k] = get(conns[ci]!);
    });
    return out;
  };
  const grid = pointGrid(stops);
  return {
    stops,
    grid,
    trips,
    dep: pick(
      (n) => new Int32Array(n),
      (c) => c.dep,
    ),
    arr: pick(
      (n) => new Int32Array(n),
      (c) => c.arr,
    ),
    from: pick(
      (n) => new Int32Array(n),
      (c) => c.from,
    ),
    to: pick(
      (n) => new Int32Array(n),
      (c) => c.to,
    ),
    trip: pick(
      (n) => new Int32Array(n),
      (c) => c.trip,
    ),
    board: pick(
      (n) => new Uint8Array(n),
      (c) => (c.board ? 1 : 0),
    ),
    alight: pick(
      (n) => new Uint8Array(n),
      (c) => (c.alight ? 1 : 0),
    ),
    ...transfersOf(stops, grid, detourFactor),
  };
}
