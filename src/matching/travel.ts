// 地点どうしの移動（分）と距離（m）の行列と、移動・遠方（出張）の理由のキーと文（ADR-0093・ADR-0096。PRD D429）
import type { TransitFallback, TravelMode } from '../contracts/codes';
import { type LatLng, LINE_TRAVEL_DEFAULT, type LineTravel, type Staff } from '../contracts/documents';
import type { TravelMatrix } from '../contracts/problem';
import { estimateLeg } from '../domain/geo';
import { type RoadModel, roadMinutes } from './roads';
import type { TransitModel } from './transit';

/**
 * 位置（緯度・経度）が未登録の訪問先・自宅への移動の見込み（分）。位置が無くても担当を組めるように、
 * どこからでもこの分数とみる（ADR-0093。台帳 CSV を読んだだけで地図に置く前でも組める）
 */
export const UNPLACED_TRAVEL_MIN = 30;

/**
 * 移動が間に合わない理由の ruleId（ADR-0096）：その担当がその訪問だけを回っても、勤務の開始に家を出て移動すると
 * 時間の約束に間に合わない（evaluate の explain が担当なしの訪問の理由に出す。可否にはしない）
 */
export const TRAVEL_TOO_FAR_RULE_ID = 'travelTooFar';
/** 移動が間に合わない理由の文の頭（文は travelTooFarLabel） */
export const TRAVEL_TOO_FAR_WORD = '移動が間に合わない';
/** 移動が間に合わない理由の文（片道の分は四捨五入） */
export const travelTooFarLabel = (minutes: number): string =>
  `${TRAVEL_TOO_FAR_WORD}（片道 約${Math.round(minutes)}分）`;

/**
 * 公共交通で行けない理由の ruleId（ADR-0116）：移動手段が公共交通で、公共交通で行けないときの手段が無い人には、公共交通の所要の表で
 * 「公共交通で行けない」組をつながない（evaluate の explain が担当なしの理由に、採点が手で入れた担当の必須の違反に出す）
 */
export const NO_TRANSIT_RULE_ID = 'noTransit';
/** 公共交通で行けない理由の文 */
export const NO_TRANSIT_LABEL = '公共交通で行けない';

/** 遠方（出張）の訪問の日にほかの訪問を並べたときの理由の ruleId（ADR-0096） */
export const FAR_TRIP_RULE_ID = 'farTrip';
/** 遠方（出張）の訪問の日にほかの訪問を並べたときの理由の文 */
export const FAR_TRIP_LABEL = '遠方（出張）の日はほかの訪問を入れません';

/** 手段の組：移動手段と、公共交通なら公共交通で行けないときの手段（ほかの手段では NONE） */
type TravelProfile = { mode: TravelMode; fallback: TransitFallback };

/** 〈スタッフ〉の手段の組（transitFallback が無ければ NONE。公共交通でなければ効かないので NONE にそろえる） */
function profileOf(s: Pick<Staff, 'travelMode' | 'transitFallback'>): TravelProfile {
  return { mode: s.travelMode, fallback: s.travelMode === 'TRANSIT' ? (s.transitFallback ?? 'NONE') : 'NONE' };
}

/** 手段の組の鍵（TravelMatrix.key。'DRIVE'・'TRANSIT:NONE' など） */
export function travelProfileKey(s: Pick<Staff, 'travelMode' | 'transitFallback'>): string {
  const p = profileOf(s);
  return p.mode === 'TRANSIT' ? `${p.mode}:${p.fallback}` : p.mode;
}

type Leg = { minutes: number; meters: number; blocked?: true };

/**
 * 車の区間：道路の所要の表に組があれば、補正した道路の所要と道のり（ADR-0101）。表に残さなかった遠い組は、直線距離からの見積もりと
 * 残した一番遠い組の補正した所要の大きいほう（近い組より遠い組が短く見えないように）。表が無ければ直線距離からの見積もりに
 * 駐車・玄関までの分（line.parkMinutes。PRD D454。ADR-0118）を足す（表があるときの駐車の分は道路の補正 road.parkMinutes）
 */
