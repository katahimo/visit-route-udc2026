// 公共交通で回れる訪問・車が要る訪問（PRD D499。ADR-0131）：今の担当表（その月の訪問の担当と開始の順）の区間
// （自宅→訪問→…→自宅）を、バスの所要（公共交通の所要の表）と車の所要（駐車・玄関までを含む。比べの基準）で比べ、
// ◎ 公共交通で十分・△ 公共交通だと遅い・× 公共交通で行けない の3段に分けて、月の数・地区ごと・訪問先ごとに数える。
// 車の所要は比べの基準として使うだけ（車に替えた負担の合計は出さない）。純粋関数（データは書き換えない・外へ送らない）
import type { DemoData } from '../contracts/data';
import type { LatLng, Place } from '../contracts/documents';
import { roadModelOf, roadPointKey } from '../matching/roads';
import { transitModelOf } from '../matching/transit';
import { busMinutes, carMinutes } from '../matching/travel';
import { hasLocation } from './common';
import { activeDayVisits } from './dayPlan';
import { areaName } from './transitDiagnosis';
import { monthDates } from './ym';

/** 区間の段：公共交通で十分／公共交通だと遅い／公共交通で行けない */
export type NeedLevel = 'bus' | 'slow' | 'none';
export const NEED_LEVELS: readonly NeedLevel[] = ['bus', 'slow', 'none'];
export const NEED_MARK: Record<NeedLevel, string> = { bus: '◎', slow: '△', none: '×' };
export const NEED_LABEL: Record<NeedLevel, string> = {
  bus: '公共交通で十分',
  slow: '公共交通だと遅い',
  none: '公共交通で行けない',
};

/**
 * 「公共交通で十分」とみる、バスの所要が車（駐車・玄関までを含む）を上回る分の上限（分）。これを超えると「公共交通だと遅い」。
 * 訪問の予定は15分刻みで組むことが多く、市バスの日中の多くの系統の間隔もおおむね15分以内なので、1便の待ち・予定の1刻み分の差は
 * 組み方で吸収できるとみる（ADR-0131）
 */
export const SLOW_GAP_MINUTES = 15;

/** 段ごとの区間の数 */
export type NeedCount = Record<NeedLevel, number>;

/** 地区ごと（地区は移動の診断の地区と同じ。名前を含めない） */
export type NeedArea = { area: string; count: NeedCount };
/** 訪問先（〈利用者さん〉）ごと。名前は画面の中だけ */
export type NeedClient = { clientId: string; name: string; area: string; count: NeedCount };

export type CarNeed = {
  ym: string;
  /** 月の区間の数（段ごと） */
  legs: NeedCount;
  /** 地区ごと（△×の割合の高い順、同じなら区間の多い順・名前の順） */
  areas: NeedArea[];
  /** 訪問先ごと（△×の多い順、同じなら×の多い順・名前の順） */
  clients: NeedClient[];
  /** 比べた区間のある〈スタッフ〉の数 */
  staff: number;
  /** 比べなかった区間の数（位置が無い・移動時間を手で決めた・時刻表の表に無い地点） */
  skipped: number;
  /** 担当の決まっていない訪問の数（担当なし・利用中でない〈スタッフ〉の担当。区間を作らない） */
  unassigned: number;
  /** 車の所要に含めた駐車・玄関までの分（道路の表があれば道路の補正、無ければ直線の見積もりの値） */
  parkMinutes: number;
};

const zero = (): NeedCount => ({ bus: 0, slow: 0, none: 0 });

/** 区間の数の合計 */
export const needTotal = (c: NeedCount): number => c.bus + c.slow + c.none;
/** △×の数 */
export const needCar = (c: NeedCount): number => c.slow + c.none;
/** △×の割合（0〜1。区間が無ければ null） */
export const needCarRate = (c: NeedCount): number | null => {
  const n = needTotal(c);
  return n === 0 ? null : needCar(c) / n;
};

/** 区間の段（bus は表で行けなければ null、car は駐車・玄関までを含む車の所要。どちらも分） */
export function needLevelOf(bus: number | null, car: number): NeedLevel {
  if (bus === null) return 'none';
  return bus - car <= SLOW_GAP_MINUTES ? 'bus' : 'slow';
}

type Input = Pick<DemoData, 'staff' | 'clients' | 'visits' | 'patterns' | 'clientLeaves' | 'transit' | 'roads' | 'org'>;

