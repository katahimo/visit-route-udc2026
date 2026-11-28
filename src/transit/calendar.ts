// 運行日：その日に走る便（calendar・calendar_dates）と、表の代表日の選び方。純粋な関数
import { addDays, weekday } from '../domain/time';
import type { GtfsFeedData } from './gtfs';

/** その日に走る運行（service_id）の集まり（calendar の曜日と期間に、calendar_dates の追加・除外を当てる） */
export function servicesOn(feed: Pick<GtfsFeedData, 'calendar' | 'calendarDates'>, date: string): Set<string> {
  const wd = weekday(date);
  const on = new Set<string>();
  for (const c of feed.calendar) {
    if (c.days[wd] && c.start <= date && date <= c.end) on.add(c.serviceId);
  }
  for (const d of feed.calendarDates) {
    if (d.date !== date) continue;
    if (d.added) on.add(d.serviceId);
    else on.delete(d.serviceId);
  }
  return on;
}

/** その日に走る便の数 */
function tripsOn(feed: GtfsFeedData, date: string): number {
  const on = servicesOn(feed, date);
  let n = 0;
  for (const t of feed.trips) if (on.has(t.serviceId)) n++;
  return n;
}

/** 代表日を探す日数（今日から4週。水曜が4回入る） */
const SEARCH_DAYS = 28;
const WEDNESDAY = 3;

/** その日の採点：走る便のあるフィードの数・水曜か・便の数（大きいほどよい） */
function scoreOf(feeds: readonly GtfsFeedData[], date: string): [number, number, number] {
  let feedsOn = 0;
  let trips = 0;
  for (const f of feeds) {
    const n = tripsOn(f, date);
    if (n > 0) feedsOn++;
    trips += n;
  }
  return [feedsOn, weekday(date) === WEDNESDAY ? 1 : 0, trips];
}

/** start から SEARCH_DAYS 日の平日のうち一番よい日（走る便のあるフィードが多い → 水曜 → 便が多い（祝日の減便を避ける）→ 早い）。どれも走らなければ null */
function bestWeekdayFrom(feeds: readonly GtfsFeedData[], start: string): string | null {
  let best: string | null = null;
  let bestScore: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < SEARCH_DAYS; i++) {
    const d = addDays(start, i);
    const wd = weekday(d);
    if (wd === 0 || wd === 6) continue;
    const s = scoreOf(feeds, d);
    if (s[0] === 0) continue;
    const better =
      s[0] !== bestScore[0] ? s[0] > bestScore[0] : s[1] !== bestScore[1] ? s[1] > bestScore[1] : s[2] > bestScore[2];
    if (best === null || better) {
      best = d;
      bestScore = s;
    }
  }
  return best;
}

/** フィードの運行の期間（calendar の始め〜終わりと、calendar_dates の追加の日）。無ければ null */
function rangeOf(feed: GtfsFeedData): { start: string; end: string } | null {
  const dates = [
    ...feed.calendar.flatMap((c) => [c.start, c.end]),
    ...feed.calendarDates.filter((d) => d.added).map((d) => d.date),
  ].sort();
  return dates.length === 0 ? null : { start: dates[0]!, end: dates[dates.length - 1]! };
}

/**
 * 表の代表日：取った日 today 以降4週の平日から、走る便のあるフィードが一番多い日を選ぶ（同じなら水曜、さらに同じなら便の多い日＝祝日を避ける、
 * さらに同じなら早い日）。4週に走る日が無ければ、まだ始まっていないフィードは始まる日から、終わったフィードは終わる前の4週から探す。
 * それでも無ければ today
 */
export function representativeDate(feeds: readonly GtfsFeedData[], today: string): string {
  const first = bestWeekdayFrom(feeds, today);
  if (first) return first;
  const ranges = feeds.map(rangeOf).filter((r) => r !== null);
  const later = ranges.filter((r) => r.start > today).map((r) => r.start);
  if (later.length > 0) {
    const d = bestWeekdayFrom(feeds, later.sort()[0]!);
    if (d) return d;
  }
  const ended = ranges.filter((r) => r.end < today).map((r) => r.end);
  if (ended.length > 0) {
    const d = bestWeekdayFrom(feeds, addDays(ended.sort()[ended.length - 1]!, 1 - SEARCH_DAYS));
    if (d) return d;
  }
  return today;
}
