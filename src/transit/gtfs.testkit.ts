// テストで使う小さな架空の GTFS と zip を組む部品（check:code の対象外）
import { deflateRawSync } from 'node:zlib';
import type { LatLng } from '../contracts/documents';
import { type GtfsFeedData, parseGtfs } from './gtfs';

/** 1つ以上のファイルを固めた zip（method 8＝deflate、0＝無圧縮。CRC は読む側が見ないので 0） */
export function makeZip(files: Record<string, string>, method: 0 | 8 = 8, folder = ''): Uint8Array {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  for (const [n, text] of Object.entries(files)) {
    const name = enc.encode(folder + n);
    const raw = enc.encode(text);
    const data = method === 8 ? new Uint8Array(deflateRawSync(raw)) : raw;
    const local = new Uint8Array(30 + name.length + data.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(8, method, true);
    lv.setUint32(18, data.length, true);
    lv.setUint32(22, raw.length, true);
    lv.setUint16(26, name.length, true);
    local.set(name, 30);
    local.set(data, 30 + name.length);
    const central = new Uint8Array(46 + name.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(10, method, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, raw.length, true);
    cv.setUint16(28, name.length, true);
    cv.setUint32(42, offset, true);
    central.set(name, 46);
    locals.push(local);
    centrals.push(central);
    offset += local.length;
  }
  const cdSize = centrals.reduce((s, c) => s + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, centrals.length, true);
  ev.setUint16(10, centrals.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  const out = new Uint8Array(offset + cdSize + 22);
  let p = 0;
  for (const part of [...locals, ...centrals, eocd]) {
    out.set(part, p);
    p += part.length;
  }
  return out;
}

/** 停留所（id・位置） */
export type TestStop = { id: string; at: LatLng };
/** 便：運行 ID と、停車（停留所 ID・時刻 'HH:MM'（24時を超えてよい）） */
export type TestTrip = { service: string; stops: [string, string][] };

const t = (hhmm: string): string => `${hhmm}:00`;

/** 架空のフィードの CSV（stops・trips・stop_times・calendar・calendar_dates） */
export function gtfsFiles(
  stops: TestStop[],
  trips: TestTrip[],
  calendar: string[] = ['WK,1,1,1,1,1,0,0,20260101,20271231'],
  calendarDates: string[] = [],
): Record<string, string> {
  const st = ['trip_id,arrival_time,departure_time,stop_id,stop_sequence'];
  trips.forEach((tr, i) => {
    // わざと stop_sequence の逆順に書く（読む側が並べ直す）
    [...tr.stops].reverse().forEach(([sid, hhmm], k) => {
      st.push(`T${i},${t(hhmm)},${t(hhmm)},${sid},${(tr.stops.length - k) * 10}`);
    });
  });
  return {
    'stops.txt': `﻿stop_id,stop_name,stop_lat,stop_lon\n${stops.map((s) => `${s.id},"停留所 ${s.id}",${s.at.lat},${s.at.lng}`).join('\n')}\n`,
    'trips.txt': `route_id,service_id,trip_id\n${trips.map((tr, i) => `R,${tr.service},T${i}`).join('\n')}\n`,
    'stop_times.txt': `${st.join('\r\n')}\r\n`,
    'calendar.txt': `service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\n${calendar.join('\n')}\n`,
    'calendar_dates.txt': `service_id,date,exception_type\n${calendarDates.join('\n')}\n`,
  };
}

/** 架空のフィードを読んだもの */
export function gtfsFeed(...args: Parameters<typeof gtfsFiles>): GtfsFeedData {
  return parseGtfs(new Map(Object.entries(gtfsFiles(...args))));
}

/** 北へ m メートルずらした位置（緯度 1 度 ≒ 111,195 m） */
export const north = (p: LatLng, m: number): LatLng => ({ lat: p.lat + m / 111_195, lng: p.lng });
