// 実際の便の表（PRD D503。ADR-0133）の作り方：地点の組 × 着く期限 ごとに「いちばん遅く出られる行き方」を求めて、小さな文字にまとめる。
// build-seed-rides.ts とテスト（src/transit/rideTable.test.ts）が使う。画面では作らない。時刻はその日の 0 時からの分
import type { LatLng } from '../../src/contracts/documents';
import { distanceMeters } from '../../src/domain/geo';
import { TRANSIT_ACCESS_MAX_M, TRANSIT_TRANSFER_MAX_M } from '../../src/transit';
import type { GtfsFeedData } from '../../src/transit/gtfs';
import { type RideTable, rideWalkMinutes } from '../../src/transit/rides';

/** 乗る前に停留所に着いておく分（早発・歩く速さの差の余裕） */
const RIDE_BOARD_MARGIN_MIN = 2;
/** 乗換1回を、これだけ早く出るのと同じ重さとみる（数分しか違わないなら乗換の少ない行き方を選ぶ） */
const TRANSFER_PENALTY_MIN = 4;

type Conn = {
  dep: number;
  arr: number;
  from: number;
  to: number;
  trip: number;
  board: boolean;
  alight: boolean;
};
/** 停留所 c.from で便に乗り、exit で降りる。next があれば walk 分歩いて乗り換える。無ければ egress 分歩いて着く */
type Label = { board: Conn; exit: Conn; next: Label | null; walk: number; fin: number };
type Near = { stop: number; walk: number };

const minute = (sec: number): number => Math.floor(sec / 60);

/** 走る便（trips の番号）の接続を、出発の遅い順に並べる（後ろから探す） */
function connections(feed: GtfsFeedData, trips: readonly number[], from: number, to: number): Conn[] {
  const out: Conn[] = [];
  for (const trip of trips) {
    const times = feed.trips[trip]!.times;
    for (let i = 0; i + 1 < times.length; i++) {
      const a = times[i]!;
      const b = times[i + 1]!;
      const c = { dep: minute(a.dep), arr: minute(b.arr), from: a.stop, to: b.stop, trip };
      if (c.dep >= from && c.arr <= to && c.arr >= c.dep) out.push({ ...c, board: a.board, alight: b.alight });
    }
  }
  return out.reverse().sort((x, y) => y.dep - x.dep || y.arr - x.arr);
}

/** 降りた停留所から乗り換えられる行き方のうち、早く着くもの（同じなら歩きの短いもの） */
function transferOf(c: Conn, near: readonly Near[], labels: readonly (Label | undefined)[]) {
  let best: { next: Label; walk: number } | null = null;
  for (const n of near) {
    const l = labels[n.stop];
    if (!l || l.board.trip === c.trip || l.board.dep < c.arr + n.walk + RIDE_BOARD_MARGIN_MIN) continue;
    if (!best || l.fin < best.next.fin || (l.fin === best.next.fin && n.walk < best.walk))
      best = { next: l, walk: n.walk };
  }
  return best;
}

type Exit = Omit<Label, 'board'>;

const transfersIn = (l: Label): number => (l.next ? 1 + transfersIn(l.next) : 0);
/** 乗り方の比べ方：乗る時刻の遅さ（乗換は TRANSFER_PENALTY_MIN 分ぶん不利にみる） */
const worthOf = (l: Label): number => l.board.dep - transfersIn(l) * TRANSFER_PENALTY_MIN;

/** 期限 by までに着ける、停留所ごとのいちばん遅い乗り方（Connection Scan Algorithm を期限から逆にたどる） */
function labelsTo(
  conns: readonly Conn[],
  egress: ReadonlyMap<number, number>,
  near: readonly (readonly Near[])[],
  by: number,
): (Label | undefined)[] {
  const labels: (Label | undefined)[] = [];
  const exits = new Map<number, Exit>();
  for (const c of conns) {
    if (c.arr > by) continue;
    if (c.alight) {
      const now = exits.get(c.trip);
      const walk = egress.get(c.to);
      const fin = walk === undefined ? Number.POSITIVE_INFINITY : c.arr + walk;
      if (walk !== undefined && fin <= by && (!now || now.next || fin < now.fin)) {
        exits.set(c.trip, { exit: c, next: null, walk, fin });
      } else if (!now) {
        const x = transferOf(c, near[c.to]!, labels);
        if (x) exits.set(c.trip, { exit: c, next: x.next, walk: x.walk, fin: x.next.fin });
      }
    }
    const exit = exits.get(c.trip);
    if (!exit || !c.board) continue;
    // 同じ停留所では、乗換の少ない便を数分ぶん有利にみて選ぶ
    const label = { board: c, ...exit };
    const now = labels[c.from];
    if (!now || worthOf(label) > worthOf(now)) labels[c.from] = label;
  }
  return labels;
}