/** 区間の端：位置（比べられなければ null）と、区間を付ける訪問先 */
type End = { at: LatLng | null; clientId: string | null };

/**
 * その月（'YYYY-MM'）の今の担当表の区間を3段に分ける。時刻表の表が無ければ null。
 * 日ごとに、その日の訪問（取り消し・休みを除く）のうち利用中の〈スタッフ〉が担当するものを開始の順に並べ、自宅→訪問→…→自宅の区間を作る
 * （手段は問わない。車の人の区間も、公共交通で回れるかを見る）。区間は着く側の訪問先に付け、最後の帰りは最後の訪問先に付ける。
 * 同じ地点どうしの区間は数えない。位置が無い・移動時間を手で決めた・表に無い地点の区間は skipped に数える
 */
export function carNeedOf(data: Input, ym: string): CarNeed | null {
  const model = transitModelOf(data.transit);
  if (!data.transit || !model) return null;
  const line = data.org.lineTravel;
  const road = roadModelOf(data.roads, data.org.roadTravel);
  const inTable = new Set(data.transit.points.map(roadPointKey));
  const placeAt = (p: Place, fixed: boolean): LatLng | null => {
    if (fixed || !hasLocation(p)) return null;
    const at = { lat: p.lat, lng: p.lng };
    return inTable.has(roadPointKey(at)) ? at : null;
  };
  const homes = new Map(data.staff.filter((s) => s.active).map((s) => [s.id, placeAt(s.home, false)]));
  const clients = new Map(data.clients.map((c) => [c.id, c]));
  const legs = zero();
  const byArea = new Map<string, NeedCount>();
  const byClient = new Map<string, NeedCount>();
  const staffSeen = new Set<string>();
  let skipped = 0;
  let unassigned = 0;
  const count = (a: End, b: End, clientId: string, staffId: string) => {
    if (a.at && b.at && roadPointKey(a.at) === roadPointKey(b.at)) return;
    if (!a.at || !b.at) {
      skipped++;
      return;
    }
    const level = needLevelOf(busMinutes(a.at, b.at, model, line), carMinutes(a.at, b.at, road, line));
    legs[level]++;
    const c = clients.get(clientId)!;
    const area = areaName(c.place.address);
    const ac = byArea.get(area) ?? zero();
    ac[level]++;
    byArea.set(area, ac);
    const cc = byClient.get(clientId) ?? zero();
    cc[level]++;
    byClient.set(clientId, cc);
    staffSeen.add(staffId);
  };
  for (const date of monthDates(ym)) {
    const routes = new Map<string, End[]>();
    for (const v of activeDayVisits(data, date)) {
      if (v.staffId === null || !homes.has(v.staffId)) {
        unassigned++;
        continue;
      }
      const c = clients.get(v.clientId);
      if (!c) continue;
      const col = routes.get(v.staffId) ?? [];
      col.push({ at: placeAt(c.place, c.place.travelMinutes !== undefined), clientId: c.id });
      routes.set(v.staffId, col);
    }
    for (const [staffId, col] of routes) {
      const home: End = { at: homes.get(staffId) ?? null, clientId: null };
      const ends = [home, ...col, home];
      for (let k = 1; k < ends.length; k++) {
        const to = ends[k]!.clientId ?? ends[k - 1]!.clientId!;
        count(ends[k - 1]!, ends[k]!, to, staffId);
      }
    }
  }
  const areas = [...byArea.entries()]
    .map(([area, c]) => ({ area, count: c }))
    .sort(
      (x, y) =>
        (needCarRate(y.count) ?? 0) - (needCarRate(x.count) ?? 0) ||
        needTotal(y.count) - needTotal(x.count) ||
        x.area.localeCompare(y.area, 'ja'),
    );
  const list = [...byClient.entries()]
    .map(([clientId, c]) => {
      const x = clients.get(clientId)!;
      return { clientId, name: x.displayName, area: areaName(x.place.address), count: c };
    })
    .sort(
      (x, y) =>
        needCar(y.count) - needCar(x.count) || y.count.none - x.count.none || x.name.localeCompare(y.name, 'ja'),
    );
  const parkMinutes = road ? road.parkMinutes : (line.parkMinutes ?? 0);
  return { ym, legs, areas, clients: list, staff: staffSeen.size, skipped, unassigned, parkMinutes };
}
