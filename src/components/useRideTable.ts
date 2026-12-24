// 実際の便の表（PRD D503）を、使うときに1回だけ読む（大きいので最初の読み込みに入れない）。読めるまで・使えないデータでは null
import { useEffect, useState } from 'react';
import type { DemoData } from '../contracts/data';
import { usesRideTable } from '../lib/rides';
import type { RideTable } from '../transit/rides';

/** 便の表のあるフィード（src/seed/ridesKyoto.json） */
const FEED_ID = 'Kyoto_City_Bus_GTFS';
let loading: Promise<RideTable | null> | null = null;
const load = () => {
  // 読めなければ平均の所要で見せる。次に開いたときに読み直す
  loading ??= import('../seed/ridesKyoto.json').then(
    (m) => m.default as RideTable,
    () => {
      loading = null;
      return null;
    },
  );
  return loading;
};

export function useRideTable(data: Pick<DemoData, 'transit'>): RideTable | null {
  const [table, setTable] = useState<RideTable | null>(null);
  const wanted = data.transit?.feeds.some((f) => f.feedId === FEED_ID) ?? false;
  useEffect(() => {
    if (!wanted) return;
    let live = true;
    void load().then((t) => {
      if (live) setTable(t);
    });
    return () => {
      live = false;
    };
  }, [wanted]);
  return wanted && table && usesRideTable(data, table) ? table : null;
}
