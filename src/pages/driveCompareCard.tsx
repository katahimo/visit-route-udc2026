// 担当表の単位で「全員車だけ」と比べるカード（PRD D499。ADR-0131）：移動の診断の画面に、選んでいる日の月の担当表のまま
// 今の移動手段と全員車の移動時間・交通費・間に合わない訪問を並べる。計算は lib/driveCompare（端末の中だけ）
import { CarFront } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useDay } from '../components/day';
import { SectionTitle } from '../components/ui';
import { useFeature } from '../components/useFeature';
import { TRAVEL_MODE_LABELS } from '../lib/common';
import { ymText } from '../lib/dateText';
import {
  compareAllDrive,
  type DriveCompareRow,
  hoursDiffText,
  hoursText,
  type MoveLoad,
  moveMinutes,
} from '../lib/driveCompare';
import { ymOf } from '../lib/ym';
import { useDemoData } from '../store';

/** 数の差（全員車 − 今。0 は「差なし」） */
const countDiff = (n: number, unit: string): string =>
  n === 0 ? '差なし' : `${n > 0 ? '+' : '−'}${Math.abs(n)}${unit}`;

type Line = {
  key: string;
  label: string;
  text: (x: MoveLoad) => string;
  diff: (now: MoveLoad, car: MoveLoad) => string;
};

export function DriveCompareCard() {
  const { data } = useDemoData();
  const { date } = useDay();
  const terms = data.org.terms;
  const ym = ymOf(date);
  const fareOn = useFeature('fare') && data.org.fareYenPerKm > 0;
  const c = useMemo(() => compareAllDrive(data, ym), [data, ym]);
  const nameOf = new Map(data.staff.map((s) => [s.id, s.name]));
  const lines: Line[] = [
    {
      key: 'move',
      label: '移動時間の合計',
      text: (x) => hoursText(moveMinutes(x)),
      diff: (a, b) => hoursDiffText(moveMinutes(b) - moveMinutes(a)),
    },
    {
      key: 'travel',
      label: 'うち訪問のあいだ',
      text: (x) => hoursText(x.travel),
      diff: (a, b) => hoursDiffText(b.travel - a.travel),
    },
    {
      key: 'home',
      label: 'うち自宅との行き帰り',
      text: (x) => hoursText(x.home),
      diff: (a, b) => hoursDiffText(b.home - a.home),
    },
    ...(fareOn
      ? [
          {
            key: 'fare',
            label: '交通費',
            text: (x: MoveLoad) => `${x.fareYen.toLocaleString('ja-JP')}円`,
            diff: (a: MoveLoad, b: MoveLoad) => countDiff(b.fareYen - a.fareYen, '円'),
          },
        ]
      : []),
    {
      key: 'late',
      label: '間に合わない訪問',
      text: (x) => `${x.late}回`,
      diff: (a, b) => countDiff(b.late - a.late, '回'),
    },
    {
      key: 'blocked',
      label: 'バスで行けない区間',
      text: (x) => `${x.blocked}か所`,
      diff: (a, b) => countDiff(b.blocked - a.blocked, 'か所'),
    },
  ];

  return (
    <section className="card stack" data-testid="drive-compare">
      <SectionTitle icon={CarFront} aside={<span className="sub">{ymText(ym)}の担当表</span>}>
        全員車にしたら（担当と順はそのまま）
      </SectionTitle>
      {c.rows.length === 0 ? (
        <p className="sub" data-testid="drive-compare-empty">
          {ymText(ym)}は担当の決まった訪問がありません。
        </p>
      ) : (
        <>
          <div className="table-scroll">
            <table className="transit-table">
              <thead>
                <tr>
                  <th scope="col">月の合計</th>
                  <th scope="col" className="num">
                    今の移動手段
                  </th>
                  <th scope="col" className="num">
                    全員車
                  </th>
                  <th scope="col" className="num">
                    差
                  </th>
                </tr>
              </thead>
              <tbody>
                {lines.map((l) => (
                  <tr key={l.key} data-testid={`drive-compare-${l.key}`}>
                    <th scope="row">{l.label}</th>
                    <td className="num">{l.text(c.now)}</td>
                    <td className="num">{l.text(c.drive)}</td>
                    <td className="num">{l.diff(c.now, c.drive)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="sub" data-testid="drive-compare-note">
            {[
              `${terms.staff} ${c.rows.length} 人・${c.now.count} 件の訪問を、今の担当と順のまま計りました（組み直しません）。`,
              data.roads
                ? '車は道路の所要の表（駐車・玄関までを含む）で計ります。'
                : `車は直線距離からの見積もりに、駐車・玄関までの ${data.org.lineTravel.parkMinutes ?? 0} 分を足します。`,
              '全員車では「バスで行けない」区間は無くなります。',
              fareOn && c.now.fareYen === c.drive.fareYen
                ? '交通費は距離（直線距離からの見積もり）×単価なので、手段を変えても変わりません。'
                : '',
              c.notDrive === 0 ? '今は全員が車なので、差はありません。' : '',
            ].join('')}
          </p>
          <StaffBreakdown rows={c.rows} staffTerm={terms.staff} nameOf={nameOf} />
          <p className="sub">
            月は選んでいる日の月です。日ごとの拘束・移動は <Link to={`/workload?ym=${ym}`}>稼働の見込み</Link>
          </p>
        </>
      )}
    </section>
  );
}

/** 〈スタッフ〉ごとの内訳（開閉） */
function StaffBreakdown({
  rows,
  staffTerm,
  nameOf,
}: {
  rows: readonly DriveCompareRow[];
  staffTerm: string;
  nameOf: ReadonlyMap<string, string>;
}) {
  return (
    <details data-testid="drive-compare-staff">
      <summary>{staffTerm}ごとの内訳</summary>
      <div className="table-scroll">
        <table className="transit-table">
          <thead>
            <tr>
              <th scope="col">名前</th>
              <th scope="col">今の移動手段</th>
              <th scope="col" className="num">
                訪問
              </th>
              <th scope="col" className="num">
                今の移動時間
              </th>
              <th scope="col" className="num">
                全員車
              </th>
              <th scope="col" className="num">
                差
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.staffId}>
                <td>
                  <Link to={`/staff/${r.staffId}`}>{nameOf.get(r.staffId) ?? r.staffId}</Link>
                </td>
                <td>{TRAVEL_MODE_LABELS[r.mode]}</td>
                <td className="num">{r.now.count}件</td>
                <td className="num">{hoursText(moveMinutes(r.now))}</td>
                <td className="num">{hoursText(moveMinutes(r.drive))}</td>
                <td className="num">{hoursDiffText(moveMinutes(r.drive) - moveMinutes(r.now))}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
