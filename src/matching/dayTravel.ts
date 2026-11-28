// その日の地点と移動の行列（compile が使う）：自宅と訪問先の地点を並べ、手段の組ごとの行列と人ごとの添字を作る（ADR-0096・0101・0115・0116）
import type { DemoData } from '../contracts/data';
import type { Client, LatLng, Place, Staff } from '../contracts/documents';
import type { TravelMatrix } from '../contracts/problem';
import { roadModelOf } from './roads';
import { transitModelOf } from './transit';
import { travelMatrices } from './travel';

function latLngOf(p: Place): LatLng | null {
  return p.lat === null || p.lng === null ? null : { lat: p.lat, lng: p.lng };
}

/**
 * 地点は自宅（0〜S-1。staffDocs の順）のあとに訪問先（S〜。visits の順）。places は位置（未登録は null）、
 * travels は手段の組ごとの行列、staffTravel は人ごとの travels の添字
 */
export function dayTravel(
  data: Pick<DemoData, 'roads' | 'transit' | 'org'>,
  staffDocs: Staff[],
  visits: { clientId: string }[],
  clients: Map<string, Client>,
): { places: (LatLng | null)[]; travels: TravelMatrix[]; staffTravel: number[] } {
  const places: (LatLng | null)[] = [
    ...staffDocs.map((s) => latLngOf(s.home)),
    ...visits.map((v) => latLngOf(clients.get(v.clientId)!.place)),
  ];
  // 地点の鍵：訪問は 'c:'+clientId、自宅は 's:'+staffId（同じ〈利用者さん〉の続けた訪問を同じ担当が持てる）
  const keys = [...staffDocs.map((s) => `s:${s.id}`), ...visits.map((v) => `c:${v.clientId}`)];
  // 手で決めた移動時間（片道・分。ADR-0096）：自宅は無し
  const fixed = [
    ...staffDocs.map(() => null),
    ...visits.map((v) => clients.get(v.clientId)!.place.travelMinutes ?? null),
  ];
  // 道路の所要の表（ADR-0101）：取ってあれば車の区間に使う
  const road = roadModelOf(data.roads, data.org.roadTravel);
  // 公共交通の所要の表（GTFS の時刻表。ADR-0115）：作ってあれば公共交通の区間に使う
  const transit = transitModelOf(data.transit);
  const { travels, staffTravel } = travelMatrices(places, fixed, keys, staffDocs, road, transit, data.org.lineTravel);
  return { places, travels, staffTravel };
}
