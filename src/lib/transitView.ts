// 公共交通の所要の表（PRD D451。ADR-0115）のカードに出す文。純粋関数
import { type LatLng, TRANSIT_SOURCES, type TransitSource, type TransitTable } from '../contracts/documents';
import { decodeMarks, hasMark } from '../transit/marks';
import { roadMissingCount } from './roadTable';
import type { TransitProgress } from './transitTable';

/** 都道府県（番号・名前）。GTFSデータリポジトリの pref に渡す番号は JIS の都道府県コード */
export const PREFECTURES: readonly { code: number; name: string }[] = [
  '北海道',
  '青森県',
  '岩手県',
  '宮城県',
  '秋田県',
  '山形県',
  '福島県',
  '茨城県',
  '栃木県',
  '群馬県',
  '埼玉県',
  '千葉県',
  '東京都',
  '神奈川県',
  '新潟県',
  '富山県',
  '石川県',
  '福井県',
  '山梨県',
  '長野県',
  '岐阜県',
  '静岡県',
  '愛知県',
  '三重県',
  '滋賀県',
  '京都府',
  '大阪府',
  '兵庫県',
  '奈良県',
  '和歌山県',
  '鳥取県',
  '島根県',
  '岡山県',
  '広島県',
  '山口県',
  '徳島県',
  '香川県',
  '愛媛県',
  '高知県',
  '福岡県',
  '佐賀県',
  '長崎県',
  '熊本県',
  '大分県',
  '宮崎県',
  '鹿児島県',
  '沖縄県',
].map((name, i) => ({ code: i + 1, name }));

/** 「2026-11-18」→「11月18日（水）」 */
function transitDateText(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const w = '日月火水木金土'[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${m}月${d}日（${w}）`;
}

/** 表の状態の文（作っていない・作った地点数と代表日・表に無い地点） */
export function transitStatusText(
  table: TransitTable | undefined,
  points: readonly LatLng[],
  at: (ms: number) => string,
): string {
  if (!table) return '作っていません。公共交通の移動は直線距離から見積もっています（15km/h）';
  const missing = roadMissingCount(table, points);
  const head =
    `${table.points.length}地点・時刻表${table.feeds.length}件で作りました（${at(table.at)}）。` +
    `${transitDateText(table.date)}の ${table.from}〜${table.to} に10分おきに出たときの平均（徒歩・待ち・乗換を含む）`;
  const no = transitUnreachableCount(table);
  const noText =
    no > 0 ? `。公共交通で行けない組が${no}あります（その区間は人ごとの公共交通で行けないときの手段で計ります）` : '';
  return missing > 0 ? `${head}${noText}。表に無い地点が${missing}あります（作り直すと入ります）` : `${head}${noText}`;
}

/** 表で「公共交通で行けない」と印を付けた組（向きのある組）の数（ADR-0116。印の無い古い表は 0） */
export function transitUnreachableCount(table: TransitTable): number {
  let n = 0;
  for (const code of table.unreachable ?? []) {
    const bits = decodeMarks(code);
    for (let j = 0; j < table.points.length; j++) if (hasMark(bits, j)) n++;
  }
  return n;
}

/** 作っている途中の文 */
export function transitProgressText(p: TransitProgress): string {
  switch (p.phase) {
    case 'list':
      return '時刻表の一覧を取っています';
    case 'feeds':
      return `時刻表を取っています（${p.done}/${p.total}）`;
    case 'compute':
      return '移動時間を計算しています';
    default: {
      const _: never = p.phase;
      return _;
    }
  }
}

/** 出典の1行（「豊岡市・コバス（CC BY 2.1 JP）」） */
export function transitFeedText(feed: TransitTable['feeds'][number]): string {
  return `${feed.orgName}・${feed.feedName}（${feed.license}）`;
}

/** 取り寄せ先の名前と、帰属表示のリンク先（PRD D455。ADR-0118） */
export const TRANSIT_SOURCE_INFO: Record<TransitSource, { name: string; url: string }> = {
  gtfsData: { name: 'GTFSデータリポジトリ', url: 'https://gtfs-data.jp/' },
  odpt: { name: '公共交通オープンデータセンター', url: 'https://www.odpt.org/' },
  kyotoCity: { name: '京都市オープンデータ', url: 'https://data.city.kyoto.lg.jp/dataset/00692/' },
};

/** 表に使った取り寄せ先（重なりなし。フィードの source が無ければ gtfsData。並びは TRANSIT_SOURCES の順） */
export function transitSourcesOf(table: Pick<TransitTable, 'feeds'>): TransitSource[] {
  const used = new Set(table.feeds.map((f) => f.source ?? 'gtfsData'));
  return TRANSIT_SOURCES.filter((s) => used.has(s));
}

/** 京都市営地下鉄の時刻表を使うときの出典（CC BY 4.0：加工したことを書く。駅の位置も。ADR-0134） */
export const KYOTO_SUBWAY_CREDIT =
  '地下鉄は「京都市営地下鉄時刻表」（京都市、CC BY 4.0）を加工して作成。駅の位置は「国土数値情報（鉄道データ）」（国土交通省、CC BY 4.0）を加工して作成';

/**
 * アプリの問い合わせ先のメール（公共交通オープンデータ基本ライセンスの利用者への通知で出す。PRD D455）。
 * '' は未設定（最後の行を出さない）。odpt のデータを使う表を初期データに入れるときは必ず決める（seed のテストで確かめる）
 */
export const APP_CONTACT_EMAIL = 'contact@katahimo.com';

/**
 * 公共交通オープンデータセンターのデータを使うときに利用者へ知らせる文（開発者ガイドラインの「アプリ利用者への通知」。PRD D455）。
 * 問い合わせ先のメールは APP_CONTACT_EMAIL（未設定なら最後の行を出さない）
 */
export function odptNoticeLines(email: string = APP_CONTACT_EMAIL): string[] {
  const lines = [
    '本アプリが利用する公共交通データの出典は、公共交通オープンデータセンターです。',
    '公共交通事業者から提供されたデータを元にしていますが、正確性・完全性は保証されません。',
    '本アプリの表示内容について、公共交通事業者へ直接問い合わせないでください。',
  ];
  if (email !== '') lines.push(`本アプリへのお問い合わせ：${email}`);
  return lines;
}
