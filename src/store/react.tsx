import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { type DemoData, STORAGE_KEY } from '../contracts/data';
import type { Features } from '../contracts/features';
import type { FirstRunAnswer } from '../lib/firstRun';
import { appHistory } from '../lib/history';
import type { ReleaseNote } from '../lib/releaseNotes';
import { settleUpdate } from '../lib/settled';
import {
  flushSave,
  importJson,
  isImportError,
  keepAfterRelease,
  keepPrevious as keepPreviousStore,
  loadWithStatus,
  PREV_INFO_KEY,
  PREV_KEY,
  type PreviousInfo,
  type PreviousKeep,
  previousInfo,
  rememberCurrent,
  reset as resetStore,
  samePreviousInfo,
  save,
  startWithAnswer,
  swapPrevious,
} from './persist';
import {
  RELEASE_PREV_INFO_KEY,
  RELEASE_PREV_KEY,
  type ReleaseBackup,
  type ReleasePreviousInfo,
  releasePreviousInfo,
  sameReleasePreviousInfo,
} from './releaseBackup';
import { releaseBackupHolds, restoreReleasePrevious as restoreReleaseStore } from './releaseRestore';
import { arrangePending, clearArrangePending } from './start';
import { isOwnStorageKey, ownKeyOf } from './storageSpace';

/**
 * update の扱い：history が false なら履歴に積まず履歴を捨てる（戻せない操作）。group を渡すと、同じ group の続けての update を
 * 1手にまとめる（1回の操作で何度も書くとき。住所をまとめて探すなど）。tell が false なら、エキスパート機能が切のときの
 * 「決まった予定」の自動の伝えた記録（lib/settled の autoTell。ADR-0073）を付けない（名簿の読み込み・古い記録を消すなど、
 * 予定を直す操作ではない update）
 */
export type UpdateOptions = { history?: boolean; group?: object; tell?: false };

