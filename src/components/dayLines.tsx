// 日の画面の1行のまとめの下の「担当ごとの1日」（PRD D84）。1人1行の細い横棒で、勤務の中の 訪問・移動・待ちと空き を
// 稼働の見込み（PRD D77）と同じ色・形で塗り（PRD D85）（components/workBars の PartsBar）、誰が詰まっていて誰が空いているかを見せる。
// 行を押すとその人を選んで列へ移る（onPick）。横棒の訪問の所を押すとその訪問を選ぶ（onPick の visitId）。
// 実際の便がある移動の所を押すと、乗る便の吹き出しを出す（onRide。PRD D504）。数字は title と読み上げ（lib/dayLine の dayLineText）。狭い幅では畳む
import './dayLines.css';
import { type MouseEvent, useId, useState } from 'react';
import { type DayLine, dayLineText } from '../lib/dayLine';
import { type RideHop, rideCounts, rideLegText, rideTimeText } from '../lib/rides';
import { BarSwatch } from './loadBar';
import { PersonInfo } from './PersonPopover';
import { StaffMarkById } from './StaffMark';
import { StaffLegend } from './staffBar';
import { type BarHit, PartsBar } from './workBars';

/** 目盛りの時刻（2時間ごと。範囲の端を含む） */
function ticks(range: { start: number; end: number }): number[] {
  const out: number[] = [];
  for (let h = Math.ceil(range.start / 120) * 2; h * 60 <= range.end; h += 2) out.push(h);
  return out;
}

/**
 * 横棒の訪問の区間（PartsBar の data-visit-id）を押したときの訪問ID。
 * キーボードで押したとき（detail が 0）・訪問の区間の外を押したときは undefined（その人を選ぶ）
 */
function visitAt(e: MouseEvent<HTMLElement>): string | undefined {
  if (e.detail === 0 || !(e.target instanceof Element)) return undefined;
  return e.target.closest<HTMLElement>('[data-visit-id]')?.dataset.visitId;
}

/** 横棒の上の移動の当たり。遅れる便は訪問の開始で切る（訪問を押せるように）。横棒に描かない帰りは入れない */
const hitsOf = (hops: readonly RideHop[], shown: ReadonlySet<string | undefined>, idBase: string): BarHit[] =>
  hops
    .filter((h) => shown.has(h.key))
    .map((h) => ({
      key: h.key,
      domId: `${idBase}-${h.key}`,
      start: h.ride.leave,
      end: h.ride.arrive - h.ride.late,
      late: h.ride.late > 0,
      title: [rideTimeText(h.ride), ...h.ride.legs.map(rideLegText), '（押すと乗る便）'].join('\n'),
    }));

/** 押した移動（PartsBar の data-ride-key）。押した所が移動の当たりでなければ null */
function rideAt(e: MouseEvent<HTMLElement>): { key: string; placeId: string } | null {
  const el = e.target instanceof Element ? e.target.closest<HTMLElement>('[data-ride-key]') : null;
  return el?.dataset.rideKey ? { key: el.dataset.rideKey, placeId: el.id } : null;
}

/** 移動を押したとき：anchorId は行のボタン、placeId は押した移動 */
export type RidePress = (x: { staffId: string; key: string; anchorId: string; placeId?: string }) => void;

