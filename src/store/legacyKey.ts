// 旧いキー名（visit-route-demo:…）の設定を、新しいキー名（vrdemo:…）へ引き継ぐ。
// 新しいキーが無く、旧いキーがあるときだけ、旧い値を新しいキーに書いて旧いキーを消す。localStorage を触るのは store の中だけ（AGENTS.md）

/** 引き継ぎに使う Storage の部分（removeItem が無い道具なら、消さずに残す） */
export type MigratableStore = {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem?(k: string): void;
};

/** 新しいキーが空で旧いキーがあれば、新しいキーへ写して旧いキーを消す。写したら true */
export function migrateLegacyKey(store: MigratableStore | null, legacyKey: string, newKey: string): boolean {
  if (!store) return false;
  try {
    if (store.getItem(newKey) !== null) return false;
    const old = store.getItem(legacyKey);
    if (old === null) return false;
    store.setItem(newKey, old);
    store.removeItem?.(legacyKey);
    return true;
  } catch {
    return false;
  }
}
