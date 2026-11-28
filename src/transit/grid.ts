// 地点の近くを速く探す升目（緯度・経度 0.01 度ごと。約 1 km）。純粋な関数
import type { LatLng } from '../contracts/documents';
import { distanceMeters } from '../domain/geo';

/** 升目の大きさ（度） */
const CELL_DEG = 0.01;
/** 緯度 1 度の長さ（m。少し短めにとって探す升目を足りなくしない） */
const DEG_METERS = 110_000;

export type PointGrid = {
  /** p から maxMeters 以内（直線距離）の点の番号と距離（m） */
  near: (p: LatLng, maxMeters: number) => { index: number; meters: number }[];
};

const cellKey = (i: number, j: number): string => `${i},${j}`;

/** 点の並び（points[i] の番号で返す）から升目を作る */
export function pointGrid(points: readonly LatLng[]): PointGrid {
  const cells = new Map<string, number[]>();
  points.forEach((p, k) => {
    const key = cellKey(Math.floor(p.lat / CELL_DEG), Math.floor(p.lng / CELL_DEG));
    const list = cells.get(key);
    if (list) list.push(k);
    else cells.set(key, [k]);
  });
  const near = (p: LatLng, maxMeters: number) => {
    const ci = Math.floor(p.lat / CELL_DEG);
    const cj = Math.floor(p.lng / CELL_DEG);
    const di = Math.ceil(maxMeters / (DEG_METERS * CELL_DEG));
    const cos = Math.max(0.1, Math.cos((p.lat * Math.PI) / 180));
    const dj = Math.ceil(maxMeters / (DEG_METERS * cos * CELL_DEG));
    const out: { index: number; meters: number }[] = [];
    for (let i = ci - di; i <= ci + di; i++) {
      for (let j = cj - dj; j <= cj + dj; j++) {
        for (const k of cells.get(cellKey(i, j)) ?? []) {
          const meters = distanceMeters(p, points[k]!);
          if (meters <= maxMeters) out.push({ index: k, meters });
        }
      }
    }
    return out;
  };
  return { near };
}
