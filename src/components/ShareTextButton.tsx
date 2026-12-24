// 端末の標準の共有画面（Web Share。PRD D501）を開き、LINE・メールなど利用者が選んだアプリへ文字を渡すボタン。
// 共有に対応していない環境では描画しない。主ボタンにはしない（アプリからは外部送信しない）
import { Share2 } from 'lucide-react';
import { type ReactNode, useCallback } from 'react';
import { copyText } from '../lib/clipboard';
import { canShareText, shareTextWith, type TextShareTarget } from '../lib/shareText';
import { useToast } from './Toast';
import { WithIcon } from './ui';

const browserNav = (): TextShareTarget | undefined =>
  typeof navigator === 'undefined' ? undefined : (navigator as unknown as TextShareTarget);

/** この端末で文字の共有画面（Web Share）が使えるか */
export function useCanShareText(): boolean {
  return canShareText(browserNav());
}

/** 文字を端末の共有画面へ渡すフック（失敗したらクリップボードへコピーして知らせる） */
export function useShareText() {
  const toast = useToast();
  const shareable = useCanShareText();
  const share = useCallback(
    async (payload: { title?: string; text: string }) => {
      const res = await shareTextWith(browserNav(), payload);
      if (res === 'failed') {
        const copied = await copyText(payload.text);
        toast(copied ? '共有画面を開けなかったため、文をコピーしました' : '共有できませんでした');
      }
      return res;
    },
    [toast],
  );
  return { shareable, share };
}

/** 端末の共有画面を開くボタン（共有できる端末でのみ表示） */
export function ShareTextButton({
  text,
  title,
  label = '共有',
  srLabel,
  testId,
  small = false,
  disabled = false,
  onShared,
}: {
  text: string;
  title?: string;
  label?: ReactNode;
  srLabel?: string;
  testId?: string;
  small?: boolean;
  disabled?: boolean;
  onShared?: () => void;
}) {
  const { shareable, share } = useShareText();
  if (!shareable || !text) return null;
  const run = async () => {
    const res = await share({ title, text });
    if (res === 'shared') onShared?.();
  };
  return (
    <button
      type="button"
      className={small ? 'btn btn-small' : 'btn'}
      disabled={disabled}
      onClick={() => void run()}
      aria-label={srLabel}
      title="端末の共有画面を開きます（LINE・メールなど送信先は端末で選びます。このアプリからは送りません）"
      data-testid={testId}
    >
      <WithIcon icon={Share2} size={small ? 14 : 16}>
        {label}
      </WithIcon>
    </button>
  );
}