export type DemoStore = {
  data: DemoData;
  /**
   * データを書き換える唯一の方法（不変更新。fn は新しい DemoData を返す）。変わったら全体の「元に戻す」の履歴に1手積む
   * （update の1回が1手。続けて呼べば別の手。label は手の名前。PRD D329。ADR-0054）。
   * opts.history が false の操作（戻せない操作：古い記録を消すなど）は積まず、履歴を捨てる（前の手へ戻すと消したものが戻るため）
   */
  update(fn: (d: DemoData) => DemoData, label?: string, opts?: UpdateOptions): void;
  /** いまのデータ（保存の直前に、描画のあとで変わっていないかを確かめる用。読むだけ） */
  latest: { readonly current: DemoData };
  /** 1手戻す（全体の履歴。戻した手の名前、戻せなければ null） */
  undo(): string | null;
  /** 1手やり直す（やり直した手の名前、無ければ null） */
  redo(): string | null;
  /** 読み込んだデータで置き換える */
  replace(d: DemoData): void;
  /** 初期状態に戻す（機能の入り切りは features、既定は今のまま。PRD D216・D276） */
  reset(features?: Features): void;
  /** 保存に失敗したときの利用者向けの文言（容量超過など）。なければ null */
  saveError: string | null;
  /**
   * 置き換える前に、いまのデータを1世代だけ控える（PRD D227。ADR-0032）。reason は操作の名前（「初期状態に戻す」など）。
   * 確認の前に呼び、取り消したら cancel()。残せなければ kept=false と理由（操作は止めない）
   */
  keepPrevious(reason: string): PreviousKeep;
  /** 控えに戻す（いまのデータは控えと入れ替える）。失敗は利用者向けの文言、成功は null */
  restorePrevious(): string | null;
  /** 控えの時刻と操作の名前（無ければ null） */
  previous: PreviousInfo | null;
  /**
   * 更新前の控えに戻す（PRD D491。ADR-0127）：いまのデータは1世代の控えに回し（残せなければ戻さない）、更新前の控えは残す。
   * 失敗は利用者向けの文言、成功は null
   */
  restoreReleasePrevious(): string | null;
  /** 更新前の控え（1世代の控えとは別のキー）の時刻と更新の id（無ければ null。PRD D489・D491） */
  releasePrevious: ReleasePreviousInfo | null;
  /** 起動したとき、保存していたデータが読めず初期データで開いたか（知らせを閉じると false） */
  broken: boolean;
  /** 読めなかった理由が前の版（版1）のデータか（ADR-0053。知らせは「データの形が変わったので初期データで始めます」） */
  outdated: boolean;
  /** 読めなかった元の文字を退避できたか（できなければ知らせは「今すぐ書き出してください」） */
  brokenKept: boolean;
  dismissBroken(): void;
  /**
   * 最初の2問を出すか（PRD D379〜D381。ADR-0073）：保存データが無く初めて開いたとき（印「all」が無ければ）と、
   * データの画面の「最初の設定をやり直す」（askFirstRun）・ブラウザの「戻る」で最初の設定へ戻ったあと、まだ見ていないデモの更新があるとき（PRD D437）。答えるまでデータは書かない
   */
  needsFirstRun: boolean;
  /** 2問がやり直し（「最初の設定をやり直す」・ブラウザの「戻る」）か（true なら画面は「閉じる」を出せる。初めて開いたときは false） */
  redoingFirstRun: boolean;
  /** デモの更新の知らせなら、まだ見ていない更新（新しい順。画面は変わったところと「今のデータを使い続ける」を出す）。ほかは null（PRD D437） */
  releaseNotice: readonly ReleaseNote[] | null;
  /**
   * 開いたときにまだ見ていなかった更新（新しい順。知らせを閉じたあとも残る。設定のひな形の手順の［変わったことを見る］。PRD D492）。
   * 知らせない開き方では空
   */
  releaseNotesAtOpen: readonly ReleaseNote[];
  /**
   * 開いたときに残した更新前の控えの結果（PRD D489・D494。ADR-0127）。知らせる更新が無かったときは null。
   * 残せた控えは今の更新前の控えのキーを見る（別のタブで戻した・容量のために消えたら null）
   */
  releaseBackup: ReleaseBackup | null;
  /** 保存データが無く、このタブで最初の2問に答えて作ったばかりのデータか（控えの書き出しを求めない。PRD D493） */
  freshStart: boolean;
  /** 今のデータのまま2問から戻る（やり直しをやめる・更新の知らせで今のデータを使い続ける。初めて開いたときは何もしない） */
  cancelFirstRun(): void;
  /**
   * 最初の2問の答えでデータを作り直して書く（呼び名・ひな形・データが決まる。履歴は捨てる。元に戻す Ctrl+Z の対象外）。
   * やり直し（すでにデータがあったとき）は、先に1世代の控えに残す（「直前の状態に戻す」で戻せる）
   */
  startFirstRun(answer: FirstRunAnswer): void;
  /** 最初の2問をもう一度出す（「最初の設定をやり直す」・ブラウザの「戻る」。答えるまでは今のデータのまま） */
  askFirstRun(): void;
  /** 別のタブの変更で読み直した回数（画面が知らせを出すきっかけ） */
  externalReloads: number;
  /**
   * データを丸ごと差し替えた回数（読み込み replace・初期状態に戻す reset・直前の状態に戻す restorePrevious・別のタブの変更の読み直し）。
   * 作っている途中の計算（範囲の AI で組む（担当を組む）。ADR-0042）が古いデータから作った結果を書かないよう、変わったら止めるきっかけ
   */
  replacedCount: number;
  /** 保存の容量が足りず1世代の控えを捨てた回数（画面が知らせを出すきっかけ。ADR-0032） */
  previousDrops: number;
  /** 保存の容量が足りず更新前の控えも捨てた回数（画面が知らせを出すきっかけ。ADR-0127） */
  releaseDrops: number;
  /**
   * デモを作った直後に要対応を1回自動で組む依頼の印（PRD D409。ADR-0079。「デモで試す」で始めた・初期状態に戻した直後。無ければ null）。
   * 印の元は sessionStorage（store/start の ARRANGE_PENDING_KEY）で、起動時にも読む（例外の画面から戻して読み直しても組む）。
   * 受けた画面（components/autoArrangeHost）は組む依頼を出して takeStartArrange で消す（sessionStorage の印も消す）
   */
  startArrange: object | null;
  takeStartArrange(token: object): void;
};

const Ctx = createContext<DemoStore | null>(null);

