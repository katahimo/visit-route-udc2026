// 移動の診断の時間帯ごとの差（PRD D500。ADR-0132）
import { describe, expect, it } from 'vitest';
import type { TransitTable } from '../contracts/documents';
import { client, makeData, staff } from '../matching/fixtures.testkit';
import { encodeMarks } from '../transit/marks';
import { bandLabel, transitBands } from './transitBands';
import { diagnoseTransit } from './transitDiagnosis';

const P = [
  { lat: 35.5, lng: 134.8 },
  { lat: 35.52, lng: 134.8 },
  { lat: 35.6, lng: 134.9 },
];

/** 本体：0↔1 は 20分、2 はどことも行けない。朝は 2 とも行き来でき 0↔1 は 15分、夕は本体と同じで 0↔1 は 30分 */
const table: TransitTable = {
  at: 0,
  date: '2026-11-18',
  from: '09:00',
  to: '17:00',
  feeds: [],
  points: P,
  near: [[1], [0], []],
  seconds: [[1200], [1200], []],
  unreachable: [encodeMarks([2], 3), encodeMarks([2], 3), encodeMarks([0, 1], 3)],
  bands: [
    { from: '07:00', to: '10:00', seconds: [[900], [900], []], unreachable: ['', '', ''] },
    {
      from: '16:00',
      to: '19:00',
      seconds: [[1800], [1800], []],
      unreachable: [encodeMarks([2], 3), encodeMarks([2], 3), encodeMarks([0, 1], 3)],
    },
  ],
};

const data = (t: TransitTable | null = table) =>
  makeData({
    staff: [staff('s', P[2]!.lat, P[2]!.lng, { name: '自宅' })],
    clients: [
      client('a', P[0]!.lat, P[0]!.lng, { displayName: 'あ' }),
      client('b', P[1]!.lat, P[1]!.lng, { displayName: 'い' }),
    ],
    ...(t ? { transit: t } : {}),
  });

describe('時間帯ごとの差（transitBands）', () => {
  it('先頭は担当表の計算（本体）で、移動の診断と同じ数。続いて時間帯ごとの行けない組と比', () => {
    const b = transitBands(data())!;
    const d = diagnoseTransit(data())!;
    expect(b.rows.map((r) => [r.label, r.from, r.to, r.main])).toEqual([
      ['担当表の計算', '09:00', '17:00', true],
      ['朝', '07:00', '10:00', false],
      ['夕', '16:00', '19:00', false],
    ]);
    expect(b.rows[0]).toMatchObject({ pairs: d.pairs, blockedPairs: d.blockedPairs, ratioMedian: d.ratioMedian });
    // 朝は全部行ける（near に無い組も印が無ければ行ける）。比は 15分の組だけ
    expect(b.rows[1]).toMatchObject({ pairs: 3, blockedPairs: 0, ratioPairs: 1 });
    expect(b.rows[2]).toMatchObject({ pairs: 3, blockedPairs: 2, ratioPairs: 1 });
    expect(b.rows[1]!.ratioMedian!).toBeLessThan(b.rows[0]!.ratioMedian!);
    expect(b.rows[2]!.ratioMedian!).toBeGreaterThan(b.rows[0]!.ratioMedian!);
  });

  it('時間帯で行き来できる割合が大きく違う地点を、差の大きい順に挙げる', () => {
    const b = transitBands(data())!;
    // 自宅（2）は朝 2/2・夕 0/2、訪問先は朝 2/2・夕 1/2
    expect(b.gaps.map((g) => [g.id, g.rates, g.gap])).toEqual([
      ['s', [1, 0], 1],
      ['a', [1, 0.5], 0.5],
      ['b', [1, 0.5], 0.5],
    ]);
  });

  it('表が無い・時間帯ごとの所要の無い古い表は null', () => {
    expect(transitBands(data(null))).toBeNull();
    const { bands: _, ...old } = table;
    expect(transitBands(data(old))).toBeNull();
  });

  it('時間帯の名前', () => {
    expect(bandLabel('07:00')).toBe('朝');
    expect(bandLabel('10:00')).toBe('日中');
    expect(bandLabel('16:00')).toBe('夕');
  });
});
