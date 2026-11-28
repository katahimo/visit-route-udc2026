// 訪問の帯の見た目（PRD D339。ADR-0056）の純粋関数：日・週・月・人の予定表のどの帯・行でも同じ印（要対応・資格✗／限✗・未連絡の変更・
// ピン・この回だけ変更・仮押さえ）と色の種類・読み上げの文を返す。印の元は日の状態（lib/month の dayStatus：訪問ごとの検査と
// 伝えた内容との違い）と、その日の問題の可否（unfitMarks）だけ。画面ごとに判定を持たない（「この画面だけ判定が古い」を無くす）
import type { Visit } from '../contracts/documents';
import type { Problem } from '../contracts/problem';
import type { ContactList } from '../contracts/reassign';
import { isBandIssue } from './bandIssues';
import { companionTexts } from './companion';
import { clockTime } from './dateText';
import type { IssueKind } from './dayPlan';
import { CHANGED_WORD } from './settledView';
import { type UnfitMark, unfitMarks } from './week';

/** 印の種類（並びはこの順） */
export type LookMarkKind = 'issue' | 'unfit' | 'told' | 'pin' | 'edited' | 'tentative' | 'companion';

/** 印1つ（short は帯に出す短い文字、title は説明と読み上げ） */
export type LookMark = {
  kind: LookMarkKind;
  short: string;
  title: string;
  tone: 'red' | 'warn' | 'pin' | 'plain';
  /** 押すとその日の連絡の一覧（未連絡の変更）を開く印の日付（expert 切の「変更あり」。ADR-0073。入の「未」は押せない） */
  toldDate?: string;
};

/** 帯の見た目 */
export type VisitLook = {
  marks: LookMark[];
  /** 帯の色の種類：off＝取り消し・休み、unassigned＝担当なし（要対応）、issue＝要対応、null＝ふつう */
  tone: 'issue' | 'unassigned' | 'off' | null;
  /** 読み上げに添える文（印の説明を「・」でつなぐ。無ければ空） */
  text: string;
  /** 印の種類を空白でつないだもの（data-marks。3画面で同じかを確かめる） */
  kinds: string;
};

/** 見た目の元 */
export type LookFacts = {
  visit: Pick<Visit, 'staffId' | 'pinned' | 'cancelled' | 'pattern'> & Partial<Pick<Visit, 'date'>>;
  /** 〈利用者さん〉の休みのため無し */
  leave: boolean;
  /** 要対応の中身（訪問ごとの検査の言葉。担当なしも） */
  issues: readonly string[];
  /** 未連絡の変更の中身（「担当 A→B」「時刻 9:00→9:30」。無ければ null） */
  told: string | null;
  /** 担当が種類の必要条件・担当できる人に合わない（資格✗・限✗） */
  unfit: readonly UnfitMark[];
  /** 〈利用者さん〉が仮押さえ */
  tentative: boolean;
  /** 同行の組（2人体制・研修同行。ADR-0125）の短い文字と一言（lib/companion の companionTexts。組でなければ無し） */
  companion?: { short: string; text: string } | null;
  /** 確定（伝えた）の段階を出すか（lib/settledView の showConfirmStep。省略は出す）。切なら未連絡の変更は「変更あり」の印（押せる） */
  confirmStep?: boolean;
  /**
   * 例外だけ見せる（エキスパート機能が切。PRD D384）：目立たせるのは担当なし・間に合わない・重なり・休みの人（要対応の中身は呼ぶ側が帯と同じ分け方で絞る）と
   * 「変更あり」だけ。資格✗・限✗・ピン・この回だけ変更・仮押さえの印は出さない
   */
  exceptionsOnly?: boolean;
};

export const PIN_TITLE = 'ピン（AI で組み直しても担当を変えない）';

