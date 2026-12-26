// 人ごとの移動の行列と、公共交通で行けないときの手段（PRD D452。ADR-0116）：手段の組ごとの行列・公共交通で行けない組の計り方・つながない組の可否と理由
import { describe, expect, it } from 'vitest';
import { ROAD_TRAVEL_DEFAULT, type Staff, type TransitTable } from '../contracts/documents';
import { estimateLeg } from '../domain/geo';
import { explain, normalize, score } from '../evaluate';
import { encodeMarks } from '../transit/marks';
import { client, DATE, makeData, staff, visit } from './fixtures.testkit';
import { compile, NO_TRANSIT_LABEL, NO_TRANSIT_RULE_ID, roadMinutes } from './index';
import { blockedLegs, routeCost, scheduleRoute, travelOf } from './timing';
import { travelMatrices } from './travel';

const HOME = { lat: 34.69, lng: 135.19 };
const A = { lat: 34.7, lng: 135.2 };
const B = { lat: 34.75, lng: 135.25 };

/** HOME → A・A → HOME は便あり。B との組はどれも公共交通で行けない（印あり） */
const table: TransitTable = {
  at: 0,
  date: '2026-11-18',
  from: '09:00',
  to: '17:00',
  feeds: [],
  points: [HOME, A, B],
  near: [[1], [0], []],
  seconds: [[1500], [1620], []],
  unreachable: [encodeMarks([2], 3), encodeMarks([2], 3), encodeMarks([0, 1], 3)],
};

const transit = (id: string, fallback?: Staff['transitFallback']) =>
  staff(id, HOME.lat, HOME.lng, { travelMode: 'TRANSIT', ...(fallback ? { transitFallback: fallback } : {}) });

const data = (people: Staff[], t: TransitTable | null = table) =>
  makeData({
    staff: people,
    clients: [client('a', A.lat, A.lng), client('b', B.lat, B.lng)],
    visits: [visit('v1', 'a', '09:00', '09:00'), visit('v2', 'b', '13:00', '13:00')],
    ...(t ? { transit: t } : {}),
  });

/** 地点の番号：自宅は人の番号、訪問先は人の数＋訪問の番号 */
const pts = (n: number) => ({ a: n, b: n + 1 });

describe('手段の組ごとの行列（同じ組の人は共有）', () => {
  it('移動手段と、公共交通なら公共交通で行けないときの手段の組ごとに1つ。無い transitFallback は NONE', () => {
    const p = compile(
      data([
        transit('n'),
        transit('bi', 'BICYCLE'),
        transit('dr', 'DRIVE'),
        staff('car', HOME.lat, HOME.lng),
        transit('n2', 'NONE'),
        staff('car2', HOME.lat, HOME.lng, { transitFallback: 'BICYCLE' }),
      ]),
      DATE,
    );
    expect(p.travels.map((t) => t.key)).toEqual(['TRANSIT:NONE', 'TRANSIT:BICYCLE', 'TRANSIT:DRIVE', 'DRIVE']);
    // 公共交通でない人の transitFallback は効かない（車の行列を共有）
    expect(p.staff.map((s) => s.travel)).toEqual([0, 1, 2, 3, 0, 3]);
  });

  it('訪問先どうしの区間も担当する人の手段で計る（前は事業所の多数決の手段）', () => {
    const p = compile(data([transit('n'), transit('n2'), staff('car', HOME.lat, HOME.lng)]), DATE);
    const { a } = pts(3);
    // 自宅→A：公共交通の人は表の所要、車の人は車
    expect(travelOf(p, 0).minutes[0]![a]).toBe(25);
    expect(travelOf(p, 2).minutes[2]![a]).toBe(estimateLeg(HOME, A, 'DRIVE').seconds / 60);
    // A → 自宅：公共交通の人は表、車の人は車（多数決が公共交通でも、車の人の区間は車）
    expect(travelOf(p, 2).minutes[a]![2]).toBe(estimateLeg(A, HOME, 'DRIVE').seconds / 60);
    expect(travelOf(p, 0).minutes[a]![0]).toBe(27);
  });
});

