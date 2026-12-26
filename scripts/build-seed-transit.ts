// デモデータに初めから入れておく公共交通の所要の表（PRD D451・D455。ADR-0115・ADR-0118）を作り、JSON に書く。
// 時刻表は公共交通オープンデータセンター（ODPT）の京都市営バスの GTFS（公共交通オープンデータ基本ライセンス）。
//
// 地下鉄は京都市オープンデータの時刻表（CC BY 4.0。scripts/data/kyoto-subway/ に置いてある。ADR-0134）を合わせて、1つの網で乗り継ぐ。
//
// 使い方（どちらか）：
//   1. 開発者サイトのアクセストークンを環境変数で渡して取る：ODPT_TOKEN=... npx vite-node scripts/build-seed-transit.ts
//   2. データカタログサイトから落とした zip を渡す：npx vite-node scripts/build-seed-transit.ts .odpt/Kyoto_City_Bus_GTFS.zip
// トークンはリポジトリ・ログに出さない。取った zip は .odpt/ に置き、コミットしない（.gitignore）。
// 同梱するのは地点どうしの所要の平均（日中と、朝・日中・夕の時間帯ごと）だけで、時刻表は復元できない（基本ライセンス第8条4(1)）。
// 京都市営バスの版が変わったら（データカタログサイトの有効期間）、RESOURCE_DATE を直して作り直す（第4条2(4)）。
// 計算は端末の中だけ（地点は外に送らない）。プロキシの内側では NODE_USE_ENV_PROXY=1
import { readFileSync, writeFileSync } from 'node:fs';
import { type TransitFeed, transitTableSchema } from '../src/contracts/documents';
import { jstDate } from '../src/domain/time';
import { roadPointsOf } from '../src/lib/roadTable';
import { transitUnreachableCount } from '../src/lib/transitView';
import { createDemoData } from '../src/seed';
import {
  buildTransitTable,
  feedNearPoints,
  readGtfsZip,
  representativeDate,
  TRANSIT_BANDS_DEFAULT,
} from '../src/transit';
import { readKyotoSubway, SUBWAY_META } from './lib/kyotoSubway';

const OUT = 'src/seed/transitKyoto.json';
/** データカタログサイトの資源の日付（京都市営バス-20261217。有効期間 2026-12-01〜2027-03-31） */
const RESOURCE_DATE = '20261217';
const ZIP_URL = 'https://api.odpt.org/api/v4/files/odpt/KyotoMunicipalTransportation/Kyoto_City_Bus_GTFS.zip';

/** 出典（画面の帰属表示と利用者への通知に出す。PRD D455） */
const FEED_META: TransitFeed = {
  orgId: 'KyotoMunicipalTransportation',
  feedId: 'Kyoto_City_Bus_GTFS',
  orgName: '京都市交通局',
  feedName: '京都市営バス',
  license: '公共交通オープンデータ基本ライセンス',
  licenseUrl: 'https://developer.odpt.org/terms/data_basic_license.html',
  publishedAt: `${RESOURCE_DATE.slice(0, 4)}-${RESOURCE_DATE.slice(4, 6)}-${RESOURCE_DATE.slice(6, 8)}`,
  source: 'odpt',
};

async function zipBytes(): Promise<Uint8Array> {
  const path = process.argv[2];
  if (path) return new Uint8Array(readFileSync(path));
  const token = process.env.ODPT_TOKEN;
  if (!token) throw new Error('zip のパスか、環境変数 ODPT_TOKEN を渡してください');
  const url = `${ZIP_URL}?date=${RESOURCE_DATE}&acl:consumerKey=${encodeURIComponent(token)}`;
  const res = await fetch(url);
  // URL にトークンが入るので、失敗の文には状態の番号だけを出す
  if (!res.ok) throw new Error(`時刻表を取れませんでした（HTTP ${res.status}）`);
  return new Uint8Array(await res.arrayBuffer());
}

async function main() {
  const data = createDemoData('2026-12-14');
  const points = roadPointsOf(data, '2026-12-14');
  const feed = await readGtfsZip(await zipBytes());
  if (!feedNearPoints(feed, points)) throw new Error('デモの地点の近くに停留所がありません');
  const now = Date.now();
  const subway = readKyotoSubway().feed;
  const date = representativeDate([feed, subway], jstDate(now));
  const meta: TransitFeed = feed.version !== undefined ? { ...FEED_META, feedVersion: feed.version } : FEED_META;
  const table = transitTableSchema.parse(
    buildTransitTable(
      points,
      [
        { data: feed, meta },
        { data: subway, meta: SUBWAY_META },
      ],
      {
        date,
        at: now,
        detourFactor: data.org.lineTravel.detourFactor,
        // 時間帯ごとの所要（朝・日中・夕。ADR-0132）：移動の診断で時間帯の差を見るだけ（担当表の計算は本体の平均）
        bands: TRANSIT_BANDS_DEFAULT,
      },
    ),
  );
  writeFileSync(OUT, `${JSON.stringify(table)}\n`);
  console.log(
    `${OUT}：${table.points.length}地点・停留所 ${feed.stops.length}・便 ${feed.trips.length}・版 ${meta.feedVersion ?? '（なし）'}・代表日 ${table.date}・公共交通で行けない組 ${transitUnreachableCount(table)}`,
  );
}

void main();
