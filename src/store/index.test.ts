import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DATA_VERSION, type DemoData, STORAGE_KEY } from '../contracts/data';
import { LATEST_RELEASE } from '../lib/releaseNotes';
import { createDemoData } from '../seed';
import {
  BROKEN_KEY,
  backup,
  brokenText,
  canKeepPrevious,
  currentData,
  exportJson,
  FEATURES_START_ALL,
  FEATURES_START_KEY,
  flushSave,
  importJson,
  isImportError,
  keepAfterRelease,
  keepPrevious,
  load,
  loadWithStatus,
  migrate,
  OUTDATED_MESSAGE,
  PREV_INFO_KEY,
  PREV_KEY,
  previousInfo,
  QUOTA_MESSAGE,
  RESTORE_REASON,
  readPrevious,
  rememberCurrent,
  reset,
  samePreviousInfo,
  save,
  startWithAnswer,
  swapPrevious,
} from './index';
import { ARRANGE_PENDING_KEY, LAST_BOOKING_KEY, SEEN_RELEASE_KEY } from './start';

/** 環境は node なので localStorage の簡単なモック */
function mockStorage() {
  const m = new Map<string, string>();
  const ls = {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      m.set(k, v);
    },
    removeItem: (k: string) => {
      m.delete(k);
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: ls, configurable: true });
  return m;
}

let mem: Map<string, string>;
beforeEach(() => {
  mem = mockStorage();
});

const err = (x: unknown) => {
  expect(isImportError(x as DemoData)).toBe(true);
  return x as { code: string; message: string };
};

describe('書き出し・読み込み', () => {
  it('書き出して読み込むと同じデータ', async () => {
    const d = createDemoData('2026-10-12');
    const text = await exportJson(d).text();
    expect(exportJson(d).type).toBe('application/json');
    expect(importJson(text)).toEqual(d);
  });

  it('壊れた JSON は ImportError（日本語）', () => {
    const e = err(importJson('{こわれた'));
    expect(e.code).toBe('INVALID_ARGUMENT');
    expect(e.message).toMatch(/JSON/);
  });

  it('版違いは ImportError', () => {
    const d = { ...createDemoData('2026-10-12'), version: 99 };
    expect(err(migrate(d)).message).toContain('版');
  });

  it('型違いは ImportError で、場所を日本語で示す', () => {
    const d = createDemoData('2026-10-12');
    const bad = { ...d, staff: d.staff.map((s, i) => (i === 2 ? { ...s, name: 123 } : s)) };
    const e = err(migrate(bad));
    expect(e.message).toContain('staff の 3件目の name：');
    expect(err(migrate([])).message).toContain('形');
  });
});

describe('版1のデータ（ADR-0053。移行しない）', () => {
  /** 版1の形の保存データ（案・記録・確定した割当を持つ） */
  const v1 = () => ({
    ...createDemoData('2026-10-12'),
    version: 1,
    aiPlans: {},
    aiRuns: {},
    manualPlans: {},
    org: { ...createDemoData('2026-10-12').org, features: { compat: false } },
  });
  it('読み込み（JSON）は「データの形が変わった」の ImportError', () => {
    expect(err(importJson(JSON.stringify(v1()))).message).toBe(OUTDATED_MESSAGE);
  });
  it('起動のとき：退避して初期データ（今の版）で始め、outdated。機能の入り切りだけ引き継ぐ', () => {
    mem.set(STORAGE_KEY, JSON.stringify(v1()));
    const r = loadWithStatus();
    expect(r).toMatchObject({ broken: true, outdated: true });
    expect(r.data.version).toBe(DATA_VERSION);
    expect(r.data.org.features).toEqual({ compat: false });
    expect(mem.get(BROKEN_KEY)).toContain('"version":1');
  });
});