function driveLeg(a: LatLng, b: LatLng, road: RoadModel | null, line: LineTravel): Leg {
  const leg = estimateLeg(a, b, 'DRIVE', line);
  if (!road) return { minutes: leg.seconds / 60 + (line.parkMinutes ?? 0), meters: leg.meters };
  const onRoad = road.lookup(a, b);
  if (onRoad) return { minutes: roadMinutes(onRoad.seconds, road), meters: Math.round(onRoad.meters) };
  // 表に残さなかった遠い組：残した一番遠い組より短く見積もらない（ADR-0101）
  const far = road.farthest(a);
  if (far)
    return {
      minutes: Math.max(leg.seconds / 60, roadMinutes(far.seconds, road)),
      meters: Math.max(leg.meters, Math.round(far.meters)),
    };
  return { minutes: leg.seconds / 60, meters: leg.meters };
}

/**
 * 車の区間の移動（分）。移動の行列と同じ計り方（道路の表と補正があればそれ、無ければ直線距離の見積もり＋駐車・玄関まで）。
 * 移動の診断で、公共交通と車（駐車込み）を比べるのに使う（PRD D454。ADR-0118）
 */
export function carMinutes(a: LatLng, b: LatLng, road: RoadModel | null, line: LineTravel): number {
  return driveLeg(a, b, road, line).minutes;
}

/** 直線距離からの見積もり（手段の速さ） */
function lineLeg(a: LatLng, b: LatLng, mode: TravelMode, line: LineTravel): Leg {
  const leg = estimateLeg(a, b, mode, line);
  return { minutes: leg.seconds / 60, meters: leg.meters };
}

/**
 * 表で「公共交通で行けない」組（ADR-0116）：公共交通で行けないときの手段で計る。自転車は直線距離からの見積もり、車は車の区間と同じ
 * （道路の表と補正があればそれ）。手段が無ければ、つながない組（blocked）として歩いた見込みを入れる（手で入れた担当の時刻に使う）
 */
function fallbackLeg(a: LatLng, b: LatLng, p: TravelProfile, road: RoadModel | null, line: LineTravel): Leg {
  switch (p.fallback) {
    case 'BICYCLE':
      return lineLeg(a, b, 'BICYCLE', line);
    case 'DRIVE':
      return driveLeg(a, b, road, line);
    case 'NONE':
      return { ...lineLeg(a, b, 'WALK', line), blocked: true };
    default: {
      const _: never = p.fallback;
      return _;
    }
  }
}

/**
 * 公共交通の区間：公共交通の所要の表（GTFS の時刻表。待ち・歩きを含む）に組があればその所要。表で「公共交通で行けない」組は
 * 公共交通で行けないときの手段（fallbackLeg）。表に残さなかった遠い組は、直線距離からの見積もりと残した一番遠い組の所要の大きいほう
 * （道路の表と同じ）。距離は直線距離からの見積もりのまま（交通費の計算は変えない）
 */
function transitLeg(
  a: LatLng,
  b: LatLng,
  p: TravelProfile,
  maps: { road: RoadModel | null; transit: TransitModel },
  line: LineTravel,
): Leg {
  const minutes = busMinutes(a, b, maps.transit, line);
  if (minutes === null) return fallbackLeg(a, b, p, maps.road, line);
  return { minutes, meters: estimateLeg(a, b, 'TRANSIT', line).meters };
}

/**
 * バスの区間の移動（分）。表で「公共交通で行けない」組は null。表に組があればその所要、表に残さなかった遠い組は直線距離からの見積もりと
 * 残した一番遠い組の所要の大きいほう（移動の行列の公共交通の区間と同じ計り方）。車が要る訪問の札で、車（carMinutes）と比べるのに使う（ADR-0131）
 */
export function busMinutes(a: LatLng, b: LatLng, transit: TransitModel, line: LineTravel): number | null {
  if (transit.unreachable(a, b)) return null;
  const seconds = transit.lookup(a, b);
  if (seconds !== null) return seconds / 60;
  const far = transit.farthest(a);
  return Math.max(estimateLeg(a, b, 'TRANSIT', line).seconds, far ?? 0) / 60;
}

/** 表（取っていなければ null）と直線距離からの見積もりの係数 */
type Maps = { road: RoadModel | null; transit: TransitModel | null; line: LineTravel };
/** 地点：位置（未登録は null）と手で決めた移動時間（片道・分。無ければ null） */
type End = { at: LatLng | null; fixed: number | null };

