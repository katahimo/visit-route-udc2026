// 1つの目的地への時刻表の探索（Connection Scan Algorithm の到着側からの profile 版）。純粋な関数
// 接続を出発の遅い順に1回なめ、停留所ごとに「この時刻に出れば目的地にこの時刻に着く」の組（よりよいものだけ）を作る。
// 1回で全部の停留所・全部の出発時刻の答えが出るので、地点 × 出発時刻ごとに探し直さない
import type { TransitNetwork } from './network';

/**
 * 停留所ごとの組（平らな配列 [出発0, 着く0, 出発1, 着く1, …]。出発も着くも、後ろほど早い）。
 * 組の無い停留所は undefined（その停留所からは目的地へ行けない）
 */
export type Profiles = (number[] | undefined)[];

/** 組から、時刻 t 以降に出て一番早く着く時刻（無ければ Infinity）。t 以降の出発は先頭からの並びなので、その最後 */
export function arrivalFrom(prof: readonly number[] | undefined, t: number): number {
  if (!prof) return Number.POSITIVE_INFINITY;
  // 出発 ≥ t の組の数を二分探索で数える
  let lo = 0;
  let hi = prof.length / 2;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (prof[mid * 2]! >= t) lo = mid + 1;
    else hi = mid;
  }
  return lo === 0 ? Number.POSITIVE_INFINITY : prof[lo * 2 - 1]!;
}

/** 組を足す（出発の遅い順に来る。今の一番早い組より早く着くときだけ足し、同じ出発なら置き換える） */
function addPair(profiles: Profiles, stop: number, dep: number, arr: number): void {
  const prof = profiles[stop];
  if (!prof) {
    profiles[stop] = [dep, arr];
    return;
  }
  const n = prof.length;
  if (arr >= prof[n - 1]!) return;
  if (prof[n - 2] === dep) prof[n - 1] = arr;
  else prof.push(dep, arr);
}

/**
 * 目的地への組を作る。egress[s] は停留所 s で降りて目的地まで歩く秒（歩けなければ Infinity）。
 * tripBest は便の数の長さの作業用の配列（中身は書き換える）
 */
export function profilesTo(net: TransitNetwork, egress: Float64Array, tripBest: Float64Array): Profiles {
  const profiles: Profiles = new Array(net.stops.length);
  tripBest.fill(Number.POSITIVE_INFINITY);
  const C = net.dep.length;
  for (let c = 0; c < C; c++) {
    const to = net.to[c]!;
    const arr = net.arr[c]!;
    // 乗ったまま行く
    let best = tripBest[net.trip[c]!]!;
    if (net.alight[c]) {
      // 降りて歩く
      const walk = arr + egress[to]!;
      if (walk < best) best = walk;
      // 降りて乗り換える（同じ停留所と、近くの停留所まで歩いて）
      for (let x = net.xStart[to]!; x < net.xStart[to + 1]!; x++) {
        const v = arrivalFrom(profiles[net.xTo[x]!], arr + net.xSec[x]!);
        if (v < best) best = v;
      }
    }
    if (best === Number.POSITIVE_INFINITY) continue;
    tripBest[net.trip[c]!] = best;
    if (net.board[c]) addPair(profiles, net.from[c]!, net.dep[c]!, best);
  }
  return profiles;
}