describe('load・save', () => {
  it('無ければ（印「all」があるとき）初期データを作って保存する。印が無ければ2問に答えるまで書かない（PRD D379）', () => {
    expect(loadWithStatus().firstRun).toBe(true);
    expect(mem.has(STORAGE_KEY)).toBe(false);
    mem.set(FEATURES_START_KEY, FEATURES_START_ALL);
    const d = load();
    expect(d.version).toBe(DATA_VERSION);
    expect(mem.has(STORAGE_KEY)).toBe(true);
    // 今日からの日は AI で組まない（繰り返しの担当のまま。保存した回はその日に担当できない回の担当なしだけ。PRD D322。ADR-0064）
    expect(
      d.visits.filter((v) => v.date >= d.baseDate).every((v) => v.staffId === null && v.start === null && !v.pinned),
    ).toBe(true);
  });

  it('壊れた JSON は退避して初期データを返す', () => {
    mem.set(STORAGE_KEY, '{こわれた');
    const d = load();
    expect(d.staff).toHaveLength(8);
    expect(mem.get(BROKEN_KEY)).toBe('{こわれた');
    // 入り切りは初期化（reset）と同じくすべて入（{}）。初期データの既定（エキスパート機能は切）にしない（ADR-0072）
    expect(d.org.features).toEqual({});
  });

  it('loadWithStatus は壊れた JSON のとき broken＝true（読めたとき・無いときは false）', () => {
    expect(loadWithStatus().broken).toBe(false);
    expect(loadWithStatus().broken).toBe(false);
    mem.set(STORAGE_KEY, '{こわれた');
    const r = loadWithStatus();
    expect(r.broken).toBe(true);
    expect(r.data.staff).toHaveLength(8);
  });

  it('読めないデータの退避が容量超過なら控えを捨ててもう1回。それでもだめなら brokenKept＝false、元の文字は brokenText で取れる', () => {
    mem.set(PREV_KEY, '{}');
    mem.set(PREV_INFO_KEY, '{}');
    mem.set(STORAGE_KEY, '{こわれた1');
    const ls = globalThis.localStorage as Storage;
    const orig = ls.setItem;
    // 控えがあるあいだは退避できない
    ls.setItem = (key: string, value: string) => {
      if (key === BROKEN_KEY && mem.has(PREV_KEY)) throw new DOMException('full', 'QuotaExceededError');
      orig(key, value);
    };
    const a = loadWithStatus();
    expect(a).toMatchObject({ broken: true, brokenKept: true });
    expect(mem.has(PREV_KEY)).toBe(false);
    expect(mem.get(BROKEN_KEY)).toBe('{こわれた1');
    // まったく退避できない
    mem.delete(BROKEN_KEY);
    mem.set(STORAGE_KEY, '{こわれた2');
    ls.setItem = (key: string, value: string) => {
      if (key === BROKEN_KEY) throw new DOMException('full', 'QuotaExceededError');
      orig(key, value);
    };
    const b = loadWithStatus();
    expect(b).toMatchObject({ broken: true, brokenKept: false });
    expect(mem.has(BROKEN_KEY)).toBe(false);
    expect(brokenText()).toBe('{こわれた2');
  });

  it('壊れた JSON のときは作った初期データを書き、読み直しても退避と計算を繰り返さない', () => {
    mem.set(STORAGE_KEY, '{こわれた');
    const d = load();
    // 作った初期データ（7日分の担当を含む）が書かれている
    expect(JSON.parse(mem.get(STORAGE_KEY) ?? '{}')).toEqual(JSON.parse(JSON.stringify(d)));
    // 読み直すと書いたデータを読み、退避は1回のまま（同じ値で上書きしない）
    mem.set(BROKEN_KEY, '退避は1回');
    const again = load();
    expect(mem.get(BROKEN_KEY)).toBe('退避は1回');
    expect(again.visits).toEqual(JSON.parse(JSON.stringify(d.visits)));
  });

  it('壊れた JSON を退避できなければ、元の文字を上書きしない', () => {
    mem.set(STORAGE_KEY, '{こわれた');
    const real = (globalThis.localStorage as Storage).setItem;
    (globalThis.localStorage as Storage).setItem = (k: string, v: string) => {
      if (k === BROKEN_KEY) throw new DOMException('full', 'QuotaExceededError');
      real.call(globalThis.localStorage, k, v);
    };
    const d = load();
    expect(d.staff).toHaveLength(8);
    expect(mem.get(STORAGE_KEY)).toBe('{こわれた');
  });

  it('保存したものを読み直せる（間引きは最後の値）', () => {
    vi.useFakeTimers();
    const a = createDemoData('2026-10-12');
    const b = { ...a, seed: 42 };
    const flushed = vi.fn();
    save(a, flushed);
    save(b, flushed);
    expect(vi.getTimerCount()).toBe(1);
    vi.advanceTimersByTime(300);
    vi.useRealTimers();
    expect(flushed).toHaveBeenCalledTimes(1);
    expect(flushed).toHaveBeenCalledWith(null, false, false);
    expect((JSON.parse(mem.get(STORAGE_KEY) ?? '{}') as DemoData).seed).toBe(42);
  });

  it('容量超過は文言を onError に渡す', () => {
    (globalThis.localStorage as Storage).setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    const onError = vi.fn();
    save(createDemoData('2026-10-12'), onError);
    flushSave();
    expect(onError).toHaveBeenCalledWith(expect.stringContaining('保存容量'), false, false);
  });

  it('reset は初期データで置き換える', () => {
    mem.set(STORAGE_KEY, JSON.stringify({ ...createDemoData('2026-10-12'), seed: 7 }));
    const d = reset();
    expect(d.seed).toBe(1);
    expect((JSON.parse(mem.get(STORAGE_KEY) ?? '{}') as DemoData).seed).toBe(1);
  });
});

