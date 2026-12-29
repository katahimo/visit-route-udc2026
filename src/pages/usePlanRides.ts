// 日の予定の実際の便（PRD D503・D504。ADR-0133・ADR-0135）：〈スタッフ〉ごとの行き方と区間の一覧、横棒・時間軸の移動を押して出す吹き出しの開け閉め
import { useEffect, useMemo, useState } from 'react';
import type { RidePress } from '../components/dayLines';
import { useRidePaths, useRideTable } from '../components/useRideTable';
import type { useRouteSelection } from '../components/useRouteSelection';
import type { LatLng } from '../contracts/documents';
import { own } from '../lib/common';
import { type HopPath, hopPathFinder } from '../lib/ridePaths';
import { type DayRides, dayRides, noRideText, type RideHop, rideHops } from '../lib/rides';
import type { PlanData } from './usePlanData';
import { PLAN_SET } from './usePlanNav';

/** 〈スタッフ〉ごとの行き方（行き方が1つも無い人は入れない） */
export function useDayRides(date: string, d: PlanData): ReadonlyMap<string, DayRides> {
  const table = useRideTable(d.data);
  const { data, routes, columns, explained, staffById, visitById, clientById } = d;
  return useMemo(() => {
    const out = new Map<string, DayRides>();
    if (!table) return out;
    for (const sid of columns) {
      const staff = staffById.get(sid);
      const stops = (own(routes, sid) ?? []).flatMap((id) => {
        const t = explained.get(id)?.timing;
        const clientId = visitById.get(id)?.clientId;
        return t && clientId ? [{ start: t.start, end: t.end, clientId, place: clientById.get(clientId)?.place }] : [];
      });
      if (!staff || stops.length !== (own(routes, sid) ?? []).length) continue;
      const rides = dayRides(table, data, date, staff, stops);
      if (rides.back || rides.hops.some((r) => r !== null)) out.set(sid, rides);
    }
    return out;
  }, [table, data, date, routes, columns, explained, staffById, visitById, clientById]);
}

/** 乗る便を出せない日の文（PRD D506）。便の表を読んでいるあいだは出さない */
export function useNoRideNote(d: PlanData, rides: ReadonlyMap<string, DayRides>): string | null {
  const table = useRideTable(d.data);
  if (table === undefined) return null;
  const moving = d.columns.flatMap((sid) =>
    (own(d.routes, sid)?.length ?? 0) > 0 ? (d.staffById.get(sid) ?? []) : [],
  );
  return noRideText(d.data, moving, rides.size > 0);
}

/** 〈スタッフ〉ごとの区間の一覧（列の順） */
export function useRideHops(
  d: PlanData,
  rides: ReadonlyMap<string, DayRides>,
): ReadonlyMap<string, readonly RideHop[]> {
  const { routes, visitById, clientById, explained } = d;
  return useMemo(() => {
    const nameOf = (id: string) => `${clientById.get(visitById.get(id)?.clientId ?? '')?.displayName ?? '（不明）'}様`;
    const startOf = (id: string) => explained.get(id)?.timing?.start;
    return new Map([...rides].map(([sid, r]) => [sid, rideHops(sid, own(routes, sid) ?? [], r, nameOf, startOf)]));
  }, [rides, routes, visitById, clientById, explained]);
}

/** 選んだ〈スタッフ〉1人の乗り継ぎの道すじ（PRD D505）。全員を見ているとき・便の出ない人は undefined（直線で結ぶ） */
export function useHopPaths(
  d: PlanData,
  hops: ReadonlyMap<string, readonly RideHop[]>,
  focusStaff: string | null,
): ((legKey: string, from: LatLng, to: LatLng) => HopPath | null) | undefined {
  const own = focusStaff ? hops.get(focusStaff) : undefined;
  const table = useRideTable(d.data);
  const paths = useRidePaths(own !== undefined);
  const find = useMemo(() => (table && paths ? hopPathFinder(table, paths) : null), [table, paths]);
  return useMemo(() => {
    if (!own || !find) return undefined;
    return (key, from, to) => {
      const hop = own.find((h) => h.key === key);
      return hop ? find(from, to, hop.ride) : null;
    };
  }, [own, find]);
}

type OpenRide = Parameters<RidePress>[0];

/**
 * 乗る便の吹き出し（同時に1つ）。移動を押すと吹き出しを出し、その人を選んで地図の区間を強調する。
 * 出したまま同じ移動を押すと、閉じて強調も外す。区間が無くなったら（日付・担当が変わった）閉じる
 */
export function useRidePop(hops: ReadonlyMap<string, readonly RideHop[]>, sel: ReturnType<typeof useRouteSelection>) {
  const [open, setOpen] = useState<OpenRide | null>(null);
  const hop = open ? hops.get(open.staffId)?.find((h) => h.key === open.key) : undefined;
  const gone = open !== null && !hop;
  useEffect(() => {
    if (gone) setOpen(null);
  }, [gone]);
  const press: RidePress = (x) => {
    const leg = { id: x.key, set: PLAN_SET };
    const same = open?.key === x.key && open.anchorId === x.anchorId;
    if (same === sel.isLeg(leg)) sel.toggleLeg(leg);
    setOpen(same ? null : x);
  };
  return { shown: open && hop ? { ...open, hop } : null, press, close: () => setOpen(null) };
}
