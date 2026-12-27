// 日の予定の「公共交通の乗り継ぎ」（PRD D503・D504。ADR-0133・ADR-0135）：選んでいる〈スタッフ〉1人の区間の行き方（実際の便）のカードと、
// 横棒・時間軸の移動を押して出す1区間の吹き出し。使える便の表が無いデータ・日では出さない

import { BusFront, TriangleAlert } from 'lucide-react';
import { useId } from 'react';
import { DetailPopover } from '../components/DetailPopover';
import { RideBar, RideLegend } from '../components/rideBar';
import { StaffMark } from '../components/StaffMark';
import { SectionTitle, WithIcon } from '../components/ui';
import { scrollBehavior } from '../lib/motion';
import { lateRides, type Ride, type RideHop, rideCounts, rideSourceText } from '../lib/rides';
import { PLAN_SET } from './usePlanNav';
import type { PlanCtx } from './usePlanPage';
import '../components/pickChips.css';

const CARD_ID = 'plan-rides';
const minutesOf = (r: Ride) => r.arrive - r.leave;

/** 乗り継ぎのカードへ巻く（描き直したあと） */
function goToCard() {
  requestAnimationFrame(() => {
    const card = document.getElementById(CARD_ID);
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ behavior: scrollBehavior(), block: 'start' });
  });
}

/** 間に合う便の無い移動の帯（この日の分。無ければ出さない）。押すと時間軸のその移動で乗る便を出し、時間軸が無い表示ではカードへ移る */
export function RideLateBand({ p }: { p: PlanCtx }) {
  const list = lateRides(p.rideHops);
  if (list.length === 0) return null;
  const go = (staffId: string, key: string) => {
    const leg = document.querySelector<HTMLElement>(
      `.tl-col[data-staff="${CSS.escape(staffId)}"] [data-ride-leg="${CSS.escape(key)}"]`,
    );
    if (leg) {
      leg.scrollIntoView({ behavior: scrollBehavior(), block: 'center', inline: 'nearest' });
      p.ridePop.press({ staffId, key, anchorId: leg.id });
      return;
    }
    const x = { id: key, set: PLAN_SET };
    if (!p.sel.isLeg(x)) p.sel.toggleLeg(x);
    goToCard();
  };
  return (
    <div className="plan-band is-warn row" data-testid="band-ride-late">
      <WithIcon icon={TriangleAlert} size={16}>
        <span className="band-text">
          間に合う便が無い移動 <strong>{list.length}</strong>件
        </span>
      </WithIcon>
      <span className="row ride-late-list">
        {list.map(({ staffId, hop }) => (
          <button
            key={hop.key}
            type="button"
            className="btn btn-small"
            title={`${hop.from} → ${hop.to}`}
            onClick={() => go(staffId, hop.key)}
            data-testid="ride-late-go"
          >
            {p.d.staffName(staffId)}：{hop.to}に{hop.ride.late}分遅れ
          </button>
        ))}
      </span>
    </div>
  );
}

/** 人を選ぶ行：本数と、間に合う便の無い区間の数。選ぶのは画面全体の選択と同じ（列・地図・横棒と連動） */
function RidePeople({ p, shownId }: { p: PlanCtx; shownId: string | null }) {
  const { d, sel, rideHops } = p;
  return (
    <fieldset className="pick-chips">
      <legend className="pick-chips-legend">{d.terms.staff}</legend>
      {[...rideHops].map(([sid, hops]) => {
        const on = shownId === sid;
        const { boards, late } = rideCounts(hops);
        return (
          <button
            key={sid}
            type="button"
            className={`pick-chip${on ? ' is-on' : ''}`}
            aria-pressed={on}
            onClick={() => sel.focusOn(sel.focusStaff === sid ? null : sid)}
            data-testid="ride-pick"
            data-staff={sid}
          >
            <span className="pick-chip-check" aria-hidden="true">
              {on ? '✓' : ''}
            </span>
            <StaffMark staff={d.staffById.get(sid)} size="xs" />
            {d.staffName(sid)}
            <span className="sub">{boards > 0 ? `乗車${boards}本` : '徒歩'}</span>
            {late > 0 && <span className="ride-pick-late">遅れ{late}</span>}
          </button>
        );
      })}
    </fieldset>
  );
}

/** 1人の区間の一覧。地図で強調している区間に印を付ける */
function RideHops({ p, hops }: { p: PlanCtx; hops: readonly RideHop[] }) {
  const scale = Math.max(...hops.map((h) => minutesOf(h.ride)));
  return (
    <ol className="ride-hops">
      {hops.map((h) => {
        const on = p.sel.isLeg({ id: h.key, set: PLAN_SET });
        return (
          <li key={h.key} className={on ? 'is-on' : undefined} data-testid="ride-hop">
            <p className="ride-hop-title">
              {h.from} → {h.to}
            </p>
            <RideBar ride={h.ride} scale={scale} />
          </li>
        );
      })}
    </ol>
  );
}

export function PlanRideCard({ p }: { p: PlanCtx }) {
  const { d, sel, rideHops } = p;
  if (rideHops.size === 0) return null;
  // 選んでいなくても、乗り継ぎのある人が1人だけならその人を出す
  const staffId = sel.focusStaff ?? (rideHops.size === 1 ? [...rideHops.keys()][0]! : null);
  const hops = staffId ? rideHops.get(staffId) : undefined;
  return (
    <section
      id={CARD_ID}
      tabIndex={-1}
      className="card stack plan-rides"
      aria-label="公共交通の乗り継ぎ"
      data-testid="plan-rides"
    >
      <SectionTitle icon={BusFront} aside={hops && <RideLegend />}>
        公共交通の乗り継ぎ{staffId ? `：${d.staffName(staffId)}` : ''}
      </SectionTitle>
      <RidePeople p={p} shownId={staffId} />
      {hops ? (
        <>
          <RideHops p={p} hops={hops} />
          <p className="sub">
            次の訪問に間に合う便のうち、いちばん遅く出られるものです。{rideSourceText(d.data.transit)}
            によるもので、遅れは入っていません。
          </p>
        </>
      ) : (
        <p className="sub" data-testid="ride-empty">
          {staffId
            ? `${d.staffName(staffId)}さんには、この日に出せる乗り継ぎがありません。`
            : `${d.terms.staff}を選ぶと、その人の乗る便と時刻が出ます。`}
        </p>
      )}
    </section>
  );
}

/** 1区間の乗る便の吹き出し */
export function RidePopover({ p }: { p: PlanCtx }) {
  const { shown, close } = p.ridePop;
  const id = useId();
  if (!shown) return null;
  const { hop, staffId, anchorId, placeId } = shown;
  const toCard = () => {
    close();
    goToCard();
  };
  return (
    <DetailPopover
      key={`${anchorId}-${hop.key}`}
      id={id}
      anchorId={anchorId}
      placeId={placeId}
      title={
        <span className="with-staff-mark">
          <StaffMark staff={p.d.staffById.get(staffId)} size="sm" />
          {p.d.staffName(staffId)}
        </span>
      }
      titleId={`${id}-title`}
      onClose={close}
      testId="ride-pop"
    >
      <p className="ride-hop-title">
        {hop.from} → {hop.to}
      </p>
      <RideBar ride={hop.ride} scale={minutesOf(hop.ride)} />
      <button type="button" className="btn btn-small detail-popover-link" onClick={toCard} data-testid="ride-pop-all">
        この人の1日の乗り継ぎを見る
      </button>
    </DetailPopover>
  );
}