describe('初期状態に戻す（最後の問2の答え。PRD D216）', () => {
  it('印が無ければ今までどおり（定期の初期データ）', () => {
    const d = reset();
    expect(d.org.terms?.client).toBe('利用者さん');
  });

  it('単発で始めたあとは、単発のデモデータ（呼び名・ひな形）で作り直す。入り切りは今のまま', () => {
    startWithAnswer({ start: 'own', use: 'sitter' });
    expect(mem.get(LAST_BOOKING_KEY)).toBe('sitter');
    const d = reset();
    expect(d.org.terms?.client).toBe('お客様');
    expect(d.org.features).toEqual(currentData()?.org.features);
    expect((JSON.parse(mem.get(STORAGE_KEY) ?? '{}') as DemoData).org.terms?.client).toBe('お客様');
  });

  it('家事代行・訪問看護で始めたあとは、その業種のデモで作り直す。前の版の印（単発／定期）も読む', () => {
    startWithAnswer({ start: 'demo', use: 'housekeeping' });
    expect(reset().org.industry).toBe('housekeeping');
    startWithAnswer({ start: 'demo', use: 'nursing' });
    expect(reset().org.industry).toBe('nursing');
    mem.set(LAST_BOOKING_KEY, 'oneOff');
    expect(reset().org.terms?.client).toBe('お客様');
    mem.set(LAST_BOOKING_KEY, 'regular');
    expect(reset().org.industry).toBe('care');
  });

  it('定期で始めたあとは定期。印「all」のときは今までどおり', () => {
    startWithAnswer({ start: 'demo', use: 'sitter' });
    startWithAnswer({ start: 'demo', use: 'care' });
    expect(reset().org.terms?.client).toBe('利用者さん');
    startWithAnswer({ start: 'demo', use: 'sitter' });
    mem.set(FEATURES_START_KEY, FEATURES_START_ALL);
    expect(reset().org.terms?.client).toBe('利用者さん');
  });
});

describe('デモを作った直後に組む印（PRD D409）', () => {
  /** sessionStorage の簡単なモック */
  function mockSession() {
    const m = new Map<string, string>();
    const ss = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => {
        m.set(k, v);
      },
      removeItem: (k: string) => {
        m.delete(k);
      },
    };
    Object.defineProperty(globalThis, 'sessionStorage', { value: ss, configurable: true });
    return m;
  }

  it('reset（設定・例外の画面のどちらから戻しても）は読み直しをまたぐ印を sessionStorage に書く', () => {
    const ss = mockSession();
    reset();
    expect(ss.get(ARRANGE_PENDING_KEY)).toBe('1');
  });

  it('「デモで試す」は書き、「自分のデータで始める」・印「all」は書かない', () => {
    const ss = mockSession();
    startWithAnswer({ start: 'demo', use: 'care' });
    expect(ss.get(ARRANGE_PENDING_KEY)).toBe('1');
    startWithAnswer({ start: 'own', use: 'care' });
    expect(ss.has(ARRANGE_PENDING_KEY)).toBe(false);
    mem.set(FEATURES_START_KEY, FEATURES_START_ALL);
    reset();
    expect(ss.has(ARRANGE_PENDING_KEY)).toBe(false);
  });
});

