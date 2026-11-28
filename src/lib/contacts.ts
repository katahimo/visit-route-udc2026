// 欠勤・キャンセルの連絡（PRD D35・D244〜D246。ADR-0011・ADR-0038）：差（reassign.contactsOf の一覧）と取り消した訪問から、
// 誰に何を伝えるかの一覧と連絡文を作る。送信はしない（画面がコピー・メールアプリを開くだけ）。呼び方は org.terms から渡す。純粋関数
import type { Client, Visit } from '../contracts/documents';
import type { ContactList, ContactVisit, StaffContact } from '../contracts/reassign';
import { hhmmToMinutes, weekday } from '../domain/time';
import { clockTime } from './dateText';
import { firstVisitNotes, type ServedPairs } from './firstVisit';
import type { VisitRuleKey, VisitRuleLine } from './visitRules';

/**
 * 連絡文に使う名前・呼び方。敬称（訪問先の「様」・スタッフの「さん」）は固定で、呼び方（「スタッフ」など）が出る箇所は
 * org.terms から渡す（呼び方を変えても文が崩れないよう、訪問先の呼び方は文に出さない）
 */
export type ContactWords = {
  /** 日付の書き方（dateWordOf「10月15日（木）」。連絡文は後から読まれるので「本日」にしない。D245） */
  day: string;
  /** スタッフの呼び方（org.terms.staff） */
  staffWord: string;
  staffName: (id: string) => string;
  clientName: (id: string) => string;
  /** 訪問先の住所（無ければ空。住所を入れない設定のときも空）。スタッフあての「お願いします」の行だけに載せる（D246・D474） */
  clientAddress: (id: string) => string;
  /** 〈利用者さん〉あての連絡文を作るか（既定は作る。false なら clientMessages が空。D473） */
  clientContact?: boolean;
  /** 訪問の所要（分。分からなければ null）。スタッフあての「お願いします」の行だけ */
  visitMinutes?: (visitId: string) => number | null;
  /** 事業所名（〈利用者さん〉あての名乗り。空なら名乗りを省く） */
  orgName?: string;
  /**
   * 訪問の約束の開始（0時からの分。from＝早・to＝遅。時刻の指定なら同じ）。〈利用者さん〉あては見込みの時刻でなく
   * 約束の開始でどの訪問かを書く（D245）。無ければ元の案の開始
   */
  promised?: (visitId: string) => { from: number; to: number } | null;
  /**
   * 初めての訪問先（D415）：その〈スタッフ〉がその〈利用者さん〉を過去8週に担当していなければ決まりごとの行（空もある）、
   * 担当していれば null。無ければ印も決まりごとも添えない（添えるのは欠勤・キャンセルの欄の連絡だけ。withFirstNotes で付ける）
   */
  firstNotes?: (clientId: string, staffId: string) => VisitRuleLine[] | null;
};

const WEEK = ['日', '月', '火', '水', '木', '金', '土'];

/** 日付 →「10月15日（木）」（連絡文の日付の書き方。D245） */
export function dateWordOf(date: string): string {
  const [, m, d] = date.split('-').map(Number);
  return `${m}月${d}日（${WEEK[weekday(date)]}）`;
}

/** 分 → 「9:00」（24時間・時の0は付けない。D245） */
export function clock(minutes: number | null): string {
  return minutes === null ? '' : clockTime(minutes);
}

/** 約束の開始の書き方（「9:00」・幅があれば「9:00〜9:30の間」。D245） */
function promisedText(p: { from: number; to: number }): string {
  return p.to > p.from ? `${clock(p.from)}〜${clock(p.to)}の間` : clock(p.from);
}

/** 名前の姓（空白の前。〈利用者さん〉あてには担当の姓だけを載せる。D246） */
export function familyName(name: string): string {
  return name.trim().split(/[\s　]+/)[0] || name;
}

/** 開始が四捨五入で変わるか（reassignDiff と同じ） */
const timeMoved = (c: ContactVisit) =>
  c.fromStart !== null && c.toStart !== null && Math.round(c.toStart - c.fromStart) !== 0;

/** 取り消した訪問（キャンセル。担当あての「中止」の連絡。D244） */
export type CancelledContact = {
  visitId: string;
  clientId: string;
  /** 取り消す前の担当（訪問の今の担当。null＝担当なし＝連絡しない） */
  staffId: string | null;
  /** 取り消す前の開始（0時からの分） */
  start: number | null;
};