/** 見た目を決める。取り消し・休みの回は未連絡の変更（伝えた訪問が外れる）だけを出す */
export function visitLook(f: LookFacts): VisitLook {
  const off = f.visit.cancelled || f.leave;
  const marks: LookMark[] = [];
  if (!off) {
    // 資格✗・限✗があれば、同じことを言う「条件に合わない」の印は重ねない（日の予定の帯と同じ）
    if (f.issues.length > 0 && (f.exceptionsOnly || f.unfit.length === 0))
      marks.push({ kind: 'issue', short: '!', title: `要対応：${f.issues.join('・')}`, tone: 'red' });
    if (!f.exceptionsOnly)
      for (const u of f.unfit)
        marks.push({ kind: 'unfit', short: u.short, title: `${u.short}：${u.why}`, tone: 'red' });
  }
  if (f.told) {
    // expert 切：決まったあとの変更。押すと連絡の一覧が開く（日の画面はその場、週・月はその日の日の予定へ）
    if (f.confirmStep === false && f.visit.date)
      marks.push({
        kind: 'told',
        short: CHANGED_WORD,
        title: `${CHANGED_WORD}：${f.told}（押すと連絡の一覧）`,
        tone: 'warn',
        toldDate: f.visit.date,
      });
    else marks.push({ kind: 'told', short: '未', title: `未連絡の変更：${f.told}`, tone: 'warn' });
  }
  if (!off && !f.exceptionsOnly) {
    if (f.visit.pinned && f.visit.staffId) marks.push({ kind: 'pin', short: 'ピ', title: PIN_TITLE, tone: 'pin' });
    if (f.visit.pattern?.edited) marks.push({ kind: 'edited', short: '変', title: 'この回だけ変更', tone: 'plain' });
    if (f.tentative) marks.push({ kind: 'tentative', short: '仮', title: '仮押さえ（本登録の前）', tone: 'plain' });
  }
  // 同行（ADR-0125）は例外だけ見せるときも出す（人数の事実で、要対応ではない）
  if (!off && f.companion)
    marks.push({ kind: 'companion', short: f.companion.short, title: f.companion.text, tone: 'plain' });
  const bad = marks.some((m) => m.tone === 'red');
  // 例外だけ：要対応の中身（f.issues）は帯と同じ分け方で絞ってあるので、無ければ目立たせない
  const tone = off ? 'off' : bad || f.issues.length > 0 ? (f.visit.staffId ? 'issue' : 'unassigned') : null;
  return {
    marks,
    tone,
    text: marks.map((m) => m.title).join('・'),
    kinds: marks.map((m) => m.kind).join(' '),
  };
}

/** 訪問ごとの未連絡の変更の文（「担当 A→B」「時刻 9:00→9:30」。両方変わればつなぐ「担当 A→B・時刻 9:00→9:30」） */
export function toldTexts(told: ContactList | null, staffName: (id: string) => string): Map<string, string> {
  const out = new Map<string, string>();
  if (!told) return out;
  const name = (id: string | null) => (id ? staffName(id) : 'なし');
  const clock = (m: number | null) => (m === null ? '—' : clockTime(m));
  for (const c of told.staffChanged) out.set(c.visitId, `担当 ${name(c.fromStaffId)}→${name(c.toStaffId)}`);
  for (const c of told.timeChanged) {
    const t = `時刻 ${clock(c.fromStart)}→${clock(c.toStart)}`;
    const had = out.get(c.visitId);
    out.set(c.visitId, had ? `${had}・${t}` : t);
  }
  return out;
}

/** 1日の状態から、その日の訪問の見た目の元を引く形 */
export type DayLookSource = {
  /** 要対応（訪問ID → 検査の言葉） */
  issues: ReadonlyMap<string, readonly { kind: IssueKind; label: string }[]>;
  /** 伝えた内容との違い（伝えていない日は null） */
  told: ContactList | null;
  /** その日の問題（資格✗・限✗を見る。無ければ null） */
  problem: Problem | null;
};

/**
 * その日の訪問の見た目（訪問 → VisitLook）。leaveOf は〈利用者さん〉の休みか、tentativeOf は仮押さえか。
 * past（今日より前の日）は要対応・資格✗／限✗を出さない（月のマスと同じく、今日より前は要対応に数えない）。
 * 日・週・月・人の予定表で同じ関数を通す
 */