describe('公共交通で行けない組の計り方', () => {
  const p = compile(data([transit('n'), transit('bi', 'BICYCLE'), transit('dr', 'DRIVE')]), DATE);
  const { a, b } = pts(3);

  it('自転車は直線距離からの見積もり、車は車の区間と同じ（道路の表が無ければ直線距離から）', () => {
    expect(travelOf(p, 1).minutes[a]![b]).toBe(estimateLeg(A, B, 'BICYCLE').seconds / 60);
    expect(travelOf(p, 1).meters[a]![b]).toBe(estimateLeg(A, B, 'BICYCLE').meters);
    expect(travelOf(p, 2).minutes[a]![b]).toBe(estimateLeg(A, B, 'DRIVE').seconds / 60);
    expect(travelOf(p, 1).blocked).toBeNull();
    expect(travelOf(p, 2).blocked).toBeNull();
    // 公共交通で行ける組は表のまま
    expect(travelOf(p, 1).minutes[0]![a]).toBe(25);
  });

  it('車は道路の表と補正があればそれを使う', () => {
    const d = data([transit('dr', 'DRIVE')]);
    d.roads = { at: 0, points: [A, B], near: [[1], [0]], seconds: [[600], [660]], meters: [[5000], [5100]] };
    const q = compile(d, DATE);
    const { a: qa, b: qb } = pts(1);
    expect(travelOf(q, 0).minutes[qa]![qb]).toBe(roadMinutes(600, ROAD_TRAVEL_DEFAULT));
    expect(travelOf(q, 0).meters[qa]![qb]).toBe(5000);
  });

  it('手段が無い（NONE）なら、つながない組（blocked）にして歩いた見込みを入れる', () => {
    const m = travelOf(p, 0);
    expect(m.blocked?.[a]![b]).toBe(true);
    expect(m.blocked?.[0]![b]).toBe(true);
    expect(m.blocked?.[0]![a]).toBe(false);
    expect(m.minutes[a]![b]).toBe(estimateLeg(A, B, 'WALK').seconds / 60);
  });

  it('印の無い古い表は今までどおり（表に無い組は直線距離からの見積もりと残した一番遠い組の大きいほう）', () => {
    const { unreachable: _, ...old } = table;
    const q = compile(data([transit('n')], old), DATE);
    const { a: qa, b: qb } = pts(1);
    expect(travelOf(q, 0).blocked).toBeNull();
    expect(travelOf(q, 0).minutes[qa]![qb]).toBe(estimateLeg(A, B, 'TRANSIT').seconds / 60);
  });

  it('表が無い・表に無い地点は直線距離からの見積もり', () => {
    const q = compile(data([transit('n')], null), DATE);
    expect(travelOf(q, 0).blocked).toBeNull();
    const { a: qa, b: qb } = pts(1);
    expect(travelOf(q, 0).minutes[qa]![qb]).toBe(estimateLeg(A, B, 'TRANSIT').seconds / 60);
    const far = { lat: 34.8, lng: 135.3 };
    const r = travelMatrices([HOME, far], [null, null], ['s', 'c'], [transit('n')], null, null);
    expect(r.travels[0]!.blocked).toBeNull();
  });
});

describe('つながない組の可否と理由', () => {
  it('つながない区間を含む列は strict で不可・費用は Infinity。手で入れた担当は必須の違反（公共交通で行けない）', () => {
    const p = compile(data([transit('n'), transit('bi', 'BICYCLE')]), DATE);
    expect(scheduleRoute(p, 0, [0, 1], 'strict')).toBeNull();
    expect(routeCost(p, 0, [0, 1])).toBe(Number.POSITIVE_INFINITY);
    expect(blockedLegs(p, 0, [0, 1])).toEqual([1, 2]);
    expect(blockedLegs(p, 0, [0])).toEqual([]);
    expect(scheduleRoute(p, 0, [0, 1], 'lenient')).not.toBeNull();
    // 自転車の人は回れる
    expect(scheduleRoute(p, 1, [0, 1], 'strict')).not.toBeNull();
    const s = score(p, { n: ['v1', 'v2'] });
    expect(s.hardViolations).toContainEqual({
      visitId: 'v2',
      staffId: 'n',
      kind: 'notAllowed',
      label: NO_TRANSIT_LABEL,
    });
    expect(score(p, { bi: ['v1', 'v2'] }).hardViolations).toEqual([]);
  });

  it('担当なしの理由に「公共交通で行けない」（どの位置に入れても B との区間がつながらない）', () => {
    const p = compile(data([transit('n')]), DATE);
    const e = explain(p, { n: ['v1'] }).find((x) => x.visitId === 'v2')!;
    expect(e.staffId).toBeNull();
    expect(e.reasons[0]).toMatchObject({ ruleId: NO_TRANSIT_RULE_ID, label: `n：${NO_TRANSIT_LABEL}` });
  });

  it('点数の下限は担当できる人の行列の最小（つながない組は使わない）', () => {
    const p = compile(data([transit('n'), transit('bi', 'BICYCLE')]), DATE);
    const scale = normalize(p);
    expect(scale.lowerBound).toBeLessThanOrEqual(score(p, { bi: ['v1', 'v2'] }).total + 1e-9);
  });
});
