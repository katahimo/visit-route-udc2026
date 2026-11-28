// 移動時間の見積もりの係数（直線距離の見積もり・道路の所要の補正。PRD D436・D454。ADR-0101・0118）。documents から分けた（ファイルの大きさ）
import { z } from 'zod';

/** 小数1桁まで（係数の欄と同じ。浮動小数の誤差は許す） */
const oneDecimal = (n: number): boolean => Math.abs(n * 10 - Math.round(n * 10)) < 1e-9;

/** 直線距離からの見積もりの既定（ADR-0101）：道なり係数（直線距離に掛ける） */
export const LINE_DETOUR_DEFAULT = 1.3;
/** 直線距離からの見積もりの既定（ADR-0101）：車の平均速度（km/h） */
export const LINE_DRIVE_KMH_DEFAULT = 25;
/** 道なり係数の範囲 */
export const LINE_DETOUR_MIN = 1;
export const LINE_DETOUR_MAX = 3;
/** 車の平均速度の範囲（km/h） */
export const LINE_DRIVE_KMH_MIN = 5;
export const LINE_DRIVE_KMH_MAX = 80;

/** 駐車・玄関までの分の上限 */
export const ROAD_PARK_MINUTES_MAX = 60;
/** 直線距離からの見積もりで、車の区間に足す駐車・玄関までの分の既定（PRD D454。ADR-0118）。0＝足さない（前からの計算のまま） */
export const LINE_PARK_MINUTES_DEFAULT = 0;

/**
 * 直線距離からの見積もりの係数（PRD D436。ADR-0101）：移動（分）＝ 直線距離 × detourFactor ÷ 平均速度。
 * 車の平均速度は driveKmh、自転車・徒歩・公共交通は domain/geo の決まった速さ。無い古いデータは既定（1.3・25km/h）。
 * parkMinutes は車の区間だけに足す駐車場を探して玄関まで歩く分（PRD D454。ADR-0118。都市部の駐車の難しさ。無い古いデータは 0）
 */
export const lineTravelSchema = z.object({
  detourFactor: z
    .number()
    .min(LINE_DETOUR_MIN)
    .max(LINE_DETOUR_MAX)
    .refine(oneDecimal, '道なり係数は小数1桁までです')
    .default(LINE_DETOUR_DEFAULT),
  driveKmh: z.number().int().min(LINE_DRIVE_KMH_MIN).max(LINE_DRIVE_KMH_MAX).default(LINE_DRIVE_KMH_DEFAULT),
  parkMinutes: z.number().int().min(0).max(ROAD_PARK_MINUTES_MAX).default(LINE_PARK_MINUTES_DEFAULT),
});
export type LineTravel = z.infer<typeof lineTravelSchema>;
export const LINE_TRAVEL_DEFAULT: LineTravel = {
  detourFactor: LINE_DETOUR_DEFAULT,
  driveKmh: LINE_DRIVE_KMH_DEFAULT,
  parkMinutes: LINE_PARK_MINUTES_DEFAULT,
};

/** 道路の移動時間の補正の既定（ADR-0101）：駐車・玄関までの分。遅刻を避けるため安全側にとる */
export const ROAD_PARK_MINUTES_DEFAULT = 5;
/** 道路の移動時間の補正の既定（ADR-0101）：混雑係数（道路の所要は渋滞・信号待ちを含まない）。遅刻を避けるため安全側にとる */
export const ROAD_TRAFFIC_FACTOR_DEFAULT = 1.5;
/** 混雑係数の範囲 */
export const ROAD_TRAFFIC_FACTOR_MIN = 1;
export const ROAD_TRAFFIC_FACTOR_MAX = 3;

/**
 * 道路の移動時間の補正（PRD D436。ADR-0101）：車の区間の移動（分）＝ parkMinutes ＋ trafficFactor × 道路の所要（分）。
 * 道路の所要は DemoData.roads にあるときだけ使う。無い古いデータは既定
 */
export const roadTravelSchema = z.object({
  parkMinutes: z.number().int().min(0).max(ROAD_PARK_MINUTES_MAX).default(ROAD_PARK_MINUTES_DEFAULT),
  trafficFactor: z
    .number()
    .min(ROAD_TRAFFIC_FACTOR_MIN)
    .max(ROAD_TRAFFIC_FACTOR_MAX)
    .refine(oneDecimal, '混雑係数は小数1桁までです')
    .default(ROAD_TRAFFIC_FACTOR_DEFAULT),
});
export type RoadTravel = z.infer<typeof roadTravelSchema>;
/** 道路の移動時間の補正の既定（初期データ・空のデータ・古いデータ） */
export const ROAD_TRAVEL_DEFAULT: RoadTravel = {
  parkMinutes: ROAD_PARK_MINUTES_DEFAULT,
  trafficFactor: ROAD_TRAFFIC_FACTOR_DEFAULT,
};
