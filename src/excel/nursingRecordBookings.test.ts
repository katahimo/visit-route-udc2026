// 訪問看護の記録の CSV → 単発の訪問（ADR-0075。PRD D408）：形の見分け・時刻の読み方・Shift_JIS のまま読む・記録の列を残さない。
// 列名は届いた CSV の1行目のまま（先頭と最後だけ）。値は記号の架空（利用者Ａ・職員Ａ）
import { describe, expect, it } from 'vitest';
import type { BookingImportResult, ImportError } from '../contracts/data';
import { legacyEncoder } from '../lib/csv.testkit';
import { readBookingForm } from './bookingForms';
import { rosterWrongPlace } from './csvPlace';
import { base } from './excel.testkit';
import { importBookings } from './importBookings';
import { nursingRecordToBookings } from './nursingRecordBookings';

const HEAD =
  '訪問日,利用者名,利用者カナ,緊急訪問,予定外訪問,訪問開始時刻,訪問終了時刻,サービス内容,精神科,職員名1,職員名2,職員名3,緊急訪問の理由,1回目：体温（℃）,観察記録,最終更新日時,最終更新者'.split(
    ',',
  );
const row = (v: Record<string, string>) => HEAD.map((h) => v[h] ?? '');
const rec = (date: string, name: string, start: string, end: string, more: Record<string, string> = {}) =>
  row({
    訪問日: date,
    利用者名: name,
    利用者カナ: 'リヨウシャ',
    訪問開始時刻: start,
    訪問終了時刻: end,
    サービス内容: '医療保険',
    職員名1: '職員Ａ',
    '1回目：体温（℃）': '36.5',
    観察記録: '記録の文',
    最終更新者: '職員Ａ',
    ...more,
  });

const ok = (r: BookingImportResult | ImportError): BookingImportResult => {
  if ('code' in r) throw new Error(`読み込めなかった：${r.message}`);
  return r;
};

describe('訪問看護の記録の形', () => {
  it('訪問日・開始・終了・利用者名・サービス内容を写し、職員名と記録の列は読まない', () => {
    const t = nursingRecordToBookings([
      HEAD,
      rec('2026/10/1', '利用者Ａ', '10:00', '10:40', { 職員名2: '職員Ｂ' }),
      rec('2026/10/2', '利用者Ａ', '9:30', '10:30'),
      rec('2026/10/3', '利用者Ａ', '23:40', '00:05'),
      rec('2026/10/32', '利用者Ａ', '10:00', '11:00'),
      rec('2026/10/4', '', '10:00', '11:00'),
      HEAD.map(() => ''),
    ])!;
    expect(t.bookings).toEqual([
      {
        ref: '2026-10-01_10:00_利用者A',
        matchSlot: true,
        row: 2,
        date: '2026-10-01',
        start: '10:00',
        durationMinutes: 40,
        clientName: '利用者Ａ',
        cancelled: false,
        note: '医療保険',
      },
      expect.objectContaining({ date: '2026-10-02', start: '09:30', durationMinutes: 60 }),
    ]);
    expect(t.badRows).toEqual([
      '4行目：訪問終了時刻が訪問開始時刻より前です（日をまたぐ訪問は入れられません）',
      '5行目：訪問日「2026/10/32」が日付として読めません',
      '6行目：利用者名がありません',
    ]);
    // 読まなかった列は名前だけ（値はデータに残さない）
    expect(t.skipped).toEqual(
      expect.arrayContaining(['利用者カナ', '職員名1', '職員名2', '1回目：体温（℃）', '観察記録']),
    );
    expect(t.skipped).not.toContain('訪問日');
  });

  it('ほかの形とぶつからない（記録の列名で見分ける）', () => {
    expect(readBookingForm([HEAD, rec('2026/10/1', '利用者Ａ', '10:00', '10:40')])?.form.id).toBe('nursing');
    expect(nursingRecordToBookings([['予約番号', '予約日', '予約時', '氏名']])).toBeNull();
  });

  it('名簿の欄に選んだら顧客台帳として読まず、予約の CSV の欄へ案内する（利用者名・利用者カナがあっても）', () => {
    const t = [HEAD, rec('2026/10/1', '利用者Ａ', '10:00', '10:40')];
    const terms = { staff: 'スタッフ', client: '利用者さん' };
    for (const kind of ['client', 'staff'] as const)
      expect(rosterWrongPlace(t, kind, terms)).toBe(
        'このファイルは「訪問看護の記録」の CSV（予約）です。「予約の CSV」の欄（登録の案内の③・設定 › データ）で読み込んでください',
      );
  });

  it('開始と終了が同じ行は、同じだと伝える', () => {
    const t = nursingRecordToBookings([HEAD, rec('2026/10/1', '利用者Ａ', '10:00', '10:00')])!;
    expect(t.badRows).toEqual(['2行目：訪問終了時刻が訪問開始時刻と同じです']);
  });
});

describe('訪問看護の記録の読み込み', () => {
  it('Shift_JIS のファイルを単発の訪問（担当なし）として入れ、読み直しても二重に入れない', () => {
    const d = base();
    const [a] = d.clients;
    const data = { ...d, clients: d.clients.map((c) => (c.id === a!.id ? { ...c, displayName: '利用者Ａ' } : c)) };
    const text = [
      HEAD,
      rec('2026/10/14', '利用者Ａ', '10:00', '10:40'),
      rec('2026/10/14', '利用者Ｚ', '13:00', '14:00'),
    ]
      .map((r) => r.join(','))
      .join('\r\n');
    const bytes = legacyEncoder('shift_jis')(text);
    const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
    const r = ok(importBookings(buf, data));
    expect(r.source).toEqual({ format: 'csv', encoding: 'Shift_JIS' });
    expect(r.otherForm?.label).toBe('訪問看護の記録');
    expect(r.added).toBe(1);
    expect(r.unmatched).toEqual(['利用者Ｚ（1件）']);
    const v = r.data.visits.find((x) => x.clientId === a!.id && x.date === '2026-10-14' && x.note === '医療保険')!;
    expect(v).toMatchObject({ earliestStart: '10:00', durationMinutes: 40, staffId: null, pattern: null });
    // 記録の値（体温・観察記録・職員名）はデータに入らない
    expect(JSON.stringify(r.data)).not.toContain('記録の文');
    expect(JSON.stringify(r.data)).not.toContain('職員Ａ');
    const again = ok(importBookings(buf, r.data));
    expect(again.added).toBe(0);
    expect(again.unchanged).toBe(1);
  });

  it('同じ日・開始・利用者さんの行が2つあれば、2行目は入れず、ファイルに無い訪問も消さない', () => {
    const d = base();
    const [a] = d.clients;
    const data = { ...d, clients: d.clients.map((c) => (c.id === a!.id ? { ...c, displayName: '利用者Ａ' } : c)) };
    const toBuf = (rows: string[][]) => {
      const b = new TextEncoder().encode([HEAD, ...rows].map((r) => r.join(',')).join('\n'));
      return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    };
    const first = ok(importBookings(toBuf([rec('2026/10/14', '利用者Ａ', '13:00', '14:00')]), data));
    const r = ok(
      importBookings(
        toBuf([rec('2026/10/14', '利用者Ａ', '10:00', '10:40'), rec('2026/10/14', '利用者Ａ', '10:00', '10:40')]),
        first.data,
      ),
    );
    expect(r.badRows).toEqual(['3行目：日付・開始・訪問先が 2行目と同じです']);
    expect(r.keptMissing).toBe(true);
    expect(r.removed).toBe(0);
  });
});
