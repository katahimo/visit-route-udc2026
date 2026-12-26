// 公共交通で回れる訪問・車が要る訪問（PRD D499。ADR-0131）
import { describe, expect, it } from 'vitest';
import type { DemoData } from '../contracts/data';
import type { TransitTable } from '../contracts/documents';
import { client, DATE, makeData, staff, visit } from '../matching/fixtures.testkit';
import { encodeMarks } from '../transit/marks';
import { carNeedOf, needCar, needCarRate, needLevelOf, needTotal, SLOW_GAP_MINUTES } from './carNeed';

const HOME = { lat: 34.69, lng: 135.19 };
const A = { lat: 34.7, lng: 135.2 };
const B = { lat: 34.75, lng: 135.25 };
const YM = DATE.slice(0, 7);

/** HOME ↔ A は便あり（25分・27分）。B との組はどれも公共交通で行けない */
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

/** 1人（車）が A（9:00）→ B（13:00）を回る日。車は駐車・玄関まで park 分を足す */
function data(park: number, over: Partial<DemoData> = {}): DemoData {
  const d = makeData({
    staff: [staff('s1', HOME.lat, HOME.lng)],
    clients: [
      client('a', A.lat, A.lng, { place: { address: '京都府京都市左京区岩倉長谷町', ...A, postalCode: '' } }),
      client('b', B.lat, B.lng, { place: { address: '京都府京都市伏見区醍醐高畑町', ...B, postalCode: '' } }),
    ],
    visits: [
      visit('v1', 'a', '09:00', '09:00', { windowKind: 'fixed', staffId: 's1' }),
      visit('v2', 'b', '13:00', '13:00', { windowKind: 'fixed', staffId: 's1' }),
    ],
    transit: table,
    ...over,
  });
  return { ...d, org: { ...d.org, lineTravel: { ...d.org.lineTravel, parkMinutes: park } } };
}

describe('区間の段（needLevelOf）', () => {
  it('行けなければ ×、車との差が15分以内（バスが速いを含む）なら ◎、超えると △', () => {
    expect(SLOW_GAP_MINUTES).toBe(15);
    expect(needLevelOf(null, 10)).toBe('none');
    expect(needLevelOf(5, 10)).toBe('bus');
    expect(needLevelOf(25, 10)).toBe('bus');
    expect(needLevelOf(25.5, 10)).toBe('slow');
  });
});

describe('月の区間を3段に分ける（carNeedOf）', () => {
  it('自宅→A→B→自宅の区間を、着く側（帰りは最後）の訪問先に付けて数える。車の人の区間も見る', () => {
    const c = carNeedOf(data(12), YM)!;
    // 自宅→A はバス25分・車（駐車12分込み）約17分で ◎。A→B・B→自宅は ×
    expect(c.legs).toEqual({ bus: 1, slow: 0, none: 2 });
    expect(c.staff).toBe(1);
    expect(c.skipped).toBe(0);
    expect(c.parkMinutes).toBe(12);
    expect(c.clients.map((x) => [x.clientId, x.count])).toEqual([
      ['b', { bus: 0, slow: 0, none: 2 }],
      ['a', { bus: 1, slow: 0, none: 0 }],
    ]);
    expect(c.areas.map((x) => x.area)).toEqual(['京都市伏見区', '京都市左京区']);
  });

  it('駐車・玄関までが短いと車が速く、差が15分を超える区間は △', () => {
    const c = carNeedOf(data(0), YM)!;
    expect(c.legs).toEqual({ bus: 0, slow: 1, none: 2 });
  });

  it('時刻表の表が無ければ null。訪問の無い月・利用中でない〈スタッフ〉の訪問は数えない', () => {
    expect(carNeedOf(data(12, { transit: undefined }), YM)).toBeNull();
    expect(needTotal(carNeedOf(data(12), '2026-01')!.legs)).toBe(0);
    const off = carNeedOf(data(12, { staff: [staff('s1', HOME.lat, HOME.lng, { active: false })] }), YM)!;
    expect(needTotal(off.legs)).toBe(0);
    expect(off.unassigned).toBe(2);
  });

  it('同じ地点どうしは数えない。移動時間を手で決めた訪問先・表に無い地点の区間は skipped', () => {
    const same = data(12, {
      visits: [
        visit('v1', 'a', '09:00', '09:00', { windowKind: 'fixed', staffId: 's1' }),
        visit('v2', 'a', '13:00', '13:00', { windowKind: 'fixed', staffId: 's1' }),
      ],
    });
    expect(carNeedOf(same, YM)!.legs).toEqual({ bus: 2, slow: 0, none: 0 });
    const fixed = data(12, {
      clients: [
        client('a', A.lat, A.lng),
        client('b', B.lat, B.lng, { place: { address: '', ...B, postalCode: '', travelMinutes: 40 } }),
      ],
    });
    const f = carNeedOf(fixed, YM)!;
    expect(f.legs).toEqual({ bus: 1, slow: 0, none: 0 });
    expect(f.skipped).toBe(2);
    const off = carNeedOf(data(12, { staff: [staff('s1', 35, 136)] }), YM)!;
    expect(off.legs).toEqual({ bus: 0, slow: 0, none: 1 });
    expect(off.skipped).toBe(2);
  });
});

describe('割合', () => {
  it('△×の数と割合（区間が無ければ null）', () => {
    expect(needCar({ bus: 3, slow: 1, none: 2 })).toBe(3);
    expect(needCarRate({ bus: 3, slow: 1, none: 0 })).toBe(0.25);
    expect(needCarRate({ bus: 0, slow: 0, none: 0 })).toBeNull();
  });
});
