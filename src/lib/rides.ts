// 実際の便での1日の移動（PRD D503。ADR-0133）：公共交通の〈スタッフ〉の区間ごとに、次の訪問に間に合う便のうちいちばん遅く出られるものを
// 便の表（transit/rides）から選び、徒歩・待ち・乗車の区間に分ける。表に無い地点・日は null（平均の所要で見せる）。純粋関数

import type { DemoData } from '../contracts/data';
import type { ClientPlace, LatLng, Place, Staff } from '../contracts/documents';
import { roadPointKey } from '../matching/roads';
import {
  decodeRides,
  type RideLeg,
  type RideTable,
  type RideTrip,
  rideArrival,
  rideWalkMinutes,
} from '../transit/rides';
import { hasLocation } from './common';
import { clockTime } from './dateText';
import { HOME_LABEL } from './mapsLink';
import { homeLegKey } from './routeView';

/** 全部歩くときの上限（分） */
const WALK_ONLY_MAX_MIN = 60;

export type RidePart = { kind: 'walk' | 'wait' | 'ride'; start: number; end: number };
/** 1つの区間の行き方。late は次の訪問の開始に遅れる分（0＝間に合う） */
export type Ride = { leave: number; arrive: number; late: number; legs: RideLeg[]; parts: RidePart[] };
/** 1人の1日：訪問ごとに、前の場所からの行き方（hops）と、最後の訪問から自宅まで（back）。無い区間は null */
export type DayRides = { hops: (Ride | null)[]; back: Ride | null };
/** 1日の訪問（開始の順）。clientId は同じ場所が続くかを見る */
export type RideStop = { start: number; end: number; clientId: string; place: ClientPlace | undefined };

/** 便の表を使えるか（今の所要の表が、便の表と同じ時刻表から作ったものか） */
export const usesRideTable = (data: Pick<DemoData, 'transit'>, t: Pick<RideTable, 'feeds'>): boolean =>
  data.transit?.feeds.length === t.feeds.length &&
  t.feeds.every((f) => data.transit!.feeds.some((g) => g.feedId === f.feedId && g.feedVersion === f.feedVersion));

/** 出る時刻からの徒歩・待ち・乗車の区間 */
function partsOf(t: RideTrip): RidePart[] {
  const out: RidePart[] = [];
  let at = t.leave;
  const push = (kind: RidePart['kind'], end: number) => {
    if (end > at) out.push({ kind, start: at, end });
    at = end;
  };
  for (const l of t.legs) {
    push('walk', at + l.walk);
    push('wait', l.dep);
    push('ride', l.arr);
  }
  push('walk', at + t.egress);
  return out;
}

const rideOf = (t: RideTrip, by: number | null): Ride => ({
  leave: t.leave,
  arrive: rideArrival(t),
  late: by === null ? 0 : Math.max(0, rideArrival(t) - by),
  legs: t.legs,
  parts: partsOf(t),
});

/**
 * after（前の訪問の終わり。無ければいつでも）から by（次の訪問の開始。自宅へ帰るなら null）までの行き方。
 * 間に合うものがあればいちばん遅く出るもの、無ければ（帰りも）いちばん早く着くもの。trips は出る時刻の順
 */
export function chooseRide(
  trips: readonly RideTrip[],
  walkMinutes: number,
  after: number | null,
  by: number | null,
): Ride | null {
  const from = after ?? Number.NEGATIVE_INFINITY;
  const open = trips.filter((t) => t.leave >= from);
  const canWalk = walkMinutes <= WALK_ONLY_MAX_MIN;
  if (by !== null) {
    const walkLeave = by - walkMinutes;
    const last = open.filter((t) => rideArrival(t) <= by).at(-1);
    if (canWalk && walkLeave >= from && (!last || walkLeave >= last.leave))
      return rideOf({ leave: walkLeave, legs: [], egress: walkMinutes }, by);
    if (last) return rideOf(last, by);
  }
  if (after === null) return null;
  const walk: RideTrip[] = canWalk ? [{ leave: after, legs: [], egress: walkMinutes }] : [];
  const first = [...walk, ...open].reduce<RideTrip | null>(
    (best, t) => (!best || rideArrival(t) < rideArrival(best) ? t : best),
    null,
  );
  return first ? rideOf(first, by) : null;
}

