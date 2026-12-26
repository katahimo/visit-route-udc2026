// 最初の2問（PRD D379〜D381。ADR-0073・ADR-0092・ADR-0130）の純粋な部分：画面の文、答え → 決まるもの（呼び名・ひな形・機能の入り切り・最初に開く画面）、
// 答え → 作るデータ。画面は components/FirstRunPage、保存は store（localStorage を触るのは store だけ）。
// 初めて開いたとき（保存データが無い）と、データの画面の「最初の設定をやり直す」で同じ2問を出す。データは書き換えない（新しいデータを返す）

import type { Industry } from '../contracts/codes';
import type { DemoData } from '../contracts/data';
import type { Terms, VisitType } from '../contracts/documents';
import type { Features } from '../contracts/features';
import { DEFAULT_TERMS } from '../domain/terms';
import { createBlankData, ONE_OFF_VISIT_TYPES, REGULAR_VISIT_TYPES } from '../seed/blank';
import { asHousekeepingDemo, asNursingDemo, HOUSEKEEPING_VISIT_TYPES } from '../seed/industryDemo';
import { createOneOffDemoData } from '../seed/oneOff';
import { createInitialData } from '../seed/plans';
import { applyTemplate, type TemplateId } from './features';
import { START_GUIDE_PATH } from './startGuide';

/** 問1：デモで試す／自分のデータで始める */
export type FirstRunStart = 'demo' | 'own';
/** 予約のかたち（単発の予約が中心／定期の訪問が中心）。問2の答えから決まる */
export type FirstRunBooking = 'oneOff' | 'regular';
/** 問2：業種（ベビーシッター／家事代行／訪問介護／訪問看護。PRD D379。ADR-0130） */
export type FirstRunUse = 'sitter' | 'housekeeping' | 'care' | 'nursing';
/** 2問の答え */
export type FirstRunAnswer = { start: FirstRunStart; use: FirstRunUse };

/** 選択肢1つ（値と、画面に出す名前・1行の説明・任意の補足札） */
export type FirstRunChoice<T extends string> = {
  value: T;
  label: string;
  description: string;
  /** デモの案内などで名前の横に添える控えめな札 */
  badge?: string;
};

/** 画面の上に出すアプリ名・保存の案内・概要（誇張のない事実のみ） */
export const FIRST_RUN_APP_NAME = '訪問ルートAI × GTFS';
export const FIRST_RUN_PRIVACY = 'ブラウザ内に保存・登録不要';
export const FIRST_RUN_LEAD =
  'バスの時刻表（GTFS-JP）から徒歩・待ち・乗換を含む移動時間を端末内で計算し、訪問スタッフの担当と順番を自動で組みます。時刻表の取得と計算では、位置情報を外へ送りません。';

/** 画面の見出し・問い・主ボタン（主ボタンは1つ） */
export const FIRST_RUN_TITLE = '最初の設定';
export const FIRST_RUN_SUBMIT = 'はじめる';
/** やり直しのときだけ出す従のボタン（今のデータのまま戻る） */
export const FIRST_RUN_CANCEL = '閉じる';
export const FIRST_RUN_NOTE =
  'あとから「データ」の画面の「最初の設定をやり直す」で選び直せます。機能は「管理者設定」で1つずつ入り切りできます。';
export const FIRST_RUN_Q1 = '1. どちらで始めますか';
export const FIRST_RUN_Q2 = '2. どの事業ですか';
export const FIRST_RUN_Q2_SUB = '選んだ事業に合わせて、呼び名・画面・使う機能と取扱説明書を切り替えます。';

export const FIRST_RUN_START_CHOICES: readonly FirstRunChoice<FirstRunStart>[] = [
  {
    value: 'demo',
    label: 'デモで試す',
    description:
      '京都市の架空データと京都市営バス・地下鉄の時刻表が入った状態で試します（移動の診断・車が要る訪問の仕分け・駐車許可の一覧表も確認できます）',
  },
  {
    value: 'own',
    label: '自分のデータで始める',
    description: '空の状態から始めます。名簿や予約の Excel・CSV、Google カレンダーからの休みを読み込めます',
  },
];

/** 問2の初期の選択（応募のデモの筋書き：公共交通で回る訪問介護。ADR-0130） */
export const FIRST_RUN_DEFAULT_USE: FirstRunUse = 'care';

/** 業種1つの決まり：名前・説明・当てるひな形・呼び名（自分のデータで始めるとき）・デモの札 */
type UseDef = {
  label: string;
  description: string;
  template: Exclude<TemplateId, 'all'>;
  terms: Terms;
  badge?: string;
};