describe('控え（backup。例外の画面）', () => {
  const seedOf = (text: string | undefined) => (JSON.parse(text ?? '{}') as DemoData).seed;

  it('画面の最新のデータ（メモリ）を優先し、待っている保存も先に書く', () => {
    reset();
    vi.useFakeTimers();
    save({ ...createDemoData('2026-10-12'), seed: 9 });
    const b = backup();
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
    expect(b.source).toBe('memory');
    expect(b.saveError).toBeNull();
    expect(b.files.map((f) => f.kind)).toEqual(['current']);
    expect(seedOf(b.files[0]?.text)).toBe(9);
    expect(seedOf(mem.get(STORAGE_KEY))).toBe(9);
  });

  it('データの画面の書き出しと同じ形の JSON', async () => {
    const d = { ...createDemoData('2026-10-12'), seed: 5 };
    rememberCurrent(d);
    expect(backup().files[0]?.text).toBe(await exportJson(d).text());
  });

  it('保存に失敗していたら（容量超過）、文言を返し、メモリの最新を書き出す', () => {
    reset();
    (globalThis.localStorage as Storage).setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    save({ ...createDemoData('2026-10-12'), seed: 11 });
    const b = backup();
    expect(b.saveError).toContain('保存容量');
    expect(b.source).toBe('memory');
    expect(seedOf(b.files[0]?.text)).toBe(11);
  });

  it('保存が使えない（localStorage が無い）ときもメモリから書き出す', () => {
    rememberCurrent(null);
    Object.defineProperty(globalThis, 'localStorage', { value: undefined, configurable: true });
    save({ ...createDemoData('2026-10-12'), seed: 12 });
    const b = backup();
    expect(b.source).toBe('memory');
    expect(b.saveError).toMatch(/保存が使えません/);
    expect(b.files.map((f) => f.kind)).toEqual(['current']);
    expect(seedOf(b.files[0]?.text)).toBe(12);
  });

  it('メモリに無ければ保存してある文字をそのまま（壊れていても手を加えない）、何も無ければ空', () => {
    reset();
    rememberCurrent(null);
    mem.set(STORAGE_KEY, '{こわれた');
    const b = backup();
    expect(b.source).toBe('storage');
    expect(b.files).toEqual([{ kind: 'current', text: '{こわれた' }]);
    mem.delete(STORAGE_KEY);
    expect(backup()).toEqual({ files: [], source: null, saveError: null });
  });

  it('STORAGE_KEY が壊れて load() が退避したあとは、初期データと壊れたデータの2つを書き出す', () => {
    reset();
    mem.set(STORAGE_KEY, '{こわれた');
    const d = load();
    expect(currentData()).toBe(d);
    const b = backup();
    expect(b.files.map((f) => f.kind)).toEqual(['current', 'broken']);
    expect(seedOf(b.files[0]?.text)).toBe(d.seed);
    expect(b.files[1]?.text).toBe('{こわれた');
  });
});

