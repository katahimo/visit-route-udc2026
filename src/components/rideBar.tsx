// 1つの区間の行き方の帯（PRD D503）：徒歩・待ち・乗車を色と文字で分け、下に乗る便を出す
import { clockTime } from '../lib/dateText';
import { type Ride, type RidePart, rideLegText, rideTimeText } from '../lib/rides';
import './barMarks.css';
import './rideBar.css';

export const RIDE_WORD: Record<RidePart['kind'], string> = { walk: '徒歩', wait: '待ち', ride: '乗車' };
/** 帯の中に文字を出す最小の割合（%）。狭い所は色と title だけ */
const LABEL_MIN_PERCENT = 11;

/** scale は帯の全幅にあたる分（一覧の中で長さを比べられるよう、同じ値を渡す） */
export function RideBar({ ride, scale }: { ride: Ride; scale: number }) {
  return (
    <div className="ride">
      <div
        className="ride-bar"
        role="img"
        aria-label={ride.parts.map((p) => `${RIDE_WORD[p.kind]}${p.end - p.start}分`).join('、')}
      >
        {ride.parts.map((p) => {
          const percent = ((p.end - p.start) / scale) * 100;
          return (
            <span
              key={p.start}
              className={`ride-part is-${p.kind}`}
              style={{ width: `${percent}%` }}
              title={`${RIDE_WORD[p.kind]} ${p.end - p.start}分（${clockTime(p.start)}〜${clockTime(p.end)}）`}
            >
              {percent >= LABEL_MIN_PERCENT && `${RIDE_WORD[p.kind]}${p.end - p.start}`}
            </span>
          );
        })}
      </div>
      <p className={`ride-time${ride.late > 0 ? ' is-late' : ''}`}>
        {rideTimeText(ride)}
        <span className="sub">（{ride.arrive - ride.leave}分）</span>
      </p>
      {ride.legs.map((l) => (
        <p key={l.dep} className="ride-leg">
          {rideLegText(l)}
        </p>
      ))}
    </div>
  );
}

/** 色の凡例 */
export function RideLegend() {
  return (
    <span className="ride-legend">
      {(['walk', 'wait', 'ride'] as const).map((k) => (
        <span key={k}>
          <i className={`ride-part is-${k}`} aria-hidden="true" />
          {RIDE_WORD[k]}
        </span>
      ))}
    </span>
  );
}
