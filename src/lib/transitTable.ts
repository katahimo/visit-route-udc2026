/**
 * 公共交通の所要の表を、GTFSデータリポジトリ（gtfs-data.jp）の時刻表から作る。gtfs-data.jp を呼ぶ**ただ1か所**。
 * 呼ぶのは画面で利用者がボタンを押したときだけ。solver・matching・evaluate・seed・patterns・vacancy・reassign・excel・store からは呼ばない。
 *
 * 送るのは都道府県の番号とフィードの ID だけで、地点（自宅・訪問先）の緯度・経度は外に送らない。
 * 都道府県の時刻表をまるごと取り、乗り継ぎの探索（transit）はこの端末の中だけで行う（道路の表は地点を OSRM に送るのと違う点）。
 *
 * - フィード一覧：GET /v2/feeds?pref={都道府県番号}。廃止したフィードは除く
 * - 時刻表：GET /v2/organizations/{organization_id}/feeds/{feed_id}/files/feed.zip（S3 へ 302。fetch の既定で追う）
 * - 地点から TRANSIT_ACCESS_MAX_M 以内に停留所のあるフィードだけを使う。読めない zip・時刻表は飛ばす（skipped に数える）
 * 応答の形が違っていても落とさず badResponse で返す。途中で止めたら何も返さない。テストは fetch の偽物で行う。
 */

import {
  dateSchema,
  type LatLng,
  TRANSIT_POINTS_MAX,
  type TransitFeed,
  type TransitTable,
} from '../contracts/documents';
import { jstDate } from '../domain/time';
import {
  buildTransitTable,
  feedNearPoints,
  type GtfsFeedData,
  readGtfsZip,
  representativeDate,
  TRANSIT_BANDS_DEFAULT,
} from '../transit';

const GTFS_API = 'https://api.gtfs-data.jp/v2';
/** 京都府の都道府県番号（デモの舞台の京都市。ADR-0118） */
export const PREF_KYOTO = 26;
/** 同時に取る時刻表の数 */
const PARALLEL = 4;
/** 1回の問い合わせの時間切れ（ミリ秒） */
export const TRANSIT_TIMEOUT_MS = 30000;

export type TransitFail = 'tooMany' | 'empty' | 'noFeed' | 'timeout' | 'network' | 'badResponse' | 'aborted';
export type TransitResult =
  | { ok: true; table: TransitTable /** 読めずに飛ばしたフィードの数 */; skipped: number }
  | { ok: false; reason: TransitFail };
/** 進み具合：list＝フィード一覧を取る、feeds＝時刻表を取る（done/total 件）、compute＝所要を計算する */
export type TransitProgress = { phase: 'list' | 'feeds' | 'compute'; done: number; total: number };
export type TransitFetchFn = (
  url: string,
  init: { signal: AbortSignal },
) => Promise<{ ok: boolean; json(): Promise<unknown>; arrayBuffer(): Promise<ArrayBuffer> }>;
export type TransitOptions = {
  /** 都道府県の番号（既定 京都 26） */
  pref?: number;
  fetch?: TransitFetchFn;
  signal?: AbortSignal;
  timeoutMs?: number;
  onProgress?: (p: TransitProgress) => void;
  /** 作った時刻（ms。既定は Date.now()。代表日はこの日以降から選ぶ） */
  now?: number;
  /** 代表の時間帯（HH:MM。既定 09:00〜17:00） */
  from?: string;
  to?: string;
  /** 徒歩の道なり係数（既定 1.3。事業所の lineTravel.detourFactor を渡す） */
  detourFactor?: number;
};