/** DemoDataProvider の状態（データ・保存の失敗・控え・知らせのきっかけの回数） */
function useStoreState() {
  const [initial] = useState(() => loadWithStatus());
  const [data, setData] = useState<DemoData>(initial.data);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [previous, setPreviousState] = useState<PreviousInfo | null>(() => previousInfo());
  /** 控えの時刻と操作の名前が同じなら state を替えない（全体を描き直さない） */
  const setPrevious = useCallback(
    (next: PreviousInfo | null) => setPreviousState((cur) => (samePreviousInfo(cur, next) ? cur : next)),
    [],
  );
  const [releasePrevious, setReleasePreviousState] = useState<ReleasePreviousInfo | null>(() => releasePreviousInfo());
  const setReleasePrevious = useCallback(
    (next: ReleasePreviousInfo | null) =>
      setReleasePreviousState((cur) => (sameReleasePreviousInfo(cur, next) ? cur : next)),
    [],
  );
  const [broken, setBroken] = useState(initial.broken);
  /** 最初の2問：first＝初めて開いたとき、redo＝設定からのやり直し、release＝デモの更新の知らせ（PRD D437）、null＝出さない */
  const [firstRun, setFirstRun] = useState<'first' | 'redo' | 'release' | null>(
    initial.firstRun ? 'first' : initial.releaseNotes.length > 0 ? 'release' : null,
  );
  const [externalReloads, setExternalReloads] = useState(0);
  const [replacedCount, setReplacedCount] = useState(0);
  const replaced = useCallback(() => setReplacedCount((n) => n + 1), []);
  const [previousDrops, setPreviousDrops] = useState(0);
  const [releaseDrops, setReleaseDrops] = useState(0);
  // 組む印（sessionStorage）は起動時にも読む（例外の画面から初期状態に戻して読み直したときも組む。PRD D409）
  const [startArrange, setStartArrange] = useState<object | null>(() => (arrangePending() ? {} : null));
  // 別タブから読み直したデータは、書き戻さない（往復で上書き合戦にしない）
  const skipSave = useRef(true);
  const latest = useRef(data);
  latest.current = data;
  return {
    initial,
    data,
    setData,
    saveError,
    setSaveError,
    previous,
    setPrevious,
    releasePrevious,
    setReleasePrevious,
    broken,
    setBroken,
    firstRun,
    setFirstRun,
    externalReloads,
    setExternalReloads,
    replacedCount,
    replaced,
    previousDrops,
    setPreviousDrops,
    releaseDrops,
    setReleaseDrops,
    startArrange,
    setStartArrange,
    skipSave,
    latest,
  };
}

type StoreState = ReturnType<typeof useStoreState>;

/** データが変わったら保存し、別のタブの変更を読み直し、ページを離れるときに保存を書き切る */
function useStorageSync(st: StoreState): void {
  const {
    data,
    setData,
    setSaveError,
    setPrevious,
    setPreviousDrops,
    setReleasePrevious,
    setReleaseDrops,
    setExternalReloads,
    setFirstRun,
    replaced,
    skipSave,
    firstRun,
  } = st;
  useEffect(() => {
    // 例外の画面の控えは、画面が使っている最新のデータを書き出す（別のタブから読み直したデータも）
    rememberCurrent(data);
    // 最初の2問を出しているあいだのデータは仮の空データ。答えるまで書かない（StrictMode の2回実行でも書かない。PRD D379）
    if (firstRun === 'first') return;
    if (skipSave.current) {
      skipSave.current = false;
      return;
    }
    save(data, (message, dropped, droppedRelease) => {
      setSaveError(message);
      // 容量が足りず控えを捨てたときだけ、控えの欄を消して知らせる（ADR-0032・ADR-0127）
      if (dropped) {
        setPrevious(null);
        setPreviousDrops((n) => n + 1);
      }
      if (droppedRelease) {
        setReleasePrevious(null);
        setReleaseDrops((n) => n + 1);
      }
    });
  }, [data, firstRun, setPrevious, skipSave, setSaveError, setPreviousDrops, setReleasePrevious, setReleaseDrops]);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      // 領域（?space=）のときは接頭辞付きのキーだけ、普段は接頭辞付きのキーを無視する（ADR-0112）
      if (!isOwnStorageKey(e.key)) return;
      const key = ownKeyOf(e.key as string);
      if (key === PREV_KEY || key === PREV_INFO_KEY) {
        setPrevious(previousInfo());
        return;
      }
      if (key === RELEASE_PREV_KEY || key === RELEASE_PREV_INFO_KEY) {
        setReleasePrevious(releasePreviousInfo());
        return;
      }
      if (key !== STORAGE_KEY || e.newValue === null) return;
      const r = importJson(e.newValue);
      if (isImportError(r)) return;
      skipSave.current = true;
      // 別のタブの変更で読み直したら、履歴は捨てる（古いデータへ戻さない）
      appHistory.clear();
      setData(r);
      // 別のタブで最初の2問に答えて保存されたら、このタブの2問は出さない（そのデータで開く）。
      // 更新の知らせは閉じない（本人が選ぶまで出し、見たことにしないまま消さない。PRD D437）
      setFirstRun((k) => (k === 'release' ? k : null));
      replaced();
      setExternalReloads((n) => n + 1);
    };
    const onUnload = () => flushSave();
    window.addEventListener('storage', onStorage);
    window.addEventListener('pagehide', onUnload);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('pagehide', onUnload);
    };
  }, [setPrevious, setReleasePrevious, replaced, skipSave, setData, setExternalReloads, setFirstRun]);
}

