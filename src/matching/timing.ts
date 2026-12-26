// 1人のルートの時刻（contracts/problem.ts の規則の唯一の実装）。solver・evaluate はここを使う
import type { Problem, RouteTiming, StopTiming, TravelMatrix } from '../contracts/problem';
import { chainRoutePoints } from './chain';

/** 浮動小数の誤差の許し（matching・solver・evaluate・reassign・vacancy で同じ値を使う） */
export const EPS = 1e-9;

/**
 * スタッフ staff（problem.staff の添字）の移動の行列（ADR-0116）。移動の分・距離・つながない組は、すべてここから引く
 * （手段の組ごとの行列のうち、その人の ProblemStaff.travel のもの）
 */
export function travelOf(problem: Problem, staff: number): TravelMatrix {
  return problem.travels[problem.staff[staff]!.travel]!;
}

/**
 * 列の区間のうち、つながない組（公共交通で行けない。TravelMatrix.blocked）の番号：k は visits[k] に来る区間、
 * visits.length は最後の訪問から自宅へ帰る区間。無ければ空
 */
export function blockedLegs(problem: Problem, staff: number, visits: ArrayLike<number>): number[] {
  const bl = travelOf(problem, staff).blocked;
  if (!bl || visits.length === 0) return [];
  const out: number[] = [];
  let prev = problem.staff[staff]!.point;
  for (let k = 0; k < visits.length; k++) {
    const at = problem.visits[visits[k]!]!.point;
    if (bl[prev]![at]) out.push(k);
    prev = at;
  }
  if (bl[prev]![problem.staff[staff]!.point]) out.push(visits.length);
  return out;
}

/**
 * t0 以降で、作業 [t, t+duration] が時間帯の1つに収まる最も早い t。無ければ Infinity。
 * slots は開始の順・重なりなし
 */
export function fitStart(slots: { start: number; end: number }[], t0: number, duration: number): number {
  for (const sl of slots) {
    const t = t0 > sl.start ? t0 : sl.start;
    if (t + duration <= sl.end + EPS) return t;
  }
  return Number.POSITIVE_INFINITY;
}

/**
 * 列の最初の訪問の到着の下限：最初の時間帯の開始に自宅を出たときの到着。遠方（出張。solo）の訪問は家を出る時刻を縛らない（ADR-0096）
 */
function firstReady(slots: { start: number }[], travelIn: number, solo: boolean | undefined): number {
  return solo === true ? Number.NEGATIVE_INFINITY : (slots[0]?.start ?? Number.NEGATIVE_INFINITY) + travelIn;
}

/**
 * 遠方（出張。solo）の訪問のある列に、ほかの〈利用者さん〉の訪問があるか（ADR-0096）。length は列の先頭からの長さ
 */
export function soloBroken(problem: Problem, visits: ArrayLike<number>, length = visits.length): boolean {
  if (length < 2) return false;
  const pv = problem.visits;
  const first = pv[visits[0]!]!.clientId;
  let solo = false;
  let mixed = false;
  for (let k = 0; k < length; k++) {
    const v = pv[visits[k]!]!;
    if (v.solo === true) solo = true;
    if (v.clientId !== first) mixed = true;
  }
  return solo && mixed;
}

/**
 * 1人のルートの時刻。strict で時間の違反・遠方（出張）の列に別の〈利用者さん〉（soloBroken）・つながない区間（blockedLegs）があれば null。
 * lenient では違反を記録して続ける（収まる時間帯がなければ max(到着, earliest) に始めたことにする）
 */
