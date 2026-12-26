// 駐車許可の申請の下ごしらえ（PRD D456。ADR-0119）：期間のうち車で回る訪問を、〈スタッフ〉（車）→ 管轄の警察署 → 訪問先の順にまとめる。
// 京都府警の駐車許可は車ごと・場所ごとで、駐車場所の一覧表を管轄の警察署（行政区）ごとに分けて作る（2025年7月の改正）。
// 純粋関数（データは書き換えない・外へ送らない）。許可を受けられるかの判断はしない（審査は警察署が個別に行う）
import type { DemoData } from '../contracts/data';
import type { LatLng, Staff, Visit } from '../contracts/documents';
import { placeOn } from '../domain/place2';
import { addDays, hhmmToMinutes, minutesToHhmm, weekday } from '../domain/time';
import { transitModelOf } from '../matching/transit';
import { areaOf } from './area';
import { hasLocation, WEEKDAY_LABELS, WEEKDAY_ORDER } from './common';
import { activeVisitsOn } from './month';

/** 期間の日数の上限（申請の一覧を作る範囲。長すぎると計算が重い） */
export const PERMIT_MAX_DAYS = 92;

/** 車で回る理由：車の人／公共交通の人が公共交通で行けない区間を車で行く（公共交通で行けないときの手段が車。ADR-0116） */
export type PermitVia = 'drive' | 'fallback';

/** 訪問先1か所（同じ〈スタッフ〉・同じ住所の訪問をまとめたもの） */
export type PermitPlace = {
  address: string;
  clientId: string;
  clientName: string;
  /** 訪問のある曜日（0=日〜6=土。重なりなし・昇順） */
  weekdays: number[];
  /** 訪問の時間帯（一番早い開始〜一番遅い終わり。HH:mm） */
  from: string;
  to: string;
  /** 期間のうちの訪問の回数 */
  visits: number;
};

/** 管轄の警察署ごとのまとまり */
export type PermitStation = {
  /** 警察署の名前（分からなければ市区町村と「の警察署」） */
  station: string;
  /** 住所から警察署を決められたか（京都市の区だけ。ほかは確かめてもらう） */
  known: boolean;
  places: PermitPlace[];
};

/** 〈スタッフ〉（車）ごとのまとまり */
export type PermitStaff = {
  staffId: string;
  staffName: string;
  via: PermitVia;
  stations: PermitStation[];
  /** 訪問の時間帯（全部の訪問の一番早い開始〜一番遅い終わり） */
  from: string;
  to: string;
};

export type PermitPlan = {
  staff: PermitStaff[];
  /** 公共交通の人で公共交通で行けないときの手段が車の人がいるのに、時刻表の表が無い（その人の車の訪問は数えられない） */
  fallbackWithoutTable: boolean;
};

/** 京都市の区（京都府警は区ごとに警察署を置く。左京区は令和8年春から左京警察署） */
const KYOTO_WARDS = [
  '北区',
  '上京区',
  '左京区',
  '中京区',
  '東山区',
  '山科区',
  '下京区',
  '南区',
  '右京区',
  '西京区',
  '伏見区',
];

/**
 * 住所から管轄の警察署。京都市の区なら「〈区の名前〉警察署」（例：中京区 → 中京警察署）。ほかは決めず、市区町村を返す
 * （京都府警は「市（区）町村の所管区域を分断しない」で再編しており、京都市内は区と警察署が1対1。ほかの地域は確かめてもらう）
 */
export function policeStationOf(address: string): { station: string; known: boolean } {
  const a = areaOf(address);
  if (!a) return { station: '住所から市区町村が分からない', known: false };
  const ward = a.city.startsWith('京都市') ? a.city.slice('京都市'.length) : '';
  if (KYOTO_WARDS.includes(ward)) return { station: `${ward.slice(0, -1)}警察署`, known: true };
  return { station: `${a.city}を管轄する警察署`, known: false };
}

/** 日付を和暦の「令和N年M月D日」に（1年は「元年」。令和の日付だけ。2019-05-01 より前は西暦のまま） */
function reiwaText(date: string): string {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  if (date < '2019-05-01') return `${y}年${m}月${d}日`;
  const n = y - 2018;
  return `令和${n === 1 ? '元' : n}年${m}月${d}日`;
}

/** 申請書の「許可を受けようとする日時期間」の文（「令和8年12月1日から令和8年12月31日まで（午前9時から午後5時まで）」） */
export function permitPeriodText(from: string, to: string, timeFrom: string, timeTo: string): string {
  return `${reiwaText(from)}から${reiwaText(to)}まで（${clockJa(timeFrom)}から${clockJa(timeTo)}まで）`;
}

/** 「09:30」→「午前9時30分」・「13:00」→「午後1時」・「12:00」→「午後0時」 */
function clockJa(hhmm: string): string {
  const m = hhmmToMinutes(hhmm);
  const h = Math.floor(m / 60);
  const mm = m % 60;
  const am = h < 12;
  // 正午は「午後0時」（12時間制の書き方）
  const h12 = am ? h : h - 12;
  return `${am ? '午前' : '午後'}${h12}時${mm > 0 ? `${mm}分` : ''}`;
}

/** 曜日の文（月曜始まり。「月・水・金」） */
export const weekdaysText = (days: readonly number[]): string =>
  WEEKDAY_ORDER.filter((d) => days.includes(d))
    .map((d) => WEEKDAY_LABELS[d])
    .join('・');

