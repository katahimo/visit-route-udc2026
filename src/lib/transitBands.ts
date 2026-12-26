// 移動の診断の時間帯ごとの差（ADR-0132。PRD D500）：公共交通の所要の表の時間帯ごとの所要（bands。朝・日中・夕）から、
// 時間帯ごとに「公共交通で行き来できない組の割合」と「時刻表の所要 ÷ 直線距離の見積もりの中央値」を出し、時間帯で行き来できる割合の
// 差が大きい地点を挙げる。担当表の計算（移動の行列）は表の本体の平均のままで、ここは見るだけ。純粋関数（データは書き換えない・外へ送らない）
import type { DemoData } from '../contracts/data';
import type { TransitBand, TransitTable } from '../contracts/documents';
import { estimateLeg } from '../domain/geo';
import { roadPointKey } from '../matching/roads';
import { type TransitModel, transitModelOf } from '../matching/transit';
import { medianOf, type PlaceBase, placesOf, RATIO_MIN_METERS } from './transitDiagnosis';

/** 時間帯の差が大きいとみる、行き来できる割合の差（最大 − 最小） */
export const BAND_GAP_MIN = 0.3;

/** 1つの時間帯の数 */
export type BandReach = {
  /** 朝・日中・夕など（lib の bandLabel）。本体の平均は「担当表の計算」 */
  label: string;
  from: string;
  to: string;
  /** 表の本体（担当表の計算に使う平均）か */
  main: boolean;
  pairs: number;
  blockedPairs: number;
  /** 時刻表の所要 ÷ 直線距離の見積もりの中央値（小数1桁。無ければ null） */
  ratioMedian: number | null;
  ratioPairs: number;
};

/** 時間帯で行き来できる割合の差が大きい地点 */
export type BandGapPlace = Pick<PlaceBase, 'kind' | 'id' | 'name' | 'area'> & {
  /** 時間帯ごと（bands の順）の行き来できる割合（0〜1。比べた組が無ければ null） */
  rates: (number | null)[];
  /** 最大 − 最小 */
  gap: number;
};

export type TransitBands = {
  /** 先頭が本体（担当表の計算）、続いて時間帯ごと（表の順） */
  rows: BandReach[];
  /** 時間帯の差が BAND_GAP_MIN 以上の地点（差の大きい順、同じなら名前の順） */
  gaps: BandGapPlace[];
};

/** 時間帯の名前（始まりが 10時より前は朝、16時より前は日中、ほかは夕） */
export function bandLabel(from: string): string {
  if (from < '10:00') return '朝';
  if (from < '16:00') return '日中';
  return '夕';
}

/** 時間帯の所要を、表の形にして引けるようにする（行き先は本体と共通） */
function bandTable(table: TransitTable, band: TransitBand): TransitTable {
  const { bands: _, ...rest } = table;
  return { ...rest, from: band.from, to: band.to, seconds: band.seconds, unreachable: band.unreachable };
}

type PairStats = { pairs: number; blocked: number; ratios: number[]; reach: number[]; total: number[] };

/** 地点の組（向きを区別しない。表に両端のある組だけ）を1つの見方で数える。数え方は diagnoseTransit と同じ */
function pairStats(
  places: readonly PlaceBase[],
  known: readonly boolean[],
  model: TransitModel,
  line: DemoData['org']['lineTravel'],
): PairStats {
  const out: PairStats = {
    pairs: 0,
    blocked: 0,
    ratios: [],
    reach: places.map(() => 0),
    total: places.map(() => 0),
  };
  for (let i = 0; i < places.length; i++) {
    if (!known[i]) continue;
    const a = places[i]!.at;
    for (let j = i + 1; j < places.length; j++) {
      const b = places[j]!.at;
      if (!known[j] || roadPointKey(a) === roadPointKey(b)) continue;
      out.pairs++;
      out.total[i]!++;
      out.total[j]!++;
      if (model.unreachable(a, b) || model.unreachable(b, a)) {
        out.blocked++;
        continue;
      }
      out.reach[i]!++;
      out.reach[j]!++;
      const s = model.lookup(a, b);
      if (s === null) continue;
      const est = estimateLeg(a, b, 'TRANSIT', line);
      if (est.meters / line.detourFactor >= RATIO_MIN_METERS && est.seconds > 0) out.ratios.push(s / est.seconds);
    }
  }
  return out;
}

function rowOf(label: string, t: TransitTable, main: boolean, st: PairStats): BandReach {
  const m = medianOf(st.ratios);
  return {
    label,
    from: t.from,
    to: t.to,
    main,
    pairs: st.pairs,
    blockedPairs: st.blocked,
    ratioMedian: m === null ? null : Math.round(m * 10) / 10,
    ratioPairs: st.ratios.length,
  };
}

/** 時間帯ごとの差。表が無い・時間帯ごとの所要の無い（古い）表なら null */
export function transitBands(data: Pick<DemoData, 'staff' | 'clients' | 'transit' | 'org'>): TransitBands | null {
  const table = data.transit;
  const model = transitModelOf(table);
  if (!table || !model || !table.bands || table.bands.length === 0) return null;
  const line = data.org.lineTravel;
  const inTable = new Set(table.points.map(roadPointKey));
  const places = placesOf(data);
  const known = places.map((p) => inTable.has(roadPointKey(p.at)));
  const rows = [rowOf('担当表の計算', table, true, pairStats(places, known, model, line))];
  const per: PairStats[] = [];
  for (const band of table.bands) {
    const bt = bandTable(table, band);
    const st = pairStats(places, known, transitModelOf(bt)!, line);
    per.push(st);
    rows.push(rowOf(bandLabel(band.from), bt, false, st));
  }
  const gaps: BandGapPlace[] = [];
  places.forEach((p, i) => {
    if (!known[i]) return;
    const rates = per.map((st) => (st.total[i]! > 0 ? st.reach[i]! / st.total[i]! : null));
    const xs = rates.filter((r): r is number => r !== null);
    if (xs.length < 2) return;
    const gap = Math.max(...xs) - Math.min(...xs);
    if (gap >= BAND_GAP_MIN) gaps.push({ kind: p.kind, id: p.id, name: p.name, area: p.area, rates, gap });
  });
  gaps.sort((a, b) => b.gap - a.gap || a.name.localeCompare(b.name, 'ja'));
  return { rows, gaps };
}