/** 書き換え・元に戻す・やり直す（全体の「元に戻す」の履歴。PRD D329。ADR-0054） */
function useHistoryActions(st: StoreState) {
  const { setData, latest } = st;
  // update の1回を1手として積む（更新の関数の中で前後を積む。StrictMode で関数が2回呼ばれても、同じ update の印 token で1手）。
  // 戻す・やり直す・丸ごと差し替えは update を通らないので積まない
  // 開いたときの履歴は空（前のページの手は持ち越さない）
  useEffect(() => () => appHistory.clear(), []);

  const update = useCallback(
    (fn: (d: DemoData) => DemoData, label?: string, opts?: UpdateOptions) => {
      const token = {};
      const keep = opts?.history !== false;
      if (!keep) appHistory.clear();
      setData((d) => {
        // 決まった予定（ADR-0073）：fn の結果に自動の伝えた記録を付ける。記録も同じ1手（元に戻すで一緒に戻る）。
        // 戻す・やり直す・丸ごと差し替えは update を通らないので付けない
        const made = fn(d);
        const n = settleUpdate(d, made, opts, Date.now());
        if (keep) appHistory.record(d, n, label, token, opts?.group);
        return n;
      });
    },
    [setData],
  );
  const undo = useCallback((): string | null => {
    const r = appHistory.undo(latest.current);
    if (!r) return null;
    setData(r.data);
    return r.label;
  }, [latest, setData]);
  const redo = useCallback((): string | null => {
    const r = appHistory.redo(latest.current);
    if (!r) return null;
    setData(r.data);
    return r.label;
  }, [latest, setData]);
  return { update, undo, redo };
}

/** 丸ごと差し替える操作（読み込み・初期状態に戻す）と、1世代の控え（PRD D227。ADR-0032） */
function useReplaceActions(st: StoreState) {
  const { setData, setSaveError, setPrevious, setReleasePrevious, setBroken, setFirstRun, setStartArrange } = st;
  const { firstRun, replaced, latest } = st;
  /** 丸ごと差し替える（履歴は捨てる。差し替えの前のデータへは「直前の状態に戻す」で戻る） */
  const swapIn = useCallback(
    (d: DemoData) => {
      appHistory.clear();
      setData(d);
    },
    [setData],
  );
  const replace = useCallback(
    (d: DemoData) => {
      swapIn(d);
      replaced();
    },
    [replaced, swapIn],
  );
  const reset = useCallback(
    (features?: Features) => {
      setSaveError(null);
      swapIn(resetStore(features ?? latest.current.org.features));
      replaced();
      setStartArrange(arrangePending() ? {} : null);
    },
    [replaced, swapIn, setSaveError, setStartArrange, latest],
  );
  const keepPrevious = useCallback(
    (reason: string): PreviousKeep => {
      const k = keepPreviousStore(latest.current, reason);
      setPrevious(previousInfo());
      return {
        ...k,
        cancel: () => {
          k.cancel();
          setPrevious(previousInfo());
        },
      };
    },
    [setPrevious, latest],
  );
  /** 控えから戻す（いまのデータは1世代の控えに回す。残せなければ戻さない）。失敗は文言、成功は null */
  const restoreWith = useCallback(
    (swap: (now: DemoData) => { data: DemoData } | { error: string }): string | null => {
      const r = swap(latest.current);
      setPrevious(previousInfo());
      setReleasePrevious(releasePreviousInfo());
      if ('error' in r) return r.error;
      setSaveError(null);
      swapIn(r.data);
      replaced();
      return null;
    },
    [setPrevious, setReleasePrevious, replaced, swapIn, latest, setSaveError],
  );
  // 直前の状態に戻す：いまのデータを控えと入れ替える（戻したあとにもう一度戻せる）
  const restorePrevious = useCallback(() => restoreWith((now) => swapPrevious(now)), [restoreWith]);
  // 更新前の控えに戻す：更新前の控えは残す（ADR-0127）
  const restoreReleasePrevious = useCallback(() => restoreWith((now) => restoreReleaseStore(now)), [restoreWith]);
  const dismissBroken = useCallback(() => setBroken(false), [setBroken]);
  /** 最初の2問の答えでデータを作り直す。やり直し（初めて開いたときでない）なら先にいまのデータを1世代の控えに残す */
  const startFirstRun = useCallback(
    (answer: FirstRunAnswer) => {
      // すでにデータがあるとき（やり直し・更新の知らせ）は、先に1世代の控えに残す
      if (firstRun === 'redo') keepPrevious('最初の設定をやり直す');
      // 更新の知らせ：今のデータが更新前の控え（PRD D489）と同じなら、1世代の控え（前からある控え）を上書きしない。
      // 違えば（別のタブで直した・控えを残せなかった）、今のデータを1世代の控えに残す
      if (firstRun === 'release' && !releaseBackupHolds(latest.current)) keepPrevious('デモの更新で始め直す');
      setSaveError(null);
      swapIn(startWithAnswer(answer));
      replaced();
      setFirstRun(null);
      setStartArrange(arrangePending() ? {} : null);
    },
    [firstRun, keepPrevious, replaced, swapIn, setSaveError, setFirstRun, setStartArrange, latest],
  );
  const askFirstRun = useCallback(() => setFirstRun('redo'), [setFirstRun]);
  const cancelFirstRun = useCallback(() => {
    if (firstRun === 'first') return;
    if (firstRun === 'release') keepAfterRelease();
    setFirstRun(null);
  }, [firstRun, setFirstRun]);
  const takeStartArrange = useCallback(
    (token: object) => {
      clearArrangePending();
      setStartArrange((cur) => (cur === token ? null : cur));
    },
    [setStartArrange],
  );
  return {
    replace,
    reset,
    keepPrevious,
    restorePrevious,
    restoreReleasePrevious,
    dismissBroken,
    startFirstRun,
    askFirstRun,
    cancelFirstRun,
    takeStartArrange,
    firstRun,
  };
}

