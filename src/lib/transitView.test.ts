import { describe, expect, it } from 'vitest';
import type { TransitTable } from '../contracts/documents';
import { createDemoData } from '../seed';
import { encodeMarks } from '../transit/marks';
import {
  APP_CONTACT_EMAIL,
  KYOTO_SUBWAY_CREDIT,
  odptNoticeLines,
  PREFECTURES,
  transitFeedText,
  transitProgressText,
  transitSourcesOf,
  transitStatusText,
  transitUnreachableCount,
} from './transitView';

const feed = { orgId: 'toyookacity', feedId: 'kobus', orgName: '豊岡市', feedName: 'コバス', license: 'CC BY 2.1 JP' };
const table: TransitTable = {
  at: 0,
  date: '2026-11-18',
  from: '09:00',
  to: '17:00',
  feeds: [feed],
  points: [
    { lat: 35.5439, lng: 134.8202 },
    { lat: 35.5466, lng: 134.8143 },
  ],
  near: [[1], [0]],
  seconds: [[600], [600]],
};

describe('transitView（PRD D451）', () => {
  it('都道府県は47で、兵庫は28', () => {
    expect(PREFECTURES).toHaveLength(47);
    expect(PREFECTURES.find((p) => p.code === 28)?.name).toBe('兵庫県');
  });
  it('作っていないときは直線距離からの見積もりと出す', () => {
    expect(transitStatusText(undefined, [], () => '')).toContain('作っていません');
  });
  it('作ったときは地点数・時刻表の数・代表日・時間帯を出し、表に無い地点を数える', () => {
    const text = transitStatusText(table, [...table.points, { lat: 35.6, lng: 134.8 }], () => '11/15 10:00');
    expect(text).toContain('2地点・時刻表1件で作りました（11/15 10:00）');
    expect(text).toContain('11月18日（水）の 09:00〜17:00');
    expect(text).toContain('表に無い地点が1あります');
  });
  it('公共交通で行けない組を数えて出す（印の無い古い表は出さない）', () => {
    const marked = {
      ...table,
      near: [[], []],
      seconds: [[], []],
      unreachable: [encodeMarks([1], 2), encodeMarks([0], 2)],
    };
    expect(transitUnreachableCount(marked)).toBe(2);
    expect(transitUnreachableCount(table)).toBe(0);
    expect(transitStatusText(marked, marked.points, () => '')).toContain('公共交通で行けない組が2あります');
    expect(transitStatusText(table, table.points, () => '')).not.toContain('公共交通で行けない');
  });
  it('進み具合の文', () => {
    expect(transitProgressText({ phase: 'list', done: 0, total: 1 })).toBe('時刻表の一覧を取っています');
    expect(transitProgressText({ phase: 'feeds', done: 3, total: 36 })).toBe('時刻表を取っています（3/36）');
    expect(transitProgressText({ phase: 'compute', done: 0, total: 1 })).toBe('移動時間を計算しています');
  });
  it('出典の1行', () => {
    expect(transitFeedText(feed)).toBe('豊岡市・コバス（CC BY 2.1 JP）');
  });
});

describe('取り寄せ先と利用者への通知（PRD D455。ADR-0118）', () => {
  const feed = (source?: 'gtfsData' | 'odpt' | 'kyotoCity') => ({
    orgId: 'o',
    feedId: source ?? 'none',
    orgName: '事業者',
    feedName: '路線',
    license: 'x',
    ...(source ? { source } : {}),
  });
  it('フィードの source が無ければ GTFSデータリポジトリ。重なりなしで決まった順', () => {
    expect(transitSourcesOf({ feeds: [feed()] })).toEqual(['gtfsData']);
    expect(transitSourcesOf({ feeds: [feed('odpt'), feed(), feed('odpt')] })).toEqual(['gtfsData', 'odpt']);
    expect(transitSourcesOf({ feeds: [feed('kyotoCity'), feed('odpt')] })).toEqual(['odpt', 'kyotoCity']);
    expect(transitSourcesOf({ feeds: [] })).toEqual([]);
  });
  it('通知の文：出典・保証しない・事業者へ問い合わせない。問い合わせ先は決めてあれば足す', () => {
    const lines = odptNoticeLines('');
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('公共交通オープンデータセンター');
    expect(lines[1]).toContain('保証されません');
    expect(lines[2]).toContain('直接問い合わせないでください');
    expect(odptNoticeLines('info@example.com').at(-1)).toBe('本アプリへのお問い合わせ：info@example.com');
  });
  it('地下鉄の時刻表の出典は、ライセンスと加工したことを書く（CC BY 4.0）', () => {
    expect(KYOTO_SUBWAY_CREDIT).toMatch(/京都市、CC BY 4\.0）を加工.+国土数値情報.+を加工/);
  });
  it('初期データの表が公共交通オープンデータセンターのデータを使うなら、問い合わせ先のメールを決めてある（利用者への通知に要る）', () => {
    const t = createDemoData('2026-11-16').transit;
    if (t && transitSourcesOf(t).includes('odpt')) expect(APP_CONTACT_EMAIL).not.toBe('');
  });
});
