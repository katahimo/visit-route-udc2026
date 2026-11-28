// Excel の「プリセット」シート（ADR-0008）
import type ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import type { DemoData } from '../contracts/data';
import { HOME_NEAR_WEIGHT_DEFAULT, SAME_CLIENT_WEIGHT_DEFAULT } from '../contracts/rules';
import { saveTunedWeights, TUNED_PRESET_NAME } from '../lib/presets';
import { createDemoData, presetOf, scorePresetOf } from '../seed';
import { isImportError } from '../store/persist';
import { editAndImport, toBuffer } from './excel.testkit';
import { importWorkbook } from './index';

const base = () => createDemoData('2026-10-13');

const col = (ws: ExcelJS.Worksheet, header: string) => {
  for (let c = 1; c <= ws.columnCount; c++) if (ws.getRow(1).getCell(c).value === header) return c;
  throw new Error(`列がない：${header}`);
};

describe('Excel のプリセットのシート', () => {
  it('書き出し → 読み込みでプリセット（名前・一言・重み・必須・ID・並び）が戻る', async () => {
    const d0 = base();
    const d: DemoData = {
      ...d0,
      presets: [
        ...d0.presets,
        {
          id: 'p-mine',
          name: '私の重み',
          note: '',
          weights: {
            ...d0.presets[0]!.weights,
            balance: { weight: 2.5, hard: true },
            wait: { weight: 0, hard: false },
          },
        },
      ],
    };
    const r = await importWorkbook(await toBuffer(d), d);
    if (isImportError(r)) throw new Error(r.message);
    expect(r.presets).toEqual(d.presets);
  });

  it('Excel で直した重み・名前・必須が入り、ID が空の行は新しいプリセット', async () => {
    const d = base();
    const r = await editAndImport(d, (wb) => {
      const ws = wb.getWorksheet('プリセット')!;
      ws.getRow(2).getCell(col(ws, '名前')).value = 'ふだん';
      ws.getRow(2).getCell(col(ws, '重み：待ち時間')).value = 4.5;
      const row = ws.getRow(5);
      row.getCell(col(ws, '名前')).value = '新しい';
      row.getCell(col(ws, '重み：相性')).value = 5;
      row.getCell(col(ws, '必須')).value = '相性、いつもの担当';
      row.commit();
    });
    if (isImportError(r)) throw new Error(r.message);
    expect(r.presets).toHaveLength(4);
    expect(r.presets[0]!.name).toBe('ふだん');
    expect(r.presets[0]!.weights.wait.weight).toBe(4.5);
    const added = r.presets[3]!;
    expect(added.id).not.toBe('');
    expect(added.weights.compatibility).toEqual({ weight: 5, hard: true });
    expect(added.weights.continuity).toEqual({ weight: 0, hard: true });
    expect(added.weights.clientPreference).toEqual({ weight: 0, hard: false });
  });

  it('帰りの前は自宅に近い人（ADR-0126）：勤務の終わりの何分前からの列が戻り、前の名前の種類・重みの見出しでも読め、列が無ければ既定', async () => {
    const d0 = base();
    const d: DemoData = {
      ...d0,
      rules: [
        ...d0.rules,
        { id: 'hn', type: 'homeNear', label: '帰り', weight: 2, hard: false, beforeEndMin: 90 },
        { id: 'hn2', type: 'homeNear', label: '帰り2', weight: 2, hard: false },
      ],
    };
    const r = await importWorkbook(await toBuffer(d), d);
    if (isImportError(r)) throw new Error(r.message);
    expect(r.rules.find((x) => x.id === 'hn')?.beforeEndMin).toBe(90);
    // 決めていない行は空で書き、読んでも無いまま（既定の60）
    expect(r.rules.find((x) => x.id === 'hn2')?.beforeEndMin).toBeUndefined();
    const old = await editAndImport(d, (wb) => {
      const ws = wb.getWorksheet('プリセット')!;
      ws.getRow(1).getCell(col(ws, '重み：帰りの前は自宅に近い人')).value = '重み：夕方は自宅に近い人';
      ws.getRow(2).getCell(col(ws, '重み：夕方は自宅に近い人')).value = 3.5;
      const rules = wb.getWorksheet('条件')!;
      rules.spliceColumns(col(rules, '勤務の終わりの何分前から'), 1);
      for (let n = 2; n <= rules.rowCount; n++) {
        const c = rules.getRow(n).getCell(col(rules, '種類'));
        if (c.value === '帰りの前は自宅に近い人') c.value = '夕方は自宅に近い人';
      }
    });
    if (isImportError(old)) throw new Error(old.message);
    expect(old.presets[0]!.weights.homeNear.weight).toBe(3.5);
    const hn = old.rules.find((x) => x.id === 'hn')!;
    expect(hn.type).toBe('homeNear');
    expect(hn.beforeEndMin).toBeUndefined();
    const bad = await editAndImport(d, (wb) => {
      const rules = wb.getWorksheet('条件')!;
      for (let n = 2; n <= rules.rowCount; n++)
        if (rules.getRow(n).getCell(col(rules, 'ID')).value === 'hn')
          rules.getRow(n).getCell(col(rules, '勤務の終わりの何分前から')).value = 30.5;
    });
    expect(isImportError(bad) && bad.message).toContain('勤務の終わりの何分前から');
  });

  it('続く訪問・帰りの前は自宅に近い人の重みの列が無い古いブックも読め、重みは既定。条件のシートに続く訪問が無くても足す（ADR-0121）', async () => {
    const d = base();
    let removed = 0;
    const r = await editAndImport(d, (wb) => {
      const ws = wb.getWorksheet('プリセット')!;
      ws.spliceColumns(col(ws, '重み：帰りの前は自宅に近い人'), 1);
      ws.spliceColumns(col(ws, '重み：続く訪問は同じ人'), 1);
      const rules = wb.getWorksheet('条件')!;
      for (let n = rules.rowCount; n >= 2; n--)
        if (rules.getRow(n).getCell(col(rules, '種類')).value === '続く訪問は同じ人') {
          rules.spliceRows(n, 1);
          removed++;
        }
    });
    expect(removed).toBe(1);
    if (isImportError(r)) throw new Error(r.message);
    expect(r.presets[0]!.weights.sameClient).toEqual({ weight: SAME_CLIENT_WEIGHT_DEFAULT, hard: false });
    expect(r.presets[0]!.weights.homeNear).toEqual({ weight: HOME_NEAR_WEIGHT_DEFAULT, hard: false });
    expect(r.rules.filter((x) => x.type === 'sameClient')).toHaveLength(1);
  });

  it('6つを超える行・0.5刻みでない重み・必須にできない型は場所付きで止める', async () => {
    const d = base();
    const tooMany = await editAndImport(d, (wb) => {
      const ws = wb.getWorksheet('プリセット')!;
      for (let n = 5; n <= 8; n++) ws.getRow(n).getCell(col(ws, '名前')).value = `追加${n}`;
    });
    expect(isImportError(tooMany) && tooMany.message).toContain('6つまで');
    const badWeight = await editAndImport(d, (wb) => {
      const ws = wb.getWorksheet('プリセット')!;
      ws.getRow(3).getCell(col(ws, '重み：相性')).value = 1.3;
    });
    expect(isImportError(badWeight) && badWeight.message).toContain('3行目');
    const badHard = await editAndImport(d, (wb) => {
      const ws = wb.getWorksheet('プリセット')!;
      ws.getRow(2).getCell(col(ws, '必須')).value = '待ち時間';
    });
    expect(isImportError(badHard) && badHard.message).toContain('必須にできません');
  });

  it('シートが無い古いブックは、いまのプリセットのまま', async () => {
    const d0 = base();
    const d = { ...d0, presets: [d0.presets[1]!] };
    const r = await editAndImport(d, (wb) => {
      wb.removeWorksheet(wb.getWorksheet('プリセット')!.id);
    });
    if (isImportError(r)) throw new Error(r.message);
    expect(r.presets).toEqual(d.presets);
  });

  it('点数の基準（ADR-0010）：○ の行が往復し、列が無い・無印なら先頭、○ が2つなら止める', async () => {
    const d = { ...base(), scorePresetId: 'people' };
    const round = await importWorkbook(await toBuffer(d), d);
    if (isImportError(round)) throw new Error(round.message);
    expect(round.scorePresetId).toBe('people');
    const noCol = await editAndImport(d, (wb) => {
      const ws = wb.getWorksheet('プリセット')!;
      ws.spliceColumns(col(ws, '点数の基準'), 1);
    });
    if (isImportError(noCol)) throw new Error(noCol.message);
    expect(noCol.scorePresetId).toBe('balance');
    const blank = await editAndImport(d, (wb) => {
      const ws = wb.getWorksheet('プリセット')!;
      for (let n = 2; n <= 4; n++) ws.getRow(n).getCell(col(ws, '点数の基準')).value = null;
    });
    if (isImportError(blank)) throw new Error(blank.message);
    expect(blank.scorePresetId).toBe('balance');
    const two = await editAndImport(d, (wb) => {
      const ws = wb.getWorksheet('プリセット')!;
      ws.getRow(2).getCell(col(ws, '点数の基準')).value = '○';
    });
    expect(isImportError(two) && two.message).toContain('1行だけ');
  });

  it('シートが無い古いブックは、いまの点数の基準のまま', async () => {
    const d = { ...base(), scorePresetId: 'travel' };
    const r = await editAndImport(d, (wb) => {
      wb.removeWorksheet(wb.getWorksheet('プリセット')!.id);
    });
    if (isImportError(r)) throw new Error(r.message);
    expect(r.scorePresetId).toBe('travel');
  });
});