describe('1世代の控え（PRD D227。ADR-0032）', () => {
  const at = Date.parse('2026-10-19T14:03:00+09:00');

  it('控えを残すと別のキーに JSON と時刻・操作の名前が入り、読み戻せる', () => {
    const d = { ...createDemoData('2026-10-12'), seed: 5 };
    const k = keepPrevious(d, '初期状態に戻す', at);
    expect(k.kept).toBe(true);
    expect(k.why).toBeNull();
    expect(previousInfo()).toEqual({ at, reason: '初期状態に戻す' });
    expect(PREV_KEY).not.toBe(STORAGE_KEY);
    expect(readPrevious()).toEqual(d);
    // 本体のデータのキーは触らない
    expect(mem.has(STORAGE_KEY)).toBe(false);
  });

  it('1世代だけ：次に残すと上書き。取り消すと前の世代に戻る', () => {
    const a = { ...createDemoData('2026-10-12'), seed: 1 };
    const b = { ...a, seed: 2 };
    keepPrevious(a, '初期状態に戻す', at);
    const k = keepPrevious(b, '控えの読み込み', at + 60000);
    expect((readPrevious() as DemoData).seed).toBe(2);
    expect(previousInfo()?.reason).toBe('控えの読み込み');
    k.cancel();
    expect((readPrevious() as DemoData).seed).toBe(1);
    expect(previousInfo()).toEqual({ at, reason: '初期状態に戻す' });
  });

  it('前の世代が無いときに取り消すと、控えは無くなる', () => {
    const k = keepPrevious(createDemoData('2026-10-12'), '初期状態に戻す', at);
    k.cancel();
    expect(previousInfo()).toBeNull();
    expect(readPrevious()).toBeNull();
  });

  it('容量超過なら控えを残さず（前の世代を書き戻せなければ消える）、理由「控えを残せません：容量不足」を返す（操作は止めない）', () => {
    const d = createDemoData('2026-10-12');
    keepPrevious(d, '初期状態に戻す', at);
    const ls = globalThis.localStorage as Storage;
    const orig = ls.setItem;
    ls.setItem = (key: string, value: string) => {
      if (key === PREV_KEY) throw new DOMException('full', 'QuotaExceededError');
      orig(key, value);
    };
    const k = keepPrevious({ ...d, seed: 3 }, 'Excel 全体の読み込み', at);
    expect(k.kept).toBe(false);
    expect(k.why).toBe('控えを残せません：容量不足');
    expect(previousInfo()).toBeNull();
    // 取り消すと前の世代に戻す
    ls.setItem = orig;
    k.cancel();
    expect(previousInfo()?.reason).toBe('初期状態に戻す');
  });

  it('前の世代が場所を取っているときは、消して1回だけ試し直す', () => {
    const d = createDemoData('2026-10-12');
    keepPrevious(d, '初期状態に戻す', at);
    const ls = globalThis.localStorage as Storage;
    const orig = ls.setItem;
    // 控えが1つあるあいだは書けない（容量）
    ls.setItem = (key: string, value: string) => {
      if (key === PREV_KEY && mem.has(PREV_KEY)) throw new DOMException('full', 'QuotaExceededError');
      orig(key, value);
    };
    const k = keepPrevious({ ...d, seed: 4 }, '控えの読み込み', at);
    expect(k.kept).toBe(true);
    expect((readPrevious() as DemoData).seed).toBe(4);
  });

  it('時刻・操作の名前が読めなければ控えは無いとみなす', () => {
    mem.set(PREV_KEY, '{}');
    mem.set(PREV_INFO_KEY, 'こわれた');
    expect(previousInfo()).toBeNull();
    mem.set(PREV_INFO_KEY, JSON.stringify({ at: 'x', reason: 1 }));
    expect(previousInfo()).toBeNull();
    mem.delete(PREV_KEY);
    mem.set(PREV_INFO_KEY, JSON.stringify({ at, reason: '初期状態に戻す' }));
    expect(previousInfo()).toBeNull();
  });

  it('本体の保存が容量超過なら、控えを捨ててもう1回書く（いまのデータが先）', () => {
    const d = createDemoData('2026-10-12');
    keepPrevious(d, '初期状態に戻す', at);
    const ls = globalThis.localStorage as Storage;
    const orig = ls.setItem;
    ls.setItem = (key: string, value: string) => {
      if (key === STORAGE_KEY && mem.has(PREV_KEY)) throw new DOMException('full', 'QuotaExceededError');
      orig(key, value);
    };
    const onError = vi.fn();
    save({ ...d, seed: 8 }, onError);
    flushSave();
    // 控えを捨てたことを返す（画面が知らせる）
    expect(onError).toHaveBeenCalledWith(null, true, false);
    expect(previousInfo()).toBeNull();
    expect((JSON.parse(mem.get(STORAGE_KEY) ?? '{}') as DemoData).seed).toBe(8);
  });

  it('直前の状態に戻す：いまのデータを控えに残し、控えのデータを返す（もう一度戻せる）', () => {
    const a = { ...createDemoData('2026-10-12'), seed: 1 };
    keepPrevious(a, '初期状態に戻す', at);
    const now = { ...a, seed: 2 };
    const r = swapPrevious(now, at + 1000);
    expect('data' in r && r.data.seed).toBe(1);
    expect((readPrevious() as DemoData).seed).toBe(2);
    expect(previousInfo()).toEqual({ at: at + 1000, reason: RESTORE_REASON });
  });

  it('直前の状態に戻す：いまのデータを控えに残せなければ戻さず、控えも元のまま', () => {
    const a = { ...createDemoData('2026-10-12'), seed: 1 };
    keepPrevious(a, '初期状態に戻す', at);
    const ls = globalThis.localStorage as Storage;
    const orig = ls.setItem;
    // 新しい控え（いまのデータ）は容量不足で書けない
    ls.setItem = (key: string, value: string) => {
      if (key === PREV_KEY && (JSON.parse(value) as DemoData).seed === 2) {
        throw new DOMException('full', 'QuotaExceededError');
      }
      orig(key, value);
    };
    const r = swapPrevious({ ...a, seed: 2 }, at + 1000);
    expect(r).toEqual({ error: 'いまのデータを控えに残せないため戻せません：容量不足' });
    expect((readPrevious() as DemoData).seed).toBe(1);
    expect(previousInfo()).toEqual({ at, reason: '初期状態に戻す' });
  });

  it('直前の状態に戻す：控えが無ければ文言', () => {
    expect(swapPrevious(createDemoData('2026-10-12'))).toEqual({
      error: '戻せる控えがありません（別のタブで使ったか、容量のために消えました）',
    });
  });

  it('控えを残せそうかの見込み：保存が容量超過のあとは「容量不足」', () => {
    // 直前の保存が成功していれば残せる見込み（前のテストの保存の結果を消す）
    reset();
    expect(canKeepPrevious()).toEqual({ kept: true, why: null });
    const ls = globalThis.localStorage as Storage;
    ls.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    save(createDemoData('2026-10-12'));
    flushSave();
    expect(canKeepPrevious()).toEqual({ kept: false, why: '控えを残せません：容量不足' });
  });

  it('控えの時刻と操作の名前が同じか', () => {
    expect(samePreviousInfo(null, null)).toBe(true);
    expect(samePreviousInfo({ at, reason: 'a' }, { at, reason: 'a' })).toBe(true);
    expect(samePreviousInfo({ at, reason: 'a' }, { at, reason: 'b' })).toBe(false);
    expect(samePreviousInfo({ at, reason: 'a' }, null)).toBe(false);
  });

  it('容量超過の文は、画面にある片づけの操作を指す', () => {
    expect(QUOTA_MESSAGE).toContain('古い訪問を片づける');
    expect(QUOTA_MESSAGE).not.toContain('古い日の予定を消して');
  });
});

