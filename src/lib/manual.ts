// 取扱説明書の Web 版（ADR-0128・ADR-0130）の行き先：業種ごとの説明書（/manual/<slug>/）。scripts/build-manual.mjs の MANUALS と同じ slug
import type { Industry } from '../contracts/codes';

/** 業種 → 説明書の slug（その他は訪問介護の説明書） */
const MANUAL_SLUGS: Record<Industry, string> = {
  sitter: 'sitter',
  housekeeping: 'housekeeping',
  care: 'care',
  nursing: 'nursing',
  other: 'care',
};

/** メニューの説明書のリンクの文字 */
export const MANUAL_LINK_LABEL = '取扱説明書';

/** 業種の説明書の URL（アプリの置き場所からの相対。base は './'） */
export const manualHref = (industry: Industry): string => `./manual/${MANUAL_SLUGS[industry]}/`;