/** 失敗の文（画面に出す） */
export const TRANSIT_FAIL_TEXT: Record<TransitFail, string> = {
  tooMany: `地点が${TRANSIT_POINTS_MAX}を超えるため作れません`,
  empty: '位置の登録された自宅・訪問先がありません',
  noFeed: '地点の近く（1km 以内）に停留所のある時刻表が見つかりませんでした',
  timeout: 'GTFSデータリポジトリが時間内に応えませんでした。時間をおいて押し直してください',
  network: 'GTFSデータリポジトリにつながりませんでした。通信を確かめて押し直してください',
  badResponse: 'GTFSデータリポジトリの応答を読めませんでした。時間をおいて押し直してください',
  aborted: '作るのを止めました',
};

class TransitError extends Error {
  constructor(readonly reason: TransitFail) {
    super(reason);
  }
}

/** フィード一覧の応答を読む（廃止したものは除く）。形が違えば null */
export function readFeedList(body: unknown): TransitFeed[] | null {
  const list = (body as { body?: unknown } | null)?.body;
  if (!Array.isArray(list)) return null;
  const str = (v: unknown): string => (typeof v === 'string' ? v : '');
  const out: TransitFeed[] = [];
  for (const f of list as Record<string, unknown>[]) {
    if (!f || typeof f !== 'object' || f.feed_is_discontinued === true) continue;
    const orgId = str(f.organization_id);
    const feedId = str(f.feed_id);
    if (orgId === '' || feedId === '') continue;
    const licenseUrl = str(f.feed_license_url);
    const published = str(f.last_published_at).slice(0, 10);
    out.push({
      orgId,
      feedId,
      orgName: str(f.organization_name),
      feedName: str(f.feed_name),
      license: str(f.feed_license),
      ...(licenseUrl !== '' ? { licenseUrl } : {}),
      ...(dateSchema.safeParse(published).success ? { publishedAt: published } : {}),
    });
  }
  return out;
}

export const transitFeedListUrl = (pref: number): string => `${GTFS_API}/feeds?pref=${pref}`;
export const transitFeedZipUrl = (orgId: string, feedId: string): string =>
  `${GTFS_API}/organizations/${encodeURIComponent(orgId)}/feeds/${encodeURIComponent(feedId)}/files/feed.zip`;

/** 1回の問い合わせ（時間切れ・止めるに対応）。応答が ok でなければ null */
async function request<T>(
  url: string,
  opts: TransitOptions,
  read: (res: Awaited<ReturnType<TransitFetchFn>>) => Promise<T>,
): Promise<T | null> {
  if (opts.signal?.aborted) throw new TransitError('aborted');
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  opts.signal?.addEventListener('abort', onAbort);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, opts.timeoutMs ?? TRANSIT_TIMEOUT_MS);
  const fail = () => new TransitError(opts.signal?.aborted ? 'aborted' : timedOut ? 'timeout' : 'network');
  try {
    const f = opts.fetch ?? (globalThis.fetch as unknown as TransitFetchFn);
    let res: Awaited<ReturnType<TransitFetchFn>>;
    try {
      res = await f(url, { signal: ctrl.signal });
    } catch {
      throw fail();
    }
    if (!res.ok) return null;
    try {
      return await read(res);
    } catch {
      // 本文を読む途中で切れた・止めた
      if (opts.signal?.aborted || timedOut) throw fail();
      return null;
    }
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onAbort);
  }
}

/** フィードの時刻表を取って読む。読めない（応答が ok でない・zip や CSV が壊れている）ときは null */
async function loadFeed(f: TransitFeed, opts: TransitOptions): Promise<GtfsFeedData | null> {
  const bytes = await request(
    transitFeedZipUrl(f.orgId, f.feedId),
    opts,
    async (r) => new Uint8Array(await r.arrayBuffer()),
  );
  if (!bytes) return null;
  try {
    return await readGtfsZip(bytes);
  } catch {
    return null;
  }
}

