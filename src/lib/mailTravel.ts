// 日の予定の文に添える移動の目安（PRD D502）：前の場所（自宅か前の訪問先）からの分と、間に合う出発の時刻。
// 分は担当表と同じ移動の行列（matching/dayTravel）から出す。乗る便の時刻は持っていない（時刻表からは所要の平均だけを残す。ADR-0115）
// ので書かず、道順のリンクで確かめてもらう。データは書き換えない純粋関数
import type { DemoData } from '../contracts/data';
import type { Client, Staff } from '../contracts/documents';
import { dayTravel } from '../matching/dayTravel';
import { transitModelOf } from '../matching/transit';
import { hasLocation } from './common';
import type { MailVisit } from './mail';

/** 移動の目安。minutes が null なら公共交通で行けない（代わりの手段も無い）。leaveBy は前の訪問の終わりに間に合わなければ null */
export type MailTravel = { by: string; minutes: number | null; leaveBy: number | null };

const MODE_WORD = { TRANSIT: '公共交通', DRIVE: '車', BICYCLE: '自転車', WALK: '徒歩' } as const;

/** 公共交通の移動時間を時刻表から出しているか（目安の断り書きを出すか） */
export const usesTimetable = (data: Pick<DemoData, 'transit'>, staff: Pick<Staff, 'travelMode'>): boolean =>
  staff.travelMode === 'TRANSIT' && data.transit !== undefined;

/** 1人の1日の訪問（開始の順）に、移動の目安を付ける。位置が無い区間・同じ〈利用者さん〉が続く区間には付けない */
export function withTravel(
  data: Pick<DemoData, 'roads' | 'transit' | 'org'>,
  staff: Staff,
  visits: readonly MailVisit[],
): MailVisit[] {
  const clients = visits.flatMap((v) => (v.client ? [v.client] : []));
  if (clients.length !== visits.length) return [...visits];
  const byId = new Map<string, Client>(clients.map((c) => [c.id, c]));
  const stops = clients.map((c) => ({ clientId: c.id }));
  const { travels, staffTravel } = dayTravel(data, [staff], stops, byId);
  const matrix = travels[staffTravel[0]!]!;
  const bus = staff.travelMode === 'TRANSIT' ? transitModelOf(data.transit) : null;
  return visits.map((v, i) => {
    const from = i === 0 ? staff.home : clients[i - 1]!.place;
    const to = clients[i]!.place;
    // 移動の行列の地点は、0 が自宅、訪問 i は i + 1
    const minutes = Math.ceil(matrix.minutes[i]![i + 1]!);
    const fixed = to.travelMinutes !== undefined || (i > 0 && clients[i - 1]!.place.travelMinutes !== undefined);
    if (minutes <= 0 || (!fixed && !(hasLocation(from) && hasLocation(to)))) return v;
    if (matrix.blocked?.[i]![i + 1]) {
      return { ...v, travel: { by: MODE_WORD.TRANSIT, minutes: null, leaveBy: null } };
    }
    const noBus =
      !fixed &&
      bus !== null &&
      hasLocation(from) &&
      hasLocation(to) &&
      bus.unreachable({ lat: from.lat, lng: from.lng }, { lat: to.lat, lng: to.lng });
    const mode = noBus && staff.transitFallback === 'DRIVE' ? 'DRIVE' : noBus ? 'BICYCLE' : staff.travelMode;
    const leaveBy = v.start - minutes;
    const free = i === 0 ? 0 : visits[i - 1]!.end;
    return { ...v, travel: { by: MODE_WORD[mode], minutes, leaveBy: leaveBy >= free ? leaveBy : null } };
  });
}