describe('Excel の条件のシートの重み（版2は基準の重みにそろう。ADR-0035・ADR-0053）', () => {
  it('重みを変えた新しい考え方を基準にしたデータは、書き出し → 読み込みで条件の重みが基準のまま', async () => {
    const d = saveTunedWeights(base(), { wait: { weight: 1 } });
    expect(scorePresetOf(d.presets, d.scorePresetId)?.name).toBe(TUNED_PRESET_NAME);
    const r = await importWorkbook(await toBuffer(d), base());
    if (isImportError(r)) throw new Error(r.message);
    expect(r.rules).toEqual(d.rules);
    expect(presetOf(r.rules, r.presets)?.id).toBe(scorePresetOf(r.presets, r.scorePresetId)?.id);
  });
  it('条件のシートの重みが基準と違っても、読み込むと基準の重みにそろう（版2は条件の重みを基準と別に持たない。ADR-0053）', async () => {
    const d0 = base();
    const d = { ...d0, rules: d0.rules.map((r) => (r.type === 'wait' ? { ...r, weight: 4.5 } : r)) };
    const r = await importWorkbook(await toBuffer(d), d0);
    if (isImportError(r)) throw new Error(r.message);
    expect(r.rules.find((x) => x.type === 'wait')!.weight).toBe(3);
    expect(scorePresetOf(r.presets, r.scorePresetId)!.weights.wait.weight).toBe(3);
  });
});
