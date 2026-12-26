// 公共交通で行けない（PRD D452。ADR-0116）の担当なしの理由の型・案内・直す画面
import { describe, expect, it } from 'vitest';
import { TRANSIT_WALK_MAX_MIN, type TransitTable } from '../contracts/documents';
import { compile, NO_TRANSIT_LABEL, NO_TRANSIT_RULE_ID } from '../matching';
import { client, DATE, makeData, staff, visit } from '../matching/fixtures.testkit';
import { encodeMarks } from '../transit/marks';
import { hardLinks } from './hardLinks';
import { travelReasonOf } from './travelReasons';
import { UNASSIGNED_LABELS, unassignedReasonOf } from './unassignedReason';

const HOME = { lat: 34.69, lng: 135.19 };
const A = { lat: 34.7, lng: 135.2 };
const terms = { client: '利用者さん', staff: 'ヘルパー' };
/** 自宅と A の組はどちら向きも公共交通で行けない */
const table: TransitTable = {
  at: 0,
  date: '2026-11-18',
  from: '09:00',
  to: '17:00',
  feeds: [],
  points: [HOME, A],
  near: [[], []],
  seconds: [[], []],
  unreachable: [encodeMarks([1], 2), encodeMarks([0], 2)],
};

describe('公共交通で行けない理由', () => {
  it('担当なしの理由の型は noTransit。案内は移動手段の「公共交通で行けないときの手段」、直すのはその人の画面', () => {
    const d = makeData({
      staff: [staff('s1', HOME.lat, HOME.lng, { travelMode: 'TRANSIT' })],
      clients: [client('a', A.lat, A.lng)],
      visits: [visit('v1', 'a', '10:00', '10:00')],
      transit: table,
    });
    const r = unassignedReasonOf(compile(d, DATE), {}, 'v1', terms)!;
    expect(r.kind).toBe('noTransit');
    expect(r.label).toBe(UNASSIGNED_LABELS.noTransit);
    expect(r.label).toBe('公共交通で行けない');
    expect(r.guide).toContain(`歩くと${TRANSIT_WALK_MAX_MIN}分を超えます`);
    expect(r.guide).toContain('「公共交通で行けないときの手段」を自転車か車（運転できる）にすると');
    expect(r.links).toEqual([{ to: '/staff/s1', label: 'ヘルパーの移動手段を直す' }]);
    // 自転車にすれば組める（理由が出ない）
    d.staff[0]!.transitFallback = 'BICYCLE';
    expect(unassignedReasonOf(compile(d, DATE), {}, 'v1', terms)?.kind).toBe('placeable');
  });

  it('理由の見分け：ruleId か文の言葉。直す所は〈スタッフ〉', () => {
    expect(travelReasonOf({ ruleId: NO_TRANSIT_RULE_ID, label: '' }, terms)).toMatchObject({
      key: NO_TRANSIT_RULE_ID,
      at: 'staff',
    });
    expect(travelReasonOf({ label: `s1：${NO_TRANSIT_LABEL}` }, terms)?.key).toBe(NO_TRANSIT_RULE_ID);
    expect(travelReasonOf({ label: '移動が間に合わない（片道 約90分）' }, terms)?.at).toBe('client');
  });

  it('手で入れた担当の必須の違反（公共交通で行けない）は〈スタッフ〉の画面へ', () => {
    const links = hardLinks({ kind: 'notAllowed', label: NO_TRANSIT_LABEL, staffId: 's1' }, 'c1', terms);
    expect(links).toEqual([{ to: '/staff/s1', label: 'ヘルパーの画面' }]);
  });
});