describe('デモの更新の知らせ（PRD D437。ADR-0102）', () => {
  const saved = () => mem.set(STORAGE_KEY, JSON.stringify(createDemoData('2026-10-12')));
  it('保存データがあり、見た更新の印が無い・古いなら知らせる（データはそのまま読む）', () => {
    saved();
    const r = loadWithStatus();
    expect(r.releaseNotes.map((n) => n.id)).toEqual([LATEST_RELEASE]);
    expect(r.firstRun).toBe(false);
    expect(r.data.baseDate).toBe('2026-10-12');
    mem.set(SEEN_RELEASE_KEY, '2000-01-01');
    expect(loadWithStatus().releaseNotes[0]?.id).toBe(LATEST_RELEASE);
  });
  it('今の版を見ていれば知らせない', () => {
    saved();
    mem.set(SEEN_RELEASE_KEY, LATEST_RELEASE);
    expect(loadWithStatus().releaseNotes).toEqual([]);
  });
  it('「今のデータを使い続ける」・2問の答え・印「all」・壊れたデータで、今の版を見たことにする', () => {
    saved();
    keepAfterRelease();
    expect(mem.get(SEEN_RELEASE_KEY)).toBe(LATEST_RELEASE);
    mem.delete(SEEN_RELEASE_KEY);
    startWithAnswer({ start: 'demo', use: 'care' });
    expect(mem.get(SEEN_RELEASE_KEY)).toBe(LATEST_RELEASE);
    mem.delete(SEEN_RELEASE_KEY);
    mem.set(FEATURES_START_KEY, FEATURES_START_ALL);
    expect(loadWithStatus().releaseNotes).toEqual([]);
    expect(mem.get(SEEN_RELEASE_KEY)).toBe(LATEST_RELEASE);
    mem.delete(FEATURES_START_KEY);
    mem.delete(SEEN_RELEASE_KEY);
    mem.set(STORAGE_KEY, '{こわれた');
    expect(loadWithStatus().releaseNotes).toEqual([]);
    expect(mem.get(SEEN_RELEASE_KEY)).toBe(LATEST_RELEASE);
  });
  it('初めて開いた（保存データが無い）ときは2問だけ（知らせない・答えるまで印を書かない）', () => {
    const r = loadWithStatus();
    expect(r.firstRun).toBe(true);
    expect(r.releaseNotes).toEqual([]);
    expect(mem.has(SEEN_RELEASE_KEY)).toBe(false);
  });
});
