// 公共交通の所要の表（GTFS の時刻表）を移動の行列に使う
import { describe, expect, it } from 'vitest';
import type { TransitTable } from '../contracts/documents';
import { estimateLeg } from '../domain/geo';
import { client, DATE, makeData, staff, visit } from './fixtures.testkit';
import { compile } from './index';
import { travelOf } from './timing';
import { transitModelOf } from './transit';

const HOME = { lat: 34.69, lng: 135.19 };
const A = { lat: 34.7, lng: 135.2 };
const B = { lat: 34.75, lng: 135.25 };

/** HOME・A・B の表（B への・からの組は残っていない） */
const table: TransitTable = {
  at: 0,
  date: '2026-11-18',
  from: '09:00',
  to: '17:00',
  feeds: [{ orgId: 'o', feedId: 'f', orgName: '市', feedName: 'バス', license: 'CC BY 4.0' }],
  points: [HOME, A, B],
  near: [[1], [0], []],
  seconds: [[1500], [1620], []],
};

describe('transitModelOf', () => {
  it('表が無い・空なら null', () => {
    expect(transitModelOf(undefined)).toBeNull();
    expect(transitModelOf({ ...table, points: [], near: [], seconds: [] })).toBeNull();
  });

  it('向きのある組を引く。表に無い地点・残していない組は null。一番遠い残した組', () => {
    const m = transitModelOf(table)!;
    expect(m.lookup(HOME, A)).toBe(1500);
    expect(m.lookup(A, HOME)).toBe(1620);
    expect(m.lookup(HOME, B)).toBeNull();
    expect(m.lookup(HOME, { lat: 1, lng: 1 })).toBeNull();
    expect(m.lookup({ lat: 34.690001, lng: 135.190001 }, A)).toBe(1500);
    expect(m.farthest(HOME)).toBe(1500);
    expect(m.farthest(B)).toBeNull();
  });
});

describe('compile の移動の行列と公共交通の所要の表', () => {
  const data = (mode: 'TRANSIT' | 'DRIVE' = 'TRANSIT') =>
    makeData({
      staff: [staff('s1', HOME.lat, HOME.lng, { travelMode: mode })],
      clients: [client('a', A.lat, A.lng), client('b', B.lat, B.lng)],
      visits: [visit('v1', 'a', '09:00', '09:00'), visit('v2', 'b', '13:00', '13:00')],
      transit: table,
    });

  it('公共交通の区間は表の所要（分）。距離は直線距離からの見積もりのまま（交通費は変えない）', () => {
    const p = compile(data(), DATE);
    expect(travelOf(p, 0).minutes[0]![1]).toBe(25);
    expect(travelOf(p, 0).minutes[1]![0]).toBe(27);
    expect(travelOf(p, 0).meters[0]![1]).toBe(estimateLeg(HOME, A, 'TRANSIT').meters);
  });

  it('表に残さなかった遠い組は、直線距離からの見積もりと残した一番遠い組の大きいほう', () => {
    const p = compile(data(), DATE);
    expect(travelOf(p, 0).minutes[0]![2]).toBe(Math.max(estimateLeg(HOME, B, 'TRANSIT').seconds, 1500) / 60);
    const d = data();
    d.transit = { ...table, seconds: [[9000], [1620], []] };
    expect(travelOf(compile(d, DATE), 0).minutes[0]![2]).toBe(150);
    // B の行は空：直線距離からの見積もり
    expect(travelOf(compile(d, DATE), 0).minutes[2]![0]).toBe(estimateLeg(B, HOME, 'TRANSIT').seconds / 60);
  });

  it('車の区間は使わない。表が無ければ今までどおり', () => {
    expect(travelOf(compile(data('DRIVE'), DATE), 0).minutes[0]![1]).toBe(estimateLeg(HOME, A, 'DRIVE').seconds / 60);
    const d = data();
    delete d.transit;
    expect(travelOf(compile(d, DATE), 0).minutes[0]![1]).toBe(estimateLeg(HOME, A, 'TRANSIT').seconds / 60);
  });
});
