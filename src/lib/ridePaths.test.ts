import { describe, expect, it } from 'vitest';
import { distanceMeters } from '../domain/geo';
import pathsJson from '../seed/ridePathsKyoto.json';
import ridesJson from '../seed/ridesKyoto.json';
import type { RidePathTable } from '../transit/ridePaths';
import { decodeRides, type RideTable } from '../transit/rides';
import { hopPathFinder } from './ridePaths';
import { chooseRide } from './rides';

const table = ridesJson as RideTable;
const paths = pathsJson as RidePathTable;
const P = table.points.length;
const find = hopPathFinder(table, paths)!;

describe('乗り継ぎの道すじ', () => {
  it('便の表の行き方は、ほぼすべて、出発地から行き先まで切れ目なくつながる', () => {
    let [all, found, gap] = [0, 0, 0];
    table.rides[0]!.forEach((cell, c) => {
      const [from, to] = [table.points[Math.floor(c / P)]!, table.points[c % P]!];
      for (const t of decodeRides(table, cell).filter((_, i) => i % 10 === 0)) {
        all++;
        const path = find(from, to, chooseRide([t], 999, 0, 24 * 60)!);
        if (!path) continue;
        found++;
        const ends = path.parts.map((x) => [x.points[0]!, x.points.at(-1)!] as const);
        const joints = [from, ...ends.flat(), to];
        for (let i = 0; i < joints.length; i += 2) gap = Math.max(gap, distanceMeters(joints[i]!, joints[i + 1]!));
      }
    });
    expect(all).toBeGreaterThan(2000);
    expect(found / all).toBeGreaterThan(0.99);
    // 烏丸御池駅の位置は2路線の線路の中間なので、線路から約33m離れる
    expect(gap).toBeLessThan(40);
  });
  it('徒歩だけの行き方も道沿い。帰りは裏返した道', () => {
    const [i, j] = Object.keys(paths.walks)
      .find((k) => /^p\d+,p\d+$/.test(k))!
      .split(',')
      .map((x) => table.points[Number(x.slice(1))]!);
    const walk = chooseRide([], 20, 0, 600)!;
    const go = find(i!, j!, walk)!;
    expect(go.stops).toEqual([]);
    expect(find(j!, i!, walk)!.parts[0]!.points).toEqual([...go.parts[0]!.points].reverse());
  });
  it('表に無い地点・違う版の表では出さない', () => {
    expect(find({ lat: 35, lng: 135 }, table.points[0]!, chooseRide([], 20, 0, 600)!)).toBeNull();
    expect(hopPathFinder(table, { ...paths, feeds: [] })).toBeNull();
  });
});
