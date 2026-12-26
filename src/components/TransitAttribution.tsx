// 公共交通の時刻表の出典（PRD D451・D455。ADR-0115・0118）：使った時刻表の一覧（ライセンスへのリンク）と取り寄せ先の帰属表示。
// 公共交通オープンデータセンターのデータを使った表は、利用者への通知（出典・保証しない・事業者へ問い合わせない・問い合わせ先）も出す。
// 管理者設定の時刻表のカードと移動の診断で同じものを使う
import type { TransitSource, TransitTable } from '../contracts/documents';
import {
  KYOTO_SUBWAY_CREDIT,
  odptNoticeLines,
  TRANSIT_SOURCE_INFO,
  transitFeedText,
  transitSourcesOf,
} from '../lib/transitView';

/** 使った時刻表の一覧（ライセンスのリンクつき） */
export function TransitFeedList({ table }: { table: TransitTable }) {
  return (
    <ul className="sub">
      {table.feeds.map((f) => (
        <li key={`${f.source ?? 'gtfsData'}/${f.orgId}/${f.feedId}`}>
          {f.licenseUrl ? (
            <a href={f.licenseUrl} target="_blank" rel="noreferrer">
              {transitFeedText(f)}
            </a>
          ) : (
            transitFeedText(f)
          )}
        </li>
      ))}
    </ul>
  );
}

/** 取り寄せ先の帰属表示（表が無ければ GTFSデータリポジトリ）と、odpt のときの利用者への通知 */
export function TransitAttribution({ table }: { table: TransitTable | undefined }) {
  const sources: TransitSource[] = table ? transitSourcesOf(table) : ['gtfsData'];
  return (
    <div className="stack" data-testid="transit-attribution">
      <p className="sub">
        時刻表：
        {sources.map((s, i) => (
          <span key={s}>
            {i > 0 && '・'}
            <a href={TRANSIT_SOURCE_INFO[s].url} target="_blank" rel="noreferrer">
              {TRANSIT_SOURCE_INFO[s].name}
            </a>
          </span>
        ))}
        （各事業者・自治体の GTFS-JP。ライセンスは使った時刻表の一覧のとおり）
      </p>
      {sources.includes('kyotoCity') && <p className="sub">{KYOTO_SUBWAY_CREDIT}</p>}
      {sources.includes('odpt') && (
        <ul className="sub" data-testid="transit-odpt-notice">
          {odptNoticeLines().map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
