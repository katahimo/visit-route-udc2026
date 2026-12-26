// 公共交通で回れる訪問・車が要る訪問のカード（PRD D499。ADR-0131）：移動の診断の画面に、選んでいる日の月の担当表の区間を
// ◎ 公共交通で十分・△ 公共交通だと遅い・× 公共交通で行けない に分けた数と割合、地区ごとの内訳、△×の多い訪問先を出す。
// 計算は lib/carNeed（端末の中だけ）。訪問先の名前は画面の中だけ（要約・CSV には入れない）
import { Signpost } from 'lucide-react';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useDay } from '../components/day';
import { SectionTitle } from '../components/ui';
import {
  type CarNeed,
  carNeedOf,
  NEED_LABEL,
  NEED_LEVELS,
  NEED_MARK,
  type NeedCount,
  type NeedLevel,
  needCar,
  needCarRate,
  needTotal,
  SLOW_GAP_MINUTES,
} from '../lib/carNeed';
import { ymText } from '../lib/dateText';
import { percentText, type ReachLevel } from '../lib/transitDiagnosis';
import { ymOf } from '../lib/ym';
import { useDemoData } from '../store';
import { REACH_COLOR } from './transitParts';

/** 段の色（移動の診断の段の色と同じ。印 ◎△× を必ず添える） */
const AS_REACH: Record<NeedLevel, ReachLevel> = { bus: 'good', slow: 'part', none: 'none' };
/** △×の多い訪問先の表に出す件数 */
const TOP_CLIENTS = 5;

export function CarNeedCard() {
  const { data } = useDemoData();
  const { date } = useDay();
  const ym = ymOf(date);
  const c = useMemo(() => carNeedOf(data, ym), [data, ym]);
  if (!c) return null;
  const total = needTotal(c.legs);
  return (
    <section className="card stack" data-testid="car-need">
      <SectionTitle icon={Signpost} aside={<span className="sub">{ymText(ym)}の担当表</span>}>
        車が要る訪問はどこか（ほかは公共交通で回れる）
      </SectionTitle>
      {total === 0 ? (
        <p className="sub" data-testid="car-need-empty">
          {ymText(ym)}は担当の決まった訪問がありません。
        </p>
      ) : (
        <>
          <p>
            {data.org.terms.staff} {c.staff} 人の訪問のあいだと自宅との行き帰り {total}{' '}
            区間を、公共交通と車の所要で比べました。
          </p>
          <div className="transit-tiles">
            {NEED_LEVELS.map((l) => (
              <div className="transit-tile" key={l} data-testid={`car-need-${l}`}>
                <LevelText level={l} />
                <strong className="transit-tile-num">{percentText(c.legs[l] / total)}</strong>
                <span className="sub">{c.legs[l]} 区間</span>
              </div>
            ))}
          </div>
          <p data-testid="car-need-lead">
            △・×
            の訪問が、駐車許可を申請する・車で回る候補です。周辺部に集まる所は、路線・デマンド型の見直しの材料になります。
          </p>
          <AreaNeedTable areas={c.areas} />
          <ClientNeedTable c={c} clientTerm={data.org.terms.client} />
          <p className="sub" data-testid="car-need-note">
            {[
              `◎ は公共交通が車より速いか、差が ${SLOW_GAP_MINUTES} 分以内。△ は ${SLOW_GAP_MINUTES} 分を超えて遅い。× は時刻表の表で公共交通で行けない区間です。`,
              `車の所要（駐車・玄関まで ${c.parkMinutes} 分を含む）は比べの基準として使うだけです。移動手段は問わず、全員の区間を見ます。`,
              c.unassigned > 0 ? `担当の決まっていない訪問 ${c.unassigned} 件は含めません。` : '',
              c.skipped > 0 ? `位置が無い・移動時間を決めた・表に無い地点の ${c.skipped} 区間は比べていません。` : '',
            ].join('')}
          </p>
        </>
      )}
    </section>
  );
}

/** 段の印と名前 */
function LevelText({ level }: { level: NeedLevel }) {
  return (
    <span className="transit-level" style={{ color: REACH_COLOR[AS_REACH[level]] }}>
      <span aria-hidden="true">{NEED_MARK[level]} </span>
      {NEED_LABEL[level]}
    </span>
  );
}

/** ◎△×の列の見出し */
function CountHeads() {
  return (
    <>
      {NEED_LEVELS.map((l) => (
        <th scope="col" className="num" key={l}>
          <span aria-hidden="true">{NEED_MARK[l]} </span>
          {NEED_LABEL[l]}
        </th>
      ))}
    </>
  );
}

/** ◎△×の数の列 */
function CountCells({ count }: { count: NeedCount }) {
  return (
    <>
      {NEED_LEVELS.map((l) => (
        <td className={`num${l === 'none' && count.none > 0 ? ' transit-bad' : ''}`} key={l}>
          {count[l]}
        </td>
      ))}
    </>
  );
}

/** 地区ごとの内訳（名前を出さない） */
function AreaNeedTable({ areas }: { areas: CarNeed['areas'] }) {
  return (
    <div className="table-scroll">
      <table className="transit-table" data-testid="car-need-areas">
        <thead>
          <tr>
            <th scope="col">地区</th>
            <CountHeads />
            <th scope="col" className="num">
              △×の割合
            </th>
          </tr>
        </thead>
        <tbody>
          {areas.map((a) => (
            <tr key={a.area}>
              <td>{a.area}</td>
              <CountCells count={a.count} />
              <td className="num">{percentText(needCarRate(a.count))}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** △×の多い訪問先（上位。名前は画面の中だけ） */
function ClientNeedTable({ c, clientTerm }: { c: CarNeed; clientTerm: string }) {
  const rows = c.clients.filter((x) => needCar(x.count) > 0).slice(0, TOP_CLIENTS);
  if (rows.length === 0)
    return (
      <p className="sub" data-testid="car-need-clients-none">
        △・× の区間のある{clientTerm}はありません。
      </p>
    );
  return (
    <div className="stack" data-testid="car-need-clients">
      <p className="sub">
        △・× の多い{clientTerm}（上位 {rows.length} 件）
      </p>
      <div className="table-scroll">
        <table className="transit-table">
          <thead>
            <tr>
              <th scope="col">名前</th>
              <th scope="col">地区</th>
              <CountHeads />
            </tr>
          </thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.clientId}>
                <td>
                  <Link to={`/clients/${x.clientId}`}>{x.name}</Link>
                </td>
                <td>{x.area}</td>
                <CountCells count={x.count} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