/** 業種 → 決まり（並びは画面の並び。ひな形の中身は ADR-0091。呼び名はデモでは各デモのもの） */
const USE_DEFS: Record<FirstRunUse, UseDef> = {
  sitter: {
    label: 'ベビーシッター',
    description:
      '日ごとの単発の予約にシッターを配置。予約 CSV や Google カレンダーからの休みのまとめ取り込みに対応（ひな形：単発の予約）',
    template: 'oneOff',
    terms: DEFAULT_TERMS.sitter,
  },
  housekeeping: {
    label: '家事代行',
    description:
      '毎週・隔週の決まった訪問にスタッフを配置。休み・急な欠勤の振り直し・空き状況に対応（ひな形：定期の訪問（基本））',
    template: 'basic',
    terms: DEFAULT_TERMS.housekeeping,
  },
  care: {
    label: '訪問介護',
    description:
      '定期の訪問にスタッフを配置。バスの移動診断・勤務の見込み（拘束・稼働）・交通費・契約の段階も扱う（ひな形：定期＋勤務・契約）',
    template: 'laborContract',
    terms: DEFAULT_TERMS.nursing,
    badge: '京都の市バス・地下鉄デモ',
  },
  nursing: {
    label: '訪問看護',
    description:
      '定期の訪問にスタッフを配置。希望休のまとめ入力・月の予定の印刷・空き枠の案内文・担当を限るも使う（ひな形：定期＋月の予定・現場共有）',
    template: 'monthlyField',
    terms: DEFAULT_TERMS.nursing,
  },
};

/** 問2の選択肢の並び */
export const FIRST_RUN_USES: readonly FirstRunUse[] = ['sitter', 'housekeeping', 'care', 'nursing'];

export const FIRST_RUN_USE_CHOICES: readonly FirstRunChoice<FirstRunUse>[] = FIRST_RUN_USES.map((value) => ({
  value,
  label: USE_DEFS[value].label,
  description: USE_DEFS[value].description,
  ...(USE_DEFS[value].badge ? { badge: USE_DEFS[value].badge } : {}),
}));

/** 業種 → 予約のかたち（ベビーシッターだけ単発。ほかは定期） */
export const bookingOfUse = (use: FirstRunUse): FirstRunBooking => (use === 'sitter' ? 'oneOff' : 'regular');

/** 答えから決まるもの */
export type FirstRunSetup = {
  /** 呼び名（単発＝お客様／シッター、定期＝利用者さん／スタッフ。org.terms に書く） */
  terms: Terms;
  industry: Industry;
  /** 機能のひな形（問2で選んだもの。エキスパート機能は切）を当てた入り切り（20の ID を明示） */
  features: Features;
  /** 最初に開く予定の画面（単発＝週、定期＝月） */
  firstPath: '/week' | '/month';
};

/** 答え（の問2）から、呼び名・ひな形・最初の画面を決める */
export function firstRunSetup(use: FirstRunUse): FirstRunSetup {
  const def = USE_DEFS[use];
  return {
    terms: { ...def.terms },
    industry: use,
    features: applyTemplate(def.template),
    firstPath: bookingOfUse(use) === 'oneOff' ? '/week' : '/month',
  };
}

/**
 * 答えから作るデータ（today は基準日。Date.now は使わない。features を渡すとひな形の代わりにその入り切りで作る）：
 * デモ＝ベビーシッターは架空の単発の予約（今日から2週間分）、訪問介護は今の初期データ、家事代行・訪問看護は初期データの名前と種類を替えたもの。
 * 自分のデータ＝空のデータ（訪問の種類と呼び名だけ）
 */
export function createFirstRunData(answer: FirstRunAnswer, today: string, features?: Features): DemoData {
  const s = firstRunSetup(answer.use);
  const f = features ?? s.features;
  if (answer.start === 'own') {
    const types = OWN_VISIT_TYPES[answer.use];
    return createBlankData(today, { industry: s.industry, terms: s.terms, features: f }, types);
  }
  switch (answer.use) {
    case 'sitter':
      return createOneOffDemoData(today, f);
    case 'housekeeping':
      return asHousekeepingDemo(createInitialData(today, f));
    case 'care':
      return createInitialData(today, f);
    case 'nursing':
      return asNursingDemo(createInitialData(today, f));
    default: {
      const _: never = answer.use;
      return _;
    }
  }
}

