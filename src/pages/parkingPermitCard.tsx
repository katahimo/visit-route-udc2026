// 駐車許可の申請の下ごしらえ（PRD D456。ADR-0119）：移動の診断の画面のカード。期間を選ぶと、車で回る訪問を〈スタッフ〉→ 管轄の警察署ごとに数え、
// 府警の別紙（一覧表）の形の Excel を書き出す。名前・住所はこの端末の中だけで扱い、外へは送らない（書き出したファイルを渡すのは押した人）
import { CarFront, Download } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useToast } from '../components/Toast';
import { SectionTitle, WithIcon } from '../components/ui';
import { jstDate } from '../domain/time';
import { saveBlob } from '../lib/download';
import { PERMIT_MAX_DAYS, parkingPermitPlan, weekdaysText } from '../lib/parkingPermit';
import { addMonths, daysBetween, monthDates, ymOf } from '../lib/ym';
import { useDemoData } from '../store';

/** 府警の駐車許可申請手続のページ */
const PERMIT_GUIDE_URL = 'https://www.pref.kyoto.jp/fukei/kotu/kisei_k/procedure/chusha_kyoka.html';

/** 既定の期間：来月の1日〜末日（申請は前もって行う） */
function nextMonth(today: string): { from: string; to: string } {
  const days = monthDates(addMonths(ymOf(today), 1));
  return { from: days[0]!, to: days[days.length - 1]! };
}

/** 期間の誤り（正しければ null） */
function periodError(from: string, to: string): string | null {
  if (from === '' || to === '') return '期間の始めと終わりを入れてください';
  if (from > to) return '終わりは始め以降の日にしてください';
  if (daysBetween(from, to) + 1 > PERMIT_MAX_DAYS) return `期間は${PERMIT_MAX_DAYS}日までにしてください`;
  return null;
}

export function ParkingPermitCard() {
  const { data } = useDemoData();
  const toast = useToast();
  const titleId = useId();
  const fromId = useId();
  const toId = useId();
  const terms = data.org.terms;
  const [period, setPeriod] = useState(() => nextMonth(jstDate(Date.now())));
  const error = periodError(period.from, period.to);
  const plan = useMemo(() => (error ? null : parkingPermitPlan(data, period.from, period.to)), [data, period, error]);
  const places = plan ? plan.staff.reduce((n, s) => n + s.stations.reduce((m, g) => m + g.places.length, 0), 0) : 0;

  const download = async () => {
    if (!plan) return;
    const { parkingPermitWorkbook } = await import('../excel');
    const blob = await parkingPermitWorkbook(plan, {
      from: period.from,
      to: period.to,
      reason: `訪問サービスを利用する${terms.client}の居宅に訪問するため`,
      clientTerm: terms.client,
      staffTerm: terms.staff,
    });
    saveBlob(blob, `駐車許可の一覧表_${period.from}_${period.to}.xlsx`);
    toast('駐車許可の一覧表を書き出しました（名前の入った控えのシートは提出しません）');
  };

  return (
    <section className="card stack" aria-labelledby={titleId} data-testid="permit-card">
      <div id={titleId}>
        <SectionTitle icon={CarFront}>駐車許可の申請の下ごしらえ</SectionTitle>
      </div>
      <p className="sub">
        車で回る訪問（移動手段が車の{terms.staff}と、公共交通で行けない区間を車で行く{terms.staff}
        の訪問）を、管轄の警察署ごとにまとめます。京都府警の駐車許可は車ごと・場所ごとで、一覧表は警察署ごとに分けて作ります。
        許可を受けられるかは警察署が個別に審査します（
        <a href={PERMIT_GUIDE_URL} target="_blank" rel="noreferrer">
          京都府警「駐車許可申請手続」
        </a>
        ）。
      </p>
      <div className="row permit-period">
        <label htmlFor={fromId}>
          期間
          <input
            id={fromId}
            type="date"
            value={period.from}
            onChange={(e) => setPeriod((p) => ({ ...p, from: e.target.value }))}
            data-testid="permit-from"
          />
        </label>
        <span aria-hidden="true">〜</span>
        <label htmlFor={toId}>
          <span className="sr-only">期間の終わり</span>
          <input
            id={toId}
            type="date"
            value={period.to}
            onChange={(e) => setPeriod((p) => ({ ...p, to: e.target.value }))}
            data-testid="permit-to"
          />
        </label>
      </div>
      {error && (
        <p className="warn-text" role="alert">
          {error}
        </p>
      )}
      {plan && <PermitSummary plan={plan} staffTerm={terms.staff} />}
      {plan?.fallbackWithoutTable && (
        <p className="sub" data-testid="permit-no-table">
          公共交通の時刻表の表が無いため、公共交通で行けない区間を車で行く{terms.staff}の訪問は数えていません。
        </p>
      )}
      <div className="row">
        <button
          type="button"
          className="btn"
          onClick={() => void download()}
          disabled={!plan || places === 0}
          data-testid="permit-download"
        >
          <WithIcon icon={Download}>一覧表を書き出す（Excel）</WithIcon>
        </button>
        <span className="sub">名前・住所はこの端末の中だけで扱います</span>
      </div>
    </section>
  );
}

/** 〈スタッフ〉（車）×警察署ごとの場所の数 */
function PermitSummary({
  plan,
  staffTerm,
}: {
  plan: NonNullable<ReturnType<typeof parkingPermitPlan>>;
  staffTerm: string;
}) {
  if (plan.staff.length === 0) return <p data-testid="permit-empty">この期間に車で回る訪問はありません。</p>;
  return (
    <div className="table-scroll">
      <table className="transit-table" data-testid="permit-table">
        <thead>
          <tr>
            <th scope="col">{staffTerm}</th>
            <th scope="col">車で回る訪問</th>
            <th scope="col">管轄の警察署</th>
            <th scope="col" className="num">
              場所
            </th>
            <th scope="col">曜日</th>
          </tr>
        </thead>
        <tbody>
          {plan.staff.flatMap((s) =>
            s.stations.map((g, i) => (
              <tr key={`${s.staffId}-${g.station}`}>
                <td>{i === 0 ? s.staffName : ''}</td>
                <td>{i === 0 ? (s.via === 'drive' ? 'すべて（車）' : '公共交通で行けない区間') : ''}</td>
                <td>{g.known ? g.station : <span className="warn-text">{g.station}（確かめる）</span>}</td>
                <td className="num">{g.places.length}</td>
                <td>{weekdaysText([...new Set(g.places.flatMap((p) => p.weekdays))])}</td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </div>
  );
}
