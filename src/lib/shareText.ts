// 端末の標準の共有画面（Web Share API。PRD D501）で文字（予定・連絡文・要約）を渡す純粋な処理。
// LINE・LINE WORKS・メールアプリなどの送信先は、共有画面を開いた利用者が選ぶ（このアプリからは外部送信しない。ADR-0017・0114 と同じ扱い）

/** navigator のうち共有で見る最小の形（テストから差し替えられるよう DOM 型に直接依存しない） */
export type TextShareTarget = {
  share?: (data: { title?: string; text?: string }) => Promise<void>;
  canShare?: (data?: { title?: string; text?: string }) => boolean;
};

export type TextSharePayload = {
  title?: string;
  text: string;
};

export type TextShareResult = 'shared' | 'cancelled' | 'failed';

/** この端末で文字の共有画面（Web Share）を開けるか */
export function canShareText(nav: TextShareTarget | null | undefined): boolean {
  if (!nav || typeof nav.share !== 'function') return false;
  if (typeof nav.canShare !== 'function') return true;
  try {
    return nav.canShare({ text: '予定' });
  } catch {
    return false;
  }
}

/**
 * 端末の共有画面を開いて文字を渡す。利用者が共有画面を閉じたとき（AbortError）は 'cancelled' を返し、失敗の知らせを出さない
 */
export async function shareTextWith(
  nav: TextShareTarget | null | undefined,
  payload: TextSharePayload,
): Promise<TextShareResult> {
  if (!payload.text || !canShareText(nav) || typeof nav?.share !== 'function') return 'failed';
  try {
    await nav.share(payload.title ? { title: payload.title, text: payload.text } : { text: payload.text });
    return 'shared';
  } catch (e) {
    if ((e as { name?: unknown } | null)?.name === 'AbortError') return 'cancelled';
    return 'failed';
  }
}
