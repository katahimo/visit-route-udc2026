// 実際の便での行き方（乗る停留所・系統・時刻。PRD D503。ADR-0133）の表の形と読み方。表は scripts/build-seed-rides.ts が作る。
// 純粋な関数。時刻はその日の 0 時からの分
import { type LatLng, LINE_TRAVEL_DEFAULT } from '../contracts/documents';
import { distanceMeters } from '../domain/geo';
import { walkSeconds } from './network';

/** 1本の便に乗る区間（walk は前の場所から乗る停留所までの徒歩の分） */
export type RideLeg = { walk: number; route: string; from: string; to: string; dep: number; arr: number };
/** 1つの行き方：leave に出て、legs の便に乗り、最後に egress 分歩いて着く */
export type RideTrip = { leave: number; legs: RideLeg[]; egress: number };

/**
 * 便の表。rides[運行日の種類][出発地 × 地点の数 ＋ 行き先] は、行き方を ';' で区切った文字（出る時刻の順。空は行き方なし）。
 * days は、その種類の便が全部走る日（YYYY-MM-DD）→ 種類の番号。無い日は便を出さない
 */
export type RideTable = {
  /** 作るのに使った時刻表（所要の表 DemoData.transit の feeds と同じ組） */
  feeds: { feedId: string; feedVersion: string }[];
  points: LatLng[];
  routes: string[];
  stops: string[];
  days: Record<string, number>;
  rides: string[][];
};

/** 歩く分（切り上げ） */
export const rideWalkMinutes = (a: LatLng, b: LatLng): number =>
  Math.ceil(walkSeconds(distanceMeters(a, b), LINE_TRAVEL_DEFAULT.detourFactor) / 60);

/** 着いた時刻 */
export const rideArrival = (t: RideTrip): number => (t.legs.at(-1)?.arr ?? t.leave) + t.egress;

/** 1つの組の文字 → 行き方（出る時刻の順） */
export function decodeRides(table: Pick<RideTable, 'routes' | 'stops'>, text: string): RideTrip[] {
  if (text === '') return [];
  return text.split(';').map((one) => {
    const n = one.split(',').map(Number);
    const legs: RideLeg[] = [];
    let at = n[0]!;
    for (let i = 1; i + 6 < n.length; i += 6) {
      const dep = at + n[i + 1]!;
      const arr = dep + n[i + 4]!;
      legs.push({
        walk: n[i]!,
        route: table.routes[n[i + 2]!]!,
        from: table.stops[n[i + 3]!]!,
        to: table.stops[n[i + 5]!]!,
        dep,
        arr,
      });
      at = arr;
    }
    return { leave: n[0]!, legs, egress: n.at(-1)! };
  });
}
