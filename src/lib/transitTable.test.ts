// GTFSデータリポジトリから公共交通の所要の表を作る：fetch の偽物で確かめる（地点を送らないことも）
import { describe, expect, it } from 'vitest';
import { TRANSIT_POINTS_MAX } from '../contracts/documents';
import { gtfsFiles, makeZip, north } from '../transit/gtfs.testkit';
import {
  fetchTransitTable,
  readFeedList,
  TRANSIT_FAIL_TEXT,
  type TransitFetchFn,
  type TransitProgress,
  transitFeedListUrl,
  transitFeedZipUrl,
} from './transitTable';

const A = { lat: 35.54321, lng: 134.81234 };
// 歩いて 20分以内（公共交通で行けない組にならない）
const B = north(A, 1_000);
const NOW = Date.parse('2026-11-15T03:00:00Z');

const entry = (orgId: string, feedId: string, over: Record<string, unknown> = {}) => ({
  organization_id: orgId,
  organization_name: `${orgId} 市`,
  feed_id: feedId,
  feed_name: `${feedId} バス`,
  feed_pref_id: 26,
  feed_license: 'CC BY 4.0',
  feed_license_url: 'https://creativecommons.org/licenses/by/4.0/deed.ja',
  feed_is_discontinued: false,
  last_published_at: '2026-03-09',
  ...over,
});

/** 近いフィード（A・B に停留所）と遠いフィード（北へ 100km） */
const nearZip = makeZip({
  ...gtfsFiles(
    [
      { id: 'a', at: A },
      { id: 'b', at: B },
    ],
    [
      {
        service: 'WK',
        stops: [
          ['a', '9:00'],
          ['b', '9:05'],
        ],
      },
    ],
  ),
  'feed_info.txt': 'feed_publisher_name,feed_version\n市,v2.6\n',
});
const farZip = makeZip(gtfsFiles([{ id: 'x', at: north(A, 100_000) }], []));

function fake(calls: string[], over: Record<string, () => ReturnType<TransitFetchFn>> = {}): TransitFetchFn {
  const res = (body: unknown, bytes?: Uint8Array) => ({
    ok: true,
    json: async () => body,
    arrayBuffer: async () => (bytes ?? new Uint8Array()).slice().buffer,
  });
  return async (url) => {
    calls.push(url);
    const special = over[url];
    if (special) return special();
    if (url === transitFeedListUrl(26))
      return res({
        code: 200,
        message: 'ok',
        body: [
          entry('near', 'bus'),
          entry('far', 'bus'),
          entry('old', 'bus', { feed_is_discontinued: true }),
          entry('broken', 'bus'),
        ],
      });
    if (url === transitFeedZipUrl('near', 'bus')) return res(null, nearZip);
    if (url === transitFeedZipUrl('far', 'bus')) return res(null, farZip);
    if (url === transitFeedZipUrl('broken', 'bus')) return res(null, new TextEncoder().encode('not zip'));
    return { ok: false, json: async () => null, arrayBuffer: async () => new ArrayBuffer(0) };
  };
}

describe('readFeedList', () => {
  it('廃止を除き、出典の項目を読む。形が違えば null', () => {
    expect(
      readFeedList({ body: [entry('o', 'f'), entry('d', 'f', { feed_is_discontinued: true }), { x: 1 }] }),
    ).toEqual([
      {
        orgId: 'o',
        feedId: 'f',
        orgName: 'o 市',
        feedName: 'f バス',
        license: 'CC BY 4.0',
        licenseUrl: 'https://creativecommons.org/licenses/by/4.0/deed.ja',
        publishedAt: '2026-03-09',
      },
    ]);
    expect(readFeedList({ code: 500 })).toBeNull();
    expect(readFeedList(null)).toBeNull();
  });
});

describe('fetchTransitTable', () => {
  it('近くに停留所のあるフィードだけで表を作る。読めない zip は飛ばす。送るのは都道府県とフィードの ID だけ', async () => {
    const calls: string[] = [];
    const progress: TransitProgress[] = [];
    const r = await fetchTransitTable([A, B], { fetch: fake(calls), now: NOW, onProgress: (p) => progress.push(p) });
    if (!r.ok) throw new Error(r.reason);
    expect(r.skipped).toBe(1);
    expect(r.table.feeds.map((f) => [f.orgId, f.feedVersion])).toEqual([['near', 'v2.6']]);
    // 2026-11-15（日）→ 代表日は 2026-11-18（水）
    expect(r.table.date).toBe('2026-11-18');
    expect(r.table.at).toBe(NOW);
    expect(r.table.points).toEqual([A, B]);
    expect(r.table.near).toEqual([[1], [0]]);
    // 9:00〜17:00 の 49 回のうち 9:00 だけ 5 分の便、ほかは歩き → 平均は歩きより短い
    expect(r.table.seconds[0]![0]).toBeLessThan(r.table.seconds[1]![0]!);
    expect(r.table.unreachable).toEqual(['', '']);
    // 廃止のフィードは取らない。地点の緯度・経度は URL に入らない
    expect(calls).not.toContain(transitFeedZipUrl('old', 'bus'));
    expect(calls).toHaveLength(4);
    for (const u of calls) expect(u).not.toMatch(/35\.5|134\.8/);
    expect(progress[0]).toEqual({ phase: 'list', done: 0, total: 1 });
    expect(progress.filter((p) => p.phase === 'feeds').at(-1)).toEqual({ phase: 'feeds', done: 3, total: 3 });
    expect(progress.at(-1)).toEqual({ phase: 'compute', done: 1, total: 1 });
  });

  it('地点が無い・多すぎる・近くにフィードが無い', async () => {
    const calls: string[] = [];
    expect(await fetchTransitTable([], { fetch: fake(calls) })).toEqual({ ok: false, reason: 'empty' });
    const many = Array.from({ length: TRANSIT_POINTS_MAX + 1 }, (_, i) => north(A, i));
    expect(await fetchTransitTable(many, { fetch: fake(calls) })).toEqual({ ok: false, reason: 'tooMany' });
    expect(calls).toEqual([]);
    expect(await fetchTransitTable([north(A, -50_000)], { fetch: fake(calls), now: NOW })).toEqual({
      ok: false,
      reason: 'noFeed',
    });
    expect(TRANSIT_FAIL_TEXT.noFeed).toContain('1km');
  });

  it('一覧の形が違えば badResponse、つながらなければ network', async () => {
    const bad = fake([], {
      [transitFeedListUrl(26)]: async () => ({
        ok: true,
        json: async () => ({}),
        arrayBuffer: async () => new ArrayBuffer(0),
      }),
    });
    expect(await fetchTransitTable([A], { fetch: bad })).toEqual({ ok: false, reason: 'badResponse' });
    const down = fake([], { [transitFeedZipUrl('near', 'bus')]: () => Promise.reject(new Error('down')) });
    expect(await fetchTransitTable([A], { fetch: down, now: NOW })).toEqual({ ok: false, reason: 'network' });
  });

  it('途中で止めたら何も返さない', async () => {
    const ctrl = new AbortController();
    const r = await fetchTransitTable([A, B], {
      fetch: fake([]),
      now: NOW,
      signal: ctrl.signal,
      onProgress: (p) => {
        if (p.phase === 'feeds' && p.done === 1) ctrl.abort();
      },
    });
    expect(r).toEqual({ ok: false, reason: 'aborted' });
  });
});
