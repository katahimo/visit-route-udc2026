// 〈スタッフ〉の「公共交通で行けないときの手段」の列（PRD D452。ADR-0116）：書き出しの位置・読み込み・古いブック・名簿の読み込みで消えない
import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import type { DemoData, ImportError, RosterImportResult } from '../contracts/data';
import { decodeText, parseCsv } from '../lib/csv';
import { base, col, editAndImport, fail, ok, sheet, toBuffer } from './excel.testkit';
import { exportRosterCsv, exportRosterWorkbook, importRoster, importWorkbook } from './index';
import { personSheetNames } from './text';

const COL = '公共交通で行けないときの手段';
const rok = (r: RosterImportResult | ImportError): RosterImportResult => {
  if ('code' in r) throw new Error(`読み込めなかった：${r.message}`);
  return r;
};

/** 1人目は公共交通・自転車、2人目は公共交通・車（運転できる）、ほかは無し */
function data(): DemoData {
  const d = base();
  d.staff[0] = { ...d.staff[0]!, travelMode: 'TRANSIT', transitFallback: 'BICYCLE' };
  d.staff[1] = { ...d.staff[1]!, travelMode: 'TRANSIT', transitFallback: 'DRIVE' };
  return d;
}

describe('全体のブック', () => {
  it('前の見出し「バスで行けないときの手段」の古いブックも読める（ADR-0134）', async () => {
    const d = data();
    const back = ok(
      await editAndImport(d, (wb) => {
        const ws = sheet(wb, personSheetNames(d.org.terms).staff);
        ws.getRow(1).getCell(col(ws, COL)).value = 'バスで行けないときの手段';
      }),
    );
    expect(back.staff).toEqual(d.staff);
  });

  it('前と今の見出しが両方あれば、今の名前を添えて止める', async () => {
    const d = data();
    const r = await editAndImport(d, (wb) => {
      const ws = sheet(wb, personSheetNames(d.org.terms).staff);
      ws.getRow(1).getCell(ws.columnCount + 1).value = 'バスで行けないときの手段';
    });
    expect(fail(r)).toContain('（今の名前は『公共交通で行けないときの手段』）');
  });

  it('「移動手段」の次の列に書き、読み込むと変わらない（無しは空）', async () => {
    const d = data();
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(await toBuffer(d));
    const ws = sheet(wb, personSheetNames(d.org.terms).staff);
    expect(col(ws, COL)).toBe(col(ws, '移動手段') + 1);
    expect(ws.getRow(2).getCell(col(ws, COL)).value).toBe('自転車');
    expect(ws.getRow(3).getCell(col(ws, COL)).value).toBe('車（運転できる）');
    const back = ok(await importWorkbook(await toBuffer(d), d));
    expect(back.staff).toEqual(d.staff);
    expect(back.staff[2]!.transitFallback).toBeUndefined();
  });

  it('列の無い古いブックは無し（なし）。選べない値は行付きで止める', async () => {
    const d = data();
    const names = personSheetNames(d.org.terms);
    const old = ok(
      await editAndImport(d, (wb) => {
        const ws = sheet(wb, names.staff);
        ws.spliceColumns(col(ws, COL), 1);
      }),
    );
    expect(old.staff.every((s) => s.transitFallback === undefined)).toBe(true);
    const msg = fail(
      await editAndImport(d, (wb) => {
        const ws = sheet(wb, names.staff);
        ws.getRow(2).getCell(col(ws, COL)).value = 'バイク';
      }),
    );
    expect(msg).toContain(COL);
    expect(msg).toContain('「なし」「自転車」「車（運転できる）」');
  });
});

describe('名簿の読み込み（追加・更新／総入れ替え）で消えない', () => {
  it('書き出した名簿をそのまま読むと変わらない（Excel・CSV）', async () => {
    const d = data();
    for (const mode of ['merge', 'replace'] as const) {
      const xlsx = await (await exportRosterWorkbook(d, 'staff')).arrayBuffer();
      const r = rok(await importRoster(xlsx, d, 'staff', mode));
      expect(r.updated).toEqual([]);
      expect(r.data.staff).toEqual(d.staff);
      const csv = await exportRosterCsv(d, 'staff').arrayBuffer();
      expect(rok(await importRoster(csv, d, 'staff', mode)).data.staff).toEqual(d.staff);
    }
    const { text } = decodeText(new Uint8Array(await exportRosterCsv(d, 'staff').arrayBuffer()));
    const head = parseCsv(text)[0]!;
    expect(head.indexOf(COL)).toBe(head.indexOf('移動手段') + 1);
  });

  it('列の無い古い名簿は今の値のまま。直した値・空（なし）は入る', async () => {
    const d = data();
    const name = personSheetNames(d.org.terms).staff;
    const load = async () => {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(await (await exportRosterWorkbook(d, 'staff')).arrayBuffer());
      return { wb, ws: sheet(wb, name) };
    };
    for (const mode of ['merge', 'replace'] as const) {
      const a = await load();
      a.ws.spliceColumns(col(a.ws, COL), 1);
      const kept = rok(await importRoster((await a.wb.xlsx.writeBuffer()) as ArrayBuffer, d, 'staff', mode));
      expect(kept.data.staff.map((s) => s.transitFallback)).toEqual(d.staff.map((s) => s.transitFallback));
      const b = await load();
      b.ws.getRow(2).getCell(col(b.ws, COL)).value = '車（運転できる）';
      b.ws.getRow(3).getCell(col(b.ws, COL)).value = null;
      const changed = rok(await importRoster((await b.wb.xlsx.writeBuffer()) as ArrayBuffer, d, 'staff', mode));
      expect(changed.data.staff[0]!.transitFallback).toBe('DRIVE');
      expect(changed.data.staff[1]!.transitFallback).toBeUndefined();
      expect('transitFallback' in changed.data.staff[1]!).toBe(false);
    }
  });
});
