import { describe, expect, it } from 'vitest';
import { demoDataSchema } from '../contracts/data';
import { createInitialData } from '../seed/plans';
import { isOn, matchTemplate } from './features';
import {
  bookingOfUse,
  createFirstRunData,
  FIRST_RUN_DEFAULT_USE,
  FIRST_RUN_ENTRY,
  FIRST_RUN_START_CHOICES,
  FIRST_RUN_USE_CHOICES,
  FIRST_RUN_USES,
  type FirstRunAnswer,
  firstRunBackAction,
  firstRunGuard,
  firstRunLanding,
  firstRunSetup,
  isFirstRunEntry,
  restartConfirmBody,
} from './firstRun';
import { START_GUIDE_PATH } from './startGuide';

const TODAY = '2026-10-30';
const answers: FirstRunAnswer[] = FIRST_RUN_USES.flatMap((use) => [
  { start: 'demo' as const, use },
  { start: 'own' as const, use },
]);

describe('firstRunSetup（PRD D379：業種 → 呼び名・ひな形・最初の画面。ADR-0130）', () => {
  it('ベビーシッター＝お客様／シッター・ひな形「単発の予約」・週の予定', () => {
    const s = firstRunSetup('sitter');
    expect(s.terms).toEqual({ client: 'お客様', staff: 'シッター' });
    expect(matchTemplate(s.features)).toBe('oneOff');
    expect(isOn(s.features, 'patterns')).toBe(false);
    expect(s.firstPath).toBe('/week');
    expect(bookingOfUse('sitter')).toBe('oneOff');
  });

  it('家事代行＝お客様／スタッフ・ひな形「基本」・月の予定', () => {
    const s = firstRunSetup('housekeeping');
    expect(s.terms).toEqual({ client: 'お客様', staff: 'スタッフ' });
    expect(matchTemplate(s.features)).toBe('basic');
    expect(s.firstPath).toBe('/month');
  });

  it('訪問介護＝定期＋勤務・契約、訪問看護＝定期＋月の予定・現場共有。どちらも利用者さん／スタッフ・月の予定', () => {
    for (const [u, t] of [
      ['care', 'laborContract'],
      ['nursing', 'monthlyField'],
    ] as const) {
      const s = firstRunSetup(u);
      expect(s.terms).toEqual({ client: '利用者さん', staff: 'スタッフ' });
      expect(matchTemplate(s.features)).toBe(t);
      expect(s.industry).toBe(u);
      expect(s.firstPath).toBe('/month');
      expect(bookingOfUse(u)).toBe('regular');
    }
  });

  it('どの業種もエキスパート機能は切', () => {
    for (const c of FIRST_RUN_USE_CHOICES) expect(isOn(firstRunSetup(c.value).features, 'expert')).toBe(false);
  });

  it('問1は2つ、問2は業種の4つ（初期の選択は訪問介護、各選択肢にひな形と業種ごとの特徴を添える）', () => {
    expect(FIRST_RUN_START_CHOICES.map((c) => c.value)).toEqual(['demo', 'own']);
    expect(FIRST_RUN_START_CHOICES[0].description).toContain('京都市営バス・地下鉄の時刻表');
    expect(FIRST_RUN_START_CHOICES[1].description).toContain('Google カレンダー');
    expect(FIRST_RUN_USE_CHOICES.map((c) => c.label)).toEqual(['ベビーシッター', '家事代行', '訪問介護', '訪問看護']);
    expect(FIRST_RUN_USE_CHOICES.find((c) => c.value === 'sitter')?.description).toContain('Google カレンダー');
    expect(FIRST_RUN_USE_CHOICES.find((c) => c.value === 'care')?.badge).toBe('京都の市バス・地下鉄デモ');
    expect(FIRST_RUN_DEFAULT_USE).toBe('care');
  });
});

describe('createFirstRunData（答え → データ）', () => {
  it('どの答えでも契約を通り、業種・入り切りが答えどおり。自分のデータの呼び名は答えどおり', () => {
    for (const a of answers) {
      const d = createFirstRunData(a, TODAY);
      expect(() => demoDataSchema.parse(d)).not.toThrow();
      const s = firstRunSetup(a.use);
      expect(d.org.industry).toBe(a.use);
      if (a.start === 'own') expect(d.org.terms).toEqual(s.terms);
      expect(d.org.features).toEqual(s.features);
      expect(d.baseDate).toBe(TODAY);
    }
  });

  it('デモ・単発：架空の単発の予約（今日から2週間分。繰り返しなし）', () => {
    const d = createFirstRunData({ start: 'demo', use: 'sitter' }, TODAY);
    expect(d.patterns).toEqual([]);
    expect(d.visits.length).toBeGreaterThan(14);
    expect(d.visits.every((v) => v.date >= TODAY && v.pattern === null)).toBe(true);
  });

  it('デモ・訪問介護：今の初期データ（入り切りは定期＋勤務・契約のひな形）', () => {
    const d = createFirstRunData({ start: 'demo', use: 'care' }, TODAY);
    expect(d).toEqual(createInitialData(TODAY, firstRunSetup('care').features));
    expect(d.clients).toHaveLength(25);
  });

  it('デモ・家事代行：初期データと同じ人・繰り返しで、事業所名・お客様の呼び名・種類（掃除・買い物／料理。資格は要らない）を替える', () => {
    const d = createFirstRunData({ start: 'demo', use: 'housekeeping' }, TODAY);
    const base = createInitialData(TODAY, firstRunSetup('housekeeping').features);
    expect(d.patterns).toEqual(base.patterns);
    expect(d.org.name).toMatch(/家事/);
    expect(d.org.terms).toEqual({ client: 'お客様', staff: 'スタッフ' });
    expect(d.visitTypes.map((t) => t.name)).toEqual(['掃除・買い物', '料理（作り置き）']);
    expect(d.visitTypes.every((t) => t.requirements.length === 0)).toBe(true);
  });

  it('デモ・訪問看護：初期データの種類の「介護」を「看護・介護」と呼ぶ', () => {
    const d = createFirstRunData({ start: 'demo', use: 'nursing' }, TODAY);
    expect(d.org.name).toMatch(/看護/);
    expect(d.visitTypes.map((t) => t.name)).toEqual(['看護・介護', 'リハビリ']);
  });

  it('自分のデータ：人・訪問・繰り返しの無い空のデータ（訪問の種類は入っている）', () => {
    for (const use of FIRST_RUN_USES) {
      const d = createFirstRunData({ start: 'own', use }, TODAY);
      expect([d.clients, d.staff, d.visits, d.patterns, d.snapshots].map((x) => Object.keys(x).length)).toEqual([
        0, 0, 0, 0, 0,
      ]);
      expect(d.visitTypes.length).toBeGreaterThan(0);
    }
  });

  it('同じ答え・同じ日なら同じデータ', () => {
    for (const a of answers) expect(createFirstRunData(a, TODAY)).toEqual(createFirstRunData(a, TODAY));
  });
});

