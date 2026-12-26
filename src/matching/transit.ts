// 公共交通の所要の表（DemoData.transit）を引く。純粋関数。地点の鍵は道路の表と同じ（roadPointKey）
import type { LatLng, TransitTable } from '../contracts/documents';
import { decodeMarks, hasMark } from '../transit/marks';
import { nearIndexOf, roadPointKey } from './roads';

/** 公共交通の区間の移動の見方：表を引く関数（所要は秒） */
export type TransitModel = {
  /** 表にある組の所要（秒）。表に無い地点・残していない組・公共交通で行けない組は null */
  lookup: (a: LatLng, b: LatLng) => number | null;
  /**
   * 出発の地点が表にあるとき、残した組のうち一番長い所要（秒）。表に残さなかった遠い組の下限に使う
   * （近い組より遠い組が短く見えるのを防ぐ。道路の表と同じ）。表に無い地点・残した組が無ければ null
   */
  farthest: (a: LatLng) => number | null;
  /**
   * 表で「公共交通で行けない」と印を付けた組か（ADR-0116）。印の無い古い表・表に無い地点は false（今までどおり遠い組として見積もる）
   */
  unreachable: (a: LatLng, b: LatLng) => boolean;
};

/** 表から引く関数（表が無い・空なら null＝直線距離からの見積もり） */
export function transitModelOf(table: TransitTable | undefined): TransitModel | null {
  if (!table || table.points.length === 0) return null;
  const { index, rows } = nearIndexOf(table);
  const lookup = (a: LatLng, b: LatLng): number | null => {
    const i = index.get(roadPointKey(a));
    const j = index.get(roadPointKey(b));
    if (i === undefined || j === undefined) return null;
    const k = rows[i]?.get(j);
    return k === undefined ? null : (table.seconds[i]?.[k] ?? null);
  };
  const farthest = (a: LatLng): number | null => {
    const i = index.get(roadPointKey(a));
    const ss = i === undefined ? undefined : table.seconds[i];
    return !ss || ss.length === 0 ? null : Math.max(...ss);
  };
  // 印の行は使うときに1回だけ読む
  const marks: (Uint8Array | undefined)[] = [];
  const unreachable = (a: LatLng, b: LatLng): boolean => {
    const codes = table.unreachable;
    if (!codes) return false;
    const i = index.get(roadPointKey(a));
    const j = index.get(roadPointKey(b));
    if (i === undefined || j === undefined) return false;
    let bits = marks[i];
    if (!bits) {
      bits = decodeMarks(codes[i] ?? '');
      marks[i] = bits;
    }
    return hasMark(bits, j);
  };
  return { lookup, farthest, unreachable };
}
