import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import type { PermitPlan } from '../lib/parkingPermit';
import { parkingPermitWorkbook, permitPlaceText } from './parkingPermitBook';

const plan: PermitPlan = {
  fallbackWithoutTable: false,
  staff: [
    {
      staffId: 's1',
      staffName: '植物園 すみれ',
      via: 'drive',
      from: '09:00',
      to: '15:00',
      stations: [
        {
          station: '左京警察署',
          known: true,
          places: [
            {
              address: '京都市左京区岡崎成勝寺町',
              clientId: 'c1',
              clientName: '図書館 ふみ',
              weekdays: [1, 3],
              from: '09:00',
              to: '10:00',
              visits: 8,
            },
          ],
        },
        {
          station: '宇治市を管轄する警察署',
          known: false,
          places: [
            {
              address: '宇治市宇治',
              clientId: 'c2',
              clientName: '宇治 たろう',
              weekdays: [5],
              from: '14:00',
              to: '15:00',
              visits: 4,
            },
          ],
        },
      ],
    },
  ],
};

describe('parkingPermitWorkbook（PRD D456）', () => {
  it('控えのシートと、〈スタッフ〉×警察署ごとの一覧表（別紙の見本の形）を作る', async () => {
    const blob = await parkingPermitWorkbook(plan, {
      from: '2026-12-01',
      to: '2026-12-31',
      reason: '訪問サービスを利用する利用者さんの居宅に訪問するため',
      clientTerm: '利用者さん',
      staffTerm: 'スタッフ',
    });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await blob.arrayBuffer());
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      '申請の控え',
      '植物園 すみれ_左京警察署',
      '植物園 すみれ_宇治市を管轄する警察署',
    ]);
    const memo = wb.getWorksheet('申請の控え')!;
    expect(memo.getRow(2).values).toEqual([
      undefined,
      '植物園 すみれ',
      '左京警察署',
      1,
      '京都市左京区岡崎成勝寺町付近道路',
      '図書館 ふみ',
      '月・水',
      '09:00〜10:00',
      8,
      '令和8年12月1日から令和8年12月31日まで（午前9時から午後3時まで）',
      '訪問サービスを利用する利用者さんの居宅に訪問するため',
    ]);
    expect(memo.getCell('B3').value).toBe('宇治市を管轄する警察署（確かめる）');
    const list = wb.getWorksheet('植物園 すみれ_左京警察署')!;
    expect(list.getCell('B2').value).toBe('別紙');
    expect(list.getCell('B3').value).toBe('一覧表（許可を受けようとする場所）');
    expect(list.getCell('B5').value).toBe(1);
    expect(list.getCell('C5').value).toBe('京都市左京区岡崎成勝寺町付近道路');
    // 提出する一覧表には〈利用者さん〉の名前を入れない
    const cells: unknown[] = [];
    list.eachRow((r) => r.eachCell((c) => cells.push(c.value)));
    expect(cells).not.toContain('図書館 ふみ');
  });
  it('場所の書き方', () => {
    expect(permitPlaceText('京都市中京区A町1')).toBe('京都市中京区A町1付近道路');
  });
});
