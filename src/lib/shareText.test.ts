import { describe, expect, it, vi } from 'vitest';
import { canShareText, shareTextWith, type TextShareTarget } from './shareText';

describe('canShareText（PRD D501：端末の文字共有が使えるか）', () => {
  it('navigator が無い・share が関数でなければ false', () => {
    expect(canShareText(null)).toBe(false);
    expect(canShareText(undefined)).toBe(false);
    expect(canShareText({})).toBe(false);
  });

  it('share があり canShare が無ければ true', () => {
    expect(canShareText({ share: async () => {} })).toBe(true);
  });

  it('canShare があれば文字を渡せるかで判定し、例外が出たら false', () => {
    expect(canShareText({ share: async () => {}, canShare: () => true })).toBe(true);
    expect(canShareText({ share: async () => {}, canShare: () => false })).toBe(false);
    expect(
      canShareText({
        share: async () => {},
        canShare: () => {
          throw new Error('unsupported');
        },
      }),
    ).toBe(false);
  });
});

describe('shareTextWith（端末の共有画面へ文字を渡す）', () => {
  it('title があれば title と text、無ければ text だけを渡して shared を返す', async () => {
    const share = vi.fn(async () => {});
    const nav: TextShareTarget = { share };
    await expect(shareTextWith(nav, { title: '12/24の予定', text: '9:00 訪問' })).resolves.toBe('shared');
    expect(share).toHaveBeenCalledWith({ title: '12/24の予定', text: '9:00 訪問' });

    await expect(shareTextWith(nav, { text: '連絡文' })).resolves.toBe('shared');
    expect(share).toHaveBeenLastCalledWith({ text: '連絡文' });
  });

  it('利用者が共有画面を閉じた（AbortError）ときは cancelled', async () => {
    const abort = Object.assign(new Error('The user aborted a request.'), { name: 'AbortError' });
    const nav: TextShareTarget = {
      share: async () => {
        throw abort;
      },
    };
    await expect(shareTextWith(nav, { text: '連絡文' })).resolves.toBe('cancelled');
  });

  it('空文字・非対応端末・そのほかの失敗は failed', async () => {
    const nav: TextShareTarget = {
      share: async () => {
        throw new Error('NotAllowedError');
      },
    };
    await expect(shareTextWith({}, { text: '連絡文' })).resolves.toBe('failed');
    await expect(shareTextWith({ share: async () => {} }, { text: '' })).resolves.toBe('failed');
    await expect(shareTextWith(nav, { text: '連絡文' })).resolves.toBe('failed');
  });
});
