// 乗り継ぎの道すじ（停留所までの徒歩・バスの通る道・地下鉄の線。PRD D505。ADR-0136）の表の形と読み方。
// 表は scripts/build-seed-ride-paths.ts が国土数値情報から作る。純粋な関数
import type { LatLng } from '../contracts/documents';

/**
 * 道すじの表。番号は便の表（RideTable）の points・routes・stops と同じ。lines は decodeLine で点に戻す文字。
 * rides は「系統,乗る停留所,降りる停留所」→ lines の番号。
 * walks は歩く2か所「p地点」「s停留所」を文字の順に「,」でつないだもの → lines の番号（逆向きは裏返して使う）
 */
export type RidePathTable = {
  /** 便の表と同じ時刻表（違えば使わない） */
  feeds: { feedId: string; feedVersion: string }[];
  lines: string[];
  rides: Record<string, number>;
  walks: Record<string, number>;
};

export const pointEnd = (i: number): string => `p${i}`;
export const stopEnd = (i: number): string => `s${i}`;
export const rideKey = (route: number, from: number, to: number): string => `${route},${from},${to}`;
/** 歩く2か所のキーと、書いてある向きと逆か */
export const walkKey = (a: string, b: string): { key: string; reversed: boolean } =>
  a <= b ? { key: `${a},${b}`, reversed: false } : { key: `${b},${a}`, reversed: true };

const SCALE = 1e5;

/** 線の文字（Google の Encoded Polyline と同じ。小数5桁＝約1m） → 点 */
export function decodeLine(text: string): LatLng[] {
  const out: LatLng[] = [];
  let i = 0;
  const take = () => {
    let [v, shift, c] = [0, 0, 0];
    do {
      c = text.charCodeAt(i++) - 63;
      v |= (c & 0x1f) << shift;
      shift += 5;
    } while (c >= 0x20);
    return v & 1 ? ~(v >> 1) : v >> 1;
  };
  let [lat, lng] = [0, 0];
  while (i < text.length) {
    lat += take();
    lng += take();
    out.push({ lat: lat / SCALE, lng: lng / SCALE });
  }
  return out;
}