export function scheduleRoute(
  problem: Problem,
  staff: number,
  visits: number[],
  mode: 'strict' | 'lenient',
): RouteTiming | null {
  if (mode === 'strict' && soloBroken(problem, visits)) return null;
  const st = problem.staff[staff]!;
  const { minutes: travel, meters: dist, blocked } = travelOf(problem, staff);
  const slots = st.slots;
  const home = st.point;
  const stops: StopTiming[] = [];
  const violations: RouteTiming['violations'] = [];
  let travelMinutes = 0;
  let waitMinutes = 0;
  let meters = 0;
  let prevPoint = home;
  let prevEnd = 0;
  for (let k = 0; k < visits.length; k++) {
    const v = problem.visits[visits[k]!]!;
    // つながない組（公共交通で行けない）は strict では不可。lenient は歩いた見込みで続ける（採点が違反にする）
    if (mode === 'strict' && blocked?.[prevPoint]![v.point]) return null;
    const travelIn = travel[prevPoint]![v.point]!;
    meters += dist[prevPoint]![v.point]!;
    travelMinutes += travelIn;
    // 最初の訪問は、最初の時間帯の開始に自宅を出たときの到着が下限（待ちは0。遠方（出張）は縛らない）
    const ready = k === 0 ? firstReady(slots, travelIn, v.solo) : prevEnd + travelIn;
    const lower = ready > v.earliest ? ready : v.earliest;
    let start = fitStart(slots, lower, v.duration);
    if (start === Number.POSITIVE_INFINITY) {
      if (mode === 'strict') return null;
      violations.push({ visitId: v.id, kind: 'slot' });
      start = lower;
    }
    if (start > v.latest + EPS) {
      if (mode === 'strict') return null;
      violations.push({ visitId: v.id, kind: 'time' });
    }
    const arrival = k === 0 ? start : prevEnd + travelIn;
    const wait = start - arrival;
    waitMinutes += wait;
    const end = start + v.duration;
    stops.push({ visitId: v.id, arrival, start, end, wait, travelIn });
    prevEnd = end;
    prevPoint = v.point;
  }
  if (visits.length > 0) {
    if (mode === 'strict' && blocked?.[prevPoint]![home]) return null;
    travelMinutes += travel[prevPoint]![home]!;
    meters += dist[prevPoint]![home]!;
  }
  return { stops, travelMinutes, waitMinutes, meters, violations };
}

/**
 * strict の scheduleRoute と同じ規則で、ルートの費用（移動分＋待ち分×waitPerMinute＋割当費用）だけを
 * 配列を作らずに求める（solver の差分評価用）。違反・つながない区間があれば Infinity。
 * problem.stay（案B の変更の減点。ADR-0011）があれば、元の担当と違う訪問・元の開始からのずれの点も足す
 * （evaluate の採点には入れない）。problem.chain（続く訪問。ADR-0121）があれば、列の続く訪問の点（chainRoutePoints）も足す
 */
export function routeCost(problem: Problem, staff: number, visits: ArrayLike<number>, length = visits.length): number {
  if (soloBroken(problem, visits, length)) return Number.POSITIVE_INFINITY;
  const st = problem.staff[staff]!;
  const slots = st.slots;
  const home = st.point;
  // 焼きなましの差分評価で何度も呼ぶので、行列は添字で直に引く（travelOf と同じもの）
  const tm = problem.travels[st.travel]!;
  const travel = tm.minutes;
  const blocked = tm.blocked;
  const pv = problem.visits;
  const ac = problem.assignCost;
  let travelMinutes = 0;
  let waitMinutes = 0;
  let assign = 0;
  const stay = problem.stay;
  let stayPoints = 0;
  let prevPoint = home;
  let prevEnd = 0;
  for (let k = 0; k < length; k++) {
    const vi = visits[k]!;
    const v = pv[vi]!;
    if (blocked !== null && blocked[prevPoint]![v.point]) return Number.POSITIVE_INFINITY;
    const travelIn = travel[prevPoint]![v.point]!;
    travelMinutes += travelIn;
    const ready = k === 0 ? firstReady(slots, travelIn, v.solo) : prevEnd + travelIn;
    const lower = ready > v.earliest ? ready : v.earliest;
    const start = fitStart(slots, lower, v.duration);
    if (start > v.latest + EPS) return Number.POSITIVE_INFINITY;
    if (k > 0) waitMinutes += start - (prevEnd + travelIn);
    assign += ac[vi]![staff]!;
    if (stay) {
      const was = stay.staff[vi];
      if (was !== null && was !== undefined && was !== staff) stayPoints += stay.movePoints;
      const at = stay.start[vi];
      if (at !== null && at !== undefined) stayPoints += Math.abs(start - at) * stay.minutePoints;
    }
    prevEnd = start + v.duration;
    prevPoint = v.point;
  }
  if (length > 0) {
    if (blocked !== null && blocked[prevPoint]![home]) return Number.POSITIVE_INFINITY;
    travelMinutes += travel[prevPoint]![home]!;
  }
  const chainPoints = problem.chain ? chainRoutePoints(problem.chain, visits, length) : 0;
  return travelMinutes + waitMinutes * problem.waitPerMinute + assign + stayPoints + chainPoints;
}
