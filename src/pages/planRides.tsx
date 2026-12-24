// 日の予定の「バスの乗り継ぎ」のカード（PRD D503。ADR-0133）：公共交通の〈スタッフ〉ごとに、区間の行き方（実際の便）を帯で出す。
// 使える便の表が無いデータ・日では出さない

import { BusFront } from 'lucide-react';
import { useMemo } from 'react';
import { RideBar, RideLegend } from '../components/rideBar';
import { StaffMark } from '../components/StaffMark';
import { SectionTitle } from '../components/ui';
import { useRideTable } from '../components/useRideTable';
import { own } from '../lib/common';
import { clockTime } from '../lib/dateText';
import { HOME_LABEL } from '../lib/mapsLink';
import { type DayRides, dayRides, type Ride } from '../lib/rides';
import type { usePlanData } from './usePlanData';
import type { PlanCtx } from './usePlanPage';

/** 〈スタッフ〉ごとの行き方（行き方が1つも無い人は入れない） */
export function useDayRides(date: string, d: ReturnType<typeof usePlanData>): ReadonlyMap<string, DayRides> {
  const table = useRideTable(d.data);
  const { data, routes, columns, explained, staffById, visitById, clientById } = d;
  return useMemo(() => {
    const out = new Map<string, DayRides>();
    if (!table) return out;
    for (const sid of columns) {
      const staff = staffById.get(sid);
      const stops = (own(routes, sid) ?? []).flatMap((id) => {
        const t = explained.get(id)?.timing;
        const clientId = visitById.get(id)?.clientId;
        return t && clientId ? [{ start: t.start, end: t.end, clientId, place: clientById.get(clientId)?.place }] : [];
      });
      if (!staff || stops.length !== (own(routes, sid) ?? []).length) continue;
      const rides = dayRides(table, data, date, staff, stops);
      if (rides.back || rides.hops.some((r) => r !== null)) out.set(sid, rides);
    }
    return out;
  }, [table, data, date, routes, columns, explained, staffById, visitById, clientById]);
}

type Hop = { key: string; from: string; to: string; ride: Ride };

/** 1人の区間（行き方の無い区間は出さない） */
function hopsOf(p: PlanCtx, sid: string, rides: DayRides): Hop[] {
  const { d } = p;
  const ids = own(d.routes, sid) ?? [];
  const nameOf = (id: string) =>
    `${d.clientById.get(d.visitById.get(id)?.clientId ?? '')?.displayName ?? '（不明）'}様`;
  const hops = ids.flatMap((id, i) => {
    const ride = rides.hops[i];
    const start = d.explained.get(id)?.timing?.start;
    if (!ride || start === undefined) return [];
    const from = i === 0 ? HOME_LABEL : nameOf(ids[i - 1]!);
    return [{ key: id, from, to: `${nameOf(id)}（${clockTime(start)}開始）`, ride }];
  });
  const last = ids.at(-1);
  return rides.back && last ? [...hops, { key: 'back', from: nameOf(last), to: HOME_LABEL, ride: rides.back }] : hops;
}

export function PlanRideCard({ p }: { p: PlanCtx }) {
  const { d, v, rides } = p;
  const people = [...rides].map(([sid, r]) => ({ sid, hops: hopsOf(p, sid, r) }));
  if (people.length === 0) return null;
  const scale = Math.max(...people.flatMap((x) => x.hops.map((h) => h.ride.arrive - h.ride.leave)));
  const late = (hops: readonly Hop[]) => hops.filter((h) => h.ride.late > 0).length;
  const feed = d.data.transit?.feeds[0];
  return (
    <section className="card stack" aria-label="バスの乗り継ぎ" data-testid="plan-rides">
      <SectionTitle icon={BusFront} aside={<RideLegend />}>
        バスの乗り継ぎ（実際の便）
      </SectionTitle>
      <p className="sub">
        次の訪問に間に合う便のうち、いちばん遅く出られるものです。{feed?.orgName}の時刻表（{feed?.publishedAt}
        版）によるもので、遅れは入っていません。
      </p>
      <div className="ride-people">
        {people.map(({ sid, hops }, i) => (
          <details key={sid} className="ride-staff" open={!v.compact || i === 0} data-testid="ride-staff">
            <summary>
              <StaffMark staff={d.staffById.get(sid)} size="sm" /> {d.staffName(sid)}
              <span className="sub">
                {' '}
                バス・徒歩の移動 {hops.length}回{late(hops) > 0 && `・間に合う便の無い区間 ${late(hops)}`}
              </span>
            </summary>
            <ol className="ride-hops">
              {hops.map((h) => (
                <li key={h.key} data-testid="ride-hop">
                  <p className="ride-hop-title">
                    {h.from} → {h.to}
                  </p>
                  <RideBar ride={h.ride} scale={scale} />
                </li>
              ))}
            </ol>
          </details>
        ))}
      </div>
    </section>
  );
}