/** 開いたときの更新前の控えの結果。残せたものは今のキーにまだあるときだけ（別のタブで消えたら null。PRD D490 の①） */
function releaseBackupNow(at: ReleaseBackup | null, now: ReleasePreviousInfo | null): ReleaseBackup | null {
  if (at === null || !at.kept) return at;
  return now !== null && now.release === at.release ? { kept: true, at: now.at, release: now.release } : null;
}

export function DemoDataProvider({ children }: { children: ReactNode }): ReactNode {
  const st = useStoreState();
  useStorageSync(st);
  // ---- 全体の「元に戻す」の履歴（PRD D329。ADR-0054）----
  const { update, undo, redo } = useHistoryActions(st);
  const {
    replace,
    reset,
    keepPrevious,
    restorePrevious,
    restoreReleasePrevious,
    dismissBroken,
    startFirstRun,
    askFirstRun,
    cancelFirstRun,
    takeStartArrange,
    firstRun,
  } = useReplaceActions(st);
  const { initial, data, saveError, previous, releasePrevious, broken, externalReloads, replacedCount } = st;
  const { previousDrops, releaseDrops, startArrange } = st;
  const releaseBackup = useMemo(
    () => releaseBackupNow(initial.releaseBackup, releasePrevious),
    [initial.releaseBackup, releasePrevious],
  );

  const value = useMemo(
    () => ({
      data,
      latest: st.latest,
      update,
      undo,
      redo,
      replace,
      reset,
      saveError,
      keepPrevious,
      restorePrevious,
      previous,
      restoreReleasePrevious,
      releasePrevious,
      broken,
      outdated: initial.outdated,
      brokenKept: initial.brokenKept,
      dismissBroken,
      needsFirstRun: firstRun !== null,
      redoingFirstRun: firstRun === 'redo',
      releaseNotice: firstRun === 'release' ? initial.releaseNotes : null,
      releaseNotesAtOpen: initial.releaseNotes,
      releaseBackup,
      freshStart: initial.firstRun,
      cancelFirstRun,
      startFirstRun,
      askFirstRun,
      externalReloads,
      replacedCount,
      previousDrops,
      releaseDrops,
      startArrange,
      takeStartArrange,
    }),
    [
      data,
      update,
      undo,
      redo,
      replace,
      reset,
      saveError,
      keepPrevious,
      restorePrevious,
      previous,
      restoreReleasePrevious,
      releasePrevious,
      broken,
      initial.brokenKept,
      dismissBroken,
      firstRun,
      startFirstRun,
      askFirstRun,
      cancelFirstRun,
      initial.outdated,
      initial.releaseNotes,
      releaseBackup,
      initial.firstRun,
      externalReloads,
      replacedCount,
      previousDrops,
      releaseDrops,
      startArrange,
      takeStartArrange,
      st.latest,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useDemoData(): DemoStore {
  const v = useContext(Ctx);
  if (!v) throw new Error('useDemoData は DemoDataProvider の中で使ってください');
  return v;
}
