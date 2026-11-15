// 最小の zip 読みと CSV 読み：Node の zlib で deflate-raw した zip を組んで確かめる
import { describe, expect, it } from 'vitest';
import { cellOf, csvTable, parseCsvRows } from './csv';
import { makeZip } from './gtfs.testkit';
import { readZip, ZipError } from './zip';

const dec = (b: Uint8Array | undefined) => new TextDecoder().decode(b);

describe('readZip', () => {
  it('deflate（8）の1ファイルを解く', async () => {
    const text = 'stop_id,stop_name\n1,駅前\n'.repeat(50);
    const files = await readZip(makeZip({ 'stops.txt': text }));
    expect([...files.keys()]).toEqual(['stops.txt']);
    expect(dec(files.get('stops.txt'))).toBe(text);
  });

  it('無圧縮（0）と、フォルダごと固めたもの（名前はフォルダを除く）', async () => {
    const files = await readZip(makeZip({ 'a.txt': 'あ', 'b.txt': 'い' }, 0, 'feed/'));
    expect(dec(files.get('a.txt'))).toBe('あ');
    expect(dec(files.get('b.txt'))).toBe('い');
  });

  it('wanted の名前だけ解く', async () => {
    const files = await readZip(makeZip({ 'a.txt': 'x', 'shapes.txt': 'y' }), (n) => n === 'a.txt');
    expect([...files.keys()]).toEqual(['a.txt']);
  });

  it('zip でないもの・壊れた deflate は ZipError', async () => {
    await expect(readZip(new TextEncoder().encode('not a zip at all, sorry'))).rejects.toBeInstanceOf(ZipError);
    const z = makeZip({ 'a.txt': 'hello hello hello' });
    // 中身（見出し 30 + 名前 5 の後ろ）を壊す
    z.fill(0xff, 35, 40);
    await expect(readZip(z)).rejects.toBeInstanceOf(ZipError);
  });
});

describe('parseCsvRows・csvTable', () => {
  it('BOM・CRLF・引用符の中のカンマと改行と「""」・空行', () => {
    const rows = parseCsvRows('﻿a,b,c\r\n1,"x,y","改\n行"\r\n\r\n2,"say ""hi""",\n');
    expect(rows).toEqual([
      ['a', 'b', 'c'],
      ['1', 'x,y', '改\n行'],
      ['2', 'say "hi"', ''],
    ]);
  });

  it('最後に改行の無い行・列の名前で引く（無い列は ""）', () => {
    const t = csvTable(' stop_id ,stop_lat\n1,35.5');
    expect(t.rows).toEqual([['1', '35.5']]);
    expect(cellOf(t.rows[0]!, t.col('stop_id'))).toBe('1');
    expect(cellOf(t.rows[0]!, t.col('nothing'))).toBe('');
  });
});