/**
 * スタッフへの連絡文（丁寧語の短文。D245）。行は元の時刻の順（同じ時刻は 新しく入る → 外れる → 時刻 → 中止）。
 * 〈利用者さん〉の住所・所要は「お願いします」の行だけ（D246）
 */
export function staffMessage(c: StaffContact, w: ContactWords, cancelled: readonly CancelledContact[] = []): string {
  const lines: { at: number; text: string }[] = [];
  for (const x of c.added) {
    const addr = w.clientAddress(x.clientId);
    const min = w.visitMinutes?.(x.visitId) ?? null;
    const extra = [addr, min ? `${min}分` : ''].filter(Boolean).join('・');
    const head = `・${clock(x.toStart)} ${w.clientName(x.clientId)}様の訪問をお願いします${extra ? `（${extra}）` : ''}。`;
    // 初めての訪問先なら印と決まりごと（入っている項目だけ）を行の下に添える（D415）
    const notes = w.firstNotes?.(x.clientId, c.staffId) ?? null;
    lines.push({
      at: x.toStart ?? 0,
      text: notes ? [`${head}初めての訪問先です。`, ...notes.map((n) => `　${n.label}：${n.text}`)].join('\n') : head,
    });
  }
  for (const x of c.removed) {
    const head = `・${clock(x.fromStart)} ${w.clientName(x.clientId)}様の訪問は`;
    lines.push({
      at: x.fromStart ?? 0,
      text:
        x.toStaffId === null
          ? `${head}、代わりの${w.staffWord}を調整中です。伺わなくて大丈夫です。`
          : `${head}、${w.staffName(x.toStaffId)}さんに代わりました。伺わなくて大丈夫です。`,
    });
  }
  for (const x of c.shifted) {
    lines.push({
      at: x.fromStart ?? 0,
      text: `・${clock(x.fromStart)} ${w.clientName(x.clientId)}様の訪問は、開始が${clock(x.toStart)}に変わりました。`,
    });
  }
  for (const x of cancelled) {
    if (x.staffId !== c.staffId) continue;
    lines.push({
      at: x.start ?? 0,
      text: `・${clock(x.start)} ${w.clientName(x.clientId)}様の訪問は、中止です（キャンセル）。伺わなくて大丈夫です。`,
    });
  }
  // 同じ時刻は 新しく入る → 外れる → 時刻 → 中止 の順（sort は安定）
  lines.sort((a, b) => a.at - b.at);
  return [`${w.staffName(c.staffId)}さん`, `${w.day}の予定の変更です。`, ...lines.map((l) => l.text)].join('\n');
}

/**
 * 訪問先1件への連絡の1行（敬語。D245・D246）。どの訪問かは約束の開始（「9:00」「9:00〜9:30の間」）で書き、
 * 新しい開始は見込みなので「ごろ」。担当は姓だけ・前の担当と代わる理由は書かない
 */
function clientLine(x: ContactVisit, w: ContactWords): string {
  const p = w.promised?.(x.visitId) ?? null;
  const at = `・${p ? promisedText(p) : clock(x.fromStart ?? x.toStart)}の訪問は`;
  if (x.fromStaffId !== x.toStaffId) {
    if (x.toStaffId === null) return `${at}、担当の調整がついておりません。あらためてご連絡いたします。`;
    const who = familyName(w.staffName(x.toStaffId));
    return timeMoved(x)
      ? `${at}、担当が${who}に代わり、開始は${clock(x.toStart)}ごろになります。`
      : `${at}、担当が${who}に代わります。`;
  }
  return `${at}、開始が${clock(x.toStart)}ごろに変わります（担当は変わりません）。`;
}

