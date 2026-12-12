// 予定の CSV のテンプレート（列名の行と記入例の3行。ADR-0090。PRD D498）をダウンロードする。予約の CSV の欄と「予約を追加」の引き出しで共通。
// 誤りの文は、ほかの操作（読み込み・書き出し）の前に clearError で消す（古い誤りであとの誤りを隠さない）
import { jstDate } from '../domain/time';
import { visitCsvTemplate } from '../excel/visitCsv';
import { PLAN_CSV_TEMPLATE_NAME } from '../lib/planCsv';
import { useSaveFile } from './useSaveFile';

export function useVisitCsvTemplate() {
  const { save, error, setError } = useSaveFile();
  return {
    template: () =>
      save(
        () => visitCsvTemplate(jstDate(Date.now())),
        PLAN_CSV_TEMPLATE_NAME,
        '予定の CSV のテンプレートをダウンロードしました',
      ),
    error,
    clearError: () => setError(null),
  };
}
