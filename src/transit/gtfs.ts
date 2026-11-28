// GTFS（GTFS-JP）のフィードを読む：stops・trips・stop_times・calendar・calendar_dates・feed_info。純粋な関数
// 時刻は「その運行日の 0 時からの秒」（24時を超える時刻もそのまま。例 25:10:00 → 90600）
import { cellOf, csvTable } from './csv';
import { readZip } from './zip';

/** 停留所（標柱。location_type が 0・空のもの） */
export type GtfsStop = { id: string; name: string; lat: number; lng: number };
/**
 * 便の1つの停車（stop は stops の番号）。board＝乗れる・alight＝降りられる（pickup_type・drop_off_type が 0 か空。
 * 1＝扱わない、2＝電話予約（デマンド型）、3＝運転手に伝える、は乗れない・降りられないとみる。ADR-0116）
 */
export type GtfsStopTime = { stop: number; arr: number; dep: number; board: boolean; alight: boolean };
/** 便（停車は stop_sequence の順。時刻の無い停車は除く） */
export type GtfsTrip = { id: string; serviceId: string; times: GtfsStopTime[] };
/** calendar.txt の1行（days は 0=日〜6=土。日付は YYYY-MM-DD） */
export type GtfsCalendar = { serviceId: string; days: boolean[]; start: string; end: string };
/** calendar_dates.txt の1行（added＝その日は走る（1）、でなければ走らない（2）） */
export type GtfsCalendarDate = { serviceId: string; date: string; added: boolean };

export type GtfsFeedData = {
  stops: GtfsStop[];
  trips: GtfsTrip[];
  calendar: GtfsCalendar[];
  calendarDates: GtfsCalendarDate[];
  /** feed_info.txt の feed_version（無ければ無し） */
  version?: string;
};

/** フィードを読めないとき（要るファイルが無い・形が違う） */
export class GtfsError extends Error {}

/** 使うファイル（ほかは解かない） */
const FILES = ['stops.txt', 'trips.txt', 'stop_times.txt', 'calendar.txt', 'calendar_dates.txt', 'feed_info.txt'];

/** 'H:MM:SS'・'HH:MM:SS'（24時を超えてよい）→ 秒。読めなければ NaN */
export function gtfsSeconds(s: string): number {
  const m = /^(\d{1,3}):([0-5]\d):([0-5]\d)$/.exec(s.trim());
  return m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number.NaN;
}