/** 訪問先ごとの連絡文（担当が変わる訪問・開始が変わる訪問。訪問先の初めの訪問の順。敬語。D245） */
export function clientMessages(list: ContactList, w: ContactWords): { clientId: string; text: string }[] {
  if (w.clientContact === false) return [];
  const all = [...list.staffChanged, ...list.timeChanged].sort(
    (a, b) => (a.fromStart ?? a.toStart ?? 0) - (b.fromStart ?? b.toStart ?? 0) || a.visitId.localeCompare(b.visitId),
  );
  const byClient = new Map<string, ContactVisit[]>();
  for (const x of all) byClient.set(x.clientId, [...(byClient.get(x.clientId) ?? []), x]);
  const hello = `いつもお世話になっております。${w.orgName ? `${w.orgName}です。` : ''}`;
  return [...byClient].map(([clientId, xs]) => ({
    clientId,
    text: [
      `${w.clientName(clientId)}様`,
      hello,
      `${w.day}の訪問について、変更をお知らせいたします。`,
      ...xs.map((x) => clientLine(x, w)),
      'ご迷惑をおかけして申し訳ございません。どうぞよろしくお願いいたします。',
    ].join('\n'),
  }));
}

/** 連絡が要る訪問の数（担当が変わる訪問＋時刻だけ変わる訪問。同じ訪問は1件）。一覧が無ければ 0 */
export function contactCount(list: ContactList | null): number {
  if (!list) return 0;
  return new Set([...list.staffChanged, ...list.timeChanged].map((x) => x.visitId)).size;
}

/** 一覧すべての連絡文（スタッフ → 訪問先。間に空行） */
export function allContactsText(list: ContactList, w: ContactWords): string {
  return [...list.staff.map((c) => staffMessage(c, w)), ...clientMessages(list, w).map((c) => c.text)].join('\n\n');
}

// ---- 欠勤・キャンセルの欄の2段目「連絡・確定」（PRD D244。ADR-0038） ----

/** 連絡の種類：担当が外れる・新しく入る・時刻が変わる・中止（キャンセル）・〈利用者さん〉あて */
export type ContactKind = 'removed' | 'added' | 'shifted' | 'cancelled' | 'client';

/** 種類の短い名前（行の印） */
export const CONTACT_KIND_LABEL: Record<ContactKind, string> = {
  removed: '担当が外れる',
  added: '新しく入る',
  shifted: '時刻が変わる',
  cancelled: '中止',
  client: '担当・時刻のお知らせ',
};

/** 連絡の一覧の1行（1人に1行。連絡文は1つにまとめる） */
export type ContactRow = {
  /** `staff:〈ID〉` か `client:〈ID〉`（［連絡した］の印の鍵） */
  key: string;
  to: 'staff' | 'client';
  /** スタッフの ID か〈利用者さん〉の ID */
  id: string;
  /** 宛名（「山田 花さん」「青葉様」） */
  name: string;
  /** 種類（並びは 外れる → 入る → 時刻 → 中止） */
  kinds: ContactKind[];
  text: string;
  /** 〈スタッフ〉あての「お願いします」の行に初めての訪問先がある（D415） */
  first: boolean;
};

/**
 * 差（元の担当 → 今の担当。contactsOf）と取り消した訪問から、連絡の一覧を作る。
 * 並びは スタッフ（差の一覧の順、続けて中止だけの人）→ 〈利用者さん〉。取り消した訪問は差から除き「中止」として担当にだけ伝える
 * （キャンセルした〈利用者さん〉には連絡しない）。担当の無い取り消しは誰にも伝えない。
 * 今の時刻は見ない（過ぎた時刻の行も除かない。いまの時刻は扱わない：PRD D27）
 */
export function contactRows(list: ContactList, cancelled: readonly CancelledContact[], w: ContactWords): ContactRow[] {
  const gone = new Set(cancelled.map((x) => x.visitId));
  const keep = (xs: ContactVisit[]) => xs.filter((x) => !gone.has(x.visitId));
  const clean: ContactList = {
    staffChanged: keep(list.staffChanged),
    timeChanged: keep(list.timeChanged),
    staff: list.staff.map((c) => ({
      staffId: c.staffId,
      added: keep(c.added),
      removed: keep(c.removed),
      shifted: keep(c.shifted),
    })),
  };
  const staff = new Map<string, StaffContact>();
  for (const c of clean.staff) staff.set(c.staffId, c);
  for (const x of cancelled) {
    if (x.staffId && !staff.has(x.staffId))
      staff.set(x.staffId, { staffId: x.staffId, added: [], removed: [], shifted: [] });
  }
  const rows: ContactRow[] = [];
  for (const c of staff.values()) {
    const kinds: ContactKind[] = [];
    if (c.removed.length > 0) kinds.push('removed');
    if (c.added.length > 0) kinds.push('added');
    if (c.shifted.length > 0) kinds.push('shifted');
    if (cancelled.some((x) => x.staffId === c.staffId)) kinds.push('cancelled');
    if (kinds.length === 0) continue;
    rows.push({
      key: `staff:${c.staffId}`,
      to: 'staff',
      id: c.staffId,
      name: `${w.staffName(c.staffId)}さん`,
      kinds,
      text: staffMessage(c, w, cancelled),
      first: c.added.some((x) => !!w.firstNotes?.(x.clientId, c.staffId)),
    });
  }
  for (const c of clientMessages(clean, w)) {
    rows.push({
      key: `client:${c.clientId}`,
      to: 'client',
      id: c.clientId,
      name: `${w.clientName(c.clientId)}様`,
      kinds: ['client'],
      text: c.text,
      first: false,
    });
  }
  return rows;
}