/** 1人の1日の行き方（公共交通の人だけ。便の表が効かない日・人は全部 null） */
export function dayRides(
  table: RideTable | null,
  data: Pick<DemoData, 'transit'>,
  date: string,
  staff: Pick<Staff, 'home' | 'travelMode'>,
  stops: readonly RideStop[],
): DayRides {
  const none: DayRides = { hops: stops.map(() => null), back: null };
  const kind = table?.days[date];
  if (!table || kind === undefined || staff.travelMode !== 'TRANSIT' || !usesRideTable(data, table)) return none;
  const index = new Map(table.points.map((p, i) => [roadPointKey(p), i]));
  const at = (p: Place | undefined): { ll: LatLng; i: number } | null => {
    if (!p || !hasLocation(p)) return null;
    const ll = { lat: p.lat, lng: p.lng };
    const i = index.get(roadPointKey(ll));
    return i === undefined ? null : { ll, i };
  };
  const hop = (a: Place | undefined, b: Place | undefined, after: number | null, by: number | null): Ride | null => {
    const [from, to] = [at(a), at(b)];
    if (!from || !to || from.i === to.i) return null;
    const text = table.rides[kind]?.[from.i * table.points.length + to.i] ?? '';
    const ride = chooseRide(decodeRides(table, text), rideWalkMinutes(from.ll, to.ll), after, by);
    // 便が1本も無い組は、行けないか徒歩だけ。徒歩で間に合わなければ、代わりの手段を見せるために空ける
    return ride && text === '' && ride.late > 0 ? null : ride;
  };
  const fixed = (s: RideStop) => s.place?.travelMinutes !== undefined;
  const hops = stops.map((s, i) => {
    const prev = stops[i - 1];
    if (fixed(s) || (prev && (fixed(prev) || prev.clientId === s.clientId))) return null;
    return prev ? hop(prev.place, s.place, prev.end, s.start) : hop(staff.home, s.place, null, s.start);
  });
  const last = stops.at(-1);
  return { hops, back: last && !fixed(last) ? hop(last.place, staff.home, last.end, null) : null };
}

/** 画面に出す1つの区間。key は地図の区間のキーと同じ（来る区間は行き先の訪問 ID、自宅までは homeLegKey） */
export type RideHop = { key: string; from: string; to: string; ride: Ride };

/** 1人の区間の一覧（訪問の順、最後に自宅まで）。行き方の無い区間は入れない。startOf は訪問の開始（分） */
export function rideHops(
  staffId: string,
  visitIds: readonly string[],
  rides: DayRides,
  nameOf: (visitId: string) => string,
  startOf: (visitId: string) => number | undefined,
): RideHop[] {
  const hops = visitIds.flatMap((id, i) => {
    const ride = rides.hops[i];
    const start = startOf(id);
    if (!ride || start === undefined) return [];
    const from = i === 0 ? HOME_LABEL : nameOf(visitIds[i - 1]!);
    return [{ key: id, from, to: `${nameOf(id)}（${clockTime(start)}開始）`, ride }];
  });
  const last = visitIds.at(-1);
  if (!rides.back || last === undefined) return hops;
  return [...hops, { key: homeLegKey(staffId), from: nameOf(last), to: HOME_LABEL, ride: rides.back }];
}

/** 1人の1日のまとめ：乗車の本数（帰りを含む）と、間に合う便の無い区間の数 */
export const rideCounts = (hops: readonly RideHop[]): { boards: number; late: number } => ({
  boards: hops.reduce((n, h) => n + h.ride.legs.length, 0),
  late: hops.filter((h) => h.ride.late > 0).length,
});

/** 間に合う便の無い区間（〈スタッフ〉の順・訪問の順） */
export const lateRides = (byStaff: ReadonlyMap<string, readonly RideHop[]>): { staffId: string; hop: RideHop }[] =>
  [...byStaff].flatMap(([staffId, hops]) => hops.filter((h) => h.ride.late > 0).map((hop) => ({ staffId, hop })));

/**
 * 公共交通で回る人がいるのに、乗る便を1つも出せない日に添える文（便の表に無い日・違う版の時刻表。PRD D506）。
 * 時刻表から作った所要が無いデータでは、もともと便を出さないので添えない
 */
export function noRideText(
  data: Pick<DemoData, 'transit'>,
  moving: readonly Pick<Staff, 'travelMode'>[],
  hasRides: boolean,
): string | null {
  if (!data.transit || hasRides || !moving.some((s) => s.travelMode === 'TRANSIT')) return null;
  return 'この日の乗る便は出せません。公共交通の移動は、時刻表から作った平均の所要（目安）です';
}

/** 便の時刻の出どころ「京都市営バスの時刻表（2026-12-17公開）」（時刻表が2つ以上なら「と」でつなぐ） */
export const rideSourceText = (transit: DemoData['transit']): string =>
  (transit?.feeds ?? [])
    .map((f) => `${f.feedName.replace(/時刻表.*$/, '')}の時刻表（${f.publishedAt}公開）`)
    .join('と');

/** 「9:59 市バス５ 四条河原町 → 10:12 祇園」 */
export const rideLegText = (l: RideLeg): string =>
  `${clockTime(l.dep)} ${l.route} ${l.from} → ${clockTime(l.arr)} ${l.to}`;

/** 「9:52に出発 → 10:24着」（遅れるときは、間に合う便が無いことと遅れる分も） */
export const rideTimeText = (r: Ride): string =>
  `${clockTime(r.leave)}に出発 → ${clockTime(r.arrive)}着${r.late > 0 ? `（間に合う便がありません。${r.late}分遅れます）` : ''}`;