/** 'YYYYMMDD' → 'YYYY-MM-DD'（読めなければ ''） */
function gtfsDate(s: string): string {
  return /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}` : '';
}

function readStops(text: string): { stops: GtfsStop[]; index: Map<string, number> } {
  const t = csvTable(text);
  const [id, name, lat, lng, type] = ['stop_id', 'stop_name', 'stop_lat', 'stop_lon', 'location_type'].map(t.col);
  const stops: GtfsStop[] = [];
  const index = new Map<string, number>();
  for (const r of t.rows) {
    const kind = cellOf(r, type!);
    if (kind !== '' && kind !== '0') continue;
    const s = {
      id: cellOf(r, id!),
      name: cellOf(r, name!),
      lat: Number(cellOf(r, lat!)),
      lng: Number(cellOf(r, lng!)),
    };
    if (s.id === '' || index.has(s.id) || !Number.isFinite(s.lat) || !Number.isFinite(s.lng)) continue;
    if (s.lat === 0 && s.lng === 0) continue;
    index.set(s.id, stops.length);
    stops.push(s);
  }
  return { stops, index };
}

/**
 * pickup_type・drop_off_type の値で、予約なしに乗り降りできるか（0・空だけ）。2（電話予約）・3（運転手に伝える）は
 * 予約の要るデマンド型の停車で、時刻表どおりに乗れるとは限らないので除く（ADR-0116）
 */
const gtfsOpenStop = (v: string): boolean => v === '' || v === '0';

/** 便と停車（stop_sequence の順にそろえる。知らない停留所・時刻の無い停車は除く。停車が2つ未満の便は落とす） */
function readTrips(tripsText: string, timesText: string, stopIndex: Map<string, number>): GtfsTrip[] {
  const tt = csvTable(tripsText);
  const [tripId, serviceId] = ['trip_id', 'service_id'].map(tt.col);
  const byId = new Map<string, { trip: GtfsTrip; seq: number[] }>();
  for (const r of tt.rows) {
    const id = cellOf(r, tripId!);
    if (id === '' || byId.has(id)) continue;
    byId.set(id, { trip: { id, serviceId: cellOf(r, serviceId!), times: [] }, seq: [] });
  }
  const st = csvTable(timesText);
  const [tId, arrC, depC, stopC, seqC, pickC, dropC] = [
    'trip_id',
    'arrival_time',
    'departure_time',
    'stop_id',
    'stop_sequence',
    'pickup_type',
    'drop_off_type',
  ].map(st.col);
  for (const r of st.rows) {
    const t = byId.get(cellOf(r, tId!));
    const stop = stopIndex.get(cellOf(r, stopC!));
    if (!t || stop === undefined) continue;
    let arr = gtfsSeconds(cellOf(r, arrC!));
    let dep = gtfsSeconds(cellOf(r, depC!));
    if (Number.isNaN(arr)) arr = dep;
    if (Number.isNaN(dep)) dep = arr;
    if (Number.isNaN(arr)) continue;
    t.trip.times.push({
      stop,
      arr,
      dep,
      board: gtfsOpenStop(cellOf(r, pickC!)),
      alight: gtfsOpenStop(cellOf(r, dropC!)),
    });
    t.seq.push(Number(cellOf(r, seqC!)));
  }
  const out: GtfsTrip[] = [];
  for (const { trip, seq } of byId.values()) {
    if (trip.times.length < 2) continue;
    const order = trip.times.map((_, i) => i).sort((a, b) => seq[a]! - seq[b]!);
    out.push({ ...trip, times: order.map((i) => trip.times[i]!) });
  }
  return out;
}

const DAY_COLUMNS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function readCalendar(text: string | undefined): GtfsCalendar[] {
  if (text === undefined) return [];
  const t = csvTable(text);
  const [sid, start, end] = ['service_id', 'start_date', 'end_date'].map(t.col);
  const days = DAY_COLUMNS.map(t.col);
  return t.rows
    .map((r) => ({
      serviceId: cellOf(r, sid!),
      days: days.map((c) => cellOf(r, c) === '1'),
      start: gtfsDate(cellOf(r, start!)),
      end: gtfsDate(cellOf(r, end!)),
    }))
    .filter((c) => c.serviceId !== '' && c.start !== '' && c.end !== '');
}

function readCalendarDates(text: string | undefined): GtfsCalendarDate[] {
  if (text === undefined) return [];
  const t = csvTable(text);
  const [sid, date, type] = ['service_id', 'date', 'exception_type'].map(t.col);
  return t.rows
    .map((r) => ({ serviceId: cellOf(r, sid!), date: gtfsDate(cellOf(r, date!)), type: cellOf(r, type!) }))
    .filter((c) => c.serviceId !== '' && c.date !== '' && (c.type === '1' || c.type === '2'))
    .map((c) => ({ serviceId: c.serviceId, date: c.date, added: c.type === '1' }));
}

function readVersion(text: string | undefined): string | undefined {
  if (text === undefined) return undefined;
  const t = csvTable(text);
  const v = cellOf(t.rows[0] ?? [], t.col('feed_version'));
  return v === '' ? undefined : v;
}

/**
 * ファイル名 → 中身の文字 から、フィードを読む。stops・trips・stop_times と、calendar か calendar_dates のどちらかが要る（無ければ GtfsError）。
 * routes.txt は使わない（乗り継ぎの探索に路線は要らない）
 */
export function parseGtfs(files: ReadonlyMap<string, string>): GtfsFeedData {
  const need = (name: string): string => {
    const v = files.get(name);
    if (v === undefined) throw new GtfsError(`${name} がありません`);
    return v;
  };
  const { stops, index } = readStops(need('stops.txt'));
  const trips = readTrips(need('trips.txt'), need('stop_times.txt'), index);
  if (!files.has('calendar.txt') && !files.has('calendar_dates.txt'))
    throw new GtfsError('calendar.txt・calendar_dates.txt がありません');
  const version = readVersion(files.get('feed_info.txt'));
  return {
    stops,
    trips,
    calendar: readCalendar(files.get('calendar.txt')),
    calendarDates: readCalendarDates(files.get('calendar_dates.txt')),
    ...(version !== undefined ? { version } : {}),
  };
}

/** feed.zip のバイト列 → フィード（UTF-8。BOM は外す。名前が .csv のものは .txt とみる）。zip が読めなければ ZipError、中身が足りなければ GtfsError */
export async function readGtfsZip(bytes: Uint8Array): Promise<GtfsFeedData> {
  // 拡張子を .csv にした公開データがある（例 calendar.csv）。.txt が無ければ .csv を同じものとして読む
  const asTxt = (name: string): string => name.replace(/\.csv$/, '.txt');
  const raw = await readZip(bytes, (name) => FILES.includes(asTxt(name)));
  const text = new TextDecoder('utf-8');
  const files = new Map<string, string>();
  for (const [name, b] of raw) {
    const key = asTxt(name);
    if (key === name || !raw.has(key)) files.set(key, text.decode(b));
  }
  return parseGtfs(files);
}
