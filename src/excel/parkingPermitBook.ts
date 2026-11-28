// 駐車許可の申請の下ごしらえのブック（PRD D456。ADR-0119）：〈スタッフ〉（車）×管轄の警察署ごとに、京都府警の「別紙 一覧表（許可を受けようとする場所）」の
// 見本と同じ形（番号と場所）のシートを作り、先頭に申請書に写す項目と訪問の控え（〈利用者さん〉・曜日・時間帯）のシートを置く。データは書き換えない
import ExcelJS from 'exceljs';
import { type PermitPlan, permitPeriodText, weekdaysText } from '../lib/parkingPermit';
import { XLSX_MIME } from './exportBook';

/** 一覧表の場所の書き方（府警の申請書の例「京都市○○区○○町１－１付近道路」） */
export const permitPlaceText = (address: string): string => `${address}付近道路`;

/** シート名に使えない文字を除き 31 文字までにし、重なれば番号を足す */
function sheetNameOf(base: string, used: Set<string>): string {
  const clean = base.replace(/[[\]:*?/\\]/g, '');
  let name = clean.slice(0, 31);
  for (let i = 2; used.has(name); i++) name = `${clean.slice(0, 31 - String(i).length - 1)}_${i}`;
  used.add(name);
  return name;
}

/**
 * ブックを作る。from・to は期間（YYYY-MM-DD）、reason は申請の理由の文、clientTerm は〈利用者さん〉の呼び方。
 * 控えのシートには〈利用者さん〉の名前が入る（提出するのは警察署ごとの一覧表のシート）
 */
export async function parkingPermitWorkbook(
  plan: PermitPlan,
  opts: { from: string; to: string; reason: string; clientTerm: string; staffTerm: string },
): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  const used = new Set<string>();
  const memo = wb.addWorksheet(sheetNameOf('申請の控え', used));
  memo.columns = [
    { header: opts.staffTerm, width: 16 },
    { header: '管轄の警察署', width: 22 },
    { header: '番号', width: 6 },
    { header: '許可を受けようとする場所', width: 44 },
    { header: opts.clientTerm, width: 16 },
    { header: '曜日', width: 14 },
    { header: '時間帯', width: 14 },
    { header: '回数', width: 6 },
    { header: '日時期間（申請書）', width: 56 },
    { header: '理由（申請書）', width: 40 },
  ];
  memo.getRow(1).font = { bold: true };
  for (const s of plan.staff) {
    const period = permitPeriodText(opts.from, opts.to, s.from, s.to);
    for (const g of s.stations) {
      g.places.forEach((p, i) => {
        memo.addRow([
          s.staffName,
          g.known ? g.station : `${g.station}（確かめる）`,
          i + 1,
          permitPlaceText(p.address),
          p.clientName,
          weekdaysText(p.weekdays),
          `${p.from}〜${p.to}`,
          p.visits,
          period,
          opts.reason,
        ]);
      });
      addListSheet(
        wb,
        used,
        `${s.staffName}_${g.station}`,
        g.places.map((p) => permitPlaceText(p.address)),
      );
    }
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Blob([buf as ArrayBuffer], { type: XLSX_MIME });
}

/** 府警の別紙の見本と同じ形：B2「別紙」・B3「一覧表（許可を受けようとする場所）」・5行目から番号（B）と場所（C〜J を結合） */
function addListSheet(wb: ExcelJS.Workbook, used: Set<string>, name: string, places: string[]): void {
  const ws = wb.addWorksheet(sheetNameOf(name, used));
  ws.getColumn('A').width = 2;
  ws.getColumn('B').width = 6;
  for (const c of ['C', 'D', 'E', 'F', 'G', 'H', 'I', 'J']) ws.getColumn(c).width = 9;
  ws.getCell('B2').value = '別紙';
  ws.mergeCells('B3:J3');
  ws.getCell('B3').value = '一覧表（許可を受けようとする場所）';
  ws.getCell('B3').alignment = { horizontal: 'center' };
  places.forEach((p, i) => {
    const r = 5 + i;
    ws.getCell(`B${r}`).value = i + 1;
    ws.mergeCells(`C${r}:J${r}`);
    ws.getCell(`C${r}`).value = p;
    for (const c of ['B', 'C'])
      ws.getCell(`${c}${r}`).border = {
        top: { style: 'thin' },
        bottom: { style: 'thin' },
        left: { style: 'thin' },
        right: { style: 'thin' },
      };
  });
}