export function DayLines({
  lines,
  range,
  nameOf,
  onPick,
  ridesOf,
  onRide,
  note,
  staffTerm,
  collapsed,
  detailName,
}: {
  lines: readonly DayLine[];
  range: { start: number; end: number };
  nameOf: (staffId: string) => string;
  /** visitId は横棒の訪問の所を押したとき（その訪問を選ぶ）。無ければその人を選ぶ */
  onPick: (staffId: string, visitId?: string) => void;
  /** 実際の便がある人の区間（無い人は undefined） */
  ridesOf: (staffId: string) => readonly RideHop[] | undefined;
  onRide: RidePress;
  /** 乗る便を出せない日の文（出せる日は null） */
  note: string | null;
  /** org.terms.staff */
  staffTerm: string;
  /** 狭い幅：畳んで出す（押すと開く） */
  collapsed: boolean;
  /**
   * 渡すと行の右に名前の詳細の「i」を置く（行を押すと列へ移るので、名前はボタンにしない。PRD D124）。
   * 返す名前が空（データにいない人）の行には置かない
   */
  detailName?: (staffId: string) => string;
}) {
  const [open, setOpen] = useState(false);
  const idBase = useId();
  if (lines.length === 0) return null;
  const len = Math.max(1, range.end - range.start);
  const hasBus = lines.some((x) => x.parts.some((p) => p.bus));
  const lateOf = (sid: string) => rideCounts(ridesOf(sid) ?? []).late;
  const hasLate = lines.some((x) => lateOf(x.staffId) > 0);
  const body = (
    <div className={`daylines-body${detailName ? ' has-info' : ''}`}>
      <div className="daylines-row daylines-head" aria-hidden="true">
        <span />
        <span className="daylines-axis">
          {ticks(range).map((h) => (
            <span key={h} style={{ left: `${((h * 60 - range.start) / len) * 100}%` }}>
              {h}
            </span>
          ))}
        </span>
        <span />
      </div>
      <ul className="daylines-list">
        {lines.map((x) => {
          const rowId = `${idBase}-${x.staffId}`;
          const hits = hitsOf(ridesOf(x.staffId) ?? [], new Set(x.parts.map((p) => p.visitId)), rowId);
          const text = `${nameOf(x.staffId)}さん：${dayLineText(x)}${lateOf(x.staffId) > 0 ? `・間に合う便が無い移動 ${lateOf(x.staffId)}件` : ''}`;
          return (
            <li key={x.staffId} className="daylines-item">
              <button
                type="button"
                id={rowId}
                className="daylines-row daylines-btn"
                onClick={(e) => {
                  const ride = rideAt(e);
                  if (ride) onRide({ staffId: x.staffId, anchorId: rowId, ...ride });
                  else onPick(x.staffId, visitAt(e));
                }}
                title={`${text}（押すとこの人の列へ。訪問の所を押すとその訪問へ）`}
                aria-label={`${text}（押すとこの人の列へ）`}
                data-testid="dayline"
                data-staff={x.staffId}
              >
                <span className="daylines-name ellipsis">
                  <StaffMarkById id={x.staffId} size="xs" />
                  {nameOf(x.staffId)}
                </span>
                <PartsBar
                  parts={x.parts}
                  shift={x.shift}
                  rest={x.rest}
                  hits={hits}
                  range={range}
                  className="daylines-bar"
                />
                <span className="daylines-count">{x.shift.length === 0 && x.count === 0 ? '休' : `${x.count}件`}</span>
              </button>
              {detailName && <PersonInfo kind="staff" id={x.staffId} name={detailName(x.staffId)} />}
            </li>
          );
        })}
      </ul>
      <p className="daylines-legend sub">
        <StaffLegend
          states={['visit', 'travel', 'free', 'rest']}
          labels={{ free: '待ち・空き（勤務内）', rest: '休み（欠勤）' }}
        />
        {hasBus && (
          <span className="load-legend-item" data-testid="dayline-bus-legend">
            <BarSwatch level="st-bus" />
            乗車（移動の所を押すと、乗る便と時刻）
          </span>
        )}
        {hasLate && (
          <span className="load-legend-item" data-testid="dayline-late-legend">
            <span className="load-swatch" aria-hidden="true">
              <span className="bar-seg work-hit is-late" style={{ left: 0, right: 0 }} />
            </span>
            間に合う便が無い移動
          </span>
        )}
        <span>薄い灰は勤務外。押すとその{staffTerm}の列へ、訪問の所を押すとその訪問へ</span>
      </p>
      {note && (
        <p className="daylines-legend sub" data-testid="dayline-no-ride">
          {note}
        </p>
      )}
    </div>
  );
  if (!collapsed)
    return (
      <section className="daylines" aria-label={`${staffTerm}ごとの1日`} data-testid="daylines">
        {body}
      </section>
    );
  return (
    <details
      className="daylines is-collapsed"
      open={open}
      onToggle={(e) => setOpen(e.currentTarget.open)}
      data-testid="daylines"
    >
      <summary>
        {staffTerm}ごとの1日（{lines.length}人）
      </summary>
      {body}
    </details>
  );
}