/** 出発地から歩ける停留所のうち、いちばん遅く出られる乗り方（比べ方は worthOf） */
function bestStart(access: readonly Near[], labels: readonly (Label | undefined)[]) {
  let best: { label: Label; walk: number; leave: number; worth: number } | null = null;
  for (const a of access) {
    const label = labels[a.stop];
    if (!label) continue;
    const leave = label.board.dep - RIDE_BOARD_MARGIN_MIN - a.walk;
    const worth = worthOf(label) - a.walk;
    if (!best || worth > best.worth) best = { label, walk: a.walk, leave, worth };
  }
  return best;
}

/** 名前を番号にする（表に1回だけ書く） */
function indexer() {
  const list: string[] = [];
  const at = new Map<string, number>();
  return {
    list,
    of(name: string): number {
      const i = at.get(name) ?? list.push(name) - 1;
      at.set(name, i);
      return i;
    },
  };
}

/** 行き方を数の列にする：出る時刻、（徒歩・乗るまで・系統・乗る停留所・乗車・降りる停留所）×便、最後の徒歩 */
function encode(
  start: { label: Label; walk: number; leave: number },
  routeOf: (trip: number) => number,
  stopOf: (s: number) => number,
) {
  const out = [start.leave];
  let at = start.leave;
  let walk = start.walk;
  for (let l: Label | null = start.label; l; l = l.next) {
    out.push(
      walk,
      l.board.dep - at,
      routeOf(l.board.trip),
      stopOf(l.board.from),
      l.exit.arr - l.board.dep,
      stopOf(l.exit.to),
    );
    at = l.exit.arr;
    walk = l.walk;
  }
  return [...out, walk].join(',');
}

export type RideBuild = {
  feedId: string;
  points: readonly LatLng[];
  /** 求める組（出発地・行き先の番号） */
  wanted: (from: number, to: number) => boolean;
  /** 運行日の種類ごとの便（どの日も全部走る運行だけ） */
  services: readonly ReadonlySet<string>[];
  days: Record<string, number>;
  routeName: (tripId: string) => string;
  /** 着く期限の範囲と間（分） */
  from: number;
  to: number;
  step: number;
};

/** 便の表を作る（scripts/build-seed-rides.ts が使う。画面では作らない） */
export function buildRideTable(feed: GtfsFeedData, o: RideBuild): RideTable {
  const nearStops = (p: LatLng, max: number): Near[] =>
    feed.stops.flatMap((s, stop) => (distanceMeters(p, s) <= max ? [{ stop, walk: rideWalkMinutes(p, s) }] : []));
  const access = o.points.map((p) => nearStops(p, TRANSIT_ACCESS_MAX_M));
  const near = feed.stops.map((s) => nearStops(s, TRANSIT_TRANSFER_MAX_M));
  const routes = indexer();
  const stops = indexer();
  const routeOf = (trip: number) => routes.of(o.routeName(feed.trips[trip]!.id));
  const stopOf = (s: number) => stops.of(feed.stops[s]!.name);
  const rides = o.services.map((on) => {
    const trips = feed.trips.flatMap((t, i) => (on.has(t.serviceId) ? [i] : []));
    const conns = connections(feed, trips, o.from - 180, o.to);
    const cells = o.points.flatMap(() => o.points.map(() => new Set<string>()));
    o.points.forEach((_, to) => {
      const egress = new Map(access[to]!.map((a) => [a.stop, a.walk]));
      for (let by = o.from; by <= o.to; by += o.step) {
        const labels = labelsTo(conns, egress, near, by);
        o.points.forEach((p, from) => {
          if (from === to || !o.wanted(from, to)) return;
          const start = bestStart(access[from]!, labels);
          // 歩くほうが遅く出られる行き方は残さない（歩きは使うときに計算する）
          if (start && start.leave > by - rideWalkMinutes(p, o.points[to]!)) {
            cells[from * o.points.length + to]!.add(encode(start, routeOf, stopOf));
          }
        });
      }
    });
    return cells.map((c) => [...c].join(';'));
  });
  return {
    feedId: o.feedId,
    feedVersion: feed.version ?? '',
    points: o.points.map((p) => ({ lat: p.lat, lng: p.lng })),
    routes: routes.list,
    stops: stops.list,
    days: o.days,
    rides,
  };
}
