// 日の予定の文に添える移動の目安（PRD D502）：lib/mailTravel と、メールの行への入り方
import { describe, expect, it } from 'vitest';
import type { DemoData } from '../contracts/data';
import type { TransitTable } from '../contracts/documents';
import { client, DATE, makeData, staff, visit } from '../matching/fixtures.testkit';
import { encodeMarks } from '../transit/marks';
import { dayMailRows } from './dayMail';
import { withTravel } from './mailTravel';
import { MAILTO_LIMIT } from './mailto';

const HOME = { lat: 35.0, lng: 135.7 };
const A = { lat: 35.01, lng: 135.71 };
const B = { lat: 35.02, lng: 135.72 };
/** 自宅→A 20.5分、A→B 30分。noBus なら A→B は公共交通で行けない */
const table = (noBus: boolean): TransitTable => ({
  at: 0,
  date: DATE,
  from: '09:00',
  to: '18:00',
  feeds: [],
  points: [HOME, A, B],
  near: [[1, 2], noBus ? [0] : [0, 2], [1, 0]],
  seconds: [[1230, 3000], noBus ? [1230] : [1230, 1800], [1800, 3000]],
  unreachable: ['', noBus ? encodeMarks([2], 3) : '', ''],
});
const data = (o: { noBus?: boolean; fallback?: 'BICYCLE'; transit?: false } = {}): DemoData =>
  makeData({
    staff: [
      staff('s1', HOME.lat, HOME.lng, {
        name: '山田 花',
        travelMode: 'TRANSIT',
        ...(o.fallback && { transitFallback: o.fallback }),
      }),
    ],
    clients: [client('a', A.lat, A.lng, { displayName: '青葉' }), client('b', B.lat, B.lng, { displayName: '若葉' })],
    visits: [
      visit('v1', 'a', '09:00', '09:00', { windowKind: 'fixed', staffId: 's1', durationMinutes: 60 }),
      visit('v2', 'b', '11:00', '11:00', {
        windowKind: 'fixed',
        staffId: 's1',
        durationMinutes: 60,
      }),
    ],
    ...(o.transit !== false && { transit: table(o.noBus ?? false) }),
  });
const text = (d: DemoData, mapsOn = true) =>
  dayMailRows(d, DATE, { notesOn: true, mapsOn, includeKeys: false, confirming: false, limit: MAILTO_LIMIT }).rows[0]!
    .text.full;

describe('日の予定の文の移動の目安', () => {
  it('前の場所からの分（切り上げ）と、間に合う出発の時刻。乗る便の時刻は道順で確かめると添える', () => {
    const t = text(data());
    expect(t).toContain('   移動：自宅から公共交通で約21分（8:39までに出発）');
    expect(t).toContain('   移動：青葉様から公共交通で約30分（10:30までに出発）');
    expect(t).toContain('乗る便の時刻は、出発の前に「道順」を開いて確かめてください');
  });
  it('前の訪問の終わりに間に合わない区間は、出発の時刻を付けない', () => {
    const d = data();
    const [a, b] = d.clients;
    const list = withTravel(d, d.staff[0]!, [
      { start: 540, end: 600, client: a, visit: undefined },
      { start: 610, end: 670, client: b, visit: undefined },
    ]);
    expect(list.map((v) => v.travel)).toEqual([
      { by: '公共交通', minutes: 21, leaveBy: 519 },
      { by: '公共交通', minutes: 30, leaveBy: null },
    ]);
  });
  it('公共交通で行けない区間は、代わりの手段で書く。手段が無ければ行けないと書く', () => {
    expect(text(data({ noBus: true, fallback: 'BICYCLE' }))).toMatch(/青葉様から自転車で約\d+分/);
    expect(text(data({ noBus: true }))).toContain('   移動：青葉様から公共交通では行けません');
  });
  it('時刻表の表が無ければ断り書きを出さない。道順の機能を切れば移動の目安も入れない', () => {
    const t = text(data({ transit: false }));
    expect(t).toMatch(/自宅から公共交通で約\d+分/);
    expect(t).not.toContain('時刻表から求めた平均');
    expect(text(data(), false)).not.toContain('移動：');
  });
});
