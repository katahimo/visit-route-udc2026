// 公共交通の所要の表（PRD D451。ADR-0115）のカードに出す文。純粋関数
import type { LatLng, TransitTable } from '../contracts/documents';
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
    no > 0 ? `。バスで行けない組が${no}あります（その区間は人ごとのバスで行けないときの手段で計ります）` : '';
  return missing > 0 ? `${head}${noText}。表に無い地点が${missing}あります（作り直すと入ります）` : `${head}${noText}`;
}

/** 表で「バスで行けない」と印を付けた組（向きのある組）の数（ADR-0116。印の無い古い表は 0） */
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
