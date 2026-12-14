// 担当表の単位で「全員車だけ」と比べる（PRD D499。ADR-0131）
import { describe, expect, it } from 'vitest';
import type { DemoData } from '../contracts/data';
import type { Staff, TransitTable } from '../contracts/documents';
import { client, DATE, makeData, staff, visit } from '../matching/fixtures.testkit';
import { encodeMarks } from '../transit/marks';
import { allDriveData, compareAllDrive, hoursDiffText, hoursText, moveMinutes } from './driveCompare';
import { workMonth } from './workload';

const HOME = { lat: 34.69, lng: 135.19 };
const A = { lat: 34.7, lng: 135.2 };
const B = { lat: 34.75, lng: 135.25 };
const YM = DATE.slice(0, 7);

/** HOME ↔ A は便あり。B との組はどれもバスで行けない */
const table: TransitTable = {
  at: 0,
  date: DATE,
  from: '09:00',
  to: '17:00',
  feeds: [],
  points: [HOME, A, B],
  near: [[1], [0], []],
  seconds: [[1500], [1620], []],
  unreachable: [encodeMarks([2], 3), encodeMarks([2], 3), encodeMarks([0, 1], 3)],
};

/** 1人が A（9:00）→ B（13:00）を回る日 */
function data(person: Partial<Staff>, over: Partial<DemoData> = {}): DemoData {
  return makeData({
    staff: [staff('s1', HOME.lat, HOME.lng, person)],
    clients: [client('a', A.lat, A.lng), client('b', B.lat, B.lng)],
    visits: [
      visit('v1', 'a', '09:00', '09:00', { windowKind: 'fixed', staffId: 's1' }),
      visit('v2', 'b', '13:00', '13:00', { windowKind: 'fixed', staffId: 's1' }),
    ],
    transit: table,
    ...over,
  });
}

describe('全員車のデータ（allDriveData）', () => {
  it('移動手段を車にし、バスで行けないときの手段を外す。元のデータは書き換えず、車の人はそのまま', () => {
    const d = makeData({
      staff: [
        staff('t', 0, 0, { travelMode: 'TRANSIT', transitFallback: 'BICYCLE' }),
        staff('w', 0, 0, { travelMode: 'WALK' }),
        staff('c', 0, 0),
      ],
    });
    const car = allDriveData(d);
    expect(car).not.toBe(d);
    expect(car.staff.map((s) => [s.travelMode, s.transitFallback])).toEqual([
      ['DRIVE', undefined],
      ['DRIVE', undefined],
      ['DRIVE', undefined],
    ]);
    expect('transitFallback' in car.staff[0]!).toBe(false);
    expect(car.staff[2]).toBe(d.staff[2]);
    expect(d.staff[0]!.travelMode).toBe('TRANSIT');
    expect(d.staff[0]!.transitFallback).toBe('BICYCLE');
  });
});

describe('今の手段と全員車の比べ（compareAllDrive）', () => {
  it('歩きの人は車にすると移動が短くなる。担当と件数は変わらない', () => {
    const d = data({ travelMode: 'WALK' });
    const c = compareAllDrive(d, YM);
    expect(c.rows.map((r) => [r.staffId, r.mode])).toEqual([['s1', 'WALK']]);
    expect(c.notDrive).toBe(1);
    expect(c.now.count).toBe(2);
    expect(c.drive.count).toBe(2);
    expect(moveMinutes(c.drive)).toBeLessThan(moveMinutes(c.now));
    expect(c.now.home).toBeGreaterThan(0);
    // 合計は稼働の見込み（workMonth）の移動と同じ計り方
    const stats = workMonth(d, YM).flatMap((x) => x.stats);
    expect(moveMinutes(c.now)).toBeCloseTo(
      stats.reduce((n, x) => n + x.travel + x.home, 0),
      6,
    );
  });

  it('バスで行けない区間は全員車で無くなる', () => {
    const c = compareAllDrive(data({ travelMode: 'TRANSIT' }), YM);
    // HOME→A は行ける、A→B・B→HOME は行けない
    expect(c.now.blocked).toBe(2);
    expect(c.drive.blocked).toBe(0);
  });

  it('時間の約束に間に合わない訪問を数える（歩きで遠いと間に合わず、車なら間に合う）', () => {
    const d = data(
      { travelMode: 'WALK' },
      {
        visits: [
          visit('v1', 'a', '09:00', '09:00', { windowKind: 'fixed', staffId: 's1' }),
          visit('v2', 'b', '10:40', '10:40', { windowKind: 'fixed', staffId: 's1' }),
        ],
      },
    );
    const c = compareAllDrive(d, YM);
    expect(c.now.late).toBe(1);
    expect(c.drive.late).toBe(0);
  });

  it('全員が車なら差は無い。訪問の無い月は空', () => {
    const c = compareAllDrive(data({}), YM);
    expect(c.notDrive).toBe(0);
    expect(c.drive).toEqual(c.now);
    expect(compareAllDrive(data({}), '2026-01').rows).toEqual([]);
  });
});

describe('時間の文字', () => {
  it('小数1桁の時間・差の符号', () => {
    expect(hoursText(90)).toBe('1.5時間');
    expect(hoursText(0)).toBe('0.0時間');
    expect(hoursDiffText(-186)).toBe('−3.1時間');
    expect(hoursDiffText(30)).toBe('+0.5時間');
    expect(hoursDiffText(2)).toBe('差なし');
  });
});
