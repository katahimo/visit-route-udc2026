// 管理者設定の「公共交通の時刻表（GTFS）」（PRD D451。ADR-0115）：GTFSデータリポジトリの時刻表を端末に取り込み、
// 徒歩・待ち・乗換を含む公共交通の移動時間の表を作る。送るのは都道府県の番号とフィードの ID だけ
import { Bus } from 'lucide-react';
import { useId } from 'react';
import { TRANSIT_POINTS_MAX, TRANSIT_WALK_MAX_MIN } from '../contracts/documents';
import { jstDate, jstHhmm } from '../domain/time';
import { PREFECTURES, transitFeedText, transitProgressText, transitStatusText } from '../lib/transitView';
import { useConfirm } from './ConfirmDialog';
import './roadTravel.css';
import { useToast } from './Toast';
import { WithIcon } from './ui';
import { useTransitTable } from './useTransitTable';

export function TransitTableCard() {
  const t = useTransitTable();
  const toast = useToast();
  const confirmDialog = useConfirm();
  const titleId = useId();
  const prefId = useId();
  const busy = t.progress !== null;
  const cannot = t.points.length === 0 || t.points.length > TRANSIT_POINTS_MAX;

  const fetchNow = async () => {
    const r = await t.fetchNow();
    if (!r.ok) return toast(r.message);
    const skipped = r.skipped > 0 ? `（読めない時刻表${r.skipped}件は飛ばしました）` : '';
    toast(`${r.points}地点・時刻表${r.feeds}件で公共交通の移動時間を作りました${skipped}。予定の移動時間が変わります`);
  };
  const clear = async () => {
    const yes = await confirmDialog({
      title: '公共交通の移動時間を消しますか？',
      body: '直線距離からの見積もり（15km/h）に戻ります。もう一度押せば、また作れます。',
      confirmLabel: '消す',
    });
    if (!yes) return;
    t.clear();
    toast('公共交通の移動時間を消しました');
  };

  return (
    <section className="card stack" aria-labelledby={titleId} data-testid="transit-settings">
      <h2 id={titleId} className="feature-section-title">
        <Bus size={18} aria-hidden="true" />
        公共交通の時刻表（GTFS）
        {t.table && <span className="feature-badge">時刻表から</span>}
      </h2>
      <p className="sub">
        移動手段が「公共交通」の人の移動時間を、バスの時刻表（GTFS-JP）から、停留所までの徒歩・待ち・乗換を含めて計算します。
        時刻表は GTFSデータリポジトリから取り込み、計算はこの端末の中で行います。送るのは都道府県と時刻表の ID
        だけで、自宅・訪問先の位置や名前は送りません。
      </p>
      <p className="road-formula">
        移動（分）＝ 平日日中に10分おきに出たときの「着く時刻 −
        出る時刻」の平均（歩いたほうが早ければ歩き。便が無く歩くと
        {TRANSIT_WALK_MAX_MIN}
        分を超える出発は行けないとし、半分を超えて行けない組は「バスで行けない」。予約の要る便は除く）
      </p>
      <div className="row road-settings">
        <label className="road-setting" htmlFor={prefId}>
          <span>都道府県</span>
          <select
            id={prefId}
            value={t.pref}
            onChange={(e) => t.setPref(Number(e.target.value))}
            disabled={busy}
            data-testid="transit-pref"
          >
            {PREFECTURES.map((p) => (
              <option key={p.code} value={p.code}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn"
          onClick={() => void fetchNow()}
          disabled={busy || cannot}
          data-testid="transit-fetch"
        >
          <WithIcon icon={Bus}>{t.table ? '作り直す' : '時刻表から移動時間を作る'}</WithIcon>
        </button>
        {t.table && !busy && (
          <button type="button" className="btn btn-text" onClick={() => void clear()} data-testid="transit-clear">
            消す
          </button>
        )}
      </div>
      <div className="row road-status">
        <p className="sub" data-testid="transit-status" aria-live="polite">
          {t.progress
            ? transitProgressText(t.progress)
            : transitStatusText(t.table, t.points, (ms) => `${jstDate(ms)} ${jstHhmm(ms)}`)}
        </p>
        {busy && (
          <button type="button" className="btn" onClick={t.stop} data-testid="transit-stop">
            止める
          </button>
        )}
      </div>
      {t.table && t.table.feeds.length > 0 && (
        <details data-testid="transit-feeds">
          <summary className="sub">使った時刻表（{t.table.feeds.length}件）と出典</summary>
          <ul className="sub">
            {t.table.feeds.map((f) => (
              <li key={`${f.orgId}/${f.feedId}`}>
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
        </details>
      )}
      <p className="sub">
        時刻表：
        <a href="https://gtfs-data.jp/" target="_blank" rel="noreferrer">
          GTFSデータリポジトリ
        </a>
        （各事業者・自治体の GTFS-JP。ライセンスは上の一覧のとおり）
      </p>
    </section>
  );
}
