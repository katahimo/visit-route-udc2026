// 予定を送る欄を開くボタン（PRD D502）：日・週の予定の上のナビの行に、「その他 ▾」を開かずに押せるよう直に出す。主ボタンにはしない
import { Send } from 'lucide-react';
import { WithIcon } from './ui';

export function SendButton({ onClick, testId }: { onClick: () => void; testId: string }) {
  return (
    <button
      type="button"
      className="btn btn-small"
      onClick={onClick}
      title="予定を送る相手を選びます（LINE・メールなど）"
      data-testid={testId}
    >
      <WithIcon icon={Send} size={16}>
        送る
      </WithIcon>
    </button>
  );
}
