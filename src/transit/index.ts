// 入口（transit：GTFS の時刻表 → 地点どうしの公共交通の所要の表）。React・store・DOM を使わない計算の層
export { representativeDate, servicesOn } from './calendar';
export { GtfsError, type GtfsFeedData, parseGtfs, readGtfsZip } from './gtfs';
export { TRANSIT_ACCESS_MAX_M, TRANSIT_TRANSFER_MAX_M } from './network';
export {
  buildTransitTable,
  feedNearPoints,
  TRANSIT_BANDS_DEFAULT,
  TRANSIT_STEP_MIN,
  type TransitWindow,
  transitSeconds,
} from './table';
export { readZip, ZipError } from './zip';
