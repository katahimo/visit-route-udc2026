// 乗り継ぎの道すじ（PRD D505。ADR-0136）：1つの行き方を、地図に描く徒歩・乗車の線と、乗り降りする停留所にする。純粋関数
import type { LatLng } from '../contracts/documents';
import { roadPointKey } from '../matching/roads';
import { decodeLine, pointEnd, type RidePathTable, rideKey, stopEnd, walkKey } from '../transit/ridePaths';
import type { RideTable } from '../transit/rides';
import type { Ride } from './rides';

/** 道すじの出典（CC BY 4.0：加工したことを書く） */
export const RIDE_PATH_CREDIT = '道すじ：国土数値情報（国土交通省）を加工';

export type HopPath = {
  parts: { kind: 'walk' | 'ride'; points: LatLng[] }[];
  /** 乗り降りする停留所（通る順。同じ停留所で乗り換えるときは1つ） */
  stops: (LatLng & { name: string })[];
};

/** 行き方 → 道すじ。表に無い区間が1つでもあれば null（今までどおり直線で結ぶ） */
export type FindHopPath = (from: LatLng, to: LatLng, ride: Ride) => HopPath | null;

const indexOf = (names: readonly string[]) => new Map(names.map((n, i) => [n, i]));

/** 2つの表から、道すじを引く関数を作る。違う便の表から作った道すじの表なら null */
export function hopPathFinder(table: RideTable, paths: RidePathTable): FindHopPath | null {
  if (JSON.stringify(table.feeds) !== JSON.stringify(paths.feeds)) return null;
  const [routes, stops, points] = [
    indexOf(table.routes),
    indexOf(table.stops),
    indexOf(table.points.map(roadPointKey)),
  ];
  const lineOf = (i: number | undefined): LatLng[] | null => {
    const text = i === undefined ? undefined : paths.lines[i];
    return text === undefined ? null : decodeLine(text);
  };
  const walkOf = (a: string, b: string): LatLng[] | null => {
    const { key, reversed } = walkKey(a, b);
    const line = lineOf(paths.walks[key]);
    return line && reversed ? line.reverse() : line;
  };
  return (from, to, ride) => {
    const [start, goal] = [points.get(roadPointKey(from)), points.get(roadPointKey(to))];
    if (start === undefined || goal === undefined) return null;
    const out: HopPath = { parts: [], stops: [] };
    const walk = (a: string, b: string): boolean => {
      if (a === b) return true;
      const line = walkOf(a, b);
      if (line) out.parts.push({ kind: 'walk', points: line });
      return line !== null;
    };
    let end = pointEnd(start);
    for (const l of ride.legs) {
      const [route, a, b] = [routes.get(l.route), stops.get(l.from), stops.get(l.to)];
      if (route === undefined || a === undefined || b === undefined || !walk(end, stopEnd(a))) return null;
      const line = lineOf(paths.rides[rideKey(route, a, b)]);
      if (!line) return null;
      out.parts.push({ kind: 'ride', points: line });
      for (const [name, at] of [
        [l.from, line[0]!],
        [l.to, line.at(-1)!],
      ] as const)
        if (out.stops.at(-1)?.name !== name) out.stops.push({ ...at, name });
      end = stopEnd(b);
    }
    return walk(end, pointEnd(goal)) ? out : null;
  };
}