/** 自分のデータで始めるときの訪問の種類（業種ごと） */
const OWN_VISIT_TYPES: Record<FirstRunUse, readonly VisitType[]> = {
  sitter: ONE_OFF_VISIT_TYPES,
  housekeeping: HOUSEKEEPING_VISIT_TYPES,
  care: REGULAR_VISIT_TYPES,
  nursing: REGULAR_VISIT_TYPES,
};

/** 2問に答えたあとに最初に開く画面：デモ＝予定の画面（単発＝週、定期＝月）、自分のデータ＝登録の案内 */
export function firstRunLanding(answer: FirstRunAnswer): string {
  return answer.start === 'own' ? START_GUIDE_PATH : firstRunSetup(answer.use).firstPath;
}

/** データの画面・登録の案内の「最初の設定をやり直す」（確認のあと2問へ戻り、答えでデータを作り直す。PRD D381。ADR-0092） */
export const RESTART_TITLE = '最初の設定をやり直す';
export const RESTART_HINT =
  '最初の設定の2つの質問に答え直して、データを作り直します。デモのデータに戻すときも、ここで「デモで試す」を選びます。';
/** 畳まずに出す注意（答えたあとデータが作り直される） */
export const RESTART_WARN = 'いまのデータは消えます。';
export const RESTART_CONFIRM_TITLE = '最初の設定をやり直しますか？';
/** 確認の本文：元に戻す（Ctrl+Z）の対象外なので、先にデータを書き出す案内（keep は1世代の控えの文） */
export const restartConfirmBody = (keep: string): string =>
  `最初の設定へ戻り、データを作り直します。いまのデータはすべて消え、「元に戻す」でも戻せません。\n必要なら、先にデータの画面で控えを書き出してください。\n${keep}`;
export const RESTART_CONFIRM_LABEL = '最初の設定へ戻る';

/**
 * 最初の設定を出していた履歴の項目に付ける印（location.state）。答えて最初の画面へ移るとき、2問の画面の項目に付けてから先へ進む。
 * ブラウザの「戻る」でこの項目へ戻ったら、最初の設定をもう一度出す（答えるまでは今のデータのまま。PRD D381・D438）
 */
export const FIRST_RUN_ENTRY = { firstRun: true } as const;

/** 履歴の項目が最初の設定を出していたものか（FIRST_RUN_ENTRY の印があるか） */
export function isFirstRunEntry(state: unknown): boolean {
  return (state as { firstRun?: unknown } | null)?.firstRun === true;
}

/**
 * 履歴の項目を移ったときにすること（components/useFirstRunBack）：ブラウザの「戻る」「進む」（pop）で印の項目へ来て、
 * 2問を出していなければ出す（ask）。やり直しの2問を出しているあいだに印の無い項目へ来たら閉じる（cancel）。ほかは何もしない（null）。
 * 初めて開いたとき（first）・更新の知らせ（release）の2問は閉じない（redoing が偽）
 */
export function firstRunBackAction(x: {
  pop: boolean;
  marked: boolean;
  needsFirstRun: boolean;
  redoing: boolean;
}): 'ask' | 'cancel' | null {
  if (!x.pop) return null;
  if (x.marked && !x.needsFirstRun) return 'ask';
  if (!x.marked && x.redoing) return 'cancel';
  return null;
}

/**
 * 作り直す前の控え（PRD D448。ADR-0113）：今のデータがあるとき（やり直し・更新の知らせでデモ／自分のデータを選んだ）は、
 * この画面で控え（JSON）を書き出すまで主ボタン「はじめる」を押せない
 */
export const FIRST_RUN_BACKUP_LEAD =
  '作り直す前に、今のデータの控え（バックアップ）を書き出してください。書き出すと「はじめる」を押せます。';
export const FIRST_RUN_BACKUP_BUTTON = '控えを書き出す';
/** 書き出したあとの文（name はファイル名。戻し方を添える） */
export const firstRunBackupDone = (name: string): string =>
  `控えを書き出しました（${name}）。戻すときは、データの画面の「読み込む控えのファイル」でこのファイルを選びます。`;

/**
 * 2問の画面で、控えの書き出しを求めるか（needsBackup）と、主ボタンを押せるか（canSubmit）。
 * hasData＝今のデータがある（やり直し・更新の知らせ）、keep＝今のデータを使い続ける、backedUp＝この画面で控えを書き出した
 */
export function firstRunGuard(x: { hasData: boolean; keep: boolean; backedUp: boolean }): {
  needsBackup: boolean;
  canSubmit: boolean;
} {
  const needsBackup = x.hasData && !x.keep;
  return { needsBackup, canSubmit: !needsBackup || x.backedUp };
}
