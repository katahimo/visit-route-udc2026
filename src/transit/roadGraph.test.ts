import { describe, expect, it } from 'vitest';
import { encodeLine, lineMeters, RoadGraph, simplifyLine } from '../../scripts/lib/roadGraph';
import { decodeLine } from './ridePaths';

const p = (lat: number, lng: number) => ({ lat, lng });
/** 四角の道（北まわりは南まわりより長い）と、離れた所の短い道 */
const [a, b, c, d, n] = [p(35, 135), p(35, 135.01), p(35.01, 135.01), p(35.01, 135), p(35, 135.005)];
const graph = () =>
  new RoadGraph([
    [a, n, b],
    [b, c],
    [c, d],
    [d, a],
    [p(35.0051, 135.0051), p(35.0052, 135.0052)],
  ]);

describe('道の網', () => {
  it('道の途中へ寄せて、いちばん短い道を返す', () => {
    const g = graph();
    const from = g.snap(p(35.002, 135.0001));
    const to = g.snap(p(35.001, 135.0099));
    expect(from.meters).toBeLessThan(12);
    const line = g.path(from.node, to.node)!;
    expect(line).toHaveLength(5);
    expect(line[1]).toEqual(a);
    expect(line[3]).toEqual(b);
  });
  it('同じ線に2つ寄せても、間だけを通る', () => {
    const g = graph();
    const [x, y] = [g.snap(p(35.002, 135)), g.snap(p(35.004, 135))];
    expect(lineMeters(g.path(x.node, y.node)!)).toBeCloseTo(222, -1);
  });
  it('避ける点があれば回り道をする。離れた道には寄せない', () => {
    const g = graph();
    const [x, y, m] = [g.snap(a).node, g.snap(b).node, g.snap(n).node];
    expect(g.path(x, y, new Map([[m, 5000]]))).toContainEqual(d);
    expect(g.snap(p(35.005, 135.005)).meters).toBeGreaterThan(400);
  });
  it('形を保って点を減らし、文字にして戻せる', () => {
    const line = [a, p(35, 135.002), p(35.00001, 135.005), b, c];
    expect(simplifyLine(line, 4)).toEqual([a, b, c]);
    expect(decodeLine(encodeLine(line))).toEqual(line);
  });
});
