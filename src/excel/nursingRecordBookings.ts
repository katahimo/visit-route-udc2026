// 訪問看護の記録の形（ADR-0075。PRD D408）：記録のソフトの書き出し（訪問看護の事業所の試用で届いた CSV。訪問日・利用者名・訪問開始時刻・
// 訪問終了時刻・サービス内容・職員名1〜3・バイタル・観察記録 … の214列）を、予約の1件（Booking）に写す純粋関数。
// 読むのは日付・時刻・利用者名・サービス内容だけ。職員名は担当にしない（担当は組むときに決める。ほかの形と同じ）。
// バイタル・観察記録・写真などの記録の列は読まず、データに残さない（読まなかった列の名前だけを確認に出す）
import { hhmmToMinutes } from '../domain/time';
import { nameKey } from '../lib/common';
import { type Booking, type BookingTable, BOOKING_MINUTES as MINUTES, BOOKING_NOTE_MAX as NOTE_MAX } from './booking';
import { cellOf, clip, columnsOf, hasColumns, isBlankRow, skippedColumns } from './csvColumns';
import { parseDateText, parseTimeText } from './text';

/** 訪問看護の記録の CSV の列名（読む列） */
const COL = {
  date: '訪問日',
  name: '利用者名',
  start: '訪問開始時刻',
  end: '訪問終了時刻',
  service: 'サービス内容',
} as const;

/** 1行目の列名が訪問看護の記録の形か */
export const isNursingRecordHeader = (header: readonly string[]): boolean =>
  hasColumns(columnsOf(header), [COL.date, COL.name, COL.start, COL.end]);

/** 1行 → 予約の1件（読めなければ理由の文） */
function readRow(v: (h: string) => string, row: number): Booking | string {
  const date = parseDateText(v(COL.date));
  if (!date) return `${COL.date}「${v(COL.date)}」が日付として読めません`;
  const start = parseTimeText(v(COL.start));
  if (!start) return `${COL.start}「${v(COL.start)}」が時刻として読めません`;
  const end = parseTimeText(v(COL.end));
  if (!end) return `${COL.end}「${v(COL.end)}」が時刻として読めません`;
  const minutes = hhmmToMinutes(end) - hhmmToMinutes(start);
  if (minutes === 0) return `${COL.end}が${COL.start}と同じです`;
  if (minutes < 0) return `${COL.end}が${COL.start}より前です（日をまたぐ訪問は入れられません）`;
  if (minutes < MINUTES.min || minutes > MINUTES.max)
    return `訪問の時間 ${minutes}分は ${MINUTES.min}〜${MINUTES.max}分にしてください`;
  const clientName = v(COL.name);
  if (clientName === '') return `${COL.name}がありません`;
  return {
    // 記録の番号が無いので、日付・開始・名前で今の単発の訪問に当てる（読み直しても二重に入れない。予定の CSV と同じ）
    ref: `${date}_${start}_${nameKey(clientName)}`,
    matchSlot: true,
    row,
    date,
    start,
    durationMinutes: minutes,
    clientName,
    cancelled: false,
    note: clip(v(COL.service), NOTE_MAX),
  };
}

/** 訪問看護の記録の CSV（1行目が列名）→ 予約の並び。形が違えば null */
export function nursingRecordToBookings(table: readonly (readonly string[])[]): BookingTable | null {
  const header = table[0];
  if (!header || !isNursingRecordHeader(header)) return null;
  const at = columnsOf(header);
  const body = table.slice(1);
  const bookings: Booking[] = [];
  const badRows: string[] = [];
  body.forEach((r, i) => {
    if (isBlankRow(r)) return;
    const got = readRow(cellOf(at, r), i + 2);
    if (typeof got === 'string') badRows.push(`${i + 2}行目：${got}`);
    else bookings.push(got);
  });
  return { bookings, badRows, skipped: skippedColumns(header, body, Object.values(COL)) };
}
