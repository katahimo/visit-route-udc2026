// 移動の診断（PRD D453。ADR-0117）の部品：数字の札・地図・時間帯ごとの表（PRD D500。ADR-0132）・地区ごとの表・地点ごとの表・出典
import { Clock, MapPinned, Table2, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { RouteMap } from '../components/RouteMap';
import { TransitAttribution, TransitFeedList } from '../components/TransitAttribution';
import { SectionTitle } from '../components/ui';
import type { TransitTable } from '../contracts/documents';
import { TRAVEL_MODE_LABELS } from '../lib/common';
import type { MapPoint } from '../lib/routeView';
import { BAND_GAP_MIN, type TransitBands } from '../lib/transitBands';
import {
  type AreaReach,
  percentText,
  REACH_LABEL,
  REACH_MARK,
  type ReachLevel,
  type ReachPlace,
  type TransitDiagnosis,
} from '../lib/transitDiagnosis';

/** 段の色（文字の印 ◎△× を必ず添える。色だけで分けない） */
export const REACH_COLOR: Record<ReachLevel, string> = {
  good: '#37734f',
  part: '#8a5a00',
  none: '#b8393a',
  unknown: '#6f6058',
};
const LEVELS: readonly ReachLevel[] = ['good', 'part', 'none', 'unknown'];

/** 上の数字の札3つ */
export function TransitTiles({ d, clientTerm }: { d: TransitDiagnosis; clientTerm: string }) {
  const clients = d.places.filter((p) => p.kind === 'client' && p.level !== 'unknown');
  const none = clients.filter((p) => p.level === 'none').length;
  return (
    <div className="transit-tiles" data-testid="transit-tiles">
      <div className="transit-tile">
        <span className="transit-tile-label">公共交通で行き来できない組</span>
        <strong className="transit-tile-num">{percentText(d.pairs > 0 ? d.blockedPairs / d.pairs : null)}</strong>
        <span className="sub">
          訪問先・自宅の {d.pairs} 組のうち {d.blockedPairs} 組
        </span>
      </div>
      <div className="transit-tile" data-testid="transit-tile-car">
        <span className="transit-tile-label">公共交通が車より速い組</span>
        <strong className="transit-tile-num">{percentText(d.pairs > 0 ? d.busWinPairs / d.pairs : null)}</strong>
        <span className="sub">
          車は駐車・玄関まで {d.parkMinutes} 分を含む（{d.pairs} 組のうち {d.busWinPairs} 組）
        </span>
      </div>
      <div className="transit-tile">
        <span className="transit-tile-label">時刻表の所要 ÷ 直線距離の見積もり</span>
        <strong className="transit-tile-num">{d.ratioMedian === null ? '—' : `約${d.ratioMedian}倍`}</strong>
        <span className="sub">待ち・停留所までの徒歩を含む（{d.ratioPairs} 組の中央値）</span>
      </div>
      <div className="transit-tile">
        <span className="transit-tile-label">公共交通ではほぼ行けない{clientTerm}</span>
        <strong className="transit-tile-num">
          {none} / {clients.length}
        </strong>
        <span className="sub">ほかの訪問先・自宅の3割未満にしか公共交通で行けない</span>
      </div>
    </div>
  );
}

/** 地図の点：訪問先は段の印、〈スタッフ〉の自宅は「家」（色は段） */
function mapPoints(places: readonly ReachPlace[]): MapPoint[] {
  return places.map((p) => ({
    lat: p.at.lat,
    lng: p.at.lng,
    label: p.kind === 'staff' ? '家' : REACH_MARK[p.level],
    color: REACH_COLOR[p.level],
  }));
}

/** 地図と凡例 */
export function TransitMap({ places, staffTerm }: { places: readonly ReachPlace[]; staffTerm: string }) {
  return (
    <section className="card stack" data-testid="transit-map">
      <SectionTitle icon={MapPinned}>公共交通で行き来できる範囲</SectionTitle>
      <RouteMap points={mapPoints(places)} height={360} />
      <ul className="transit-legend">
        {LEVELS.map((l) => (
          <li key={l}>
            <span className="transit-dot" style={{ background: REACH_COLOR[l] }} aria-hidden="true">
              {REACH_MARK[l]}
            </span>
            {REACH_LABEL[l]}
          </li>
        ))}
        <li>
          <span className="transit-dot" style={{ background: REACH_COLOR.good }} aria-hidden="true">
            家
          </span>
          {staffTerm}の自宅（色は同じ段）
        </li>
      </ul>
    </section>
  );
}

/** 時間帯ごとの表（PRD D500。ADR-0132）：行き来できない組の割合と、時刻表 ÷ 直線の中央値。下に時間帯の差が大きい地点 */
export function BandTable({ b }: { b: TransitBands }) {
  const bands = b.rows.filter((r) => !r.main);
  return (
    <section className="card stack" data-testid="transit-bands">
      <SectionTitle icon={Clock} aside={<span className="sub">担当表の計算は平均のまま</span>}>
        時間帯ごとの公共交通
      </SectionTitle>
      <div className="table-scroll">
        <table className="transit-table">
          <thead>
            <tr>
              <th scope="col">時間帯</th>
              <th scope="col">出発</th>
              <th scope="col" className="num">
                公共交通で行き来できない組
              </th>
              <th scope="col" className="num">
                時刻表の所要 ÷ 直線距離の見積もり
              </th>
            </tr>
          </thead>
          <tbody>
            {b.rows.map((r) => (
              <tr key={`${r.from}-${r.to}-${r.main}`} data-testid={r.main ? 'transit-band-main' : 'transit-band'}>
                <th scope="row">{r.label}</th>
                <td>
                  {r.from}〜{r.to}
                </td>
                <td className="num">
                  {percentText(r.pairs > 0 ? r.blockedPairs / r.pairs : null)}（{r.blockedPairs} / {r.pairs} 組）
                </td>
                <td className="num">{r.ratioMedian === null ? '—' : `約${r.ratioMedian}倍`}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {b.gaps.length === 0 ? (
        <p className="sub" data-testid="transit-band-gaps-none">
          時間帯で、行き来できる地点の割合が {Math.round(BAND_GAP_MIN * 100)} ポイント以上違う地点はありません。
        </p>
      ) : (
        <div className="table-scroll" data-testid="transit-band-gaps">
          <table className="transit-table">
            <thead>
              <tr>
                <th scope="col">時間帯で差の大きい地点</th>
                <th scope="col">地区</th>
                {bands.map((r) => (
                  <th key={r.from} scope="col" className="num">
                    {r.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.gaps.map((g) => (
                <tr key={`${g.kind}-${g.id}`}>
                  <td>
                    <Link to={g.kind === 'client' ? `/clients/${g.id}` : `/staff/${g.id}`}>{g.name}</Link>
                  </td>
                  <td>{g.area}</td>
                  {g.rates.map((r, k) => (
                    <td key={bands[k]?.from ?? k} className="num">
                      {percentText(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="sub">
        どの時間帯も10分おきに出たときの所要の平均です。担当表の移動時間は「担当表の計算」の時間帯の平均で計ります。
      </p>
    </section>
  );
}

/** 段の印と名前 */
function LevelText({ level }: { level: ReachLevel }) {
  return (
    <span className="transit-level" style={{ color: REACH_COLOR[level] }}>
      <span aria-hidden="true">{REACH_MARK[level]} </span>
      {REACH_LABEL[level]}
    </span>
  );
}

/** 地区ごとの表（名前を出さない。自治体へ渡す形） */
export function AreaTable({ areas, actions }: { areas: readonly AreaReach[]; actions: React.ReactNode }) {
  return (
    <section className="card stack" data-testid="transit-areas">
      <SectionTitle icon={Table2} aside={<span className="sub">名前・番地は含めません</span>}>
        地区ごとの集計（地域の公共交通の検討に）
      </SectionTitle>
      <div className="table-scroll">
        <table className="transit-table">
          <thead>
            <tr>
              <th scope="col">地区</th>
              <th scope="col" className="num">
                訪問先
              </th>
              <th scope="col" className="num">
                公共交通ではほぼ行けない
              </th>
              <th scope="col" className="num">
                公共交通で行き来できる割合
              </th>
              <th scope="col" className="num">
                公共交通が車より速い割合
              </th>
            </tr>
          </thead>
          <tbody>
            {areas.map((a) => (
              <tr key={a.area}>
                <td>{a.area}</td>
                <td className="num">{a.clients}</td>
                <td className={`num${a.none > 0 ? ' transit-bad' : ''}`}>{a.none}</td>
                <td className="num">{percentText(a.reachRate)}</td>
                <td className="num">{percentText(a.busWinRate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row">{actions}</div>
    </section>
  );
}

/** 地点ごとの表（届きにくい順） */
export function PlaceTable({
  places,
  title,
  modeOf,
}: {
  places: readonly ReachPlace[];
  title: string;
  /** 〈スタッフ〉の移動手段（訪問先は無し） */
  modeOf?: (id: string) => keyof typeof TRAVEL_MODE_LABELS | undefined;
}) {
  const rank = (p: ReachPlace) => (p.total === 0 ? 2 : p.reach / p.total);
  const rows = [...places].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, 'ja'));
  return (
    <section className="card stack" data-testid={`transit-${places[0]?.kind ?? 'none'}-table`}>
      <SectionTitle icon={Users}>{title}</SectionTitle>
      <div className="table-scroll">
        <table className="transit-table">
          <thead>
            <tr>
              <th scope="col">名前</th>
              {modeOf && <th scope="col">移動手段</th>}
              <th scope="col">地区</th>
              <th scope="col">公共交通での行きやすさ</th>
              <th scope="col" className="num">
                行き来できる地点
              </th>
              <th scope="col" className="num">
                近い地点への公共交通の平均
              </th>
              <th scope="col" className="num">
                公共交通が車より速い地点
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((p) => {
              const mode = modeOf?.(p.id);
              return (
                <tr key={`${p.kind}-${p.id}`}>
                  <td>
                    <Link to={p.kind === 'client' ? `/clients/${p.id}` : `/staff/${p.id}`}>{p.name}</Link>
                  </td>
                  {modeOf && <td>{mode ? TRAVEL_MODE_LABELS[mode] : ''}</td>}
                  <td>{p.area}</td>
                  <td>
                    <LevelText level={p.level} />
                  </td>
                  <td className="num">{p.total > 0 ? `${p.reach} / ${p.total}` : '—'}</td>
                  <td className="num">{p.busMin === null ? '—' : `${p.busMin}分`}</td>
                  <td className="num">{p.total > 0 ? `${p.busWins} / ${p.total}` : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** 出典と計算の前提 */
export function TransitSource({ table }: { table: TransitTable }) {
  return (
    <section className="card stack sub" data-testid="transit-source">
      <p>
        {table.date} の {table.from}〜{table.to}{' '}
        に10分おきに出たときの、停留所・駅までの徒歩・待ち・乗車・乗換を含む所要の平均で計りました。
        出発の半分を超えて、便が無く歩くと20分を超える組を「公共交通で行き来できない」としています。予約の要る便（デマンド型）は含めません。
        使った時刻表に無い路線（ほかの事業者のバス・鉄道など）は含みません。
      </p>
      <TransitFeedList table={table} />
      <TransitAttribution table={table} />
      <p>
        表の作り直しは <Link to="/settings">管理者設定</Link> の「公共交通の時刻表（GTFS）」
      </p>
    </section>
  );
}
