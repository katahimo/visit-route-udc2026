// 地点どうしの公共交通の所要（秒）と、それを近い順 K 件に絞った表（DemoData.transit）。純粋な関数
import {
  type LatLng,
  LINE_TRAVEL_DEFAULT,
  TRANSIT_FROM_DEFAULT,
  TRANSIT_NEAR_K,
  TRANSIT_TO_DEFAULT,
  TRANSIT_WALK_MAX_MIN,
  type TransitBand,
  type TransitFeed,
  type TransitTable,
} from '../contracts/documents';
import { distanceMeters } from '../domain/geo';
import { hhmmToMinutes } from '../domain/time';
import { pointGrid } from './grid';
import type { GtfsFeedData } from './gtfs';
import { encodeMarks } from './marks';
import { buildNetwork, TRANSIT_ACCESS_MAX_M, type TransitNetwork, walkSeconds } from './network';
import { profilesTo } from './profile';

/** 時間帯ごとの所要を作る時間帯の既定（朝・日中・夕。ADR-0132）。担当表の計算には使わず、移動の診断で時間帯の差を見るだけ */
export const TRANSIT_BANDS_DEFAULT: readonly { from: string; to: string }[] = [
  { from: '07:00', to: '10:00' },
  { from: '10:00', to: '16:00' },
  { from: '16:00', to: '19:00' },
];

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
 * 出発ごとの所要（秒。経路が無ければ Infinity）と直接歩く秒から、組の所要（秒）。出発ごとに経路と直接歩くのの短いほうをとる。
 * 経路が無く直接歩くと walkMax 秒を超える出発は「行けない」で、平均に入れない。半分を超えて行けない組は Infinity（公共交通で行けない。ADR-0116）
 */
export function pairSeconds(bus: ArrayLike<number>, direct: number, walkMax: number): number {
  let sum = 0;
  let n = 0;
  for (let k = 0; k < bus.length; k++) {
    const b = bus[k]!;
    if (b === Number.POSITIVE_INFINITY && direct > walkMax) continue;
    sum += b < direct ? b : direct;
    n++;
  }
  return (bus.length - n) * 2 > bus.length || n === 0 ? Number.POSITIVE_INFINITY : sum / n;
}

/** 1つの目的地 t への、全部の出発地の所要（秒。pairSeconds）を out の列に書く */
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
  const bus = new Float64Array(deps.length);
  const walkMax = TRANSIT_WALK_MAX_MIN * 60;
  for (let s = 0; s < points.length; s++) {
    if (s === t) continue;
    const direct = walkSeconds(distanceMeters(points[s]!, points[t]!), detour);
    bus.fill(Number.POSITIVE_INFINITY);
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
        if (v < bus[k]!) bus[k] = v;
      }
    }
    out[s]![t] = pairSeconds(bus, direct, walkMax);
  }
}

/**
 * 地点 × 地点の公共交通の所要（秒。代表日 date の from〜to の10分おきの出発の平均。全部歩くほうが早い出発は歩き）。
 * 行けない出発（経路が無く、歩くと TRANSIT_WALK_MAX_MIN 分を超える）は平均に入れず、半分を超えて行けない組は Infinity（公共交通で行けない）。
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

/**
 * 1つの出発の地点の行から、所要の近い順に TRANSIT_NEAR_K 件を残す（自分自身・公共交通で行けない組（Infinity）は除く。秒は整数に丸める）。
 * unreachable は公共交通で行けない行き先の印（encodeMarks）
 */
export function nearestTransit(
  from: number,
  row: readonly number[],
): { near: number[]; seconds: number[]; unreachable: string } {
  const ok = row.map((_, j) => j).filter((j) => j !== from && Number.isFinite(row[j]!));
  ok.sort((a, b) => row[a]! - row[b]! || a - b);
  const near = ok.slice(0, TRANSIT_NEAR_K);
  const no = row.map((_, j) => j).filter((j) => j !== from && row[j] === Number.POSITIVE_INFINITY);
  return { near, seconds: near.map((j) => Math.round(row[j]!)), unreachable: encodeMarks(no, row.length) };
}

/** フィードのどれかの停留所が、地点のどれかから TRANSIT_ACCESS_MAX_M 以内にあるか（表に使うフィードを選ぶ） */
export function feedNearPoints(feed: Pick<GtfsFeedData, 'stops'>, points: readonly LatLng[]): boolean {
  if (points.length === 0 || feed.stops.length === 0) return false;
  const grid = pointGrid(points);
  return feed.stops.some((s) => grid.near(s, TRANSIT_ACCESS_MAX_M).length > 0);
}

/**
 * 時間帯ごとの所要の1つ（ADR-0132）：その時間帯の全組の所要 all から、表の本体の near と同じ行き先の秒（公共交通で行けない組は 0）と、
 * 公共交通で行けない行き先の印を作る
 */
export function bandOf(
  band: { from: string; to: string },
  near: readonly number[][],
  all: readonly number[][],
): TransitBand {
  return {
    from: band.from,
    to: band.to,
    seconds: near.map((ks, i) => ks.map((j) => (Number.isFinite(all[i]![j]!) ? Math.round(all[i]![j]!) : 0))),
    unreachable: all.map((row, i) =>
      encodeMarks(
        row.map((_, j) => j).filter((j) => j !== i && row[j] === Number.POSITIVE_INFINITY),
        row.length,
      ),
    ),
  };
}

/**
 * 公共交通の所要の表を作る：transitSeconds の全組から、地点ごとに近い順に TRANSIT_NEAR_K 件を残し、公共交通で行けない組に印を付ける。
 * feeds は使ったフィード（data）とその出典（meta）。at は作った時刻（ms）。bands を渡すと、時間帯ごとの所要（ADR-0132）も作る
 * （行き先は本体の near と共通）
 */
export function buildTransitTable(
  points: readonly LatLng[],
  feeds: readonly { data: GtfsFeedData; meta: TransitFeed }[],
  w: TransitWindow & { at: number; bands?: readonly { from: string; to: string }[] },
): TransitTable {
  const from = w.from ?? TRANSIT_FROM_DEFAULT;
  const to = w.to ?? TRANSIT_TO_DEFAULT;
  const all = transitSeconds(
    points,
    feeds.map((f) => f.data),
    { ...w, from, to },
  );
  const unreachable: string[] = [];
  const table: TransitTable = {
    at: w.at,
    date: w.date,
    from,
    to,
    feeds: feeds.map((f) => f.meta),
    points: [...points],
    near: [],
    seconds: [],
    unreachable,
  };
  all.forEach((row, i) => {
    const kept = nearestTransit(i, row);
    table.near.push(kept.near);
    table.seconds.push(kept.seconds);
    unreachable.push(kept.unreachable);
  });
  if (w.bands && w.bands.length > 0) {
    const data = feeds.map((f) => f.data);
    table.bands = w.bands.map((b) => bandOf(b, table.near, transitSeconds(points, data, { ...w, ...b })));
  }
  return table;
}
