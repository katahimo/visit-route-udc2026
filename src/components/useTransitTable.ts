// 公共交通の所要の表（PRD D451。ADR-0115）を作る・消す。通信は lib/transitTable の fetchTransitTable の1か所で、押したときだけ呼ぶ。
// 送るのは都道府県の番号とフィードの ID だけで、地点の緯度・経度は送らない（計算は端末の中）
import { useEffect, useRef, useState } from 'react';
import { roadPointsOf } from '../lib/roadTable';
import { fetchTransitTable, PREF_HYOGO, TRANSIT_FAIL_TEXT, type TransitProgress } from '../lib/transitTable';
import { useDemoData } from '../store';

export function useTransitTable() {
  const { data, update } = useDemoData();
  /** 作っている途中の進み（null＝作っていない） */
  const [progress, setProgress] = useState<TransitProgress | null>(null);
  /** 時刻表を探す都道府県（画面の状態。保存しない） */
  const [pref, setPref] = useState(PREF_HYOGO);
  const ctrl = useRef<AbortController | null>(null);
  // 画面を離れたら止める
  useEffect(() => () => ctrl.current?.abort(), []);

  /** 今の地点で表を作り直す。うまくいけば表を置き換え、だめなら失敗の文を返す（表はそのまま） */
  const fetchNow = async (): Promise<
    { ok: true; points: number; feeds: number; skipped: number } | { ok: false; message: string }
  > => {
    const c = new AbortController();
    ctrl.current = c;
    setProgress({ phase: 'list', done: 0, total: 1 });
    try {
      const r = await fetchTransitTable(roadPointsOf(data), {
        pref,
        signal: c.signal,
        onProgress: setProgress,
        detourFactor: data.org.lineTravel.detourFactor,
      });
      if (!r.ok) return { ok: false, message: TRANSIT_FAIL_TEXT[r.reason] };
      update((d) => ({ ...d, transit: r.table }), '公共交通の時刻表から移動時間を作る');
      return { ok: true, points: r.table.points.length, feeds: r.table.feeds.length, skipped: r.skipped };
    } finally {
      ctrl.current = null;
      setProgress(null);
    }
  };

  /** 表を消す（公共交通の移動は直線距離からの見積もりに戻る） */
  const clear = () =>
    update((d) => {
      const { transit: _transit, ...rest } = d;
      return rest;
    }, '公共交通の移動時間を消す');

  /** 作っている途中で止める（表はそのまま。途中までの分は保存しない） */
  const stop = () => ctrl.current?.abort();

  return { table: data.transit, points: roadPointsOf(data), progress, pref, setPref, fetchNow, clear, stop };
}