/** 訪問の開始と終わり（分）。開始は組んだ開始、無ければ開始（早） */
function spanOf(v: Visit): { start: number; end: number } {
  const start = hhmmToMinutes(v.start ?? v.earliestStart);
  return { start, end: start + v.durationMinutes };
}

type Ctx = {
  clientById: Map<string, DemoData['clients'][number]>;
  unreachable: ((a: LatLng, b: LatLng) => boolean) | null;
};

/** その人がその日の訪問のうち車で行くもの（訪問・時刻の順）。車の人は全部、公共交通で行けないときに車の人は来る区間が公共交通で行けない訪問 */
function carVisitsOfDay(s: Staff, day: Visit[], date: string, ctx: Ctx): Visit[] {
  const mine = day.filter((v) => v.staffId === s.id).sort((a, b) => spanOf(a).start - spanOf(b).start);
  if (s.travelMode === 'DRIVE') return mine;
  if (s.travelMode !== 'TRANSIT' || s.transitFallback !== 'DRIVE' || !ctx.unreachable) return [];
  const out: Visit[] = [];
  let prev: LatLng | null = hasLocation(s.home) ? { lat: s.home.lat, lng: s.home.lng } : null;
  for (const v of mine) {
    const c = ctx.clientById.get(v.clientId);
    const p = c ? placeOn(c, date) : null;
    const at = p && hasLocation(p) ? { lat: p.lat, lng: p.lng } : null;
    if (prev && at && ctx.unreachable(prev, at)) out.push(v);
    prev = at;
  }
  return out;
}

type PlaceAcc = PermitPlace & { start: number; end: number };

/**
 * 期間（from〜to。両端を含む。PERMIT_MAX_DAYS まで）のうち車で回る訪問を、〈スタッフ〉→ 管轄の警察署 → 訪問先にまとめる。
 * 対象は担当のある訪問（取り消し・休みを除く。予定の画面と同じ）で、利用中の〈スタッフ〉だけ。並びは〈スタッフ〉の名前・警察署の名前・住所の順
 */
export function parkingPermitPlan(
  data: Pick<DemoData, 'staff' | 'clients' | 'visits' | 'patterns' | 'clientLeaves' | 'transit'>,
  from: string,
  to: string,
): PermitPlan {
  const model = transitModelOf(data.transit);
  const ctx: Ctx = {
    clientById: new Map(data.clients.map((c) => [c.id, c])),
    unreachable: model ? model.unreachable : null,
  };
  const cars = data.staff.filter(
    (s) => s.active && (s.travelMode === 'DRIVE' || (s.travelMode === 'TRANSIT' && s.transitFallback === 'DRIVE')),
  );
  const acc = new Map<string, Map<string, PlaceAcc>>();
  let date = from;
  for (let n = 0; date <= to && n < PERMIT_MAX_DAYS; n++, date = addDays(date, 1)) {
    const day = activeVisitsOn(data, date);
    for (const s of cars) {
      for (const v of carVisitsOfDay(s, day, date, ctx)) addVisit(acc, s.id, v, date, ctx);
    }
  }
  const staff = cars.flatMap((s) => {
    const places = [...(acc.get(s.id)?.values() ?? [])];
    if (places.length === 0) return [];
    return [toStaff(s, places)];
  });
  staff.sort((a, b) => a.staffName.localeCompare(b.staffName, 'ja'));
  return {
    staff,
    fallbackWithoutTable: !model && cars.some((s) => s.travelMode === 'TRANSIT'),
  };
}

function addVisit(acc: Map<string, Map<string, PlaceAcc>>, staffId: string, v: Visit, date: string, ctx: Ctx): void {
  const c = ctx.clientById.get(v.clientId);
  if (!c) return;
  const address = placeOn(c, date).address.trim();
  if (address === '') return;
  const byPlace = acc.get(staffId) ?? new Map<string, PlaceAcc>();
  acc.set(staffId, byPlace);
  const { start, end } = spanOf(v);
  const key = `${c.id}\u0000${address}`;
  const cur = byPlace.get(key);
  const wd = weekday(date);
  if (!cur) {
    byPlace.set(key, {
      address,
      clientId: c.id,
      clientName: c.displayName,
      weekdays: [wd],
      from: '',
      to: '',
      visits: 1,
      start,
      end,
    });
    return;
  }
  cur.visits++;
  if (!cur.weekdays.includes(wd)) cur.weekdays = [...cur.weekdays, wd].sort((a, b) => a - b);
  cur.start = Math.min(cur.start, start);
  cur.end = Math.max(cur.end, end);
}

function toStaff(s: Staff, places: PlaceAcc[]): PermitStaff {
  const byStation = new Map<string, PermitStation>();
  for (const p of places) {
    const { station, known } = policeStationOf(p.address);
    const g = byStation.get(station) ?? { station, known, places: [] };
    const { start, end, ...rest } = p;
    g.places.push({ ...rest, from: minutesToHhmm(start), to: minutesToHhmm(end) });
    byStation.set(station, g);
  }
  const stations = [...byStation.values()]
    .map((g) => ({ ...g, places: g.places.sort((a, b) => a.address.localeCompare(b.address, 'ja')) }))
    .sort((a, b) => Number(b.known) - Number(a.known) || a.station.localeCompare(b.station, 'ja'));
  return {
    staffId: s.id,
    staffName: s.name,
    via: s.travelMode === 'DRIVE' ? 'drive' : 'fallback',
    stations,
    from: minutesToHhmm(Math.min(...places.map((p) => p.start))),
    to: minutesToHhmm(Math.max(...places.map((p) => p.end))),
  };
}
