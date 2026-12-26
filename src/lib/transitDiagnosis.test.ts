import { describe, expect, it } from 'vitest';
import type { TransitTable } from '../contracts/documents';
import { createDemoData } from '../seed';
import { encodeMarks } from '../transit/marks';
import {
  areaName,
  areaReachCsv,
  diagnoseTransit,
  diagnosisSummary,
  medianOf,
  percentText,
  reachLevelOf,
} from './transitDiagnosis';

describe('areaName', () => {
  it('旧町の住所は旧町にまとめる', () => {
    expect(areaName('豊岡市日高町日置1')).toBe('豊岡市日高町');
    expect(areaName('豊岡市城崎町湯島（城崎温泉駅）')).toBe('豊岡市城崎町');
    expect(areaName('豊岡市大手町（アイティ）')).toBe('豊岡市大手町');
    expect(areaName('豊岡市九日市下町')).toBe('豊岡市九日市下町');
    expect(areaName('')).toBe('住所なし');
  });
  it('区のある市は区でまとめる（京都市の「〜通〜上る」の住所も）', () => {
    expect(areaName('京都市上京区烏丸通丸太町上る（京都御苑）')).toBe('京都市上京区');
    expect(areaName('京都市東山区清水五丁目')).toBe('京都市東山区');
  });
});

describe('reachLevelOf・medianOf', () => {
  it('行き来できる割合で段を分ける（PRD D453）', () => {
    expect(reachLevelOf(7, 10)).toBe('good');
    expect(reachLevelOf(3, 10)).toBe('part');
    expect(reachLevelOf(2, 10)).toBe('none');
    expect(reachLevelOf(0, 0)).toBe('unknown');
  });
  it('中央値', () => {
    expect(medianOf([])).toBeNull();
    expect(medianOf([3, 1, 2])).toBe(2);
    expect(medianOf([4, 1, 2, 3])).toBe(2.5);
  });
  it('割合の文字', () => {
    expect(percentText(null)).toBe('—');
    expect(percentText(0.325)).toBe('33%');
  });
});

/** 3地点の小さな表：0↔1 は 20分、2 は 0・1 と公共交通で行き来できない */
function tinyData() {
  const data = createDemoData('2026-11-16');
  const pts = [
    { lat: 35.5, lng: 134.8 },
    { lat: 35.52, lng: 134.8 },
    { lat: 35.6, lng: 134.9 },
  ];
  const clients = data.clients.slice(0, 2).map((c, i) => ({
    ...c,
    stage: 'active' as const,
    place: { ...c.place, address: i === 0 ? '豊岡市中央町1' : '豊岡市城崎町湯島1', lat: pts[i]!.lat, lng: pts[i]!.lng },
  }));
  const staff = [{ ...data.staff[0]!, active: true, home: { address: '豊岡市城崎町湯島2', ...pts[2]! } }];
  const table: TransitTable = {
    at: 0,
    date: '2026-11-18',
    from: '09:00',
    to: '17:00',
    feeds: [{ orgId: 'o', feedId: 'f', orgName: '豊岡市', feedName: 'イナカー', license: 'CC BY 2.1 JP' }],
    points: pts,
    near: [[1], [0], []],
    seconds: [[1200], [1200], []],
    unreachable: [encodeMarks([2], 3), encodeMarks([2], 3), encodeMarks([0, 1], 3)],
  };
  return { data: { ...data, clients, staff, transit: table, roads: undefined }, table };
}

