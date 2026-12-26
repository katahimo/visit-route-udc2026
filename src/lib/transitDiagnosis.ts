// 移動の診断（PRD D453。ADR-0117）：公共交通の所要の表（GTFS の時刻表から作った表。ADR-0115・0116）から、
// 訪問先と〈スタッフ〉の自宅が公共交通でどれだけ行き来できるか・時刻表の所要が直線距離からの見積もりの何倍か・
// 公共交通が車（駐車・玄関までを含む。PRD D454。ADR-0118）より速い組がどれだけあるか・地区ごとの公共交通の届きにくさを数える。
// 純粋関数（データは書き換えない・外へ送らない）。地区の集計は名前・住所の番地を含めず、自治体の公共交通の計画へ渡せる形にする

import type { DemoData } from '../contracts/data';
import type { LatLng, TransitTable } from '../contracts/documents';
import { estimateLeg } from '../domain/geo';
import { roadModelOf, roadPointKey } from '../matching/roads';
import { transitModelOf } from '../matching/transit';
import { carMinutes } from '../matching/travel';
import { areaOf } from './area';
import { hasLocation } from './common';
import { toCsv } from './csv';
import { TRANSIT_SOURCE_INFO, transitSourcesOf } from './transitView';

/** 公共交通での行きやすさの段（行き来できる地点の割合で分ける。表に無い地点は unknown） */
export type ReachLevel = 'good' | 'part' | 'none' | 'unknown';
/** 「行きやすい」の下限（行き来できる地点の割合） */
export const REACH_GOOD_MIN = 0.7;
/** 「一部だけ」の下限（これ未満は「公共交通ではほぼ行けない」） */
export const REACH_PART_MIN = 0.3;

/** 段の名前（色だけで分けないため、地図の印・表の文字に添える） */
export const REACH_LABEL: Record<ReachLevel, string> = {
  good: '公共交通で行きやすい',
  part: '一部だけ公共交通で行ける',
  none: '公共交通ではほぼ行けない',
  unknown: '時刻表の表に無い',
};
/** 段の短い印（地図の点の中の文字） */
export const REACH_MARK: Record<ReachLevel, string> = { good: '◎', part: '△', none: '×', unknown: '?' };

/** 診断する地点の1つ（〈利用者さん〉の場所か〈スタッフ〉の自宅） */
export type ReachPlace = {
  kind: 'client' | 'staff';
  id: string;
  name: string;
  /** 地区（areaName。市町村＋町名、区のある市は区まで。取り出せなければ「住所なし」） */
  area: string;
  at: LatLng;
  /** 行き来できる（どちら向きにも「公共交通で行けない」の印が無い）ほかの地点の数 */
  reach: number;
  /** 比べたほかの地点の数 */
  total: number;
  level: ReachLevel;
  /** 表に所要のある行き先への、時刻表の所要の平均（分。無ければ null） */
  busMin: number | null;
  /** 公共交通が車（駐車込み）より速いか同じの行き先の数（比べた total のうち。公共交通で行けない組は車の勝ち） */
  busWins: number;
};

/** 地区ごとの集計（名前を含めない。自治体へ渡す形） */
export type AreaReach = {
  area: string;
  /** 訪問先（〈利用者さん〉）の数 */
  clients: number;
  /** そのうち「公共交通ではほぼ行けない」の数 */
  none: number;
  /** 訪問先から、ほかの地点へ公共交通で行き来できる割合の平均（0〜1。表に無い訪問先は除く。無ければ null） */
  reachRate: number | null;
  /** 訪問先から、公共交通が車（駐車込み）より速いか同じ行き先の割合の平均（0〜1。無ければ null） */
  busWinRate: number | null;
};

export type TransitDiagnosis = {
  /** 診断した地点（〈利用者さん〉→〈スタッフ〉の順。各々名前の順でなく、データの順） */
  places: ReachPlace[];
  /** 比べた組（向きを区別しない。表に両端のある組だけ） */
  pairs: number;
  /** そのうち公共交通で行き来できない組 */
  blockedPairs: number;
  /**
   * 時刻表の所要 ÷ 直線距離からの見積もり（公共交通 15km/h）の中央値。表に所要の残る組から（1km 未満の近い組は除く）。無ければ null
   */
  ratioMedian: number | null;
  /** その比を計った組の数 */
  ratioPairs: number;
  /** 公共交通が車（駐車込み）より速いか同じ組の数（pairs のうち。公共交通で行けない組・表に所要の無い組は車の勝ち） */
  busWinPairs: number;
  /** 比べた車の駐車・玄関までの分（道路の表があれば道路の補正、無ければ直線の見積もりの値） */
  parkMinutes: number;
  /** 地区ごと（「公共交通ではほぼ行けない」の多い順、同じなら訪問先の多い順・名前の順） */
  areas: AreaReach[];
};