/**
 * 2地点の移動（分）と距離（m）。fixed は手で決めた移動時間（片道・分。ADR-0096）で、どちらかにあれば距離の計算ではなくそれを使う
 * （両方にあれば長いほう。距離は 0 m＝交通費に入れない）。位置が未登録の側があれば UNPLACED_TRAVEL_MIN 分・0 m（ADR-0093）。
 * 車の区間は道路の所要の表（driveLeg）、公共交通の区間は公共交通の所要の表（transitLeg）を、取ってあれば使う。
 * 表が無い・表に無い地点は直線距離からの見積もり
 */
function legOf(a: End, b: End, p: TravelProfile, maps: Maps): Leg {
  if (a.fixed !== null || b.fixed !== null) return { minutes: Math.max(a.fixed ?? 0, b.fixed ?? 0), meters: 0 };
  if (!a.at || !b.at) return { minutes: UNPLACED_TRAVEL_MIN, meters: 0 };
  if (p.mode === 'DRIVE') return driveLeg(a.at, b.at, maps.road, maps.line);
  if (p.mode === 'TRANSIT' && maps.transit)
    return transitLeg(a.at, b.at, p, { road: maps.road, transit: maps.transit }, maps.line);
  return lineLeg(a.at, b.at, p.mode, maps.line);
}

/** 1つの手段の組で、全部の区間を計った行列 */
function matrixOf(
  ends: readonly End[],
  keys: readonly string[],
  key: string,
  p: TravelProfile,
  maps: Maps,
): TravelMatrix {
  const P = ends.length;
  const minutes: number[][] = [];
  const meters: number[][] = [];
  let blocked: boolean[][] | null = null;
  for (let i = 0; i < P; i++) {
    const tr = new Array<number>(P).fill(0);
    const me = new Array<number>(P).fill(0);
    for (let j = 0; j < P; j++) {
      if (i === j || keys[i] === keys[j]) continue;
      const leg = legOf(ends[i]!, ends[j]!, p, maps);
      tr[j] = leg.minutes;
      me[j] = leg.meters;
      if (leg.blocked) {
        blocked ??= ends.map(() => new Array<boolean>(P).fill(false));
        blocked[i]![j] = true;
      }
    }
    minutes.push(tr);
    meters.push(me);
  }
  return { key, minutes, meters, blocked };
}

/**
 * 地点どうしの移動（分）と距離（m）の行列（地点は先に自宅、続いて訪問先）。keys は地点の鍵で、同じ鍵なら位置が未登録でも 0 分。
 * fixed は地点ごとの手で決めた移動時間（片道・分。自宅・決めていない訪問先は null）。
 * road は道路の所要の表（ADR-0101。取っていなければ null）：車の区間（車の人と、公共交通で行けないときに車の人）に使う。
 * transit は公共交通の所要の表（作っていなければ null）：公共交通の人の区間に使う。line は直線距離からの見積もりの係数。
 *
 * 手段の組（移動手段と、公共交通なら公共交通で行けないときの手段）ごとに行列を1つ作り、その組の人の区間（自宅が絡む区間も訪問先どうしも）を
 * その人の手段で計る（ADR-0116。前は訪問先どうしを事業所の多数決の手段で計っていた）。staffTravel[i] は staffDocs[i] の行列の添字で、
 * 同じ組の人は同じ行列を共有する（組は多くても数個なので、行列も数個）。担当の決まらない計算は無い（どの計算も担当の行列を引く。
 * 点数の下限は担当できる人の行列の最小を使う。evaluate の normalize）
 */
export function travelMatrices(
  places: (LatLng | null)[],
  fixed: (number | null)[],
  keys: string[],
  staffDocs: Pick<Staff, 'travelMode' | 'transitFallback'>[],
  road: RoadModel | null = null,
  transit: TransitModel | null = null,
  line: LineTravel = LINE_TRAVEL_DEFAULT,
): { travels: TravelMatrix[]; staffTravel: number[] } {
  const ends = places.map((at, i) => ({ at: at ?? null, fixed: fixed[i] ?? null }));
  const maps: Maps = { road, transit, line };
  const travels: TravelMatrix[] = [];
  const byKey = new Map<string, number>();
  const staffTravel = staffDocs.map((s) => {
    const key = travelProfileKey(s);
    let at = byKey.get(key);
    if (at === undefined) {
      at = travels.length;
      byKey.set(key, at);
      travels.push(matrixOf(ends, keys, key, profileOf(s), maps));
    }
    return at;
  });
  return { travels, staffTravel };
}