export function dayLooks(
  src: DayLookSource,
  visits: readonly (Pick<Visit, 'id' | 'staffId' | 'pinned' | 'cancelled' | 'pattern' | 'clientId'> &
    Partial<Pick<Visit, 'date' | 'earliestStart' | 'accompany'>>)[],
  opts: {
    staffName: (id: string) => string;
    leaveOf: (v: { id: string; clientId: string }) => boolean;
    tentativeOf: (clientId: string) => boolean;
    past?: boolean;
    /** 確定（伝えた）の段階を出すか（省略は出す。lib/settledView） */
    confirmStep?: boolean;
    /** 例外だけ見せる（エキスパート機能が切。担当なし・間に合わない・重なり・休みの人と「変更あり」だけ目立たせる。lib/bandIssues と同じ分け方） */
    exceptionsOnly?: boolean;
  },
): Map<string, VisitLook> {
  const told = toldTexts(src.told, opts.staffName);
  const companions = companionsOfLooks(visits, opts.staffName);
  const out = new Map<string, VisitLook>();
  for (const v of visits) {
    const off = v.cancelled || opts.leaveOf(v);
    const quiet = off || !!opts.past;
    const issues = (src.issues.get(v.id) ?? []).filter((x) => !opts.exceptionsOnly || isBandIssue(x.kind));
    out.set(
      v.id,
      visitLook({
        visit: v,
        leave: !v.cancelled && opts.leaveOf(v),
        issues: quiet ? [] : issues.map((x) => x.label),
        told: told.get(v.id) ?? null,
        unfit: quiet ? [] : unfitMarks(src.problem, v.id, v.staffId),
        tentative: opts.tentativeOf(v.clientId),
        companion: companions.get(v.id) ?? null,
        confirmStep: opts.confirmStep,
        exceptionsOnly: opts.exceptionsOnly,
      }),
    );
  }
  return out;
}

/** 帯に渡した訪問の同行の組の一言（日付・開始（早）の無い訪問は組にしない） */
function companionsOfLooks(
  visits: readonly (Pick<Visit, 'id' | 'staffId' | 'cancelled' | 'clientId'> &
    Partial<Pick<Visit, 'date' | 'earliestStart' | 'accompany'>>)[],
  staffName: (id: string) => string,
): Map<string, { short: string; text: string }> {
  const full = visits.flatMap((v) =>
    v.date !== undefined && v.earliestStart !== undefined
      ? [{ ...v, date: v.date, earliestStart: v.earliestStart }]
      : [],
  );
  if (!full.some((v) => v.accompany !== undefined)) return new Map();
  const staffOf = new Map(full.map((v) => [v.id, v.staffId]));
  return companionTexts(full, (id) => staffOf.get(id) ?? null, staffName);
}

/** 日の順番のカード・時間軸の帯の色：red＝要対応、pinned＝ピン、null＝ふつう */
export type PlanTone = 'red' | 'pinned' | null;

/**
 * 順番のカードの色。切（only＝例外だけ見せる。PRD D384）は札の見た目（look）の tone だけ（担当なし・間に合わない・重なり・休みの人。ピン・必須の違反は色にしない）。
 * 入は必須の違反（hard）なら red、ピンなら pinned
 */
export function cardTone(x: { only: boolean; look: VisitLook | undefined; hard: boolean; pinned: boolean }): PlanTone {
  if (x.only) return x.look?.tone === 'issue' || x.look?.tone === 'unassigned' ? 'red' : null;
  return x.hard ? 'red' : x.pinned ? 'pinned' : null;
}

/**
 * 時間軸の帯の色。切は要対応（look.tone が issue）だけ red。入は要対応か「今日以降の日の必須の違反」なら red、ピンなら pinned
 * （今日より前の日は必須の違反を赤にしない。月と同じ決まり）
 */
export function bandTone(x: {
  only: boolean;
  look: VisitLook | undefined;
  hard: boolean;
  pinned: boolean;
  /** 今日以降の日か */
  upcoming: boolean;
}): PlanTone {
  if (x.only) return x.look?.tone === 'issue' ? 'red' : null;
  return x.look?.tone === 'issue' || (x.hard && x.upcoming) ? 'red' : x.pinned ? 'pinned' : null;
}