/** 全部のフィードを PARALLEL 件ずつ取り、地点の近くに停留所のあるものだけ残す */
async function loadNearFeeds(
  list: readonly TransitFeed[],
  points: readonly LatLng[],
  opts: TransitOptions,
): Promise<{ kept: { data: GtfsFeedData; meta: TransitFeed }[]; skipped: number }> {
  const slots: ({ data: GtfsFeedData; meta: TransitFeed } | null)[] = new Array(list.length).fill(null);
  // 1件でも通信に失敗したら、ほかの取得も止める（呼んだ側の中止もここに伝える）
  const inner = new AbortController();
  const onAbort = () => inner.abort();
  opts.signal?.addEventListener('abort', onAbort);
  const mine: TransitOptions = { ...opts, signal: inner.signal };
  let next = 0;
  let done = 0;
  let skipped = 0;
  const worker = async () => {
    while (next < list.length && !inner.signal.aborted) {
      const i = next++;
      const meta = list[i]!;
      const data = await loadFeed(meta, mine);
      if (!data) skipped++;
      else if (feedNearPoints(data, points))
        slots[i] = { data, meta: data.version !== undefined ? { ...meta, feedVersion: data.version } : meta };
      done++;
      opts.onProgress?.({ phase: 'feeds', done, total: list.length });
    }
  };
  try {
    await Promise.all(
      Array.from({ length: Math.min(PARALLEL, list.length) }, () =>
        worker().catch((e: unknown) => {
          inner.abort();
          throw e;
        }),
      ),
    );
  } finally {
    opts.signal?.removeEventListener('abort', onAbort);
  }
  // 呼んだ側が止めた（中の取得は aborted で終わる）
  if (opts.signal?.aborted) throw new TransitError('aborted');
  return { kept: slots.filter((s) => s !== null), skipped };
}

/**
 * 公共交通の所要の表を作る：都道府県のフィード一覧 → 時刻表（近くに停留所のあるものだけ使う）→ 代表日を選ぶ → 所要を計算して近い順に絞る。
 * points は lib/roadTable の roadPointsOf で集めた地点（位置のある自宅と、手で移動時間を決めた人・終了した人を除く訪問先）。
 * 地点は外に送らない。1回でも通信に失敗したら・止めたら表を返さない
 */
export async function fetchTransitTable(points: readonly LatLng[], opts: TransitOptions = {}): Promise<TransitResult> {
  if (points.length === 0) return { ok: false, reason: 'empty' };
  if (points.length > TRANSIT_POINTS_MAX) return { ok: false, reason: 'tooMany' };
  const now = opts.now ?? Date.now();
  try {
    opts.onProgress?.({ phase: 'list', done: 0, total: 1 });
    const list = readFeedList(await request(transitFeedListUrl(opts.pref ?? PREF_KYOTO), opts, (r) => r.json()));
    if (!list) return { ok: false, reason: 'badResponse' };
    const { kept, skipped } = await loadNearFeeds(list, points, opts);
    if (opts.signal?.aborted) return { ok: false, reason: 'aborted' };
    if (kept.length === 0) return { ok: false, reason: 'noFeed' };
    opts.onProgress?.({ phase: 'compute', done: 0, total: 1 });
    // 計算の前に1回ゆずり、画面に「計算中」を出す
    await new Promise<void>((r) => setTimeout(r, 0));
    if (opts.signal?.aborted) return { ok: false, reason: 'aborted' };
    const date = representativeDate(
      kept.map((k) => k.data),
      jstDate(now),
    );
    const table = buildTransitTable(points, kept, {
      date,
      at: now,
      ...(opts.from !== undefined ? { from: opts.from } : {}),
      ...(opts.to !== undefined ? { to: opts.to } : {}),
      ...(opts.detourFactor !== undefined ? { detourFactor: opts.detourFactor } : {}),
      // 時間帯ごとの所要（朝・日中・夕。ADR-0132）：移動の診断で時間帯の差を見るだけ
      bands: TRANSIT_BANDS_DEFAULT,
    });
    opts.onProgress?.({ phase: 'compute', done: 1, total: 1 });
    return { ok: true, table, skipped };
  } catch (e) {
    if (e instanceof TransitError) return { ok: false, reason: e.reason };
    throw e;
  }
}