/** 比を計る組の最短の直線距離（m）。近すぎる組は歩きと変わらず、比が大きく揺れる */
export const RATIO_MIN_METERS = 1000;

/** 行き来できる地点の割合から段を決める */
export function reachLevelOf(reach: number, total: number): ReachLevel {
  if (total === 0) return 'unknown';
  const r = reach / total;
  if (r >= REACH_GOOD_MIN) return 'good';
  if (r >= REACH_PART_MIN) return 'part';
  return 'none';
}

/** 数の並びの中央値（空なら null） */
export function medianOf(xs: readonly number[]): number | null {
  if (xs.length === 0) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/**
 * 地区の名前（市町村＋町名、区のある市は区まで。取り出せなければ「住所なし」）。合併した旧町の住所（「日高町日置」「城崎町湯島」）は旧町（「日高町」）にまとめる
 * （公共交通の届き方は旧町の単位で似ており、大字ごとでは1か所ずつに割れて傾向が読めないため）
 */
export function areaName(address: string): string {
  const a = areaOf(address);
  if (!a) return '住所なし';
  // 区のある市（政令市の区・東京の特別区）は区でまとめる（京都市の「〜通〜上る」の住所は町名が交差点の言い方になり、町ごとでは割れて読めないため）
  if (a.city.endsWith('区')) return a.city;
  const old = /^(.+?町)(.+)$/.exec(a.town);
  return `${a.city}${old ? old[1] : a.town}`;
}

/** 診断する地点：終了でない、位置のある〈利用者さん〉の場所（移動時間を手で決めた人は除く）と、利用中の〈スタッフ〉の自宅 */
export type PlaceBase = Omit<ReachPlace, 'reach' | 'total' | 'level' | 'busMin' | 'busWins'>;
export function placesOf(data: Pick<DemoData, 'staff' | 'clients'>): PlaceBase[] {
  const out: PlaceBase[] = [];
  for (const c of data.clients) {
    if (c.stage === 'ended' || c.place.travelMinutes !== undefined || !hasLocation(c.place)) continue;
    out.push({
      kind: 'client',
      id: c.id,
      name: c.displayName,
      area: areaName(c.place.address),
      at: { lat: c.place.lat, lng: c.place.lng },
    });
  }
  for (const s of data.staff) {
    if (!s.active || !hasLocation(s.home)) continue;
    out.push({
      kind: 'staff',
      id: s.id,
      name: s.name,
      area: areaName(s.home.address),
      at: { lat: s.home.lat, lng: s.home.lng },
    });
  }
  return out;
}

/**
 * 移動の診断。表（data.transit）が無ければ null。地点は表の地点と小数5桁で照らす（表に無い地点は unknown で、組にも数えない）。
 * 行き来できる＝どちら向きにも「公共交通で行けない」の印が無い（表に残さなかった遠い組も、印が無ければ行ける）。
 * 公共交通と車の比べ：表に所要の残る組で、バスの所要（a→b）が車（移動の行列と同じ計り方。駐車・玄関までを含む）以下ならバスの勝ち
 */
export function diagnoseTransit(
  data: Pick<DemoData, 'staff' | 'clients' | 'transit' | 'roads' | 'org'>,
): TransitDiagnosis | null {
  const table = data.transit;
  const model = transitModelOf(table);
  if (!table || !model) return null;
  const line = data.org.lineTravel;
  const road = roadModelOf(data.roads, data.org.roadTravel);
  const inTable = new Set(table.points.map(roadPointKey));
  const base = placesOf(data);
  const known = base.map((p) => inTable.has(roadPointKey(p.at)));
  const reach = base.map(() => 0);
  const total = base.map(() => 0);
  const busSum = base.map(() => 0);
  const busN = base.map(() => 0);
  const wins = base.map(() => 0);
  const ratios: number[] = [];
  let pairs = 0;
  let blockedPairs = 0;
  let busWinPairs = 0;
  for (let i = 0; i < base.length; i++) {
    if (!known[i]) continue;
    const a = base[i]!.at;
    for (let j = i + 1; j < base.length; j++) {
      const b = base[j]!.at;
      if (!known[j] || roadPointKey(a) === roadPointKey(b)) continue;
      pairs++;
      total[i]!++;
      total[j]!++;
      if (model.unreachable(a, b) || model.unreachable(b, a)) {
        blockedPairs++;
        continue;
      }
      reach[i]!++;
      reach[j]!++;
      const s = model.lookup(a, b);
      if (s === null) continue;
      busSum[i]! += s;
      busN[i]!++;
      busSum[j]! += s;
      busN[j]!++;
      if (s / 60 <= carMinutes(a, b, road, line)) {
        busWinPairs++;
        wins[i]!++;
        wins[j]!++;
      }
      const est = estimateLeg(a, b, 'TRANSIT', line);
      if (est.meters / line.detourFactor >= RATIO_MIN_METERS && est.seconds > 0) ratios.push(s / est.seconds);
    }
  }
  const places: ReachPlace[] = base.map((p, i) => ({
    ...p,
    reach: reach[i]!,
    total: total[i]!,
    level: known[i] ? reachLevelOf(reach[i]!, total[i]!) : 'unknown',
    busMin: busN[i]! > 0 ? Math.round(busSum[i]! / busN[i]! / 60) : null,
    busWins: wins[i]!,
  }));
  const median = medianOf(ratios);
  return {
    places,
    pairs,
    blockedPairs,
    ratioMedian: median === null ? null : Math.round(median * 10) / 10,
    ratioPairs: ratios.length,
    busWinPairs,
    parkMinutes: road ? road.parkMinutes : (line.parkMinutes ?? 0),
    areas: areasOf(places),
  };
}

/** 地区ごとに集計する（訪問先だけ） */
function areasOf(places: readonly ReachPlace[]): AreaReach[] {
  const by = new Map<string, { clients: number; none: number; rates: number[]; wins: number[] }>();
  for (const p of places) {
    if (p.kind !== 'client') continue;
    const a = by.get(p.area) ?? { clients: 0, none: 0, rates: [], wins: [] };
    a.clients++;
    if (p.level === 'none') a.none++;
    if (p.level !== 'unknown') {
      a.rates.push(p.reach / p.total);
      a.wins.push(p.busWins / p.total);
    }
    by.set(p.area, a);
  }
  const mean = (xs: number[]) => (xs.length > 0 ? xs.reduce((x, y) => x + y, 0) / xs.length : null);
  return [...by.entries()]
    .map(([area, a]) => ({
      area,
      clients: a.clients,
      none: a.none,
      reachRate: mean(a.rates),
      busWinRate: mean(a.wins),
    }))
    .sort((x, y) => y.none - x.none || y.clients - x.clients || x.area.localeCompare(y.area, 'ja'));
}

/** 割合を「NN%」に（null は「—」） */
export const percentText = (r: number | null): string => (r === null ? '—' : `${Math.round(r * 100)}%`);

/**
 * 地区ごとの集計の CSV（自治体の公共交通の計画へ渡す形。名前・番地・緯度経度を含めない）。
 * 列：地区・訪問先の数・公共交通ではほぼ行けない訪問先の数・公共交通で行き来できる割合（%）・公共交通が車（駐車込み）より速い割合（%）
 */
export function areaReachCsv(areas: readonly AreaReach[]): string {
  const pct = (r: number | null) => (r === null ? null : Math.round(r * 100));
  return toCsv([
    [
      '地区',
      '訪問先の数',
      '公共交通ではほぼ行けない訪問先の数',
      '公共交通で行き来できる割合（%）',
      '公共交通が車（駐車込み）より速い割合（%）',
    ],
    ...areas.map((a) => [a.area, a.clients, a.none, pct(a.reachRate), pct(a.busWinRate)]),
  ]);
}

/**
 * 自治体・地域の公共交通の会議へ渡す要約の文（名前を含めない）。org は事業所名、table は使った表（代表日・時間帯・事業者）
 */
export function diagnosisSummary(d: TransitDiagnosis, table: TransitTable, orgName: string): string {
  const clients = d.places.filter((p) => p.kind === 'client' && p.level !== 'unknown');
  const none = clients.filter((p) => p.level === 'none').length;
  const worst = d.areas.filter((a) => a.none > 0).slice(0, 3);
  const ops = [...new Set(table.feeds.map((f) => f.orgName))].join('・') || '—';
  const src = transitSourcesOf(table)
    .map((s) => TRANSIT_SOURCE_INFO[s].name)
    .join('・');
  const lines = [
    `【訪問のための移動の診断】${orgName}`,
    `時刻表：${ops}（${src}。${table.date} の ${table.from}〜${table.to}）`,
    `訪問先と自宅の ${d.pairs} 組のうち ${d.blockedPairs} 組（${percentText(d.pairs > 0 ? d.blockedPairs / d.pairs : null)}）は公共交通で行き来できません。`,
    `訪問先 ${clients.length} か所のうち ${none} か所は、ほかの訪問先・自宅の${Math.round(REACH_PART_MIN * 100)}%未満にしか公共交通で行けません。`,
  ];
  lines.push(
    `公共交通が車（駐車・玄関まで ${d.parkMinutes} 分を含む）より速いか同じ組は ${d.busWinPairs} 組（${percentText(d.pairs > 0 ? d.busWinPairs / d.pairs : null)}）です。`,
  );
  if (d.ratioMedian !== null)
    lines.push(
      `公共交通で行ける組の所要（待ち・徒歩を含む）は、直線距離からの見積もりの約 ${d.ratioMedian} 倍です（${d.ratioPairs} 組の中央値）。`,
    );
  if (worst.length > 0)
    lines.push(`公共交通が届きにくい地区：${worst.map((a) => `${a.area}（${a.none}/${a.clients} か所）`).join('、')}`);
  return lines.join('\n');
}
