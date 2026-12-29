// 実際の便の表（PRD D503）と道すじの表（PRD D505）を、使うときに1回だけ読む（大きいので最初の読み込みに入れない）。読めるまでは undefined、使えないデータでは null
import { useEffect, useState } from 'react';
import type { DemoData } from '../contracts/data';
import { usesRideTable } from '../lib/rides';
import type { RidePathTable } from '../transit/ridePaths';
import type { RideTable } from '../transit/rides';

/** 便の表のあるフィード（src/seed/ridesKyoto.json） */
const FEED_ID = 'Kyoto_City_Bus_GTFS';

/** 1回だけ読む。読めなければ null（平均の所要・直線で見せる）で、次に開いたときに読み直す */
function once<T>(read: () => Promise<T>): () => Promise<T | null> {
  let loading: Promise<T | null> | null = null;
  return () => {
    loading ??= read().catch(() => {
      loading = null;
      return null;
    });
    return loading;
  };
}
const loadRides = once(() => import('../seed/ridesKyoto.json').then((m) => m.default as RideTable));
const loadPaths = once(() => import('../seed/ridePathsKyoto.json').then((m) => m.default as RidePathTable));

/** wanted になったら読む（読めるまで undefined、読まない・読めないときは null） */
function useLoaded<T>(load: () => Promise<T | null>, wanted: boolean): T | null | undefined {
  const [table, setTable] = useState<T | null>();
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    void load().then((t) => {
      if (live) setTable(t);
    });
    return () => {
      live = false;
    };
  }, [load, wanted]);
  return wanted ? table : null;
}

export function useRideTable(data: Pick<DemoData, 'transit'>): RideTable | null | undefined {
  const table = useLoaded(loadRides, data.transit?.feeds.some((f) => f.feedId === FEED_ID) ?? false);
  return table && !usesRideTable(data, table) ? null : table;
}

/** 乗り継ぎの道すじの表（PRD D505）。便の出る人を選んだときに読む */
export const useRidePaths = (wanted: boolean): RidePathTable | null | undefined => useLoaded(loadPaths, wanted);