describe('diagnoseTransit', () => {
  it('表が無ければ null', () => {
    const { data } = tinyData();
    expect(diagnoseTransit({ ...data, transit: undefined })).toBeNull();
  });
  it('行き来できる組・できない組・段・地区を数える', () => {
    const { data } = tinyData();
    const d = diagnoseTransit(data)!;
    expect(d.pairs).toBe(3);
    expect(d.blockedPairs).toBe(2);
    const [a, b, s] = d.places;
    expect(a).toMatchObject({ kind: 'client', reach: 1, total: 2, level: 'part', busMin: 20, area: '豊岡市中央町' });
    expect(b).toMatchObject({ kind: 'client', reach: 1, total: 2, level: 'part' });
    expect(s).toMatchObject({ kind: 'staff', reach: 0, total: 2, level: 'none', busMin: null });
    // 0↔1 は直線 約2.2km × 1.3 ÷ 15km/h ≒ 11.6分 → 20分 は約 1.7倍
    expect(d.ratioPairs).toBe(1);
    expect(d.ratioMedian).toBeCloseTo(1.7, 1);
    expect(d.areas.map((x) => x.area).sort()).toEqual(['豊岡市中央町', '豊岡市城崎町'].sort());
  });
  it('公共交通と車（駐車込み）を比べる：駐車の分が無ければ車が速く、駐車に15分かかればバスが速い（PRD D454）', () => {
    const { data } = tinyData();
    // 0↔1 の車：直線 約2.2km × 1.3 ÷ 25km/h ≒ 6.9分。バスは 20分
    const noPark = diagnoseTransit({
      ...data,
      org: { ...data.org, lineTravel: { ...data.org.lineTravel, parkMinutes: 0 } },
    })!;
    expect(noPark.busWinPairs).toBe(0);
    expect(noPark.parkMinutes).toBe(0);
    const park = diagnoseTransit({
      ...data,
      org: { ...data.org, lineTravel: { ...data.org.lineTravel, parkMinutes: 15 } },
    })!;
    expect(park.busWinPairs).toBe(1);
    expect(park.parkMinutes).toBe(15);
    expect(park.places[0]!.busWins).toBe(1);
    // 公共交通で行けない組は車の勝ち
    expect(park.places[2]!.busWins).toBe(0);
    expect(park.areas.find((x) => x.area === '豊岡市中央町')!.busWinRate).toBe(0.5);
  });
  it('表に無い地点は unknown で組に数えない', () => {
    const { data } = tinyData();
    const moved = { ...data, staff: [{ ...data.staff[0]!, home: { address: 'x', lat: 36, lng: 135 } }] };
    const d = diagnoseTransit(moved)!;
    expect(d.pairs).toBe(1);
    expect(d.places[2]!.level).toBe('unknown');
  });
  it('CSV と要約に名前を入れない', () => {
    const { data, table } = tinyData();
    const d = diagnoseTransit({
      ...data,
      org: { ...data.org, lineTravel: { ...data.org.lineTravel, parkMinutes: 15 } },
    })!;
    const csv = areaReachCsv(d.areas);
    expect(csv.split('\r\n')[0]).toBe(
      '地区,訪問先の数,公共交通ではほぼ行けない訪問先の数,公共交通で行き来できる割合（%）,公共交通が車（駐車込み）より速い割合（%）',
    );
    expect(csv).toContain('豊岡市中央町,1,0,50,50');
    const text = diagnosisSummary(d, table, 'テスト事業所');
    for (const p of data.clients) expect(text).not.toContain(p.displayName);
    expect(text).toContain('3 組のうち 2 組（67%）');
    expect(text).toContain('駐車・玄関まで 15 分を含む）より速いか同じ組は 1 組（33%）');
    expect(text).toContain('豊岡市');
  });
});

describe('デモの京都市営バス・地下鉄の表（PRD D453）', () => {
  it('周辺部の訪問先で地区の差が出る：岩倉は公共交通ではほぼ行けず、東西線の醍醐とほかは行きやすい', () => {
    const d = diagnoseTransit(createDemoData('2026-12-16'))!;
    const level = (id: string) => d.places.find((p) => p.id === id)?.level;
    expect(level('c24')).toBe('none');
    expect(level('c25')).toBe('good');
    expect(level('c1')).toBe('good');
    expect(level('c22')).toBe('good');
    const none = d.areas.filter((a) => a.none > 0).map((a) => a.area);
    expect(none.sort()).toEqual(['京都市左京区']);
  });
});
