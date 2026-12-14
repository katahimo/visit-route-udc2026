// 担当表の単位で「全員車だけ」と比べる（PRD D499。ADR-0131）：今の担当表（訪問の今の担当と順）のまま、
// 〈スタッフ〉全員の移動手段を車にしたときの移動の負担を、稼働の見込み（PRD D72。lib/workload）と同じ計り方で月ごとに出す。
// 組み直さない（担当・順はそのまま）。純粋関数（データは書き換えない・外へ送らない）
import type { TravelMode } from '../contracts/codes';
import type { DemoData } from '../contracts/data';
import type { Staff } from '../contracts/documents';
import type { CompileInput } from '../matching';
import { type WorkTotal, workMonth, workTotals } from './workload';

type CompareInput = CompileInput & Pick<DemoData, 'snapshots'>;

/** 月の移動の負担（分・円・回） */
export type MoveLoad = {
  /** 訪問のある日の数（人×日） */
  days: number;
  /** 訪問の件数 */
  count: number;
  /** 訪問のあいだの移動（分） */
  travel: number;
  /** 自宅との行き帰りの移動（分） */
  home: number;
  /** 交通費（円） */
  fareYen: number;
  /** 間に合わない訪問の数 */
  late: number;
  /** バスで行けない区間の数 */
  blocked: number;
};

/** 〈スタッフ〉ごとの比べ（今の手段と全員車） */
export type DriveCompareRow = { staffId: string; mode: TravelMode; now: MoveLoad; drive: MoveLoad };

export type DriveCompare = {
  ym: string;
  now: MoveLoad;
  drive: MoveLoad;
  /** 月に訪問のある人（data.staff の順） */
  rows: DriveCompareRow[];
  /** そのうち今の手段が車でない人の数（0 なら比べても同じ） */
  notDrive: number;
};

const EMPTY: MoveLoad = { days: 0, count: 0, travel: 0, home: 0, fareYen: 0, late: 0, blocked: 0 };

/** 移動の合計（訪問のあいだ＋自宅との行き帰り。分） */
export const moveMinutes = (x: MoveLoad): number => x.travel + x.home;

/** 全員の移動手段を車にし、バスで行けないときの手段を外したデータ（別のオブジェクト。元は書き換えない） */
export function allDriveData<T extends { staff: Staff[] }>(data: T): T {
  return {
    ...data,
    staff: data.staff.map((s) => {
      if (s.travelMode === 'DRIVE' && s.transitFallback === undefined) return s;
      const { transitFallback: _, ...rest } = s;
      return { ...rest, travelMode: 'DRIVE' as const };
    }),
  };
}

/** 月の合計から移動の負担を取り出す（late・blocked は日ごとの見込みから足す） */
function loadOf(t: WorkTotal | undefined, late: number, blocked: number): MoveLoad {
  if (!t) return EMPTY;
  return { days: t.days, count: t.count, travel: t.travel, home: t.home, fareYen: t.fareYen, late, blocked };
}

function add(a: MoveLoad, b: MoveLoad): MoveLoad {
  return {
    days: a.days + b.days,
    count: a.count + b.count,
    travel: a.travel + b.travel,
    home: a.home + b.home,
    fareYen: a.fareYen + b.fareYen,
    late: a.late + b.late,
    blocked: a.blocked + b.blocked,
  };
}

/** 月の〈スタッフ〉ごとの移動の負担 */
function monthLoads(data: CompareInput, ym: string): Map<string, MoveLoad> {
  const days = workMonth(data, ym);
  const totals = workTotals(days);
  const late = new Map<string, number>();
  const blocked = new Map<string, number>();
  for (const d of days)
    for (const x of d.stats) {
      late.set(x.staffId, (late.get(x.staffId) ?? 0) + x.late);
      blocked.set(x.staffId, (blocked.get(x.staffId) ?? 0) + x.blocked);
    }
  const out = new Map<string, MoveLoad>();
  for (const [id, t] of totals) out.set(id, loadOf(t, late.get(id) ?? 0, blocked.get(id) ?? 0));
  return out;
}

/**
 * その月（'YYYY-MM'）の今の担当表で、今の移動手段と全員車を比べる。担当と順は今のまま（組み直さない）。
 * 全員車では「バスで行けない」区間は無くなる（車はどこへでも行けるとみる）
 */
export function compareAllDrive(data: CompareInput, ym: string): DriveCompare {
  const now = monthLoads(data, ym);
  const drive = monthLoads(allDriveData(data), ym);
  const rows: DriveCompareRow[] = data.staff
    .filter((s) => now.has(s.id) || drive.has(s.id))
    .map((s) => ({ staffId: s.id, mode: s.travelMode, now: now.get(s.id) ?? EMPTY, drive: drive.get(s.id) ?? EMPTY }));
  return {
    ym,
    now: rows.reduce((a, r) => add(a, r.now), EMPTY),
    drive: rows.reduce((a, r) => add(a, r.drive), EMPTY),
    rows,
    notDrive: rows.filter((r) => r.mode !== 'DRIVE').length,
  };
}

/** 分 → 時間（小数1桁の文字） */
export const hoursText = (minutes: number): string => `${(Math.round(minutes / 6) / 10).toFixed(1)}時間`;

/** 差（全員車 − 今）の時間の文字（＋/−つき。0 は「差なし」） */
export function hoursDiffText(minutes: number): string {
  const tenth = Math.round(minutes / 6);
  if (tenth === 0) return '差なし';
  return `${tenth > 0 ? '+' : '−'}${(Math.abs(tenth) / 10).toFixed(1)}時間`;
}
