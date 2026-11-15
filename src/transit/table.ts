// 地点どうしの公共交通の所要（秒）と、それを近い順 K 件に絞った表（DemoData.transit）。純粋な関数
import {
  type LatLng,
  LINE_TRAVEL_DEFAULT,
  TRANSIT_FROM_DEFAULT,
  TRANSIT_NEAR_K,
  TRANSIT_TO_DEFAULT,
  type TransitFeed,
  type TransitTable,
} from '../contracts/documents';
import { distanceMeters } from '../domain/geo';
import { hhmmToMinutes } from '../domain/time';
import { pointGrid } from './grid';
import type { GtfsFeedData } from './gtfs';
import { buildNetwork, TRANSIT_ACCESS_MAX_M, type TransitNetwork, walkSeconds } from './network';
import { profilesTo } from './profile';

/** 代表の時間帯の出発の間（分） */
export const TRANSIT_STEP_MIN = 10;
/** 最後の出発のあと、乗る接続を探す長さ（秒。これより後に出る便は使わない） */
const HORIZON_SEC = 3 * 3600;

/** 所要の計算の決め事。date は代表日、from〜to は出発の時間帯（HH:MM）。detourFactor は徒歩の道なり係数 */
export type TransitWindow = { date: string; from?: string; to?: string; detourFactor?: number };

/** from〜to の TRANSIT_STEP_MIN 分おきの出発（その日の 0 時からの秒） */
function departuresOf(from: string, to: string): number[] {
  const out: number[] = [];
  for (let m = hhmmToMinutes(from); m <= hhmmToMinutes(to); m += TRANSIT_STEP_MIN) out.push(m * 60);
  return out;
}

type Access = { stop: number; sec: number }[];

/** 地点ごとの、歩いて行ける停留所（TRANSIT_ACCESS_MAX_M 以内）と徒歩の秒 */
function accessOf(points: readonly LatLng[], net: TransitNetwork, detour: number): Access[] {
  return points.map((p) =>
    net.grid.near(p, TRANSIT_ACCESS_MAX_M).map((n) => ({ stop: n.index, sec: walkSeconds(n.meters, detour) })),
  );
}

/**
 * 1つの目的地 t への、全部の出発地の所要の平均（秒）を row に書く。出発 τ ごとに「着く時刻 − τ」（待ち・歩きを含む）を
 * 直接歩くのと比べて短いほうをとり、平均する
 */
function fillColumn(
  t: number,
  points: readonly LatLng[],
  access: readonly Access[],
  net: TransitNetwork,
  deps: readonly number[],
  detour: number,
  tripBest: Float64Array,
  out: number[][],
): void {
  const egress = new Float64Array(net.stops.length).fill(Number.POSITIVE_INFINITY);
  for (const a of access[t]!) egress[a.stop] = Math.min(egress[a.stop]!, a.sec);
  const profiles = access[t]!.length > 0 ? profilesTo(net, egress, tripBest) : [];
  const best = new Float64Array(deps.length);
  for (let s = 0; s < points.length; s++) {
    if (s === t) continue;
    const direct = walkSeconds(distanceMeters(points[s]!, points[t]!), detour);
    best.fill(direct);
    for (const a of access[s]!) {
      const prof = profiles[a.stop];
      if (!prof) continue;
      // 出発の早い順に、組の後ろ（出発の早い組）から合わせていく
      let j = prof.length / 2 - 1;
      for (let k = 0; k < deps.length; k++) {
        const need = deps[k]! + a.sec;
        while (j >= 0 && prof[j * 2]! < need) j--;
        if (j < 0) break;
        const v = prof[j * 2 + 1]! - deps[k]!;
        if (v < best[k]!) best[k] = v;
      }
    }
    let sum = 0;
    for (const v of best) sum += v;
    out[s]![t] = sum / deps.length;
  }
}

/**
 * 地点 × 地点の公共交通の所要（秒。代表日 date の from〜to の10分おきの出発の平均。全部歩くほうが早い出発は歩き）。
 * 複数のフィードを1つの網として乗り継ぐ。自分自身は 0
 */
export function transitSeconds(
  points: readonly LatLng[],
  feeds: readonly GtfsFeedData[],
  w: TransitWindow,
): number[][] {
  const from = w.from ?? TRANSIT_FROM_DEFAULT;
  const to = w.to ?? TRANSIT_TO_DEFAULT;
  const detour = w.detourFactor ?? LINE_TRAVEL_DEFAULT.detourFactor;
  const deps = departuresOf(from, to);
  const out = points.map(() => new Array<number>(points.length).fill(0));
  if (deps.length === 0) return out;
  const net = buildNetwork(feeds, w.date, deps[0]!, deps[deps.length - 1]! + HORIZON_SEC, detour);
  const access = accessOf(points, net, detour);
  const tripBest = new Float64Array(net.trips);
  for (let t = 0; t < points.length; t++) fillColumn(t, points, access, net, deps, detour, tripBest, out);
  return out;
}

/** 1つの出発の地点の行から、所要の近い順に TRANSIT_NEAR_K 件を残す（自分自身は除く。秒は整数に丸める） */
export function nearestTransit(from: number, row: readonly number[]): { near: number[]; seconds: number[] } {
  const ok = row.map((_, j) => j).filter((j) => j !== from && Number.isFinite(row[j]!));
  ok.sort((a, b) => row[a]! - row[b]! || a - b);
  const near = ok.slice(0, TRANSIT_NEAR_K);
  return { near, seconds: near.map((j) => Math.round(row[j]!)) };
}

/** フィードのどれかの停留所が、地点のどれかから TRANSIT_ACCESS_MAX_M 以内にあるか（表に使うフィードを選ぶ） */
export function feedNearPoints(feed: Pick<GtfsFeedData, 'stops'>, points: readonly LatLng[]): boolean {
  if (points.length === 0 || feed.stops.length === 0) return false;
  const grid = pointGrid(points);
  return feed.stops.some((s) => grid.near(s, TRANSIT_ACCESS_MAX_M).length > 0);
}

/**
 * 公共交通の所要の表を作る：transitSeconds の全組から、地点ごとに近い順に TRANSIT_NEAR_K 件を残す。
 * feeds は使ったフィード（data）とその出典（meta）。at は作った時刻（ms）
 */
export function buildTransitTable(
  points: readonly LatLng[],
  feeds: readonly { data: GtfsFeedData; meta: TransitFeed }[],
  w: TransitWindow & { at: number },
): TransitTable {
  const from = w.from ?? TRANSIT_FROM_DEFAULT;
  const to = w.to ?? TRANSIT_TO_DEFAULT;
  const all = transitSeconds(
    points,
    feeds.map((f) => f.data),
    { ...w, from, to },
  );
  const table: TransitTable = {
    at: w.at,
    date: w.date,
    from,
    to,
    feeds: feeds.map((f) => f.meta),
    points: [...points],
    near: [],
    seconds: [],
  };
  all.forEach((row, i) => {
    const kept = nearestTransit(i, row);
    table.near.push(kept.near);
    table.seconds.push(kept.seconds);
  });
  return table;
}
