import { useEffect } from 'react';
import { createInertLock } from '../lib/inertLock';
import { createScrollLock } from '../lib/scrollLock';

/**
 * 画面全体で1つのロック（html の overflow だけ）。body も hidden にすると body が巻く枠になり、
 * 下へ巻いてから開いたときに sticky の左のメニュー・上の帯がずれる
 */
const shared = createScrollLock(() => (typeof document === 'undefined' ? [] : [document.documentElement.style]));

/**
 * 開いているあいだ裏の画面を巻かない（右の欄 SidePanel・スマホのメニューの引き出し。PRD D133）。
 * 重なって開いても、最後の1つが閉じるまで戻さない
 */
export function useBodyScrollLock(active = true): void {
  useEffect(() => {
    if (!active) return;
    return shared.lock();
  }, [active]);
}

/**
 * 画面全体で1つの inert のロック（要素ごとに数える。スマホのメニューの引き出しと確認ダイアログが重なっても、
 * 閉じる順にかかわらず最後の1つが閉じるまで戻さない。ADR-0026）
 */
export const inertLock = createInertLock();