/** 連絡の一覧から1件の訪問を外す（取り消した訪問は「中止」として別に出す。PRD D244） */
export function withoutVisit(c: ContactList, visitId: string): ContactList {
  const keep = (x: { visitId: string }) => x.visitId !== visitId;
  return {
    staffChanged: c.staffChanged.filter(keep),
    timeChanged: c.timeChanged.filter(keep),
    staff: c.staff
      .map((x) => ({
        ...x,
        added: x.added.filter(keep),
        removed: x.removed.filter(keep),
        shifted: x.shifted.filter(keep),
      }))
      .filter((x) => x.added.length + x.removed.length + x.shifted.length > 0),
  };
}

/**
 * 日の予定の連絡文に使う名前・呼び方（その日の訪問・〈利用者さん〉から）。連絡文の日付は「本日」にせず「10月15日（木）」
 * （あとから読まれても分かる。PRD D245）。約束の開始は時間帯の指定なら早〜遅、時刻の指定なら同じ
 */
export function dayContactWords(x: {
  date: string;
  staffWord: string;
  orgName: string;
  staffName: (id: string) => string;
  clientById: ReadonlyMap<string, Pick<Client, 'displayName'> & { place: Pick<Client['place'], 'address'> }>;
  /** その日の訪問（取り消し・休みの回も） */
  visits: readonly Visit[];
  /** 〈利用者さん〉あての連絡文を作るか（既定は作る。機能「訪問連絡」。D473） */
  clientContact?: boolean;
  /** 〈スタッフ〉あての連絡に〈利用者さん〉の住所を入れるか（既定は入れる。機能「変更の連絡に住所」。D474） */
  staffAddress?: boolean;
}): ContactWords {
  const visitOf = (id: string) => x.visits.find((v) => v.id === id);
  return {
    day: dateWordOf(x.date),
    staffWord: x.staffWord,
    staffName: x.staffName,
    clientName: (id) => x.clientById.get(id)?.displayName ?? '（不明）',
    clientAddress: (id) => (x.staffAddress === false ? '' : (x.clientById.get(id)?.place.address ?? '')),
    clientContact: x.clientContact,
    visitMinutes: (id) => visitOf(id)?.durationMinutes ?? null,
    promised: (id) => {
      const v = visitOf(id);
      if (!v) return null;
      const from = hhmmToMinutes(v.earliestStart);
      return { from, to: v.windowKind === 'window' ? hhmmToMinutes(v.latestStart) : from };
    },
    orgName: x.orgName,
  };
}

/**
 * 欠勤・キャンセルの欄の連絡（振り直しで新しく入る人。D415）に、初めての訪問先の印と決まりごと（鍵を含む）を添える言葉にする。
 * 日の予定の連絡の一覧・すべての連絡文・メールには添えない（dayContactWords のまま使う）
 */
export function withFirstNotes(
  w: ContactWords,
  x: {
    /** 過去8週に担当した組（servedPairsBefore） */
    served: ServedPairs;
    clientById: ReadonlyMap<string, Pick<Client, VisitRuleKey>>;
    /** 決まりごとを載せるか（訪問先の決まりごとの機能。切なら印だけ） */
    notesOn: boolean;
  },
): ContactWords {
  return {
    ...w,
    firstNotes: (clientId, staffId) =>
      firstVisitNotes(x.served, { clientId, staffId, client: x.clientById.get(clientId), notesOn: x.notesOn }),
  };
}
