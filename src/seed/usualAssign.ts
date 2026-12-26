// 初期データの繰り返しの担当（いつもの担当）の決め方（PRD D322。ADR-0053・ADR-0116）。
// 移動は、計算と同じ問題（matching の compile：その人の手段の行列・公共交通の所要の表・公共交通で行けない組）と
// 時刻の規則（matching の scheduleRoute）で確かめる。直線距離の見積もりで決めると、計算では間に合わない・つなげない組が入るため
import type { DemoData } from '../contracts/data';
import type { Pattern } from '../contracts/documents';
import type { Problem } from '../contracts/problem';
import { addDays, hhmmToMinutes, weekday } from '../domain/time';
import { compile, scheduleRoute } from '../matching';
import { OUTSKIRT_CLIENT_IDS } from './people';

/** 同じ人の同じ曜日の繰り返しどうしの間（分）。移動のほかに見込む手作業らしいゆとり */
const USUAL_GAP_MINUTES = 30;

/** 曜日ごとの問題：その曜日の最初の日（today から7日のうち）で、勤務の上書きの無い問題。訪問は繰り返しの ID で引く */
type WeekdayProblem = { problem: Problem; visitOf: Map<string, number>; staffOf: Map<string, number> };

/**
 * 曜日（0=日〜6=土）→ その曜日の問題。勤務の上書き（availability）は入れない（決まった勤務で決める。
 * 上書きでその日に担当できない回は seed/plans の withUnfitUnassigned が担当なしにする）
 */
function weekdayProblems(data: DemoData, today: string): Map<number, WeekdayProblem> {
  const ref = { ...data, availability: [] };
  const out = new Map<number, WeekdayProblem>();
  for (let i = 0; i < 7; i++) {
    const date = addDays(today, i);
    const problem = compile(ref, date);
    const prefix = `${date}_`;
    out.set(weekday(date), {
      problem,
      visitOf: new Map(problem.visits.map((v, j) => [v.id.slice(prefix.length), j])),
      staffOf: new Map(problem.staff.map((s, k) => [s.id, k])),
    });
  }
  return out;
}

/** 繰り返しの時間（分。最も早い開始から、最も遅い開始に始めた作業の終わりまで） */
const spanOf = (p: Pattern) => ({
  start: hhmmToMinutes(p.earliestStart),
  end: hhmmToMinutes(p.latestStart) + p.durationMinutes,
});

/** 2つの繰り返しの時間の間が USUAL_GAP_MINUTES 分以上あるか */
function apart(p: Pattern, q: Pattern): boolean {
  const a = spanOf(p);
  const b = spanOf(q);
  return a.end + USUAL_GAP_MINUTES <= b.start || b.end + USUAL_GAP_MINUTES <= a.start;
}

/**
 * sid が p をいつもの担当として持てるか：p の曜日のどれでも、その人がその回を担当でき（compile の可否）、
 * 同じ曜日に持つほかの繰り返しと間があき、それらと p を開始の順に回るルートが時刻の規則（scheduleRoute の strict。
 * 自宅からの移動・その人の手段の行列・公共交通で行けない組）を満たす
 */
function canHold(days: Map<number, WeekdayProblem>, sid: string, p: Pattern, held: readonly Pattern[]): boolean {
  return p.weekdays.every((w) => {
    const day = days.get(w);
    const k = day?.staffOf.get(sid);
    const j = day?.visitOf.get(p.id);
    if (!day || k === undefined || j === undefined || !day.problem.allowed[j]?.[k]) return false;
    const same = held.filter((q) => q.weekdays.includes(w));
    if (!same.every((q) => apart(p, q))) return false;
    const seq = [...same, p]
      .map((q) => day.visitOf.get(q.id))
      .filter((x): x is number => x !== undefined)
      .sort((a, b) => day.problem.visits[a]!.earliest - day.problem.visits[b]!.earliest);
    return scheduleRoute(day.problem, k, seq, 'strict') !== null;
  });
}

/**
 * 繰り返しの担当（いつもの担当。版2：〈利用者さん〉は担当を持たない。ADR-0053）：内部で作った手作業らしい割当（owners）で
 * 多く担当した人の順に、持てる人（canHold）。入る人がいなければ担当なし（AI で組む）。開始の早い繰り返しから決める（周辺部の訪問先は最後）。
 * 担当の決まっている繰り返し（リハビリ）はそのまま。data.patterns の担当は見ない（data は担当を決める前のデータ）
 */
export function withUsualStaff(
  data: DemoData,
  today: string,
  owners: Map<string, { clientId: string; staffId: string }>,
): Pattern[] {
  const days = weekdayProblems(data, today);
  const held = new Map<string, Pattern[]>();
  const hold = (sid: string, p: Pattern) => held.set(sid, [...(held.get(sid) ?? []), p]);
  for (const p of data.patterns) if (p.usualStaffId !== null) hold(p.usualStaffId, p);
  const order = data.patterns
    .filter((p) => p.usualStaffId === null)
    .sort(
      (a, b) =>
        Number(OUTSKIRT_CLIENT_IDS.has(a.clientId)) - Number(OUTSKIRT_CLIENT_IDS.has(b.clientId)) ||
        a.earliestStart.localeCompare(b.earliestStart) ||
        a.id.localeCompare(b.id),
    );
  const chosen = new Map<string, string | null>();
  for (const p of order) {
    const count = new Map<string, number>();
    for (const o of owners.values())
      if (o.clientId === p.clientId) count.set(o.staffId, (count.get(o.staffId) ?? 0) + 1);
    const candidates = [...count].sort(([a, x], [b, y]) => y - x || a.localeCompare(b)).map(([id]) => id);
    const pick = candidates.find((sid) => canHold(days, sid, p, held.get(sid) ?? [])) ?? null;
    chosen.set(p.id, pick);
    if (pick) hold(pick, p);
  }
  return data.patterns.map((p) => (chosen.has(p.id) ? { ...p, usualStaffId: chosen.get(p.id) ?? null } : p));
}