describe('firstRunLanding（最初に開く画面）', () => {
  it('デモ＝単発は週・定期は月。自分のデータ＝登録の案内', () => {
    expect(firstRunLanding({ start: 'demo', use: 'sitter' })).toBe('/week');
    expect(firstRunLanding({ start: 'demo', use: 'care' })).toBe('/month');
    expect(firstRunLanding({ start: 'own', use: 'sitter' })).toBe(START_GUIDE_PATH);
    expect(firstRunLanding({ start: 'own', use: 'care' })).toBe(START_GUIDE_PATH);
  });
});

describe('isFirstRunEntry（最初の設定を出していた履歴の項目か）', () => {
  it('FIRST_RUN_ENTRY の印だけを真にする', () => {
    expect(isFirstRunEntry(FIRST_RUN_ENTRY)).toBe(true);
    expect(isFirstRunEntry(null)).toBe(false);
    expect(isFirstRunEntry(undefined)).toBe(false);
    expect(isFirstRunEntry({ firstRun: 'true' })).toBe(false);
    expect(isFirstRunEntry({ other: 1 })).toBe(false);
  });
});

describe('firstRunBackAction（戻る・進むで最初の設定を出す・閉じる）', () => {
  const at = (o: Partial<Parameters<typeof firstRunBackAction>[0]>) =>
    firstRunBackAction({ pop: true, marked: false, needsFirstRun: false, redoing: false, ...o });
  it('印の無い項目へ移り、2問を出していなければ何もしない（ふだんの戻る・進む）', () => {
    expect(at({})).toBeNull();
  });
  it('印の項目へ戻り、2問を出していなければ出す', () => {
    expect(at({ marked: true })).toBe('ask');
  });
  it('2問を出しているあいだに印の項目へ来ても何もしない', () => {
    expect(at({ marked: true, needsFirstRun: true, redoing: true })).toBeNull();
    expect(at({ marked: true, needsFirstRun: true })).toBeNull();
  });
  it('やり直しの2問のあいだに印の無い項目へ移ったら閉じる', () => {
    expect(at({ needsFirstRun: true, redoing: true })).toBe('cancel');
  });
  it('初めて開いたとき・更新の知らせの2問は閉じない', () => {
    expect(at({ needsFirstRun: true })).toBeNull();
  });
  it('履歴での移動（pop）でなければ何もしない', () => {
    expect(at({ pop: false, marked: true })).toBeNull();
    expect(at({ pop: false, needsFirstRun: true, redoing: true })).toBeNull();
  });
});

describe('restartConfirmBody（最初の設定をやり直す）', () => {
  it('「元に戻す」で戻せないことと、先に控えを書き出す案内と、控えの文を含む', () => {
    const body = restartConfirmBody('控えの文。');
    expect(body).toContain('「元に戻す」でも戻せません');
    expect(body).toContain('書き出して');
    expect(body.endsWith('控えの文。')).toBe(true);
  });
});

describe('firstRunGuard（作り直す前の控え。PRD D448）', () => {
  it('初めて開いたとき（データが無い）は控えを求めず、押せる', () => {
    expect(firstRunGuard({ hasData: false, keep: false, backedUp: false })).toEqual({
      needsBackup: false,
      canSubmit: true,
    });
  });
  it('今のデータを使い続けるときは控えを求めず、押せる', () => {
    expect(firstRunGuard({ hasData: true, keep: true, backedUp: false })).toEqual({
      needsBackup: false,
      canSubmit: true,
    });
  });
  it('今のデータがあって作り直すときは、控えを書き出すまで押せない', () => {
    expect(firstRunGuard({ hasData: true, keep: false, backedUp: false })).toEqual({
      needsBackup: true,
      canSubmit: false,
    });
    expect(firstRunGuard({ hasData: true, keep: false, backedUp: true })).toEqual({
      needsBackup: true,
      canSubmit: true,
    });
  });
});
