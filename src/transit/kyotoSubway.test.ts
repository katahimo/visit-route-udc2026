// 京都市営地下鉄の CSV の読み方（ADR-0134）：列車の停車の順・日をまたぐ時刻・直通の区間・運行日
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mergeFeeds, subwayFeed, subwayRuns } from '../../scripts/lib/kyotoSubway';
import { servicesOn } from './calendar';
import { gtfsFeed } from './gtfs.testkit';

const DIR = 'scripts/data/kyoto-subway';
const FILES = ['tn020100', 'tn020101', 'tn020200', 'tn020201', 'tn010100', 'tn010101', 'tn010200', 'tn010201'];
const sheets = new Map(FILES.map((f) => [`${f}.csv`, readFileSync(`${DIR}/${f}.csv`, 'utf8')]));
const at = { lat: 35, lng: 135.7 };
const feed = subwayFeed(sheets, { 山科: at, 御陵: at, 烏丸御池: at, 京都: at }).feed;

describe('京都市営地下鉄の時刻表', () => {
  it('列車ごとに、停まる順に駅と時刻を並べる。直通の前の区間は先に、0時台は24時を超える時刻にする', () => {
    const text =
      '題,,,,\n行先（終着）,始発,御陵,蹴上,びわ湖浜大津\n蹴上,びわ湖浜大津,5:28,5:30,5:10\n蹴上,御陵,23:59,0:01,\n';
    expect(subwayRuns(text).map((r) => r.map((s) => [s.station, s.sec / 60]))).toEqual([
      [
        ['びわ湖浜大津', 310],
        ['御陵', 328],
        ['蹴上', 330],
      ],
      [
        ['御陵', 1439],
        ['蹴上', 1441],
      ],
    ]);
  });
  it('公開されている8枚を全部読め、停車の時刻は便の中で戻らない。位置の無い駅は除く', () => {
    expect([...sheets.values()].flatMap(subwayRuns)).toHaveLength(1358);
    expect(feed.stops.map((s) => s.name)).toEqual(['山科駅', '御陵駅', '烏丸御池駅', '京都駅']);
    expect(feed.trips.every((t) => t.times.every((x, i) => i === 0 || x.arr >= t.times[i - 1]!.dep))).toBe(true);
  });
  it('祝日と年末年始（12月30日から）は土曜・休日ダイヤ、12月29日は平日ダイヤ', () => {
    const on = (d: string) => [...servicesOn(feed, d)];
    for (const d of ['2026-12-28', '2026-12-29', '2027-01-04']) expect(on(d), d).toEqual(['subway:weekday']);
    for (const d of ['2026-12-27', '2026-12-30', '2027-01-01', '2027-02-11', '2027-03-22'])
      expect(on(d), d).toEqual(['subway:holiday']);
  });
  it('市バスのフィードと合わせても、便は自分の停留所に停まる', () => {
    const bus = gtfsFeed(
      [
        { id: 'A', at },
        { id: 'B', at },
      ],
      [
        {
          service: 'WK',
          stops: [
            ['A', '08:00'],
            ['B', '08:10'],
          ],
        },
      ],
    );
    const both = mergeFeeds(bus, feed);
    const names = (i: number) => both.trips[i]!.times.map((x) => both.stops[x.stop]!.name);
    expect(names(0)).toEqual(['停留所 A', '停留所 B']);
    expect(names(1)).toEqual(['烏丸御池駅', '京都駅']);
  });
});
