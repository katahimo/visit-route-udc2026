import { describe, expect, it } from 'vitest';
import { INDUSTRIES } from '../contracts/codes';
import { manualHref } from './manual';

describe('manualHref（ADR-0130）', () => {
  it('業種ごとの説明書へ。その他は訪問介護の説明書', () => {
    expect(manualHref('sitter')).toBe('./manual/sitter/');
    expect(manualHref('housekeeping')).toBe('./manual/housekeeping/');
    expect(manualHref('care')).toBe('./manual/care/');
    expect(manualHref('nursing')).toBe('./manual/nursing/');
    expect(manualHref('other')).toBe('./manual/care/');
    for (const i of INDUSTRIES) expect(manualHref(i)).toMatch(/^\.\/manual\/[a-z]+\/$/);
  });
});
